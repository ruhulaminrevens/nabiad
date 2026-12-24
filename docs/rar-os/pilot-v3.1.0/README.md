# RAR AI Project OS v3.1.0 — NABIAD pilot (2026-12-14, closure 2026-12-15)

> **Archive, not current state.** These reports describe v6.263 (`169b317`) as measured on 2026-12-14 and 2026-12-15. They were moved from pull request #268, which was closed without merging. Project OS is now v3.3.0 (#288). Check a finding against current code before acting on it.
>
> Raw evidence, the Command Center page and the proposed settings (`.rar-ai/performance.json`, `.rar-ai/roadmap.json` and the `checks` list) were not copied. Paths to them in these reports refer to [commit `fdf3ecd`](https://github.com/ruhulaminrevens/nabiad/tree/fdf3ecde913c7f98b16d07b800a7309b44fce6bc/). The settings were agent proposals that the owner has not approved.

Isolated pilot on branch `claude/project-thread-dxgxed` (local name `ai/pos-v310-pilot`), base `main` `169b317` (v6.263). **No application, database, workflow or deployment file changed.** Stopped at the production approval gate.

| # | Deliverable | File |
|---|---|---|
| 1 | Adoption & Compatibility Report | [01_ADOPTION_COMPATIBILITY.md](01_ADOPTION_COMPATIBILITY.md) |
| 2 | Engineering Command Center (offline HTML snapshot) | [command-center.html](https://github.com/ruhulaminrevens/nabiad/blob/fdf3ecde913c7f98b16d07b800a7309b44fce6bc/docs/rar-os/pilot-v3.1.0/command-center.html) |
| 3 | Performance Audit Report | [02_PERFORMANCE_AUDIT.md](02_PERFORMANCE_AUDIT.md) + engine output [02b_ENGINE_PERFORMANCE_REPORT.md](02b_ENGINE_PERFORMANCE_REPORT.md) |
| 4 | Security & Accounting Integrity Report | [03_SECURITY_ACCOUNTING_INTEGRITY.md](03_SECURITY_ACCOUNTING_INTEGRITY.md) |
| 5 | UI/UX, accessibility, PWA & offline audit | [04_UI_UX_PWA_AUDIT.md](04_UI_UX_PWA_AUDIT.md) |
| 6 | Prioritized Optimization Roadmap | [05_OPTIMIZATION_ROADMAP.md](05_OPTIMIZATION_ROADMAP.md) (machine form: [`.rar-ai/roadmap.json`](https://github.com/ruhulaminrevens/nabiad/blob/fdf3ecde913c7f98b16d07b800a7309b44fce6bc/.rar-ai/roadmap.json)) |
| 7 | Regression Test Evidence | [06_REGRESSION_TEST_EVIDENCE.md](06_REGRESSION_TEST_EVIDENCE.md) |
| 8 | Pilot Acceptance Report (corrected 2026-12-15) | [07_PILOT_ACCEPTANCE_REPORT.md](07_PILOT_ACCEPTANCE_REPORT.md) |
| 9 | Security Findings Disposition Register | [08_SECURITY_FINDINGS_REGISTER.md](08_SECURITY_FINDINGS_REGISTER.md) |
| 10 | Performance overrides for owner approval | [09_PERFORMANCE_OVERRIDES_FOR_APPROVAL.md](09_PERFORMANCE_OVERRIDES_FOR_APPROVAL.md) |
| 11 | Issue #36 engine feedback | [10_ISSUE36_FEEDBACK.md](10_ISSUE36_FEEDBACK.md) |
| 12 | Owner decisions and production blockers | [11_OWNER_DECISIONS_AND_BLOCKERS.md](11_OWNER_DECISIONS_AND_BLOCKERS.md) |
| 13 | Exact-HEAD validation, security and performance evidence | [12_EXACT_HEAD_EVIDENCE.md](12_EXACT_HEAD_EVIDENCE.md) + [`evidence/exact-head/`](https://github.com/ruhulaminrevens/nabiad/tree/fdf3ecde913c7f98b16d07b800a7309b44fce6bc/docs/rar-os/pilot-v3.1.0/evidence/exact-head) |
| 14 | Benchmark receipts and run logs (incl. failures) | [`evidence/benchmarks/`](https://github.com/ruhulaminrevens/nabiad/tree/fdf3ecde913c7f98b16d07b800a7309b44fce6bc/docs/rar-os/pilot-v3.1.0/evidence/benchmarks) |

Status words: VERIFIED = passing test/benchmark evidence at the pilot commit; PENDING = applicable, not done; NOT_MEASURED = done or claimed, no evidence yet; NOT_APPLICABLE = reason recorded; NOT RUN = not executed in this pilot.
