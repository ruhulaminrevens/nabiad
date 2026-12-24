# Exact-HEAD validation, security and performance evidence

**Reviewed content HEAD: `87a1bbde3702d0f6238625f715ba8187654802cb`** (clean tree). Every result below was produced by Project OS v3.1.0 (release ZIP) at exactly this commit on 2026-12-15 ≈ 03:15 UTC. Raw outputs: `evidence/exact-head/` (one edit: the container path in `doctor.json` is redacted).

The next commit adds generated output (this file, `evidence/exact-head/*`, `command-center.html`) plus one documentation row (engine finding D5 in `10_ISSUE36_FEEDBACK.md`, observed in that output); no code, config or record the probes read changed. Verify with `git diff --stat 87a1bbd <next>`. Validation was re-run at that commit too and at the final pushed head (see PR #268 comment).

| Probe | Result at `87a1bbd` |
|---|---|
| `validate --custom --run` | **PASS 10/10** (`validation.json`, head `87a1bbd`) |
| `security` | **FAIL** — high 5, review 125 (all dispositioned in `08_SECURITY_FINDINGS_REGISTER.md`; nothing suppressed) |
| `scan` | FAIL — same 5 high-pattern lines, review = file-name matches |
| `doctor` | **88/100 B**; only `secrets` FAIL (above) and `task` INFO |
| `performance audit` | **REVIEW, 6 / 21 verified = 29 %** (PERF-31 now VERIFIED by the latest PASS 4x receipt); 7 pending, 8 not measured, 10 N/A |
| Budgets | 1x p95 21,072 ms ≤ 60,000 PASS; 4x p95 28,576 ms ≤ 90,000 PASS (whole-bench wall time) |
| `performance compare` | 1x PASS (−0.2 %), 4x PASS (+3.5 %) |
| Failed receipts | 2 × `browser-routes-4x` FAIL kept in `evidence/benchmarks/`; not visible in audit output (engine D3) |
| `tasks` | pilot-adopt DONE, pilot-audit DONE, pilot-perf DONE, pilot-accept REVIEW (active) |
| `progress` (official) | **STOP: Unexpected path type** (engine D1) → Command Center shows Roadmap/Kanban as "NOT_CONFIGURED", which is wrong |
| Progress projection (**UNOFFICIAL**) | engine's own `project_progress()` called with the 4 task records loaded directly (bypassing only the defective loader): verified weight **15 / 75 = 20 %**; M1 83.3 % (P0-ADOPT, P0-AUDIT, P0-PERF VERIFIED_DONE; P0-ACCEPT REVIEW: `security` and `owner_review` gates MISSING); M2 0 % (6 BLOCKED, 2 NOT_STARTED). Release gates: validation PASS, security MISSING, independent_review MISSING → release not authorised |
| Command Center header | "PASS 3, FAIL 0" although its own Security section and Release Governance show **Security Scan FAIL** — the header counter omits the security probe (engine D5, display) |

Interpretation: the pilot's own work is complete and evidence-bound; acceptance (P0-ACCEPT) correctly stays in REVIEW until the owner decides.
