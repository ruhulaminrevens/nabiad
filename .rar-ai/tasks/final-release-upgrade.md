# Task: final-release-upgrade (v6.192)

- Owner/agent: Claude (session), approved by project owner in chat 2026-11-30
- Branch: `ai/final-release-upgrade`, base `1a2fc5b` (main)
- Scope: frontend only. No posting, Tally, Bridge, schema or production-data change. Feature freeze lifted by the owner for this task.

## Done in this branch (v6.192-a11y-shortcuts)
- Skip-to-content button and `main` landmark; route changes announced to screen readers.
- Toasts announce themselves (`role=alert` for errors, `status` otherwise).
- `?` opens a keyboard-shortcut help dialog (only shortcuts that already exist; button follows UI_BUTTONS.md).
- Version bump in `sw.js` and `index.html`.

## Evidence (2026-11-30, Linux sandbox)
- `node --check app.js sw.js`: PASS. `scripts/check-version.py`: PASS. `scripts/check-perf-budget.py`: PASS.
- Playwright (Chromium, demo mode with stub data): shell renders, skip/main/live region present, `?` dialog opens and closes, Ctrl+K palette still opens, `?` ignored while typing in a field, no page errors.
- NOT RUN: authenticated browser test against production data; Windows Bridge tests (untouched).

## Not done, needs separate owner approval (DB or accounting scope)
RLS initplan rewrite (see docs/PERF_PLAN.md), Day-close wizard, anomaly alerts, party aging, approval workflow, stuck-posting alert (Bridge), `anon` grant removal on `profiles`.
