#!/usr/bin/env python3
"""Nabiad Bridge: read-only copy of TallyPrime data into Supabase (Phase 1).

Safety rules built in (Tally crashed once on a custom TDL query, 24-11-2026):
  * Only Tally's own standard reports ("List of Accounts" for ledgers and groups, "Day Book", and "Stock Summary" when
    stock_snapshot is on). No custom TDL, no import/write requests. Live sync (live_sync.py) adds one documented request
    without TDL: four fields of the Company object.
  * One request at a time, a pause between requests, date ranges in small chunks.
  * First connection error stops the whole run: a crashed Tally is never hammered.
  * Only companies listed in the config are touched.
  * Talking to the real Tally port 9000 needs --confirm-live. Default is a dry run: JSON files only, nothing uploaded.
Credentials come from the environment (TALLY_BRIDGE_EMAIL / TALLY_BRIDGE_PASSWORD), never from the repo or the config file.
"""
import argparse, datetime as dt, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

VERSION = "0.5.1"
STOCK_DEFAULT = True  # month-end closing stock is read for every company unless "stock_snapshot" in the config says otherwise
# (owner-approved 2026-12-02 after the one-company test matched Tally's own closing stock exactly)
TREE_VERSION = 2  # 2: openings on the start date (live_openings); bump to make every company re-read ledgers + group tree once on the next run


class RenameFailed(Exception):
    """A master renamed in Tally could not be renamed in the database (live sync)."""


class DataMismatch(Exception):
    """Tally answered for a different date than requested; the data cannot be trusted."""


class TallyDown(OSError):
    """Tally did not answer (closed, crashed or unreachable). The run must stop."""


USE_SELECTED_COMPANY = set()  # filled from config "use_selected_company" in main()


def esc(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;"))


# A company renamed in Tally keeps its first name in the app, the database and the posting (that name is its key). This is the
# name Tally knows it by now: {first name: name in Tally}. Kept in config.json as "tally_names", found by live_sync.adopt_names.
TALLY_NAMES = {}


def use_tally_names(cfg):
    global TALLY_NAMES
    names = cfg.get("tally_names")
    TALLY_NAMES = {k: v for k, v in names.items() if isinstance(v, str) and v.strip()} if isinstance(names, dict) else {}
    return cfg


def tally_name(company):
    """The name to use when talking to Tally."""
    return TALLY_NAMES.get(company, company)


def request_xml(report, company, extra=None):
    """Standard export request. `extra` holds static variables such as SVFROMDATE."""
    sv = {"SVEXPORTFORMAT": "$$SysName:XML", "SVCURRENTCOMPANY": tally_name(company), **(extra or {})}
    if company in USE_SELECTED_COMPANY:
        # Tally cannot set a company whose name has " & " via XML ("Could not set SVCurrentCompany": it drops the spaces
        # around "&"). For those, send no company: Tally answers for the company selected in its Gateway.
        del sv["SVCURRENTCOMPANY"]
    body = "".join(f"<{k}>{esc(v)}</{k}>" for k, v in sv.items())
    return ("<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE>"
            f"<ID>{esc(report)}</ID></HEADER><BODY><DESC><STATICVARIABLES>{body}</STATICVARIABLES></DESC></BODY></ENVELOPE>")


def tally_post(url, xml, timeout=120):
    req = urllib.request.Request(url, data=xml.encode("utf-8"), method="POST",
                                 headers={"Content-Type": "text/xml; charset=utf-8"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return decode(r.read())
    except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as e:
        raise TallyDown(f"Tally did not answer: {e}") from e


def decode(raw):
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff") or b"\x00" in raw[:100]:
        return raw.decode("utf-16", errors="replace")
    return raw.decode("utf-8-sig", errors="replace")


_BAD_REF = re.compile(r"&#(?:x[0-9a-fA-F]+|\d+);")


def clean_xml(text):
    """Tally can emit control characters (for example &#4;) that XML parsers reject."""
    def keep(m):
        s = m.group(0)[2:-1]
        n = int(s[1:], 16) if s[:1] in "xX" else int(s)
        return m.group(0) if n in (9, 10, 13) or n >= 32 else ""
    text = _BAD_REF.sub(keep, text)
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)


def local(tag):
    return tag.rsplit("}", 1)[-1]


def parse_root(text):
    return ET.fromstring(clean_xml(text).encode("utf-8"))


def child_text(el, name):
    for c in el:
        if local(c.tag) == name:
            return (c.text or "").strip()
    return ""


def has_child(el, name):
    return any(local(c.tag) == name for c in el)


def parse_ledgers(text, company):
    """Ledger masters. The master's OPENINGBALANCE (negative = debit, as in vouchers) is kept as `opening` when Tally
    sends it; the key is then present on every row (None where a ledger has none), so one upload has one shape."""
    out, seen, any_open = [], set(), False
    for el in parse_root(text).iter():
        if local(el.tag) == "LEDGER" and el.get("NAME") and el.get("NAME") not in seen:
            seen.add(el.get("NAME"))
            row = {"company": company, "name": el.get("NAME"), "parent": child_text(el, "PARENT") or None}
            if has_child(el, "OPENINGBALANCE"):
                any_open = True
                t = child_text(el, "OPENINGBALANCE")
                row["opening"] = num(t) if t else 0.0
            out.append(row)
    if any_open:
        for r in out:
            r.setdefault("opening", None)
    return out


def parse_groups(text, company):
    """Group masters (the Tally group tree). Primary groups come with an empty parent or "Primary" (Tally writes
    "&#4; Primary"; the control character is dropped by clean_xml); both are stored as no parent."""
    out, seen = [], set()
    for el in parse_root(text).iter():
        if local(el.tag) == "GROUP" and el.get("NAME") and el.get("NAME") not in seen:
            seen.add(el.get("NAME"))
            parent = child_text(el, "PARENT")
            out.append({"company": company, "name": el.get("NAME"), "parent": None if parent in ("", "Primary") else parent})
    return out


def parse_master_ids(text, tag):
    """{GUID: name} of the LEDGER or GROUP masters. The GUID stays the same when a master is renamed in Tally."""
    out = {}
    for el in parse_root(text).iter():
        if local(el.tag) == tag and el.get("NAME"):
            guid = child_text(el, "GUID")
            if guid:
                out[guid] = el.get("NAME")
    return out


def parse_stock_total(text):
    """Closing value from Tally's standard Stock Summary report: the sum of the top-level closing amounts (DSPCLAMTA).
    Tally shows stock as a debit (negative); the stored value is positive. None when the report has no amounts."""
    vals = [num(el.text) for el in parse_root(text).iter() if local(el.tag) == "DSPCLAMTA" and (el.text or "").strip()]
    if not vals:
        return None
    return round(abs(sum(vals)), 2)


def num(s):
    """Tally amount text -> float. Foreign-currency amounts look like '-$ 12,000.00 @ Rs 110/$ = -Rs 1,320,000.00':
    the figure after the last '=' is the base-currency (company) amount, which is the one that balances the voucher."""
    if not s:
        return 0.0
    t = s.split("=")[-1]
    m = re.search(r"(-?)\s*[^\d\-.,]*?(-?)\s*(\d[\d,]*(?:\.\d+)?|\.\d+)", t)
    if not m:
        return 0.0
    try:
        v = float(m.group(3).replace(",", ""))
    except ValueError:
        return 0.0
    return -v if (m.group(1) or m.group(2)) else v


def tally_date(s):
    return f"{s[0:4]}-{s[4:6]}-{s[6:8]}" if re.fullmatch(r"\d{8}", s or "") else None


def add_inventory_postings(voucher_el, entries):
    """Item-invoice vouchers (Sales, Purchase, Credit/Debit Note) keep the sales/purchase ledger posting inside
    ALLINVENTORYENTRIES > ACCOUNTINGALLOCATIONS, not among the direct ledger entries, so the voucher looks one-sided.
    Those postings are summed per ledger and added only when they bring the voucher closer to balance
    (a voucher that already balances, or where they would not help, is left exactly as it was)."""
    extra = {}
    for inv in voucher_el:
        if not local(inv.tag).startswith(("ALLINVENTORYENTRIES", "INVENTORYENTRIES")):
            continue
        for al in inv:
            if local(al.tag).startswith("ACCOUNTINGALLOCATIONS"):
                name = child_text(al, "LEDGERNAME")
                if name:
                    extra[name] = extra.get(name, 0.0) + num(child_text(al, "AMOUNT"))
    if not extra:
        return entries
    merged = entries + [{"ledger": n, "amount": round(a, 2)} for n, a in extra.items() if abs(a) >= 0.005]
    if abs(sum(e["amount"] for e in merged)) < abs(sum(e["amount"] for e in entries)) - 0.005:
        return merged
    return entries


# Tally does not tell apart company names that differ only in capital letters. The app and the posting know these by this spelling.
APP_COMPANY_NAMES = ("Nabiad-Cash & Bank", "Nabiad Distribution Ltd.")


def app_company(name):
    """The app's own name of a company: its spelling, or the first name of a renamed one (other names come back unchanged)."""
    renamed = next((k for k, v in TALLY_NAMES.items() if v.strip().casefold() == name.strip().casefold()), None)
    return renamed or next((a for a in APP_COMPANY_NAMES if a.casefold() == name.strip().casefold()), name)


def clean_companies(cfg):
    """One line per Tally book: names that differ only in capital letters are one company, under the app's spelling, else the
    first one in the list. Without this the same book is read twice and its entries are kept twice."""
    use_tally_names(cfg)
    keep = {}
    for c in cfg.get("companies") or []:
        keep.setdefault(c.strip().casefold(), app_company(c))
    name = lambda c: keep.get(c.strip().casefold(), app_company(c))
    old = cfg.get("companies") or []
    cfg["companies"] = list(keep.values())
    starts = cfg.get("company_start_dates")
    if isinstance(starts, dict):       # a dropped spelling's date counts only when the kept spelling was not in the list
        cfg["company_start_dates"] = {**{name(c): d for c, d in starts.items() if name(c) not in old}, **{c: d for c, d in starts.items() if name(c) == c}}
    ic = cfg.get("intercompany_ledgers")
    if isinstance(ic, dict):
        cfg["intercompany_ledgers"] = {**{now: c for c, now in TALLY_NAMES.items() if c in ic.values()},
                                       **{k: name(v) if isinstance(v, str) else v for k, v in ic.items()}}
    return cfg


def parse_vouchers(text, company, intercompany=None):
    ic = {k.strip().lower(): v for k, v in (intercompany or {}).items()}
    out = []
    for el in parse_root(text).iter():
        if local(el.tag) != "VOUCHER":
            continue
        vdate = tally_date(child_text(el, "DATE"))
        guid = child_text(el, "GUID") or el.get("REMOTEID") or ""
        if not vdate or not guid:
            continue  # cannot be identified safely; skipped, counted by the caller
        entries = []
        for c in el:
            if local(c.tag).startswith(("ALLLEDGERENTRIES", "LEDGERENTRIES")):
                name = child_text(c, "LEDGERNAME")
                if name:
                    entries.append({"ledger": name, "amount": num(child_text(c, "AMOUNT"))})
        entries = add_inventory_postings(el, entries)
        counter = next((ic[e["ledger"].strip().lower()] for e in entries
                        if e["ledger"].strip().lower() in ic and ic[e["ledger"].strip().lower()] != company), None)
        optional = child_text(el, "ISOPTIONAL").lower() == "yes"   # in the Day Book, but in no balance of Tally: kept like a cancelled one until it is made regular
        out.append({
            "company": company, "guid": guid, "vdate": vdate,
            "vtype": child_text(el, "VOUCHERTYPENAME") or el.get("VCHTYPE"),
            "vno": child_text(el, "VOUCHERNUMBER") or None,
            "narration": (("Optional in Tally. " if optional else "") + child_text(el, "NARRATION")).strip() or None,
            "amount": round(sum(-e["amount"] for e in entries if e["amount"] < 0), 2),
            "entries": entries, "counter_company": counter,
            "alter_id": int(child_text(el, "ALTERID") or 0) or None,
            "cancelled": optional or child_text(el, "ISCANCELLED").lower() == "yes",
            "deleted": False,
        })
    return out


def ymd(d):
    return d.strftime("%Y%m%d")


def daterange(d1, d2):
    d = d1
    while d <= d2:
        yield d
        d += dt.timedelta(days=1)


def company_cfg(cfg, company):
    """Config for one company: `company_start_dates` can give a later start (e.g. companies split off on 2026-01-01)."""
    c = dict(cfg)
    c["start_date"] = (cfg.get("company_start_dates") or {}).get(company, cfg.get("start_date", "2016-01-01"))
    return c


def plan_days(cfg, st, today):
    """Nightly plan as contiguous day segments: [recent window, next slice of history].
    The history slice moves forward a little each night and wraps around, so even a years-old edit
    is picked up within one cycle. Returns (segments, next_cursor)."""
    start = dt.date.fromisoformat(cfg.get("start_date", "2016-01-01"))
    win = max(1, int(cfg.get("window_days", 60)))
    win_start = today - dt.timedelta(days=win - 1)
    segments = [list(daterange(win_start, today))]
    hist_end = win_start - dt.timedelta(days=1)
    n = int(cfg.get("deep_days", 150))
    cur = dt.date.fromisoformat(st["deep_cursor"]) if st.get("deep_cursor") else start
    if cur < start or cur > hist_end:
        cur = start
    deep = []
    while len(deep) < n and cur <= hist_end:
        deep.append(cur)
        cur += dt.timedelta(days=1)
    nxt = start if cur > hist_end else cur
    if deep:
        segments.append(deep)
    return segments, nxt


def fetch_day(cfg, company, day, log, raw_dir=None, strict=False):
    """One standard Day Book request. strict=True refuses an error answer (company not loaded) instead of reading it as an empty day. This Tally ignores SVFROMDATE/SVTODATE and follows SVCURRENTDATE
    (verified 24-11-2026), and keeps that value inside its XML session afterwards (the Gateway date is unaffected)."""
    time.sleep(cfg.get("pause_seconds", 2))
    label = day.strftime("%d-%b-%Y")
    text = tally_post(cfg["tally_url"], request_xml("Day Book", company, {"SVCURRENTDATE": label, "SVFROMDATE": label, "SVTODATE": label}))
    if raw_dir:
        save_raw(raw_dir, company, f"daybook_{ymd(day)}", text)
    if strict:
        from collection_journal import _daybook_error
        err = _daybook_error(parse_root(text))
        if err:
            raise RuntimeError(f"{company}: Tally did not return the Day Book ({err})")
    got = parse_vouchers(text, company, cfg.get("intercompany_ledgers"))
    wrong = sorted({v["vdate"] for v in got if v["vdate"] != str(day)})
    if wrong:
        raise DataMismatch(f"asked for {day} but Tally returned {wrong}. Nothing more is written or uploaded.")
    log(f"{company}: {day} -> {len(got)} vouchers")
    return got


def fetch_range(cfg, company, first, last):
    """All vouchers of first..last in one request. Tally's own "Voucher Register" follows SVFROMDATE/SVTODATE, which the Day Book ignores.
    Checked on the real Tally 2027-01-02: the same vouchers and fields as one Day Book per day. Many different Day Book dates in
    one Tally run seem to end in "Temporary overflow of TALLY limits", so long periods are read this way."""
    time.sleep(cfg.get("pause_seconds", 2))
    text = tally_post(cfg["tally_url"], request_xml("Voucher Register", company, {"SVFROMDATE": first.strftime("%d-%b-%Y"), "SVTODATE": last.strftime("%d-%b-%Y")}))
    from collection_journal import _daybook_error
    err = _daybook_error(parse_root(text))
    if err:
        raise RuntimeError(f"{company}: Tally did not return the Voucher Register ({err})")
    got = parse_vouchers(text, company, cfg.get("intercompany_ledgers"))
    wrong = sorted({v["vdate"] for v in got if not str(first) <= v["vdate"] <= str(last)})
    if wrong:
        raise DataMismatch(f"asked for {first}..{last} but Tally returned {wrong[:5]}. Nothing more is written or uploaded.")
    return got


def fetch_ledgers(cfg, company, log, raw_dir=None, ids=None):
    """Ledger masters. `ids` (a dict), when given, is filled with {GUID: name}."""
    log(f"{company}: ledgers")
    text = tally_post(cfg["tally_url"], request_xml("List of Accounts", company, {"ACCOUNTTYPE": "Ledgers"}))
    if raw_dir:
        save_raw(raw_dir, company, "ledgers", text)
    root = parse_root(text)
    errors = [" ".join((n.text or "").split()) for n in root.iter() if local(n.tag) == "LINEERROR"]
    if errors or any(local(n.tag) == "STATUS" and (n.text or "").strip() == "0" for n in root.iter()):
        detail = "; ".join(e for e in errors if e)[:160] or "status=0"
        raise RuntimeError(f"{company}: Tally did not return ledgers ({detail})")
    if ids is not None:
        ids.update(parse_master_ids(text, "LEDGER"))
    return parse_ledgers(text, company)


# As tally_bi_non_accounting() in schema_group_bi.sql: vouchers of these types do not count in the app's balances.
NON_ACCOUNTING = re.compile(r"(order|stock journal|physical stock|bom|mixture|finish(ed)? goods?|delivery note|receipt note|rejections? (in|out)|memorandum|reversing journal|attendance|payroll)", re.I)
one_line = lambda s: " ".join((s or "").split())


def parse_trial(text):
    """{ledger: balance} of a ledger-wise Trial Balance; negative = debit, as in vouchers. Its rows are a name and then its amounts."""
    out, name = {}, None
    root = parse_root(text)
    from collection_journal import _daybook_error
    err = _daybook_error(root)
    if err:
        raise RuntimeError(f"Tally did not return the Trial Balance ({err})")
    for el in root.iter():
        t = local(el.tag)
        if t == "DSPDISPNAME":
            name = one_line(el.text)
            if name in out:
                raise RuntimeError(f"the Trial Balance lists {name!r} twice")
            if name:
                out[name] = 0.0
        elif t in ("DSPCLDRAMTA", "DSPCLCRAMTA") and name and (el.text or "").strip():
            out[name] = round(out[name] + num(el.text), 2)
    return out


def fetch_trial(cfg, company, day):
    """Every ledger's balance at the end of `day`, from Tally's own Trial Balance. Checked on the real Tally 2026-12-31: SVFROMDATE and
    SVTODATE are both needed, SVCURRENTDATE does nothing here, and income and expense ledgers count from SVFROMDATE on."""
    time.sleep(cfg.get("pause_seconds", 2))
    return parse_trial(tally_post(cfg["tally_url"], request_xml("Trial Balance", company, {"SVFROMDATE": dt.date(day.year, 1, 1).strftime("%d-%b-%Y"),
                       "SVTODATE": day.strftime("%d-%b-%Y"), "EXPLODEFLAG": "Yes", "ISLEDGERWISE": "Yes"})))


TRIAL_OWN_ROWS = ("Opening Stock", "Profit & Loss A/c", "Purchase Bills to Come", "Sales Bills to Make", "Difference in opening balances")   # rows Tally adds by itself
OPENINGS_KEEP = 20 * 3600   # seconds; live sync reads the ledger list after every master change, the balances again only when a name or master opening changed


def openings_current(cfg, company, path):
    """False when the balances on this company's start date are still to be read: never, not since the start date changed, or the last try failed."""
    try:
        with open(path, encoding="utf-8") as f:
            return (json.load(f).get(company) or {}).get("start") == company_cfg(cfg, company)["start_date"]
    except (OSError, ValueError):
        return False


def save_openings(path, kept):
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(kept, f, ensure_ascii=False)
    os.replace(path + ".tmp", path)


def live_openings(cfg, company, rows, path, log):
    """(rows, ok). `opening` of a ledger master is its balance on the first day of the Tally books. The app adds it to the vouchers from
    the company's start date on, so a company with older years needs its balance on that date: Tally's Trial Balance at the end of the
    start date, less the vouchers of that one day. When it cannot be read (ok False) the rows go up without `opening`, which leaves
    the values in the database as they are, and the next night tries again (openings_current)."""
    if not rows:
        return rows, True
    start = dt.date.fromisoformat(company_cfg(cfg, company)["start_date"])
    masters = {r["name"]: r.get("opening") for r in rows}
    try:
        with open(path, encoding="utf-8") as f:
            kept = json.load(f)
    except (OSError, ValueError):
        kept = {}
    old = kept.get(company) or {}
    if "opening" not in rows[0]:   # this Tally sends no openings
        kept[company] = {"start": str(start)}; save_openings(path, kept)
        return rows, True
    if old.get("start") == str(start) and old.get("masters") == masters and 0 <= time.time() - old.get("at", 0) < OPENINGS_KEEP:
        carry = old["carry"]
    else:
        try:
            from nightly_sync import company_books
            info = company_books(cfg["tally_url"], tally_name(company))
            if not info or info["name"].casefold() != tally_name(company).strip().casefold():
                raise RuntimeError(f"Tally answered for {info['name'] if info else 'no company'!r}")
            if info["books_from"] and info["books_from"] >= str(start):
                carry = None                      # no older years: the master's opening is right
            else:
                trial, moved = fetch_trial(cfg, company, start), {}
                if not trial:
                    raise RuntimeError("the Trial Balance is empty")
                for v in fetch_day(cfg, company, start, lambda m: None, strict=True):
                    if not v["cancelled"] and not NON_ACCOUNTING.search(v["vtype"] or ""):
                        for e in v["entries"]:
                            moved[one_line(e["ledger"])] = moved.get(one_line(e["ledger"]), 0.0) + e["amount"]
                names = {one_line(n) for n in masters}
                lost = [n for n, x in trial.items() if x and n not in names and n not in TRIAL_OWN_ROWS]
                if lost:
                    raise RuntimeError(f"{len(lost)} names of the Trial Balance are not in the ledger list, such as {lost[0]!r}")
                carry = {n: round(trial.get(one_line(n), 0.0) - moved.get(one_line(n), 0.0), 2) + 0.0 for n in masters}
        except TallyDown:
            raise
        except (RuntimeError, DataMismatch, ET.ParseError, urllib.error.URLError, TimeoutError) as e:
            log(f"note: {company}: balances on {start} not read ({e}); the openings in the app stay as they are")
            if kept.pop(company, None):
                save_openings(path, kept)
            return [{k: v for k, v in r.items() if k != "opening"} for r in rows], False
        kept[company] = {"start": str(start), "at": time.time(), "masters": masters, "carry": carry}
        save_openings(path, kept)
        if carry is not None:
            log(f"{company}: {sum(1 for n, x in carry.items() if x != (masters[n] or 0))} ledger openings moved to {start} (from Tally's Trial Balance)")
    return (rows if carry is None else [{**r, "opening": carry[r["name"]]} for r in rows]), True


def fetch_groups(cfg, company, log, raw_dir=None, ids=None):
    log(f"{company}: groups")
    time.sleep(cfg.get("pause_seconds", 2))
    text = tally_post(cfg["tally_url"], request_xml("List of Accounts", company, {"ACCOUNTTYPE": "Groups"}))
    if raw_dir:
        save_raw(raw_dir, company, "groups", text)
    try:
        if ids is not None:
            ids.update(parse_master_ids(text, "GROUP"))
        return parse_groups(text, company)
    except ET.ParseError as e:  # an odd answer must not stop the voucher sync
        log(f"note: {company}: group list not readable ({e}); skipped")
        return []


def month_ends(start, today, recent, backfill, done):
    """Completed month ends to read stock for: always the latest `recent` ones (back-dated entries change them),
    plus up to `backfill` older ones not read yet, newest first, back to `start`."""
    ends, d = [], today.replace(day=1) - dt.timedelta(days=1)
    while d >= start:
        ends.append(d)
        d = d.replace(day=1) - dt.timedelta(days=1)
    pick = ends[:recent]
    pick += [e for e in ends[recent:] if str(e) not in done][:backfill]
    return pick


def stock_enabled(cfg, company):
    v = cfg.get("stock_snapshot", STOCK_DEFAULT)
    return company in v if isinstance(v, list) else bool(v)


def fetch_stock(cfg, company, day, log, raw_dir=None):
    """Closing stock at `day` from the standard Stock Summary report (same date handling as the Day Book)."""
    time.sleep(cfg.get("pause_seconds", 2))
    label = day.strftime("%d-%b-%Y")
    start = dt.date.fromisoformat(company_cfg(cfg, company)["start_date"]).strftime("%d-%b-%Y")
    text = tally_post(cfg["tally_url"], request_xml("Stock Summary", company, {"SVCURRENTDATE": label, "SVFROMDATE": start, "SVTODATE": label}))
    if raw_dir:
        save_raw(raw_dir, company, f"stock_{ymd(day)}", text)
    try:
        v = parse_stock_total(text)
    except ET.ParseError as e:
        log(f"note: {company}: stock summary not readable ({e}); skipped")
        return None
    log(f"{company}: stock {day} -> {v}")
    return v


def sb_upsert_soft(cfg, hdr, table, rows, conflict, log):
    """Upload to a table that the owner's SQL (schema_group_pl.sql) adds. If the table or column is not there yet,
    log it and carry on: the voucher sync must never fail because of these extras."""
    try:
        sb_upsert(cfg, hdr, table, rows, conflict)
        return True
    except urllib.error.HTTPError as e:
        if e.code in (400, 404):
            log(f"note: {table} not uploaded ({e.code}); run schema_group_pl.sql in Supabase to enable it")
            return False
        raise


def upload_ledgers(cfg, hdr, rows, log):
    """Ledgers with `opening` when the column exists; without it (older database) the plain rows still go up."""
    if rows and "opening" in rows[0]:
        if sb_upsert_soft(cfg, hdr, "tally_ledgers", rows, "company,name", log):
            return
        rows = [{k: v for k, v in r.items() if k != "opening"} for r in rows]
    sb_upsert(cfg, hdr, "tally_ledgers", rows, "company,name")


def save_raw(raw_dir, company, label, text):
    os.makedirs(raw_dir, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9]+", "_", company).strip("_")
    with open(os.path.join(raw_dir, f"{safe}_{label}.xml"), "w", encoding="utf-8") as f:
        f.write(text)


# ---------- local state (progress of the history scan) ----------
def load_state(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_state(path, st):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=1)
    os.replace(tmp, path)


# ---------- Supabase (PostgREST) ----------
_RELOGIN = {"cfg": None}  # set in main(): lets a Supabase call renew an expired sign-in token (HTTP 401)


def http_json(method, url, headers, payload=None, _retry=True):
    if _RELOGIN.get("auth") and "Authorization" in headers and headers.get("Authorization") == _RELOGIN.get("orig_auth"):
        headers = {**headers, **_RELOGIN["auth"]}  # newest token after a renewal
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read()
            return json.loads(body) if body else None
    except urllib.error.HTTPError as e:
        cfg = _RELOGIN["cfg"]
        # The sign-in token lasts about an hour; a long backfill outlives it. Sign in again once, update the
        # shared header dict in place (every later call uses it), and retry this request.
        if e.code == 401 and _retry and cfg and "Authorization" in headers and url.startswith(cfg["supabase_url"] + "/rest/"):
            orig_auth = headers.get("Authorization")
            renewed = sb_login(cfg, fresh=True)
            _RELOGIN["orig_auth"] = orig_auth
            _RELOGIN["auth"] = renewed
            return http_json(method, url, {**headers, **renewed}, payload, _retry=False)
        raise


_TOKENS = {}  # 1.8.1: (url, email, password hash) -> (expires at, headers). One sign-in per hour instead of one per call.


def sb_login(cfg, credentials=None, fresh=False):
    """Sign in to Supabase. Each password sign-in makes a new server session, so a token is reused in this process
    until 5 minutes before it expires (before 1.8.1 the Bridge left ~1,400 dead sessions a day). fresh=True forces a
    new sign-in (used after a 401)."""
    import hashlib
    email, pw = credentials or (os.environ.get("TALLY_BRIDGE_EMAIL"), os.environ.get("TALLY_BRIDGE_PASSWORD"))
    if not email or not pw:
        sys.exit("Set TALLY_BRIDGE_EMAIL and TALLY_BRIDGE_PASSWORD in the environment (never in files in the repo).")
    key = (cfg["supabase_url"], cfg["supabase_anon_key"], email, hashlib.sha256(pw.encode("utf-8")).hexdigest())
    hit = _TOKENS.get(key)
    if hit and not fresh and hit[0] > time.time():
        return dict(hit[1])
    r = http_json("POST", cfg["supabase_url"] + "/auth/v1/token?grant_type=password",
                  {"apikey": cfg["supabase_anon_key"]}, {"email": email, "password": pw})
    headers = {"apikey": cfg["supabase_anon_key"], "Authorization": "Bearer " + r["access_token"]}
    life = r.get("expires_in") if isinstance(r.get("expires_in"), (int, float)) else 3600
    _TOKENS[key] = (time.time() + max(0, life - 300), headers)
    return dict(headers)


def sb_upsert(cfg, hdr, table, rows, conflict, batch=200):
    for i in range(0, len(rows), batch):
        http_json("POST", f"{cfg['supabase_url']}/rest/v1/{table}?on_conflict={conflict}",
                  {**hdr, "Prefer": "resolution=merge-duplicates,return=minimal"}, rows[i:i + batch])


def sb_ledger_names(cfg, hdr, company):
    """Names of the ledgers the database already holds for a company (the last ledger master read)."""
    names, off = set(), 0
    while True:
        qs = urllib.parse.urlencode({"company": "eq." + company, "select": "name", "limit": 1000, "offset": off})
        page = http_json("GET", f"{cfg['supabase_url']}/rest/v1/tally_ledgers?{qs}", hdr) or []
        names |= {r["name"] for r in page if r.get("name")}
        if len(page) < 1000:
            return names
        off += 1000


def new_ledger_names(rows, known):
    """Ledger names used in these vouchers that the ledger master list does not have yet (a ledger created in Tally
    since the last master read)."""
    return sorted({e.get("ledger") for v in rows for e in (v.get("entries") or []) if e.get("ledger")} - known)


def missing_guids(db_rows, fetched):
    """GUIDs the database holds as live for the re-read days that Tally no longer returned."""
    return sorted({r["guid"] for r in db_rows} - set(fetched))


def sb_stored(cfg, hdr, company, days):
    """[{guid, vdate}] of the live vouchers the database has on these days."""
    dayset = {str(d) for d in days}
    q = {"company": "eq." + company, "vdate": ["gte." + str(min(days)), "lte." + str(max(days))],
         "deleted": "eq.false", "select": "guid,vdate"}
    rows, off = [], 0
    while True:
        qs = urllib.parse.urlencode({**q, "limit": 1000, "offset": off}, doseq=True)
        page = http_json("GET", f"{cfg['supabase_url']}/rest/v1/tally_vouchers?{qs}", hdr) or []
        rows += [r for r in page if r["vdate"] in dayset]
        if len(page) < 1000:
            break
        off += 1000
    return rows


def sb_flag_deleted(cfg, hdr, company, guids, day=None):
    for i in range(0, len(guids), 50):
        ids = ",".join(guids[i:i + 50])
        qs = urllib.parse.urlencode({"company": "eq." + company, "guid": f"in.({ids})", **({"vdate": f"eq.{day}"} if day else {})})
        http_json("PATCH", f"{cfg['supabase_url']}/rest/v1/tally_vouchers?{qs}", {**hdr, "Prefer": "return=minimal"},
                  {"deleted": True, "synced_at": dt.datetime.now(dt.timezone.utc).isoformat()})


def sb_mark_deleted(cfg, hdr, company, days, fetched_guids):
    """Soft-delete: vouchers removed in Tally stay in the database, flagged deleted=true (never hard-deleted)."""
    rows = sb_stored(cfg, hdr, company, days)
    gone = missing_guids(rows, fetched_guids)
    # Safety: a company that is not loaded in Tally (or an odd answer) looks like "everything vanished".
    # Never flag a large share as deleted automatically; leave it for a manual --resync after a look.
    if len(gone) > max(2, len(rows) // 5):
        print(f"warning: {company}: {len(gone)} of {len(rows)} stored vouchers are missing from Tally for "
              f"{min(days)}..{max(days)}; NOT marking them deleted. Check the company is loaded in Tally.", flush=True)
        return 0
    sb_flag_deleted(cfg, hdr, company, gone)
    return len(gone)


def check_company_guard(cfg, hdr, company, rows):
    """For companies read via Tally's *selected* company: stop if these vouchers already exist under another company
    (that means Tally had a different company open). Needs rows with at least a few vouchers: with one or two
    vouchers a company split from another (ChawkBazar-2026 from Cash & Bank) can match 100% by chance, so the
    caller keeps checking the next batch instead."""
    guids = [v["guid"] for v in rows][:200]
    if len(guids) < 3:
        return
    ids = ",".join(guids)
    qs = urllib.parse.urlencode({"guid": f"in.({ids})", "company": "neq." + company, "select": "company,guid", "limit": 1000})
    hit = http_json("GET", f"{cfg['supabase_url']}/rest/v1/tally_vouchers?{qs}", hdr) or []
    # ChawkBazar-2026 was split from Cash & Bank, so a partial overlap (about 30%) is normal; the wrong-company case is about 100%
    matched_guids = {r["guid"] for r in hit if r.get("guid")}
    overlap = len(matched_guids) if matched_guids else len(hit)
    if overlap > len(guids) * 0.6:
        other = sorted({r["company"] for r in hit})
        raise DataMismatch(f"{overlap} of {len(guids)} vouchers read for {company!r} already exist under {other}. "
                           f"Tally probably has a different company open. Open {company!r} in Tally and run again. Nothing uploaded.")


def sb_log_run(cfg, hdr, row):
    try:
        http_json("POST", cfg["supabase_url"] + "/rest/v1/tally_sync_runs", {**hdr, "Prefer": "return=minimal"}, row)
    except Exception as e:  # logging must never hide the real result
        print("warning: could not write sync run log:", e, flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", required=True)
    ap.add_argument("--upload", action="store_true", help="write to Supabase (default: dry run, JSON files only)")
    ap.add_argument("--confirm-live", action="store_true", help="required to talk to the real Tally on port 9000")
    ap.add_argument("--company", help="only this company (must be in the config)")
    ap.add_argument("--from", dest="d_from", help="re-read this exact period (needs --from; --to defaults to today)")
    ap.add_argument("--to", dest="d_to")
    ap.add_argument("--window-days", type=int, help="nightly: re-read this many recent days (default config window_days=60)")
    ap.add_argument("--deep-days", type=int, help="nightly: history days re-read per run (default config deep_days=150); use a large number for the first backfill")
    ap.add_argument("--max-minutes", type=float, help="stop cleanly between batches after this long (progress is saved)")
    ap.add_argument("--pause", type=float, help="seconds to wait between Tally requests (default config pause_seconds=2; 0.3 is fine for a quiet Tally)")
    ap.add_argument("--state", default="bridge_state.json", help="progress file of the history scan (used with --upload)")
    ap.add_argument("--today", help=argparse.SUPPRESS)
    ap.add_argument("--out", default="bridge_out", help="folder for dry-run JSON and raw XML")
    ap.add_argument("--skip-ledgers", action="store_true", help="do not fetch the (large) ledger list")
    ap.add_argument("--save-raw", action="store_true", help="keep raw Tally XML (to check the real format)")
    a = ap.parse_args(argv)
    with open(a.config, encoding="utf-8") as f:
        cfg = clean_companies(json.load(f))
    if a.window_days is not None:
        cfg["window_days"] = a.window_days
    if a.deep_days is not None:
        cfg["deep_days"] = a.deep_days
    if a.pause is not None:
        cfg["pause_seconds"] = max(0.0, a.pause)
    port = urllib.parse.urlparse(cfg["tally_url"]).port
    if port == 9000 and not a.confirm_live:
        sys.exit("This would talk to the real Tally (port 9000). Re-run with --confirm-live after a fresh Tally backup.")
    if a.d_to and not a.d_from:
        sys.exit("--to needs --from.")
    names = cfg["companies"]
    if a.company:
        a.company = next((c for c in names if c.casefold() == a.company.casefold()), a.company)
        if a.company not in names:
            sys.exit(f"{a.company!r} is not in the config companies list.")
        names = [a.company]
    log = lambda m: print(time.strftime("%H:%M:%S"), m, flush=True)
    _RELOGIN["cfg"] = cfg
    USE_SELECTED_COMPANY.update(cfg.get("use_selected_company", []))
    hdr = sb_login(cfg) if a.upload else None
    today = dt.date.fromisoformat(a.today) if a.today else dt.date.today()
    raw_dir = os.path.join(a.out, "raw") if a.save_raw else None
    state = load_state(a.state) if a.upload else {}
    deadline = time.time() + a.max_minutes * 60 if a.max_minutes else None
    bsize = int(cfg.get("batch_days", 30))
    for company in names:
        st = state.setdefault(company, {})
        explicit = bool(a.d_from)
        live_path = os.path.join(os.path.dirname(os.path.abspath(a.state)), "live_state.json")
        open_path = os.path.join(os.path.dirname(os.path.abspath(a.state)), "openings.json")
        if explicit and a.upload and a.d_from < company_cfg(cfg, company)["start_date"]:
            sys.exit(f"{company}: --from is before its start date; those vouchers are already in the openings.")
        live = a.upload and cfg.get("live_sync_enabled") is True
        if live and not explicit:
            import live_sync
            before = live_sync._load(live_path).get(company) or {}
            if before.pop("rescan", None):        # a ledger name changed owner: read the history again from its start
                st.pop("deep_cursor", None); save_state(a.state, state)
                live_sync.save_state(live_path, company, before)
        if explicit:
            d1 = dt.date.fromisoformat(a.d_from)
            d2 = dt.date.fromisoformat(a.d_to) if a.d_to else today
            segments, next_cursor = [list(daterange(d1, d2))], None
        else:
            segments, next_cursor = plan_days(company_cfg(cfg, company), st, today)
        total_days = sum(len(x) for x in segments)
        log(f"{company}: {total_days} days to read ({'explicit period' if explicit else 'recent window + history slice'})")
        started = dt.datetime.now(dt.timezone.utc).isoformat()
        ledgers, groups, stock, all_vouchers, n_v, n_del, done_days = [], [], [], [], 0, 0, 0
        guard_done, pending_ledgers, pending_groups = False, None, None
        lids, gids = {}, {}   # 1.9.0, only with live sync on: GUID -> name, so a master renamed in Tally is renamed in the app too
        mark, reread, masters_ok = None, False, False

        def upload_masters(ls, gs):
            nonlocal reread, masters_ok
            ls, _ = live_openings(cfg, company, ls, open_path, log)
            ok = None
            if live:
                from live_sync import after_masters, before_masters, order_reread
                ids_path = os.path.join(os.path.dirname(os.path.abspath(a.state)), "master_ids.json")
                ok = before_masters(cfg, hdr, company, lids, gids, ids_path, a.config, log)
                if ok is False:
                    raise RenameFailed(company)   # new names must not be stored beside the old ones
                if ok == "reread":
                    reread = True; order_reread(live_path, company, (mark or {}).get("guid"))
                masters_ok = True
            upload_ledgers(cfg, hdr, ls, log)
            if gs:
                sb_upsert_soft(cfg, hdr, "tally_groups", gs, "company,name", log)
            if ok:
                after_masters(cfg, hdr, company, ls, gs, lids, gids, ids_path, log)

        known, new_names = None, set()   # 1.7.6: ledger names already in the database, and names first seen in this run's vouchers
        try:
            if live and not explicit:
                mark = live_sync.mark_before_sync(cfg, company)
                if mark and before.get("mst") != mark["mst"]:
                    st.pop("ledgers_at", None)    # a ledger or group changed: read the masters before any voucher
            stale = (not st.get("ledgers_at") or (today - dt.date.fromisoformat(st["ledgers_at"])).days >= int(cfg.get("ledgers_every_days", 7))
                     or st.get("tree_v") != TREE_VERSION or not openings_current(cfg, company, open_path))  # group tree + opening balances not read yet: read once now
            if not a.skip_ledgers and (explicit or stale):
                ledgers = fetch_ledgers(cfg, company, log, raw_dir, lids)
                groups = fetch_groups(cfg, company, log, raw_dir, gids)
                if a.upload and company in USE_SELECTED_COMPANY:
                    pending_ledgers, pending_groups = ledgers, groups  # uploaded only after the first vouchers pass the company guard
                elif a.upload:
                    upload_masters(ledgers, groups)
                    st["ledgers_at"], st["tree_v"] = str(today), TREE_VERSION
                    save_state(a.state, state)
            for si, seg in enumerate(segments):
                for i in range(0, len(seg), bsize):
                    batch = seg[i:i + bsize]
                    got = {}
                    for day in batch:
                        for v in fetch_day(cfg, company, day, log, raw_dir):
                            got[v["guid"]] = v
                    rows = list(got.values())
                    n_v += len(rows)
                    done_days += len(batch)
                    if a.upload:
                        if company in USE_SELECTED_COMPANY and not guard_done:
                            check_company_guard(cfg, hdr, company, rows)
                            if len(rows) >= 3:
                                guard_done = True
                        if pending_ledgers is not None and (guard_done or company not in USE_SELECTED_COMPANY):
                            upload_masters(pending_ledgers, pending_groups)
                            st["ledgers_at"], st["tree_v"] = str(today), TREE_VERSION
                            pending_ledgers = pending_groups = None
                        if rows and not a.skip_ledgers and not ledgers:   # no master read this run: watch for new ledgers
                            if known is None:
                                try:
                                    known = sb_ledger_names(cfg, hdr, company) | set(st.get("ledgers_unknown", []))
                                except Exception as e:
                                    known = set(); log(f"note: ledger list not checked ({e})")
                            if known:
                                new_names |= set(new_ledger_names(rows, known))
                        now = dt.datetime.now(dt.timezone.utc).isoformat()
                        for v in rows:
                            v["synced_at"] = now
                        sb_upsert(cfg, hdr, "tally_vouchers", rows, "company,guid")
                        n_del += sb_mark_deleted(cfg, hdr, company, batch, got.keys())
                        if not explicit and si == len(segments) - 1 and len(segments) > 1:
                            st["deep_cursor"] = str(batch[-1] + dt.timedelta(days=1)) if batch[-1] != seg[-1] else str(next_cursor)
                        save_state(a.state, state)
                    else:
                        all_vouchers += rows
                    if deadline and time.time() > deadline and not (si == len(segments) - 1 and i + bsize >= len(seg)):
                        log(f"{company}: time budget reached, stopping cleanly (progress saved)")
                        raise StopIteration
            # 1.7.6: a ledger made in Tally after the last master read shows up in vouchers first. Read the ledger masters
            # and group tree again now, so its group and opening reach the app in the same sync instead of up to 7 days later.
            if new_names and a.upload and not ledgers and (company not in USE_SELECTED_COMPANY or guard_done):
                log(f"{company}: {len(new_names)} new ledger(s) in vouchers ({', '.join(sorted(new_names)[:3])}{'…' if len(new_names) > 3 else ''}); reading the ledger list again")
                ledgers = fetch_ledgers(cfg, company, log, raw_dir, lids)
                groups = fetch_groups(cfg, company, log, raw_dir, gids)
                upload_masters(ledgers, groups)
                st["ledgers_at"], st["tree_v"] = str(today), TREE_VERSION
                # names still missing from the master (e.g. a ledger deleted in Tally that old vouchers name) never trigger again
                st["ledgers_unknown"] = sorted(set(st.get("ledgers_unknown", [])) | (new_names - {r["name"] for r in ledgers}))[-500:]
                save_state(a.state, state)
            # Month-end closing stock for the Profit & Loss page. "stock_snapshot": true (all companies), false (none) or a
            # list of company names; without the key every company (STOCK_DEFAULT).
            # Selected-company reads need the guard first.
            if stock_enabled(cfg, company) and not a.skip_ledgers and (company not in USE_SELECTED_COMPANY or guard_done or not a.upload):
                done = set(st.get("stock_done", []))
                for day in month_ends(dt.date.fromisoformat(company_cfg(cfg, company)["start_date"]), today,
                                      int(cfg.get("stock_recent_months", 2)), int(cfg.get("stock_backfill_months", 6)), done):
                    v = fetch_stock(cfg, company, day, log, raw_dir)
                    if v is not None:
                        stock.append({"company": company, "as_of": str(day), "value": v})
                if a.upload and stock and sb_upsert_soft(cfg, hdr, "tally_stock", stock, "company,as_of", log):
                    st["stock_done"] = sorted(done | {r["as_of"] for r in stock})
                    save_state(a.state, state)
        except StopIteration:
            mark = None   # not everything was read
        except RenameFailed:
            log(f"{company}: a renamed ledger or group could not be saved; nothing more is read for this company now")
            sb_log_run(cfg, hdr, {"company": company, "kind": "daybook", "started_at": started, "ok": False, "error": "rename not saved", "bridge_version": VERSION})
            return 4
        except TallyDown as e:
            log(f"STOP: {e}. Not contacting Tally again in this run.")
            if hdr:
                sb_log_run(cfg, hdr, {"company": company, "kind": "daybook", "started_at": started, "ok": False, "error": str(e)[:500], "bridge_version": VERSION})
            return 2
        except DataMismatch as e:
            log(f"STOP: {e}")
            if hdr:
                sb_log_run(cfg, hdr, {"company": company, "kind": "daybook", "started_at": started, "ok": False, "error": str(e)[:500], "bridge_version": VERSION})
            return 3
        log(f"{company}: {done_days} days read, {n_v} vouchers, {len(ledgers)} ledgers, {len(groups)} groups, {len(stock)} stock months, {n_del} marked deleted")
        if mark:                                  # live sync goes on from the numbers this run started with
            old = live_sync._load(live_path).get(company) or {"mst": None, "vch": 0}
            if masters_ok:
                old["mst"] = mark["mst"]
            if not reread:
                old["vch"] = mark["vch"]
            live_sync.save_state(live_path, company, {**{k: v for k, v in old.items() if k != "first"}, "guid": mark["guid"]})
        if a.upload:
            days_flat = [d for seg in segments for d in seg]
            sb_log_run(cfg, hdr, {"company": company, "kind": "daybook", "from_date": str(min(days_flat)), "to_date": str(max(days_flat)),
                                  "started_at": started, "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(), "ok": True,
                                  "ledgers": len(ledgers), "vouchers": n_v, "bridge_version": VERSION})
        else:
            os.makedirs(a.out, exist_ok=True)
            safe = re.sub(r"[^A-Za-z0-9]+", "_", company).strip("_")
            days_flat = [d for seg in segments for d in seg]
            with open(os.path.join(a.out, safe + ".json"), "w", encoding="utf-8") as f:
                json.dump({"company": company, "from": str(min(days_flat)), "to": str(max(days_flat)), "ledgers": ledgers, "groups": groups, "stock": stock,
                           "vouchers": list({v["guid"]: v for v in all_vouchers}.values())}, f, ensure_ascii=False, indent=1)
            log(f"dry run: wrote {os.path.join(a.out, safe + '.json')} (nothing uploaded)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
