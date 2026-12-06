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

3. **Branch 3 (`ai/ui-ux-pulsoicon-command-center`) — Phases B, C, D, I, J — Draft PR #234** (`https://github.com/ruhulaminrevens/nabiad/pull/234`)
   - Original PulsoIcon system (`assets/pulsoicon/LICENSE` SHA `19c35a748caeda0ab5092ae08501e9ec008612a0`, `src/pulsoicon.js` 10.9 KB gz with 70 pinned upstream icons from commit `b13f966ab49104e7be6d4392ec8f9c55cc6bc32d`, `src/pulsoicon.css` 1.5 KB gz with 0 hex / 0 `!important`, `docs/design/PULSOICON_PARITY_AUDIT.md`). Fixed `F-10` (`alert` & `dash` icons). Honest zero-dependency WAAPI port classification (`motionLibraryParityClaimed: false`).
   - Unified UI/UX & WCAG AA accessibility: upgraded light `:root` contrast tokens (`--mut`, `--gr`, `--rd`), replaced dark-mode hardcoded hexes in `src/inv.css`, labeled unnamed controls across `dateNav`/`pbBar`/Settings/Inventory, added Settings Reduce Motion toggle (`#st-rm`).
   - Admin-only Engineering Command Center (`src/command-center.js`, `#/admin?tab=eng`) with explicit `LIVE TELEMETRY` vs `VERIFIED SNAPSHOT` separation and Staff/Boss/View-As denial.

## Consolidated Integration & Acceptance (`ai/final-integration-acceptance`)

- **Integrated sources:** PR #232 (`e8800e4`) + PR #233 (`3048934`) + PR #234 (`c3f2419`) off `main@65328a3906b9dacd84cf0691600b9e4b7d0ffd7c`.
- **Conflicts & integration defects resolved:**
  1. `database/migration-manifest.json`: resolved order collision → **Order 46** `schema_security_hardening_v1.sql`, **Order 47** `schema_tally_posting_reliability_v1.sql` (`47/47` SHA-256 verified).
  2. `tests/db/run.sh`: combined `db7` (`security-hardening-test.sql`) and `db8` (`tally-posting-reliability-test.sql`) with full cleanup trap.
  3. `index.html`, `sw.js`, `.github/workflows/checks.yml`, `src/inv.js`: unified strict CSP (`boot-theme.js` + early `reducedMotion` hydration), 26-asset `CORE` precache + immutable `VENDOR_CACHE`, XSS `esc(p.code)` + accessible `for`/`aria-label` attributes, and full CI check matrix.
  4. `scripts/check-perf-budget.py`: added `boot-theme.js` (`409 B / 1,500 B gz`).
  5. `src/command-center.js` & `src/pulsoicon.css`: updated snapshot PR/migration metadata (PR #234, Order 46/47), fixed oversized `h3` SVG icon sizing and long-filename badge wrapping on Security tab (`0 hex`, `0 !important`).
- **Combined Acceptance Verification (all PASS):**
  - JS syntax (16 files), shell syntax, `fetch-paged` (9/9), `perf-samples` (9/9), `security-outbox` (6/6), `check-version` (`6.233`), `check-backup-tables`, `check-migrations` (47/47), `check-perf-budget` (16/16), `build-pages.sh` (45 files, 18M).
  - Tally Bridge suite: **151 tests OK (10 skipped)**.
  - Isolated PostgreSQL 16: `tests/db/run.sh` (`db1`–`db8`), combined Order 46 + Order 47 co-application on the same database (all 5 SEC + 14 Phase G assertions PASS), live 2-session `FOR UPDATE` reservation lock (`session1=t`, `session2=f`), 60-user synthetic load (`300k` vouchers, `0.000%` errors).
  - Headless Chromium: live Service Worker precache (`nabiad-v6.233`, 26 assets, `ready=true`), offline shell reload with dark + `reducedMotion` hydration, **0 CSP violations**, **0 page errors**, `ui-audit-test.js` (0 regressions), **10/10** Playwright flow suites, full 24-combo `ui-smoke-test.js --jobs 4` (**608 page views, 0 problems**).

## Owner Release & Merge Gates (`PRODUCTION_RELEASE_AUTHORIZED = FALSE`)

1. Independent review and owner approval of the Consolidated Draft Integration PR (supersedes merging #232/#233/#234 separately).
2. Choose release version bump (`sw.js` + `index.html` above `6.233`) at merge approval time.
3. Take fresh database backup, run staging validation, and apply SQL migrations in strict manifest order (**Order 45** if not yet applied → **Order 46** `schema_security_hardening_v1.sql` → **Order 47** `schema_tally_posting_reliability_v1.sql`).
4. Run authenticated production smoke verification (`https://app.nabiad.com`) and Windows TallyPrime Bridge acceptance on a test company before enabling live switches.
