# Project checkpoint

- Status: **Final Integration & Acceptance complete** on consolidated branch `ai/final-integration-acceptance` integrating Draft PRs #232, #233, and #234 off verified `main` baseline `65328a3`. **Production release authorization: FALSE** (awaiting independent review and owner approval). Zero production DB mutations, zero real Tally postings, zero deployments/merges to `main`, version `6.233` preserved.
- Updated UTC: 2026-12-06 08:10
- Repository / default branch: `ruhulaminrevens/nabiad` / `main` (public repository; ruleset `protect-main`: PR + checks required, no force-push).
- Verified baseline: `main` at `65328a3906b9dacd84cf0691600b9e4b7d0ffd7c` (`sw.js` VERSION `6.233`, 45 migrations in `database/migration-manifest.json`).
- Consolidated Integration Branch (`ai/final-integration-acceptance`) integrating all 3 Draft PRs (see `.rar-ai/tasks/mission-2026-12-full-engineering.md`):
  - **PR #232 (`ai/sec-perf-pwa-hardening`, `e8800e4`)** — Phases E, F, H: Strict CSP (`src/boot-theme.js` + early reduced-motion hydration, no `'unsafe-inline'`), avatar allowlist, XSS print/table escaping, logout & cross-tab storage wipe, Web Locks per-user Outbox atomicity, single-flight cache dedup, `fetchPaged` pagination, stale-render & listener/observer leak fixes, immutable vendor SW cache, staged **Order 46** `schema_security_hardening_v1.sql` (`not-recorded`).
  - **PR #233 (`ai/tally-sync-reliability`, `3048934`)** — Phase G: `TallyDown(OSError)`, `fetch_ledgers` XML validation, `DistributionPostingPoller` exponential backoff + jitter + 5-failure circuit breaker, import/Day Book diagnostics, context-managed file handles, scoped `_RELOGIN`, CLI `POSTING_LOCK`, `<3`-voucher company guard, staged **Order 47** `schema_tally_posting_reliability_v1.sql` (`not-recorded`, G-02/G-04/G-05/G-06).
  - **PR #234 (`ai/ui-ux-pulsoicon-command-center`, `c3f2419`)** — Phases B, C, D, I, J: Original PulsoIcon WAAPI system (70 pinned upstream icons @ `b13f966`, verbatim `assets/pulsoicon/LICENSE` SHA `19c35a748caeda0ab5092ae08501e9ec008612a0`, 10.9 KB gz, F-10 fixed), WCAG AA token contrast & dark-mode fixes (`desk.lowContrast` 118→20, `noName` 23→0), Settings Reduce Motion toggle, Admin-only Engineering Command Center (`#/admin?tab=eng`, `LIVE TELEMETRY` vs `VERIFIED SNAPSHOT`, Security-tab SVG sizing & badge wrapping fixed).
- Integration Verification (all PASS on `ai/final-integration-acceptance`): 16 JS syntax + shell syntax + 24 unit tests (`fetch-paged` 9/9, `perf-samples` 9/9, `security-outbox` 6/6) + `check-version` (`6.233`) + `check-backup-tables` + `check-migrations` (47/47 SHA-256) + `check-perf-budget` (all 16 assets under budget) + `build-pages.sh` (45 files, 18M) + 151 Tally Bridge tests + `tests/db/run.sh` (`db1`–`db8`) + combined Order 46+47 co-application & 2-session `FOR UPDATE` reservation lock (`session1=t`, `session2=f`) + live SW offline precache (`nabiad-v6.233`, 26 assets, `ready=true`, 0 CSP violations, 0 page errors) + `ui-audit-test.js` (0 regressions) + 10/10 Playwright flow suites + full 24-combo `ui-smoke-test.js --jobs 4` (**608 page views, 0 problems**).
- Five legacy open PRs (#13, #14, #17, #94, #95) remain untouched.
- Previous checkpoint (2026-12-02 04:30, `c0c9dcc`, v6.209) preserved below for history.

---

## Previous checkpoint (2026-12-02 04:30, baseline `c0c9dcc`, v6.209)

- Status: Modernization finished (R1–R6, S1, S2). Hardening merged (MFA fail-closed, branch protection, migration checksums, Tally cancel/edit sync). Enterprise programme Milestone 1 (performance) started 2026-12-01.
- Updated UTC: 2026-12-02 04:30
- Milestone 2 (UI/UX + BI): U1–U3 merged (v6.214–v6.218). Finance Command Center in PR #214 (v6.219–v6.221, not merged); see `tasks/cc-finance-command-center.md`, decisions D-M2-01 and D-CC-01.
- Repository / default branch: `ruhulaminrevens/nabiad` / `main` (public repository; ruleset `protect-main`: PR + checks `checks` and `ui-smoke` required, no force-push).
- Verified baseline: `main` at `c0c9dcc` (PR #202). App `sw.js` VERSION `6.209`; Bridge source `APP_VERSION 1.5.0`. The version installed on the Bridge PC is not verified from here.
- Production database: Supabase project `mtzxcwuojiajsanearsz` (Tokyo). Migrations 31 and 32 (posting cancel, posting correction) were applied by the owner on 2026-12-01 and both switches are on; their manifest record is updated by PR #203.
- Open PRs from other tasks: #199 (Admin view as user), #203 (database lock for posted collections). Both need owner approval and SQL steps.
- Current objective: Milestone 1, Maximum Performance Engineering. Baseline and backlog: `docs/performance/PERF_PLAN.md` (update 2026-12-01). First task: `tasks/perf-m1-tally-refresh-skip.md`.

## Earlier checkpoint (2026-12-01 05:00, baseline `c7695c6`, v6.202)

The sections below are the earlier checkpoint. Where they disagree with the lines above, the lines above win (for example: MFA fail-closed is merged as v6.203, branch protection is on).

## Merged work (verified with the GitHub API, 2026-12-01)

| PR | Merged (UTC date) | Commit | Change |
|---|---|---|---|
| #179 | 2026-11-30 | 35ba777 | R1: SQL migrations moved to `database/` with a run-order manifest |
| #180 | 2026-11-30 | 707ebf8 | R2: `docs/` split into guides, design and performance |
| #181 | 2026-11-30 | 5645c8e | R3: browser tests and demo fixtures moved to `tests/` |
| #182 | 2026-11-30 | a3aa0eb | R4: app icons moved to `assets/icons/` (v6.197) |
| #183 | 2026-11-30 | 29b85a3 | R5: app code moved to `src/` (v6.198) |
| #184 | 2026-12-01 | fdce84c | S1: `.env` ignored; project registered with RAR AI Project OS |
| #185 | 2026-12-01 | b10da35 | R6a: Distribution Collection split from `app.js` (v6.199) |
| #186 | 2026-12-01 | 37af3ee | R6b: Cash pages split (v6.200) |
| #187 | 2026-12-01 | ed860ab | R6c: Bank and Cheque reports split (v6.201) |
| #188 | 2026-12-01 | cbe6f99 | R6d: Audit and Security split (v6.202) |
| #189 | 2026-12-01 | 2af6ac0 | R6 closed, R7 cancelled (D-REPO-02, D-REPO-03) |
| #190 | 2026-12-01 | ad06b04 | S2: Pages publishes only the app's files (workflow `pages.yml`) |
| #191 | 2026-12-01 | c7695c6 | S2 marked done after the owner switched Pages to Actions |

Task records: `.rar-ai/tasks/repo-structure-r1.md` … `repo-structure-r6d.md` and `repo-structure-s2.md`. Decisions: D-REPO-01, D-REPO-02 and D-REPO-03 in `.rar-ai/DECISIONS.md`.

## Decisions in force

- D-REPO-01: progressive, behaviour-preserving relocation. One focused change per PR.
- D-REPO-02: R6 stopped after four splits. The 2FA gate and lock screen stay in `src/app.js`. Script load order in `index.html` is fixed.
- D-REPO-03: R7 cancelled. The Bridge stays in `tools/tally-bridge/`.
- Merging to `main` deploys production (Pages workflow runs on every push to `main` when the `PAGES_DEPLOY` variable is set). Every merge needs the owner's approval.
- Database migrations, Tally posting, Pages settings, branch protection and repository visibility each need separate owner approval.

## Tests and evidence (what was actually run)

- CI on `c7695c6`: workflows "Checks" and "Pages" both succeeded (2026-12-01 04:20 UTC, GitHub Actions API).
- Live site: the owner confirmed app.nabiad.com loads after the S2 switch. The container cannot reach app.nabiad.com, so the live service worker version was not read from here.
- Local, during R4–R6 (mock data, Chromium): `tests/ui/ui-smoke-test.js` (576 page views), `tests/ui/inventory-rate-test.js`, an old-to-new service worker upgrade check, and a load-order dependency check. These are mock tests, not staging or production tests.
- RAR doctor (RAR AI Project OS 2.1.0, 2026-12-01): 79/100, grade B. Warnings: task branch name, `ENGINEERING_FRAMEWORK.md` missing, template sync (5 conflicts, 1 create), no validation checks configured, validation never run, secret scan has review items.
- RAR scan (2026-12-01): high = 0, review = 36. All 36 are file-name matches (SQL and design files), not secret values.
- Full-history secret search (`git log -p`): only the public Supabase publishable key and base64 data from bundled wasm. No private keys or service-role keys found.
- Production read-only checks (Supabase, 2026-12-01): `my_role()` matches `database/migrations/schema_v6.sql`. 2 active admin/boss users, 1 with verified 2FA. 5 active users, 1 with 2FA. Supabase's own migration history lists 12 entries; most repository SQL files were applied by hand. A catalog check found every object of the 29 non-conditional files present and 81 of 82 latest function bodies identical to the repository (the one difference is the unapplied conditional `my_role()`); see `database/evidence/production-2026-12-01.md`. All 30 files are byte-identical to the pre-R1 files.
- Supabase security advisor (2026-12-01): 15 tables with RLS and no policy (backups and internal tables, deny-all by default), 55 SECURITY DEFINER functions callable by signed-in users (expected design, each checks `my_role()` inside; needs a review pass), leaked-password protection disabled.

Not verified yet: authenticated production workflows, Android offline behaviour on a real device, the Bridge version on the Bridge PC, Tally posting in production, financial reconciliation against Tally.

## Security findings (open)

1. MFA fail-open in the browser (`src/app.js` `boot()`, `mfaGate()`, `mfaForceEnroll()`, `src/audit.js` `mfaNeeded()`): errors let the app continue. The server already blocks aal1 sessions for users who have a factor, so the main impact is showing cached data. A fail-closed fix is being prepared for review.
2. Server-side 2FA for admin/boss (`database/migrations/schema_mfa_required_admin.sql`, status conditional): blocked until the second admin/boss user enrols. Applying it now would lock that user out.
3. `history.enc`: AES-GCM encrypted, but the key in `app_secrets` is readable by every active role (`p_sec_read`). Owner decision needed: restrict to admin, or stop publishing `history.enc` if the one-time import is finished.
4. Repository is public and `main` has no protection. Changing either needs owner approval.
5. Leaked-password protection is off in Supabase Auth (owner setting).

## Pending / next safe actions

- Review and merge the MFA fail-closed PR (Task 2).
- Migration checksums and production evidence: added with this checkpoint (`scripts/check-migrations.py` in CI, `database/evidence/`). Do not apply migrations.
- Owner decisions on items 2–5 above.
- `dist-fast-posting`: Bridge Windows installer build and live Tally acceptance still pending (see `tasks/dist-fast-posting.md`).
- Five stale open PRs (#13, #14, #17, #94, #95, last updated 2026-11-20 to 2026-11-23) should be reviewed and closed by the owner.

## Production / rollback

- Rollback of an app release: revert the merge commit on `main` (a new commit, no force-push). The Pages workflow redeploys automatically.
- Rollback of the Pages switch: set Pages source back to "Deploy from a branch" and unset `PAGES_DEPLOY` (see `docs/guides/pages-deploy.md`).
- No database change was made during modernization or this checkpoint.

## Handoff

Read `AGENTS.md`, `.rar-ai/PROTOCOL.md`, `.rar-ai/DECISIONS.md` and this file before starting. Verify `main` again; this checkpoint is evidence only for `c7695c6`.

---

## Historical record (superseded)

Everything below was recorded before 2026-11-28 and is kept for history. Where it conflicts with the sections above, the sections above win. The setup branch `ai/setup-rar-os` and the commits named below are no longer the current baseline.

### Setup checkpoint (2026-11-27)

- Status: Setup documentation updated locally
- Updated UTC: 2026-11-27 16:16
- Repository / default branch: `ruhulaminrevens/nabiad` / `main`
- Task / owner / scope: RAR AI Project OS setup. Project owner approved updating the brief and checkpoint.
- Work branch: `ai/setup-rar-os`. PR and issue status unverified.
- Observed base SHA: `13d0a772cbdc8d4bed493512f2d550869a2138b6`
- Observed setup HEAD before documentation edits: `aafd00f3294b36cd9d5a6df5b8796adb29164c01`
- Remote refs: `git ls-remote` confirmed both branch tips at the commits above.
- Local status: Two documentation edits and existing untracked `Nabiad.txt`.
- Current objective: Record agreed posting rules and prepare a scoped Distribution collection pilot.

### Completed / verified

- Read the repository instructions, application source and CI definitions. The current Bridge reads TallyPrime data into Supabase.
- Matched three existing Nabiad collections dated 16 November 2026 (BDT 500,000 total) to three separate Distribution Journal vouchers in the supplied screenshots. The Distribution intercompany ledger shows the debit side. The owner confirmed the corresponding party-ledger credit and the manual process for the separate Cash & Bank company.
- The owner confirmed first-send approval, permission for subsequent updates, manual cancellation handling, and a completion marker in Nabiad.

### Pending / dependencies

- Check open issues and PRs for overlap. Agree the pilot owner, task branch and isolated Tally test company.
- Verify exact Tally company and ledger mappings, the collection-to-party mapping, and how to persist and retrieve a unique voucher reference. Confirm which roles can approve changes and record manual completion.
- Design handling for an uncertain response, historical approved collections and vouchers already entered manually. Verify that existing collections cannot be sent as new postings during rollout.
- Confirm the separate requirements for later Cash Book and inventory delivery automation.

### Tests and evidence

Application tests and live posting tests were not run during documentation setup. Evidence so far is repository inspection, Git ref verification, the supplied screenshots and owner confirmation. Record pilot test commands, environment, UTC time, and results when available.

### Production / rollback

Live version, current backup health, and rollback evidence remain unverified. Posting implementation, migration and deployment await separate approval.

### Next safe action

Review these documents, then agree an isolated test-company pilot for one Distribution bank deposit. Check preview, approval, duplicate prevention, authorized correction and manual cancellation completion before considering rollout.

### Handoff

Local documentation edits await review. The remote branch verification above applies to the setup commit that existed before these edits.

### Distribution posting pilot

Local task branch: `ai/distribution-tally-posting`, based on setup commit `b5b5051`.
The local Journal preparation code checks approval, rollout eligibility, company,
ledger mappings, and amount. Its fourteen focused tests pass, including repeat sends, lost replies, and duplicate or conflicting Tally references. The wider Windows Bridge
suite ran 71 tests with seven skipped, one failure in the updater test, and one
error in the encrypted secret test. No posting was attempted.

The owner confirmed there is no separate Tally test company and selected Nabiad Distribution Ltd. as the target. The posting guard was tested with a mock transport and an in-memory reservation. The opt-in approval queue and persistent send reservation are drafted in schema_distribution_posting_queue.sql. The import sender and strict response checks are implemented and tested with mocked replies. Company-scoped Day Book lookup now validates the exact reference, date, voucher type, active state, and ledger amounts against mock replies. Verified lookup now returns the Tally GUID and voucher number. The SQL draft can save those identifiers after a send reservation. The pilot processor runs lookup, reservation, send, verification and the status-save callback for one explicitly enabled reference. The Collection Entry admin view reads the pilot status and voucher number via an admin-only status RPC. Local JavaScript syntax and rendering checks passed. The pilot caller uses the existing Bridge login and RPCs scoped to one selected Bridge account and collection. The separate pilot command requires explicit live confirmation, one collection UUID, and a mapped party ledger. Its help and refusal without confirmation were verified locally. The SQL draft ran twice in an isolated PGlite PostgreSQL instance with synthetic records and simulated roles. Disabled defaults, historical exclusion, Bridge account scoping, stale snapshot rejection, one send reservation, and idempotent verification passed. The Admin Collection Entry view passed a Chromium browser check with synthetic records and a mocked status API. It showed the verified voucher number and verification-pending state, with no Tally label on a historical row. For posted collections cancelled in Nabiad, admins can record manual Tally completion. PostgreSQL tests verified admin-only, idempotent completion and the audit actor. The browser showed the manual-pending button. Correction preview and approval validation now require the original Tally identity and unchanged alteration revision. Correction approvals persist the previous and approved values, Tally revision, approval actor and timestamp. Isolated PostgreSQL checks passed for role access, stale previews, repeated approval, and recorded values. The Admin correction preview and approval button passed a Chromium flow with a mocked approval API. The preview RPC passed isolated PostgreSQL scoping and snapshot checks. The correction transport builds an Alter request targeting the original Tally Master ID and checks that the same voucher returns with a changed revision. Mock transport tests passed. The queue persists the verified Master ID and provides one atomic correction reservation per Tally revision. Isolated PostgreSQL checks passed. The pilot command can load an approved correction, reserve its send, and store the verified revision. A mock test recovered a reserved correction by reading Tally without resending. The updated SQL installed twice in isolated PostgreSQL. Release candidate 6.182 includes the deployed Collection Edit fix from PR #167. The combined browser test passed for editing an approved collection and approving a Tally correction. Live validation remains pending. Production activation is still pending.

Next: verify the target company and ledger mappings with read-only access. Ask the owner to approve the exact first live voucher before any production posting.

### Fast Distribution posting

Bridge 1.3.1 candidate checks the approved Distribution queue independently of mirror runs.
See [task dist-fast-posting](tasks/dist-fast-posting.md) for validation and rollout status.
