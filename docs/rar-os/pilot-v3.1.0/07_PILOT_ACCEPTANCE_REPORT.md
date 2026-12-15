# 8. Pilot Acceptance Report — RAR AI Project OS v3.1.0 in NABIAD (corrected 2026-12-15)

**Recommendation: CONDITIONAL ACCEPT of the pilot adoption, pending the owner decisions in `11_OWNER_DECISIONS_AND_BLOCKERS.md`.** Not production-ready for 50–60 concurrent users. Main merge and deployment are NOT authorised and were not done.

Changes since the 2026-12-14 version: security row corrected (gate FAIL, triage complete), benchmark counts corrected (7 direct + 1 engine run), controlled repeats added, failed receipts preserved, task records created through the official workflow, engine defects recorded.

| Acceptance item | Result | Evidence |
|---|---|---|
| AC-ADOPT-1 official v3.1.0 verified | PASS | tag `2e9ae1a`, SHA-256 match, ZIP = tag tree (`01_…`) |
| AC-ADOPT-2 sync applied, 0 conflicts, app untouched | PASS | task `pilot-adopt` DONE; `git diff 169b317 HEAD` on app/db/workflow/test paths empty |
| AC-AUDIT-1 findings triaged | PASS (triage) | task `pilot-audit` DONE; register `08_…` |
| **Engine security gate** | **FAIL (unchanged, not suppressed)** | 5 high heuristic hits, all false positives (engine defect D2); 1 legitimate low review finding (R-1) open for owner |
| AC-PERF-1 31 techniques classified, receipts kept | PASS (classification pending owner approval) | task `pilot-perf` DONE; `02_…`, `09_…`, `evidence/benchmarks/` |
| Performance readiness | REVIEW, 5 / 21 verified (24 %) at exact HEAD | `12_EXACT_HEAD_EVIDENCE.md` |
| 4x CPU start-up long task ≤ 400 ms | WATCH: 1 breach in 25 direct runs; 2 engine FAIL receipts of undetermined cause; latest receipts PASS | `02_…` corrections |
| Regression (repo CI suite) | PASS locally 2026-12-14; GitHub CI green on PR head; no app/test change since | `06_…` |
| Validation at exact HEAD | PASS 10/10 | `12_…` |
| Roadmap / Kanban progress | **NOT AVAILABLE through the official workflow** (engine defect D1: `progress` stops when task records exist). Task records are correct; an engine-function projection is shown in `12_…`, labelled unofficial | `10_…` |
| AC-ACCEPT-1 | REVIEW (task `pilot-accept`) | owner review pending |
| Independent human review | NOT AVAILABLE (sole author) | implementing-agent review only |
| Production approval gate | **HELD** | no production DB/Tally/site access, no SQL, no deploy, no merge, no version bump |

## Gates kept active
Merge deploys Pages → owner approval. Migrations, Tally posting, Pages settings, branch protection and visibility each need separate approval. `production_auto: false`. Security gate left FAIL. Benchmarks and checks use synthetic data only.
