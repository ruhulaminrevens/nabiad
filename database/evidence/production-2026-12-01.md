# Production migration evidence, 2026-12-01

- Database: Supabase project `mtzxcwuojiajsanearsz` (production, named in `config.js`).
- Repository: `main` at `c7695c6`. All 30 files are byte-identical to the files at the repository root before R1 (`ca4f3e7`): every git blob matches, and no commit has touched `database/migrations/` since R1 (#179).
- Method: read-only catalog queries (`catalog.sql`, plus a direct check of the 27 columns added by `alter table`), compared with `scripts/migration-evidence.py`. No migration was run and nothing was written.
- Supabase migration history lists 12 entries (2026-11-23 to 2026-11-29). Most repository files were applied by hand in the SQL Editor, so they are not in that history.

## Result

| File | Status | Tables | Columns | Policies | Functions | Latest bodies match |
| --- | --- | --- | --- | --- | --- | --- |
| schema.sql | not-recorded | 7/7 | 0/0 | 19/19 | 2/2 | 1/1 |
| schema_v2.sql | not-recorded | 3/3 | 1/1 | 9/9 | 2/2 | 0/0 |
| schema_v3.sql | not-recorded | 2/2 | 1/1 | 5/5 | 3/3 | 1/1 |
| schema_v4.sql | not-recorded | 0/0 | 0/0 | 0/0 | 3/3 | 3/3 |
| schema_v5.sql | not-recorded | 0/0 | 4/4 | 0/0 | 0/0 | 0/0 |
| schema_v6.sql | not-recorded | 19/19 | 7/7 | 52/52 | 28/28 | 24/24 |
| schema_module_access.sql | not-recorded | 0/0 | 1/1 | 4/4 | 6/6 | 6/6 |
| schema_cashbook_workflow.sql | not-recorded | 0/0 | 0/0 | 0/0 | 1/1 | 0/0 |
| schema_cashbook_cancel.sql | not-recorded | 0/0 | 0/0 | 0/0 | 1/1 | 1/1 |
| schema_cash_tally.sql | not-recorded | 1/1 | 0/0 | 1/1 | 1/1 | 1/1 |
| schema_cash_tally_report_ledger.sql | not-recorded | 0/0 | 1/1 | 0/0 | 0/0 | 0/0 |
| schema_cashbook_tally_edits.sql | not-recorded | 0/0 | 1/1 | 0/0 | 1/1 | 1/1 |
| schema_cash_group_names.sql | not-recorded | 1/1 | 0/0 | 3/3 | 0/0 | 0/0 |
| schema_cash_ledger_created_at.sql | not-recorded | 0/0 | 1/1 | 0/0 | 0/0 | 0/0 |
| schema_cheque_edit_window.sql | not-recorded | 0/0 | 0/0 | 1/1 | 0/0 | 0/0 |
| schema_cheque_verification.sql | not-recorded | 1/1 | 0/0 | 1/1 | 2/2 | 2/2 |
| schema_books_staff_insert.sql | not-recorded | 0/0 | 0/0 | 1/1 | 0/0 | 0/0 |
| schema_offsite_backup_runs.sql | not-recorded | 1/1 | 0/0 | 1/1 | 0/0 | 0/0 |
| schema_admin_restore.sql | not-recorded | 0/0 | 0/0 | 0/0 | 6/6 | 6/6 |
| schema_tally_bridge.sql | not-recorded | 4/4 | 0/0 | 1/1 | 1/1 | 1/1 |
| schema_tally_dashboard.sql | applied | 0/0 | 0/0 | 0/0 | 1/1 | 1/1 |
| schema_tally_dashboard_v2.sql | not-recorded | 0/0 | 0/0 | 0/0 | 8/8 | 3/3 |
| schema_tally_explorer.sql | not-recorded | 0/0 | 0/0 | 0/0 | 2/2 | 1/1 |
| schema_tally_explorer_ledger.sql | not-recorded | 0/0 | 0/0 | 0/0 | 2/2 | 2/2 |
| schema_tally_perf_v3.sql | applied | 1/1 | 0/0 | 0/0 | 5/5 | 5/5 |
| schema_tally_perf_v4.sql | applied | 2/2 | 0/0 | 0/0 | 8/8 | 8/8 |
| schema_distribution_posting_queue.sql | not-recorded | 3/3 | 7/7 | 0/0 | 12/12 | 8/8 |
| schema_distribution_posting_automatic.sql | not-recorded | 0/0 | 1/1 | 0/0 | 4/4 | 4/4 |
| schema_distribution_posting_review.sql | not-recorded | 0/0 | 2/2 | 0/0 | 2/2 | 2/2 |
| schema_mfa_required_admin.sql | conditional | 0/0 | 0/0 | 0/0 | 1/1 | 0/1 |

"Latest bodies match" counts the functions whose last definition in run order is in that file, and how many have the same body in production (whitespace ignored). 81 of 82 such functions match. The one that differs is `my_role()` from `schema_mfa_required_admin.sql`: production runs the `schema_v6.sql` version (body hash matches), which confirms the conditional file has not been applied.

The dynamic `module_insert` and `module_update` policies from `schema_module_access.sql` (created with `format()` on each module table) are present (module_insert on 10 tables, module_update on 9). The 5 storage policies from `schema_v2.sql` and `schema_module_access.sql` are present on `storage.objects`.

## Conclusion

Every non-conditional migration's objects exist in production, and production runs the latest repository version of every function. The repository and production schema agree. The `not-recorded` status stays, because this check cannot show when each file was applied.

## Not covered

Indexes, triggers, grants, column types and constraints were not compared. Table data was not read.
