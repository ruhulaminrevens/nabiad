# Performance applicability overrides — for owner approval

All 31 rows in `.rar-ai/performance.json` were **proposed by the implementing agent** on 2026-12-14. The engine prints them as "Owner:" because it reads the file, not because the owner wrote them. Nothing below is approved yet.

How to decide: tick **Approve**, or write the change. To change a row, edit `.rar-ai/performance.json` (`applicability`, `implementation`, `reason`, `evidence`) in a reviewed commit; the engine recomputes. Counts at the pilot head: 21 applicable, 5 verified, 7 pending, 9 not measured, 10 not applicable.

| ID | Technique | Engine default (no config) | Proposed applicability / implementation | Result now | Reason (proposed) | Owner decision |
|---|---|---|---|---|---|---|
| PERF-01 | Skeleton Loading Screens | NOT_MEASURED | applicable / implemented | VERIFIED | Route skeletons (.skel); bench times hash change until skeleton is gone | ☐ Approve ☐ Change |
| PERF-02 | Modern Image Formats | PENDING | not_applicable / auto | NOT_APPLICABLE | No content images; only PWA manifest/touch icons, which must be PNG | ☐ Approve ☐ Change |
| PERF-03 | API Request Deduplication | NOT_APPLICABLE | applicable / implemented | NOT_MEASURED | Tally reads single-flight + bounded per-user cache (tdRpc); no unit test yet | ☐ Approve ☐ Change |
| PERF-04 | Search Debouncing | NOT_MEASURED | applicable / implemented | NOT_MEASURED | Debounced search in parties, reconcile, tally, collection, cash; no unit test yet | ☐ Approve ☐ Change |
| PERF-05 | Pagination | NOT_MEASURED | applicable / implemented | VERIFIED | fetchPaged bounded pages, same rows and order | ☐ Approve ☐ Change |
| PERF-06 | CDN Integration | NOT_MEASURED | applicable / implemented | NOT_MEASURED | GitHub Pages CDN for public static files; live headers not measured here | ☐ Approve ☐ Change |
| PERF-07 | Background Job Queues | NOT_APPLICABLE | applicable / implemented | NOT_MEASURED | pg_cron snapshot refresh and Tally posting queue; covered by tests/db (bash runner, outside validate) | ☐ Approve ☐ Change |
| PERF-08 | Fix N+1 Queries | PENDING | applicable / implemented | NOT_MEASURED | App aggregates via RPC; the 2 static hits are in tools/perf-staging/bench.py, not app code | ☐ Approve ☐ Change |
| PERF-09 | Response Compression | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | No own server: GitHub Pages and Supabase compress responses | ☐ Approve ☐ Change |
| PERF-10 | Redis Caching | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | No own server; Postgres snapshot tables plus client cache cover the need | ☐ Approve ☐ Change |
| PERF-11 | Dependency Optimization | NOT_APPLICABLE | applicable / implemented | NOT_MEASURED | No npm runtime deps; xlsx/exceljs/html2canvas/OCR load on demand; CI gzip budgets | ☐ Approve ☐ Change |
| PERF-12 | API Timeouts | NOT_APPLICABLE | applicable / planned | PENDING | Admin role statement_timeout 8s and client abort exist; authenticated role timeout not set (R3) | ☐ Approve ☐ Change |
| PERF-13 | AI Response Streaming | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | No AI features in the app | ☐ Approve ☐ Change |
| PERF-14 | Optimistic UI Updates | NOT_APPLICABLE | applicable / implemented | VERIFIED | Offline Outbox saves locally first and flushes atomically per user | ☐ Approve ☐ Change |
| PERF-15 | Lazy Loading | PENDING | applicable / planned | PENDING | Heavy vendor libs lazy; all 18 app scripts still load for every role (R4) | ☐ Approve ☐ Change |
| PERF-16 | Parallel Requests | NOT_APPLICABLE | applicable / implemented | VERIFIED | fetchPaged requests extra pages in parallel (fewer round trips) | ☐ Approve ☐ Change |
| PERF-17 | Database Indexing | NOT_MEASURED | applicable / implemented | NOT_MEASURED | Indexes + RLS initplan rewrite (PERF_PLAN); production query stats not read in pilot | ☐ Approve ☐ Change |
| PERF-18 | OpenTelemetry | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | Static PWA + managed Supabase; in-app RUM (perf_samples) used instead | ☐ Approve ☐ Change |
| PERF-19 | Server Location Optimization | NOT_APPLICABLE | applicable / planned | PENDING | Supabase in Tokyo; Singapore move is an owner cost/downtime decision | ☐ Approve ☐ Change |
| PERF-20 | Server-Side or Build-Time Rendering | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | Signed-in offline-first PWA with no public SEO pages; SSR would break offline start | ☐ Approve ☐ Change |
| PERF-21 | Third-Party Script Optimization | NOT_APPLICABLE | applicable / planned | PENDING | Google Fonts stylesheet is render-blocking third party (display=swap set) | ☐ Approve ☐ Change |
| PERF-22 | JavaScript Code Splitting | NOT_APPLICABLE | applicable / planned | PENDING | No code splitting; total JS gzip above repo 450 KB trigger (R4) | ☐ Approve ☐ Change |
| PERF-23 | List Virtualization | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | Lists are server-paged or summarised; bench p95 page switch under 50 ms at 1x | ☐ Approve ☐ Change |
| PERF-24 | Selective Database Queries | NOT_MEASURED | applicable / planned | PENDING | A few select(*) on small tables; low priority | ☐ Approve ☐ Change |
| PERF-25 | Database Connection Pooling | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | Browser talks to PostgREST; Supabase manages DB pooling | ☐ Approve ☐ Change |
| PERF-26 | Prevent Unnecessary Re-renders | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | No React; quietReload redraws only on change (guarded by check-perf-budget.py) | ☐ Approve ☐ Change |
| PERF-27 | Browser Caching | NOT_MEASURED | applicable / implemented | NOT_MEASURED | Versioned service-worker cache; nav-cache UI test is browser-only (outside validate) | ☐ Approve ☐ Change |
| PERF-28 | Load Balancing | NOT_APPLICABLE | not_applicable / auto | NOT_APPLICABLE | Managed hosting (Pages, Supabase); no own servers | ☐ Approve ☐ Change |
| PERF-29 | Font Optimization | NOT_APPLICABLE | applicable / planned | PENDING | Two Google font families (Hind Siliguri, Inter) via third-party CSS | ☐ Approve ☐ Change |
| PERF-30 | Real User Monitoring (RUM) | NOT_MEASURED | applicable / implemented | VERIFIED | perf_samples RUM + perf_summary(7) | ☐ Approve ☐ Change |
| PERF-31 | Low-End Device & Network Testing | NOT_MEASURED | applicable / implemented | NOT_MEASURED | 4x CPU throttle lab bench; no real phone or slow network test | ☐ Approve ☐ Change |

Rows that change the score most if rejected: PERF-02/09/10/13/18/20/23/25/26/28 (proposed N/A → would return to the applicable denominator if the owner disagrees) and PERF-01/05/14/16/30 (the five VERIFIED rows; each is backed by a test or benchmark named in the file).
