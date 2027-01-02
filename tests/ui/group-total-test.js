#!/usr/bin/env node
/* Group Finance totals (v6.284): only the approved company list is added. Demo mode, made-up figures.
 *   node tests/ui/group-total-test.js */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", "..");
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
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" })).newPage();
  await page.clock.setFixedTime(new Date("2026-12-24T12:00:00+06:00"));   // P&L opens on the current year: in January it has one month only
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.click("[data-demo^='boss']"); await page.waitForSelector("#d-grp-b .grp-sum", { state: "attached", timeout: 15000 });

  const res = await page.evaluate(() => {
    const co = (company, sales, vouchers) => ({ company, sales, purchase: sales / 2, expense: sales / 10, xexp: 0, vouchers, months: [], top_exp: [], last_vdate: "2026-12-24" });
    const list = [co("Outside Trading", 700000, 5), co("NABIAD-CASH & BANK", 300000, 40), co("Nabiad-Cash & Bank", 300000, 100), co("Nabiad-RM Factory-Vulta, Gausia", 900000, 2),
      co("Nabiad New Factory-Vulta, Gausia", 200000, 50), co("Nabiad Distribution Ltd.", 500000, 80), co("MD. NURUZZAMAN", 400000, 3)];
    const box = document.querySelector("#d-grp-b"), out = [];
    for (const companies of [list, [...list].reverse()]) {   // the server's order must not matter
      grpRender(box, { from: "2026-12-01", to: "2026-12-24", companies });
      out.push({ sums: [...box.querySelectorAll(".grp-sum b")].map(b => b.textContent), left: (box.querySelector(".grp-out") || {}).textContent || "", all: box.textContent, sep: (box.querySelector(".grp-grid.sep") || {}).textContent || "" });
    }
    const names = ["Lalmatia Depo", "N.Zaman Ch.", "N.Zaman Veg. Cr.", "Nabiad Detergent Factory", "Nabiad Distribution Ltd.", "Nabiad New Factory-Vulta, Gausia", "Nabiad Savar Coil Factory",
      "Nabiad-Cash & Bank", "Nabiad-ChawkBazar-2026", "Niramoy Traders- Naogaon", "NABIAD-CASH & BANK", "Nabiad-RM Factory-Vulta, Gausia", "Nabiad CM Factory", "Nabiad Sub-Contact Cosmetics", "EZ Trade Link", "Dragon Mart-Dubai", "NZ Corporation", "MD. NURUZZAMAN"];
    return { out, opts: [...new DOMParser().parseFromString(`<select>${grpOpts(14)}</select>`, "text/html").querySelectorAll("option")].map(o => o.value), shown: tallyShown(names.map(company => ({ company }))).map(c => c.company), seen: [0, 14, 17, 18, "all"].map(grpSeen),
      fmt: [39100000, 110300000, 9999600, 912000, 45000, -45000, 640, 0, null].map(n => barVal(n)).concat([7.44, -1.262, 0, -0.001].map(n => barVal(n, 1))), hits: GRP_CO.map(([re]) => names.filter(n => re.test(n)).length), first: names.map(n => GRP_CO.filter(([re]) => re.test(n)).length), part: [[14, "2026-11-01", "2026-11-30", "full"], [13, "2026-09-01", "2026-09-30", "none"], [13, "2026-10-01", "2026-12-31", "partial"], [13, "2026-12-01", "2026-12-31", "none"], [1, "2026-10-01", "2026-12-31", "partial"]]
        .map(([i, from, to, cov]) => (grpPart(i, { first_vdate: "2026-10-26", cur: { from, to, cov } }, "cur") || { cov: null }).cov),
      want: tkS(1900000), wantP: tkS(950000), wantE: tkS(190000) };
  });
  ok(res.hits.length === 18 && res.hits.every(n => n === 1) && res.first.every(n => n === 1), "18 patterns and 18 Tally companies fit one to one: " + res.hits);
  ok(JSON.stringify(res.part) === '[null,null,"full","none","partial"]', "combined sums: a copy never counts, a late-starting book is not a gap, a period after its last entry and a real gap stay gaps: " + JSON.stringify(res.part));
  ok(res.opts.length === 17 && !res.opts.includes("14") && res.shown.length === 17 && !res.shown.includes("NABIAD-CASH & BANK") && res.shown.includes("Nabiad-Cash & Bank"), "pickers list 17 companies, Cash & Bank once");
  ok(JSON.stringify(res.seen) === "[true,false,true,false,false]", "a saved filter on the copy is refused: " + res.seen);
  ok(res.fmt.join("|") === "3.91Cr|11.03Cr|1.00Cr|9.12L|45,000|−45,000|640|0||7.44%|−1.26%|0.00%|0.00%", "bar values carry their unit with two decimals: " + res.fmt.join("|"));
  res.out.forEach((o, i) => {
    ok(o.sums[0] === res.want && o.sums[1] === res.wantP && o.sums[2] === res.wantE, `order ${i + 1}: totals add the listed companies once: ${o.sums}`);
    ok(o.sums[3] === "4/14", `order ${i + 1}: company count ${o.sums[3]}`);
    ok(o.left.includes("Outside Trading") && !/cash|nuruzzaman/i.test(o.left), `order ${i + 1}: an unknown company is named`);
    ok(o.sep.includes("Nuruzzaman") && !/RM Factory|cash/i.test(o.sep) && !/2nd copy/.test(o.all), `order ${i + 1}: separate books have their own section, the copy of Cash & Bank is nowhere`);
  });
  /* debit red, credit green; Excel cells stay numbers and read Dr / Cr */
  const dc = await page.evaluate(async () => { await loadScript("vendor/xlsx.min.js"); const rows = [["Date", "Debit", "Credit", "Balance (Dr-/Cr+)"], ["2026-01-01", 500, 0, -500], ["2026-01-02", 0, 800.5, 300.5]], ws = XLSX.utils.aoa_to_sheet(rows); xlDrCr(ws, rows);
    const back = XLSX.read(XLSX.write({ SheetNames: ["a"], Sheets: { a: ws } }, { type: "array", bookType: "xlsx" }), { type: "array", cellNF: true }).Sheets.a;
    const box = document.createElement("div"); box.innerHTML = `<i>${ptBalH(-1234)}</i><i>${ptBalH(1234)}</i><i>${tdNet(5, 2)}</i>`; document.body.append(box); const col = [...box.querySelectorAll(".m-dr,.m-cr")].map(e => getComputedStyle(e).color), txt = box.textContent; const probe = v => { box.style.color = `var(${v})`; return getComputedStyle(box).color; }; const want = [probe("--rd"), probe("--gr"), probe("--rd")]; box.innerHTML = `<div class="pt-mk"><div class="d"><span>x</span><b>${drH("5.00")}</b></div></div>${`<div class="rep">${repKpi([["x", drH("5.00")]])}</div>`}`; const big = [...box.querySelectorAll(".m-dr")].every(e => getComputedStyle(e).fontSize === getComputedStyle(e.parentNode).fontSize); box.remove();
    return { big, col, want, txt, d2: back.D2.w, d3: back.D3.w, v: back.D2.v, red: /Red/.test(back.B2.z), green: /Color10/i.test(back.C3.z) }; });
  ok(dc.big, "a coloured amount keeps the size of its tile");
  ok(dc.col.join() === dc.want.join() && dc.txt === "1,234.00 Dr1,234.00 Cr3 Dr", "debit is red, credit green: " + dc.txt);
  ok(dc.d2.trim() === "500.00 Dr" && dc.d3.trim() === "300.50 Cr" && dc.v === -500 && dc.red && dc.green, "Excel: coloured columns, balance reads Dr / Cr, cells stay numbers: " + JSON.stringify(dc));
  /* a month without entries must not shift the comparison under another month */
  const mo = await page.evaluate(async () => { const old = plDemo; plDemo = (...a) => { const d = old(...a); d.companies.forEach(c => { if (c.cmp) c.cmp.months = c.cmp.months.filter(r => +r.m.slice(5) > 3); }); return d; };
    localStorage.setItem(PL_KEY, JSON.stringify({ co: 14 })); location.hash = "#/pl"; await new Promise(r => setTimeout(r, 900)); const set = async (id, x) => { const e = document.querySelector(id); e.value = x; e.dispatchEvent(new Event("change")); await new Promise(r => setTimeout(r, 400)); };
    const co = document.querySelector("#pl-co").value; await set("#pl-c", [...document.querySelector("#pl-c").options].find(o => /year|বছর/.test(o.textContent)).value); document.querySelector("[data-v=mo]").click(); await new Promise(r => setTimeout(r, 400));
    return { co, n: document.querySelector(".pl-bars").children.length, em: [...document.querySelector(".pl-bars").children].map(c => c.querySelector("em.bv") ? 1 : 0).join("") }; });
  ok(mo.co === "all", "P&L with a saved filter on the copy opens on all companies");
  ok(/^0001+$/.test(mo.em), "P&L month chart: comparison months without data stay empty in their own place: " + JSON.stringify(mo));
  if (process.argv[2]) await page.locator("#d-grp-b").screenshot({ path: process.argv[2] });
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
