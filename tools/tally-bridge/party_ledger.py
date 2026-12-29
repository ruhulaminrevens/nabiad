"""New Party ledgers (Bridge 1.8.0, schema_party_requests.sql): create approved party requests as Tally ledgers.

The app queues a request once Admin / Staff approve it. For each queued request this worker:
  1. reserves it (reserve_party_ledger), so two Bridges never work on the same row;
  2. reads the Distribution ledgers and groups from TallyPrime; a ledger of that name already there is linked, never
     made twice; a missing group stops the row with a reason;
  3. sends one ledger master (Create) under the requested group: opening 0, bill-wise on, address, contact, mobile;
  4. reads the ledgers back and requires the ledger under that group (also when Tally's answer was unreadable);
  5. writes the ledger to the app's Tally mirror, adds the party to distribution_party_ledgers in config.json, so the
     next approved collection posts, and reports created / exists / failed (report_party_ledger_result).
Off unless the Admin switch in the app and party_ledger_create_enabled in config.json are both on.
"""

from collections.abc import Callable
from uuid import UUID
from xml.etree.ElementTree import Element, ParseError, SubElement, fromstring, tostring

from collection_journal import DISTRIBUTION_COMPANY, describe_import_result

MAX_NAME = 99


def clean(value, limit):
    if not isinstance(value, str):
        return ""
    return " ".join("".join(ch for ch in value if ch.isprintable()).split())[:limit]


def build_ledger_import(company: str, name: str, parent: str, *, address: str = "", contact: str = "", phone: str = "") -> bytes:
    """One company-scoped ledger master (Create). Only the Distribution company is allowed."""
    if company != DISTRIBUTION_COMPANY:
        raise ValueError("Company is outside the party ledger scope")
    name, parent = clean(name, MAX_NAME), clean(parent, 120)
    if len(name) < 3 or not parent or any(ch in name for ch in '<>&"'):
        raise ValueError("Party ledger name or group is not valid")
    from bridge import tally_name

    envelope = Element("ENVELOPE")
    header = SubElement(envelope, "HEADER")
    for tag, value in (("VERSION", "1"), ("TALLYREQUEST", "Import"), ("TYPE", "Data"), ("ID", "All Masters")):
        SubElement(header, tag).text = value
    body = SubElement(envelope, "BODY")
    SubElement(SubElement(SubElement(body, "DESC"), "STATICVARIABLES"), "SVCURRENTCOMPANY").text = tally_name(company)
    ledger = SubElement(SubElement(SubElement(body, "DATA"), "TALLYMESSAGE"), "LEDGER", {"NAME": name, "ACTION": "Create"})
    SubElement(SubElement(ledger, "NAME.LIST", {"TYPE": "String"}), "NAME").text = name
    SubElement(ledger, "PARENT").text = parent
    SubElement(ledger, "ISBILLWISEON").text = "Yes"
    SubElement(ledger, "OPENINGBALANCE").text = "0"
    lines = [clean(part, 60) for part in (address or "").replace("\r", "\n").replace(",", "\n").split("\n")]
    lines = [line for line in lines if line][:4]
    if lines:
        addr = SubElement(ledger, "ADDRESS.LIST", {"TYPE": "String"})
        for line in lines:
            SubElement(addr, "ADDRESS").text = line
    if clean(contact, 100):
        SubElement(ledger, "LEDGERCONTACT").text = clean(contact, 100)
    if clean(phone, 40):
        SubElement(ledger, "LEDGERMOBILE").text = clean(phone, 40)
    return tostring(envelope, encoding="utf-8")


def validate_ledger_import(response: str) -> None:
    """Require exactly one created master and nothing else."""
    try:
        root = fromstring(response)
    except ParseError as exc:
        raise RuntimeError("Tally returned an unreadable ledger response") from exc
    result = root.find("BODY/DATA/IMPORTRESULT") if root.tag == "ENVELOPE" else (root if root.tag == "RESPONSE" else None)
    success = root.findtext("HEADER/STATUS") == "1" if root.tag == "ENVELOPE" else result is not None
    if (not success or result is None or root.find(".//LINEERROR") is not None or result.findtext("CREATED") != "1"
            or any(result.findtext(tag, "0") != "0" for tag in ("ALTERED", "DELETED", "COMBINED", "IGNORED", "ERRORS", "CANCELLED"))):
        raise RuntimeError(f"Tally did not confirm one new ledger ({describe_import_result(root)})")


def add_party_mapping(path: str, party_id: str, ledger: str) -> bool:
    """Add one party -> ledger pair to distribution_party_ledgers in config.json (atomic write; existing pairs kept)."""
    import json
    import os

    with open(path, encoding="utf-8") as f:
        cfg = json.load(f)
    mappings = cfg.get("distribution_party_ledgers")
    if not isinstance(mappings, dict):
        mappings = {}
    if mappings.get(party_id) == ledger:
        return False
    mappings[party_id] = ledger
    cfg["distribution_party_ledgers"] = mappings
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)
    return True


def run_party_ledger_worker(
    cfg: dict, auth_headers: dict, party_ledgers: dict, *, config_path: str | None = None,
    can_continue: Callable[[], bool] = lambda: True,
    should_try: Callable[[UUID], bool] = lambda _: True,
    on_verified: Callable[[str], None] = print,
    on_review: Callable[[UUID, str], None] = lambda _, message: print(message),
    post: Callable[[str, str], str] | None = None,
) -> int:
    """Process one bounded batch of approved party requests. Returns the number of failures."""
    if cfg.get("party_ledger_create_enabled") is not True:
        return 0
    from bridge import fetch_groups, fetch_ledgers, http_json, sb_upsert, tally_post

    send = post or tally_post
    rpc = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/"
    rows = http_json("POST", rpc + "list_party_ledger_work", auth_headers, {}) or []
    if not rows:
        return 0
    quiet = lambda _: None  # noqa: E731
    ledgers = {row["name"].casefold(): row for row in fetch_ledgers(cfg, DISTRIBUTION_COMPANY, quiet)}
    groups = None
    failures = 0
    for row in rows:
        if not can_continue():
            break
        rid = UUID(row["id"])
        if not should_try(rid) or row.get("company") != DISTRIBUTION_COMPANY:
            continue
        if http_json("POST", rpc + "reserve_party_ledger", auth_headers, {"p_id": str(rid)}) is not True:
            continue
        name, parent = clean(row.get("name"), MAX_NAME), clean(row.get("grp"), 120)
        try:
            found = ledgers.get(name.casefold())
            status = "exists"
            if found is None:
                if groups is None:
                    groups = {g["name"].casefold(): g["name"] for g in fetch_groups({**cfg, "pause_seconds": 0}, DISTRIBUTION_COMPANY, quiet)}
                if parent.casefold() not in groups:
                    raise ValueError(f"Group '{parent}' is not in Tally")
                payload = build_ledger_import(DISTRIBUTION_COMPANY, name, groups[parent.casefold()], address=row.get("address") or "",
                                              contact=row.get("contact_person") or "", phone=row.get("phone") or "")
                send_error = None
                try:
                    validate_ledger_import(send(cfg["tally_url"], payload.decode("utf-8")))
                except RuntimeError as exc:  # the answer may be unreadable although Tally made the ledger: read back first
                    send_error = exc
                ledgers = {r["name"].casefold(): r for r in fetch_ledgers(cfg, DISTRIBUTION_COMPANY, quiet)}
                found = ledgers.get(name.casefold())
                if found is None:
                    raise send_error or RuntimeError("Tally did not show the new ledger after the import")
                if (found.get("parent") or "").casefold() != parent.casefold():
                    raise RuntimeError(f"Ledger is under '{found.get('parent')}', not '{parent}'")
                status = "created"
            sb_upsert(cfg, auth_headers, "tally_ledgers", [{"company": DISTRIBUTION_COMPANY, "name": found["name"], "parent": found.get("parent")}], "company,name")
            if row.get("party_id"):
                party_ledgers[UUID(row["party_id"])] = found["name"]
                if config_path:
                    try:
                        add_party_mapping(config_path, str(UUID(row["party_id"])), found["name"])
                    except (OSError, ValueError) as exc:  # the ledger is made; only the saved mapping is missing
                        on_review(rid, f"Party ledger {found['name']} is in Tally but config.json was not updated ({type(exc).__name__}); add its mapping by hand")
            http_json("POST", rpc + "report_party_ledger_result", auth_headers, {"p_id": str(rid), "p_status": status})
            on_verified(f"Party ledger {status}: {found['name']}")
        except (ValueError, RuntimeError, OSError, KeyError) as exc:
            failures += 1
            reason = str(exc)[:300] or type(exc).__name__
            on_review(rid, f"Party ledger request {rid} needs the Admin: {reason}")
            try:
                http_json("POST", rpc + "report_party_ledger_result", auth_headers, {"p_id": str(rid), "p_status": "failed", "p_error": reason})
            except Exception:  # noqa: BLE001 - the row stays 'sending'; the Admin can send it again
                pass
    return failures
