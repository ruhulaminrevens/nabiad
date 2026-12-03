# Task CC — Finance Command Center (Milestone 2 phase 2)
- State: REVIEW (PR #214 open); later phases PROPOSED
- Owner / agent / device alias: Ruhul / Claude (cloud)
- Repository / target branch: `ruhulaminrevens/nabiad` / `main`
- Task branch: `claude/project-thread-xaccve`
- Issue / PR: #214 (v6.219–v6.221)
- Scope: `src/app.js` dashboard, `src/tally.css`, `src/style.css`, `database/migrations/schema_group_bi.sql`, `tests/db/group-bi-*.sql`. Exclusions: Tally posting, Bridge code, applied migrations.
- Last updated UTC: 2026-12-02
- Acceptance criteria: acceptance checklist in the Claude Doc "Finance Command Center group BI plan" (v2). Key: admin/boss only in the backend, missing data never zero, separate freshness fields, no horizontal scroll at 360/390 px.
- Completed: CC-1 Action Center + System Health (v6.220); Group Finance tiles and company detail on demo data, `group_bi` RPC and monthly summary tables (v6.221 + review fixes).
- Tests: `tests/db/run.sh` group-bi 21 PASS (local Postgres 16); UI smoke 0 problems; ui-audit ratchet OK; CI passed on 1406da2.
- Conflicts / blockers: #214 merged at v6.221 before the review fixes; fixes in PR #215 (v6.222) await "merge korun", then the owner runs `schema_group_bi.sql`. The 5 open questions were answered 2026-12-02 (D-CC-02).
- Next safe action: CC-2 Bridge sync of the Tally group tree and opening/closing balances (needs a Bridge release on the Tally PC), Bhulta Gausia onboarding, then CC-3+ per the roadmap.
- Handoff: REMOTE VERIFIED (branch `claude/project-thread-xaccve`, PR #214)
- 2026-12-02 17:47 UTC: owner said YES to the stock test. Bridge 1.7.2 reads month-end stock for Lalmatia Depo only (STOCK_TEST_COMPANIES; config `stock_snapshot` true/false/list overrides). Next: compare tally_stock with Lalmatia's Tally P&L closing/opening stock, then enable for all companies.

2026-12-03: stock test passed. The nightly run on Bridge 0.4.2 read 8 month-ends for the test company and the
Oct 31 / Nov 30 values equal Tally's own closing stock exactly. Bridge 0.4.3 / app 1.7.4 reads stock for every
company by default ("stock_snapshot": false or a list in config.json still overrides). Note: the Bridge PC also
has a newer Python without PySide6, so setup.bat now prefers Python 3.12.
