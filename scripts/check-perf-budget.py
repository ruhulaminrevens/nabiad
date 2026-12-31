#!/usr/bin/env python3
"""Performance guard (runs in CI): gzip size budgets for the files every user downloads, plus three code-shape checks
that protect the v6.175-6.177 fixes from being undone by accident. Raise a budget only on purpose, with a measurement."""
import gzip, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
src = root / "src"   # app JS/CSS live in src/ since v6.198
# v6.296: roi.js 12.8 -> 16.3 KB gz (glance, detail cards, richer A4 sheet and Excel), budget 14 -> 18 KB
BUDGET_GZ = {"boot-theme.js": 1_500, "app.js": 290_000, "audit.js": 26_000, "collection.js": 40_000, "parties.js": 16_000, "sales.js": 11_000, "sales-login.js": 6_000, "sales-entry.js": 18_000, "party-requests.js": 13_000, "pl.js": 21_000, "roi.js": 18_000, "boss.js": 15_000, "boss-reports.js": 29_000, "cash.js": 32_000, "reports.js": 20_000, "inv.js": 80_000, "weather.js": 5_000, "dash.js": 11_000, "cashbook.js": 36_000, "tally.js": 36_000, "tally-old.js": 8_000, "reconcile.js": 20_000, "i18n.js": 40_000, "pulsoicon.js": 14_000, "style.css": 60_000, "tally.css": 14_000, "boss.css": 2_000, "pulsoicon.css": 3_000, "admin.css": 8_000, "entry.css": 6_000, "dash.css": 6_000, "tone.css": 4_000, "motion.js": 4_200, "motion.css": 1_500, "polish.css": 5_500, "look.css": 6_500, "rarbot.js": 36_000, "rarbot-talk.js": 30_000}
# v6.290 raised on purpose: pl.js 16,000 -> 21,000 (statement drill-down; measured 19,930 B gz) and polish.css 4,000 -> 5,500 (measured 4,902 B gz)
# v6.297 raised boss-reports.js 24,000 -> 29,000 (measured 27,684 B gz): Tally group walk, stock rules, earlier-period column and company comparison.
# v6.299 raised on purpose: rarbot.js 35,000 -> 36,000 (keeps clear of the sidebar menu; measured 35,415 B gz)
# v6.294 added boss-reports.js (budget 24,000, measured 20,536 B gz) and raised boss.css 1,500 -> 2,000 (measured 1,511 B gz) for the Business status reporting suite & ROI polish
# v6.306 raised on purpose: motion.js 3,500 -> 4,200 (sliding pill, dialog exit; measured 3,706 B gz); added look.css (new colours, fonts, start-up and log in screens; measured 5,414 B gz)
bad = []
for f, cap in BUDGET_GZ.items():
    p = src / f
    if not p.exists(): bad.append(f"{f}: not found in src/ (budgeted file moved or renamed?)"); continue
    n = len(gzip.compress(p.read_bytes(), 9))
    print(f"{f:14s} {n:>8,d} B gz  (budget {cap:,d})")
    if n > cap: bad.append(f"{f}: {n:,d} B gz is over the {cap:,d} B budget")
app = (src / "app.js").read_text(encoding="utf-8"); tally = (src / "tally.js").read_text(encoding="utf-8")
if not re.search(r"function saveCache\(\)\s*{[^}]*setTimeout\(saveCacheNow", app): bad.append("app.js: saveCache() must stay debounced (setTimeout -> saveCacheNow)")
if "quietReload(" not in app: bad.append("app.js: the 30 s refresh must use quietReload (redraw only on change)")
if not re.search(r"const tdRpc = \(name, args\)", tally) or "tdFly" not in tally: bad.append("tally.js: Tally reads must go through tdRpc (single-flight + short cache)")
if re.search(r'\bsb\.rpc\("tally_(overview|voucher_filters|sync_health|recon_shared|recon_coverage|recon_changes)"', tally): bad.append("tally.js: dashboard summaries must not call sb.rpc directly (use tdRpc)")
if bad:
    print("\n".join("FAIL " + b for b in bad)); sys.exit(1)
print("perf budget OK")
