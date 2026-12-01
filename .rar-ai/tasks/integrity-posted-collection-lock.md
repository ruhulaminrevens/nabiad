# Task integrity-posted-collection-lock — The database locks collections that are in Tally posting

- State: Review
- Owner: Nabiad project owner (asked to finish the remaining hardening work on 2026-12-01). Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `c0c9dcc` (v6.209, Bridge 1.5.0). No app or Bridge version change.
- Updated UTC: 2026-12-01
- Scope: new migration `database/migrations/schema_distribution_posted_lock.sql` (order 33); `tests/db/distribution-posted-lock-test.sql` and `tests/db/run.sh`; `database/migration-manifest.json` (31 and 32 recorded as applied on 2026-12-01, 33 added).
- Problem: only the app stopped delete and silent changes of a collection that is in Tally posting (follow-up of `integrity-posted-delete-guard`). A direct API call, or a future app bug, could still delete a posted collection or move it back to Pending, where the Tally voucher no longer matches Nabiad.
- Design: one `before update or delete` trigger on `dist_collections`, active only when the collection has a row in `distribution_posting_queue`:
  - Delete only when the collection is cancelled and the Tally voucher is cancelled or the manual step is complete (same rule as the app, v6.204 and v6.207).
  - An approved collection cannot go back to Pending or Hold; Cancel is the way out.
  - Date, party, amount and account change only on the Edit -> Tally path: voucher posted and verified, collection stays approved, Admin, party from the list, and no reserved Tally update for the current revision (`correction_pending` / `correction_review`).
  - Other columns, Cancel, undo of Cancel within the wait, all Bridge functions and backup restore (insert only) are unchanged.
  - Owner maintenance: `set local nabiad.allow_posted_change = 'on'` works only in a direct database session (no `request.jwt.claims`), never through the API.
- Acceptance: `tests/db/run.sh` passes with the lock applied before the cancel and correction checks (both flows still work), and the new file checks every rule; without the lock the new file fails at the first rule.
- Evidence (2026-12-01, local PostgreSQL 16): `tests/db/run.sh` 88 checks PASS (32 new). Negative run without the lock: FAIL at "queued: delete refused". `check-migrations.py` and `check-backup-tables.py` pass.
- Applied: by the owner in the SQL Editor 2026-12-01 13:09 UTC; verified read-only (trigger enabled, body matches the file, not callable by users).
- Activation (owner): backup (`select make_backup('manual');`), then run the file in the Supabase SQL Editor. Merge is a records-only deploy (no app change).
- Rollback: `drop trigger if exists guard_distribution_posted_collection on public.dist_collections;`
