# 5. UI/UX, Accessibility, PWA & Offline Audit

Demo mode, synthetic fixtures, local Chromium (Playwright 1.63 in the container; CI pins 1.49.1).

| Area | Result | Evidence |
|---|---|---|
| Every page, 3 roles, phone + desktop, light + dark, bn + en | **632 page views, 0 problems** | `tests/ui/ui-smoke-test.js --jobs 4` |
| UI quality ratchet | PASS, no number worse than `tests/ui/ui-audit-baseline.json` | `tests/ui/ui-audit-test.js` |
| Horizontal overflow / scroll (desk, phone, phone-en) | 0 | ratchet totals |
| Controls without accessible name | 0 (desk, phone) | ratchet `noName` |
| Too-small targets | 0 | ratchet `small` |
| Low-contrast elements | 20 desk, 20 phone, 21 desk-dark | ratchet (held at baseline, not improving) → design backlog |
| Font-size variety / button kinds | 218 / 102 (desk) | ratchet; consistency backlog |
| Hard-coded colours in CSS | `inv.css` 24 hex + 16 `!important`, `cashbook.css` 18 hex + 3 `!important` | ratchet CSS counters |
| PWA manifest | `display: standalone`, scope `./`, 4 icons | `manifest.json` |
| Service worker | versioned cache `nabiad-v<VERSION>`, shell re-fetched with `cache: reload` (works around the Pages 10-min CDN cache), core assets pre-cached, stale caches deleted on activate | `sw.js`; `tests/ui/nav-cache-test.js` PASS |
| Offline Outbox | per-user isolation, atomic flush, real two-tab cross-flush exclusion | `security-outbox-test.js` PASS, `outbox-lock-test.js` PASS |
| Full accessibility audit (axe / screen reader) | **NOT RUN** | no axe in the repo; adding it needs review |
| Real Android device, slow network, installed-PWA upgrade | **NOT RUN** | R8 |

Notes: the optional `visual_qa.py` / `impeccable_qa.py` helpers from the template were not run (opt-in; the second downloads an external binary).
