# 6. Prioritized Optimization Roadmap (target: 50–60 concurrent users)

Machine-readable copy: `.rar-ai/roadmap.json` revision 2 (milestone M2). Rule: **measure first, then the smallest reversible change, then re-measure.** Nothing below is approved by this pilot.

| Pri | ID | Action | Why (evidence) | Needs |
|---|---|---|---|---|
| 1 | R1 | Read `perf_summary(7)`, top 10 `pg_stat_statements`, cron run times (read-only, ~5 min) | turns 9 NOT_MEASURED rows into evidence at zero cost | owner, signed-in read-only |
| 2 | R2 | Staging concurrency 30/45/60 clients with Bridge writer (`tools/perf-staging/conc.sh`); pass line p95 ≤ 1.5 s for everyday reads, no 8 s timeouts | only tested up to 20 clients (p95 1.9 s) | separate staging approval, never production |
| 3 | R3 | `statement_timeout` for `authenticated` role after testing the Bridge role is unaffected | one slow explorer query can slow 60 users; PERF-12 PENDING | owner yes + backup + Bridge idle |
| 4 | R4 | Cut start-up cost: per-file `?v=` versions or role-based lazy load of `tally.js`/`reconcile.js`/`inv.js` | 4x CPU start-up long task now breaches 400 ms intermittently (was 229 ms); JS ~588 KB gz > 450 KB trigger; every release re-downloads all files | owner decision on approach |
| 5 | R5 | Budget rule before the next release (`style.css` 59,963/60,000 B, `sales.js` 10,693/11,000, `parties.js` 15,293/16,000) | next feature will fail CI or raise a budget | owner rule |
| 6 | R6 | Self-host / subset Hind Siliguri + Inter | render-blocking third-party CSS (PERF-21/29) | small app change + CSP update |
| 7 | R8 | Real low-end Android + slow network start-up and offline check | PERF-31 not measured on a real device | owner device |
| 8 | R7 | Project OS issue: engine misses `spa` trait for plain-JS SPAs | 19 techniques wrongly N/A by default | framework repo |
| — | backlog | Unit tests for debounce (PERF-04) and Tally single-flight cache (PERF-03); move `tests/db` into an argv check so PERF-07/17 can be VERIFIED by the engine | cheap evidence gains | normal PR |
