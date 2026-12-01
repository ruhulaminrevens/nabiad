# Task integrity-tally-edit-sync — An approved edit of a posted collection updates the same Tally voucher

- State: Review
- Owner: Nabiad project owner (asked for it in the project thread on 2026-12-01: edit must stay available after approval and Tally posting, because party, account or amount can be wrong). Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. App 6.209, Bridge 1.5.0.
- Updated UTC: 2026-12-01
- Scope: new migration `database/migrations/schema_distribution_posting_correction_auto.sql`; `tools/tally-bridge/collection_journal.py` (correction worker, runs after the posting batch and before the cancel batch); `src/collection.js` (Edit for posted rows, before/after review, chips); tests.
- Problem: v6.206 blocked editing a posted collection, because edits did not reach Tally. The owner needs to correct real mistakes after posting.
- Design:
  - Reuses the existing correction approvals (`approve_distribution_posting_correction`, `reserve_distribution_correction_send`, `confirm_distribution_correction_send`) and the Bridge's `run_distribution_correction` (alter by Master ID, read back, confirm only a new Alter ID on the same GUID and Master ID). Until now these ran only from the command line.
  - Database: opt-in switch `automatic_correction_enabled` (default off). `list_distribution_correction_work` offers an approval only while the collection still has exactly the approved values and the queue still has the approved GUID and Alter ID. `report_distribution_correction_review` stores why the Bridge stopped: before the reservation it is retried, after it the approval waits for the Admin. The posting status adds `correction_needed`, `correction_queued`, `correction_pending`, `correction_review`.
  - The same migration shortens the cancel wait from 2 minutes to 10 seconds (owner decision, 2026-12-01).
  - App: Edit is shown for an approved collection whose status is `posted`, `correction_needed` or `correction_queued`; queued, verifying, update in progress or stopped, and cancel states stay locked (checked on click and on save, fail closed). After saving, the Admin sees "In Tally now / New" and authorizes the update, or chooses "Later". A posted collection must keep a party from the list (the Bridge needs its ledger mapping).
- Known limit: after a reserved attempt that Tally did not confirm (`correction_review`), no new approval for the same Tally revision can be sent (one reservation per Alter ID). The Admin checks the voucher in Tally and corrects it by hand there.
- Evidence: `tests/db/run.sh` incl. new `distribution-posting-correction-test.sql` (all checks pass); Bridge suite 104 passed (new `test_distribution_correction_worker.py`, 6 tests); `collection-edit-guard-test.js` 11/11; `collection-tally-cancel-status-test.js` 10/10.
- Activation (each step needs the owner's yes): 1) backup, then apply the migration in the SQL Editor; 2) merge (deploys app 6.209; installed Bridges update to 1.5.0); 3) `update public.distribution_posting_settings set automatic_correction_enabled = true where singleton;` 4) edit one test collection and watch the Tally update.
- Rollback: set `automatic_correction_enabled = false` (approved edits wait; nothing is sent). Code: revert the merge commit.
