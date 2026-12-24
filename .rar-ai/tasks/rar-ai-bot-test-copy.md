# Task rar-ai-bot-test-copy — RAR-AI floating bot (v6.268, ready for a live release)
- State: LIVE. Migration applied by the owner 2026-12-23 ~03:55 UTC after backup #67; PR #276 merged as `ba35078` (v6.268). v6.269 (PR #277, hold Send to talk) is live too. v6.270 (PR #278, Cash Book answers) is live as `e51dbd7`. v6.271 (PR #279, 16 facial expressions and a per-user bot colour) is live as `702d958`. v6.272 (PR #280, phone-style chat) is live as `a1b9422`. v6.273 (#281) and v6.274 (#282, built from RAR-AI) are live. v6.275 (branch `ai/rar-ai-bot-glass`): glass header and text box, no ring round the robot; the owner asked on 2026-12-23 to merge and deploy it.
- Repository / target branch: `ruhulaminrevens/nabiad` / `main`
- Task branch / base SHA: `ai/rar-ai-bot-test-copy` / `249b162`
- Scope: `src/rarbot.js`, `loadBot()` in `src/app.js`, `database/migrations/schema_bot_chat.sql` (order 57), tests, CI steps, version 6.268.
- Owner requests (2026-12-23, project thread): build the bot in the Finance test copy; greet each signed-in user by name; act as each person's own assistant; never mix two people's chats; then "make it ready for deploy to the live site". Ready is not released: the migration and the merge each still need the owner's go-ahead.

## Behaviour
- Admin, Boss and Staff get the bot after sign-in. The file is not requested on the login page, for a sales login or in "view as user".
- Live chats are kept in `bot_messages`, readable only by their owner (row-level security, tested), not on the device. Without the table the bot does not show.
- Rule-based answers from data the app already reads with the user's own access. No AI model is connected. Unknown questions get an honest "I cannot answer that yet".
- The only write is a reminder for the user, after a press on Approve. Voice or typed "approve" does nothing.
- Voice typing uses the browser's speech service, which may send the audio to the browser maker; the voice panel says so.

## Release (each step after the owner's approval)
1. SQL Editor: `select make_backup('manual');`
2. SQL Editor: run `database/migrations/schema_bot_chat.sql`. The live app does not change yet.
3. Merge PR #276. This publishes v6.268 to app.nabiad.com.
4. Check: sign in as Admin and as one staff user on the same PC; each sees only their own chat. Try voice on a real phone in Chrome.
5. Record the date in `database/migration-manifest.json`.

Turn off quickly, chats kept: `revoke select on public.bot_messages from authenticated;` (the bot is gone after a page reload). Full rollback: revert the merge; the table can stay.

## Not done
- The real RAR-AI model: needs a server-side entry in this app's backend and a paid model, because finance data must not go to free models.
- Sales logins.
- Not tested: the production database and site, a real phone, a real microphone, a real Bangla voice.

## Tests (2026-12-23, local, Chromium)
- `tests/ui/rarbot-test.js` (demo), `tests/ui/rarbot-live-test.js` (mocked Supabase), `tests/db/run.sh` (Postgres 16, includes `bot-chat-test.sql`), `ui-smoke-test.js`, `ui-audit-test.js`, `view-as-test.js`, `mfa-gate-test.js`, `sales-role-test.js`, `nav-cache-test.js`, `security-outbox-test.js`: PASS
- `check-version`, `check-perf-budget`, `check-migrations`, `check-backup-tables`, `build-pages.sh`: PASS
