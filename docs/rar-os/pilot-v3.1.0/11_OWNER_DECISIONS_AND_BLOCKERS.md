# Remaining owner decisions and production blockers

## Decisions for Ruhul (none is taken by this pilot)
1. **PR #268**: accept the pilot (merge would deploy Pages with no app change) — or keep it open. Main merge is NOT authorised now.
2. **D-POS-01** in `.rar-ai/DECISIONS.md` (adopt v3.1.0 managed files, schema 1, Performance Engine + roadmap opt-in).
3. **31 technique classifications**: approve or change each row in `09_PERFORMANCE_OVERRIDES_FOR_APPROVAL.md`.
4. **Security R-1**: two real email addresses in `database/migrations/schema.sql` (public repo, already in history): accept, or schedule a migration-hygiene change.
5. **Security gate**: stays FAIL in the engine (5 false-positive highs). Accept the register as the triage record until the engine supports dispositions (feedback W1), or wait for D2 fix.
6. **4x start-up long task**: accept the current 400 ms limit as a watch item (1 breach in 17 direct runs, controlled median of worst task ≈ 250 ms) or fund R4 now.
7. **Issue #36 comment**: posted as engine feedback (D1–D4, W1–W2, C1–C2); fixing the engine is a separate approval.

## Blockers before production use for 50–60 users (from roadmap M2)
| Blocker | Needs |
|---|---|
| No production metrics read (R1) | owner's read-only signed-in access |
| Concurrency never tested above 20 clients (R2) | staging approval (never production) |
| `authenticated` role has no `statement_timeout` (R3) | owner yes + backup + Bridge idle, after a Bridge-role test |
| Start-up weight / long task (R4) and budget headroom (R5) | owner decision on approach |
| Real low-end Android + slow network not tested (R8) | owner device |
| Independent human review | not available (sole author); implementing-agent review only |
