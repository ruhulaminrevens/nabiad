# Task security-mfa-fail-closed — 2FA start-up check fails closed

- State: Review
- Owner: Nabiad project owner. Implementation: Claude.
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `c7695c6` (v6.202). Version: 6.203.
- Updated UTC: 2026-12-01
- Scope: `src/app.js` (`mfaStoredLevel`, `mfaBlocked`, `mfaCheck`, `mfaGate`, `mfaForceEnroll`, `boot`), `src/audit.js` (`API.mfaLevel`, `mfaNeeded`, `mfaFactor`). No database, Tally or stored-data change.
- Problem: any error while checking 2FA let the app continue and show cached data (`boot` caught and logged it; `mfaGate` continued when the factor list failed; `mfaForceEnroll` continued when setup failed; offline skipped 2FA entirely).
- Acceptance: the app stops on a "Try again / Sign out" screen whenever 2FA cannot be confirmed. Login, code entry, Admin/Boss enrolment, Settings 2FA setup, Admin "reset 2FA" recovery, demo mode and offline use with a session that satisfies 2FA keep working.
- Evidence: `tests/ui/mfa-gate-test.js` (mocked Supabase, 19 scenarios) passes 19/19 on this change. The same test on `c7695c6` fails 11/19, which shows the old fail-open paths. UI smoke test and inventory rate test (demo mode) pass. These are mock tests; a production check with a real authenticator is pending after deploy.
- Rollout: merging deploys v6.203. Before merging, the second active Admin/Boss user without 2FA should be ready to enrol: on the next online start they see the setup screen (as before), and offline they now see "connect to the internet".
- Rollback: revert the merge commit on `main`; the Pages workflow redeploys v6.202 behaviour.
