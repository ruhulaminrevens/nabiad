# RAR-AI bot: asking RAR-AI

The bot answers from its own rules and this app's data. Only when they give nothing can it ask RAR-AI, which answers from the notes Ruhul shared with the bots there.

**Path:** page → Edge Function `rar-ai-ask` → RAR-AI. The page holds no key.

**What may leave (v6.286):** the question, "bn" or "en", the role as RAR-AI knows it (Admin and Boss as `admin`, the rest as `staff`; read from the database, never from the page), up to 6 of the chat's last lines and up to 20 facts (each at most 400 characters, facts 6,000 in all). The page sends only lines with no digit, `৳` or `@`, and facts that say what this app and its pages are; the function drops again any line or fact with an amount, a number, an address or a party's name. Never the user, the session or any figure of this app. A question stays here when it has an amount, a phone or account number, an email address, or the name of a Distribution party (full name, or its first two words). If the party list cannot be read, it also stays.

**Limits of the check:** a party written in another spelling or in the other script (Bangla for an English name), a supplier's name and a person's name are not recognised. Without RAR-AI's paid child model, RAR-AI uses free AI models for the question alone and drops the lines and facts; free models may use questions to improve their products. With the paid model (RAR-AI ADR18) the question, lines and facts go to Google's paid Gemini API, which does not use them to improve its products. The bot says that the question goes to an AI before the first one.

**Who:** the roles in the secret `RAR_AI_ROLES`; the role is read from the database (`my_role()`). A user with 2FA must have passed it in this session.

**Nothing is stored** by the function. The bot's chat keeps question and answer in `bot_messages` like every other line.

## Turn on (each step needs Ruhul's approval)

1. RAR-AI side first: its RUNBOOK, "Connect a site bot".
2. Supabase → Edge Functions → Secrets: `RAR_AI_URL`, `RAR_AI_CLIENT_ID`, `RAR_AI_CLIENT_SECRET`, `RAR_AI_ROLES` = `admin`. Type the secret there only.
3. Deploy `supabase/functions/rar-ai-ask` (files `index.ts`, `handler.js`, `private-data.js`). Deploy the v6.286 function only after RAR-AI runs T163 or later: an older RAR-AI refuses a request with a role, and the bot then says RAR-AI is off.
4. Ask the bot one question a shared note answers, and one with an amount: the second must say it was not sent.
5. After Ruhul's own trial: `RAR_AI_ROLES` = `admin,boss,staff`.

## Turn off

RAR-AI → Settings → "যুক্ত bot" → switch off, or empty `RAR_AI_ROLES`. The bot then answers as before.

The files are built from `ruhulaminrevens/RAR-AI` `integrations/bot`; edit them there. Test: `node tests/unit/rar-ai-ask-test.mjs`.
