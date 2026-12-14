# 3. Performance Audit Report (Performance Audit & Readiness Engine, 31 techniques)

Engine: Project OS v3.1.0 `performance audit` at commit `55a4061`, after `validate --custom --run` passed 10/10 checks at that commit. Full engine table: [02b_ENGINE_PERFORMANCE_REPORT.md](02b_ENGINE_PERFORMANCE_REPORT.md).

> **Who classified:** the engine labels overrides "Owner:". In this pilot they were **proposed by the implementing agent** in `.rar-ai/performance.json`, each with a reason, and need Ruhul's review. Change any row there; the engine re-computes.

## Result
| | Before opt-in (engine defaults) | After pilot (reviewed config + evidence) |
|---|---:|---:|
| Applicable | 12 | 21 |
| VERIFIED | 0 | **5** |
| PENDING | 3 | 7 |
| NOT_MEASURED | 9 | 9 |
| NOT_APPLICABLE | 19 | 10 |
| Readiness | 0 % | **24 %** (overall REVIEW) |

The default run treated 19 techniques as not applicable because the engine did not detect the `spa` trait for a plain-JS single-page app (detected traits: `web`, `db`, `images`). The config fixes this for NABIAD; the engine gap is roadmap item R7.

## All 31 techniques
| ID | Technique | Status | Evidence / reason |
|---|---|---|---|
| 01 | Skeleton screens | **VERIFIED** | benchmark `browser-routes-1x` (route switch until skeleton gone) PASS |
| 02 | Modern image formats | N/A | no content images; only PWA/touch icons (PNG required) |
| 03 | Request dedup | NOT_MEASURED | Tally reads single-flight + bounded cache (`tdRpc`), no test |
| 04 | Search debouncing | NOT_MEASURED | debounced in parties/reconcile/tally/collection/cash, no test |
| 05 | Pagination | **VERIFIED** | `tests/unit/fetch-paged-test.js` |
| 06 | CDN | NOT_MEASURED | GitHub Pages CDN; live headers not read (no production access) |
| 07 | Background jobs | NOT_MEASURED | pg_cron snapshot + posting queues; `tests/db` PASS but runs via bash, outside engine validate |
| 08 | N+1 queries | NOT_MEASURED | the 2 static hits are in `tools/perf-staging/bench.py`, not the app |
| 09 | Compression | N/A | Pages and Supabase compress |
| 10 | Redis | N/A | no own server; Postgres snapshots + client cache |
| 11 | Dependency optimisation | NOT_MEASURED | no npm runtime deps; xlsx (335 KB gz), exceljs (258 KB gz), html2canvas, OCR load on demand only |
| 12 | Timeouts | PENDING | admin 8 s `statement_timeout` + client abort; `authenticated` role has none (R3) |
| 13 | AI streaming | N/A | no AI in the app |
| 14 | Optimistic UI | **VERIFIED** | Outbox local-first + atomic flush, `tests/unit/security-outbox-test.js` |
| 15 | Lazy loading | PENDING | 18 app scripts load for every role (R4) |
| 16 | Parallel requests | **VERIFIED** | `tests/unit/fetch-paged-test.js` |
| 17 | DB indexing | NOT_MEASURED | RLS initplan rewrite + indexes (repo PERF_PLAN); production stats not read (R1) |
| 18 | OpenTelemetry | N/A | in-app RUM used instead |
| 19 | Server location | PENDING | Supabase Tokyo; Singapore = owner cost/downtime decision |
| 20 | SSR | N/A | signed-in offline-first PWA |
| 21 | Third-party scripts | PENDING | Google Fonts CSS is render-blocking (R6) |
| 22 | Code splitting | PENDING | total JS ~588 KB gz > repo's 450 KB trigger (R4) |
| 23 | Virtualization | N/A | lists server-paged/summarised; p95 route switch < 50 ms at 1x |
| 24 | Selective queries | PENDING | 39 `select *` hits, mostly inside SQL functions; low priority |
| 25 | Pooling | N/A | Supabase manages pooling |
| 26 | Re-renders | N/A | no React; redraw-only-on-change guarded by `check-perf-budget.py` |
| 27 | Browser caching | NOT_MEASURED | versioned service worker; `tests/ui/nav-cache-test.js` PASS manually, browser test is outside engine validate |
| 28 | Load balancing | N/A | managed hosting |
| 29 | Fonts | PENDING | Hind Siliguri + Inter from Google (R6) |
| 30 | RUM | **VERIFIED** | `perf_samples` code path, `tests/unit/perf-samples-test.js` |
| 31 | Low-end device | NOT_MEASURED, **benchmark FAILED** | see below |

## Measured lab baseline (synthetic demo data, headless Chromium, service worker blocked, no network)
`tools/perf-browser-bench.py` (existing repo tool), page switch hash change → content ready, ms:

| Route | 1x p50 / p95 | 4x CPU p50 / p95 | 4x baseline 2026-11-26 (v6.177) p95 |
|---|---|---|---|
| dash | 20 / 20 | 21 / 312 | 37 |
| entry | 23 / 30 | 113 / 162 | 116 |
| cheques | 22 / 25 | 84 / 158 | 111 |
| closing | 21 / 25 | 44 / 67 | 88 |
| cash | 24 / 30 | 113 / 202 | 108 |
| register | 21 / 25 | 69 / 108 | 74 |
| ivdash | 21 / 42 | 176 / 223 | 149 |
| dcol | 21 / 48 | 118 / 174 | 116 |
| dsum | 22 / 37 | 84 / 105 | 96 |
| tallydash | 24 / 38 | 170 / 251 | 92 |

All routes stay under the repo's 600 ms p95 limit. **Start-up long task at 4x CPU:** worst task per run 417, 221, 352, 281, 237, 355, 253 ms (7 direct runs) and ≥1 failing run inside the engine benchmark → the repo's 400 ms limit is breached intermittently (baseline 2026-11-26 was 229 ms at v6.177). This is the first measured regression signal and feeds R4.

Engine receipts (local, `.git/rar-performance/`, not committed): `browser-routes-1x` PASS, p50 21,340 ms / p95 21,414 ms for the whole bench run (budget 60,000); `browser-routes-4x` FAIL (non-zero exit = threshold breach). Regression compare needs a second receipt (NOT_MEASURED).

## Not measured in this pilot (needs separate authorisation)
Production RUM (`perf_summary(7)`), `pg_stat_statements`, cron run times, real signed-in network latency, 50–60 concurrent users, real phones/slow network. Earlier repo evidence (staging 2026-11-26, up to 20 clients, p95 1.9 s at 340k rows) is quoted, not re-measured.
