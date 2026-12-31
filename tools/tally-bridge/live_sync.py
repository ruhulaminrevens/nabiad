"""Live sync (Bridge 1.9.0): bring an edit made in Tally to the app within about a minute, without slowing Tally down.

How it works
  1. Every SWEEP_SECONDS it asks Tally for four fields of each company: Name, GUID, AltMstId, AltVchId. Tally raises
     AltVchId when a voucher is added, changed, cancelled or deleted, and AltMstId when a ledger or group is. This is the
     documented "Object" export with a FETCHLIST (help.tallysolutions.com/sample-xml); there is no TDL in it.
  2. Same numbers as last time: nothing else is read.
  3. AltVchId moved: the Day Book is read one day at a time, from today backwards, until the changed vouchers are found.
     Change numbers still unexplained after a week of days are looked for in the last 60 days when the PC is quiet. A voucher
     missing from its day is marked deleted only when it turned up on no other day and a second look confirms it.
  4. AltMstId moved: the ledger and group lists are read once. A master with the same GUID and a new name is a rename: the
     app's data gets the new name (tally_rename_master) instead of a second ledger.

Why Tally stays fast (Tally answers one request at a time and waits for it)
  * One request at a time, and after each one a rest of at least three times as long as it took.
  * While someone works in Tally on this PC, a day is read only in a pause of 1.5 seconds, and the long ledger list only
    after 10 seconds without keyboard or mouse. With another program in front there is nobody to disturb.
  * It stands aside while the nightly or a manual sync runs, and never asks Tally while a voucher is being posted.
  * If Tally stops answering 3 times in a row, live sync switches itself off until it is turned on again.
The nightly sync stays as it is and catches anything live sync does not see. Off unless "live_sync_enabled" is true.
"""
import datetime as dt, json, os, time, urllib.error, urllib.parse

SWEEP_SECONDS = 20
HOT_SECONDS, HOT_FOR = 5, 120   # a company that has just changed is asked again every 5 seconds for two minutes
STEP_BUDGET = 15          # seconds of work per step; the next step carries on
LIGHT_IDLE, HEAVY_IDLE, DEEP_IDLE = 1.5, 10, 30
NEAR_DAYS, WINDOW_DAYS, DEEP_DAYS = 7, 60, 366
MAX_DOWNS = 3
MAX_GONE = 50


class NotLoaded(Exception):
    """Tally does not have this company open."""


class NoMarks(Exception):
    """Tally answered, but without the change counters."""


# ---------------------------------------------------------------- renamed masters (also used by the nightly bridge.py)
def _load(path):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)


TEMP = " (renaming "


def next_rename(old, new):
    """(guid, old name, new name) of the next master to rename, or None. GUID lists before and after. Order matters: with
    B -> C and A -> B, B must go first, or two ledgers would become one. A swap goes through a temporary name."""
    todo = {g: (was, new[g]) for g, was in old.items() if new.get(g) and new[g] != was}
    holder = {was.casefold(): g for g, (was, _) in todo.items()}
    for g, (was, now) in todo.items():
        if holder.get(now.casefold(), g) == g:
            return g, was, now
    for g, (was, _) in todo.items():
        return g, was, f"{was[:200]}{TEMP}{g[-12:]})"
    return None


def name_reused(old, new):
    """True when the old name of a renamed master now belongs to another one (chain, swap or a new master)."""
    owner = {n.casefold(): g for g, n in new.items()}
    return any(new.get(g) and new[g] != was and owner.get(was.casefold(), g) != g for g, was in old.items())


def rename_in_config(cfg, company, old, new):
    """Move the Bridge's own ledger mappings to the new name. True when something changed."""
    from cashbank_journal import CASHBANK_COMPANY
    from collection_journal import DISTRIBUTION_COMPANY
    changed = False
    for owner, key in ((DISTRIBUTION_COMPANY, "distribution_party_ledgers"), (CASHBANK_COMPANY, "cashbank_account_ledgers")):
        m = cfg.get(key)
        if company == owner and isinstance(m, dict):
            for k, v in m.items():
                if v == old:
                    m[k] = new; changed = True
    ic = cfg.get("intercompany_ledgers")
    if isinstance(ic, dict) and old in ic and new not in ic and TEMP not in new:
        ic[new] = ic[old]; changed = True   # the old spelling stays: other companies may still use it
    return changed


def _rpc(cfg, hdr, name, body):
    from bridge import http_json
    return http_json("POST", cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/" + name, hdr, body)


def _rename(cfg, hdr, company, kind, was, now):
    """One rename in the database, slice by slice. Returns the number of vouchers changed."""
    total, busy, days = 0, 0, None
    while True:
        body = {"p_company": company, "p_kind": kind, "p_old": was, "p_new": now}
        if days:
            body["p_days"] = days
        try:
            r = _rpc(cfg, hdr, "tally_rename_master", body) or {}
        except urllib.error.HTTPError as e:
            if e.code < 500 or (days or 92) <= 7:
                raise
            days = max(7, (days or 92) // 2)   # probably the database's time limit: take a smaller slice
            continue
        total += int(r.get("changed") or 0)
        if not r.get("more"):
            return total
        if r.get("busy"):                      # another rename, or the summary is being rebuilt
            busy += 1
            if busy > 90:
                raise TimeoutError("the database is busy")
            time.sleep(1)


def before_masters(cfg, hdr, company, lids, gids, ids_path, config_path, log):
    """Rename in the app what was renamed in Tally. Runs before the new list is uploaded. True = done, "reread" = done, but
    a name changed owner, so the vouchers of the last 60 days must be read again; False = failed now, None = the SQL is not
    installed. Every finished rename is saved at once and an unfinished one is finished first, so a stop halfway is safe."""
    data = _load(ids_path)
    seen = data.setdefault(company, {})
    lists = {"group": gids, "ledger": lids}

    def run(kind, guid, was, now):
        seen["doing"] = [kind, guid, was, now]
        _save(ids_path, data)
        total = _rename(cfg, hdr, company, kind, was, now)
        if kind == "ledger":
            import nightly_sync as ns
            ns.update_config(lambda c: rename_in_config(c, company, was, now), config_path)
            rename_in_config(cfg, company, was, now)
        seen.setdefault(kind, {})[guid] = now
        del seen["doing"]
        _save(ids_path, data)
        if TEMP not in now:
            log(f"{company}: {kind} renamed: '{was.split(TEMP)[0]}' -> '{now}' ({total} vouchers updated)")

    try:
        if seen.get("doing"):
            run(*seen["doing"])
        for kind, new in lists.items():
            if name_reused(seen.get(kind) or {}, new):
                seen["reread"] = True
                log(f"{company}: a {kind} name now belongs to another {kind}. Please check the party, bank and inter-company mappings once.")
            step = next_rename(seen.get(kind) or {}, new)
            while step:
                run(kind, *step)
                step = next_rename(seen[kind], new)
        if seen.pop("reread", False):
            _save(ids_path, data)
            return "reread"
        return True
    except urllib.error.HTTPError as e:
        if e.code == 404:
            log("note: renames need schema_tally_live_sync.sql in Supabase")
            return None
        log(f"note: rename not applied ({e.code}); will try again")
    except OSError as e:
        log(f"note: rename not applied ({e}); will try again")
    return False


def after_masters(cfg, hdr, company, ledgers, groups, lids, gids, ids_path, log):
    """Remember this list's GUIDs and drop names Tally no longer has. Names go only when an earlier complete list is there
    to compare with; a list much shorter than the last one is believed only when it comes a second time."""
    data = _load(ids_path)
    was = data.get(company) or {}
    short = was.get("short") or {}
    keep = {k: v for k, v in was.items() if k in ("ledger", "group", "doing", "reread")}
    for kind, rows, ids in (("ledger", ledgers, lids), ("group", groups, gids)):
        before = len(was.get(kind) or {})
        if not ids:
            continue
        if len(ids) < before - max(3, before // 20) and short.get(kind) != len(ids):
            keep.setdefault("short", {})[kind] = len(ids)
            log(f"warning: {company}: Tally's {kind} list has {len(ids)} names, last time {before}; no name is removed yet")
            continue
        keep[kind] = ids
        if not before:
            continue
        try:
            r = _rpc(cfg, hdr, "tally_prune_masters", {"p_company": company, "p_kind": kind, "p_names": [x["name"] for x in rows]}) or {}
            if r.get("refused"):
                log(f"warning: {company}: {r.get('kept')} {kind} names are not in Tally's list; too many to remove by itself")
            elif r.get("removed"):
                log(f"{company}: {r['removed']} old {kind} name(s) no longer in Tally removed from the app")
        except OSError as e:   # HTTPError is an OSError too: old names stay until the next time
            log(f"note: old names not removed ({e})")
    data[company] = keep
    _save(ids_path, data)


# ---------------------------------------------------------------- is somebody working in Tally right now?
def idle_seconds():
    """Seconds since the last key or mouse move while Tally is the window in front; a large number when it is not."""
    if os.name != "nt":
        return 1e9
    try:
        import ctypes
        from ctypes import wintypes

        class LastInput(ctypes.Structure):
            _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]

        user32, kernel32 = ctypes.WinDLL("user32"), ctypes.WinDLL("kernel32")
        user32.GetForegroundWindow.restype = wintypes.HWND
        user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.GetTickCount.restype = wintypes.DWORD
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(pid))
        handle = kernel32.OpenProcess(0x1000, False, pid.value)   # PROCESS_QUERY_LIMITED_INFORMATION
        if handle:
            try:
                buf, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
                if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)) and "tally" not in os.path.basename(buf.value).lower():
                    return 1e9
            finally:
                kernel32.CloseHandle(handle)
        info = LastInput(ctypes.sizeof(LastInput), 0)
        if user32.GetLastInputInfo(ctypes.byref(info)):
            return ((kernel32.GetTickCount() - info.dwTime) & 0xFFFFFFFF) / 1000.0
    except Exception:  # noqa: BLE001 - never let this stop the sync
        pass
    return float(HEAVY_IDLE)


# ---------------------------------------------------------------- Tally's change counters
def marks_request(company):
    """company: the name Tally knows it by now."""
    from bridge import esc
    fields = "".join(f"<FETCH>{f}</FETCH>" for f in ("Name", "GUID", "AltMstId", "AltVchId"))
    return ("<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Object</TYPE><SUBTYPE>Company</SUBTYPE>"
            f'<ID TYPE="Name">{esc(company)}</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>'
            f"<SVCURRENTCOMPANY>{esc(company)}</SVCURRENTCOMPANY></STATICVARIABLES><FETCHLIST>{fields}</FETCHLIST></DESC></BODY></ENVELOPE>")


def read_marks(cfg, company, now=None):
    """{"guid", "name", "mst", "vch"} of one company. now: its name in Tally, when that is not the one known so far."""
    import bridge
    now = now or bridge.tally_name(company)
    root = bridge.parse_root(bridge.tally_post(cfg["tally_url"], marks_request(now), timeout=20))
    if any(bridge.local(e.tag) == "LINEERROR" for e in root.iter()):
        raise NotLoaded(company)
    for el in root.iter():
        if bridge.local(el.tag) != "COMPANY":
            continue
        name = el.get("NAME") or bridge.child_text(el, "NAME")
        if name and name.strip().casefold() != now.strip().casefold():
            raise NotLoaded(company)   # Tally answered for another company
        mst, vch = (bridge.child_text(el, t).replace(",", "") for t in ("ALTMSTID", "ALTVCHID"))
        if mst.isdigit():   # a company that never had a voucher sends no ALTVCHID
            return {"guid": bridge.child_text(el, "GUID"), "name": (name or "").strip(), "mst": int(mst), "vch": int(vch) if vch.isdigit() else 0}
    raise NoMarks(company)


def read_number(cfg, company, now=None):
    """Tally's own number of a company (the one in its Select Company list), or None. A rename keeps it, a copy has another
    one. Asked separately and only now and then, so a Tally that does not send it loses nothing."""
    import bridge
    now = now or bridge.tally_name(company)
    xml = marks_request(now).replace("<FETCH>AltMstId</FETCH><FETCH>AltVchId</FETCH>", "<FETCH>CompanyNumber</FETCH>")
    try:
        root = bridge.parse_root(bridge.tally_post(cfg["tally_url"], xml, timeout=20))
    except bridge.ET.ParseError:
        return None
    return next((bridge.child_text(e, "COMPANYNUMBER").strip() for e in root.iter()
                 if bridge.local(e.tag) == "COMPANY" and bridge.child_text(e, "COMPANYNUMBER").strip()), None)


def adopt_names(cfg, missing, state, config_path, log, ask=lambda fn, *a: fn(*a), recent=()):
    """Companies Tally no longer knows by name: when exactly one other open company is the same book, it was renamed. Same book =
    same GUID, change numbers not lower than last seen and, where Tally sends it, the same company number. Without the number a
    company the Bridge posts to is taken over only when it answered under its old name minutes ago (recent), because an old
    name that is merely closed looks the same. The Bridge uses the new name from then on; the app, the database and the posting
    keep the first name as the key and show the new one. Returns {company: new name}."""
    import bridge
    import nightly_sync as ns
    from collection_journal import POSTING_COMPANIES
    known = {bridge.tally_name(c).strip().casefold() for c in cfg["companies"]}
    found = {}
    for n in ask(ns.list_companies, cfg["tally_url"]):
        if n.casefold() not in known:
            try:
                m = ask(read_marks, cfg, n, n)
            except (NotLoaded, NoMarks):
                continue
            m["num"] = ask(read_number, cfg, n, n)
            found.setdefault(m["guid"], []).append((n, m))
    out = {}
    for c in missing:
        st = state.get(c) or {}
        same = found.get(st.get("guid")) if st.get("guid") else None
        if not same:
            continue
        sure = [x for x in same if st.get("num") and x[1]["num"] == st["num"]]
        others = [x for x in same if x not in sure and not (st.get("num") and x[1]["num"])]      # number not known: still possible
        pick = sure or others
        shared = any(o != c and o in cfg["companies"] and (state.get(o) or {}).get("guid") == st["guid"] for o in state)
        behind = pick and (pick[0][1]["mst"] < (st.get("mst") or 0) or pick[0][1]["vch"] < (st.get("vch") or 0))
        if len(pick) != 1 or behind or (not sure and (shared or (c in POSTING_COMPANIES and c not in recent))) or pick[0][0] in out.values():
            log(f"Company '{c}' is not open in Tally. {', '.join(repr(x[0]) for x in same)} may be a copy of it, so its sync and posting wait. "
                "Please open the right one under its old name, let the Bridge run, and then rename it.", "ERROR")
            continue
        out[c] = pick[0][0]
    if out:
        save_names(cfg, out, config_path, log)
    return out


def save_names(cfg, new, config_path, log):
    """Write {company: name in Tally} to config.json and use it at once."""
    import bridge
    import nightly_sync as ns

    def change(d):
        names = d.get("tally_names") if isinstance(d.get("tally_names"), dict) else {}
        d["tally_names"] = {c: n for c, n in {**names, **new}.items() if c != n}
        return True
    ns.update_config(change, config_path)
    change(cfg)
    bridge.clean_companies(cfg)
    for c, n in new.items():
        log(f"Company renamed in Tally: '{c}' is now '{n}'. The Bridge, the app and the posting go on with the new name.", "SUCCESS")


def order_reread(path, company, guid=None):
    """A name changed owner: live sync reads the last 60 days again, and the nightly run starts its history from the beginning."""
    st = _load(path).get(company) or {"mst": None, "guid": guid}
    save_state(path, company, {**st, "vch": 0, "rescan": True})


def mark_before_sync(cfg, company):
    """For the nightly run: the counters before it reads this company, or None. Every voucher change up to them is in what it reads."""
    import bridge
    if cfg.get("live_sync_enabled") is not True or company in (cfg.get("use_selected_company") or []):
        return None
    try:
        return read_marks(cfg, company)
    except (NotLoaded, NoMarks, bridge.ET.ParseError):
        return None


def save_state(path, company, st):
    """Write one company's line; the nightly run and the window both use this file."""
    data = _load(path)
    data[company] = st
    _save(path, data)


def db_max_alter(cfg, hdr, company):
    """Highest AlterID among the vouchers of the last 60 days in the database (quick, by date); None when there are none."""
    from bridge import http_json
    since = dt.date.today() - dt.timedelta(days=WINDOW_DAYS)
    qs = urllib.parse.urlencode({"company": "eq." + company, "vdate": f"gte.{since}", "select": "alter_id", "alter_id": "not.is.null", "order": "alter_id.desc", "limit": 1})
    rows = http_json("GET", f"{cfg['supabase_url']}/rest/v1/tally_vouchers?{qs}", hdr) or []
    return rows[0].get("alter_id") if rows else None


def db_months(cfg, hdr, company, guids):
    """Months the database has these vouchers in now (a voucher moved to another date changes two months)."""
    from bridge import http_json
    out = set()
    for i in range(0, len(guids), 50):
        qs = urllib.parse.urlencode({"company": "eq." + company, "guid": f"in.({','.join(guids[i:i + 50])})", "select": "guid,vdate"})
        out |= {r["vdate"][:7] for r in http_json("GET", f"{cfg['supabase_url']}/rest/v1/tally_vouchers?{qs}", hdr) or []}
    return out


class Busy(Exception):
    """Posting or a full sync is using Tally; go on at the next step."""


class Job:
    """What is still to be read for one company. A tail is the unhurried rest: the newest change is in the app already, but
    some change numbers are unexplained (a second edit, a delete, the same voucher saved twice)."""
    def __init__(self, tail=False):
        self.tail = tail
        self.masters = None       # AltMstId to reach
        self.vouchers = None      # AltVchId to reach
        self.since = 0
        self.reach = None         # days to look back, when that is known beforehand
        self.back = 0             # days back from today, next to read
        self.resume = 0           # a newer change came meanwhile: after the first week go on from this day
        self.skipped = False      # days between were not read again, so a tail must
        self.done = False         # everything is read; only the summary is still to be refreshed
        self.next = None          # the tail to read after this one
        self.found, self.gone, self.changed, self.deleted, self.months = set(), {}, 0, 0, set()   # gone: GUID -> day it is missing from

    def left(self):
        """Change numbers not explained by a voucher that was read."""
        return self.vouchers - self.since - sum(1 for a in self.found if self.since < a <= self.vouchers)

    def restart(self):
        self.resume, self.back, self.done = max(self.resume, self.back), 0, False

    def add(self, job):
        """Take over what another job left unexplained."""
        self.since = job.since if self.vouchers is None else min(self.since, job.since)
        self.vouchers, self.found, self.gone = job.vouchers, self.found | job.found, {**self.gone, **job.gone}

    def read_enough(self, oldest):
        if self.done or self.back > oldest or (not self.gone and self.left() <= 0):
            return True
        if self.reach:
            return self.back >= self.reach
        if not self.tail and self.back >= NEAR_DAYS and (self.vouchers in self.found or self.gone):
            return True           # the tail does the rest
        # Tally counts a delete as two. A smaller gap means the voucher was moved to another date: look further for it
        moved = self.gone and self.left() < 2 * len(self.gone)
        return self.back >= (WINDOW_DAYS if (self.tail or self.found or self.gone) and not moved else DEEP_DAYS)


class LiveSync:
    """step() is called every few seconds on a background thread of the window. It never raises for an ordinary failure."""

    def __init__(self, idle=idle_seconds, clock=time.monotonic, sleep=time.sleep, today=dt.date.today):
        self.idle, self.clock, self.sleep, self.today = idle, clock, sleep, today
        self.jobs, self.tails, self.hold, self.told, self.round = {}, {}, {}, {}, None
        self.retry_after = self.next_sweep = self.next_name_check = 0
        self.failures = self.downs = 0
        self.stopped = False
        self.status = "off"
        self.last_change = None
        self.hot = {}                 # company -> until when it is asked more often
        self.next_hot = 0
        self.numbered, self.next_first = set(), 0
        self.names_sent, self.names_after = None, 0        # company names the database has; when to try again
        self.checked, self.changed_at = {}, {}      # company -> time of its last answer / last change brought to the app
        self.reads = []               # (minute, seconds Tally was busy with us) of the last hour

    # ---- small helpers
    def _path(self, name):
        import nightly_sync as ns
        return os.path.join(os.path.dirname(os.path.abspath(ns.CONFIG)), name)

    def _tell(self, report, key, message, level="WARNING"):
        if self.told.get(key) != message:
            self.told[key] = message
            report(message, level)

    def _timed(self, fn, *a):
        """Run one Tally read, never beside a posting or a full sync, then let Tally rest three times as long as it was busy."""
        import nightly_sync as ns
        lock = ns.try_lock(ns.POSTING_LOCK) if ns.lock_is_free() else None
        if lock is None:
            raise Busy()
        t0 = self.clock()
        try:
            with lock:
                return fn(*a)
        finally:
            self._count(t0, self.clock() - t0)
            self.sleep(min(10.0, max(0.05, 3 * (self.clock() - t0))))

    def _count(self, at, seconds):
        minute = int(at // 60)
        if self.reads and self.reads[-1][0] == minute:
            self.reads[-1] = (minute, self.reads[-1][1] + seconds, max(self.reads[-1][2], seconds))
        else:      # a new list, not a change in place: the window reads it from its own thread
            self.reads = [r for r in self.reads if r[0] > minute - 60] + [(minute, seconds, seconds)]

    def tally_load(self):
        """(share of the last hour Tally was busy with live sync in percent, longest single read in seconds), or None."""
        rows, minute = self.reads, int(self.clock() // 60)
        rows = [r for r in rows if r[0] > minute - 60]
        if not rows:
            return None
        return 100 * sum(r[1] for r in rows) / (60 * (minute - rows[0][0] + 1)), max(r[2] for r in rows)

    def _changed(self, c):
        self.last_change = self.changed_at[c] = dt.datetime.now()

    def _free(self, can_continue, need):
        import nightly_sync as ns
        return can_continue() and self.idle() >= need and ns.lock_is_free()

    # ---- one step
    def step(self, report, can_continue):
        import bridge
        import nightly_sync as ns
        now = self.clock()
        try:
            if not os.path.exists(ns.CONFIG) or not ns.have_secret():
                return
            cfg = ns.load_cfg()
            if cfg.get("live_sync_enabled") is not True:
                if self.status != "off":
                    self.__init__(self.idle, self.clock, self.sleep, self.today)
                return
            if self.stopped or now < self.retry_after or not can_continue():
                return
            if not ns.lock_is_free():
                self.status = "waiting"
                return
            if not ns.port_open(cfg["tally_url"]):
                self.status, self.retry_after = "offline", now + 30
                return
            cfg["pause_seconds"] = 0   # rests are taken by _timed
            hdr = bridge.sb_login(cfg, ns.load_secret())
            state = _load(self._path("live_state.json"))
            if now >= self.next_sweep:
                if not self._sweep(cfg, hdr, state, report, can_continue):
                    return
                self.next_sweep = self.clock() + SWEEP_SECONDS
                self._send_names(cfg, hdr)
            elif now >= self.next_hot and not self.round:
                self._ask_hot(cfg, state, can_continue)
                self.next_hot = self.clock() + HOT_SECONDS
            self._work(cfg, hdr, state, report, can_continue, self.clock() + STEP_BUDGET)
            self.failures = self.downs = 0
            self.told.pop("fail", None)
            self.status = "retrying" if self.hold else "working" if self.jobs or self.tails else "watching"
        except Busy:
            self.status = "waiting" if not ns.lock_is_free() else "posting"
        except bridge.TallyDown:
            self.downs, self.round = self.downs + 1, None
            self.status, self.retry_after = "offline", self.clock() + 60 * 2 ** (self.downs - 1)
            if self.downs >= MAX_DOWNS:
                self.stopped, self.status = True, "stopped"
                report(f"Live sync error: Tally did not answer {MAX_DOWNS} times in a row, so live sync has switched itself off. "
                       "The nightly sync is not affected. Turn it off and on in Settings to start again.", "ERROR")
        except (OSError, ValueError, RuntimeError, KeyError, bridge.DataMismatch, bridge.ET.ParseError) as e:
            self.failures += 1; self.round = None
            bridge._TOKENS.clear()
            self.status, self.retry_after = "retrying", self.clock() + min(300, 30 * 2 ** (self.failures - 1))
            self._tell(report, "fail", f"Live sync will try again: {str(e)[:200] or type(e).__name__}")

    # ---- ask every company whether something changed
    def _sweep(self, cfg, hdr, state, report, can_continue):
        import bridge
        import nightly_sync as ns
        skip = set(cfg.get("use_selected_company") or [])
        names = [c for c in cfg["companies"] if c not in skip]
        for work in (self.jobs, self.tails):
            for c in [c for c in work if c not in names]:
                del work[c]
        if not self.round:
            self.round = {"left": list(names), "answered": 0, "no_marks": 0, "missing": []}
        r = self.round
        while r["left"]:
            if not self._free(can_continue, LIGHT_IDLE):
                return False              # the next step goes on with the same company
            c = r["left"][0]
            if c not in names:
                r["left"].pop(0); continue
            try:
                m = self._timed(read_marks, cfg, c)   # Busy: the next step asks this company again
                r["left"].pop(0)
            except NotLoaded:
                r["left"].pop(0); r["missing"].append(c); self.jobs.pop(c, None); self.tails.pop(c, None); continue
            except NoMarks:
                r["left"].pop(0); r["no_marks"] += 1; continue
            r["answered"] += 1; self.checked[c] = dt.datetime.now()
            self.told.pop(c, None)
            st = state.get(c)
            if st is None or (st.get("guid") and m["guid"] and st["guid"] != m["guid"]):   # first time, or another company under this name
                have = db_max_alter(cfg, hdr, c)
                st = state[c] = {"mst": None, "vch": m["vch"] if have is None else have, "guid": m["guid"], "first": True}   # nothing recent to compare with: start from now
                save_state(self._path("live_state.json"), c, st)
            if st.get("first") and m["vch"] == st["vch"]:
                del st["first"]                # the starting number is exact
                save_state(self._path("live_state.json"), c, st)
            self._note(c, st, m)
            if c not in self.numbered:
                self.numbered.add(c)
                num = self._timed(read_number, cfg, c)
                if num and num != st.get("num"):
                    st["num"] = num
                    save_state(self._path("live_state.json"), c, st)
            if m["name"] and m["name"] != bridge.tally_name(c):        # only the capital letters differ, or read_marks had refused
                save_names(cfg, {c: m["name"]}, ns.CONFIG, report); self._changed(c)
        missing = r["missing"]
        if not r["answered"] and (r["no_marks"] or (missing and self._timed(ns.company_loaded, cfg, missing[0]))):
            self._tell(report, "marks", "Live sync: this TallyPrime does not send its change counters. The nightly sync carries on as before.")
            self.round, self.status, self.retry_after = None, "unsupported", self.clock() + 1800
            return False
        self.round = None
        if self.clock() >= self.next_first:
            self.next_first = self.clock() + 600
            self._first_names_back(cfg, state, report)
        if missing:
            return not self._missing(cfg, state, missing, report)      # a renamed company is asked again at once
        return True

    def _first_names_back(self, cfg, state, report):
        """A renamed company whose first name is open again as the same book: the other one was a copy. Go back to the first name."""
        import bridge
        import nightly_sync as ns
        for c, now in list(bridge.TALLY_NAMES.items()):
            if c not in cfg["companies"] or c.casefold() == now.casefold():
                continue
            try:
                m = self._timed(read_marks, cfg, c, c)
            except (NotLoaded, NoMarks):
                continue
            st = state.get(c) or {}
            num = self._timed(read_number, cfg, c, c)
            if m["guid"] and m["guid"] == st.get("guid") and not (num and st.get("num") and num != st["num"]):
                report(f"'{c}' is open in Tally under its first name again, so the Bridge goes back to it. If '{now}' is open too, it is a copy: "
                       "please check whether the last posted entries went there.", "ERROR")
                save_names(cfg, {c: c}, ns.CONFIG, lambda _m, _l: None); self._changed(c)

    def _send_names(self, cfg, hdr):
        """Give the app the names Tally uses now (only when they changed)."""
        import bridge
        names = {c: n for c, n in bridge.TALLY_NAMES.items() if c in cfg["companies"]}
        if names == self.names_sent or self.clock() < self.names_after:
            return
        try:
            _rpc(cfg, hdr, "tally_set_company_names", {"p_names": names})
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise                                  # sign in again
            self.names_after = self.clock() + 600      # without the SQL the app goes on showing the first name; vouchers go on
            return
        self.names_sent = names

    def _ask_hot(self, cfg, state, can_continue):
        """Between two rounds, ask only the companies somebody is working in right now."""
        now = self.clock()
        self.hot = {c: until for c, until in self.hot.items() if until > now}
        for c in list(self.hot):
            st = state.get(c)
            if c not in cfg["companies"] or st is None:
                continue
            if not self._free(can_continue, LIGHT_IDLE):
                return
            try:
                m = self._timed(read_marks, cfg, c)
            except (NotLoaded, NoMarks):
                self.hot.pop(c, None)      # the next round deals with it
                continue
            if not st.get("guid") or not m["guid"] or st["guid"] == m["guid"]:
                self.checked[c] = dt.datetime.now()
                self._note(c, st, m)

    def _note(self, c, st, m):
        job = self.jobs.get(c) or Job()
        if m["mst"] != st.get("mst"):
            job.masters = m["mst"]
        if m["vch"] == st["vch"]:
            job.vouchers = None                   # nothing to read, or a full sync has read it meanwhile
        elif m["vch"] != job.vouchers:
            job.since = st["vch"] if m["vch"] > st["vch"] else 0   # lower than before: a backup was restored, take every voucher
            job.vouchers = m["vch"]
            job.restart()
            self.hot[c] = self.clock() + HOT_FOR
            # just switched on: only a rough starting number is known, so look at the last week; the nightly sync has the rest
            job.reach = WINDOW_DAYS if not job.since else NEAR_DAYS if st.get("first") else None
        if job.masters is not None or job.vouchers is not None:
            self.jobs[c] = job
        else:
            self.jobs.pop(c, None)

    def _missing(self, cfg, state, missing, report):
        """Say once that a company is not open; if it was renamed in Tally, go on under its new name. True = something was renamed."""
        import nightly_sync as ns
        tell = lambda m, level: self._tell(report, m, m, level)
        renamed = {}
        if self.clock() >= self.next_name_check or any(c not in self.told for c in missing):
            self.next_name_check = self.clock() + 600
            now = dt.datetime.now()
            recent = {c for c, at in self.checked.items() if (now - at).total_seconds() < 600}
            renamed = adopt_names(cfg, missing, state, ns.CONFIG, tell, self._timed, recent)
        for c in missing:
            if c in renamed:
                self.told.pop(c, None); self._changed(c)
            elif c not in self.told:
                self._tell(report, c, f"Live sync: {c} is not loaded in Tally")
        return bool(renamed)

    # ---- read what changed
    def _work(self, cfg, hdr, state, report, can_continue, until):
        import bridge
        while (self.jobs or self.tails) and self.clock() < until:
            idle, now, ready = self.idle(), self.clock(), []
            for c, j in self.jobs.items():
                if j.masters is not None and idle >= HEAVY_IDLE:
                    ready.append((0, 0, c, "masters"))
                if j.vouchers is not None and idle >= (LIGHT_IDLE if j.back < WINDOW_DAYS else DEEP_IDLE):
                    ready.append((1, j.back, c, "day"))
            for c, j in self.tails.items():
                if idle >= (DEEP_IDLE if j.back >= WINDOW_DAYS else LIGHT_IDLE if j.gone else HEAVY_IDLE):
                    ready.append((2, j.back, c, "tail"))
            ready = [r for r in ready if self.hold.get(r[2:], (0, 0))[1] <= now]
            if not ready or not self._free(can_continue, LIGHT_IDLE):
                return
            c, what = key = min(ready)[2:]
            try:
                if what == "masters":
                    done = self._masters(cfg, hdr, c, state, report)
                else:
                    done = self._vouchers(cfg, hdr, c, state, report, self.jobs[c] if what == "day" else self.tails[c])
                self.hold.pop(key, None); self.told.pop(key, None)
            except (OSError, ValueError, RuntimeError, KeyError, bridge.DataMismatch, bridge.ET.ParseError) as e:
                if isinstance(e, bridge.TallyDown):
                    raise
                n = self.hold.get(key, (0, 0))[0] + 1      # only this piece of work waits; other companies go on
                self.hold[key] = (n, self.clock() + min(1800, 30 * 2 ** (n - 1)))
                bridge._TOKENS.clear()
                self._tell(report, key, f"Live sync: {c}: will try again: {str(e)[:200] or type(e).__name__}")
                continue
            job = self.jobs.get(c)
            if job and job.masters is None and job.vouchers is None:
                del self.jobs[c]
            if done is False:
                return             # the summary is being rebuilt right now: finish on the next step

    def _vouchers(self, cfg, hdr, c, state, report, job):
        """Read one more day; when that was enough, finish. False = the summary is busy."""
        import bridge
        oldest = (self.today() - dt.date.fromisoformat(bridge.company_cfg(cfg, c)["start_date"])).days
        if not job.read_enough(oldest):
            self._day(cfg, hdr, c, job)
            if job.back == NEAR_DAYS and job.resume > NEAR_DAYS:
                job.back, job.resume, job.skipped = job.resume, 0, True
        if not job.read_enough(oldest):
            return True
        job.done = True
        rest = (not job.tail and (job.skipped or job.back < min(WINDOW_DAYS, oldest + 1))
                and (job.gone or ((job.skipped or not job.reach) and job.left() > 0)))
        if not rest:
            self._confirm_gone(cfg, hdr, c, job, report)
        if job.months and not self._touch(cfg, hdr, c, job.months):
            return False
        if job.changed or job.deleted:
            self._changed(c)
            report(f"Live sync: {c}: {job.changed} voucher(s) updated" + (f", {job.deleted} deleted" if job.deleted else ""), "SUCCESS")
            job.changed = job.deleted = 0
        if job.tail:
            del self.tails[c]
            if job.next:
                self.tails[c] = job.next
            return True
        if rest:
            running = self.tails.get(c)          # a tail under way is finished first, or a busy day would restart it for ever
            tail = (running.next if running else None) or Job(tail=True)
            tail.add(job)
            tail.back = NEAR_DAYS if job.skipped or running else job.back
            if running:
                running.next = tail
            else:
                self.tails[c] = tail
        st = state[c]
        st["vch"] = job.vouchers
        st.pop("first", None)
        fresh = self.jobs[c] = Job()
        fresh.masters = job.masters
        save_state(self._path("live_state.json"), c, st)
        return True

    def _masters(self, cfg, hdr, c, state, report):
        import bridge
        import nightly_sync as ns
        st, target = state[c], self.jobs[c].masters
        lids, gids, quiet = {}, {}, lambda m: None
        ledgers = self._timed(bridge.fetch_ledgers, cfg, c, quiet, None, lids)
        if not ledgers:
            raise RuntimeError("Tally returned no ledgers")
        groups = self._timed(bridge.fetch_groups, cfg, c, quiet, None, gids)
        path = self._path("master_ids.json")
        ledgers, _ = self._timed(bridge.live_openings, cfg, c, ledgers, self._path("openings.json"), lambda m: report("Live sync: " + m, "WARNING") if m.startswith("note:") else None)

        def tell(m):
            report("Live sync: " + m, "SUCCESS" if "renamed:" in m or "removed from" in m else "WARNING")
            if "renamed:" in m:
                self._changed(c)

        ok = before_masters(cfg, hdr, c, lids, gids, path, ns.CONFIG, tell)
        if ok is False:
            raise RuntimeError("a rename could not be saved")
        if ok == "reread":         # vouchers read around the change may carry the wrong name: read the 60 days again
            order_reread(self._path("live_state.json"), c)
            st.update(vch=0, rescan=True)
            self.jobs[c] = Job()
        bridge.upload_ledgers(cfg, hdr, ledgers, quiet)
        if groups:
            bridge.sb_upsert_soft(cfg, hdr, "tally_groups", groups, "company,name", quiet)
        if ok:
            after_masters(cfg, hdr, c, ledgers, groups, lids, gids, path, tell)
        st["mst"], self.jobs[c].masters = target, None
        save_state(self._path("live_state.json"), c, st)

    def _read_day(self, cfg, c, day):
        import bridge
        return self._timed(lambda: bridge.fetch_day(cfg, c, day, lambda m: None, strict=True))

    def _day(self, cfg, hdr, c, job):
        import bridge
        day = self.today() - dt.timedelta(days=job.back)
        rows = self._read_day(cfg, c, day)
        new = [v for v in rows if (v["alter_id"] or 0) > job.since and v["alter_id"] not in job.found]
        if new:
            job.months |= db_months(cfg, hdr, c, [v["guid"] for v in new]) | {str(day)[:7]}
            now = dt.datetime.now(dt.timezone.utc).isoformat()
            for v in new:
                v["synced_at"] = now
            bridge.sb_upsert(cfg, hdr, "tally_vouchers", new, "company,guid")
            job.found |= {v["alter_id"] for v in new}
            job.changed += len(new)
        here = {v["guid"] for v in rows}
        tail = self.tails.get(c)
        for j in (job, tail, tail and tail.next):
            for g in [g for g in (j.gone if j else ()) if g in here]:
                del j.gone[g]          # only moved to this date
        for g in bridge.missing_guids(bridge.sb_stored(cfg, hdr, c, [day]), here):
            job.gone[g] = day          # deleted, or moved to a date not read yet: decided at the end
        job.back += 1

    def _confirm_gone(self, cfg, hdr, c, job, report):
        """Vouchers that turned up nowhere: read their day once more, and only then mark them deleted."""
        import bridge
        if len(job.gone) > MAX_GONE:
            report(f"Live sync: {c}: {len(job.gone)} vouchers are missing from Tally; too many to mark deleted by itself. The nightly sync will look again.", "WARNING")
            job.gone.clear()
        for day in sorted(set(job.gone.values())):
            here = {v["guid"] for v in self._read_day(cfg, c, day)}
            out = [g for g, d in job.gone.items() if d == day]
            lost = [g for g in out if g not in here]
            bridge.sb_flag_deleted(cfg, hdr, c, lost, day)   # only if the database still has it on that day
            if lost:
                job.deleted += len(lost); job.months.add(str(day)[:7])
            for g in out:
                del job.gone[g]

    def _touch(self, cfg, hdr, c, months):
        """Refresh the app's monthly summary for the changed months. False = busy, try again."""
        try:
            todo = sorted(months)
            for i in range(0, len(todo), 3):
                if _rpc(cfg, hdr, "tally_live_touch", {"p_company": c, "p_months": [m + "-01" for m in todo[i:i + 3]]}) is False:
                    return False
        except urllib.error.HTTPError as e:
            if e.code != 404:          # without the SQL the 15-minute refresh in the database does it
                raise
        months.clear()
        return True
