# NABIAD DATA BRIDGE

Windows desktop app plus a command-line engine that copy TallyPrime ledgers and vouchers into Supabase
(`tally_ledgers`, `tally_vouchers`, `tally_sync_runs`) for the NABIAD app's admin-only **Tally Dashboard**.
The mirror uses Tally standard export reports. Distribution Journal posting is a separate opt-in operation.

| Overview (light) | Company Manager (dark) | Product tour |
|---|---|---|
| ![Overview](docs/img/overview-light.png) | ![Companies](docs/img/companies-dark.png) | ![Tour](docs/img/tour-dark.png) |

(Screenshots use made-up company names.)

## What is in this folder

| File | Purpose |
|---|---|
| `nabiad_bridge_app.pyw` | The desktop app (PySide6): connections, company manager, sync center, scheduler, analytics, logs, settings, help, product tour. English and Bangla. Dark, Light, System theme. System tray and desktop notifications. |
| `ui_kit.py` | Design tokens, Toast, inline Alert, Accordion, Pill, trend Bars, Tour (coach marks), English/Bangla strings. No sync logic. |
| `overview_model.py`, `overview_ui.py` | Overview page (control center): the model works out health, issues, progress and trend from the sync history and the nightly log (no Qt, tested); the UI only paints it. |
| `nightly_sync.py` | Nightly runner and helpers: Tally/Supabase checks, schedule install (Windows Task Scheduler), encrypted login (DPAPI), job lock, stop flag. |
| `bridge.py` | The sync engine (one company at a time). Dry run by default. |
| `party_ledger.py` | New party ledgers: creates approved New Party requests as Distribution ledgers and maps them for posting (1.8.0). |
| `live_sync.py` | Live sync: asks Tally every 20 seconds whether something changed and brings only that; renames ledgers and groups in the app by GUID (1.9.0). |
| `updater.py`, `update_manifest.json` | In-app update (Settings → Updates): what may be installed, with SHA-256 per file. Standard library only. |
| `setup.bat`, `setup_gui.pyw` | Run from source: installs PySide6 if missing and starts the app (`setup_gui.pyw` is a tkinter fallback). |
| `packaging/` | PyInstaller spec, Inno Setup script, icon generator, `make_manifest.py` + `update_notes.json` (release notes for the update list). |
| `test_bridge.py`, `test_desktop.py`, `test_updater.py`, `mock_tally.py` | Tests (mock Tally and fake Supabase only; no real Tally or database is touched). |

## Install

**Installer (recommended).** GitHub → Actions → *Build NABIAD DATA BRIDGE (Windows)* → latest run → download
`NabiadDataBridge-Setup-<version>.exe`. It installs per user (no admin rights) to
`%LOCALAPPDATA%\Programs\NABIAD DATA BRIDGE`. The build is not code-signed, so Windows SmartScreen may show
"Windows protected your PC": choose *More info → Run anyway* after checking the SHA-256 in `SHA256SUMS.txt`.
A portable zip is built too.

**From source.** Python 3.10+ on Windows, then double-click `setup.bat`.

## Updating (no `setup.bat` needed)
Open **Settings → Updates**. The app checks for a newer version by itself at start (at most twice a day; switch off with the checkbox),
the **Overview** shows a banner and a button when one is found, and **Check for updates** looks right now.

- **Run from source:** *Update now* reads `update_manifest.json` from this repository (`main`), downloads only the files that
  changed, and checks each one (SHA-256, Python syntax, and that its version is the one promised) **before** anything is replaced.
  The old files are copied to `update_backup/` (the last 3 are kept); **Restore previous version** puts them back. If anything fails,
  nothing is installed (or the old files are put back). The window then restarts itself.
- **Installed with the installer (`.exe`):** *Update now* downloads the newest `bridge-v*` GitHub release installer, verifies its
  SHA-256, and runs it silently; it closes the app, keeps your settings, login and logs, and starts the new version.
- An update never touches Tally or the database. It is refused while a sync or the nightly job is running.
- If a new version changes how the nightly task is created, the **Scheduler** page says so and one click on *Install schedule* refreshes it.
- Integrity is checked against the manifest on the same repository, so the repository's `main` branch is the trusted source.
  Keep merging to `main` a deliberate step.

**Releasing a new version** (maintainers): raise `APP_VERSION` in `nabiad_bridge_app.pyw`, write the notes in
`packaging/update_notes.json`, run `python packaging/make_manifest.py`, commit all of it, merge. CI fails if the manifest is stale.
For installer users also push a tag `bridge-vX.Y.Z` (same number as `APP_VERSION`) so the Windows workflow publishes the release.

## First-time setup (5 steps)
1. Open TallyPrime and load every company you want to copy (Tally does not reload companies by itself after a restart).
2. **Connections**: Supabase URL and public (anon) key, then the bridge login → *Test login and save*. The password is stored
   encrypted for this Windows user only (Windows DPAPI); it is never written to `config.json`, logs or exports.
3. **Company Manager**: *Detect companies in Tally*, tick the ones to copy, set each start date → *Test reading* → *Save settings*.
4. **Sync Center**: *Run full history load* (first time only; can take hours, can be stopped and continued).
5. **Scheduler**: *Install schedule* (default 00:30 to 06:00).

### Nightly requirements
The PC must be on or asleep (a shut-down PC cannot wake itself), you must be signed in to Windows, and TallyPrime must be open
with all companies loaded. A company that is not loaded is skipped and reported, never replaced by another one.

## Automatic Distribution posting

When Distribution posting is already enabled in the database and in this Bridge's configuration,
the desktop Bridge checks the approved queue every five seconds. Keep the Bridge open or running
in the system tray and leave `Nabiad Distribution Ltd.` loaded in TallyPrime. The existing Bridge
account and approved party ledger mappings are required. The desktop worker and scheduled runner
share a posting lock, independent of the mirror sync lock.

Allow the posting worker to verify the Tally Journal. Its voucher number appears under **Activity & Logs**
and in the app's **Collection Entry** status after refreshing. A row that requires review remains queued.
For rollback, exit the desktop worker or disable the existing `distribution_posting_enabled` setting
on the posting PC. Reconcile any reserved voucher in Tally before taking manual action.

### Cash & Bank posting (Bridge 1.7.0)

The same worker posts each bank-account collection into `Nabiad-Cash & Bank`: Dr the bank ledger of
the collection's account, Cr `Nabiad Distribution Ltd.`, narration
`<account> (<bank ledger>).......<party> #<code>`. Cash, bKash and NAGAD collections are never posted
there (database setting `cashbank_skip_accounts`). A collection in Distribution posting goes to Cash & Bank
only after its Distribution Journal is verified; an older collection uses its own values.

Before the first send, the Bridge looks in that day's Cash & Bank Day Book for a hand entry of the same
collection (Journal, Cr Nabiad Distribution Ltd. with the same amount, Dr the same bank ledger, a bank charge
line allowed). An unclaimed one is linked instead of posting; all exact hand entries of a batch are linked first. A hand entry with the same date and amount on
another bank ledger stops the collection for the Admin. Posted vouchers follow edits and cancels; linked hand
entries are never changed by the Bridge (the app asks for the manual step).

It needs all three switches:

1. Database: `schema_cashbank_collection_posting.sql` applied, then
   `update distribution_posting_settings set cashbank_enabled = true, cashbank_from_date = '2026-11-01' where singleton;`
2. Bridge `config.json`: `"cashbank_posting_enabled": true`.
3. Bridge `config.json`: `"cashbank_account_ledgers"`, the app account to Tally ledger map, for example
   `{"BANK-001": "<Tally bank ledger name>", "BANK-002": "<another bank ledger>"}`.
   An account that is not in the map is not posted; the app shows the reason and the entry is made by hand.

Keep `Nabiad-Cash & Bank` loaded in TallyPrime. Rollback: set `cashbank_enabled = false` (database) or
`cashbank_posting_enabled` to false (Bridge). Vouchers already posted stay; nothing is deleted.

### New party ledgers (Bridge 1.8.0)

Sales submit a New Party request in the app; Admin / Staff edit and approve it on the Party requests page.
Approval adds the party to the app at once and queues it for Tally. `party_ledger.py` (run by the same worker,
after Distribution and Cash & Bank posting) then, for each queued request:

1. reads the Distribution ledgers and groups; a ledger of the same name (any case) is only linked, never made twice;
2. sends one ledger master (Create) under the requested group: opening 0, bill-wise on, address, contact, mobile;
3. reads the ledgers back and requires the new ledger under that group (also when Tally's answer was unreadable);
4. writes it to the app's Tally ledger list, adds `"<party id>": "<ledger>"` to `distribution_party_ledgers` in
   `config.json`, and marks the request created / exists / failed (the Admin can send a failed one again).

It needs both switches: the Admin switch on the app's Party requests page (database `party_ledger_settings`,
migration `schema_party_requests.sql`) and `"party_ledger_create_enabled": true` in `config.json`. Rollback: turn
either off. Ledgers already made stay in Tally; nothing is deleted or altered.

### Parties missing from `config.json` (Bridge 1.8.2)

A party made on the Parties page (or a request whose ledger was already in Tally) has no line in
`distribution_party_ledgers`. For such a party the Bridge asks the app (`distribution_party_ledger_for`, migration
`schema_distribution_party_ledger_map.sql`): the ledger the Admin chose with **Map ledger** on Collection Entry, else
the one Distribution ledger whose name is exactly the party's name. `config.json` lines always come first; the ledger
must still exist exactly once in TallyPrime before the Journal is sent. Without the migration nothing changes.

### Smooth window (Bridge 1.8.3)

Every page scrolls when the window is smaller than its content (fields and buttons are never squeezed). The mouse wheel
glides (ease-out, about 0.4 s; touchpads are left as they are), a screen change slides softly and the sidebar highlight
glides to the new item. Settings → *Smooth scrolling and screen transitions* turns all of it off. Sync Analytics fills its
table in one pass and skips repainting when the history has not changed (it froze the window for ~10 s at 300 runs before).

## Live sync (Bridge 1.9.0)

Off until *Settings → Live sync* is ticked (`"live_sync_enabled": true` in `config.json`). While the window or its tray icon is
running, an add, edit, cancel, delete or rename in Tally reaches the database about a minute later:

1. Every 20 seconds, one small request per company reads four fields of Tally's Company object: Name, GUID, `AltMstId`, `AltVchId`.
   Same numbers as last time: nothing else is read.
2. `AltVchId` moved: the Day Book is read one day at a time from today backwards until the changed vouchers are found. When the newest
   change is in but some change numbers are unexplained after 7 days (a second edit, a delete, the same voucher saved twice), the rest of
   the last 60 days is read while the PC is quiet. Nothing found at all: up to a year back.
3. A voucher missing from its day is marked deleted only when it turned up on no other day read and a second look at its day confirms it.
   So a delete shows a few minutes later than an edit. A voucher moved to a date after today counts as missing until that date is read.
4. `AltMstId` moved: the ledger and group lists are read once. Same GUID with a new name = renamed: `tally_rename_master` renames it in the
   vouchers, the monthly summary and the app's maps, and the Bridge moves its own mappings in `config.json`. Names Tally no longer has go
   once two complete lists agree. Names that change owner (A to B while B becomes C, or a swap) are done in a safe order; the log then asks
   for one look at the party, bank and inter-company mappings, and the last 60 days are read again.

**Keeping Tally quick.** One request at a time, then a rest of three times as long as it took. While Tally is the window in front, a day is
read only after 1.5 seconds without a key or mouse move and the ledger list only after 10. No request is sent while a full sync runs or a
voucher is being posted. After three failed answers in a row it stops until it is switched off and on. Work that fails for one company waits
by itself; the other companies go on.

**A company renamed in Tally (1.9.1)** is found by its Tally GUID, also by the nightly run. Its first name stays the key in `config.json`, the
database and the posting; the new name goes to `"tally_names"` in `config.json` (used for every request to Tally, posting included) and to the app
(`schema_tally_company_names.sql`), which shows it. When two open companies have that GUID, the only one has lower change numbers or another
company number (a copy), or a company the Bridge posts to was closed for over 10 minutes and Tally gives no company number (closed or renamed
looks the same), nothing is taken over and the log says so. First name open again: the Bridge goes back to it. Names that differ only in capital letters are one company everywhere.

**Before loading older years: "Find history in Tally" (1.9.2).** Company Manager → *Find history in Tally*, or `py nightly_sync.py --discover`.
Read-only: it asks Tally for the list of open companies and, per company, the documented Company object with `BooksFrom` and `StartingFrom`
(the same no-TDL export live sync uses). It writes `tally_history_discovery_<date>.csv` and `.json` next to `config.json`: Books beginning,
financial-year start, the Bridge start date, the period that is in Tally but not in the app, companies with the same Tally GUID, and companies
whose names differ only by a year (the same business in another year's file). No amounts, nothing uploaded, no setting changed. Only companies
open in Tally are seen, so load the old-year companies first. The report file is git-ignored.

**Loading the older years: `archive.py`.** Needs `database/migrations/schema_tally_archive.sql` (owner's "yes" and a manual backup first).
Put the Tally files that hold the old years in `config.json`, one line per file:
```
"archive": [{"company": "Nabiad-ChawkBazar-2026", "tally_company": "<name of the older file in Tally>", "to": "2025-12-31"}]
```
`from` defaults to that file's Books beginning, `to` to the day before the company's start date. `py archive.py --confirm-live` is a dry run (one
day per company, nothing uploaded); `py archive.py --upload --confirm-live --until 06:00` loads, newest days first, ten days at a time, and
gives the job lock back in between. It reads Tally's Voucher Register, which gives a whole period in one answer: after about 1,500 different Day Book
dates in one run the real Tally stopped with "Temporary overflow of TALLY limits" (twice, 2026-12-31). A file refused by a check does not hold up the next one. Stopped or interrupted, the next run goes on where it was; the same day twice never doubles anything.
It goes to separate `tally_arc_*` tables, so no live balance changes. After each upload the stored count and debit total,
in all and per voucher type, must equal what was read. At the end opening + all archived vouchers of every ledger is compared with Tally's own
ledger-wise Trial Balance of the last day (`CHECK` lines in `nightly_log.txt`; read with `SVFROMDATE` = 1 January, `SVTODATE`, `EXPLODEFLAG`
and `ISLEDGERWISE`, checked on the real Tally). A load does not start when Tally's balances the day before `from` are not the openings: then
older vouchers exist and `from` must be earlier. Tally gives a ledger's opening for the first day of its books, not for the Bridge's start date. The database refuses
more once it is over `tally_arc_limit()`.

**Limits.** A company in `use_selected_company` is left out. In the first minutes after switching on only the last 7 days are
compared; the nightly sync brings the rest.

**The nightly sync** reads what it always read. With live sync on it also asks each company for its change numbers first, and renames and
cleans up names as above. When a rename cannot be saved it reads
nothing more for that company and reports it as failed, so old and new names never mix. With live sync off it works exactly as before.

A company that just changed is asked every 5 seconds for two minutes. *Settings* shows how much of the last hour Tally was busy with live sync.

**Database.** Needs `database/migrations/schema_tally_live_sync.sql`. Without it vouchers still arrive, but a rename adds a second name as
before and the summaries follow the database's own 15-minute refresh. Every rename is listed in `tally_rename_log`.

**First switch-on.** The Company object request is documented by Tally (Object export with a FETCHLIST, no TDL) but was only tested against
the mock server. Take a Tally backup, switch it on when nobody is posting, and watch *Activity & Logs* for a minute.

Files: `live_state.json` (last change numbers), `master_ids.json` (GUID and name of every ledger and group). Deleting them is safe.

## Where the data goes
Per company, the engine upserts by `(company, guid)`, so running anything twice never creates duplicates, and an interrupted
full load resumes from `bridge_state.json`. Vouchers Tally no longer returns for a re-read day are flagged `deleted=true`
(never hard-deleted), unless a large share would vanish at once (probably a company that is not loaded): then nothing is flagged.
Ledger masters (group, opening) and the group tree are re-read every `ledgers_every_days` (default 7), and since 1.7.6 also in
the same sync whenever a voucher names a ledger the database does not have yet (a ledger created in Tally since the last read).

Optional vouchers (1.9.5): Tally shows them in the Day Book but counts them in no balance. The Bridge sends them as not counting
(`cancelled`), with "Optional in Tally." before the narration; made regular in Tally, they count again with the next sync of that day.

Openings (1.9.3): Tally's ledger master holds the balance on the first day of the Tally books, but the app counts vouchers from the
company's start date. For a company with older years `live_openings()` therefore sends the balance on the start date: Tally's own ledger-wise
Trial Balance at the end of that day, less that day's vouchers. Read-only, at most once a day per company unless the ledger list changes, kept in
`openings.json`. If it cannot be read, the openings in the app stay as they are and the next night tries again.

## Files the app creates next to itself
`config.json` (settings, no password) · `bridge_secret.json` (encrypted login) · `bridge_state.json` (progress) ·
`nightly_log.txt`, `nightly_status.json` (job log and summary) · `ui_settings.json` (theme, language, window) ·
`app_error_log.txt` (app errors) · `schedule_state.json` (which app version created the nightly task) · `update_backup/` (old files of the last updates).
None of these are committed (see `.gitignore`).

## Tests
```
python -W ignore -m unittest discover -s . -p "test_*.py"
```
Covers: Tally and Supabase connection checks, company-by-name reads (loaded and not loaded), full history load with stop and
resume, duplicate prevention (same period twice, same GUID in two companies), the nightly runner end to end, job lock,
Task Scheduler XML (wake, run when available, no console window, time window across midnight), packaged-exe commands,
English/Bangla string completeness, theme contrast (WCAG), and an offscreen run of every window page, theme switch, language
switch, toasts and the product tour. DPAPI is tested on Windows only. The Task Scheduler and the system tray cannot run in CI:
check them by hand once on the office PC (Scheduler → *Install schedule* → *Run now (test)*).

## Build the EXE and installer yourself
```
pip install pyside6-essentials pyinstaller
python packaging/make_icon.py
python -m PyInstaller packaging/NabiadDataBridge.spec --noconfirm
iscc /DAppVersion=1.0.0 packaging\NabiadDataBridge.iss
```
The packaged exe is also the engine: `NabiadDataBridge.exe --engine --until 06:00` is the nightly job and
`NabiadDataBridge.exe --bridge --config config.json ...` is `bridge.py`. The scheduled task uses the exe, so no Python is needed on the PC.
Push a tag such as `bridge-v1.0.0` to have the workflow attach the files to a GitHub release.

## Bangla quick start (সংক্ষেপে)
১. TallyPrime খুলে সব কোম্পানি load করুন। ২. Connections-এ database login সেভ করুন। ৩. Company Manager-এ কোম্পানি
ও শুরুর তারিখ ঠিক করে Save settings চাপুন। ৪. Sync Center-এ প্রথমবার Run full history load। ৫. Scheduler-এ Install schedule।
রাতে PC চালু বা sleep-এ থাকতে হবে (shutdown নয়) এবং Tally খোলা ও সব কোম্পানি load করা থাকতে হবে। অ্যাপের ভেতরে Help & Guide (F1) আছে, বাংলায়ও।

---
## Engine details (bridge.py)

Copies TallyPrime data (ledger list, Day Book vouchers) into Supabase tables `tally_ledgers`, `tally_vouchers`, `tally_sync_runs`. This mirror command uses Tally read operations.

**Status:** parser and Day Book dates verified on the real Tally; the upload path is verified against the real database (full history of nine companies loaded) and against a fake PostgREST server in `test_bridge.py`.

## Safety
On 24-11-2026 a hand-written custom TDL query made the live TallyPrime crash. So:
- only Tally's standard reports, and for live sync four fields of the Company object; no custom TDL; no import or write requests (tests assert this)
- one request at a time, a pause between requests; the first connection error stops the run
- only companies in the config file; port 9000 needs `--confirm-live`; the default is a dry run (JSON files only)
- if Tally answers for a different date than asked, the run stops and writes nothing (exit code 3)

## How it keeps up with late and old edits (from each company's start date)
Vouchers are upserted by GUID, so edits overwrite. Each night (default mode, with `--upload`):
1. re-reads the last `window_days` (60) days,
2. plus the next `deep_days` (150) days of history, moving forward each night and wrapping around from `start_date` (progress is kept in `bridge_state.json`), so an old edit is found within one cycle,
3. vouchers Tally no longer returns for a re-read day are flagged `deleted=true` (never hard-deleted).
`--from YYYY-MM-DD [--to ...]` re-reads exactly that period at once. `--deep-days 5000 --max-minutes 240` does the first backfill in resumable pieces.
This Tally ignores SVFROMDATE/SVTODATE and follows SVCURRENTDATE, so it is one request per day.

## Run (dry run, nothing uploaded)
```
py bridge.py --config config.json --company "Nabiad Distribution Ltd." --from 2026-11-21 --to 2026-11-22 --skip-ledgers --confirm-live
```
Do this after a fresh Tally backup, with nobody entering data.

## Upload
`--upload` needs the tables (`database/migrations/schema_tally_bridge.sql`, applied only after the owner's "yes" and a manual backup) and a bridge user. Credentials go in the environment (`TALLY_BRIDGE_EMAIL`, `TALLY_BRIDGE_PASSWORD`), never in the repo or config file.

## Not done yet
- Phase 2 guard: nightly Trial Balance vs database balances, to flag any change the scan has not reached yet
- stock items, inter-company ledger name mapping review
