# Task boss-reporting-suite — Boss reporting, step by step

- State: Phase 1 (v6.284) & Phase 2 (v6.285) live. Phase 3 (v6.294 — Business status sidebar section, Ratio Analysis, Balance Flow [Cash Flow & Fund Flow], Trial Balance, Balance Sheet, and Company ROI polish) in Review on branch `ai/boss-reporting-suite-v6294` from base `dafbcee`. Merge needs owner approval.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Branch `ai/boss-reporting-suite-v6294`.
- Phases: 1 correct combined total; 2 Boss home with one period/compare/export bar; 3 Business status sidebar group + Trial Balance, Balance Sheet, Balance Flow (Cash Flow & Fund Flow), Ratio Analysis (from existing applied RPCs `tally_ledger_balances` & `group_pl`, no new SQL migration) + Company ROI polish (no card sparklines, full labels, reorganized bottom sections); 4 ROI Tally verification & Boss access; 5 comparison and forecast; 6 advice, what-if, tasks.
- Phase 1: `grpRender` added every synced company, so a second copy of Cash & Bank counted twice. It now adds `GRP_CO` only and names the companies left out; two `GRP_CO` patterns are strict. No database change.
- Phase 2: page `boss` (`src/boss.js`, `src/boss.css`), read-only function `group_pulse` (`database/migrations/schema_group_pulse.sql`, order 59; applied).
- Phase 3 (v6.294): dedicated collapsible `biz` section in sidebar (`src/app.js`, `src/i18n.js`) holding `boss`, `pl`, `roi` (Admin-only), `ratios`, `bflow`, `tbal`, `bsheet`. Implemented `src/boss-reports.js` (20,536 B gz) and updated `src/roi.js` + `src/boss.css` (0 hex, 0 `!important`). No database change.
- v6.299 (in review): hover without rings, Tally explorers without the second copy of a book, no scroll space below the shell, robot clear of the menu. No DB change.
- v6.298 (live, branch `claude/project-thread-upxmvq`): Dashboard KPI board, Distribution delivery vs collection with ASM closing, compact Action & system card (src/dash.js). No DB change.
- v6.297 (live, branch `claude/project-thread-upxmvq`): figures of the four reports corrected (nearest Tally group, stock at month ends only, earlier profit and opening stock lines) and Ratio Analysis extended. No database change. Still to do: match with Tally at a closed month end. Phase 3 (v6.294) is merged.
- Evidence: `tests/unit/boss-reports-test.js` (PASS local), `tests/unit/roi-calc-test.js` (PASS local), `scripts/check-version.py`, `scripts/check-perf-budget.py`, `scripts/check-migrations.py`, `scripts/check-backup-tables.py` (all PASS local). Browser tests (`ui-smoke`, `ui-flows`: `boss-page-test.js`, `mis-dashboard-test.js`) run in GitHub Actions CI.
- Rollback: revert the merge commit and bump version.

