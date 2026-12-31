#!/usr/bin/env python3
"""Nabiad Bridge: nightly runner + helpers used by the setup window (setup_gui.pyw).

Run by Windows Task Scheduler (default 00:30, stops by 06:00):  py nightly_sync.py --until 06:00
First full history load on a new PC:                              py nightly_sync.py --backfill
Before loading older years (read-only report, uploads nothing):  py nightly_sync.py --discover

What it does, in this order, for every company in config.json:
  1. check that Tally answers on its port (waits and retries until the end time, a crashed Tally is never hammered);
  2. check that the company is loaded in Tally (a company that is not loaded is skipped, never replaced by another one);
  3. run bridge.py for that company (read-only from Tally, upsert into Supabase);
  4. a company that fails 3 times is skipped and written to tally_sync_runs and nightly_status.json.
The bridge password is stored encrypted for THIS Windows user only (Windows DPAPI) in bridge_secret.json.
Opt-in Distribution posting uses a separate queue and a verified Journal write.
"""
import argparse, base64, datetime as dt, json, os, random, subprocess, sys, time, urllib.parse
import xml.etree.ElementTree as ET
from uuid import UUID

if sys.stdout is None:  # started by pythonw (no console window): keep print() harmless, the log file has everything
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = sys.stdout

FROZEN = bool(getattr(sys, "frozen", False))  # packaged with PyInstaller: one exe runs the app, the engine (--engine) and bridge.py (--bridge)
HERE = os.path.dirname(os.path.abspath(sys.executable if FROZEN else __file__))
CONFIG = os.path.join(HERE, "config.json")
SECRET = os.path.join(HERE, "bridge_secret.json")
LOG = os.path.join(HERE, "nightly_log.txt")
STATUS = os.path.join(HERE, "nightly_status.json")
LOCK = os.path.join(HERE, "nightly.lock")
POSTING_LOCK = os.path.join(HERE, "distribution_posting.lock")
STOP_FLAG = os.path.join(HERE, "nightly_stop.flag")
ARCHIVE_FLAG = os.path.join(HERE, "archive_running.flag")   # archive.py is loading old years, a few days at a time
ARCHIVE_WAIT = 900   # seconds the nightly sync waits for that
SCHEDULE_STATE = os.path.join(HERE, "schedule_state.json")
SCHEDULE_REVISION = 2  # raise when the way the task is created changes; the app then asks for one click on "Install schedule"
TASK_NAME = "NabiadBridgeNightly"
CREATE_NO_WINDOW = 0x08000000


# ---------------------------------------------------------------- logging
def log(msg):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + str(msg)
    print(line, flush=True)
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > 3_000_000:  # keep the log small: drop the older half
            with open(LOG, "rb") as f:
                data = f.read()
            with open(LOG, "wb") as f:
                f.write(data[len(data) // 2:])
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


# ---------------------------------------------------------------- one job at a time (released by Windows even if the program crashes)
_lock_handle = None


def try_lock(path):
    """Hold the returned file open for the duration of the lock."""
    f = open(path, "a+")
    try:
        if os.name == "nt":
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return None
    return f


def acquire_lock():
    """True if this process now owns the mirror job lock."""
    global _lock_handle
    _lock_handle = try_lock(LOCK)
    return _lock_handle is not None


def release_lock():
    """Release the mirror job lock if this process owns it."""
    global _lock_handle
    if _lock_handle is not None:
        try:
            _lock_handle.close()
        finally:
            _lock_handle = None


def lock_is_free():
    lock = try_lock(LOCK)
    if lock is None:
        return False
    lock.close()
    return True


def nap(seconds):
    """Sleep in 1 second steps so a Stop request is noticed quickly."""
    end = time.time() + seconds
    while time.time() < end and not stop_requested():
        time.sleep(min(1, max(0, end - time.time())))


def stop_requested():
    return os.path.exists(STOP_FLAG)


# ---------------------------------------------------------------- password storage (Windows DPAPI, current user only)
def _dpapi():
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.c_void_p)]

    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    return ctypes, Blob, crypt32, kernel32


def dpapi_encrypt(text):
    if os.name != "nt":
        raise RuntimeError("Password encryption needs Windows.")
    ctypes, Blob, crypt32, kernel32 = _dpapi()
    raw = text.encode("utf-8")
    buf = ctypes.create_string_buffer(raw, len(raw))
    inb, out = Blob(len(raw), ctypes.cast(buf, ctypes.c_void_p)), Blob()
    if not crypt32.CryptProtectData(ctypes.byref(inb), "NabiadBridge", None, None, None, 0, ctypes.byref(out)):
        raise ctypes.WinError()
    try:
        return base64.b64encode(ctypes.string_at(out.pbData, out.cbData)).decode("ascii")
    finally:
        kernel32.LocalFree(out.pbData)


def dpapi_decrypt(b64):
    if os.name != "nt":
        raise RuntimeError("Password decryption needs Windows.")
    ctypes, Blob, crypt32, kernel32 = _dpapi()
    raw = base64.b64decode(b64)
    buf = ctypes.create_string_buffer(raw, len(raw))
    inb, out = Blob(len(raw), ctypes.cast(buf, ctypes.c_void_p)), Blob()
    if not crypt32.CryptUnprotectData(ctypes.byref(inb), None, None, None, None, 0, ctypes.byref(out)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(out.pbData, out.cbData).decode("utf-8")
    finally:
        kernel32.LocalFree(out.pbData)


def save_secret(email, password):
    with open(SECRET, "w", encoding="utf-8") as f:
        json.dump({"email": email, "password_enc": dpapi_encrypt(password)}, f)


def load_secret():
    """(email, password) or (None, None). Fails if the file belongs to another Windows user or PC."""
    if not os.path.exists(SECRET):
        return None, None
    with open(SECRET, encoding="utf-8") as f:
        d = json.load(f)
    return d["email"], dpapi_decrypt(d["password_enc"])


def have_secret():
    return os.path.exists(SECRET)


# ---------------------------------------------------------------- config
def load_cfg():
    from bridge import clean_companies
    with open(CONFIG, encoding="utf-8") as f:
        return clean_companies(json.load(f))


def update_config(change, path=None, wait=10):
    """Change config.json safely: change(cfg) edits the loaded dict and returns True when it changed something.
    Holds the posting lock, because the posting worker writes party mappings to the same file."""
    path = path or CONFIG
    end = time.time() + wait
    lock = try_lock(POSTING_LOCK)
    while lock is None and time.time() < end:
        time.sleep(0.2)
        lock = try_lock(POSTING_LOCK)
    if lock is None:
        raise OSError("config.json is in use")
    with lock:
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
        if not change(cfg):
            return False
        tmp = path + ".live.tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2, ensure_ascii=False)
        os.replace(tmp, path)
        return True


def write_config(companies, start_dates, tally_url, supabase_url, anon_key, default_start="2023-01-01"):
    """Create or update config.json from the setup window. Existing keys (e.g. intercompany_ledgers) are kept."""
    from bridge import clean_companies
    cfg = load_cfg() if os.path.exists(CONFIG) else {}
    cfg.update({"tally_url": tally_url, "supabase_url": supabase_url.rstrip("/"), "supabase_anon_key": anon_key,
                "companies": list(companies), "use_selected_company": []})
    for k, v in {"start_date": default_start, "window_days": 60, "deep_days": 150, "batch_days": 30,
                 "ledgers_every_days": 7, "pause_seconds": 0.4}.items():
        cfg.setdefault(k, v)
    ic = cfg.setdefault("intercompany_ledgers", {})
    for c in cfg["companies"]:
        ic.setdefault(c, c)  # a ledger named exactly like another company marks an inter-company entry
    cfg["company_start_dates"] = {c: d for c, d in start_dates.items() if c in companies and d and d != default_start}
    clean_companies(cfg)
    with open(CONFIG, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    return cfg


# ---------------------------------------------------------------- Tally (read-only, standard reports only)
def tally_port(url):
    p = urllib.parse.urlparse(url)
    return p.hostname or "localhost", p.port or 9000


def port_open(url, timeout=3):
    import socket
    host, port = tally_port(url)
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def list_companies(url):
    """Names of the companies Tally has loaded right now (standard 'List of Companies' collection, read-only)."""
    import bridge
    xml = ("<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE>"
           "<ID>List of Companies</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML"
           "</SVEXPORTFORMAT></STATICVARIABLES></DESC></BODY></ENVELOPE>")
    text = bridge.tally_post(url, xml)
    names = []
    for el in bridge.parse_root(text).iter():
        if bridge.local(el.tag) != "COMPANY":
            continue
        n = el.get("NAME") or bridge.child_text(el, "NAME") or bridge.child_text(el, "BASICCOMPANYNAME")
        if n and n.strip() and n.strip() not in names:
            names.append(n.strip())
    return names


def _tally_day(s):
    """'20160401', '1-Apr-2016' or '01-Apr-16' -> '2016-04-01'; '' when Tally sent nothing usable."""
    s = (s or "").strip()
    if len(s) == 8 and s.isdigit():
        return f"{s[:4]}-{s[4:6]}-{s[6:]}"
    for f in ("%d-%b-%Y", "%d-%b-%y", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(s, f).date().isoformat()
        except ValueError:
            pass
    return ""


def company_books(url, name):
    """Books beginning and financial-year start of one loaded company. Same documented Company object export with a
    FETCHLIST that live sync already uses (no TDL, read-only). {"name", "guid", "books_from", "fy_from"}; dates as
    YYYY-MM-DD, '' when Tally does not send one. None when Tally does not have that company open."""
    import bridge
    fields = "".join(f"<FETCH>{f}</FETCH>" for f in ("Name", "GUID", "BooksFrom", "StartingFrom"))
    xml = ("<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Object</TYPE><SUBTYPE>Company</SUBTYPE>"
           f'<ID TYPE="Name">{bridge.esc(name)}</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>'
           f"<SVCURRENTCOMPANY>{bridge.esc(name)}</SVCURRENTCOMPANY></STATICVARIABLES><FETCHLIST>{fields}</FETCHLIST></DESC></BODY></ENVELOPE>")
    root = bridge.parse_root(bridge.tally_post(url, xml, timeout=20))
    if any(bridge.local(e.tag) == "LINEERROR" for e in root.iter()):
        return None
    for el in root.iter():
        if bridge.local(el.tag) == "COMPANY" and len(el):   # Tally also sends an object count called COMPANY, before the company itself
            return {"name": (el.get("NAME") or bridge.child_text(el, "NAME") or name).strip(), "guid": bridge.child_text(el, "GUID").strip(),
                    "books_from": _tally_day(bridge.child_text(el, "BOOKSFROM")), "fy_from": _tally_day(bridge.child_text(el, "STARTINGFROM"))}
    return None


def _family(name):
    """'Nabiad-ChawkBazar-2026' and 'Nabiad ChawkBazar 2025' -> 'nabiadchawkbazar': the same business in another year's file."""
    import re
    return re.sub(r"[^a-z]", "", re.sub(r"(19|20)\d\d(-\d\d)?", "", name.casefold()))


DISCOVERY_COLS = ["company", "in_bridge", "books_from", "fy_from", "bridge_start", "not_in_app", "same_book_as", "maybe_same_business_as", "note"]


def discover(cfg, log=print, pause=None):
    """Read-only check before a full history load: every company open in Tally with its Books beginning date, the start
    date the Bridge uses for it, the period that is in Tally but not in the app, and open companies that look like the
    same business in another year's file (same Tally GUID, or the same name without the year). Reads nothing else,
    uploads nothing and changes no setting. Returns a list of dicts with DISCOVERY_COLS."""
    import bridge
    url, wait = cfg["tally_url"], float(cfg.get("pause_seconds", 2) if pause is None else pause)
    picked = {bridge.tally_name(c).strip().casefold(): c for c in cfg.get("companies", [])}
    rows = []
    for n in list_companies(url):
        time.sleep(wait)
        info = company_books(url, n)
        c = picked.get(n.casefold())
        start = bridge.company_cfg(cfg, c)["start_date"] if c else ""
        info = info or {"name": n, "guid": "", "books_from": "", "fy_from": ""}
        gap = ""
        if c and info["books_from"] and start and info["books_from"] < start:
            gap = f"{info['books_from']} .. {(dt.date.fromisoformat(start) - dt.timedelta(days=1)).isoformat()}"
        note = ("Tally did not send the Books beginning date" if not info["books_from"] else
                "not in the Bridge yet" if not c else "in the app from its Books beginning" if not gap else "older years are not in the app")
        rows.append({"company": n, "in_bridge": "yes" if c else "no", "books_from": info["books_from"], "fy_from": info["fy_from"],
                     "bridge_start": start, "not_in_app": gap, "same_book_as": "", "maybe_same_business_as": "", "note": note, "_guid": info["guid"]})
        log(f"{n}: books from {info['books_from'] or '?'}, Bridge from {start or '-'}" + (f", not in the app {gap}" if gap else ""))
    for r in rows:
        r["same_book_as"] = "; ".join(o["company"] for o in rows if o is not r and r["_guid"] and o["_guid"] == r["_guid"])
        r["maybe_same_business_as"] = "; ".join(o["company"] for o in rows if o is not r and _family(o["company"]) and _family(o["company"]) == _family(r["company"]))
    for r in rows:
        del r["_guid"]
    return rows


def write_discovery(rows, folder=None, now=None):
    """Save the discovery as CSV (opens in Excel) and JSON next to the app. No amounts, only names and dates."""
    import csv
    folder = folder or os.path.dirname(CONFIG)   # the Bridge folder, next to config.json
    stamp = (now or dt.datetime.now()).strftime("%Y%m%d-%H%M")
    base = os.path.join(folder, f"tally_history_discovery_{stamp}")
    with open(base + ".csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=DISCOVERY_COLS); w.writeheader(); w.writerows(rows)
    with open(base + ".json", "w", encoding="utf-8") as f:
        json.dump({"made": stamp, "companies": rows}, f, ensure_ascii=False, indent=1)
    return base + ".csv"


def company_loaded(cfg, company):
    """True if Tally answers for this company by name. A company that is not loaded gives a LINEERROR."""
    import bridge
    d = dt.date.today().strftime("%d-%b-%Y")
    text = bridge.tally_post(cfg["tally_url"], bridge.request_xml(
        "Day Book", company, {"SVCURRENTDATE": d, "SVFROMDATE": d, "SVTODATE": d}))
    return "LINEERROR" not in text.upper()


def company_renamed(cfg, company):
    """True when this company is open in Tally under a new name (known by its GUID); from now on that name is used."""
    import live_sync
    state = live_sync._load(os.path.join(os.path.dirname(os.path.abspath(CONFIG)), "live_state.json"))
    if not (state.get(company) or {}).get("guid"):
        return False
    try:
        return company in live_sync.adopt_names(cfg, [company], state, CONFIG, lambda m, _level: log(m))
    except Exception as e:  # noqa: BLE001 - then it is simply "not loaded"
        log(f"{company}: could not look for a new name ({e})")
        return False


def test_company(cfg, company, days_back=3):
    """Read a few recent days by name. Returns (ok, message). Nothing is uploaded."""
    import bridge
    if not company_loaded(cfg, company):
        return False, "not loaded in Tally (or the name differs)"
    total, today = 0, dt.date.today()
    for i in range(days_back):
        total += len(bridge.fetch_day(cfg, company, today - dt.timedelta(days=i), lambda m: None))
    return True, f"ok, {total} vouchers in the last {days_back} days"


def test_login(cfg, email, password):
    import bridge
    os.environ["TALLY_BRIDGE_EMAIL"], os.environ["TALLY_BRIDGE_PASSWORD"] = email, password
    bridge._RELOGIN["cfg"] = cfg
    hdr = bridge.sb_login(cfg)
    rows = bridge.http_json("GET", cfg["supabase_url"] + "/rest/v1/tally_sync_runs?select=id&limit=1", hdr)
    return rows is not None


def fetch_runs(cfg, limit=300):
    """Recent rows of tally_sync_runs using the saved login. Raises on any problem."""
    import bridge
    email, password = load_secret()
    if not email:
        raise RuntimeError("login not saved")
    os.environ["TALLY_BRIDGE_EMAIL"], os.environ["TALLY_BRIDGE_PASSWORD"] = email, password
    bridge._RELOGIN["cfg"] = cfg
    hdr = bridge.sb_login(cfg)
    q = f"/rest/v1/tally_sync_runs?select=company,kind,started_at,finished_at,ok,vouchers,ledgers,error&order=started_at.desc&limit={limit}"
    return bridge.http_json("GET", cfg["supabase_url"] + q, hdr) or []


# ---------------------------------------------------------------- Windows Task Scheduler
def _hhmm(s):
    h, m = s.split(":")
    return int(h), int(m)


def _duration(start, until):
    (h1, m1), (h2, m2) = _hhmm(start), _hhmm(until)
    mins = (h2 * 60 + m2 - h1 * 60 - m1) % (24 * 60) or 24 * 60
    return mins


def write_run_bat(until):
    py = sys.executable
    if py.lower().endswith("pythonw.exe"):
        py = py[:-len("pythonw.exe")] + "python.exe"
    path = os.path.join(HERE, "run_nightly.bat")
    with open(path, "w", encoding="ascii", newline="\r\n") as f:
        run = f'"{py}" --engine' if FROZEN else f'"{py}" nightly_sync.py'
        f.write(f'@echo off\ncd /d "{HERE}"\n{run} --until {until} >> nightly_console.txt 2>&1\n')
    return path


def _atomic_write_json(path, data, indent=None):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=indent)
    os.replace(tmp, path)


def _write_schedule_state(start, until):
    try:
        _atomic_write_json(SCHEDULE_STATE, {
            "revision": SCHEDULE_REVISION, "start": start, "until": until,
            "installed": dt.datetime.now().isoformat(timespec="seconds"),
        })
    except OSError:
        pass


def schedule_start():
    """Start time (HH:MM) of the installed task as recorded by this app, or ''."""
    try:
        with open(SCHEDULE_STATE, encoding="utf-8") as f:
            v = str(json.load(f).get("start", ""))
        _hhmm(v)
        return v
    except (OSError, ValueError, TypeError):
        return ""


def schedule_revision_installed():
    """Revision of the app that created the installed task (0 = unknown / created before revisions existed)."""
    try:
        with open(SCHEDULE_STATE, encoding="utf-8") as f:
            return int(json.load(f).get("revision", 0))
    except (OSError, ValueError, TypeError):
        return 0


def schedule_needs_refresh():
    return schedule_revision_installed() < SCHEDULE_REVISION


def install_schedule(start="00:30", until="06:00"):
    """Daily task for the current Windows user. Tries a full XML task (wake PC, run late if it was off), else plain."""
    bat = write_run_bat(until)  # kept for running by hand
    pyw = sys.executable
    if pyw.lower().endswith("python.exe"):
        pyw = pyw[:-len("python.exe")] + "pythonw.exe"
    script_args = lambda until: f"--engine --until {until}" if FROZEN else f"nightly_sync.py --until {until}"
    mins = _duration(start, until)
    user = os.environ.get("USERDOMAIN", "") + "\\" + os.environ.get("USERNAME", "")
    first = dt.date.today().isoformat() + f"T{start}:00"
    xml = f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Nabiad Bridge: read-only Tally to Supabase mirror (nightly)</Description></RegistrationInfo>
  <Triggers><CalendarTrigger><StartBoundary>{first}</StartBoundary><Enabled>true</Enabled>
    <ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>{user}</UserId><LogonType>InteractiveToken</LogonType>
    <RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable><WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>PT{mins // 60}H{mins % 60}M</ExecutionTimeLimit><Enabled>true</Enabled></Settings>
  <Actions Context="Author"><Exec><Command>{pyw}</Command><Arguments>{script_args(until)}</Arguments><WorkingDirectory>{HERE}</WorkingDirectory></Exec></Actions>
</Task>"""
    xml_path = os.path.join(HERE, "nightly_task.xml")
    with open(xml_path, "w", encoding="utf-16") as f:
        f.write(xml)
    r = subprocess.run(["schtasks", "/Create", "/TN", TASK_NAME, "/XML", xml_path, "/F"], capture_output=True, text=True,
                       creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    if r.returncode == 0:
        _write_schedule_state(start, until)
        return True, f"Scheduled daily at {start} (stops by {until}), wakes the PC, runs late if the PC was off."
    r2 = subprocess.run(["schtasks", "/Create", "/TN", TASK_NAME, "/TR", f'"{pyw}" ' + (f"--engine --until {until}" if FROZEN else f'"{os.path.join(HERE, "nightly_sync.py")}" --until {until}'), "/SC", "DAILY", "/ST", start, "/F"],
                        capture_output=True, text=True, creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    if r2.returncode == 0:
        _write_schedule_state(start, until)
        return True, f"Scheduled daily at {start} (basic mode: the PC must be on and you signed in). {r.stderr.strip()[:120]}"
    return False, (r.stderr or r.stdout or r2.stderr or r2.stdout).strip()[:300]


def query_schedule():
    r = subprocess.run(["schtasks", "/Query", "/TN", TASK_NAME, "/FO", "LIST", "/V"], capture_output=True, text=True,
                       creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    if r.returncode != 0:
        return None
    keep = ("Next Run Time", "Last Run Time", "Last Result", "Status")
    return "\n".join(l.strip() for l in r.stdout.splitlines() if l.split(":")[0].strip() in keep)


def remove_schedule():
    r = subprocess.run(["schtasks", "/Delete", "/TN", TASK_NAME, "/F"], capture_output=True, text=True,
                       creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    if r.returncode == 0:
        try:
            os.remove(SCHEDULE_STATE)
        except OSError:
            pass
    return r.returncode == 0


def run_schedule_now():
    r = subprocess.run(["schtasks", "/Run", "/TN", TASK_NAME], capture_output=True, text=True,
                       creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    return r.returncode == 0, (r.stderr or r.stdout).strip()[:200]


# ---------------------------------------------------------------- the nightly run
def run_bridge(company, env, minutes, backfill, pause, dry_run):
    py = sys.executable
    if py.lower().endswith("pythonw.exe"):
        py = py[:-len("pythonw.exe")] + "python.exe"
    cmd = ([sys.executable, "--bridge"] if FROZEN else [py, os.path.join(HERE, "bridge.py")]) + [
        "--config", CONFIG, "--company", company, "--confirm-live", "--pause", str(pause)]
    if not dry_run:
        cmd.append("--upload")
    if backfill:
        cmd += ["--deep-days", "5000"]
    elif minutes is not None:
        cmd += ["--max-minutes", str(max(1, int(minutes)))]
    p = subprocess.Popen(cmd, cwd=HERE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         encoding="utf-8", errors="replace", creationflags=CREATE_NO_WINDOW if os.name == "nt" else 0)
    last = ""
    try:
        for line in p.stdout:
            if stop_requested():
                p.terminate()  # progress is saved after every batch; uploads are idempotent
            line = line.rstrip()
            if line and ("days read" in line or "STOP" in line or "warning" in line or "Error" in line or "error" in line):
                log("   " + line)
            if line:
                last = line
        return p.wait(), last
    finally:
        if getattr(p, "stdout", None) is not None and hasattr(p.stdout, "close"):
            p.stdout.close()


def record_failure(cfg, env, company, message):
    """Write a failed night into tally_sync_runs so the app can show it. Never raises."""
    try:
        import bridge
        os.environ["TALLY_BRIDGE_EMAIL"], os.environ["TALLY_BRIDGE_PASSWORD"] = env["TALLY_BRIDGE_EMAIL"], env["TALLY_BRIDGE_PASSWORD"]
        bridge._RELOGIN["cfg"] = cfg
        hdr = bridge.sb_login(cfg)
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        bridge.sb_log_run(cfg, hdr, {"company": company, "kind": "daybook", "started_at": now, "finished_at": now,
                                     "ok": False, "error": message[:500], "bridge_version": bridge.VERSION})
    except BaseException as e:  # noqa
        log(f"   could not record the failure online: {e}")


def posting_mappings(cfg):
    """Validate the opt-in destination before connecting or sending credentials."""
    from collection_journal import DISTRIBUTION_COMPANY

    target = urllib.parse.urlsplit(cfg["tally_url"])
    if (
        target.scheme != "http" or target.hostname not in {"localhost", "127.0.0.1", "::1"}
        or target.username is not None or target.path not in {"", "/"}
        or target.query or target.fragment
        or DISTRIBUTION_COMPANY in cfg.get("use_selected_company", [])
        or urllib.parse.urlsplit(cfg["supabase_url"]).scheme != "https"
    ):
        raise ValueError("Expected a local Tally endpoint and an explicit Distribution company")
    mappings = cfg.get("distribution_party_ledgers")
    if not isinstance(mappings, dict) or not mappings:
        raise ValueError("No approved Distribution party ledger mappings are configured")
    if any(not isinstance(name, str) or not name.strip() for name in mappings.values()):
        raise ValueError("Invalid Distribution party ledger mapping")
    return {UUID(party_id): name for party_id, name in mappings.items()}


class DistributionPostingPoller:
    """One queue check at a time. Network calls run on the desktop's background thread."""

    BASE_BACKOFF = 30
    MAX_BACKOFF = 300
    CIRCUIT_THRESHOLD = 5

    def __init__(self, jitter=None):
        self.session = None
        self.retry_after = 0
        self.last_error = None
        self.review_after = {}
        self.consecutive_failures = 0
        self.circuit_open = False
        self._jitter = jitter if jitter is not None else (lambda base: random.uniform(0.0, min(15.0, base * 0.1)))

    def _compute_backoff(self):
        base = min(self.MAX_BACKOFF, self.BASE_BACKOFF * (2 ** max(0, self.consecutive_failures - 1)))
        if self.consecutive_failures <= 1:
            return base
        return min(self.MAX_BACKOFF, base + max(0.0, float(self._jitter(base))))

    def poll(self, report, can_continue):
        from bridge import TallyDown, sb_login
        from collection_journal import run_distribution_worker

        now = time.monotonic()
        if now < self.retry_after or not can_continue():
            return
        try:
            if not os.path.exists(CONFIG) or not have_secret():
                self.session = None
                return
            cfg = load_cfg()
            if cfg.get("distribution_posting_enabled") is not True:
                self.session = None
                return
            try:
                mappings = posting_mappings(cfg)
            except ValueError as exc:
                if str(exc) != self.last_error:
                    report(str(exc), "WARNING")
                    self.last_error = str(exc)
                return
            if not port_open(cfg["tally_url"]):
                raise ConnectionError("TallyPrime is offline")
            lock = try_lock(POSTING_LOCK)
            if lock is None:
                return
            with lock:
                identity = (cfg["supabase_url"], cfg["supabase_anon_key"], os.stat(SECRET).st_mtime_ns)
                if self.session is None or self.session[0] != identity or now >= self.session[1]:
                    credentials = load_secret()
                    if not all(credentials):
                        return
                    self.session = (identity, now + 300, sb_login(cfg, credentials))
                # Retry an individual review case at most once per minute. Other approvals can proceed.
                self.review_after = {key: until for key, until in self.review_after.items() if until > now}

                def review(collection_id, message):
                    self.review_after[collection_id] = time.monotonic() + 60
                    report(message, "WARNING")

                run_distribution_worker(
                    cfg, self.session[2], mappings, can_continue=can_continue,
                    should_try=lambda collection_id: collection_id not in self.review_after,
                    on_verified=lambda message: report(message, "SUCCESS"), on_review=review,
                )
            self.consecutive_failures = 0
            self.circuit_open = False
            self.last_error = None
        except (OSError, ValueError, RuntimeError, KeyError) as exc:
            self.session = None
            try:  # 1.8.1: the next try signs in afresh instead of reusing a cached token
                import bridge
                bridge._TOKENS.clear()
            except Exception:  # noqa: BLE001
                pass
            self.consecutive_failures += 1
            if self.consecutive_failures >= self.CIRCUIT_THRESHOLD:
                self.circuit_open = True
                delay = self.MAX_BACKOFF
            else:
                delay = self._compute_backoff()
            self.retry_after = time.monotonic() + delay
            reason = "TallyPrime is offline" if isinstance(exc, (ConnectionError, TallyDown)) else type(exc).__name__
            if self.circuit_open:
                message = f"Distribution posting paused ({reason}); will retry in {int(delay)}s."
            else:
                message = f"Distribution posting will retry: {reason}."
            if message != self.last_error:
                report(message, "WARNING")
                self.last_error = message


def run_posting_after_sync(cfg, status, email, password, *, dry_run, deadline):
    if (
        cfg.get("distribution_posting_enabled") is not True or dry_run
        or status.get("Nabiad Distribution Ltd.") != "ok"
        or stop_requested() or dt.datetime.now() >= deadline
    ):
        return 0

    from bridge import sb_login
    from collection_journal import run_distribution_worker

    try:
        mappings = posting_mappings(cfg)
        lock = try_lock(POSTING_LOCK)
        if lock is None:
            return 0
        with lock:
            headers = sb_login(cfg, (email, password))
            return run_distribution_worker(
                cfg, headers, mappings, on_verified=log, on_review=lambda _id, message: log(message),
                can_continue=lambda: not stop_requested() and dt.datetime.now() < deadline,
            )
    except Exception as exc:
        log(f"Distribution posting stopped ({type(exc).__name__}). Review before retrying.")
        return 1


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--until", default="06:00", help="stop starting new work at this time (HH:MM)")
    ap.add_argument("--backfill", action="store_true", help="first full history load (no time limit)")
    ap.add_argument("--company", action="append", help="only this company (can repeat)")
    ap.add_argument("--pause", type=float, default=0.4)
    ap.add_argument("--retry-wait", type=int, default=300, help="seconds to wait when Tally is not answering")
    ap.add_argument("--dry-run", action="store_true", help="read from Tally, upload nothing")
    ap.add_argument("--discover", action="store_true", help="read-only: list every open Tally company with its Books beginning date and save a report; nothing else")
    a = ap.parse_args(argv)
    if a.discover:
        cfg = load_cfg()
        if not port_open(cfg["tally_url"]):
            log("STOP: Tally is not answering on its port."); return 2
        rows = discover(cfg, log)
        log(f"Discovery saved: {write_discovery(rows)} ({len(rows)} companies). Nothing was uploaded or changed.")
        return 0

    got = acquire_lock()
    for _ in range(4):  # the window only looks at the lock for a moment; that must not cancel the nightly run
        if got:
            break
        time.sleep(0.3)
        got = acquire_lock()
    wait = time.time() + ARCHIVE_WAIT
    while not got and os.path.exists(ARCHIVE_FLAG) and time.time() < wait:   # archive.py gives the lock back after every few days it has read
        time.sleep(0.3)
        got = acquire_lock()
    if not got:
        log("Another sync is already running (manual, scheduled or from the app). This run does nothing.")
        return 4
    try:
        try:
            os.remove(STOP_FLAG)
        except OSError:
            pass
        cfg = load_cfg()
        import bridge  # noqa: F401  (makes sure bridge.py is next to this file)
        email, password = load_secret()
        if not email and not a.dry_run:
            log("STOP: no bridge login saved. Open the Bridge app, Connections page, and save the login first.")
            return 5
        env = dict(os.environ, TALLY_BRIDGE_EMAIL=email or "", TALLY_BRIDGE_PASSWORD=password or "")
        now = dt.datetime.now()
        if a.backfill:
            deadline = now + dt.timedelta(days=3)
        else:
            h, m = _hhmm(a.until)
            deadline = now.replace(hour=h, minute=m, second=0, microsecond=0)
            if deadline <= now:
                deadline = now + dt.timedelta(minutes=330)
        todo = [c for c in cfg["companies"] if not a.company or c.casefold() in {x.casefold() for x in a.company}]
        log(f"=== nightly run start. companies={len(todo)} until={deadline:%H:%M} backfill={a.backfill} dry_run={a.dry_run}")
        attempts, status = {c: 0 for c in todo}, {c: "pending" for c in todo}
        while todo and dt.datetime.now() < deadline and not stop_requested():
            if not port_open(cfg["tally_url"]):
                log("Tally is not answering. Waiting...")
                nap(min(a.retry_wait, max(1, (deadline - dt.datetime.now()).total_seconds())))
                continue
            progressed = False
            for company in list(todo):
                if stop_requested():
                    break
                left = (deadline - dt.datetime.now()).total_seconds() / 60
                if left < 2:
                    break
                try:
                    loaded = company_loaded(cfg, company)
                except Exception as e:  # Tally went away
                    log(f"{company}: Tally did not answer ({e})")
                    break
                if not loaded and not a.dry_run:
                    loaded = company_renamed(cfg, company)
                if not loaded:
                    status[company] = "not loaded in Tally"
                    log(f"{company}: NOT LOADED in Tally, skipped for now")
                    continue
                log(f"{company}: start")
                rc, last = run_bridge(company, env, None if a.backfill else left, a.backfill, a.pause, a.dry_run)
                progressed = True
                if rc == 0:
                    status[company] = "ok"
                    todo.remove(company)
                elif rc == 3:
                    status[company] = "data check failed (wrong company data); nothing uploaded"
                    log(f"{company}: {status[company]}")
                    todo.remove(company)
                    if not a.dry_run:
                        record_failure(cfg, env, company, status[company] + " " + last)
                else:
                    attempts[company] += 1
                    status[company] = f"failed (code {rc}), try {attempts[company]}/3: {last[:120]}"
                    log(f"{company}: {status[company]}")
                    if attempts[company] >= 3 or rc == 5:
                        todo.remove(company)
                        if not a.dry_run:
                            record_failure(cfg, env, company, status[company])
                    elif rc == 2:
                        break  # Tally down: go back to the port check
            if todo:
                nap(min(a.retry_wait if not progressed else 20, max(1, (deadline - dt.datetime.now()).total_seconds())))
        for c in todo:
            if status[c] == "pending" or status[c].startswith("not loaded"):
                if status[c] == "pending":
                    status[c] = "stopped by user" if stop_requested() else "not reached before the end time"
                if not a.dry_run and not stop_requested():
                    record_failure(cfg, env, c, status[c])
        summary = {"finished_at": dt.datetime.now().isoformat(timespec="seconds"), "companies": status}
        _atomic_write_json(STATUS, summary, indent=1)
        bad = [c for c, s in status.items() if s != "ok"]
        log(f"=== nightly run end. ok={len(status) - len(bad)} problems={len(bad)} " + (", ".join(f"{c}: {status[c]}" for c in bad)))
        posting_status = run_posting_after_sync(cfg, status, email, password, dry_run=a.dry_run, deadline=deadline)
        return 1 if bad or posting_status else 0
    finally:
        release_lock()


if __name__ == "__main__":
    sys.exit(main())
