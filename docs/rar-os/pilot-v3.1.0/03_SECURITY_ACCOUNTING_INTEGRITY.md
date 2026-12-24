# 4. Security & Accounting Integrity Report

Scope: repository only (static review + local tests with synthetic data). **No production database, Supabase project, Tally or live site was accessed.**

## Secret and security scans (Project OS v3.1.0)

> **2026-12-15 reconciliation:** the engine security status is **FAIL** and stays FAIL (any high finding fails, by design; nothing was suppressed). The earlier acceptance line "PASS (triaged)" was wrong wording: the *triage* is complete, the *gate* is not passed. Per-finding dispositions: [08_SECURITY_FINDINGS_REGISTER.md](08_SECURITY_FINDINGS_REGISTER.md) (5 high = false positives, 102 review accepted, **1 legitimate low finding open**).

| Scan | Result | Triage (values never printed) |
|---|---|---|
| `scan` (tracked files) | high 1, review 90 | high = `tests/ui/mfa-gate-test.js:43`, a mock TOTP placeholder in a fake client → false positive. 90 review = file-name matches (SQL/design files) |
| `security` (heuristic) | high 5, review 103 | `mfa-gate-test.js:43` (same), `tools/tally-bridge/test_sync_reliability.py:171,173` (fake bearer header in a mock-server test), `tools/tally-bridge/test_overview.py:27` (a test function name), `vendor/html2canvas.min.js:20` (minified library) → all false positives |
| External scanners (bandit, semgrep, pip-audit, npm audit) | NOT RUN | not installed; adding them needs a security/licence review |
| Git history secret search | not repeated | last done 2026-12-01 (only the public publishable key + wasm data) |

## Supabase RLS, auth and permissions (static, `database/migrations/*.sql`)
| Check | Result |
|---|---|
| Tables created in migrations | 66, **66 with RLS enabled** |
| Functions (latest definitions) | 173, of which 159 `SECURITY DEFINER` |
| SECURITY DEFINER without `set search_path` | **0** |
| SECURITY DEFINER with no `my_role()`/`auth.uid()` check in the body (59) | 9 trigger functions; 21 `revoke ... from public, anon, authenticated` (internal helpers, incl. 3 in multi-function revokes); 28 granted to `authenticated` that call guard helpers (`can_process_cashbank`, `can_process_distribution_pilot`, `sales_ledgers_of`, …); 1 granted to `service_role` only. No unguarded public function found by this heuristic |
| Grants to `anon` | `app_brand` read (logo/name for the login page) and `api_request_guard()` only |
| Browser MFA | fail-closed gate covered by `tests/ui/mfa-gate-test.js` (27/27 PASS) |
| Role scoping | `tests/ui/sales-scope-test.js`, `sales-role-test.js`, `view-as-test.js` PASS; DB `sales-role/scope`, `security-hardening`, `view-as-audit` PASS |
| Production advisor items (2026-12-01, not re-read) | leaked-password protection off; server-side admin 2FA still conditional — open, owner-side |

## Accounting / database integrity controls (throw-away PostgreSQL 16, synthetic rows)
`tests/db/run.sh`: **511 PASS, 0 failed**. Covered controls include:
- Posting queues: reserve → confirm, failure before reserve retried, failure after reserve **not resent** (no duplicate Tally voucher), only Admin resends.
- Posted-collection lock, cancel and correction flows, each migration applied twice (idempotent).
- Cash & Bank: reserved/posted rows cannot move back to pending/hold or be edited.
- Tally snapshot skip-unchanged and settle window; ledger balances; group P&L; IC reconcile.
- Sales save-once (`tests/unit/save-once-test.js`): retried Save creates no duplicate collection/order.
- `check-migrations.py`: 55 migration files match recorded SHA-256; `check-backup-tables.py`: export and snapshot table lists agree.

Not verified here: production grants/policies as deployed, Tally reconciliation against live books, Bridge version on the Bridge PC. These stay owner-side gates.
