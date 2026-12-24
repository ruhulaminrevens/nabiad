# Security Findings Disposition Register (pilot closure, 2026-12-15)

Source: Project OS v3.1.0 `security` (heuristic, tracked files) and `scan`. Totals at the closure head: **5 high, 125 review** (103 baseline + 22 pilot evidence logs). Every finding is listed; **none is suppressed and no gate rule or allowlist was changed.** The engine's security status therefore **stays FAIL** (any `high` → FAIL by design). Dispositions are the implementing agent's evidence-based proposal for owner decision; values are never printed.

Method per item: read the matched line with the value masked, classify the shape, and for review items run a PII pattern check on the whole file (Bangladesh mobile `01[3-9]` + 8 digits, non-test email addresses, 13–17 digit numbers).

## A. HIGH findings (5) — rule `potential-credential`
| # | Location | What matched (masked shape) | Disposition | Evidence |
|---:|---|---|---|---|
| H1 | `tests/ui/mfa-gate-test.js:43` | key named `secret` with a 6-letter quoted placeholder (15 chars matched) | FALSE POSITIVE | the literal placeholder `"SECRET"` returned by a fake MFA `enroll()` in a mocked Supabase client; test 27/27 PASS |
| H2 | `tools/tally-bridge/test_overview.py:27` | part of a test method name (32 chars) | FALSE POSITIVE | a test method about South-Asian and international number grouping (name not repeated here because it re-triggers the rule); the engine regex is case-insensitive, so `ASIA` (AWS temp-key prefix) matches `asian…` → engine defect D2 |
| H3 | `tools/tally-bridge/test_sync_reliability.py:171` | `Bearer` + a 9-char fake caller id | FALSE POSITIVE | fake header `Bearer caller-…` sent to an in-process mock server |
| H4 | `tools/tally-bridge/test_sync_reliability.py:173` | same | FALSE POSITIVE | assertion on the same fake header |
| H5 | `vendor/html2canvas.min.js:20` | 4-letter AWS-like prefix inside base64 data (260 chars) | FALSE POSITIVE | base64 data inside the minified third-party library; real AWS keys are upper-case `AKIA` + 16 chars; case-insensitive match → engine defect D2 |

Result: 0 real credentials. The 2026-12-01 full-history search (only the public publishable key) is not repeated here.

## B. REVIEW findings at the 2026-12-14 baseline (103) — rule `sensitive-path-review` (file **name** matches a sensitive keyword)
| Disposition | Count |
|---|---:|
| ACCEPTED: schema code (migrations) | 54 |
| ACCEPTED: test code | 28 |
| ACCEPTED: backup tooling (scripts/workflows, not backup data) | 8 |
| ACCEPTED: test/tool code | 7 |
| ACCEPTED: synthetic fixture | 3 |
| ACCEPTED: tooling/evidence, design doc | 2 |
| **LEGITIMATE (low) — owner decision** | **1** |

**Legitimate finding R-1:** `database/migrations/schema.sql` (legacy role bootstrap) contains two real sign-in email addresses in this public repository. Not a credential, but personal data. It is already in Git history, so editing the file does not remove it; options for the owner: accept as known, or remove in a future reviewed migration-hygiene change (the file is checksum-locked by `check-migrations.py`, so it needs the checksum workflow). Kept OPEN.

Other content hits checked and cleared: a numeric amount limit in `schema_cashbook_tally_edits.sql`; placeholder phone numbers (last 8 digits all zero) in `tests/db/sales-phase2-test.sql` and `tools/tally-bridge/test_party_ledger.py`.

### Full list
| # | path_id | Path | Rule match | Disposition | Evidence |
|---:|---|---|---|---|---|
| 1 | `a075ef9bc15b71c2` | `.github/workflows/offsite-backup.yml` | `-backup.` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 2 | `9cbd7dae417f63c0` | `.github/workflows/offsite-storage-backup.yml` | `-backup.` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 3 | `d6949500bf57b2ea` | `database/evidence/catalog.sql` | `.sql` | ACCEPTED: tooling/evidence | Manifest or evidence file name matches a keyword; content is metadata, PII pattern scan clean. |
| 4 | `b5e03047bb22df1e` | `database/migrations/schema.sql` | `.sql` | LEGITIMATE (low) | Legacy role bootstrap names 2 real sign-in email addresses (values withheld). Public repo; already in history. No secret, but personal data. Owner decision: keep, or replace in a future reviewed change (history keeps them). |
| 5 | `45fc716a04ef2db9` | `database/migrations/schema_admin_restore.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 6 | `dc909224ad327dab` | `database/migrations/schema_app_brand.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 7 | `3b0f50dec87ec6df` | `database/migrations/schema_app_brand_theme.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 8 | `08d8d7cfa4619876` | `database/migrations/schema_bank_tally_draft_refresh.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 9 | `ca6d1eef0adb03a7` | `database/migrations/schema_books_staff_insert.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 10 | `2fce0cfa6b15f0db` | `database/migrations/schema_cash_group_names.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 11 | `27fb7e799f10bdcd` | `database/migrations/schema_cash_ledger_created_at.sql` | `_ledger_` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 12 | `fc530baae5ad167d` | `database/migrations/schema_cash_tally.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 13 | `ce10fbd751fe192d` | `database/migrations/schema_cash_tally_report_ledger.sql` | `_ledger.` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 14 | `30d3708c7acc9101` | `database/migrations/schema_cashbank_collection_posting.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 15 | `9b71dd0f59ee3f9c` | `database/migrations/schema_cashbank_reconcile.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 16 | `cd05bef33fd0d470` | `database/migrations/schema_cashbook_cancel.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 17 | `995ba980606b8f7d` | `database/migrations/schema_cashbook_ledger_tally.sql` | `_ledger_` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 18 | `52e12b258969d22e` | `database/migrations/schema_cashbook_tally_edits.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 19 | `85260aac5c92ad20` | `database/migrations/schema_cashbook_workflow.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 20 | `b33d36b0c53a24e7` | `database/migrations/schema_cheque_edit_window.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 21 | `4d8cb4a64738507a` | `database/migrations/schema_cheque_verification.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 22 | `949b75345047f784` | `database/migrations/schema_db_slim.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 23 | `ee668cacecbc46c8` | `database/migrations/schema_distribution_posted_lock.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 24 | `be27123e23620045` | `database/migrations/schema_distribution_posting_automatic.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 25 | `8fc937ab0af8dda2` | `database/migrations/schema_distribution_posting_cancel.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 26 | `ac5e2d804619717f` | `database/migrations/schema_distribution_posting_correction_auto.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 27 | `260190626b908a4a` | `database/migrations/schema_distribution_posting_queue.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 28 | `710c67369a65cbe4` | `database/migrations/schema_distribution_posting_review.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 29 | `aee77238745ab595` | `database/migrations/schema_group_bi.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 30 | `33392c4da06a1dd7` | `database/migrations/schema_group_pl.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 31 | `20a5a0f1663e83bf` | `database/migrations/schema_ic_reconcile_v2.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 32 | `cebd709492ee5801` | `database/migrations/schema_mfa_required_admin.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 33 | `cc8316307395ce3c` | `database/migrations/schema_module_access.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 34 | `daa772227a476bde` | `database/migrations/schema_offsite_backup_runs.sql` | `_backup_` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 35 | `5ee1ef96c8af6090` | `database/migrations/schema_party_requests.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 36 | `f0fa420773225279` | `database/migrations/schema_perf_samples.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 37 | `0ea3ceb452ea1d6a` | `database/migrations/schema_sales_entry.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 38 | `8e5e7ccbfbbbdc6d` | `database/migrations/schema_sales_ledger_login.sql` | `_ledger_` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 39 | `f837e42f4540dd4e` | `database/migrations/schema_sales_role.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 40 | `3af0afb7120ab003` | `database/migrations/schema_sales_scope.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 41 | `ebd8df6df44223be` | `database/migrations/schema_security_hardening_v1.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 42 | `44b5c561766eaa83` | `database/migrations/schema_tally_bridge.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 43 | `269a6201eab59202` | `database/migrations/schema_tally_dashboard.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 44 | `64b377fb7cf9dbfb` | `database/migrations/schema_tally_dashboard_v2.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 45 | `66633cebb62b757d` | `database/migrations/schema_tally_explorer.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 46 | `21f30140e183abb6` | `database/migrations/schema_tally_explorer_ledger.sql` | `_ledger.` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 47 | `b2443529edbf0182` | `database/migrations/schema_tally_ledger_balances.sql` | `_ledger_` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 48 | `1131a909166d40bd` | `database/migrations/schema_tally_perf_v3.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 49 | `399c670547441bdd` | `database/migrations/schema_tally_perf_v4.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 50 | `a2ae351e77456001` | `database/migrations/schema_tally_posting_reliability_v1.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 51 | `c7b8e1f61dad744f` | `database/migrations/schema_tally_refresh_settle.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 52 | `581b72841c157e4c` | `database/migrations/schema_tally_snapshot_skip_unchanged.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 53 | `37f475e7bf2592d8` | `database/migrations/schema_v2.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 54 | `a732f0c6192c2710` | `database/migrations/schema_v3.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 55 | `d35ce574f83fdfa9` | `database/migrations/schema_v4.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 56 | `e1bf5d0867306fcf` | `database/migrations/schema_v5.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 57 | `ab681021a1333555` | `database/migrations/schema_v6.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 58 | `87962f8d07d5a3d1` | `database/migrations/schema_view_as_audit.sql` | `.sql` | ACCEPTED: schema code | Migration DDL/functions, checksum-locked by check-migrations.py; no data rows beyond reference seeds; PII pattern scan clean. |
| 59 | `277d7b60d83aa7db` | `docs/design/UI_TOKENS.md` | `_TOKENS.` | ACCEPTED: design doc | Design-token document; "tokens" means design tokens, not credentials. |
| 60 | `75ea27f4cb90eda6` | `scripts/backup/README.md` | `/backup/` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 61 | `f27e4b8de5acd6cd` | `scripts/backup/offsite-backup.sh` | `/backup/` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 62 | `b0f213e4d9624540` | `scripts/backup/record-run.sh` | `/backup/` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 63 | `d43d6e6bd23b3f17` | `scripts/backup/slip-cleanup.sh` | `/backup/` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 64 | `d4db2498133bca3a` | `scripts/backup/storage-backup.sh` | `/backup/` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 65 | `a9b919a510f7c3c6` | `scripts/check-backup-tables.py` | `-backup-` | ACCEPTED: backup tooling | Backup scripts/workflows (code, not backup data). Credentials come from GitHub secrets, none in file (credential regex clean). |
| 66 | `3c39fb79790173e7` | `tests/db/app-brand-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 67 | `ab5eacdadbb977de` | `tests/db/bank-draft-refresh-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 68 | `f5613bb1cca28b0b` | `tests/db/cashbank-posting-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 69 | `32b435b860e2d8f5` | `tests/db/cashbank-reconcile-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 70 | `367cb3c2d88dec59` | `tests/db/cashbook-ledger-tally-test.sql` | `-ledger-` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 71 | `8b2c74190cb7e0a5` | `tests/db/db-slim-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 72 | `aef98436720693fb` | `tests/db/distribution-posted-lock-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 73 | `a91473f2fd34a869` | `tests/db/distribution-posting-cancel-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 74 | `1b6d37323dab235f` | `tests/db/distribution-posting-correction-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 75 | `3c2c458a6cf1fecb` | `tests/db/group-bi-stub.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 76 | `d9494e63dfaac8d6` | `tests/db/group-bi-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 77 | `7fc71d2510c254b0` | `tests/db/group-pl-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 78 | `cf549aa85c008263` | `tests/db/ic-reconcile-v2-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 79 | `559139c35b3adf20` | `tests/db/party-request-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 80 | `c426b8f9485c403c` | `tests/db/perf-samples-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 81 | `750cf190c8544df4` | `tests/db/reconcile-stub.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 82 | `885dfa044417536e` | `tests/db/sales-entry-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 83 | `ba0765476bbbf442` | `tests/db/sales-phase2-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 84 | `5c23aacb510e199c` | `tests/db/sales-role-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 85 | `6d7f5fd8d3753cc1` | `tests/db/sales-scope-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 86 | `7929fed1e47402bb` | `tests/db/security-hardening-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 87 | `b71f3fcc48b409ab` | `tests/db/supabase-stub.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 88 | `c3069486707135e1` | `tests/db/tally-ledger-balances-test.sql` | `-ledger-` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 89 | `3963d63b3dd74aad` | `tests/db/tally-posting-reliability-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 90 | `c37e51c398ee74e4` | `tests/db/tally-refresh-settle-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 91 | `cb6d95b17fd2ad19` | `tests/db/tally-snapshot-skip-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 92 | `98411030370197f1` | `tests/db/tally-stub.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 93 | `638d6d4a2fec0ddb` | `tests/db/view-as-audit-test.sql` | `.sql` | ACCEPTED: test code | Throw-away database test; phone values are placeholders (last 8 digits all zero) where present. |
| 94 | `374c35abc3dfe8b7` | `tests/fixtures/demo-accounts.json` | `/fixtures/` | ACCEPTED: synthetic fixture | Demo data used by UI tests; PII pattern scan clean (no BD mobile numbers, no external emails, no 13-17 digit numbers). |
| 95 | `d943f2de53b8bc84` | `tests/fixtures/demo-history.json` | `/fixtures/` | ACCEPTED: synthetic fixture | Demo data used by UI tests; PII pattern scan clean (no BD mobile numbers, no external emails, no 13-17 digit numbers). |
| 96 | `d4bb6bc581b1fb81` | `tests/fixtures/demo-inv_seed.json` | `/fixtures/` | ACCEPTED: synthetic fixture | Demo data used by UI tests; PII pattern scan clean (no BD mobile numbers, no external emails, no 13-17 digit numbers). |
| 97 | `3aeb21b1d7df901e` | `tools/perf-staging/load.sql` | `.sql` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 98 | `d6f00b0b9a6126fb` | `tools/perf-staging/reads.sql` | `.sql` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 99 | `785469faa1e28822` | `tools/perf-staging/schema.sql` | `.sql` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 100 | `42e92641b412ad95` | `tools/perf-staging/seed-ledgers.sql` | `.sql` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 101 | `d958a562985cc773` | `tools/perf-staging/writer.sql` | `.sql` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 102 | `512541079f589909` | `tools/tally-bridge/party_ledger.py` | `_ledger.` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |
| 103 | `7c4d6429ee1acc0d` | `tools/tally-bridge/test_party_ledger.py` | `_ledger.` | ACCEPTED: test/tool code | Bridge or perf tool code/test; phone values are placeholders (last 8 digits all zero) where present. |

## C. REVIEW findings added by this pilot's own evidence files (22)

These appear because the pilot committed benchmark run logs (`.log`). Each file holds only timing numbers printed by `tools/perf-browser-bench.py` (route names, milliseconds, PASS/FAIL); checked: credential regex clean, PII pattern scan clean. Disposition: ACCEPTED: benchmark evidence. They were kept under their original extension rather than renamed, so the scanner keeps seeing them.

| # | path_id | Path | Disposition |
|---:|---|---|---|
| C1 | `11f40ee72fb88d39` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-1x-run1.log` | ACCEPTED: benchmark evidence |
| C2 | `35fdf2ceb260912b` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run1.log` | ACCEPTED: benchmark evidence |
| C3 | `4dff4b236597d04f` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run2.log` | ACCEPTED: benchmark evidence |
| C4 | `f5886a9cb1df37dd` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run3.log` | ACCEPTED: benchmark evidence |
| C5 | `96e4955896acdb23` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run4.log` | ACCEPTED: benchmark evidence |
| C6 | `3ed99bb13b2b1ad4` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run5.log` | ACCEPTED: benchmark evidence |
| C7 | `de92a1f4b965b1dd` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run6.log` | ACCEPTED: benchmark evidence |
| C8 | `2b886493584e245a` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-14-direct-4x-run7.log` | ACCEPTED: benchmark evidence |
| C9 | `5bcb0efd45c052fe` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run01.log` | ACCEPTED: benchmark evidence |
| C10 | `f5921fea1b7f834a` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run02.log` | ACCEPTED: benchmark evidence |
| C11 | `64350991b612bcf4` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run03.log` | ACCEPTED: benchmark evidence |
| C12 | `f615cfa10b02220c` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run04.log` | ACCEPTED: benchmark evidence |
| C13 | `33c5342243d90620` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run05.log` | ACCEPTED: benchmark evidence |
| C14 | `6aeb8bd331404b8d` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run06.log` | ACCEPTED: benchmark evidence |
| C15 | `d7798ec2c323e161` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run07.log` | ACCEPTED: benchmark evidence |
| C16 | `58a0b3d934cc0ee3` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run08.log` | ACCEPTED: benchmark evidence |
| C17 | `3ba5637c5bb9ecfc` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run09.log` | ACCEPTED: benchmark evidence |
| C18 | `937a3c558560c5ba` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-controlled-4x-run10.log` | ACCEPTED: benchmark evidence |
| C19 | `5f0ef4f6c5d854c3` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-minimal-env-4x-run1.log` | ACCEPTED: benchmark evidence |
| C20 | `1489b22d931448b7` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-minimal-env-4x-run2.log` | ACCEPTED: benchmark evidence |
| C21 | `02a6e7e49397318c` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-minimal-env-4x-run3.log` | ACCEPTED: benchmark evidence |
| C22 | `154c6948683140aa` | `docs/rar-os/pilot-v3.1.0/evidence/benchmarks/2026-12-15-minimal-env-4x-run4.log` | ACCEPTED: benchmark evidence |
