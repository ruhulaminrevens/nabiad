"""Post approved Distribution collections into the Tally company "Nabiad-Cash & Bank".

Each bank-account collection in scope (database: from cashbank_from_date; cash, bKash and
NAGAD never) gets one Journal in Nabiad-Cash & Bank:

    Dr  <bank ledger of the collection's account>   (from config "cashbank_account_ledgers")
    Cr  Nabiad Distribution Ltd.
    Narration: "<account> (<bank ledger>).......<party> #<first 8 characters of the collection id>"

Before the first send the Bridge looks for a hand entry of the same collection in that day's
Cash & Bank Day Book (Journal, Cr Nabiad Distribution Ltd. with the same amount, Dr the same
bank ledger, possibly split with a bank charge). If it finds one that no other collection has
claimed, it links it instead of posting. A hand entry with the same date and amount but a
different bank ledger stops the collection for the Admin's review, so nothing is doubled.

The database decides what to do (list_cashbank_posting_work): post, correct or cancel. Every
Tally write is reserved once in the database first and read back from Tally afterwards, the
same way as the Distribution posting. A reservation that Tally did not confirm is never sent
again; the app shows the reason to the Admin.
"""
import re

from collections.abc import Callable
from datetime import date
from decimal import Decimal
from uuid import UUID
from xml.etree.ElementTree import fromstring, tostring

from collection_journal import (
    CASHBANK_COMPANY, DISTRIBUTION_COMPANY, CollectionJournal, VerifiedJournal,
    build_cancel_import, build_journal_import, lookup_collection_journal, post_collection_journal,
    read_voucher_states, send_collection_journal, validate_cancel_import, validate_journal_import,
)

# The Distribution company's ledger inside Nabiad-Cash & Bank (Tally spells it "Nabiad Distribution LTD.").
CASHBANK_CREDIT_LEDGER = DISTRIBUTION_COMPANY
REFERENCE_PREFIX = "nabiad-cashbank-collection:"
MAX_AMOUNT = Decimal("999999999999.99")


def _clean(value: object, limit: int) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join("".join(ch for ch in value if ch.isprintable()).split())[:limit]


def cashbank_account_ledgers(cfg: dict) -> dict[str, str]:
    """Validated account -> Cash & Bank ledger mapping from the Bridge config (keys case-insensitive)."""
    if CASHBANK_COMPANY in cfg.get("use_selected_company", []):
        raise ValueError("Nabiad-Cash & Bank must be an explicit company, not the selected one")
    mappings = cfg.get("cashbank_account_ledgers")
    if not isinstance(mappings, dict) or not mappings:
        raise ValueError("cashbank_account_ledgers is empty")
    result = {}
    for account, ledger in mappings.items():
        key = _clean(account, 40).casefold()
        if not key or not isinstance(ledger, str) or not ledger.strip():
            raise ValueError("Every Cash & Bank account mapping needs an account and a ledger name")
        if key in result:
            raise ValueError(f"Account {account} is mapped twice")
        result[key] = ledger.strip()
    return result


def narration_text(account: str, ledger: str, party: str | None) -> str:
    """Owner's format: "BBL-1001 (BRAC Bank-...-91001).......Party name" (the Bridge adds " #code")."""
    head = f"{_clean(account, 40)} ({_clean(ledger, 80)})"
    party_text = _clean(party, 60)
    return f"{head}.......{party_text}" if party_text else head


def resolve_cashbank_ledgers(account: str | None, account_ledgers: dict[str, str], available: set[str]) -> tuple[str, str]:
    """(debit bank ledger, credit Distribution ledger), each existing exactly once in Nabiad-Cash & Bank."""
    key = _clean(account, 40).casefold()
    mapped = account_ledgers.get(key) if key else None
    if not mapped:
        raise ValueError(f"No Cash & Bank ledger is mapped for account {_clean(account, 40) or '-'}")
    debit = [name for name in available if name.casefold() == mapped.casefold()]
    credit = [name for name in available if name.casefold() == CASHBANK_CREDIT_LEDGER.casefold()]
    if len(debit) != 1:
        raise ValueError(f"Ledger {mapped} was not found once in {CASHBANK_COMPANY}")
    if len(credit) != 1:
        raise ValueError(f"Ledger {CASHBANK_CREDIT_LEDGER} was not found once in {CASHBANK_COMPANY}")
    if debit[0] == credit[0]:
        raise ValueError("The bank ledger and the Distribution ledger must differ")
    return debit[0], credit[0]


def cashbank_journal(
    collection_id: UUID, snapshot: dict, party: str | None,
    account_ledgers: dict[str, str], available: set[str],
) -> CollectionJournal:
    """The mirror Journal for one snapshot (date, party_id, amount, account) of the Distribution voucher."""
    amount = Decimal(str(snapshot["amount"]))
    if not amount.is_finite() or not Decimal("0") < amount <= MAX_AMOUNT or amount != amount.quantize(Decimal("0.01")):
        raise ValueError("The collection amount must be positive and use at most two decimal places")
    account = snapshot.get("account")
    debit, credit = resolve_cashbank_ledgers(account, account_ledgers, available)
    return CollectionJournal(
        reference=f"{REFERENCE_PREFIX}{collection_id}",
        company_name=CASHBANK_COMPANY,
        voucher_date=date.fromisoformat(snapshot["date"]),
        debit_ledger=debit,
        credit_ledger=credit,
        amount=amount,
        account=_clean(account, 40) or None,
        narration_text=narration_text(account, debit, party),
    )


def _same_voucher(found: VerifiedJournal, guid: str, master_id: str | None) -> bool:
    return found.guid == guid and (found.master_id or "") == (master_id or "")


OWN_CODE = re.compile(r" #[0-9a-f]{8}$")


def find_hand_entries(journal: CollectionJournal, tally_url: str, claimed: set[str]) -> tuple[list[VerifiedJournal], list[str]]:
    """Unclaimed hand entries of this collection in the day's Cash & Bank Day Book.

    Returns (exact matches: same bank ledger, other matches: described for the Admin)."""
    from bridge import USE_SELECTED_COMPANY, child_text, local, parse_root, request_xml, tally_post

    if journal.company_name != CASHBANK_COMPANY or CASHBANK_COMPANY in USE_SELECTED_COMPANY:
        raise ValueError("Hand entry lookup requires the explicit Cash & Bank company")
    day = journal.voucher_date.strftime("%d-%b-%Y")
    root = parse_root(tally_post(tally_url, request_xml(
        "Day Book", CASHBANK_COMPANY, {"SVCURRENTDATE": day, "SVFROMDATE": day, "SVTODATE": day})))
    if root.tag != "ENVELOPE" or any(
        local(node.tag) == "LINEERROR" or (local(node.tag) == "STATUS" and (node.text or "").strip() == "0")
        for node in root.iter()
    ):
        raise RuntimeError("Tally did not return a usable Cash & Bank Day Book")
    exact, other = [], []
    for voucher in root.iter():
        if local(voucher.tag) != "VOUCHER":
            continue
        guid = child_text(voucher, "GUID") or voucher.get("REMOTEID")
        number = child_text(voucher, "VOUCHERNUMBER")
        if (
            child_text(voucher, "DATE") != journal.voucher_date.strftime("%Y%m%d")
            or (child_text(voucher, "VOUCHERTYPENAME") or voucher.get("VCHTYPE")) != "Journal"
            or child_text(voucher, "ISCANCELLED").lower() == "yes" or child_text(voucher, "ISDELETED").lower() == "yes"
            or OWN_CODE.search((child_text(voucher, "NARRATION") or "").strip())
            or not guid or not number or guid in claimed
        ):
            continue
        try:
            entries = [(child_text(e, "LEDGERNAME"), Decimal(child_text(e, "AMOUNT")))
                       for e in voucher if local(e.tag) in ("ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST")]
        except ArithmeticError:
            continue
        if (journal.credit_ledger, journal.amount) not in entries:
            continue
        debits = [name for name, amount in entries if amount < 0]
        found = VerifiedJournal(journal, guid, number, child_text(voucher, "ALTERID") or None,
                                child_text(voucher, "MASTERID") or None)
        if journal.debit_ledger in debits:
            exact.append(found)
        else:
            other.append(f"Journal {number} ({', '.join(debits) or 'no debit'})")
    return exact, other


def run_cashbank_post(
    row: dict, journal: CollectionJournal, *, cfg: dict, rpc: Callable,
    claimed: set[str] | None = None, link_only: bool = False,
) -> tuple[str, VerifiedJournal] | None:
    """Link the hand entry, or create the voucher once (or finish a reserved one) and record it after reading it back.

    `claimed` (shared across the batch) collects every linked guid, so one hand entry is never used twice.
    With `link_only`, only an exact hand entry is linked; otherwise None is returned and nothing is sent.
    Returns ("linked" | "posted", voucher)."""
    collection_id = str(row["collection_id"])
    tally_url = cfg["tally_url"]
    if claimed is None:
        claimed = set()
    claimed.update(row.get("claimed_guids") or [])
    if row.get("reserved") is not True and not lookup_collection_journal(journal, tally_url):
        exact, other = find_hand_entries(journal, tally_url, claimed)
        for entry in exact:
            if rpc("record_cashbank_manual_match", {
                "p_collection_id": collection_id, "p_snapshot": row["snapshot"],
                "p_tally_guid": entry.guid, "p_voucher_number": entry.voucher_number,
                "p_alter_id": entry.alter_id, "p_master_id": entry.master_id,
            }) is True:
                claimed.add(entry.guid)
                return "linked", entry
        if link_only:
            return None
        if exact:
            raise RuntimeError("A matching hand entry exists in Cash & Bank but could not be linked. Check it in Tally.")
        if other:
            raise ValueError("A hand entry with the same date and amount uses another bank ledger: "
                             + "; ".join(other)[:200] + ". Check it in Tally.")
    verified = post_collection_journal(
        journal,
        lookup=lambda _company, _reference: lookup_collection_journal(journal, tally_url),
        reserve_first_send=lambda _: rpc("reserve_cashbank_send", {
            "p_collection_id": collection_id, "p_snapshot": row["snapshot"],
        }) is True,
        send=lambda pending: send_collection_journal(pending, tally_url),
    )
    if rpc("confirm_cashbank_send", {
        "p_collection_id": collection_id, "p_tally_guid": verified.guid,
        "p_voucher_number": verified.voucher_number,
        "p_alter_id": verified.alter_id, "p_master_id": verified.master_id,
    }) is not True:
        raise RuntimeError("The Cash & Bank voucher exists in Tally but Nabiad could not save it")
    return "posted", verified


def run_cashbank_correction(
    row: dict, before: CollectionJournal, after: CollectionJournal, *, cfg: dict, rpc: Callable,
) -> VerifiedJournal:
    """Alter the same mirror voucher (same GUID and Master ID) to the corrected values."""
    from bridge import tally_post

    collection_id = str(row["collection_id"])
    guid, master_id = row.get("tally_guid") or "", row.get("tally_master_id") or ""
    alter_id = row.get("tally_alter_id") or ""
    tally_url = cfg["tally_url"]
    if not guid or not master_id.isascii() or not master_id.isdecimal() or not alter_id:
        raise ValueError("The Cash & Bank voucher identity is incomplete")

    def altered() -> VerifiedJournal | None:
        matches = lookup_collection_journal(after, tally_url)
        if (
            len(matches) == 1 and _same_voucher(matches[0], guid, master_id)
            and matches[0].alter_id and matches[0].alter_id != alter_id
        ):
            return matches[0]
        return None

    if row.get("reserved") is True:
        verified = altered()
        if verified is None:
            raise RuntimeError("A Cash & Bank update was attempted but is not visible. Check the voucher in Tally.")
    else:
        current = lookup_collection_journal(before, tally_url)
        if len(current) != 1 or not _same_voucher(current[0], guid, master_id) or current[0].alter_id != alter_id:
            raise RuntimeError("The Cash & Bank voucher changed in Tally. Check it before it is updated.")
        envelope = fromstring(build_journal_import(after))
        voucher = envelope.find("BODY/DATA/TALLYMESSAGE/VOUCHER")
        voucher.attrib.update({
            "ACTION": "Alter", "DATE": before.voucher_date.strftime("%d-%b-%Y"),
            "TAGNAME": "Master ID", "TAGVALUE": master_id,
        })
        if rpc("reserve_cashbank_correction", {
            "p_collection_id": collection_id, "p_snapshot": row["snapshot"], "p_alter_id": alter_id,
        }) is not True:
            raise RuntimeError("This Cash & Bank update may already have been attempted. Check Tally first.")
        validate_journal_import(tally_post(tally_url, tostring(envelope, encoding="unicode")), alteration=True)
        verified = altered()
        if verified is None:
            raise RuntimeError("Tally did not confirm the update on the Cash & Bank voucher")
    if rpc("confirm_cashbank_correction", {
        "p_collection_id": collection_id, "p_guid": verified.guid, "p_master_id": verified.master_id,
        "p_voucher_number": verified.voucher_number, "p_alter_id": verified.alter_id,
    }) is not True:
        raise RuntimeError("The Cash & Bank update is in Tally but Nabiad could not save it")
    return verified


def run_cashbank_cancel(row: dict, *, cfg: dict, rpc: Callable) -> str:
    """Cancel the mirror voucher of a cancelled collection. Returns "cancelled" or "already"."""
    from bridge import tally_post

    collection_id = UUID(str(row["collection_id"]))
    guid, master_id = row.get("tally_guid") or "", row.get("tally_master_id") or ""
    voucher_number = row.get("tally_voucher_number") or ""
    voucher_date = date.fromisoformat(row["snapshot"]["date"])
    short_code = str(collection_id).replace("-", "")[:8]
    if not guid or not voucher_number:
        raise ValueError("The Cash & Bank voucher identity is incomplete")

    def current():
        states = read_voucher_states(CASHBANK_COMPANY, voucher_date, guid, cfg["tally_url"])
        if len(states) != 1:
            raise RuntimeError("The Cash & Bank voucher was not found once. Check it in Tally.")
        state = states[0]
        own = state.narration.strip().endswith(f" #{short_code}")
        if state.voucher_number != voucher_number or (state.master_id or "") != master_id or not (own or state.cancelled):
            raise RuntimeError("The Cash & Bank voucher no longer matches this collection. Check it in Tally.")
        return state

    def confirm(result):
        if rpc("confirm_cashbank_cancel", {"p_collection_id": str(collection_id), "p_tally_guid": guid}) is not True:
            raise RuntimeError("Tally shows the Cash & Bank voucher cancelled, but Nabiad could not save it")
        return result

    state = current()
    if state.cancelled:
        return confirm("already")
    if row.get("reserved") is True:
        raise RuntimeError("A Cash & Bank cancel was attempted but is not visible. Check the voucher in Tally.")
    payload = build_cancel_import(CASHBANK_COMPANY, voucher_date, master_id, state.narration).decode("utf-8")
    if rpc("reserve_cashbank_cancel", {"p_collection_id": str(collection_id)}) is not True:
        raise RuntimeError("This Cash & Bank cancel may already have been attempted. Check the voucher in Tally.")
    validate_cancel_import(tally_post(cfg["tally_url"], payload))
    if not current().cancelled:
        raise RuntimeError("Tally did not show the Cash & Bank voucher as cancelled. Check it in Tally.")
    return confirm("cancelled")


def run_cashbank_worker(
    cfg: dict, auth_headers: dict, account_ledgers: dict[str, str],
    *, can_continue: Callable[[], bool] = lambda: True,
    should_try: Callable[[UUID], bool] = lambda _: True,
    on_verified: Callable[[str], None] = print,
    on_review: Callable[[UUID, str], None] = lambda _, message: print(message),
    get_ledgers: Callable[[], set[str]] | None = None,
) -> int:
    """Process one bounded batch of Cash & Bank mirror work (when enabled in the database)."""
    from functools import lru_cache
    from bridge import fetch_ledgers, http_json

    base = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"

    def rpc(name, payload):
        return http_json("POST", base + name, auth_headers, payload)

    if get_ledgers is None:
        @lru_cache(maxsize=1)
        def get_ledgers():
            return {ledger["name"] for ledger in fetch_ledgers(cfg, CASHBANK_COMPANY, lambda _: None)}

    try:  # not installed yet (404) or unreachable: Distribution posting is unaffected, try again next poll
        rows = rpc("list_cashbank_posting_work", {}) or []
    except Exception:
        return 0
    failures = 0
    claimed: set[str] = set()
    for row in rows:
        claimed.update(row.get("claimed_guids") or [] if isinstance(row, dict) else [])
    # Pass 1: link every exact hand entry first, so a hand entry of one collection is never
    # mistaken for "another bank ledger" of a different collection with the same date and amount.
    linked: set[str] = set()
    for row in rows:
        if not can_continue():
            break
        try:
            collection_id = UUID(str(row["collection_id"]))
            if row["kind"] != "post" or row.get("reserved") is True or not should_try(collection_id):
                continue
            journal = cashbank_journal(collection_id, row["snapshot"], row.get("party"), account_ledgers, get_ledgers())
            result = run_cashbank_post(row, journal, cfg=cfg, rpc=rpc, claimed=claimed, link_only=True)
        except OSError:
            raise
        except (ValueError, RuntimeError, KeyError, TypeError):
            continue  # reported by pass 2
        if result:
            linked.add(str(collection_id))
            on_verified(f"Linked Cash & Bank hand entry Journal {result[1].voucher_number}")
    for row in rows:
        if not can_continue():
            break
        if isinstance(row, dict) and str(row.get("collection_id")) in linked:
            continue
        try:
            collection_id, kind = UUID(str(row["collection_id"])), row["kind"]
        except (KeyError, TypeError, ValueError):
            failures += 1
            continue
        if not should_try(collection_id):
            continue
        try:
            if kind == "post":
                journal = cashbank_journal(collection_id, row["snapshot"], row.get("party"), account_ledgers, get_ledgers())
                result, verified = run_cashbank_post(row, journal, cfg=cfg, rpc=rpc, claimed=claimed)
                on_verified(f"Linked Cash & Bank hand entry Journal {verified.voucher_number}" if result == "linked"
                            else f"Verified Cash & Bank Journal {verified.voucher_number}")
            elif kind == "correct":
                available = get_ledgers()
                before = cashbank_journal(collection_id, row["previous"], row.get("party"), account_ledgers, available)
                after = cashbank_journal(collection_id, row["snapshot"], row.get("party"), account_ledgers, available)
                verified = run_cashbank_correction(row, before, after, cfg=cfg, rpc=rpc)
                on_verified(f"Updated Cash & Bank Journal {verified.voucher_number} in Tally")
            elif kind == "cancel":
                result = run_cashbank_cancel(row, cfg=cfg, rpc=rpc)
                number = row.get("tally_voucher_number")
                on_verified(f"Cancelled Cash & Bank Journal {number} in Tally" if result == "cancelled"
                            else f"Cash & Bank Journal {number} was already cancelled in Tally")
            else:
                failures += 1
                continue
        except OSError:
            raise  # Tally or the app is unreachable: nothing to review, the poller retries
        except (ValueError, RuntimeError, KeyError, TypeError) as exc:
            failures += 1
            on_review(collection_id, f"Collection {collection_id} Cash & Bank {kind} requires review: {exc}")
            try:  # best effort: the app then shows the reason to the Admin
                rpc("report_cashbank_review", {
                    "p_collection_id": str(collection_id), "p_kind": kind, "p_reason": str(exc)[:300],
                })
            except Exception:
                pass
    return 1 if failures else 0
