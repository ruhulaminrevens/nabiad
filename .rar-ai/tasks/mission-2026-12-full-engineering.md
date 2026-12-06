# Task Record: Full-Project Engineering, Modernization, Optimization & Security Mission

- **Task ID:** `mission-2026-12-full-engineering`
- **Date (UTC):** 2026-12-06
- **Observed `main` baseline:** `65328a3906b9dacd84cf0691600b9e4b7d0ffd7c` (`v6.233`, 45 SQL migrations)
- **Safety boundaries enforced:** Zero production DB queries/migrations, zero real TallyPrime postings, zero deployments/merges to `main`, zero unapproved version bumps (`6.233` preserved), zero secrets modified, zero paid services.

## Isolated Delivery Branches & Draft PRs

1. **Branch 1 (`ai/sec-perf-pwa-hardening`) — Phases E, F, H — Draft PR #232** (`https://github.com/ruhulaminrevens/nabiad/pull/232`)
   - Removed `'unsafe-inline'` from `script-src` CSP (`src/boot-theme.js`); hardened avatar URI allowlist (`SEC-01`), XSS print/table escaping (`SEC-02`/`SEC-08`/`SEC-12`), logout & cross-tab storage cleanup (`SEC-03`/`F-06`), Web Locks + per-user Outbox atomicity (`F-01`/`F-02`/`F-12`), single-flight cache dedup (`F-08`), `fetchPaged` pagination (`F-09`), stale-render sequence guards (`F-05`), listener/observer cleanup (`F-03`/`F-04`/`F-14`/`F-15`), immutable vendor SW cache split (`sw.js`).
   - Staged `database/migrations/schema_security_hardening_v1.sql` (`not-recorded`, double-apply + RLS tested locally; NOT applied to production).
   - Verified: 6/6 `security-outbox-test.js`, `tests/db/run.sh`, `ui-audit-test.js`, `ui-smoke-test.js --quick` (116 views), all 8 `tests/ui/*-test.js` flows.
   - 60-user isolated Postgres 16 load test (`300k` synthetic vouchers, `--shm-size=512m`): `READ60` 634 txns (p50 516ms, p95 9,794ms, 0.000% errors); `READ60+WRITER` 1,116 reader txns (48.9 tps, p50 272ms, p95 6,176ms, 0.000% errors) + 35 writer batches (500-row upsert, p50 578ms, p95 908ms, 0.000% errors).

2. **Branch 2 (`ai/tally-sync-reliability`) — Phase G — Draft PR #233** (`https://github.com/ruhulaminrevens/nabiad/pull/233`)
   - `TallyDown(OSError)` (`G-01`), `fetch_ledgers` XML `<LINEERROR>` validation (`G-03`), `DistributionPostingPoller` capped exponential backoff (`30s..300s`) + jitter + 5-failure circuit breaker (`G-05`), import & Day Book `<LINEERROR>` diagnostics (`G-07`), context-managed file handles & atomic JSON writes (`G-08`), scoped `_RELOGIN` & CLI `POSTING_LOCK` (`G-09`), `<3`-voucher `check_company_guard` (`G-10`).
   - Staged `database/migrations/schema_tally_posting_reliability_v1.sql` (`not-recorded`, idempotent, preflight + rollback; NOT applied to production): `G-02` Distribution cancel-while-reserved lock + never-sent delete, `G-04` post-reserve review visibility, `G-05` queue starvation prevention (>100 review rows), `G-06` reserved-correction cancel exclusion + Cash & Bank trigger guards.
   - Verified: 151 Bridge unit tests OK (10 skipped), `tests/db/run.sh` (incl. 14/14 reliability SQL assertions + double-apply), 2-session concurrent `FOR UPDATE` reservation race test (`session1=t, session2=f`).

3. **Branch 3 (`ai/ui-ux-pulsoicon-command-center`) — Phases B, C, D, I, J — Draft PR #3**
   - Original PulsoIcon system (`assets/pulsoicon/LICENSE` SHA `19c35a748caeda0ab5092ae08501e9ec008612a0`, `src/pulsoicon.js` 10.9 KB gz with 70 pinned upstream icons from commit `b13f966ab49104e7be6d4392ec8f9c55cc6bc32d`, `src/pulsoicon.css` 1.4 KB gz with 0 hex / 0 `!important`, `docs/design/PULSOICON_PARITY_AUDIT.md`). Fixed `F-10` (`alert` & `dash` icons). Honest zero-dependency WAAPI port classification.
   - Unified UI/UX & WCAG AA accessibility: upgraded light `:root` contrast tokens (`--mut`, `--gr`, `--rd`), replaced dark-mode hardcoded hexes in `src/inv.css`, labeled unnamed controls across `dateNav`/`pbBar`/Settings/Inventory, added Settings Reduce Motion toggle (`#st-rm`).
   - Admin-only Engineering Command Center (`src/command-center.js`, `#/admin?tab=eng`) with explicit `LIVE TELEMETRY` vs `VERIFIED SNAPSHOT` separation and Staff/Boss/View-As denial.
   - Verified: `pulsoicon-test.js`, `command-center-test.js`, `ui-audit-test.js`, full 24-combo `ui-smoke-test.js --jobs 4`, all 8 existing `tests/ui/*-test.js` suites, `check-perf-budget.py`, `build-pages.sh`.

## Owner Release & Merge Gates (Not Executed Autonomously)

1. Review and merge Draft PRs #232, #233, and #3 in order (note: rebase/re-number `database/migration-manifest.json` order 46 vs 47 when merging both SQL PRs).
2. Choose release version bump (`sw.js` + `index.html`) at merge time.
3. Explicitly authorize and execute staged SQL migrations in Supabase SQL Editor after fresh backup.
4. Run authenticated production smoke verification and Windows TallyPrime Bridge acceptance on the Bridge PC.
