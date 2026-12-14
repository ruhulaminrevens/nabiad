# Decision log
Record only approved durable decisions. Include date UTC, ID, decision, rationale, consequences, owner and evidence/PR. Do not erase history; supersede with new entries.

## 2026-11-30 · D-REPO-01 · Repository structure modernization, phase by phase
- Decision: Ruhul approved the Phase 01 audit plan (Claude Doc "NABIAD Repository Modernization — Phase 01 Baseline Audit"). Work proceeds one phase per PR: S1, R1 database/, R2 docs/, R3 tests/, R4 assets/, R5 src/ with sw.js, R6 app.js split, R7 Bridge path, S2 Pages artifact deploy. Relocation, refactoring and functional changes stay in separate PRs.
- R1: SQL migrations move to `database/migrations/` with file names unchanged, because the app's admin hints name them; `database/migration-manifest.json` records order and status.
- Consequences: `index.html`, `sw.js`, `manifest.json`, `config.js`, `CNAME`, `.nojekyll` stay at the root. `tools/tally-bridge/` does not move before a Bridge release reads the new path. Applying SQL, Pages settings, branch protection and visibility still need separate owner approval.
- Owner: Ruhul. Evidence: owner's "approved." in the project thread, 2026-11-30 17:34 UTC.

## 2026-12-01 · D-REPO-02 · R6 app.js split closed after four modules
- Decision: Ruhul chose to stop R6 after R6a–R6d. `src/app.js` went from 7,455 to 5,015 lines; Distribution Collection (`collection.js`), Cash (`cash.js`), Bank and Cheque reports (`reports.js`) and Audit & Security (`audit.js`) now load as separate classic scripts.
- Kept in app.js on purpose: the 2FA gate and auto-lock. boot() calls `mfaGate()` inside a try/catch that only logs, so if a separate security file failed to load, sign-in would silently skip the 2FA screen. Do not move this code unless boot() is first changed to fail closed (a functional change in its own PR with owner approval). Shared helpers, the update check and boot() also stay as app.js core. Reminders and Settings (157 lines) were safe to move but not worth one more request.
- Load-order rules: `audit.js` loads right after app.js (audit labels must be added before collection.js and inv.js, which inv.js overrides); `cash.js` must load before `cashbook.js` (reads CASH while loading).
- Cost: each split added about 1 KB gzipped in total and one request (cached by the service worker).
- Owner: Ruhul. Evidence: owner's choice "Stop R6 here" on a decision card in the project thread, 2026-12-01 03:28 UTC.

## 2026-12-01 · D-REPO-03 · R7 cancelled: the Tally Bridge stays in tools/tally-bridge
- Decision: Ruhul chose to keep `tools/tally-bridge/` where it is. R7 (moving the Bridge folder) is cancelled, not deferred.
- Why: source-mode Bridge installs update themselves from `raw.githubusercontent.com/ruhulaminrevens/nabiad/main/tools/tally-bridge/` (`updater.py` SUBDIR); `.github/workflows/build-bridge-windows.yml` and the CI Bridge unittest also use the path. Moving it would silently stop updates on any source-mode install until a dual-path Bridge release was installed on the Tally PC, for a cosmetic gain only.
- Rule: do not rename or move `tools/tally-bridge/`, `update_manifest.json` or the files it lists. If a move is ever wanted, it needs a Bridge release that reads both paths, confirmed installed on every Bridge PC, before the folder moves.
- Owner: Ruhul. Evidence: owner's choice "Keep it where it is" on a decision card in the project thread, 2026-12-01 03:30 UTC.

## 2026-12-02 · D-M2-01 · Milestone 2 UI/UX decisions
- Decision: Group BI and the Finance Command Center are for Admin and Boss only. Boss sees the Action Center read-only (no buttons). Brand colour and default theme stay; dark mode is to be fixed (U8).
- Consequences: access is enforced in the database (RPCs raise 42501 for other roles), not only by hiding UI. Plan: Claude Doc "NABIAD Milestone 2 UI/UX plan" (v2 update 2026-12-02).
- Owner: Ruhul. Evidence: owner's answers to the M2 plan questions in the project thread, 2026-12-01 16:39 UTC.

## 2026-12-02 · D-CC-01 · Finance Command Center: Company Master, expense rule, roadmap
- Company Master: 10 companies with stable IDs `cash_bank` (Central Treasury hub), `dist_ltd`, `niramoy`, `chawkbazar`, `nzaman_chem`, `nzaman_veg`, `savar_coil`, `detergent`, `lalmatia`, `bhulta_gausia`. N. Zaman Chem. and N. Zaman Veg. are separate companies. Bhulta Gausia is not yet in the Tally Bridge. Tally names are aliases mapped to these IDs; categories are provisional until the Tally group mapping.
- Expense = Tally primary groups Indirect Expenses + Direct Expenses. Custom sub-groups need the Tally group tree from the Bridge before exact roll-up; until then a heuristic class is shown separately.
- Data rules: missing data is shown as "—" (never zero); last successful sync, last voucher date, coverage start and generation time are shown separately; combined company totals are labelled "Combined" and are not consolidated group figures until intercompany elimination exists.
- Roadmap: CC-0..CC-11 in the Claude Doc "Finance Command Center group BI plan" (v2, 2026-12-02). CC-1 (Action Center + System Health) and the first Group Finance view are in PR #214; `database/migrations/schema_group_bi.sql` (manifest order 38) is not applied.
- Lalmatia's old last voucher date (24-11-2026) is a posting gap in Tally, not a Bridge fault (daily sync runs succeed); the owner asked staff to post.
- Owner: Ruhul. Evidence: project thread 2026-12-02 03:04–03:38 UTC (company list, corrected master image, expense screenshots, architecture review).

## 2026-12-02 · D-CC-02 · Command Center KPI answers: collection, discount, export, internal trading, OD/CC limits
- Actual Collection is defined per company and counted once at group level, on the unit company's side; receipts that NABIAD CASH & BANK books for a unit's party are pass-through, not Cash & Bank's own collection.
  - Distribution Ltd: Journals posted from the app's Collection module (party Credit, Nabiad Cash & Bank Debit). Party cash handed in at Savar or Cash & Bank (entered in the app's Cash account, then a Cash & Bank receipt for Distribution) is also Distribution's collection.
  - Niramoy: all cash/bank Receipts minus Receipts from Nabiad Cash & Bank (Niramoy sometimes draws from Cash & Bank's bank accounts to pay on its behalf).
  - Lalmatia: depot party Receipts. Chawkbazar, N. Zaman Chem., N. Zaman Veg.: Journals with party Credit and Nabiad Cash & Bank Debit.
  - Savar Coil: Receipts from Cash & Bank are internal funding, not collection. Detergent and Bhulta Gausia: later.
  - A read-only check of Oct–Nov 2026 vouchers matched these patterns. The Cash & Bank ledger is recognised by name until the CC-3 ledger map exists.
- Discount: no separate ledger (rate reduced on the invoice or posted to Indirect Expenses); no separate Discount KPI.
- Boss may export Excel/PDF (read-only).
- N. Zaman Chem. → Savar sales are internal trading and are eliminated in consolidation.
- OD/CC limits are entered in the app by Admin. The owner will map each Cash & Bank Tally ledger to an app account; the Accounts page then shows the Tally closing balance in small text under the app balance (balances need the CC-2 Bridge export).
- Owner: Ruhul. Evidence: project thread 2026-12-02 04:40 UTC.

## D-POS-01 (2026-12-14, proposed in pilot PR, needs owner approval)
Adopt RAR AI Project OS v3.1.0 managed files; keep manifest schema 1; opt in to the Performance Engine (`.rar-ai/performance.json`) and roadmap (`.rar-ai/roadmap.json`). The 5 previously unlocked managed files were proven identical to earlier template blobs before their hashes were recorded. Technique classifications are agent-proposed until the owner confirms them.
