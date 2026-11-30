# Decision log
Record only approved durable decisions. Include date UTC, ID, decision, rationale, consequences, owner and evidence/PR. Do not erase history; supersede with new entries.

## 2026-11-30 · D-REPO-01 · Repository structure modernization, phase by phase
- Decision: Ruhul approved the Phase 01 audit plan (Claude Doc "NABIAD Repository Modernization — Phase 01 Baseline Audit"). Work proceeds one phase per PR: S1, R1 database/, R2 docs/, R3 tests/, R4 assets/, R5 src/ with sw.js, R6 app.js split, R7 Bridge path, S2 Pages artifact deploy. Relocation, refactoring and functional changes stay in separate PRs.
- R1: SQL migrations move to `database/migrations/` with file names unchanged, because the app's admin hints name them; `database/migration-manifest.json` records order and status.
- Consequences: `index.html`, `sw.js`, `manifest.json`, `config.js`, `CNAME`, `.nojekyll` stay at the root. `tools/tally-bridge/` does not move before a Bridge release reads the new path. Applying SQL, Pages settings, branch protection and visibility still need separate owner approval.
- Owner: Ruhul. Evidence: owner's "approved." in the project thread, 2026-11-30 17:34 UTC.
