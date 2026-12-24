# 1. Adoption & Compatibility Report

## Framework verification
| Check | Result | Evidence |
|---|---|---|
| Release `v3.1.0` published, not draft/prerelease | PASS | GitHub API: published 2026-12-14T12:35:48Z, target `2e9ae1a` |
| Tag `v3.1.0` → commit | PASS | `refs/tags/v3.1.0` → `2e9ae1a8afbdbd95c481f1be81bca6bbd83ad508` |
| Asset SHA-256 | PASS | `b6ef052b9ace9e1b0a1ca0e069496ab6f4a775c2e8dc1f225797597aa42fbf94` = `.sha256` file = GitHub asset digest = local `sha256sum` |
| ZIP content = tag tree | PASS | `diff -rq` of extracted ZIP vs `git archive 2e9ae1a`: no difference |
| Framework `main` now | `139f9cf` | only `.github/workflows/validate.yml` differs from the tag (Dependabot #37); no kit code change |
| Kit used for this pilot | release ZIP, extracted outside the repo | `rar.py --version` 3.1.0 |

## NABIAD baseline
- `main` = `169b317` (v6.263, PR #267), clean tree. Already registered with Project OS (schema 1, profile `financial-tally`, risk `high`, `production_auto: false`; adopted 2026-12-01 with kit 2.1.0).
- Open draft PRs #232–#235 change app code in security/perf/PWA/UI areas; this pilot touches none of those files.

## Adoption preview and apply
1. `adopt` → STOP "already registered; use sync" (expected).
2. `sync` preview: 15 SAME, 15 UPDATE, 4 CREATE, **5 CONFLICT** (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.rar-ai/PROTOCOL.md`, `.rar-ai/PROMPTS.md`).
3. Conflict review: each of the 5 files is **byte-identical to an earlier official template blob** (Project OS commits `eeaa448`, `cf4052d`); no NABIAD-specific edits. They were missing from `template-lock.json`, so the 3-way sync could not prove they were unmodified. Commit `5b24a50` records their current hashes as the prior version.
4. `sync` preview again: 20 UPDATE, 4 CREATE, 0 CONFLICT. `sync --apply` on the clean branch (commit `026dfc3`): managed guidance files only. Created: `ENGINEERING_FRAMEWORK.md`, `SKILL_SOURCES.md`, `impeccable_qa.py`, `visual_qa.py` (optional helpers, **not run**; `impeccable_qa.py` would download a pinned external binary, so it stays unused without separate review).
5. `migrate` (schema 1→2): preview only, **not applied** (optional per the v3 migration guide; schema 1 stays supported).
6. Opt-ins added in reviewed commits: `.rar-ai/performance.json` (31-technique classification + 2 lab benchmarks), `checks` in `.rar-ai/project.json` (10 existing non-browser CI checks, no shells), `.rar-ai/roadmap.json` (revision 2).

## Compatibility
| Area | Result |
|---|---|
| App files (`src/`, `index.html`, `sw.js`, `config.js`), `database/`, `.github/` | unchanged (`git diff --stat 169b317 HEAD` on those paths is empty) |
| Pages build | `scripts/build-pages.sh` excludes `.rar-ai`, `.agents`, `.claude`, `docs`, agent files → nothing new is deployed |
| Existing project rules | AGENTS/CLAUDE/GEMINI now point to the framework selectively; project-specific rules in `.rar-ai/PROJECT_STATE.md` / `DECISIONS.md` untouched and still authoritative |
| `doctor` | 79/B (2026-12-01, kit 2.1.0) → 81/B after sync → **85/B** at the pilot head (`framework`, `sync`, validation configured and run all PASS). Remaining: `secrets` FAIL on 5 heuristic hits, all test fixtures/vendor (report 3) |
| Branch name | harness requires `claude/project-thread-dxgxed` on the remote; the protocol's `ai/<task>` name is used locally (engine benchmarks require it) |

## Rollback
Close the PR, or revert the pilot commits: the sync restores the previous managed files, then delete `.rar-ai/performance.json`, `.rar-ai/roadmap.json` and the `checks` key. Local benchmark receipts live in `.git/rar-performance/` and are never committed.
