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
