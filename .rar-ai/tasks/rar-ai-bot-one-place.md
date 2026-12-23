# Task rar-ai-bot-one-place — the bot's source moves to RAR-AI; this repo keeps the built copy

- State: In Review (PR open). Merge publishes to app.nabiad.com and needs the owner's go-ahead.
- Owner: Nabiad project owner. Implementation: Claude (nabiad-com channel thread).
- Repository / target: `ruhulaminrevens/nabiad` / `main`. Base: `fddd9eb` (v6.273). Branch `ai/rar-ai-bot-one-place`. Version 6.274 (owner asked 2026-12-23: sw.js, every `?v=` in index.html, RELEASE_NOTES, CHANGELOG, so phones do not keep the old bot file).
- Updated UTC: 2026-12-23
- Owner request (2026-12-23): update and deploy the RAR-AI bots from one place, the main repo `ruhulaminrevens/RAR-AI`, not separately in `nabiad` and `nabiad.com`; owner chose "সব এখান থেকে".
- Scope: `src/rarbot.js` only (now built), this record.
- What changed: `src/rarbot.js` is built from `ruhulaminrevens/RAR-AI` `integrations/bot` (`finance/rarbot.js` + the shared `look.js`, which nabiad.com's bot uses too) by `integrations/bot/build.mjs`. The first line says so. Edit there, then `node integrations/bot/build.mjs --sync <nabiad> <nabiad.com>`.
- Behaviour: the same chat screen, faces and colour choice as v6.273. Small differences: the header face is a button (a press changes its expression); the shared message formatter also bolds amounts written as "N টাকা" (৳ amounts were bold already).
- Evidence (2026-12-23, local): `node --check src/rarbot.js` PASS; `node tests/ui/rarbot-test.js` PASS; `node tests/ui/rarbot-live-test.js` PASS; `python3 scripts/check-perf-budget.py` rarbot.js 33,674 B gz (budget 34,000) PASS. After the 6.274 bump: `scripts/check-version.py` PASS, the checks.yml syntax loop PASS, `tests/ui/nav-cache-test.js` PASS, `tests/ui/ui-smoke-test.js --jobs 4` PASS (632 page views, 0 problems).
- Rollback: revert the merge commit; no data or database change.
