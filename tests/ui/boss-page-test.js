#!/usr/bin/env node
/* Business status page (v6.285): periods, comparison, figures equal to Profit & Loss, attention, exports, access. Demo mode, made-up figures.
 *   node tests/ui/boss-page-test.js [folder for screenshots] */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", ".."), SHOTS = process.argv[2];
const CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "", SUPABASE_ANON_KEY: "", START_DATE: "2026-11-14", PENDING_ALERT_DAYS: 3, CLOSING_REMIND_HOUR: 17, SKIP_FRIDAY: true };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

(async () => {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]);
    if (u.endsWith("/config.js")) { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(CONFIG); }
    const f = u.startsWith("/dev/") ? path.join(ROOT, "tests", "fixtures", "demo-" + path.basename(u)) : path.join(ROOT, u === "/" ? "index.html" : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch(), base = `http://127.0.0.1:${srv.address().port}/`;
  const open = async (role, viewport, lang = "bn") => {
    const page = await (await browser.newContext({ viewport, serviceWorkers: "block", acceptDownloads: true, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
    await page.addInitScript(l => { try { localStorage.setItem("nabiad_lang", l); } catch { } }, lang); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(base); await page.click(`[data-demo^='${role}']`); await page.waitForSelector("#view > *", { state: "attached" });
    return page;
  };
  const ready = page => page.waitForSelector("#bs-out .pl-kpi", { timeout: 15000 });
  const page = await open("boss", { width: 1440, height: 1000 });

  /* periods and comparisons for a fixed day: Saturday 26 December 2026 */
  const P = await page.evaluate(() => { const t = "2026-12-26", r = {}; for (const [n, g, a, cmp] of [["day", "d", "2026-12-24", "prev"], ["sat", "d", "2026-12-19", "prev"], ["week", "w", "2026-12-20", "prev"], ["weekLy", "w", "2026-12-20", "ly"], ["month", "m", "2026-11-05", "prev"],
    ["monthLy", "m", "2026-11-05", "ly"], ["running", "m", "2026-12-26", "prev"], ["q3", "q", "2026-08-01", "prev"], ["qRun", "q", "2026-12-26", "prev"], ["yRun", "y", "2026-12-26", "prev"], ["jan", "m", "2026-01-31", "prev"]]) { const p = bsPlan({ g, a, cmp }, t); r[n] = [p.mode, p.from, p.to, p.cf, p.ct].join(" "); }
    r.short = (p => [p.mode, p.from, p.to, p.cf, p.ct].join(" "))(bsPlan({ g: "m", a: "2026-03-30", cmp: "prev" }, "2026-03-30")); r.q1 = (p => [p.mode, p.from, p.to, p.cf, p.ct].join(" "))(bsPlan({ g: "q", a: "2027-01-10", cmp: "prev" }, "2027-01-10"));
    r.start = ["d", "w", "m", "q", "y"].map(g => bsStart(g, t)).join(" "); const m = bsPlan({ g: "m", a: "2026-11-30", cmp: "prev" }, t); r.chart = [m.tf, m.tt, m.tcf, m.tct].join(" "); return r; });
  const want = { day: "day 2026-12-24 2026-12-24 2026-12-23 2026-12-23", sat: "day 2026-12-19 2026-12-19 2026-12-17 2026-12-17", week: "day 2026-12-19 2026-12-25 2026-12-12 2026-12-18", weekLy: "day 2026-12-19 2026-12-25 2025-12-20 2025-12-26",
    month: "pl 2026-11-01 2026-11-30 2026-10-01 2026-10-31", monthLy: "pl 2026-11-01 2026-11-30 2025-11-01 2025-11-30", running: "day 2026-12-01 2026-12-25 2026-11-01 2026-11-25", q3: "pl 2026-07-01 2026-09-30 2026-04-01 2026-06-30",
    qRun: "pl 2026-10-01 2026-11-30 2026-07-01 2026-08-31", yRun: "pl 2026-01-01 2026-11-30 2025-01-01 2025-11-30", jan: "pl 2026-01-01 2026-01-31 2025-12-01 2025-12-31", short: "day 2026-03-01 2026-03-29 2026-02-01 2026-02-28", q1: "day 2027-01-01 2027-01-09 2026-10-01 2026-10-09",
    start: "2026-12-24 2026-12-25 2026-11-30 2026-11-30 2026-11-30", chart: "2025-12-01 2026-11-30 2024-12-01 2025-11-30" };
  for (const k in want) ok(P[k] === want[k], `period ${k}: ${P[k]}${P[k] === want[k] ? "" : "  (expected " + want[k] + ")"}`);

  await page.evaluate(() => { location.hash = "#/boss"; }); await ready(page);
  ok(await page.locator('.nav > .ng').first().getAttribute('data-g') === "biz", "Business status is the first collapsible section in the menu, after Dashboard");
  ok(await page.locator('.nav > .ng[data-g="biz"] a').evaluateAll(a => a.map(x => x.dataset.k).join()) === "boss,pl,ratios,bflow,tbal,bsheet", "Boss sees Overview, P&L, Ratios, Balance Flow, Trial Balance and Balance Sheet inside Business status (ROI stays Admin-only)");
  /* the same month on the P&L page gives the same money */
  const same = await page.evaluate(() => { const p = bsPlan({ g: "m", a: bsStart("m", today()), cmp: "prev" }, today()), d = plDemo(p.from, p.to, p.cf, p.ct), a = plCalc(plSum(GRP_CO.map(([re], i) => grpPart(i, d.companies.find(c => re.test(c.company)), "cur"))));
    return { want: [a.sales, a.gross, a.net, a.exp].map(x => "৳ " + plS(x)), got: [...document.querySelectorAll("#bs-out .pl-k > b")].map(b => b.textContent) }; });
  ok(same.want.every((x, i) => same.got[i] === x), `sales, gross, net and expense equal the P&L figures: ${same.got.slice(0, 4)}`);
  ok(same.got.length === 6 && !same.got.slice(0, 5).includes("—"), "six tiles, the Tally ones filled");
  ok(await page.locator("#bs-out tbody tr").count() === await page.evaluate(() => GRP_CO.filter(x => x[4]).length + 1), "company table lists every counted company and the total");
  ok(await page.locator(".bs-s").count() >= 7 && await page.locator(".bs-att [role=listitem]").count() > 0, "sections and attention list are shown");
  ok((await page.locator(".bs-att").innerText()).length > 20 && !/undefined|NaN|null/.test(await page.locator("#view").innerText()), "no undefined, NaN or null on the page");
  if (SHOTS) await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: SHOTS + "/desk-month.png", fullPage: true });

  /* dues: a company whose customers are mostly in credit stays out of the total */
  const due = await page.evaluate(() => { const p = bsPlan({ g: "m", a: bsStart("m", today()), cmp: "prev" }, today()), d = bsPulseDemo(p.to, p.to, p.ct, p.ct).companies, live = d.filter(c => GRP_CO.some(([re, , , , n]) => n && re.test(c.company)) && c.cur.cov !== "none"), good = live.filter(c => c.cur.adv <= c.cur.owed / 2);
    return { left: live.length - good.length, want: "৳ " + plS(good.reduce((s, c) => s + c.cur.owed - c.cur.adv, 0)), got: document.querySelectorAll("#bs-out .pl-k > b")[4].textContent }; });
  ok(due.left === 1 && due.want === due.got, `customer dues total ${due.got}, ${due.left} unmatched company left out`);

  /* every period kind works; next is blocked at the running period; the change of company keeps the period */
  for (const g of ["d", "w", "q", "y", "m"]) { await page.click(`[data-g=${g}]`); await ready(page); const l = await page.textContent("#bs-l"); await page.click("#bs-p"); await ready(page); const l2 = await page.textContent("#bs-l");
    ok(l !== l2 && !/undefined|NaN/.test(await page.locator("#view").innerText()), `${g}: ${l} ‹ ${l2}`); await page.click("#bs-n"); await ready(page); ok(await page.textContent("#bs-l") === l, `${g}: next returns to ${l}`);
    if (SHOTS && (g === "w" || g === "y")) await page.screenshot({ path: `${SHOTS}/desk-${g}.png`, fullPage: true }); }
  for (let i = 0; i < 3 && !(await page.isDisabled("#bs-n")); i++) { await page.click("#bs-n"); await ready(page); }
  ok(await page.isDisabled("#bs-n") && (await page.locator("#bs-out thead").textContent()).match(/ক্রয়|Purchase/), "running month: next is off, and purchase is shown instead of profit");
  ok(!(await page.locator("#bs-out .pl-k").first().innerText()).includes("%") && (await page.textContent("#bs-sum")).includes("30-11-2026"), "Tally entries end before this period: marked incomplete, no % change");
  await page.click("#bs-p"); await ready(page);
  await page.locator(".bs-co").nth(1).click(); ok(await page.inputValue("#bs-o") === "1" && await page.locator("#bs-out tbody tr").count() === 1, "a company name filters the page to that company");
  await page.selectOption("#bs-o", "all"); await page.selectOption("#bs-c", "ly"); await ready(page);
  ok(!(await page.locator("#bs-out .pl-k").first().innerText()).includes("%") && await page.locator("#bs-sum .pl-pill.am").count() >= 1, "last year lacks some companies: no misleading % for the group, and the page says why");
  await page.selectOption("#bs-c", "prev"); await ready(page);

  /* exports */
  const file = async id => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.click("#bs-" + id)]); const f = path.join(SHOTS || require("os").tmpdir(), "bs-" + id + path.extname(d.suggestedFilename())); await d.saveAs(f); return [d.suggestedFilename(), fs.readFileSync(f)]; };
  const [pn, pb] = await file("pdf"); ok(pn.endsWith(".pdf") && pb.subarray(0, 5).toString() === "%PDF-" && /\/Count 2 /.test(pb.toString("latin1")), `PDF with 2 pages: ${pn}, ${Math.round(pb.length / 1024)} KB`);
  const [sn, sb2] = await file("img"); ok(sn.endsWith(".png") && sb2.length > 50000, `Snapshot: ${sn}`);
  const [xn, xb] = await file("xl"); const XLSX = require(path.join(ROOT, "vendor", "xlsx.min.js")), wb = XLSX.read(xb);
  ok(wb.SheetNames.join() === "Summary,Companies,Months,Attention,Sections" && typeof wb.Sheets.Companies.B2.v === "number", `Excel: ${xn}, ${wb.SheetNames.join(", ")}`);
  ok(await page.evaluate(() => { let n = 0; window.print = () => n++; document.querySelector("#bs-pr").click(); return new Promise(r => setTimeout(() => r(n === 1 && document.querySelectorAll(".printonly .rep").length === 2), 2500)); }), "Print opens the two A4 sheets");
  ok(!page.errs.length, "no page errors " + page.errs.join(" | "));

  const ph = await open("boss", { width: 390, height: 844 }); await ph.evaluate(() => { location.hash = "#/boss"; }); await ready(ph);
  ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone: no sideways scroll");
  if (SHOTS) { await ph.waitForTimeout(1500); await ph.screenshot({ path: SHOTS + "/phone.png", fullPage: true }); await page.evaluate(() => setTheme("dark")); await page.waitForTimeout(500); await page.screenshot({ path: SHOTS + "/desk-dark.png" }); }
  const st = await open("staff", { width: 1280, height: 900 }); ok(await st.evaluate(() => !allowed().includes("boss")) && !(await st.locator('[data-k="boss"]').count()), "staff do not see the page");
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
