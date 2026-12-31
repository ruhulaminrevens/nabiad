#!/usr/bin/env python3
"""Nabiad Bridge: load the years before the live start date into the app's Tally archive (schema_tally_archive.sql).

  py archive.py                                      dry run: reads one day per company, uploads nothing
  py archive.py --upload --confirm-live --until 06:00   load, newest days first; stop any time, the next run goes on

Reads with the same standard reports as the nightly sync (ledger list and one Day Book per day), nothing is ever written to
Tally. The live tables are not touched. config.json says where the old years are:

  "archive": [{"company": "Nabiad-ChawkBazar-2026", "tally_company": "Nabiad ChawkBazar", "from": "2016-07-01", "to": "2025-12-31"}]

  company        the app's name of the company
  tally_company  the Tally company file that holds the old years; must be open in Tally. Default: the company itself
  from, to       optional: Books beginning of that file, and the day before the app's start date for the company
A few days are read at a time and the job lock is given back for a moment in between; the nightly sync waits for that moment.
"""
import argparse, datetime as dt, json, os, sys, time, urllib.error

import bridge
import nightly_sync as ns

DAYS = 5          # days per upload
BREAK = 2         # seconds the job lock stays free between two uploads


def parse_trial(text):
    """{ledger: balance} of a ledger-wise Trial Balance; negative = debit, as in vouchers. Its rows are a name and then its amounts."""
    out, name = {}, None
    for el in bridge.parse_root(text).iter():
        t = bridge.local(el.tag)
        if t == "DSPDISPNAME":
            name = " ".join((el.text or "").split())
            if name in out:
                raise Stop(f"the Trial Balance lists {name!r} twice")
            if name:
                out[name] = 0.0
        elif t in ("DSPCLDRAMTA", "DSPCLCRAMTA") and name and (el.text or "").strip():
            out[name] = round(out[name] + bridge.num(el.text), 2)
    return out


def fetch_trial(cfg, source, day):
    """Every ledger's balance at the end of `day`, from Tally's own Trial Balance. Checked on the real Tally 2026-12-31: SVFROMDATE and
    SVTODATE are both needed, SVCURRENTDATE does nothing here, and income and expense ledgers count from SVFROMDATE on."""
    time.sleep(cfg.get("pause_seconds", 2))
    text = bridge.tally_post(cfg["tally_url"], bridge.request_xml("Trial Balance", source, {"SVFROMDATE": dt.date(day.year, 1, 1).strftime("%d-%b-%Y"),
                             "SVTODATE": day.strftime("%d-%b-%Y"), "EXPLODEFLAG": "Yes", "ISLEDGERWISE": "Yes"}))
    from collection_journal import _daybook_error
    err = _daybook_error(bridge.parse_root(text))
    if err:
        raise Stop(f"{source}: Tally did not return the Trial Balance of {day} ({err})")
    return parse_trial(text)


class Stop(Exception):
    """Stop with a message; nothing is left half done (every upload is one transaction)."""


def rpc(cfg, hdr, name, body):
    try:
        return bridge.http_json("POST", f"{cfg['supabase_url']}/rest/v1/rpc/{name}", hdr, {"p": body})
    except urllib.error.HTTPError as e:
        try:
            why = json.loads(e.read()).get("message") or ""
        except Exception:
            why = ""
        if e.code == 404:
            why = "run schema_tally_archive.sql in Supabase first"
        raise Stop(f"the database refused it ({e.code}): {why}") from e


def plan(cfg, log=print):
    """The archive list of config.json with every date filled in. Asks Tally for the Books beginning date of each file."""
    out = []
    for it in cfg.get("archive") or []:
        c = bridge.app_company((it.get("company") or "").strip())
        src = (it.get("tally_company") or "").strip() or bridge.tally_name(c)
        if c not in cfg["companies"]:
            raise Stop(f"{c!r} is not in the companies list")
        if bridge.tally_name(src) != src:   # every request would go to the renamed company, not to this file
            raise Stop(f"{src!r} is also a key of tally_names (now {bridge.tally_name(src)!r}), so its old file cannot be told apart; give the old file another name in Tally")
        info = ns.company_books(cfg["tally_url"], src)
        if not info:
            log(f"{src}: not open in Tally, skipped"); continue
        if info["name"].casefold() != src.casefold():
            log(f"{src}: Tally answered for {info['name']!r}, skipped"); continue
        start = dt.date.fromisoformat(bridge.company_cfg(cfg, c)["start_date"])
        f, t = it.get("from") or info["books_from"], it.get("to") or str(start - dt.timedelta(days=1))
        if not f:
            log(f"{src}: Tally did not send the Books beginning date; put \"from\" in the config, skipped"); continue
        f, t = dt.date.fromisoformat(f), dt.date.fromisoformat(t)
        if t >= start:
            raise Stop(f"{src}: \"to\" must be before {start}, the start of the live data")
        if f > t:
            log(f"{src}: nothing before {start}"); continue
        out.append({"company": c, "source": src, "from": f, "to": t, "books": info["books_from"]})
    return out


def chunks(f, t, months, size=DAYS):
    """Runs of at most `size` days not read yet, newest first, never across a month. months: {"2022-12-01": bit mask of days read}"""
    run, d = [], t
    while d >= f:
        got = (int(months.get(f"{d:%Y-%m}-01", 0)) >> (d.day - 1)) & 1
        if run and (got or len(run) == size or run[-1].month != d.month):
            yield run[-1], run[0]
            run = []
        if not got:
            run.append(d)
        d -= dt.timedelta(days=1)
    if run:
        yield run[-1], run[0]


def read_days(cfg, item, f, t):
    """All vouchers of the days f..t, as the live sync would store them under the app's company name."""
    got = {}
    ic = {k: c for k, c in (cfg.get("intercompany_ledgers") or {}).items() if c != item["company"]}
    cfg = {**cfg, "intercompany_ledgers": ic}
    for day in bridge.daterange(f, t):
        for v in bridge.fetch_day(cfg, item["source"], day, lambda m: None, strict=True):
            v["company"] = item["company"]
            del v["deleted"]
            got[v["guid"]] = v
    return list(got.values())


def send(cfg, hdr, item, f, t, rows):
    """Upload these days with their count and debit per voucher type. The database compares before it saves, so days that do not match
    are never marked as read; the answer is compared here once more."""
    debit = round(sum(v["amount"] for v in rows), 2)
    want = {}
    for v in rows:
        n, d = want.get(v["vtype"] or "", (0, 0.0)); want[v["vtype"] or ""] = (n + 1, round(d + v["amount"], 2))
    r = rpc(cfg, hdr, "tally_arc_put", {"company": item["company"], "source": item["source"], "from": str(f), "to": str(t), "rows": rows, "want": want})
    have = {k: (int(n), float(d)) for k, (n, d) in r["types"].items()}
    odd = [k for k in want.keys() | have.keys() if want.get(k, (0, 0))[0] != have.get(k, (0, 0))[0] or abs(want.get(k, (0, 0))[1] - have.get(k, (0, 0))[1]) > 0.01]
    if odd:
        raise Stop(f"{item['source']} {f}..{t}: voucher type {sorted(odd)[0]!r} read {want.get(sorted(odd)[0], (0, 0))}, stored {have.get(sorted(odd)[0], (0, 0))}")
    if r["stored"] != len(rows) or abs(float(r["debit"]) - debit) > 0.01:
        raise Stop(f"{item['source']} {f}..{t}: read {len(rows)} vouchers / {debit:.2f}, the archive holds {r['stored']} / {float(r['debit']):.2f}")
    return r


def with_lock(fn, deadline):
    while not ns.acquire_lock():
        if time.time() > deadline or ns.stop_requested():
            return None
        time.sleep(3)
    try:
        return fn()
    finally:
        ns.release_lock()


def register(cfg, hdr, item, deadline):
    """Send the ledger list with each ledger's opening (first day of the books) and Tally's own closing on the last day; None when stopped."""
    def masters():
        ledgers = bridge.fetch_ledgers(cfg, item["source"], lambda m: None)
        name = lambda r: " ".join(r["name"].split())
        # the day before the first day every balance must still be the opening, or older vouchers would be missed
        old = fetch_trial(cfg, item["source"], item["from"] - dt.timedelta(days=1))
        if not old and not (item["books"] and str(item["from"]) <= item["books"]):   # empty is right only before the first day of the books
            raise Stop(f"{item['source']}: Tally sent no Trial Balance for the day before {item['from']}, so older vouchers cannot be ruled out")
        moved = [name(r) for r in ledgers if old and abs(old.get(name(r), 0) - (r.get("opening") or 0)) > 0.01]
        if moved:
            raise Stop(f"{item['source']}: {len(moved)} ledgers (such as {moved[0]!r}) had other balances before {item['from']}, so older vouchers exist; "
                       "put an earlier \"from\" in the config")
        end = fetch_trial(cfg, item["source"], item["to"])
        if not end:
            raise Stop(f"{item['source']}: Tally sent no Trial Balance for {item['to']}")
        return rpc(cfg, hdr, "tally_arc_begin", {"company": item["company"], "source": item["source"], "from": str(item["from"]), "to": str(item["to"]),
                   "ledgers": [{"name": r["name"], "parent": r["parent"], "opening": r.get("opening"),
                                "closing": end.get(name(r), 0.0)} for r in ledgers]})
    return with_lock(masters, deadline)


def load(cfg, hdr, item, st, deadline, log):
    """True when every day of this source is in the archive. st = the answer of register()."""
    todo = list(chunks(item["from"], item["to"], st["months"]))
    log(f"{item['source']} -> {item['company']}: {item['from']}..{item['to']}, {sum((b - a).days + 1 for a, b in todo)} days to read")
    n = 0
    for f, t in todo:
        if time.time() > deadline or ns.stop_requested():
            log(f"{item['source']}: stopped at {t}, {n} vouchers this time; the next run goes on"); return False
        def one():
            rows = read_days(cfg, item, f, t)
            return len(rows), send(cfg, hdr, item, f, t, rows)
        got = with_lock(one, deadline)
        if got is None:
            return False
        n += got[0]
        time.sleep(BREAK)
        if f.day == 1:
            log(f"{item['source']}: {f:%Y-%m} done, {n} vouchers this time, database {got[1]['db_mb']} MB")
    return True


def check(cfg, hdr, company, log):
    r = bridge.http_json("POST", f"{cfg['supabase_url']}/rest/v1/rpc/tally_arc_check", hdr, {"p_company": company}) or []
    for s in r:
        if not (s["complete"] and s["checked"]):
            log(f"CHECK {s['source']}: not possible yet"); continue
        log(f"CHECK {s['source']} up to {s['to']}: {s['ledgers'] - s['different']} of {s['ledgers']} ledgers close like Tally's Trial Balance"
            + (f"; {s['different']} differ, {float(s['difference']):.2f} in all" if s["different"] else ""))
    return r


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--upload", action="store_true", help="write to the archive (default: dry run)")
    ap.add_argument("--confirm-live", action="store_true", help="required to talk to the real Tally on port 9000")
    ap.add_argument("--until", default="06:00", help="stop starting new work at this time (HH:MM)")
    ap.add_argument("--company", help="only this company")
    ap.add_argument("--pause", type=float, default=0.4)
    a = ap.parse_args(argv)
    log = ns.log
    cfg = ns.load_cfg()
    cfg["pause_seconds"] = max(0.0, a.pause)
    if bridge.urllib.parse.urlparse(cfg["tally_url"]).port == 9000 and not a.confirm_live:
        sys.exit("This would talk to the real Tally (port 9000). Re-run with --confirm-live after a fresh Tally backup.")
    h, m = ns._hhmm(a.until)
    now = dt.datetime.now()
    end = now.replace(hour=h, minute=m, second=0, microsecond=0)
    deadline = (end if end > now else end + dt.timedelta(days=1)).timestamp()
    if ns.lock_is_free():   # a Stop asked for an earlier run
        try:
            os.remove(ns.STOP_FLAG)
        except OSError:
            pass
    try:
        if a.upload:
            open(ns.ARCHIVE_FLAG, "w").close()   # tells the nightly sync to wait for a gap instead of giving up
        items = [i for i in plan(cfg, log) if not a.company or i["company"].casefold() == a.company.casefold()]
        if not items:
            log("Archive: nothing to load. Fill \"archive\" in config.json and open those companies in Tally."); return 0
        if not a.upload:
            for i in items:
                rows = with_lock(lambda: read_days(cfg, i, i["to"], i["to"]), deadline)
                log(f"dry run {i['source']} -> {i['company']}: {i['from']}..{i['to']}, {(i['to'] - i['from']).days + 1} days; {len(rows or [])} vouchers on {i['to']}. Nothing uploaded.")
            return 0
        email, password = ns.load_secret()
        cred = (email, password) if email else None
        if cred:   # a token renewed during a long run needs the login too
            os.environ["TALLY_BRIDGE_EMAIL"], os.environ["TALLY_BRIDGE_PASSWORD"] = cred
        hdr = bridge.sb_login(cfg, cred)
        bridge._RELOGIN["cfg"] = cfg
        done, ready = True, []
        for i in items:   # all of them first, so the Admin list shows every year still to come
            st = register(cfg, hdr, i, deadline)
            if st is None:
                log("Archive: not finished yet; run it again."); return 1
            ready.append((i, st))
        for i, st in ready:
            if load(cfg, hdr, i, st, deadline, log):
                check(cfg, hdr, i["company"], log)
            else:
                done = False
        log("Archive: everything is loaded." if done else "Archive: not finished yet; run it again.")
        return 0 if done else 1
    except (Stop, bridge.DataMismatch, RuntimeError) as e:
        log(f"Archive STOP: {e}"); return 3
    except bridge.TallyDown as e:
        log(f"Archive STOP: {e}. Not contacting Tally again in this run."); return 2
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        log(f"Archive STOP: the database did not answer ({e}). The next run goes on."); return 2
    finally:
        if a.upload and os.path.exists(ns.ARCHIVE_FLAG):
            os.remove(ns.ARCHIVE_FLAG)


if __name__ == "__main__":
    sys.exit(main())
