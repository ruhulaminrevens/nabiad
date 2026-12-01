# Task integrity-tally-cancel-sync — Cancelling a posted collection also cancels its Tally voucher

- State: Review
- Owner: Nabiad project owner (approved the feature in the project thread on 2026-12-01). Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `23d12de` (v6.204). App 6.205, Bridge 1.4.0.
- Updated UTC: 2026-12-01
- Scope: new migration `database/migrations/schema_distribution_posting_cancel.sql`; `tools/tally-bridge/collection_journal.py` (cancel worker, runs after the posting batch); `src/collection.js` (status chips); tests.
- Problem: cancelling a posted collection in Nabiad left its Journal active in Tally until someone cancelled it by hand, so Tally and Nabiad totals differed.
- Design:
  - Database: opt-in switch `automatic_cancel_enabled` (default off). The Bridge is offered a cancelled, posted collection only 2 minutes after the last change, reserves the cancel once, confirms it only with the posted GUID, and reports a reason when it stops. A failure before the reservation is retried; after it, the Admin decides. A collection whose voucher cancel is reserved or done (or marked complete by hand) cannot be approved again.
  - Bridge: reads the voucher from the Day Book by GUID and checks number, Master ID and narration code. If Tally already shows it cancelled it only records that. Otherwise reserve, send `ACTION="Cancel"` by Master ID, require one changed voucher in the response, read back, and record only when Tally shows it cancelled. Never resends an unconfirmed attempt. If the database part is missing, posting continues unaffected.
  - App: chips "Cancel queued", "Verifying cancel", "Cancelled", and "Action needed" with the reason. "Mark Tally action complete" stays available.
- Not verified yet: the exact Tally response to an XML Cancel on the live TallyPrime. The read-back check is the safeguard: if Tally answers differently, the collection goes to "Action needed" and nothing is retried. Pilot on one collection before relying on it.
- Evidence: `tests/db/run.sh` (throw-away Postgres, runs in CI) all checks pass; Bridge unit tests (new `test_distribution_cancel.py`, 12 tests) and the full Bridge suite pass; `collection-tally-cancel-status-test.js` 6/6 (2/6 on v6.204); delete guard 4/4, mfa gate 19/19, UI smoke `--quick` 108 page views 0 problems, version, migration and perf checks pass.
- Activation (each step needs the owner's yes): 1) merge (deploys app 6.205; installed Bridges update to 1.4.0, which does nothing until step 3); 2) backup, then apply the migration; 3) set `automatic_cancel_enabled = true`; 4) watch the first cancel.
- Rollback: set `automatic_cancel_enabled = false` (stops new cancels; audit columns stay). Code: revert the merge commit.
- 2026-12-01 live: merged (#195), migration applied by the owner in the SQL Editor, switch on 07:32 UTC. First live cancel (a ৳20 test) was reserved and sent 2 minutes after Cancel; Tally answered within 0.4 s in a form the Bridge did not accept, so it stopped with "Action needed" (as designed) and the owner finished by hand. Bridge 1.4.1 puts Tally's answer (counts, error text) in the review reason so the next test shows the cause.

## 2026-12-01 Bridge 1.4.2: live cancel fix

Bridge 1.4.1 showed Tally's answer to the cancel request: status=1, every count 0,
LINEERROR "Cannot process 'empty' object: VOUCHER". Tally refuses a VOUCHER element
with no children. The request now carries the voucher's current narration, unchanged,
as in Tally's own cancel sample. Lookup (TAGNAME "Master ID"), read-back by GUID and the
reserve-once rule are unchanged, so a wrong or unconfirmed cancel still stops for review.
