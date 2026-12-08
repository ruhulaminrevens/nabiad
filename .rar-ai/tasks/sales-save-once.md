# Task sales-save-once — no duplicate Sales collection when the slip upload or the network fails

- State: v6.258 merged (PR #262, 2026-12-08). Phase 2 v6.259 in Review.
- Owner: Nabiad project owner. Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `77a98e3` (v6.257). Version: 6.258. Branch `claude/project-thread-3qumrc`.
- Updated UTC: 2026-12-08
- Scope: `src/sales-entry.js` (`seSaveOnce`, `seExists`, `seKey`, `seColSave`, `seOrderSave`, `seSlipSave`, Sales collection and order forms, demo API), release notes, tests. No database, Tally, Office approval or stored-data change.
- Problem: (1) the collection was inserted, then the slip uploaded; when the upload failed the form kept no id, so Save again inserted a second Pending collection. (2) The new id was made at send time, so a lost server answer after a successful insert also doubled the collection (and orders). (3) Slip file names used `Date.now()`, so every retry stored another copy.
- Fix: the form makes the new row's id when it opens and keeps it until saved; a retry hits the primary key (23505) and updates the same row. After the insert the form switches to that id; a failed slip shows "collection saved, slip not uploaded" with Retry slip upload for that id only. One file name per picked photo; "already exists" on retry is accepted. Pending bank collections without a slip show "No slip".
- Live check (read-only, 2026-12-08): 1 sales login, 0 sales collections, 0 slips, 0 sales orders, so no duplicates to clean.
- Evidence: `tests/unit/save-once-test.js`, `tests/unit/slip-storage-test.js` (retry path cases), `tests/ui/sales-entry-test.js` (slip fails once, Save answer lost once) pass.
- Rollback: revert the merge commit; no data migration involved.

## Phase 2 (v6.259)
- Send-draft (`seDraft`, localStorage per login, cleared on sign-out/Clear/success) for Sales orders and collections: after a reload the form returns with the same id; already-saved entries are not restored; saved-without-slip opens Retry slip.
- The client id is the submission id (primary key refuses duplicates), so no `submission_id` column/migration was needed.
- `scripts/backup/slip-cleanup.sh` in `offsite-storage-backup.yml` after the encrypted upload: deletes slip files no row uses, older than 2 days, max 200, `continue-on-error`.
- Evidence: `tests/ui/sales-entry-test.js` (reload after lost answer / unsent save, orders and collections), `tests/unit/slip-cleanup-test.sh` (fake S3/DB) pass.
