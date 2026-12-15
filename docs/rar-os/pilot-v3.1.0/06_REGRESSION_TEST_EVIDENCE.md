# 7. Regression Test Evidence

Environment: cloud container, Linux x86_64, Node 22.23.5, Python 3.13, PostgreSQL 16 (throw-away cluster), Chromium via Playwright 1.63, synthetic/demo data only, no network to production. Date: 2026-12-14 (UTC).
App code at every run below is identical to `main` `169b317` (the pilot changes no app, database or workflow file). Logs were kept in the session, not committed (they contain no secrets but are long).

## Repository CI suite, run locally (same commands as `.github/workflows/checks.yml`)
| Job / step | Command | Result |
|---|---|---|
| JavaScript syntax (21 files) | `node --check …` | PASS |
| Paged balance reads | `node tests/unit/fetch-paged-test.js` | PASS |
| Slip photos in Storage | `node tests/unit/slip-storage-test.js` | PASS |
| Sales save-once | `node tests/unit/save-once-test.js` | PASS |
| Unused slip cleanup | `bash tests/unit/slip-cleanup-test.sh` | PASS |
| App speed samples | `node tests/unit/perf-samples-test.js` | PASS |
| Security & Outbox | `node tests/unit/security-outbox-test.js` | PASS |
| Shell syntax | `bash -n scripts/backup/*.sh tests/db/run.sh` | PASS |
| Version strings | `scripts/check-version.py` | PASS (6.263 consistent) |
| Backup table lists | `scripts/check-backup-tables.py` | PASS (55 migrations; 28 = 28 tables; off-site covers 32) |
| Migration checksums | `scripts/check-migrations.py` | PASS (55 files match) |
| Performance budget | `scripts/check-perf-budget.py` | PASS |
| Tally Bridge (mock server) | `python3 -m unittest discover -s tools/tally-bridge` | PASS, 170 tests (10 skipped) |
| SQL checks (throw-away PG 16) | `tests/db/run.sh` | PASS, 511 assertions, 0 failed |
| UI smoke | `node tests/ui/ui-smoke-test.js --jobs 4` | PASS, 632 page views, 0 problems (105 s) |
| UI quality ratchet | `node tests/ui/ui-audit-test.js` | PASS |
| Inventory order rate | `tests/ui/inventory-rate-test.js` | PASS |
| 2FA start-up gate | `tests/ui/mfa-gate-test.js` | PASS 27/27 |
| Collection delete guard | `tests/ui/collection-delete-guard-test.js` | PASS 8/8 |
| Collection edit guard | `tests/ui/collection-edit-guard-test.js` | PASS 11/11 |
| View as user | `tests/ui/view-as-test.js` | PASS |
| Sales scope | `tests/ui/sales-scope-test.js` | PASS |
| Sales entry | `tests/ui/sales-entry-test.js` | PASS |
| Party request | `tests/ui/party-request-test.js` | PASS |
| Sales role | `tests/ui/sales-role-test.js` | PASS |
| Tally cancel status | `tests/ui/collection-tally-cancel-status-test.js` | PASS 10/10 |
| Cash & Bank status | `tests/ui/collection-cashbank-status-test.js` | PASS 24/24 |
| PulsoIcon | `tests/ui/pulsoicon-test.js` | PASS |
| Outbox cross-tab lock | `tests/ui/outbox-lock-test.js` | PASS |
| Navigation cache | `tests/ui/nav-cache-test.js` | PASS |

## Project OS v3.1.0 checks
| Command | Result |
|---|---|
| `validate --custom --run` (10 reviewed checks) | PASS 10/10 at `6eb3333` and `55a4061` (first run at `ddffd14` failed only because Bridge test output exceeded the engine's 64 KiB capture cap; fixed with `unittest -b`) |
| `doctor` | 81/100 B after sync; 85/100 B at pilot head |
| `sync` | 39 SAME after apply |
| `roadmap validate` | valid, 12 nodes, 10 edges |
| `performance benchmark browser-routes-1x` | PASS |
| `performance benchmark browser-routes-4x` | **FAIL** (start-up long task > 400 ms in at least one repeat) |
| Direct `tools/perf-browser-bench.py --cpu 4`, 7 runs (corrected 2026-12-15; earlier text said 8) | 6 PASS, 1 FAIL (417 ms) |

Not run: remote GitHub Actions on this branch (will run on the PR), external SAST/dependency scanners, axe accessibility, real devices, production or staging load tests.

## Addendum 2026-12-15 (closure)
| Command | Result |
|---|---|
| Controlled 4x series, 10 runs | 10/10 PASS (worst task 220–323 ms) |
| Minimal-environment 4x, 4 runs / engine trusted runner 4x, 4 runs | 8/8 PASS |
| Engine `browser-routes-4x` | 1 FAIL (02:58, cause not recorded by engine), then 2 PASS |
| Engine `browser-routes-1x` | 2 PASS |
| `performance compare` 1x / 4x | PASS (−0.2 % / +3.5 %) |
| `validate --custom --run` after each task-start and checkpoint commit | 10/10 PASS each time (8 runs) |
| `progress` | **STOP** (engine defect D1, see `10_ISSUE36_FEEDBACK.md`) |

App code is still identical to `main` `169b317`; the browser/DB/UI suite from 2026-12-14 was not re-run because no app, test or dependency file changed since (verified with `git diff --stat 169b317 HEAD -- src index.html sw.js config.js database tests tools .github` = empty). GitHub Actions re-runs the full CI on every push to the PR.
