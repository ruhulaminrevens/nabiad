# Claude Code entry point
@AGENTS.md

The import above loads the shared project rules; do not re-read `AGENTS.md`. Follow the same project identity, safety, task coordination, handover and verification protocol. Use only relevant roles; if native skill discovery is unavailable, read the role playbook directly. Preserve existing platform-specific instructions and stop on conflicting rules.
Use the shared `.rar-ai/USAGE_OPTIMIZATION.md`; prefer exact file/function references, relevant project context, and supported compaction/usage monitoring. Do not assume quota resets on a new chat.
Apply `.rar-ai/ENGINEERING_FRAMEWORK.md` through `AGENTS.md` (selectively, by task size and risk).

## Claude Code only
- Plan before editing when the change spans several files or the approach is unclear. State how each step will be verified.
- Send broad searches to a subagent when only the conclusion is needed. Keep one writer per file.
- After a substantial change, give `rar-reviewer` the acceptance criteria, the changed paths and the diff. Fix or answer its findings. It is an AI review and never satisfies an `independent_review` or owner gate.
- Permission rules, hooks and MCP servers change what runs without a prompt. Propose them for owner approval; do not add or loosen them yourself. Reference: `.rar-ai/claude-settings.example.json`.
