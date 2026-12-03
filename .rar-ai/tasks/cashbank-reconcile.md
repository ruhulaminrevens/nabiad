# Task cashbank-reconcile — Tally <-> app reconcile for Nabiad-Cash & Bank

- State: Review
- Owner: Nabiad project owner. Implementation: Claude (project thread "Reconcile Cash & Bank Tally with app").
- Repository / target: `ruhulaminrevens/nabiad` / `main`
- Branch: `claude/project-thread-fkijm6`. Base: `f05c402`.
- Updated UTC: 2026-12-02
- Scope: migration `schema_cashbank_reconcile.sql` (manifest order 41), app v6.226 (`src/reconcile.js` Tally Reconcile page, Bank Closing Tally hint). PR #220 (Collection polish) holds v6.225.
- Owner decisions 2026-12-02: reconcile from 01.01.2026; Bank Closing gap days (after 12.11) filled as drafts that staff Save (decision card 17:29 UTC); inter-company mark & link in Cash & Bank.
- Findings (read-only, production, 2026-12-02): app closing = bank statement balance, Tally = book balance, constant offsets per account, daily movement matches on most days; Cash Book Tally vouchers equal the mirror's day totals Jan–Oct, missing from 21.11; same-day + same-amount pairs about 93% for Distribution / ChawkBazar / Savar, about 50% for Niramoy.
- Acceptance: comparison only for Admin/Boss; drafts never overwrite a saved closing or draft; cash sync never changes or doubles a row; inter-company links changed only by the Admin; Excel export on every tab.
- Evidence (2026-12-02, Linux container): `tests/db/cashbank-reconcile-test.sql` 32/32 PASS on PostgreSQL 16 (migration applied twice); UI smoke 608 page views 0 problems; screenshots with synthetic data at 1366 and 390 px; version, migration, backup-table, perf-budget checks PASS.
- Rollout (owner approval each): merge (= deploy v6.226; page says "not set up" until the SQL); apply the migration (makes the two backup tables, starts cron jobs); run the activation SQL from the project files (seeds the map, makes the drafts, first cash sync, first inter-company match).
- Rollback: header of the migration.

## Production (2026-12-02)

- PR #221 merged (v6.226). Migration order 41 and the activation SQL were run by the owner in the SQL Editor at 18:31 UTC.
- Verified: 49 map rows, 18 Bank Closing drafts for staff to Save, Cash Book Tally part equals the mirror on every day 01.01-02.12, 6,989 inter-company auto pairs + 53 suggested, both cron jobs active.
- Open: owner to confirm the unmapped accounts; Niramoy match rate is lower than the other units.

## v6.229 follow-up (2026-12-03): Cash Book ledger list + inter-company map

- Owner asked: Particulars = only Nabiad-Cash & Bank Tally ledgers used with Cash from 01.01.2026 (+ Admin adds/edits/active/disable); inter-company ledgers get a map to the unit company and its own ledger (company name shown small); Cash Book "Ledgers" button -> Cash Ledger page.
- Migration order 43 schema_cashbook_ledger_tally.sql (backup first; old names switched off, not deleted). DB checks: tests/db/cashbook-ledger-tally-test.sql.
