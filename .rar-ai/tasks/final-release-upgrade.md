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

## v6.193 release (branch `claude/project-thread-830q95`, built on `ai/final-release-upgrade` f2983ef)
- Owner request 2026-11-30 (project thread): final, complete release. Frontend, tests, CI, docs and release workflow only.
- Added: What's new panel (once per release on the dashboard, Settings, Ctrl K, Shift N); Settings version, release date and offline-ready row; `tools/ui-smoke-test.js` with made-up `tools/demo-fixtures/`; `ui-smoke` CI job; `.github/workflows/release.yml` (creates `v<version>` release from CHANGELOG.md, never overwrites tags); CHANGELOG.md; README refresh.
- Not touched: schema, Supabase, Tally posting, Bridge, backups, stored data. No migration.

### Evidence (2026-11-30, Linux sandbox, Chromium via Playwright)
- `node --check` on all scripts, `check-version.py`, `check-perf-budget.py`: PASS.
- `node tools/ui-smoke-test.js`: 24 combinations (3 roles × 390/1366 px × light/dark × bn/en), 576 page views, 0 problems; What's new auto-open, Shift N and `?` checks PASS.
- NOT RUN: authenticated test against production data.
