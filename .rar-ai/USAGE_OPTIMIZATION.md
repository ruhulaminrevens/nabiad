# Universal AI Usage Optimization Protocol

Applies to ChatGPT, Codex, Claude, Gemini, DeepSeek and other AI tools. PROTOCOL.md remains authoritative for security, authorization, verification and handover. This guide is a workflow policy, not a provider quota or permission setting.

## 1. Default execution
Focused Work → Validate → Checkpoint → Handover → Resume.
- Confirm task, repository, branch/head, acceptance criteria and exclusions once. Load AGENTS.md, current checkpoint and relevant task; inspect only affected files and dependencies. Retrieve other context on demand.
- Reuse evidence until code, input, environment or risk changes. Do not repeat an audit, replay entire chat, load every skill, or restart completed work.
- Group independent reads, edits and checks where supported. Prefer direct source/API access to GUI automation when equivalent. Summarize large outputs; keep exact error/evidence and avoid sending raw secrets.
- A clear task permits ordinary in-scope non-destructive implementation/testing. Ask once for genuinely missing authorization or material ambiguity; consolidate compatible approvals. Never evade sandbox or platform prompts. Stop blocked actions instead of repeatedly requesting approval.
- Run the smallest meaningful tests and review diff; expand only for risk, changed dependencies or required CI. After two failed attempts at the same approach, change approach based on evidence or report blocker. Never blindly retry ambiguous financial writes, migration or deployment.
- Keep replies concise: changes, actual test outcomes, remaining blocker, next action. No repetitive status reports, unrelated improvements, version bumps or release creation.
- Checkpoint at a meaningful milestone or context/usage pressure, not every command. Save current objective, repo/branch/head, changed paths, tests/evidence, decisions, blockers, pending work and next action. Use verified remote checkpoint for handover; never claim remote persistence without proof.

## 2. Model and effort routing
| Work | Default effort |
|---|---|
| Formatting, docs, simple UI/text edits, known commands | Fast/light |
| Routine feature, bug fix, API integration | Standard |
| Complex debugging, architecture, security, database or financial logic | Advanced reasoning as justified |
Use the least expensive available model/effort that meets quality. Escalate based on complexity or failed evidence, not habit. Do not silently change account settings, buy credits or use quota resets.

## 3. Internal usage budget
Percentages mean USED, not remaining; these are suggested RAR OS thresholds, not official provider limits.
| Used | Action |
|---|---|
| Below 50% | Normal focused work |
| 50–69% | Monitor, keep scope tight |
| 70–84% | Conserve; prioritize current task and tests |
| 85–94% | Prepare verified checkpoint at next safe boundary |
| 95% or more | Avoid new large tasks; hand over or stop safely |
If both short-window and weekly meters exist, use the more constrained one. If no meter is available, use provider warnings and task boundaries; never invent usage numbers. A new chat reduces context load but does not reset account quota. Do not interrupt an in-flight critical transaction; reconcile and preserve evidence first.

## 4. Provider-specific practices
- ChatGPT/Codex/Work: use relevant project instructions and compact context, appropriate reasoning effort, and provider usage/analytics when available. Shared allowances may apply; do not assume Chat and agentic usage are identical.
- Claude/Claude Code: keep stable project context, reference exact paths/functions, use built-in context compaction and usage reporting where available. Avoid reattaching unchanged documents.
- Gemini/Gemini CLI: use relevant files, supported model routing, and context compression when available. Keep GEMINI.md short.
- DeepSeek/API: distinguish ordinary and reasoning models where offered; monitor returned usage and cache statistics if available, keep stable context prefixes where supported, bound retries and respect rate limits.
- Copilot/Cursor/Grok/other AI: follow supported repo instructions, model selection, selective context and compact handover; do not assume all platforms implement the same features.
Provider references (features and limits can change):
- OpenAI: https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits
- Claude: https://support.claude.com/en/articles/9797557-usage-limit-best-practices
- Gemini CLI: https://geminicli.com/docs/reference/configuration/
- DeepSeek: https://api-docs.deepseek.com/ (check current API capabilities before use).

## 5. Browser and tools
Use the cheapest suitable authorized tool. Batch relevant calls; avoid repeated screenshots, navigation, polling and scraping. Optional browser engines (including Obscura) are not prerequisites: review source, pin a reviewed version, assess sandbox/network/credential handling, install only with authorization, and smoke-test on a harmless page. Do not install an external skill automatically or use it to bypass existing approval controls. Never send secrets or production customer/financial data to an unapproved tool.

## 6. Short universal prompt
Follow RAR AI Project OS and its Usage Optimization Protocol. Work on the current verified task only. Reuse evidence, read relevant files, batch safe operations, avoid repeated approvals, run focused tests, and checkpoint at a safe milestone. Respect platform controls and scope-specific authorization. Report verified result or one actionable blocker. Do not create a new release unless requested.

## 7. Existing installations
The central template is not a live update service. Pull the central repo, preview install.py against the application repo, then review and merge instruction differences on an authorized task branch. Preserve PROJECT_STATE, DECISIONS, task history and project-specific rules. The installer never overwrites existing files; a conflict is not permission to replace them.
