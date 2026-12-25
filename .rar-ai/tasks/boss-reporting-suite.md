# Task boss-reporting-suite — Boss reporting, step by step

- State: owner approved the plan and design on 2026-12-26. Phase 1 (v6.284) in Review.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Branch `claude/project-thread-upxmvq`.
- Phases: 1 correct combined total; 2 Boss home with one period/compare/export bar; 3 Trial Balance, Balance Sheet, Cash Flow, ratios (matched with Tally before release); 4 ROI and MIS pack; 5 comparison and forecast; 6 advice, what-if, tasks.
- Phase 1: `grpRender` added every synced company, so a second copy of Cash & Bank counted twice. It now adds `GRP_CO` only and names the companies left out; two `GRP_CO` patterns are strict. No database change.
- Evidence: `tests/ui/group-total-test.js`.
- Rollback: revert the merge commit.
