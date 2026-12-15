# Task pos-v310-pilot — RAR AI Project OS v3.1.0 pilot adoption

- State: REVIEW (stopped at the production approval gate). Superseded for engine purposes by `.rar-ai/task-state/pilot-adopt|pilot-audit|pilot-perf|pilot-accept.json` (created 2026-12-15 with task-start/checkpoint).
- Owner / agent / device alias: Ruhul (owner) / Claude (cloud session) / cloud container
- Repository / target branch: `ruhulaminrevens/nabiad` / `main` (merge needs owner approval; merge deploys Pages)
- Task branch / base SHA: local `ai/pos-v310-pilot`, pushed as `claude/project-thread-dxgxed` / base `169b317` (v6.263)
- Issue / PR: see PR opened from `claude/project-thread-dxgxed`
- Scope: Project OS managed files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/`, `.claude/skills/`, `.rar-ai/`), `.rar-ai/performance.json`, `.rar-ai/roadmap.json`, `.rar-ai/project.json` checks, `docs/rar-os/pilot-v3.1.0/`.
- Exclusions: application code (`src/`, `index.html`, `sw.js`, `config.js`), `database/`, workflows, production database, Tally, deployment, version bump.
- Last updated UTC: 2026-12-14
- Acceptance criteria: AC-ADOPT-1 release ZIP verified against tag; AC-ADOPT-2 sync applied with 0 conflicts and doctor sync PASS; AC-AUDIT-1 security/secret/UI findings triaged; AC-PERF-1 31 techniques classified with evidence states and two lab benchmarks; AC-ACCEPT-1 reports + PR, all repo CI-equivalent tests PASS at pilot head.
- Tests: see `docs/rar-os/pilot-v3.1.0/06_REGRESSION_TEST_EVIDENCE.md` (actual commands, UTC, results).
- Conflicts / blockers / rollback: draft PRs #232-#235 touch app code in overlapping areas (security/perf/PWA/UI); this pilot changes no app file. Rollback = close the PR, or revert the pilot commits (managed files return to the prior template; remove `.rar-ai/performance.json` and `.rar-ai/roadmap.json`).
- Next safe action: owner reviews PR; R1 (read-only production metrics) is the first M2 task.
- Handoff: REMOTE VERIFIED once the branch head is pushed (see PR).
