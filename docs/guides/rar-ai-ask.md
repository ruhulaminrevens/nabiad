# RAR-AI bot: asking RAR-AI

The bot answers from its own rules and this app's data. Only when they give nothing can it ask RAR-AI, which answers from the notes Ruhul shared with the bots there.

**Path:** page → Edge Function `rar-ai-ask` → RAR-AI. The page holds no key.

**What may leave:** the question and "bn" or "en". Never the user, the session, an earlier message or any figure of this app. A question stays here when it has an amount, a phone or account number, an email address, or the name of a Distribution party (full name, or its first two words). If the party list cannot be read, it also stays.

**Limits of the check:** a party written in another spelling or in the other script (Bangla for an English name), a supplier's name and a person's name are not recognised. RAR-AI uses free AI models, which may use questions to improve their products; the bot says that the question goes to an AI before the first one.

**Who:** the roles in the secret `RAR_AI_ROLES`; the role is read from the database (`my_role()`). A user with 2FA must have passed it in this session.

**Nothing is stored** by the function. The bot's chat keeps question and answer in `bot_messages` like every other line.

## Turn on (each step needs Ruhul's approval)

1. RAR-AI side first: its RUNBOOK, "Connect a site bot".
2. Supabase → Edge Functions → Secrets: `RAR_AI_URL`, `RAR_AI_CLIENT_ID`, `RAR_AI_CLIENT_SECRET`, `RAR_AI_ROLES` = `admin`. Type the secret there only.
3. Deploy `supabase/functions/rar-ai-ask` (files `index.ts`, `handler.js`, `private-data.js`).
4. Ask the bot one question a shared note answers, and one with an amount: the second must say it was not sent.
5. After Ruhul's own trial: `RAR_AI_ROLES` = `admin,boss,staff`.

## Turn off

RAR-AI → Settings → "যুক্ত bot" → switch off, or empty `RAR_AI_ROLES`. The bot then answers as before.

The files are built from `ruhulaminrevens/RAR-AI` `integrations/bot`; edit them there. Test: `node tests/unit/rar-ai-ask-test.mjs`.
