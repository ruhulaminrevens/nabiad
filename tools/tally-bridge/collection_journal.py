"""Prepare collection journals for a Tally pilot without making network calls."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from uuid import UUID
from xml.etree.ElementTree import Element, ParseError, SubElement, fromstring, tostring

DISTRIBUTION_COMPANY = "Nabiad Distribution Ltd."
DEBIT_LEDGER = "Nabiad-Cash & Bank"
NARRATION_ENTITY = "NABIAD DISTRIBUTION LTD"
CASHBANK_COMPANY = "Nabiad-Cash & Bank"
# The only Tally companies the Bridge may write vouchers to.
POSTING_COMPANIES = frozenset({DISTRIBUTION_COMPANY, CASHBANK_COMPANY})


@dataclass(frozen=True)
class CollectionJournal:
    reference: str
    company_name: str
    voucher_date: date
    debit_ledger: str
    credit_ledger: str
    amount: Decimal
    account: str | None = None
    narration_text: str | None = None  # Cash & Bank mirror: "<account>....<party>"

    @property
    def short_code(self) -> str:
        """Eight characters of the collection id; makes the narration unique and searchable."""
        return self.reference.rsplit(":", 1)[-1].replace("-", "")[:8]

    @property
    def narration(self) -> str:
        """Human narration (bank account first). Without an account the legacy reference is used."""
        if self.narration_text:
            return f"{self.narration_text} #{self.short_code}"
        if not self.account:
            return self.reference
        return f"{self.account} ({NARRATION_ENTITY}) #{self.short_code}"

    def owns_narration(self, narration: str) -> bool:
        """True for this collection's narration in the new or the legacy (reference-only) format."""
        text = (narration or "").strip()
        return text == self.reference or (bool(self.short_code) and text.endswith(f" #{self.short_code}"))


@dataclass(frozen=True)
class VerifiedJournal:
    journal: CollectionJournal
    guid: str
    voucher_number: str
    alter_id: str | None = None
    master_id: str | None = None


def clean_account(value: object) -> str | None:
    """Bank/cash account label for the narration; None when missing or unusable."""
    if not isinstance(value, str):
        return None
    text = " ".join("".join(ch for ch in value if ch.isprintable()).split())[:40]
    return text or None


def resolve_distribution_ledgers(credit_name: str | None, available: set[str]) -> tuple[str, str]:
    if not credit_name or credit_name.casefold() == DEBIT_LEDGER.casefold():
        raise ValueError("A distinct Distribution party ledger mapping is required")
    debit = [name for name in available if name.casefold() == DEBIT_LEDGER.casefold()]
    credit = [name for name in available if name.casefold() == credit_name.casefold()]
    if len(debit) != 1 or len(credit) != 1:
        raise ValueError("Both mapped ledgers must exist uniquely in the target company")
    return debit[0], credit[0]

def prepare_collection_journal(
    *,
    collection_id: UUID,
    status: str,
    created_at: datetime,
    approved_at: datetime,
    eligible_from: datetime,
    voucher_date: date,
    party_id: UUID,
    amount: Decimal,
    party_ledgers: dict[UUID, str],
    company_name: str,
    available_ledgers: set[str],
    account: str | None = None,
) -> CollectionJournal:
    """Validate a newly approved collection against explicit ledger mappings."""
    if status != "approved":
        raise ValueError("The collection must be approved")
    if any(t.utcoffset() is None for t in (created_at, approved_at, eligible_from)):
        raise ValueError("Eligibility and approval timestamps must include time zones")
    if not eligible_from <= created_at <= approved_at:
        raise ValueError("The collection was created before the pilot or has an invalid approval time")
    if company_name != DISTRIBUTION_COMPANY:
        raise ValueError("Company is outside the Distribution posting scope")
    debit_ledger, credit_ledger = resolve_distribution_ledgers(party_ledgers.get(party_id), available_ledgers)
    if (
        not amount.is_finite()
        or not Decimal("0") < amount <= Decimal("999999999999.99")
        or amount != amount.quantize(Decimal("0.01"))
    ):
        raise ValueError("The collection amount must be positive and use at most two decimal places")
    return CollectionJournal(
        reference=f"nabiad-distribution-collection:{collection_id}",
        company_name=company_name,
        voucher_date=voucher_date,
        debit_ledger=debit_ledger,
        credit_ledger=credit_ledger,
        amount=amount,
        account=clean_account(account),
    )


def post_collection_journal(
    journal: CollectionJournal,
    *,
    lookup: Callable[[str, str], Sequence[VerifiedJournal]],
    reserve_first_send: Callable[[str], bool],
    send: Callable[[CollectionJournal], None],
) -> VerifiedJournal:
    """Return only when one matching voucher is visible in the target company.

    reserve_first_send must atomically record a durable claim before allowing a
    send. An existing claim with no visible voucher requires manual review.
    """
    matches = lookup(journal.company_name, journal.reference)
    if matches:
        if len(matches) == 1 and matches[0].journal == journal:
            return matches[0]
        raise ValueError("The Tally reference has conflicting or duplicate vouchers")
    if not reserve_first_send(journal.reference):
        raise RuntimeError("A send may already have occurred. Check Tally before retrying.")
    send(journal)
    matches = lookup(journal.company_name, journal.reference)
    if len(matches) != 1 or matches[0].journal != journal:
        raise RuntimeError("Tally has not confirmed one matching voucher. Check before retrying.")
    return matches[0]


def build_journal_import(journal: CollectionJournal) -> bytes:
    """Build a company-scoped Tally XML request for a single new voucher."""
    from bridge import tally_name

    if journal.company_name not in POSTING_COMPANIES:
        raise ValueError("Company is outside the Distribution posting scope")
    envelope = Element("ENVELOPE")
    header = SubElement(envelope, "HEADER")
    for tag, value in (("VERSION", "1"), ("TALLYREQUEST", "Import"), ("TYPE", "Data"), ("ID", "Vouchers")):
        SubElement(header, tag).text = value
    body = SubElement(envelope, "BODY")
    variables = SubElement(SubElement(body, "DESC"), "STATICVARIABLES")
    SubElement(variables, "SVCURRENTCOMPANY").text = tally_name(journal.company_name)
    message = SubElement(SubElement(body, "DATA"), "TALLYMESSAGE")
    voucher = SubElement(message, "VOUCHER", {"VCHTYPE": "Journal", "ACTION": "Create"})
    SubElement(voucher, "DATE").text = journal.voucher_date.strftime("%Y%m%d")
    SubElement(voucher, "VOUCHERTYPENAME").text = "Journal"
    SubElement(voucher, "NARRATION").text = journal.narration
    for ledger, debit in ((journal.debit_ledger, True), (journal.credit_ledger, False)):
        entry = SubElement(voucher, "ALLLEDGERENTRIES.LIST")
        SubElement(entry, "LEDGERNAME").text = ledger
        SubElement(entry, "ISDEEMEDPOSITIVE").text = "Yes" if debit else "No"
        SubElement(entry, "AMOUNT").text = format(-journal.amount if debit else journal.amount, ".2f")
    return tostring(envelope, encoding="utf-8")


def validate_journal_import(response: str, *, alteration: bool = False) -> None:
    """Require exactly one expected voucher operation and no side effects."""
    try:
        root = fromstring(response)
    except ParseError as exc:
        raise RuntimeError("Tally returned an unreadable voucher response") from exc

    if root.tag == "ENVELOPE":
        result = root.find("BODY/DATA/IMPORTRESULT")
        success = root.findtext("HEADER/STATUS") == "1"
    else:
        result = root if root.tag == "RESPONSE" else None
        success = result is not None

    if (
        not success
        or result is None
        or root.find(".//LINEERROR") is not None
        or result.findtext("CREATED") != ("0" if alteration else "1")
        or result.findtext("ALTERED") != ("1" if alteration else "0")
        or any(result.findtext(tag) != "0" for tag in ("COMBINED", "IGNORED", "ERRORS"))
        or result.findtext("DELETED", "0") != "0"
        or result.findtext("CANCELLED", "0") != "0"
    ):
        expected = "voucher alteration" if alteration else "new voucher"
        raise RuntimeError(f"Tally did not confirm exactly one {expected} ({describe_import_result(root)})")


def send_collection_journal(journal: CollectionJournal, tally_url: str) -> None:
    """Send one reserved import. The caller must still verify it by reference."""
    from bridge import tally_post

    payload = build_journal_import(journal).decode("utf-8")
    validate_journal_import(tally_post(tally_url, payload))


def _daybook_error(root) -> str | None:
    from bridge import local

    if root.tag != "ENVELOPE":
        return f"reply={root.tag}"
    errors = [" ".join((node.text or "").split()) for node in root.iter() if local(node.tag) == "LINEERROR"]
    if errors:
        return "; ".join(e for e in errors if e)[:160] or "LINEERROR"
    if any(local(node.tag) == "STATUS" and (node.text or "").strip() == "0" for node in root.iter()):
        return "status=0"
    return None


def lookup_collection_journal(journal: CollectionJournal, tally_url: str) -> list[VerifiedJournal]:
    """Read the company Day Book and verify a voucher with the exact reference."""
    from bridge import USE_SELECTED_COMPANY, child_text, local, parse_root, request_xml, tally_post

    if journal.company_name not in POSTING_COMPANIES or journal.company_name in USE_SELECTED_COMPANY:
        raise ValueError("Voucher lookup requires an explicit posting company")
    day = journal.voucher_date.strftime("%d-%b-%Y")
    request = request_xml(
        "Day Book", journal.company_name,
        {"SVCURRENTDATE": day, "SVFROMDATE": day, "SVTODATE": day},
    )
    root = parse_root(tally_post(tally_url, request))
    err = _daybook_error(root)
    if err is not None:
        raise RuntimeError(f"Tally did not return a usable Day Book ({err})")

    matches = []
    for voucher in root.iter():
        if local(voucher.tag) != "VOUCHER":
            continue
        if child_text(voucher, "DATE") != journal.voucher_date.strftime("%Y%m%d"):
            raise RuntimeError("Tally returned a voucher outside the requested date")
        if not journal.owns_narration(child_text(voucher, "NARRATION")):
            continue
        voucher_type = child_text(voucher, "VOUCHERTYPENAME") or voucher.get("VCHTYPE")
        guid = child_text(voucher, "GUID") or voucher.get("REMOTEID")
        voucher_number = child_text(voucher, "VOUCHERNUMBER")
        if (
            voucher_type != "Journal" or not guid or not voucher_number
            or child_text(voucher, "ISCANCELLED").lower() == "yes"
            or child_text(voucher, "ISDELETED").lower() == "yes"
        ):
            raise RuntimeError("The referenced Tally voucher is not an active Journal")
        try:
            entries = [
                (child_text(entry, "LEDGERNAME"), Decimal(child_text(entry, "AMOUNT")))
                for entry in voucher
                if local(entry.tag) in ("ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST")
            ]
        except InvalidOperation as exc:
            raise RuntimeError("The referenced voucher contains an invalid amount") from exc
        if len(entries) != 2 or not all(amount.is_finite() for _, amount in entries) or set(entries) != {
            (journal.debit_ledger, -journal.amount),
            (journal.credit_ledger, journal.amount),
        }:
            raise RuntimeError("The referenced voucher has different ledgers or amounts")
        matches.append(VerifiedJournal(
            journal, guid, voucher_number,
            child_text(voucher, "ALTERID") or None,
            child_text(voucher, "MASTERID") or None,
        ))
    return matches


def process_queued_collection(
    journal: CollectionJournal,
    *,
    tally_url: str,
    allowed_reference: str,
    reserve_first_send: Callable[[str], bool],
    record_verified: Callable[[VerifiedJournal], bool],
) -> VerifiedJournal:
    """Process the one reference explicitly enabled for the pilot."""
    if not allowed_reference or journal.reference != allowed_reference:
        raise ValueError("This collection is outside the enabled posting pilot")
    verified = post_collection_journal(
        journal,
        lookup=lambda _company, _reference: lookup_collection_journal(journal, tally_url),
        reserve_first_send=reserve_first_send,
        send=lambda pending: send_collection_journal(pending, tally_url),
    )
    if record_verified(verified) is not True:
        raise RuntimeError("The voucher exists in Tally but its status could not be saved")
    return verified


def fill_party_ledger(rpc: Callable[[str, dict], object], party_ledgers: dict[UUID, str], party_id: UUID) -> None:
    """Bridge 1.8.2: a party missing from distribution_party_ledgers in config.json gets its ledger from the app:
    the Admin's choice (Map ledger) or else the one Distribution ledger with the party's exact name
    (distribution_party_ledger_for, schema_distribution_party_ledger_map.sql). config.json still comes first, and the
    ledger is still checked in TallyPrime before anything is sent. An older database (no function) changes nothing."""
    from urllib.error import HTTPError

    if party_ledgers.get(party_id):
        return
    try:
        name = rpc("distribution_party_ledger_for", {"p_party_id": str(party_id)})
    except HTTPError:
        return
    if isinstance(name, str) and name.strip() and name.strip().casefold() != DEBIT_LEDGER.casefold():
        party_ledgers[party_id] = name.strip()


def run_distribution_pilot(
    *,
    collection_id: UUID,
    cfg: dict,
    auth_headers: dict,
    party_ledgers: dict[UUID, str],
    get_ledgers: Callable[[], set[str]] | None = None,
) -> VerifiedJournal | None:
    """Run one explicitly configured pilot using the existing Bridge login."""
    from bridge import USE_SELECTED_COMPANY, fetch_ledgers, http_json

    if DISTRIBUTION_COMPANY in USE_SELECTED_COMPANY or DISTRIBUTION_COMPANY in (cfg.get("use_selected_company") or []):
        raise ValueError("The pilot requires an explicitly selected Distribution company")

    rpc_url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    identity = {"p_collection_id": str(collection_id)}

    def rpc(name, payload):
        return http_json("POST", rpc_url + name, auth_headers, payload)

    snapshot = rpc("get_distribution_posting_pilot", identity)
    if snapshot is None:
        return None
    if snapshot["id"] != str(collection_id):
        raise RuntimeError("The posting queue returned a different collection")
    party_id = UUID(snapshot["party_id"])
    fill_party_ledger(rpc, party_ledgers, party_id)
    if not party_ledgers.get(party_id):
        raise ValueError("A distinct Distribution party ledger mapping is required")
    if get_ledgers is None:
        available_ledgers = {ledger["name"] for ledger in fetch_ledgers(cfg, DISTRIBUTION_COMPANY, lambda _: None)}
    else:
        available_ledgers = get_ledgers()
    journal = prepare_collection_journal(
        collection_id=collection_id, status="approved",
        created_at=datetime.fromisoformat(snapshot["created_at"]),
        approved_at=datetime.fromisoformat(snapshot["approved_at"]),
        eligible_from=datetime.fromisoformat(snapshot["eligible_from"]),
        voucher_date=date.fromisoformat(snapshot["date"]),
        party_id=party_id,
        amount=Decimal(snapshot["amount"]),
        party_ledgers=party_ledgers, company_name=DISTRIBUTION_COMPANY,
        available_ledgers=available_ledgers,
        account=snapshot.get("account"),
    )

    def confirm(verified):
        return rpc("confirm_distribution_collection_send", {
            **identity,
            "p_tally_guid": verified.guid,
            "p_voucher_number": verified.voucher_number,
            "p_alter_id": verified.alter_id,
            "p_master_id": verified.master_id,
        })

    return process_queued_collection(
        journal, tally_url=cfg["tally_url"], allowed_reference=journal.reference,
        reserve_first_send=lambda _: rpc("reserve_distribution_collection_send", identity) is True,
        record_verified=confirm,
    )


@dataclass(frozen=True)
class JournalCorrection:
    before: VerifiedJournal
    after: CollectionJournal


def prepare_journal_correction(
    previous: VerifiedJournal,
    proposed: CollectionJournal,
    current: VerifiedJournal,
) -> JournalCorrection:
    """Build a before/after preview only while the original voucher is unchanged."""
    if previous.journal.company_name != DISTRIBUTION_COMPANY or proposed.company_name != DISTRIBUTION_COMPANY:
        raise ValueError("Correction is outside the Distribution posting scope")
    if not previous.guid or not previous.alter_id or current != previous:
        raise ValueError("The original voucher changed or its Tally revision is unavailable")
    if proposed.reference != previous.journal.reference:
        raise ValueError("Correction must use the original collection reference")
    if proposed == previous.journal:
        raise ValueError("The proposed correction has no Journal changes")
    return JournalCorrection(before=previous, after=proposed)


def require_approved_correction(
    approved: JournalCorrection,
    proposed: CollectionJournal,
    current: VerifiedJournal,
) -> JournalCorrection:
    """Reject a changed proposal or voucher after permission was recorded."""
    candidate = prepare_journal_correction(approved.before, proposed, current)
    if candidate != approved:
        raise ValueError("The Journal change differs from the approved preview")
    return candidate

def send_approved_correction(
    approved: JournalCorrection,
    *,
    tally_url: str,
    reserve_send: Callable[[], bool],
) -> VerifiedJournal:
    """Alter one verified voucher after a durable approval reservation."""
    from bridge import tally_post

    before, after = approved.before, approved.after
    matches = lookup_collection_journal(before.journal, tally_url)
    if len(matches) != 1:
        raise RuntimeError("The original Journal could not be uniquely verified")
    require_approved_correction(approved, after, matches[0])
    if not before.master_id or not before.master_id.isascii() or not before.master_id.isdecimal():
        raise ValueError("The original Tally Master ID is required for correction")

    envelope = fromstring(build_journal_import(after))
    voucher = envelope.find("BODY/DATA/TALLYMESSAGE/VOUCHER")
    voucher.attrib.update({
        "ACTION": "Alter",
        "DATE": before.journal.voucher_date.strftime("%d-%b-%Y"),
        "TAGNAME": "Master ID",
        "TAGVALUE": before.master_id,
    })
    if not reserve_send():
        raise RuntimeError("This correction may already have been attempted. Check Tally first.")
    response = tally_post(tally_url, tostring(envelope, encoding="unicode"))
    validate_journal_import(response, alteration=True)
    updated = lookup_collection_journal(after, tally_url)
    if (
        len(updated) != 1 or updated[0].guid != before.guid
        or updated[0].master_id != before.master_id
        or not updated[0].alter_id or updated[0].alter_id == before.alter_id
    ):
        raise RuntimeError("Tally did not confirm the update on the original Journal")
    return updated[0]

def run_distribution_correction(
    *,
    collection_id: UUID,
    approval_id: UUID,
    cfg: dict,
    auth_headers: dict,
    party_ledgers: dict[UUID, str],
) -> VerifiedJournal | None:
    """Load one scoped approval and save the verified revision."""
    from bridge import USE_SELECTED_COMPANY, fetch_ledgers, http_json

    if DISTRIBUTION_COMPANY in USE_SELECTED_COMPANY or DISTRIBUTION_COMPANY in (cfg.get("use_selected_company") or []):
        raise ValueError("The pilot requires an explicitly selected Distribution company")
    rpc_url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    identity = {"p_collection_id": str(collection_id), "p_approval_id": str(approval_id)}

    def rpc(name, payload):
        return http_json("POST", rpc_url + name, auth_headers, payload)

    row = rpc("get_distribution_posting_correction", identity)
    if row is None:
        return None
    for side in ("before", "after"):
        if (row.get(side) or {}).get("party_id"):
            fill_party_ledger(rpc, party_ledgers, UUID(row[side]["party_id"]))
    ledgers = fetch_ledgers(cfg, DISTRIBUTION_COMPANY, lambda _message: None)
    available = {ledger["name"] for ledger in ledgers}

    def journal(snapshot):
        debit, credit = resolve_distribution_ledgers(party_ledgers.get(UUID(snapshot["party_id"])), available)
        amount = Decimal(str(snapshot["amount"]))
        if not amount.is_finite() or not Decimal("0") < amount <= Decimal("999999999999.99") or amount != amount.quantize(Decimal("0.01")):
            raise ValueError("Invalid approved correction amount")
        return CollectionJournal(
            f"nabiad-distribution-collection:{collection_id}", DISTRIBUTION_COMPANY,
            date.fromisoformat(snapshot["date"]), debit, credit, amount,
            clean_account(snapshot.get("account")),
        )

    before, after = journal(row["before"]), journal(row["after"])
    approval = JournalCorrection(
        VerifiedJournal(before, row["guid"], row["voucher_number"], row["alter_id"], row["master_id"]),
        after,
    )
    if row["reserved"]:
        matches = lookup_collection_journal(after, cfg["tally_url"])
        if (
            len(matches) != 1 or matches[0].guid != approval.before.guid
            or matches[0].master_id != approval.before.master_id
            or not matches[0].alter_id or matches[0].alter_id == approval.before.alter_id
        ):
            raise RuntimeError("A correction was attempted. Review the original Journal in Tally.")
        verified = matches[0]
    else:
        verified = send_approved_correction(
            approval, tally_url=cfg["tally_url"],
            reserve_send=lambda: rpc("reserve_distribution_correction_send", identity) is True,
        )
    if rpc("confirm_distribution_correction_send", {
        **identity, "p_guid": verified.guid, "p_master_id": verified.master_id,
        "p_voucher_number": verified.voucher_number, "p_alter_id": verified.alter_id,
    }) is not True:
        raise RuntimeError("The correction exists in Tally but its verified revision could not be saved")
    return verified

@dataclass(frozen=True)
class TallyVoucherState:
    guid: str
    voucher_number: str
    master_id: str | None
    narration: str
    cancelled: bool


def read_voucher_states(company: str, voucher_date: date, guid: str, tally_url: str) -> list[TallyVoucherState]:
    """Read one day of the Day Book and return every voucher with this GUID, cancelled or not."""
    from bridge import USE_SELECTED_COMPANY, child_text, local, parse_root, request_xml, tally_post

    if company not in POSTING_COMPANIES or company in USE_SELECTED_COMPANY:
        raise ValueError("Voucher lookup requires an explicit posting company")
    day = voucher_date.strftime("%d-%b-%Y")
    request = request_xml("Day Book", company, {"SVCURRENTDATE": day, "SVFROMDATE": day, "SVTODATE": day})
    root = parse_root(tally_post(tally_url, request))
    err = _daybook_error(root)
    if err is not None:
        raise RuntimeError(f"Tally did not return a usable Day Book ({err})")
    states = []
    for voucher in root.iter():
        if local(voucher.tag) != "VOUCHER":
            continue
        if (child_text(voucher, "GUID") or voucher.get("REMOTEID")) != guid:
            continue
        if child_text(voucher, "DATE") != voucher_date.strftime("%Y%m%d"):
            raise RuntimeError("Tally returned a voucher outside the requested date")
        if (child_text(voucher, "VOUCHERTYPENAME") or voucher.get("VCHTYPE")) != "Journal":
            raise RuntimeError("The Tally voucher is not a Journal")
        if child_text(voucher, "ISDELETED").lower() == "yes":
            continue
        states.append(TallyVoucherState(
            guid, child_text(voucher, "VOUCHERNUMBER"), child_text(voucher, "MASTERID") or None,
            child_text(voucher, "NARRATION"), child_text(voucher, "ISCANCELLED").lower() == "yes",
        ))
    return states


def build_cancel_import(company: str, voucher_date: date, master_id: str, narration: str) -> bytes:
    """Build a company-scoped Tally request that cancels one Journal, found by its Master ID.

    Tally refuses a VOUCHER element with no children ("Cannot process 'empty' object: VOUCHER"),
    so the request carries the voucher's current narration, unchanged, as Tally's own sample does.
    """
    if company not in POSTING_COMPANIES:
        raise ValueError("Company is outside the posting scope")
    if not master_id or not master_id.isascii() or not master_id.isdecimal():
        raise ValueError("The Tally Master ID is required to cancel a voucher")
    narration = (narration or "").strip()
    if not narration:
        raise ValueError("The voucher narration is required to cancel a voucher")
    from bridge import tally_name

    envelope = Element("ENVELOPE")
    header = SubElement(envelope, "HEADER")
    for tag, value in (("VERSION", "1"), ("TALLYREQUEST", "Import"), ("TYPE", "Data"), ("ID", "Vouchers")):
        SubElement(header, tag).text = value
    body = SubElement(envelope, "BODY")
    variables = SubElement(SubElement(body, "DESC"), "STATICVARIABLES")
    SubElement(variables, "SVCURRENTCOMPANY").text = tally_name(company)
    message = SubElement(SubElement(body, "DATA"), "TALLYMESSAGE")
    voucher = SubElement(message, "VOUCHER", {
        "DATE": voucher_date.strftime("%d-%b-%Y"), "TAGNAME": "Master ID", "TAGVALUE": master_id,
        "VCHTYPE": "Journal", "ACTION": "Cancel",
    })
    SubElement(voucher, "NARRATION").text = narration
    return tostring(envelope, encoding="utf-8")


def validate_cancel_import(response: str) -> None:
    """Require Tally to report one changed voucher, nothing created or deleted, and no errors."""
    try:
        root = fromstring(response)
    except ParseError as exc:
        raise RuntimeError("Tally returned an unreadable cancel response") from exc
    if root.tag == "ENVELOPE":
        result = root.find("BODY/DATA/IMPORTRESULT")
        success = root.findtext("HEADER/STATUS") == "1"
    else:
        result = root if root.tag == "RESPONSE" else None
        success = result is not None
    changed = (result.findtext("CANCELLED", "0"), result.findtext("ALTERED", "0")) if result is not None else None
    if (
        not success or result is None or root.find(".//LINEERROR") is not None
        or changed not in (("1", "0"), ("0", "1"))
        or result.findtext("CREATED", "0") != "0" or result.findtext("DELETED", "0") != "0"
        or any(result.findtext(tag, "0") != "0" for tag in ("COMBINED", "IGNORED", "ERRORS"))
    ):
        raise RuntimeError(f"Tally did not confirm cancelling exactly one voucher ({describe_import_result(root)})")


def describe_import_result(root) -> str:
    """Short, data-free summary of a Tally import answer, shown to the Admin as the review reason."""
    result = root.find("BODY/DATA/IMPORTRESULT") if root.tag == "ENVELOPE" else root
    parts = [f"reply={root.tag}"]
    if root.tag == "ENVELOPE":
        parts.append(f"status={root.findtext('HEADER/STATUS', '-')}")
    for tag in ("CREATED", "ALTERED", "CANCELLED", "DELETED", "COMBINED", "IGNORED", "ERRORS"):
        value = result.findtext(tag) if result is not None else None
        if value is not None:
            parts.append(f"{tag.lower()}={value.strip()}")
    errors = [" ".join((node.text or "").split()) for node in root.iter() if node.tag == "LINEERROR"]
    if errors:
        parts.append("error=" + "; ".join(errors)[:120])
    return " ".join(parts)[:220]


def run_distribution_cancel(row: dict, *, cfg: dict, auth_headers: dict) -> str:
    """Cancel one posted Journal whose collection was cancelled in Nabiad. Never sends twice.

    Returns "cancelled" after a confirmed send, or "already" when Tally already shows it cancelled.
    Raises ValueError/RuntimeError when the Admin must check Tally by hand.
    """
    from bridge import http_json, tally_post

    collection_id = UUID(row["collection_id"])
    guid, master_id = row.get("tally_guid") or "", row.get("tally_master_id") or ""
    voucher_number = row.get("tally_voucher_number") or ""
    voucher_date = date.fromisoformat(row["voucher_date"])
    short_code = str(collection_id).replace("-", "")[:8]
    rpc_url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    identity = {"p_collection_id": str(collection_id)}

    def rpc(name, payload):
        return http_json("POST", rpc_url + name, auth_headers, payload)

    def current():
        states = read_voucher_states(DISTRIBUTION_COMPANY, voucher_date, guid, cfg["tally_url"])
        if len(states) != 1:
            raise RuntimeError("The posted Tally voucher was not found once. Check it in Tally.")
        state = states[0]
        narration = state.narration.strip()
        own = narration.endswith(f" #{short_code}") or narration == f"nabiad-distribution-collection:{collection_id}"
        # Tally may clear the narration of a cancelled voucher; GUID, Master ID and number still identify it.
        if state.voucher_number != voucher_number or (state.master_id or "") != master_id or not (own or state.cancelled):
            raise RuntimeError("The Tally voucher no longer matches this collection. Check it in Tally.")
        return state

    if not guid or not voucher_number:
        raise ValueError("The posted voucher identity is incomplete")
    def confirm(result):
        if rpc("confirm_distribution_cancel", {**identity, "p_tally_guid": guid}) is not True:
            raise RuntimeError("Tally shows the voucher cancelled, but Nabiad could not save it")
        return result

    state = current()
    if state.cancelled:
        return confirm("already")
    if row.get("reserved"):
        raise RuntimeError("A Tally cancel was attempted but is not visible. Check the voucher in Tally.")
    payload = build_cancel_import(DISTRIBUTION_COMPANY, voucher_date, master_id, state.narration).decode("utf-8")
    if rpc("reserve_distribution_cancel_send", identity) is not True:
        raise RuntimeError("This cancel may already have been attempted. Check the voucher in Tally.")
    validate_cancel_import(tally_post(cfg["tally_url"], payload))
    if not current().cancelled:
        raise RuntimeError("Tally did not show the voucher as cancelled. Check it in Tally.")
    return confirm("cancelled")


def run_distribution_cancel_worker(
    cfg: dict, auth_headers: dict,
    *, can_continue: Callable[[], bool] = lambda: True,
    should_try: Callable[[UUID], bool] = lambda _: True,
    on_verified: Callable[[str], None] = print,
    on_review: Callable[[UUID, str], None] = lambda _, message: print(message),
) -> int:
    """Cancel, in Tally, the Journals of collections cancelled in Nabiad (when enabled in the database)."""
    from bridge import http_json

    base = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    try:  # not installed yet (404) or unreachable: posting is unaffected, try again next poll
        rows = http_json("POST", base + "list_distribution_cancel_work", auth_headers, {}) or []
    except Exception:
        return 0
    failures = 0
    for row in rows:
        if not can_continue():
            break
        collection_id = UUID(row["collection_id"])
        if not should_try(collection_id):
            continue
        try:
            result = run_distribution_cancel(row, cfg=cfg, auth_headers=auth_headers)
        except OSError:
            raise  # Tally or the app is unreachable: nothing to review, the poller retries
        except (ValueError, RuntimeError, KeyError, TypeError) as exc:
            failures += 1
            on_review(collection_id, f"Collection {collection_id} cancel requires review: {exc}")
            try:  # best effort: the app then shows the reason and the manual button
                http_json("POST", base + "report_distribution_cancel_review", auth_headers,
                          {"p_collection_id": str(collection_id), "p_reason": str(exc)[:300]})
            except Exception:
                pass
            continue
        number = row.get("tally_voucher_number")
        on_verified(f"Cancelled Distribution Journal {number} in Tally" if result == "cancelled"
                    else f"Distribution Journal {number} was already cancelled in Tally")
    return 1 if failures else 0


def run_distribution_correction_worker(
    cfg: dict, auth_headers: dict, party_ledgers: dict[UUID, str],
    *, can_continue: Callable[[], bool] = lambda: True,
    should_try: Callable[[UUID], bool] = lambda _: True,
    on_verified: Callable[[str], None] = print,
    on_review: Callable[[UUID, str], None] = lambda _, message: print(message),
) -> int:
    """Send, to Tally, edits of posted collections that the Admin approved (when enabled in the database)."""
    from bridge import http_json

    base = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    try:  # not installed yet (404) or unreachable: posting is unaffected, try again next poll
        rows = http_json("POST", base + "list_distribution_correction_work", auth_headers, {}) or []
    except Exception:
        return 0
    failures = 0
    for row in rows:
        if not can_continue():
            break
        try:
            collection_id, approval_id = UUID(row["collection_id"]), UUID(row["approval_id"])
        except (KeyError, TypeError, ValueError):
            failures += 1  # not a correction row; never guess which voucher it means
            continue
        if not should_try(collection_id):
            continue
        try:
            verified = run_distribution_correction(
                collection_id=collection_id, approval_id=approval_id,
                cfg=cfg, auth_headers=auth_headers, party_ledgers=party_ledgers,
            )
        except OSError:
            raise  # Tally or the app is unreachable: nothing to review, the poller retries
        except (ValueError, RuntimeError, KeyError, TypeError) as exc:
            failures += 1
            on_review(collection_id, f"Collection {collection_id} correction requires review: {exc}")
            try:  # best effort: the app then shows the reason to the Admin
                http_json("POST", base + "report_distribution_correction_review", auth_headers, {
                    "p_collection_id": str(collection_id), "p_approval_id": str(approval_id),
                    "p_reason": str(exc)[:300],
                })
            except Exception:
                pass
            continue
        if verified is not None:
            on_verified(f"Updated Distribution Journal {verified.voucher_number} in Tally")
    return 1 if failures else 0


def run_distribution_worker(
    cfg: dict, auth_headers: dict, party_ledgers: dict[UUID, str],
    *, can_continue: Callable[[], bool] = lambda: True,
    should_try: Callable[[UUID], bool] = lambda _: True,
    on_verified: Callable[[str], None] = print,
    on_review: Callable[[UUID, str], None] = lambda _, message: print(message),
) -> int:
    """Process one bounded batch of new, approved collections."""
    from functools import lru_cache
    from bridge import fetch_ledgers, http_json

    @lru_cache(maxsize=1)
    def get_ledgers():
        return {ledger["name"] for ledger in fetch_ledgers(cfg, DISTRIBUTION_COMPANY, lambda _: None)}

    url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/list_distribution_posting_work"
    report_url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/report_distribution_posting_review"
    rows = http_json("POST", url, auth_headers, {}) or []
    failures = 0
    for row in rows:
        if not can_continue():
            break
        collection_id = UUID(row["collection_id"])
        if not should_try(collection_id):
            continue
        try:
            verified = run_distribution_pilot(
                collection_id=collection_id, cfg=cfg, auth_headers=auth_headers,
                party_ledgers=party_ledgers, get_ledgers=get_ledgers,
            )
            if verified is not None:
                on_verified(f"Verified Distribution Journal {verified.voucher_number}")
        except (ValueError, RuntimeError) as exc:
            failures += 1
            on_review(collection_id, f"Collection {collection_id} requires review: {exc}")
            try:  # best effort: let the app show why this collection is waiting
                http_json("POST", report_url, auth_headers, {"p_collection_id": str(collection_id), "p_reason": str(exc)[:300]})
            except Exception:
                pass
    if can_continue():
        failures += run_distribution_correction_worker(
            cfg, auth_headers, party_ledgers, can_continue=can_continue, should_try=should_try,
            on_verified=on_verified, on_review=on_review,
        )
    if can_continue():
        failures += run_distribution_cancel_worker(
            cfg, auth_headers, can_continue=can_continue, should_try=should_try,
            on_verified=on_verified, on_review=on_review,
        )
    if can_continue() and cfg.get("cashbank_posting_enabled") is True:
        from cashbank_journal import cashbank_account_ledgers, run_cashbank_worker
        try:
            account_ledgers = cashbank_account_ledgers(cfg)
        except ValueError as exc:  # reported at most once a minute by the desktop poller
            failures += 1
            if should_try(UUID(int=0)):
                on_review(UUID(int=0), f"Cash & Bank posting is not configured: {exc}")
        else:
            failures += run_cashbank_worker(
                cfg, auth_headers, account_ledgers, can_continue=can_continue, should_try=should_try,
                on_verified=on_verified, on_review=on_review,
            )
    if can_continue() and cfg.get("party_ledger_create_enabled") is True:
        import os

        from party_ledger import run_party_ledger_worker
        failures += run_party_ledger_worker(
            cfg, auth_headers, party_ledgers, config_path=cfg.get("_config_path") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json"),
            can_continue=can_continue, should_try=should_try, on_verified=on_verified, on_review=on_review,
        )
    return 1 if failures else 0


def main(argv: list[str] | None = None) -> int:
    """Run the separately enabled, single-collection posting pilot."""
    import argparse
    import json
    from pathlib import Path
    from urllib.parse import urlsplit

    from bridge import sb_login, use_tally_names

    parser = argparse.ArgumentParser(description=main.__doc__)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--collection-id", type=UUID)
    parser.add_argument("--automatic", action="store_true", help="process one scheduled batch")
    parser.add_argument("--party-id", type=UUID)
    parser.add_argument("--party-ledger")
    parser.add_argument("--approval-id", type=UUID, help="execute the specified correction approval")
    parser.add_argument("--previous-party-id", type=UUID)
    parser.add_argument("--previous-party-ledger")
    parser.add_argument("--confirm-live-post", action="store_true")
    args = parser.parse_args(argv)
    if not args.confirm_live_post:
        parser.error("--confirm-live-post is required to run the posting pilot")

    with args.config.open(encoding="utf-8-sig") as config:
        cfg = use_tally_names(json.load(config))
    tally = urlsplit(cfg["tally_url"])
    if (
        tally.scheme != "http"
        or tally.hostname not in {"localhost", "127.0.0.1", "::1"}
        or tally.username is not None
        or tally.path not in {"", "/"}
        or tally.query or tally.fragment
    ):
        parser.error("Run the pilot on the Tally host with a local HTTP endpoint")
    if urlsplit(cfg["supabase_url"]).scheme != "https":
        parser.error("The Bridge database URL must use HTTPS")
    if DISTRIBUTION_COMPANY not in cfg.get("companies", []) or DISTRIBUTION_COMPANY in cfg.get("use_selected_company", []):
        parser.error("The Bridge config must specify the Distribution company explicitly")

    if args.automatic:
        if any((args.collection_id, args.party_id, args.party_ledger, args.approval_id,
                args.previous_party_id, args.previous_party_ledger)):
            parser.error("Automatic mode cannot be combined with a single collection or correction")
        mappings = cfg.get("distribution_party_ledgers")
        if not isinstance(mappings, dict) or not mappings:
            parser.error("Configure distribution_party_ledgers before enabling the worker")
        if any(not isinstance(name, str) or not name.strip() for name in mappings.values()):
            parser.error("Every Distribution party mapping must have a ledger name")
        from nightly_sync import POSTING_LOCK, try_lock

        lock = try_lock(POSTING_LOCK)
        if lock is None:
            print("Another posting worker is already running.")
            return 4
        with lock:
            return run_distribution_worker(cfg, sb_login(cfg), {UUID(key): name for key, name in mappings.items()})

    if not args.collection_id or not args.party_id or not args.party_ledger:
        parser.error("Single-collection mode requires collection ID, party ID and party ledger")
    if bool(args.previous_party_id) != bool(args.previous_party_ledger):
        parser.error("Provide both previous party mapping arguments together")
    party_ledgers = {args.party_id: args.party_ledger}
    if args.previous_party_id:
        if not args.approval_id or args.previous_party_id == args.party_id:
            parser.error("The previous mapping is for a correction with a different party")
        party_ledgers[args.previous_party_id] = args.previous_party_ledger
    options = dict(collection_id=args.collection_id, cfg=cfg, auth_headers=sb_login(cfg), party_ledgers=party_ledgers)
    verified = (
        run_distribution_correction(approval_id=args.approval_id, **options)
        if args.approval_id else run_distribution_pilot(**options)
    )
    if verified is None:
        print("No unverified pilot collection is available for this account and reference.")
        return 2
    print(f"Verified in Tally: Journal {verified.voucher_number}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
