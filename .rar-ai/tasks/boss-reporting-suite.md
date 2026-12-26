# Task boss-reporting-suite — Boss reporting, step by step

- State: owner approved the plan and design on 2026-12-26. Phase 1 (v6.284) live since 2026-12-26. Phase 2 (v6.285) in Review; merge and the SQL each need the owner's OK.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Branch `claude/project-thread-upxmvq`.
- Phases: 1 correct combined total; 2 Boss home with one period/compare/export bar; 3 Trial Balance, Balance Sheet, Cash Flow, ratios (matched with Tally before release); 4 ROI and MIS pack; 5 comparison and forecast; 6 advice, what-if, tasks.
- Phase 1: `grpRender` added every synced company, so a second copy of Cash & Bank counted twice. It now adds `GRP_CO` only and names the companies left out; two `GRP_CO` patterns are strict. No database change.
- Phase 2: page `boss` (`src/boss.js`, `src/boss.css`), read-only function `group_pulse` (`database/migrations/schema_group_pulse.sql`, order 59; 58 is kept for the ROI pull request). Whole months reuse `plCalc` / `plSum`, so profit equals Profit & Loss. Percent changes are hidden when a company lacks data for either period or Tally entries end early. Dues of a company whose customers are mostly in credit stay out of the group total.
- Evidence: `tests/ui/group-total-test.js`, `tests/ui/boss-page-test.js`, `tests/db/group-pulse-test.sql`.
- Rollback: revert the merge commit.
