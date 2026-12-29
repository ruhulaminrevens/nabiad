<div align="center">

<img src="assets/icons/nabiad-n.svg" width="96" alt="NABIAD logo">

# NABIAD Smart Finance Suite

**চেক · ব্যাংক ক্লোজিং · ক্যাশ খাতা · কালেকশন · ইনভেন্টরি · ব্যবসার রিপোর্ট, সব এক জায়গায়**

A fast, mobile-first web app for NABIAD Group's accounts and distribution teams. Every cheque leaf is tracked, the daily bank and cash closing takes minutes, collections are approved against the bank statement, inventory orders are recorded in the app, and management gets live reports.

[![Live](https://img.shields.io/badge/Live-app.nabiad.com-005F36?style=for-the-badge)](https://app.nabiad.com)
&nbsp;
![Version](https://img.shields.io/github/v/release/ruhulaminrevens/nabiad?style=for-the-badge&label=version&color=b7094c&filter=v*)
![PWA](https://img.shields.io/badge/PWA-offline_ready-723c70?style=for-the-badge)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_+_RLS_+_2FA-007e98?style=for-the-badge&logo=supabase&logoColor=white)
![Language](https://img.shields.io/badge/বাংলা_|_English-toggle-216892?style=for-the-badge)

<img src="docs/screenshots/hero.jpg" alt="Nabiad dashboard on desktop and mobile, light and dark" width="100%">

<sub>All screenshots use made-up sample data.</sub>

</div>

---

## Contents

- [Highlights](#highlights)
- [Modules](#modules)
- [Screenshots](#screenshots)
- [Who can do what](#who-can-do-what)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Setup](#setup)
- [Local demo](#local-demo)
- [Security & backup](#security--backup)
- [Quality checks](#quality-checks)
- [Releases](#releases)
- [Design rules](#design-rules)
- [Release notes](#release-notes)

---

## Highlights

| | |
|---|---|
| 🏠 **Smart dashboard** | Greeting with clock and weather, total funds, today's figures, a daily checklist, trends and an "Action & system" list. Every tile opens the page behind it. |
| 📈 **Business status** | For management: Business Overview, Profit & Loss, Company ROI, Ratio Analysis, Balance Flow, Trial Balance and Balance Sheet, built from the group's Tally books, each with PDF, Excel, print and share. |
| 🔗 **Tally link** | The Windows Tally Bridge copies vouchers and ledgers from Tally, and posts approved collections and new party ledgers back. The app compares its own cash and bank records with Tally. |
| 🧑‍💼 **Sales team** | SM, ASM and RSM logins see only their own parties, and enter orders, collections and new party requests. |
| 🧾 **Cheque register** | Smart A/C search, next leaf filled in automatically, duplicate leaves blocked, cheque photo with optional OCR, status history, missing-leaf alerts per cheque book, and **bank statement verification** (XLSX/CSV matched against the register in the browser). |
| 🏦 **Daily bank closing** | Previous balances pre-filled, edited cells turn blue, debit / credit / expected balance worked out from linked cash and collection data, draft save then a locked final save. |
| 📒 **Cash Book** | The daily cash record, written the way the paper book is kept: opening cash, grouped receipts and payments, party ledgers, Tally voucher import, **View / Export** register (Excel, PDF, image, print) with a signing footer. Cash Checker, Summary, Reports and a full Cash Register follow from it. |
| 💰 **Collection** | Party-wise daily collection with ASM / salesman and bank account, pending → approved / hold / cancelled flow, summary and report pages, and the same **View / Export** register as the Cash Book. |
| 📦 **Inventory** | Niramoy, Distribution and RM Factory orders and stock, quick entry, order vs delivery balance per party, monthly lock, A4 status reports. |
| 📊 **Reports** | Bank balance trend, change over a period, totals by bank and holder, biggest movers, cheque reports by purpose, account, day and month. Everything exports to Excel, PDF or image. |
| ⏰ **Reminders & notifications** | One-off or repeating reminders with a photo and "pick days"; the board groups them as *Due now / Today / Tomorrow / This week / Later*. Browser notifications plus a calendar file so the alarm works with the app closed. |
| 🛡 **Audit & security** | Every change logged (who, when, before → after). Mandatory 2-step verification for Admin and Boss, session control, a security score, nightly in-database backup and an encrypted off-site copy. |
| ⚙️ **Admin panel** | Overview with live team, backup health and recent activity panels, then Accounts, Users with per-module access, Setup, Audit log, Backup & Restore, Security. |
| 🎨 **One look everywhere** | Own colours, fonts and logo for light and dark, equal-width Bangla digits so amounts line up, smooth page, tab and window motion (off with reduced motion). The Admin can pick another colour theme or set a company logo in **Admin → Brand**. |
| 📱 **Works everywhere** | Installable PWA. Offline entry with auto-sync (rejected entries are parked, never lost). Bottom bar and card tables on phones, light / dark theme, বাংলা / English switch. |

---

## Modules

| Module | Pages |
|---|---|
| **Business status** | Business Overview · Profit & Loss · Company ROI · Ratio Analysis · Balance Flow · Trial Balance · Balance Sheet |
| **Cheque** | Cheque Posting · Cheque Status · Cheque Register |
| **Bank** | Bank Closing · Bank Summary · Bank Detail |
| **Cash** | Cash Book · Cash Review · Cash Summary · Cash Reports · Tally Reconcile |
| **Collection** | Collection Entry · Collection Summary · Collection Reports · Party requests |
| **Inventory** | Inventory Dashboard · Niramoy Delivery · Distribution Orders · RM Factory · Status & Report |
| **More** | Cheque Books · Accounts · Cash Ledger · Parties & Ledgers · Tally Dashboard |
| **Platform** | Dashboard · Reminders · Settings · Admin |

---

## Screenshots

### Desktop

| Dashboard | Dashboard (dark) |
|---|---|
| ![Dashboard](docs/screenshots/desktop-dashboard.jpg) | ![Dashboard (dark)](docs/screenshots/desktop-dashboard-dark.jpg) |
| **Log in** | **Bank closing** |
| ![Log in](docs/screenshots/desktop-login.jpg) | ![Bank closing](docs/screenshots/desktop-bank-closing.jpg) |
| **Cheque register** | **Collection summary** |
| ![Cheque register](docs/screenshots/desktop-cheque-register.jpg) | ![Collection summary](docs/screenshots/desktop-collection-summary.jpg) |
| **Trial balance** | **Parties & ledgers** |
| ![Trial balance](docs/screenshots/desktop-trial-balance.jpg) | ![Parties & ledgers](docs/screenshots/desktop-parties-ledger.jpg) |
| **Accounts** | **Settings** |
| ![Accounts](docs/screenshots/desktop-accounts.jpg) | ![Settings](docs/screenshots/desktop-settings.jpg) |

### Mobile

| Dashboard | Cheque posting | Collection |
|:---:|:---:|:---:|
| <img src="docs/screenshots/mobile-dashboard.jpg" width="240" alt="Dashboard on a phone"> | <img src="docs/screenshots/mobile-cheque-posting.jpg" width="240" alt="Cheque posting on a phone"> | <img src="docs/screenshots/mobile-collection.jpg" width="240" alt="Collection on a phone"> |
| **Log in** | **Dashboard (dark)** | **Log in (dark)** |
| <img src="docs/screenshots/mobile-login.jpg" width="240" alt="Log in on a phone"> | <img src="docs/screenshots/mobile-dashboard-dark.jpg" width="240" alt="Dashboard (dark) on a phone"> | <img src="docs/screenshots/mobile-login-dark.jpg" width="240" alt="Log in (dark) on a phone"> |

---

## Who can do what

Rules are enforced by the database itself through PostgreSQL Row Level Security, not just by hiding buttons.

| Action | Admin | Staff | Boss |
|---|:---:|:---:|:---:|
| Add cheques, closings, cash, collections, inventory entries | ✅ | ✅ (per module access) | — |
| Edit own entries | ✅ | ✅ (own entries, inside the edit window) | — |
| Change anything after final save | ✅ | — | — |
| Approve, hold or cancel collections | ✅ | per module access | — |
| Delete records | ✅ | — | — |
| View all pages & reports, export | ✅ | ✅ | ✅ |
| Audit log | ✅ | — | ✅ |
| Users, module access, backups, accounts, cheque books | ✅ | — | — |

**Module access:** an Admin can give each user *Entry* and *Edit* rights per module (Cheque, Bank, Cash, Collection, Inventory). Details are in [docs/guides/module-access.md](docs/guides/module-access.md).

---

## Tech stack

- **Frontend:** plain HTML + CSS + JavaScript. There is no framework and no build step.
- **Backend:** [Supabase](https://supabase.com), which provides Postgres, Auth (password + TOTP 2FA), Storage, RLS, `pg_cron`, RPC functions and an Edge Function for notifications.
- **Hosting:** GitHub Pages (static), with a custom domain.
- **Offline:** Service Worker app shell plus a local outbox that syncs automatically.
- **Libraries (vendored):** `supabase-js`, `SheetJS` and `ExcelJS` (Excel), `html2canvas` (report images), `Tesseract.js` (cheque OCR, loaded only when used).

---

## Project structure

```
├── index.html               App shell (fonts, theme, PWA registration, cache-busting ?v=)
├── src/                     App code, loaded by index.html in this order:
│   ├── look.css             The look: colours, fonts, logo, log in, start-up screen, windows (loaded last)
│   ├── style.css            Sizes, responsive layout, print styles (+ one css file per area, polish.css)
│   ├── motion.js            Page, tab and window motion, smooth scrolling
│   ├── i18n.js              বাংলা → English dictionary and live translator
│   ├── cheque-verification.js  Bank statement verification
│   ├── app.js               Data layer, router, dashboard, cheque, bank entry, admin pages
│   ├── audit.js             Audit log, Audit & Security page (backup, restore, sessions)
│   ├── collection.js        Distribution Collection + shared A4 report-sheet helpers
│   ├── cash.js              Cash daily record, summary, reports, Cash Register + Tally cash vouchers
│   ├── reports.js           Bank and Cheque report page with its interactive dashboards
│   ├── boss.js, boss-reports.js, pl.js, roi.js   Business status pages
│   ├── parties.js, sales-entry.js, sales-login.js   Parties, sales team
│   ├── inv.js               Inventory module
│   ├── tally.js             Tally Dashboard
│   └── cashbook.js          Cash Book, ledgers, Tally import, register export
├── assets/                  icons/ (green N logo, app icons), fonts/ (Bangla digits), pulsoicon/
├── config.js                Supabase URL + public (anon) key, app settings
├── sw.js                    Service worker (offline cache)
├── manifest.json            PWA manifest + icons
├── history.enc              Old balance history (AES-GCM encrypted; key lives in the DB)
├── database/                migrations/ (schema*.sql) + migration-manifest.json (run order, status)
├── scripts/                 check-version.py, check-backup-tables.py, check-perf-budget.py, backup/ (off-site)
├── tests/                   ui/ (smoke, inventory rate, Tally Dashboard), perf/, fixtures/ (made-up demo data)
├── tools/                   tally-bridge/ (Windows app), perf tools
├── CHANGELOG.md             Release notes per version (used by the release workflow)
├── vendor/                  supabase.js · xlsx · exceljs · html2canvas · ocr
├── docs/                    guides/, design/ (UI_BUTTONS, UI_TOKENS), performance/, screenshots/; index in docs/README.md
└── .github/workflows/       checks.yml · release.yml · offsite-backup.yml · offsite-storage-backup.yml · build-bridge-windows.yml
```

---

## Setup

<details>
<summary><b>1. Supabase (one time, ~10 minutes)</b></summary>

1. Create a project at [supabase.com](https://supabase.com) (region: Singapore).
2. **SQL Editor:** run the files in `database/migrations/` in the order listed in `database/migration-manifest.json` (see `database/README.md`): `schema.sql` → `schema_v2.sql` → … → `schema_v6.sql`, then the feature migrations (`schema_module_access.sql`, `schema_cashbook_workflow.sql`, `schema_cheque_verification.sql`, `schema_cheque_edit_window.sql`, `schema_offsite_backup_runs.sql`, `schema_admin_restore.sql` and the other `schema_*.sql` files). Each file is written to be safe to run again. Do the same on a staging project first.
3. **Authentication → Providers → Email:** turn **off** "Allow new users to sign up".
4. **Authentication → Users → Add user:** enter email + password and tick *Auto Confirm*. Then open the app's **Admin → Users** page, give the user a name and role, and activate them. Admin and Boss accounts must enrol in 2-step verification on first sign-in.
5. **Project Settings → API:** copy the *Project URL* and the *anon public* key into `config.js`.

> Never put the `service_role` key in `config.js`. The anon key is safe to publish, because nothing can be read without logging in.

> `schema_mfa_required_admin.sql` makes the database refuse Admin and Boss sessions that have no 2FA. Run it only after every Admin and Boss has enrolled, and take a manual backup first.

</details>

<details>
<summary><b>2. Hosting</b></summary>

The app is a static site, so any static host works:

- **GitHub Pages:** Settings → Pages → Source: *GitHub Actions*. `pages.yml` publishes every push to `main` (see [pages-deploy.md](docs/guides/pages-deploy.md)).
- **Custom domain:** add a `CNAME` DNS record `app → <user>.github.io`, enter the domain in Pages, then tick **Enforce HTTPS**. Production runs at `https://app.nabiad.com` (the `CNAME` file in the repo must stay).
- **Supabase → Authentication → URL Configuration:** set *Site URL* to the production domain and add it under *Redirect URLs*, otherwise password-reset links point to the wrong place. Minimum password length is 10; public sign-ups stay disabled.

HTTPS is required, both for login security and because offline mode and encryption only run on secure pages. To install on a phone, open the site in Chrome and choose **Add to Home screen**. After a deploy, users press **Update now** when the app offers the new version.

</details>

<details>
<summary><b>3. First run</b></summary>

1. Log in as Admin. Open **Admin → Users** and set names, roles and module access.
2. Open **Admin → Old data** and import the encrypted balance history (once).
3. Open **Cheque Books** and add each active book, so that missing leaves are detected.
4. On the first day of the **Cash Book**, enter the opening cash and bank amounts by hand.

</details>

<details>
<summary><b>4. Bank statement verification</b></summary>

Apply `schema_cheque_verification.sql` in the Supabase SQL Editor first. Admin and staff can then open **Cheque Register → Verify statement**, select the statement account, and choose an XLSX, XLS or CSV file. Use the first sheet, with columns `Cheque No` and `Amount` or `Debit`. `A/C Code` and `Date` are optional.

The preview compares the selected A/C, cheque number and exact amount against the register. Review and select the matches, then confirm. The file stays in the browser, and only verification metadata is saved. Cheque status keeps using the existing workflow, including records without a statement. Verification shows in the register, its Excel and print exports, and the cheque report summary and details. If the A/C, number or amount of a cheque changes, its verification is cleared.

</details>

---

## Local demo

If `SUPABASE_URL` in `config.js` is empty, the app runs in **DEMO mode**. All data then stays in that browser, and you can log in as admin, staff or boss with one click.

```bash
# optional: put sample data in dev/accounts.json and dev/history.json
# (made-up examples: tests/fixtures/demo-*.json, copy without the "demo-" prefix), then:
python -m http.server 8765
# open http://localhost:8765
```

> Real account data must never be committed. `dev/` and any plaintext exports are git-ignored.

---

## Security & backup

- **Row Level Security** on every table. Writes go through the module access rules, and only Admin can change finalized records or delete.
- **2-step verification (TOTP)** is required for Admin and Boss. The app enforces enrolment, and the database enforces it once the staged SQL is applied.
- **Audit log** written by database triggers. It records who changed what, and what it was before.
- **Private storage** for cheque photos, served through short-lived signed URLs.
- **Encrypted history file** (`history.enc`). The decryption key is stored in the database and is readable only by active users.
- **Nightly backup** at 12:00 AM (Bangladesh time) using `pg_cron`, with automatic and manual snapshots that can be downloaded as JSON or Excel from **Admin → Backup & Restore**.
- **Off-site backup:** a daily GitHub Action dumps the database (and the cheque photos), checks it, encrypts it with `age` and stores it in a private repository. See [scripts/backup/README.md](scripts/backup/README.md). The Admin overview shows the latest run.
- **Offline outbox with a dead-letter list:** an entry the server rejects is parked for review instead of being dropped.
- **Sign out other devices** and a **security score** are on the Security tab.

---

## Quality checks

Every pull request and every push to `main` runs [`checks.yml`](.github/workflows/checks.yml):

- JavaScript syntax check on all scripts
- Shell syntax check on the backup scripts
- `scripts/check-version.py`, which makes sure `index.html` and `sw.js` carry the same version
- `scripts/check-backup-tables.py`, which makes sure the backup table lists agree
- `scripts/check-perf-budget.py`, which keeps the compressed size of the app files inside their budget
- Tally Bridge unit tests against a mock Tally server
- **UI smoke test** (`tests/ui/ui-smoke-test.js`): demo mode with made-up data, every page for Admin, Staff and Boss, phone and desktop width, light and dark, বাংলা and English. It fails on any script error, failed request or sideways page scroll.

Run the UI smoke test locally:

```bash
npm install --no-save playwright && npx playwright install chromium   # once
node tests/ui/ui-smoke-test.js            # full run (24 combinations)
node tests/ui/ui-smoke-test.js --quick    # Admin only, light theme
node tests/ui/ui-smoke-test.js --shots out/   # also save a screenshot of every page
```

## Releases

Every app version bumps `sw.js` and the `?v=` strings in `index.html`, and adds a section to [CHANGELOG.md](CHANGELOG.md). When it reaches `main`:

1. GitHub Pages deploys the site to https://app.nabiad.com.
2. [`release.yml`](.github/workflows/release.yml) publishes a GitHub Release `v<version>` with that CHANGELOG section. Existing tags are never moved.
3. Open apps show **Update now**, and after updating, the *What's new* panel lists the changes once.

The Windows Bridge has its own installer workflow and `bridge-v*` releases.

Each UI change bumps the version in `index.html` (`?v=`) and `sw.js`, so phones never keep a stale copy.

---

## Design rules

- **Look:** all colours, fonts, corners and shadows are tokens in `src/look.css`. Links and focus are blue, the rose → plum → cyan gradient is for main buttons and the active page, Debit is red and Credit is green everywhere.
- **Logo:** the green N (`assets/icons/nabiad-n.svg`) without a box inside the app. When an app icon changes, give the file a new name in `manifest.json`, so installed apps notice it.
- **Buttons:** [UI_BUTTONS.md](docs/design/UI_BUTTONS.md). A button with the same purpose looks the same on every page.
- **Motion, focus and depth:** [UI_TOKENS.md](docs/design/UI_TOKENS.md). Hover lift is 1 px, press scale is 0.97, the focus ring uses one glow token, and nothing animates longer than 0.2 s. Reduced-motion is respected, and dark mode raises depth with a faint accent tint.
- **Language:** every label is written for both বাংলা and English with `bi(bn, en)`, so the English mode has no Bangla text.

---

## Release notes

| Version | What's new |
|---|---|
| **v6.306** | New look for the whole app: green N logo and app icon, new colours and fonts, start-up and log in screens, smoother motion |
| **v6.292–v6.305** | Business status section, Company ROI and Boss reports, new Dashboard, Settings and Admin pages, live weather, light hover everywhere |
| **v6.244–v6.291** | Brand themes, sales team logins and orders, party requests to Tally, smooth scrolling, live Tally sync |
| **v6.197–v6.243** | Code split into modules, GitHub Actions deploy, group finance pages, Cash & Bank posting and reconcile, entry form redesign |
| **v6.194–v6.196** | Per-line carton or piece rate in Inventory orders, Collection Entry list toolbar |
| **v6.193** | *What's new* panel (once per release, Settings, Ctrl K, Shift N), version and offline status in Settings, automated UI smoke test in CI, automatic GitHub Releases |
| **v6.192** | Skip-to-content, screen-reader announcements, `?` keyboard shortcut help |
| **v6.180–v6.191** | Tally Dashboard v3, Distribution collection Tally posting pilot and status, collection table and register layout |
| **v6.155–v6.179** | Performance work (parallel loading, caching, perf budget in CI), Dashboard v3, Collection v2, Cash Register v2, Reminders v2, Inventory pages v2, Tally Dashboard and Bridge app |
| **v6.105–v6.154** | Many page-by-page refinements; see the merged pull requests |
| **v6.104** | README rewritten with fresh screenshots; three Bank Closing notices now translate fully in English mode |
| **v6.103** | Dashboard "today" strip, Reminders grouped by day, Settings summary and section navigation, Admin overview with live team, backup and activity panels |
| **v6.102** | UI polish on every page (motion, focus glow, depth, dark cards), `UI_TOKENS.md`, Collection Entry *Clear* button fix |
| **v6.100** | Collection Entry **View / Export** (register preview with Excel, PDF, image and print) |
| **v6.99** | Register PDF and print: more signing space and a page footer on every page |
| **v6.94–v6.98** | Cash Book activity uses the same table style as cheque activity, cheque view actions grouped |
| **v6.88–v6.91** | Button role system, ledger list modal, Account Finder fixes, CODE · HOLDER account labels |
| **v6.80–v6.87** | Party ledger suggestions in the Cash Book, 2FA enforcement for Admin and Boss, offline dead-letter list, encrypted off-site backup, cheque posting redesign |
| **v6.71–v6.72** | Inventory module (Niramoy, Distribution, RM Factory), order vs delivery balance, monthly lock |
| **v6.15–v6.70** | Collection module, Cash Book and Tally import, statement verification, module access, unified page headers |
| **v6.2** | Audit log rebuilt (download Excel/CSV/PDF), backup and security pages |
| **v6.1** | Lighter cash record, easy-close menu, redesigned Admin |
| **v6** | New dashboard, CASH module, bank balance reports, settings, nightly backup |
| **v5** | Bank closing overhaul (pre-fill, blue edits, drafts), reminders, audit log, cheque photos, bank colours |
| **v4** | Offline mode with auto-sync, fast cache, design v3 |

---

<div align="center">
<sub>Built for <b>NABIAD Group</b> · Kaliganj, Dhaka · by Ruhul Amin</sub>
</div>
