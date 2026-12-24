# Performance Audit & Readiness

Commit `55a4061035ab9e111ad772c4c5e4a2b144019575` · profile `financial-tally` · overall **REVIEW** · readiness **24%** (5 verified of 21 applicable).

| Total | Applicable | Verified | Pending | Not measured | Not applicable |
|---:|---:|---:|---:|---:|---:|
| 31 | 21 | 5 | 7 | 9 | 10 |

## Techniques

| ID | Technique | Status | Implementation | Evidence | Reason |
|---|---|---|---|---|---|
| PERF-01 | Skeleton Loading Screens | VERIFIED | CLAIMED | benchmark:browser-routes-1x (VALID) | Owner declared applicable or implemented |
| PERF-02 | Modern Image Formats | NOT_APPLICABLE | NONE | — | Owner: No content images; only PWA manifest/touch icons, which must be PNG |
| PERF-03 | API Request Deduplication | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-04 | Search Debouncing | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-05 | Pagination | VERIFIED | CLAIMED | tests/unit/fetch-paged-test.js (VALID) | Owner declared applicable or implemented |
| PERF-06 | CDN Integration | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-07 | Background Job Queues | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-08 | Fix N+1 Queries | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-09 | Response Compression | NOT_APPLICABLE | DETECTED | — | Owner: No own server: GitHub Pages and Supabase compress responses |
| PERF-10 | Redis Caching | NOT_APPLICABLE | NONE | — | Owner: No own server; Postgres snapshot tables plus client cache cover the need |
| PERF-11 | Dependency Optimization | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-12 | API Timeouts | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-13 | AI Response Streaming | NOT_APPLICABLE | NONE | — | Owner: No AI features in the app |
| PERF-14 | Optimistic UI Updates | VERIFIED | CLAIMED | tests/unit/security-outbox-test.js (VALID) | Owner declared applicable or implemented |
| PERF-15 | Lazy Loading | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-16 | Parallel Requests | VERIFIED | CLAIMED | tests/unit/fetch-paged-test.js (VALID) | Owner declared applicable or implemented |
| PERF-17 | Database Indexing | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-18 | OpenTelemetry | NOT_APPLICABLE | NONE | — | Owner: Static PWA + managed Supabase; in-app RUM (perf_samples) used instead |
| PERF-19 | Server Location Optimization | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-20 | Server-Side or Build-Time Rendering | NOT_APPLICABLE | NONE | — | Owner: Signed-in offline-first PWA with no public SEO pages; SSR would break offline start |
| PERF-21 | Third-Party Script Optimization | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-22 | JavaScript Code Splitting | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-23 | List Virtualization | NOT_APPLICABLE | NONE | — | Owner: Lists are server-paged or summarised; bench p95 page switch under 50 ms at 1x |
| PERF-24 | Selective Database Queries | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-25 | Database Connection Pooling | NOT_APPLICABLE | NONE | — | Owner: Browser talks to PostgREST; Supabase manages DB pooling |
| PERF-26 | Prevent Unnecessary Re-renders | NOT_APPLICABLE | NONE | — | Owner: No React; quietReload redraws only on change (guarded by check-perf-budget.py) |
| PERF-27 | Browser Caching | NOT_MEASURED | CLAIMED | — | Owner declared applicable or implemented |
| PERF-28 | Load Balancing | NOT_APPLICABLE | NONE | — | Owner: Managed hosting (Pages, Supabase); no own servers |
| PERF-29 | Font Optimization | PENDING | PLANNED | — | Owner declared applicable or planned |
| PERF-30 | Real User Monitoring (RUM) | VERIFIED | CLAIMED | tests/unit/perf-samples-test.js (VALID) | Owner declared applicable or implemented |
| PERF-31 | Low-End Device & Network Testing | NOT_MEASURED | CLAIMED | benchmark:browser-routes-4x (FAILED) | Owner declared applicable or implemented |

## Optimization roadmap

| # | ID | Technique | Status | Impact | Effort | Risk | Opportunities | Action |
|---:|---|---|---|---|---|---|---:|---|
| 1 | PERF-08 | Fix N+1 Queries | NOT_MEASURED | high | medium | medium | 2 | Record a test or benchmark that proves the existing implementation |
| 2 | PERF-12 | API Timeouts | PENDING | high | low | low | 0 | Measure a baseline, then make the smallest reversible change and re-measure |
| 3 | PERF-04 | Search Debouncing | NOT_MEASURED | medium | low | low | 0 | Record a test or benchmark that proves the existing implementation |
| 4 | PERF-17 | Database Indexing | NOT_MEASURED | high | medium | high | 0 | Record a test or benchmark that proves the existing implementation |
| 5 | PERF-24 | Selective Database Queries | PENDING | medium | low | medium | 39 | Measure a baseline, then make the smallest reversible change and re-measure |
| 6 | PERF-07 | Background Job Queues | NOT_MEASURED | high | high | high | 0 | Record a test or benchmark that proves the existing implementation |
| 7 | PERF-15 | Lazy Loading | PENDING | medium | low | low | 0 | Measure a baseline, then make the smallest reversible change and re-measure |
| 8 | PERF-27 | Browser Caching | NOT_MEASURED | medium | low | medium | 0 | Record a test or benchmark that proves the existing implementation |
| 9 | PERF-31 | Low-End Device & Network Testing | NOT_MEASURED | medium | medium | low | 0 | Record a test or benchmark that proves the existing implementation |
| 10 | PERF-03 | API Request Deduplication | NOT_MEASURED | medium | medium | medium | 0 | Record a test or benchmark that proves the existing implementation |
| 11 | PERF-06 | CDN Integration | NOT_MEASURED | medium | medium | medium | 0 | Record a test or benchmark that proves the existing implementation |
| 12 | PERF-21 | Third-Party Script Optimization | PENDING | medium | low | medium | 0 | Measure a baseline, then make the smallest reversible change and re-measure |
| 13 | PERF-22 | JavaScript Code Splitting | PENDING | medium | medium | medium | 0 | Measure a baseline, then make the smallest reversible change and re-measure |
| 14 | PERF-29 | Font Optimization | PENDING | low | low | low | 0 | Measure a baseline, then make the smallest reversible change and re-measure |
| 15 | PERF-11 | Dependency Optimization | NOT_MEASURED | low | medium | medium | 0 | Record a test or benchmark that proves the existing implementation |
| 16 | PERF-19 | Server Location Optimization | PENDING | low | high | high | 0 | Measure a baseline, then make the smallest reversible change and re-measure |

## Budgets and regressions

- Budget `browser-routes-1x` p95 ≤ 60000 ms: **PASS** (observed 21413.693)
- Budget `browser-routes-4x` p95 ≤ 90000 ms: **NOT_MEASURED** (observed None)
- Regression `browser-routes-1x`: **NOT_MEASURED** Two receipts required
- Regression `browser-routes-4x`: **NOT_MEASURED** Two receipts required

## Static opportunities (potential, unverified)

- select-star: 39
- query-in-loop: 2
- blocking-third-party-script: 0
- image-without-lazy: 0
- large-image: 1
- large-script: 0

## Limits

Static detection is a hint, not proof. VERIFIED needs current passing test evidence or a current passing local benchmark receipt. Lab timings are not real-user, production or load-test results; database, network, browser and production metrics need separate authorized access and evidence.
