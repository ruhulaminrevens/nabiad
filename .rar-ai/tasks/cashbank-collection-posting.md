# Task cashbank-collection-posting — Post Distribution collections to Nabiad-Cash & Bank

- State: Review
- Owner: Nabiad project owner. Implementation: Claude (project thread "Post collections to Cash & Bank Tally").
- Repository / target: `ruhulaminrevens/nabiad` / `main`
- Branch: `claude/project-thread-pjasuo`. Base: `e41fb48`.
- Updated UTC: 2026-12-02
- Scope: Bridge 1.7.0 (`cashbank_journal.py`, company checks in `collection_journal.py`), migration `schema_cashbank_collection_posting.sql` (manifest order 40), app v6.224 (Collection Entry C&B chip, delete guard, view-as read-only RPC list).
- Coordination: PR #216 (Profit & Loss thread) holds Bridge 1.6.0, migration order 39 and app v6.223. Merge `main` after #216 and regenerate `update_manifest.json`.
- Owner decisions 2026-12-02 07:07 UTC: start 2026-11-01 (hand entries already in Cash & Bank skipped, missing ones posted); narration `<account> (<bank ledger>).......<party> #<code>`; Cash, bKash, NAGAD never posted to Cash & Bank (Distribution unchanged).
- Acceptance: after the Distribution Journal is verified (older collections: own values), one Journal in Nabiad-Cash & Bank (Dr mapped bank ledger, Cr Nabiad Distribution Ltd., same date/amount, narration `<account>....<party> #<code>`); a confirmed Distribution correction alters the same voucher; a cancel cancels it; each Tally write reserved once and read back; unmapped account goes to review with the reason in the app; nothing happens until `cashbank_enabled` + `cashbank_from_date` (database) and `cashbank_posting_enabled` + `cashbank_account_ledgers` (Bridge config) are set; hand entries found in the Day Book are linked, never doubled or changed.
- Evidence (2026-12-02, Linux container): `tests/db/run.sh` on PostgreSQL 16 PASS (cash & bank file: 89 checks, applied twice); Bridge suite 130 tests OK (9 Windows skips; 22 new); `tests/ui/collection-cashbank-status-test.js` 24/24 (1366 and 390 px); collection delete/edit/cancel-status and view-as UI tests PASS; UI smoke 576 page views 0 problems; version, migration, backup-table and perf-budget checks PASS.
- Rollout (needs owner approval each): merge (= production deploy of v6.224, no behaviour change until the migration); backup then apply the migration in the SQL Editor; install Bridge 1.7.0; add the account map to the Bridge config; stop manual Cash & Bank collection Journals from the switch-on time; set the database switch. Rollback: `cashbank_enabled = false`.
- Not live-tested against TallyPrime yet: first live voucher must be checked by the owner in Tally.
