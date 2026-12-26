# Task mis-dashboards-v6290 — MIS dashboards: sidebar hover, one tile size, no empty space, P&L drill-down, Tally Overview timeout

- State: Review
- Owner: Nabiad project owner. Implementation: Claude (project thread).
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `a0356f1` (v6.289). Version: 6.290. Branch: `claude/mis-dashboards-polish`.
- Updated UTC: 2026-12-26
- Scope: `src/polish.css` (sections 7–10), `src/pl.js` (`plTile`, drill-down, tiles), `src/boss.js` (tiles open P&L, equal-height row), `src/roi.js` (tiles, three-card row, month columns), `src/tally.js` (timeout hint, Retry), `database/migrations/schema_tally_overview_fast.sql` (order 61, not applied), tests. No change to accounting logic or to existing SQL.
- Owner's five points: 1 sidebar hover entering the scrollbar margin; 2 unused empty space; 3 KPI tiles too big on some pages, too small and dense on others; 4 Business status, P&L, ROI, Tally Dashboard not yet MIS-like or interactive; 5 no expand for Opening, Sales, Purchase, Closing, Expenses. Also the Tally Dashboard "statement timeout" for All companies + Physical Stock + This month.
- Acceptance: `tests/ui/mis-dashboard-test.js` (demo mode) — hovered sidebar items stay clear of the scrollbar lane without moving; tiles one height (≤ 112 px) on the four pages; P&L head → companies → Tally groups → ledgers adding up to the statement line; Business status tile opens P&L with that head open; equal-height cards on Business status and ROI; ROI month column opens that month; no sideways scroll on a phone. `tests/db/tally-overview-fast-test.sql`: the new compute gives the same answer as the old body for every filter, with and without a snapshot.
- Evidence (local, 2026-12-26): DB test 13/13 PASS, whole `tests/db/run.sh` PASS (PostgreSQL 16). 1.5 M synthetic vouchers: filtered Overview 113 ms → 7 ms. Browser tests: NOT RUN locally (browser download is disabled in this environment); they run in CI, which keeps their screenshots as the `mis-dashboard-screenshots` artifact.
- Not verified: production timing of the Overview fix (needs the migration applied); real-data drill-down figures against Tally.
- Rollout: merging deploys v6.290 (app only). The migration is separate: owner approval and a manual backup, then the SQL Editor, when the Bridge is quiet.
- Rollback: revert the merge commit; migration rollback in its header.
