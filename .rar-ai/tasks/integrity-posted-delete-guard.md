# Task integrity-posted-delete-guard — Posted collections cannot be deleted

- State: Review
- Owner: Nabiad project owner. Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `f7d8ce6` (v6.203). Version: 6.204.
- Updated UTC: 2026-12-01
- Scope: `src/collection.js` (Collection Entry delete button and handler). No database, Tally or stored-data change.
- Finding: one verified posting-queue row (a ৳1,000 pilot test collection, verified 2026-11-27) has no collection; the audit log shows an Admin deleted it on 2026-11-28. The status view joins `dist_collections`, so the posting disappeared from every screen and the manual Tally step (which only covers `cancelled`) never showed. The owner is confirming the Tally side.
- Acceptance: the delete button is hidden for a collection in Tally posting; delete re-checks the status and refuses if the collection is in the queue or the status cannot be read; other collections delete as before.
- Evidence: `tests/ui/collection-delete-guard-test.js` (mocked Supabase, 4 scenarios) passes 4/4 on this change and 0/4 on v6.203. `mfa-gate-test.js` 19/19, UI smoke `--quick` 108 page views 0 problems, version and perf budget checks pass.
- Follow-up (needs DB approval): a database trigger that refuses `delete` on `dist_collections` when a queue row exists, so the rule also holds for direct API calls.
- Rollback: revert the merge commit on `main`.
