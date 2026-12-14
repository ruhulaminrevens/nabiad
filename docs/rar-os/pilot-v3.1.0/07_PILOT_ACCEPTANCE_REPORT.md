# 8. Pilot Acceptance Report — RAR AI Project OS v3.1.0 in NABIAD

**Recommendation: ACCEPT the pilot adoption for merge after owner review. NOT production-ready for 50–60 concurrent users yet** (concurrency, production metrics and real-device evidence are missing; one lab regression signal found).

| Acceptance item | Result |
|---|---|
| AC-ADOPT-1 official v3.1.0 verified (tag, SHA-256, ZIP = tag tree) | PASS |
| AC-ADOPT-2 sync applied, 0 conflicts, managed files only, app untouched | PASS |
| AC-AUDIT-1 secret/security/RLS/UI findings triaged | PASS (all high scan hits are test fixtures/vendor; 66/66 tables RLS; 0 SECURITY DEFINER without search_path) |
| AC-PERF-1 31 techniques classified with evidence states; lab baseline | PASS (5 VERIFIED, 7 PENDING, 9 NOT_MEASURED, 10 N/A; readiness 24 %) |
| Regression: full repo CI suite locally | PASS (unit, Bridge 170, DB 511, UI smoke 632 views, 14 UI flows, ratchet) |
| Lab performance gate 4x CPU start-up long task ≤ 400 ms | **FAIL intermittently** (1 of 8 direct runs + engine run); tracked as R4 |
| Independent human review | PENDING — owner is sole author; implementing-agent review only, not independent |
| Production approval gate | **HELD** — nothing deployed, no production DB/Tally access, no SQL applied |

## Gates kept active
Merge to `main` deploys Pages → owner approval required. Migrations, Tally posting, Pages settings, branch protection, visibility: separate owner approval each (D-REPO decisions unchanged). `production_auto: false`. Benchmarks and checks run only synthetic data locally.

## What the owner should review
1. `.rar-ai/performance.json` classifications (agent-proposed; engine shows them as "Owner:").
2. `.rar-ai/roadmap.json` M2 order (R1 → R2/R3/R4).
3. The 4x CPU start-up regression signal before the next sales-page release.

## Limits
Static detection is a hint, not proof. Lab timings depend on the container CPU. Local engine receipts are unsigned and stay in `.git/`. Command Center is a point-in-time offline snapshot; pilot nodes show NOT_STARTED there because the engine reads task progress from `task-start` records, which this pilot did not create.
