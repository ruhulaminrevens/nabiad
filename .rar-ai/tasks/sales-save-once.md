# Task sales-save-once — no duplicate Sales collection when the slip upload or the network fails

- State: Review
- Owner: Nabiad project owner. Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `77a98e3` (v6.257). Version: 6.258. Branch `claude/project-thread-3qumrc`.
- Updated UTC: 2026-12-08
- Scope: `src/sales-entry.js` (`seSaveOnce`, `seExists`, `seKey`, `seColSave`, `seOrderSave`, `seSlipSave`, Sales collection and order forms, demo API), release notes, tests. No database, Tally, Office approval or stored-data change.
- Problem: (1) the collection was inserted, then the slip uploaded; when the upload failed the form kept no id, so Save again inserted a second Pending collection. (2) The new id was made at send time, so a lost server answer after a successful insert also doubled the collection (and orders). (3) Slip file names used `Date.now()`, so every retry stored another copy.
- Fix: the form makes the new row's id when it opens and keeps it until saved; a retry hits the primary key (23505) and updates the same row. After the insert the form switches to that id; a failed slip shows "collection saved, slip not uploaded" with Retry slip upload for that id only. One file name per picked photo; "already exists" on retry is accepted. Pending bank collections without a slip show "No slip".
- Live check (read-only, 2026-12-08): 1 sales login, 0 sales collections, 0 slips, 0 sales orders, so no duplicates to clean.
- Evidence: `tests/unit/save-once-test.js`, `tests/unit/slip-storage-test.js` (retry path cases), `tests/ui/sales-entry-test.js` (slip fails once, Save answer lost once) pass.
- Not covered (phase 2, needs a migration): a page reload between the lost answer and the retry makes a new id; a server-side `submission_id` + draft restore would cover it. Orphan slip files when a Pending collection is deleted or its photo replaced.
- Rollback: revert the merge commit; no data migration involved.
