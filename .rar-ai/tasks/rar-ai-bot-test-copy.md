# Task rar-ai-bot-test-copy — RAR-AI floating bot in the demo (test) copy
- State: REVIEW (draft PR; do not merge without the owner's approval, because a merge to `main` publishes the site)
- Repository / target branch: `ruhulaminrevens/nabiad` / `main`
- Task branch / base SHA: `ai/rar-ai-bot-test-copy` / `249b162`
- Scope: `src/rarbot.js` (new), two lines at the end of `src/app.js`, `tests/ui/rarbot-test.js` (new), one CI step, one size budget. No database, Bridge, config or version change.
- Owner approval (2026-12-23, project thread): build the bot in the Finance test copy with demo data; the live app must not change. Later the same day: greet each signed-in user by name, act as each person's own assistant, and never mix two people's chats.

## Behaviour
- Loaded only when `DEMO` is true, so the live app never downloads the file.
- Draggable robot; click opens a small chat beside it; minimising the chat starts voice mode; voice lines are written into the chat.
- Rule-based answers from the app's own data (bank closing, cheques, collections, reminders, alerts, the open page). No AI model and no RAR-AI server is connected. Unknown questions get an honest "I cannot answer that yet".
- The only write is a reminder for the user, after a press on Approve. Voice or typed "approve" does nothing.
- Per user: greeting by name, a role-based brief, and a chat stored under the user id. Hidden on the login page, in sales logins, in "view as user" and under the lock screen.

## Before any live use (needs separate owner approval)
- Chat history must move from this device's storage to a table that only its owner can read (row-level security); device storage is acceptable only for demo data.
- Decide on voice: the browser's speech recognition may send audio to the browser maker.
- Connect RAR-AI through this app's own backend, with the user's own permissions; finance data must not go to free AI models.
- Sales logins need their own scope.

## Tests (2026-12-23, local, Chromium, demo mode)
- `node tests/ui/rarbot-test.js`: PASS (87 checks)
- `node tests/ui/ui-smoke-test.js --jobs 3`: PASS (632 page views), run before a last change to how a tap opens the chat; the bot test was run again after it
- `node tests/ui/ui-audit-test.js`, `node tests/ui/view-as-test.js`: PASS
- `check-version`, `check-perf-budget`, `check-migrations`, `check-backup-tables`, `build-pages.sh`: PASS
- Not tested: a real phone, a real microphone, a real Bangla voice.
- Rollback: revert the PR.
