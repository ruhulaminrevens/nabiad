# Project checkpoint

- Status: active. The app is live at app.nabiad.com.
- Updated UTC: 2026-12-24 04:20. Facts below were read from this repository, the GitHub API and the public `sw.js` at that time.
- Repository / default branch: `ruhulaminrevens/nabiad` (public) / `main`. Ruleset: pull request and checks `checks` and `ui-smoke` required, no force-push or deletion.
- Observed base: `main` at `1f4dad1` (PR #287). App version 6.278 in source, in the latest release and live.
- Bridge source version: 1.8.3. The manifest records 1.8.2 installed on the Tally PC on 2026-12-21. Whether 1.8.3 is installed was not checked.
- This checkpoint summarises. Newer evidence wins: check `git log`, open pull requests, `CHANGELOG.md` and `.rar-ai/tasks/` before work.

## Recent work on main

| Dates (UTC) | Change | Pull requests |
|---|---|---|
| 12-23 to 12-24 | RAR-AI bot v6.268 to v6.278. `src/rarbot.js` is built from `ruhulaminrevens/RAR-AI` `integrations/bot`; edit it there. The Edge Function `rar-ai-ask` is not deployed by a merge | #276 to #287 |
| 12-21 | Smooth scrolling, party edits that reach Tally, Bridge 1.8.2 and 1.8.3 | #270 to #275 |
| 12-07 to 12-08 | Sales team logins, orders, party requests, slip photos in Storage | #246 to #267 |
| 12-02 to 12-06 | Finance Command Center, Cash & Bank posting and reconcile, security and Tally reliability | #214 to #245 |

## Database

- `database/migration-manifest.json` is the record: 57 files, 25 `applied` with dated evidence, 31 `not-recorded`, 1 `conditional`. `not-recorded` does not mean missing in production.
- The manifest notes for orders 34, 36, 40, 45 and 48 say the owner still has to apply them or that no run is recorded. Check production before relying on either.
- Order 30 (2FA required for Admin and Boss) stays conditional: apply it only after every active Admin and Boss has enrolled, or they are locked out.
- Every production migration needs a manual backup and the owner's explicit approval.

## Decisions in force

See `.rar-ai/DECISIONS.md`. Most often needed: script load order is fixed and the 2FA gate stays in `src/app.js` (D-REPO-02); `tools/tally-bridge/` must not move (D-REPO-03); a merge to `main` deploys production, so every merge needs the owner's approval.

## Tests and evidence

- GitHub Actions on `1f4dad1`: Checks, Pages and Release succeeded.
- Latest scheduled backups: database 2026-12-23 and storage 2026-12-20 (UTC), both workflow runs succeeded. No restore was tested in this task.

## Not verified in this checkpoint

Production database objects and 2FA enrolment, live Tally posting, the installed Bridge version, signed-in workflows, real devices, and the open security findings listed in [the 2026-12-02 checkpoint](checkpoints/2026-12-02.md).

## Pending

- Open pull requests that need an owner decision: #269 (security triage sign-off), drafts #232 to #235, and #13, #14, #17, #94, #95 with no update since November.
- The v3.1.0 pilot (#268) was closed. Its reports are archived in [docs/rar-os/pilot-v3.1.0](../docs/rar-os/pilot-v3.1.0/README.md); its owner decisions are in report 11.
- Several task records still say Review although later releases include their work. Confirm each with its pull request before closing it.
- `not-recorded` migrations: record evidence with a read-only catalog check.

## Production / rollback

- App: revert the merge commit on `main` through a pull request. Pages redeploys automatically. Bump the version so phones drop the cached files.
- Database: the rollback notes are in each migration file's header.

## Next safe action

Verify `main` again, then read the task record and open pull requests for the area you will change.

## Task checkpoint (2026-12-26)

- Bank Branch Master / search fix: `.rar-ai/tasks/bank-branch-master.md`. Base `dd5c303967d1a3d6ed971a4db6703a6062d2fe4b`; PR #304 merged (`dafbcee`, v6.293).
- Boss Reporting Suite & Company ROI polish (v6.294): `.rar-ai/tasks/boss-reporting-suite.md`. Base `dafbcee`; branch `ai/boss-reporting-suite-v6294`. Adds dedicated `Business status` sidebar section (`boss`, `pl`, `roi` [Admin-only], `ratios`, `bflow`, `tbal`, `bsheet`), `src/boss-reports.js`, and Company ROI polish (no card sparklines, untruncated labels, reorganized bottom sections). No database migrations. Local unit tests and scripts passed; CI verification via PR.

