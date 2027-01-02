#!/usr/bin/env node
/* v6.290 MIS dashboards (demo mode, made-up figures, no network):
 *   1. sidebar: a hovered menu item stays inside the menu, clear of the scrollbar lane, and does not slide sideways
 *   2. one KPI tile size on Business status, Profit & Loss, Company ROI and Tally Dashboard
 *   3. Profit & Loss: a head opens into companies, a company into its Tally groups, a group into its ledgers, and the parts add up
 *   4. a Business status tile opens the same months on Profit & Loss with that head open
 *   5. cards in a row are as tall as the tallest (Business status, Company ROI), and a ROI month column opens that month
 *   node tests/ui/mis-dashboard-test.js [folder for screenshots] */
"use strict";
const fs = require("fs"), { chromium } = require("playwright"), { serve } = require("./ui-smoke-test.js");
const SHOTS = process.argv[2]; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const num = s => { const t = String(s || "").replace(/[,\s৳]/g, ""); if (!t || t === "—") return null; return (t.startsWith("−") || t.startsWith("-") ? -1 : 1) * +t.replace(/^[−-]/, ""); };

async function open(browser, base, width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 1.5 : 1 });
  await ctx.addInitScript(() => { localStorage.setItem("nabiad_lang", "en"); localStorage.removeItem("nabiad_pl"); }); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(String(e)));
  await p.clock.setFixedTime(new Date("2026-12-24T12:00:00+06:00"));   // a year with its months: in January the charts have one month only
  await p.goto(base); await p.click("[data-demo^='admin']"); await p.waitForSelector(".shell"); await p.waitForTimeout(400); await p.keyboard.press("Escape");
  p.go = async (k, sel) => { await p.evaluate(h => { location.hash = h; }, "#/" + k); await p.waitForSelector(sel, { timeout: 15000 }); if (await p.$(".modal")) { await p.keyboard.press("Escape"); await p.waitForTimeout(150); } await p.waitForTimeout(250); };
  p.shot = async n => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };
  return p;
}
/* every visible icon, measured with the 48 px safety net in polish.css switched off, so an icon that has no size rule of its own shows up (v6.290: the P&L hint icon filled the card) */
const icons = async (p, where) => {
  const big = await p.evaluate(() => { const st = document.createElement("style"); st.textContent = "svg{max-width:none!important;max-height:none!important}"; document.head.appendChild(st);
    const out = [...document.querySelectorAll("svg.pulsoicon, svg[viewBox='0 0 24 24']")].filter(s => s.getClientRects().length).map(s => { const r = s.getBoundingClientRect(), c = s.closest("[class]:not(svg):not(svg *)"); return { w: Math.round(r.width), h: Math.round(r.height), at: c ? c.tagName.toLowerCase() + "." + [...c.classList].join(".") : "?" }; }).filter(x => x.w > 40 || x.h > 40);
    st.remove(); return out; });
  ok(!big.length, `${where}: no icon over 40 px ${big.slice(0, 4).map(x => x.w + "x" + x.h + " in " + x.at).join(", ")}`);
};
const tileHeights = p => p.$$eval(".pl-kpi .pl-k, .td-root .as-metrics .as-kpi", ts => ts.filter(t => t.offsetWidth).map(t => Math.round(t.getBoundingClientRect().height)));

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
  const p = await open(browser, base, 1440);

  /* 1. sidebar */
  /* every visible menu row: plain links, group headers and the links of an open group (headless Chromium hides scrollbars, so the lane can be 0) */
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); await p.keyboard.press("Escape");
  const links = (await p.$$(".side .nav:not(.navfix) :is(a, .ng-h)")).slice(0, 40);
  let worst = null, seen = 0;
  for (const a of links) {
    const shown = await a.evaluate(el => !el.closest(".ng:not(.open) > .ng-b") && el.getBoundingClientRect().height > 0);
    if (!shown) continue;
    await a.scrollIntoViewIfNeeded().catch(() => {}); if (!(await a.hover({ timeout: 2000 }).then(() => true, () => false))) continue; await p.waitForTimeout(60); seen++;
    const g = await a.evaluate(el => { const nav = el.closest(".nav"), n = nav.getBoundingClientRect(), r = el.getBoundingClientRect(), lane = nav.offsetWidth - nav.clientWidth, cs = getComputedStyle(el);
      /* a ring drawn outside the row (box-shadow spread, outline with offset) counts as part of it */
      const ring = Math.max(0, ...cs.boxShadow.split(/,(?![^(]*\))/).filter(x => !/inset/.test(x) && x.trim() !== "none").map(x => { const n = (x.replace(/rgba?\([^)]*\)|color-mix\([^)]*\)|[a-z]+\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).map(parseFloat); return (n[0] || 0) + (n[2] || 0) + (n[3] || 0); }),
        cs.outlineStyle !== "none" ? parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset) : 0);
      return { gap: Math.round(n.right - lane - r.right - ring), ring, lane, t: cs.transform, name: el.textContent.trim().slice(0, 20) }; });
    if (!worst || g.gap < worst.gap) worst = g;
    if (g.t !== "none") { worst = { ...g, gap: -99 }; break; }
  }
  ok(seen >= 5, `sidebar: ${seen} menu rows hovered`);
  ok(worst && worst.gap >= 4, `sidebar: hovered items, with any ring around them (${worst && worst.ring} px), stay ${worst && worst.gap} px clear of the scrollbar lane (${worst && worst.lane} px), no sideways move (${worst && worst.name})`);
  if (SHOTS) { await links[Math.min(6, links.length - 1)].hover({ timeout: 2000 }).catch(() => {}); await p.screenshot({ path: `${SHOTS}/sidebar-hover.png`, clip: { x: 0, y: 0, width: 280, height: 900 } }); }

  /* 2 + 3. Profit & Loss */
  await p.go("pl", "#pl-out .pl-kpi");
  let hs = await tileHeights(p);
  ok(hs.length === 6 && Math.max(...hs) - Math.min(...hs) <= 2 && Math.max(...hs) <= 112, `P&L: six tiles of one height ${hs.join(", ")}`);
  const tile = await p.$("[data-dd='sales']");
  ok(!!tile, "P&L: the Sales tile is a button");
  await tile.click(); await p.waitForSelector("tr.pl-dd.l1");
  const head = await p.$eval("[data-ddx='h:sales']", b => b.closest("tr").querySelector("td").textContent);
  const cos = await p.$$eval("tr.pl-dd.l1", rs => rs.map(r => r.querySelector("td").textContent));
  ok(cos.length >= 3 && Math.abs(cos.reduce((s, x) => s + num(x), 0) - num(head)) <= cos.length, `P&L: Sales ${head} = sum of ${cos.length} company rows`);
  ok(await p.$eval("[data-dd='sales']", b => b.getAttribute("aria-expanded")) === "true", "P&L: the tile shows that Sales is open");
  await p.click("tr.pl-dd.l1 [data-ddx^='c:sales:']"); await p.waitForSelector("tr.pl-dd.l2 [data-ddx^='g:sales:']");
  const coVal = await p.$eval("tr.pl-dd.l1:has([aria-expanded='true']) td", td => td.textContent);
  const grs = await p.$$eval("tr.pl-dd.l2", rs => rs.filter(r => r.querySelector("[data-ddx^='g:']")).map(r => r.querySelector("td").textContent));
  ok(grs.length >= 2 && Math.abs(grs.reduce((s, x) => s + num(x), 0) - num(coVal)) <= 1 && !(await p.$("tr.pl-dd.pl-dm td")), `P&L: the company's ${grs.length} Tally groups add up to ${coVal}, no difference row`);
  await p.click("tr.pl-dd.l2 [data-ddx^='g:sales:']"); await p.waitForSelector("tr.pl-dd.l3");
  ok(await p.$$eval("tr.pl-dd.l3", rs => rs.length) >= 1, "P&L: a group opens into its ledgers");
  await p.shot("desk-pl-drill");
  await p.click("[data-ddx='h:sales']");
  ok(!(await p.$("tr.pl-dd")), "P&L: closing the head closes everything under it");
  /* a company with a stock figure: Closing stock opens with its date and a note that groups and items are not sent yet */
  await p.selectOption("#pl-co", "1"); await p.waitForSelector("[data-ddx='h:close_stock']");
  await p.click("[data-ddx='h:close_stock']"); await p.waitForSelector("tr.pl-dm");
  ok(/Bridge/.test(await p.$$eval("tr.pl-dm", rs => rs.map(r => r.textContent).join(" "))), "P&L: closing stock opens with its date and a note that groups and items are not sent yet");
  await p.click("[data-ddx='h:close_stock']");
  await p.selectOption("#pl-co", "3"); await p.waitForSelector("#pl-stb");
  await p.click("[data-ddx='h:iexp']"); await p.waitForSelector("tr.pl-dd.l1 [data-ddx^='g:iexp:3:']");
  ok(await p.$$eval("tr.pl-dd.l1 [data-ddx^='g:iexp:3:']", b => b.length) >= 2, "P&L: one company opens straight into its Tally groups");
  await icons(p, "P&L with rows opened");
  await p.shot("desk-pl-company");

  /* 4. Business status → Profit & Loss */
  await p.evaluate(() => localStorage.removeItem("nabiad_pl"));
  await p.go("boss", "#bs-out .pl-kpi");
  hs = await tileHeights(p);
  ok(hs.length >= 5 && Math.max(...hs) - Math.min(...hs) <= 2 && Math.max(...hs) <= 112, `Business status: tiles of one height ${hs.join(", ")}`);
  const grid = await p.$$eval(".bs-grid > .card", cs => cs.map(c => Math.round(c.getBoundingClientRect().height)));
  ok(grid.length === 2 && Math.abs(grid[0] - grid[1]) <= 2, `Business status: chart and attention cards equally tall ${grid.join(", ")}`);
  await icons(p, "Business status");
  await p.shot("desk-boss");
  await p.click("[data-pl='sales']"); await p.waitForFunction(() => location.hash === "#/pl"); await p.waitForSelector("tr.pl-dd.l1", { timeout: 15000 });
  ok(await p.$eval("[data-ddx='h:sales']", b => b.getAttribute("aria-expanded")) === "true", "Business status: the Sales tile opens Profit & Loss with Sales broken down");

  /* 5. Company ROI (v6.296: no trend lines on tiles, full labels, glance + month chart, three detail cards that agree with the figures) */
  await p.go("roi", "#pl-out .pl-kpi");
  hs = await tileHeights(p);
  ok(hs.length === 8 && Math.max(...hs) - Math.min(...hs) <= 2 && Math.max(...hs) <= 112, `ROI: eight tiles of one height ${hs.join(", ")}`);
  const roiRow = sel => p.$$eval(sel, cs => cs.map(c => Math.round(c.getBoundingClientRect().height)));
  for (const [sel, n] of [[".ro-top > .card", 2], [".ro-three > .card", 3]]) { const h = await roiRow(sel); ok(h.length === n && Math.max(...h) - Math.min(...h) <= 2, `ROI: ${sel} equally tall ${h.join(", ")}`); }
  const roiCut = await p.$$eval(".ro-kpi small, .ro-kpi i, .ro-kpi b", es => es.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
  ok(!roiCut.length && !(await p.$(".ro-kpi .pl-spk")), `ROI: tile names in full, no small trend lines ${roiCut.join(", ")}`);
  /* the detail cards agree with the figures above them */
  const rnum = t => { const m = t.replace(/[৳,\s]/g, "").replace("−", "-").match(/(-?[\d.]+)(Cr|L|%)?/); return +m[1] * ({ Cr: 1e7, L: 1e5 }[m[2]] || 1); };
  const wh = (await p.$$eval(".ro-wh li b", es => es.map(e => e.textContent))).map(rnum), whT = rnum(await p.$eval(".ro-tt b", e => e.textContent)), whP = (await p.$$eval(".ro-wh li small", es => es.map(e => e.textContent))).map(rnum);
  ok(wh.length === 3 && Math.abs(wh.reduce((a, b) => a + b, 0) - whT) < 2e5 && Math.abs(whP.reduce((a, b) => a + b, 0) - 100) < .03, `ROI: the parts add up to the investment ${wh.join("+")} = ${whT}`);
  const hero = await p.$eval(".ro-hero b", e => e.textContent), drv = await p.$eval(".ro-li .eq b", e => e.textContent), dv = (await p.$$eval(".ro-three > .card:nth-child(2) .ro-li b", es => es.map(e => e.textContent))).map(rnum);
  ok(hero === drv && Math.abs(dv[0] * dv[1] - dv[2]) < .06, `ROI: margin x turnover = ROI ${dv.slice(0, 3).join(" ")}`);
  await p.click("[data-k=debt]"); ok(await p.$eval("[data-k=debt]", b => b.getAttribute("aria-pressed") === "true" && document.activeElement === b) && (await p.$$("#ro-tr [data-rm] .bv")).length > 0, "ROI: the chart changes to dues and keeps the focus"); await p.click("[data-k=roi]");
  /* the sheet and Excel: same figures, one full-width table when there is no closed month, sections named, no HTML */
  await p.evaluate(() => { window.__ps = printSheet; window.__ex = exportXlsx; printSheet = h => { window.__h = h; }; exportXlsx = async o => { window.__x = o; }; });
  await p.click("#ro-pdf"); await p.click("#ro-xl"); await p.waitForFunction(() => window.__x);
  const xs = await p.evaluate(() => ({ h: window.__h, a: window.__x.Analysis, j: JSON.stringify(window.__x) }));
  ok(xs.h.includes(hero) && xs.a.filter(r => r.length === 1).length === 3 && !/<\w|&amp;|NaN|undefined/.test(xs.j), "ROI: sheet shows the same ROI; Excel analysis has three named parts and no HTML");
  await p.evaluate(() => { printSheet = window.__ps; exportXlsx = window.__ex; });
  await icons(p, "ROI");
  await p.shot("desk-roi");
  const m = await p.$eval("[data-rm]", b => b.dataset.rm); await p.click(`[data-rm='${m}']`); await p.waitForFunction(x => document.querySelector("#ro-m")?.value === x, m, { timeout: 10000 }).catch(() => {});
  ok(await p.$eval("#ro-m", i => i.value) === m, `ROI: a month column opens that month (${m})`);

  /* 5b. Boss reporting suite: Ratio Analysis, Balance Flow (Cash & Fund Flow), Trial Balance, Balance Sheet */
  for (const [k, sel] of [["ratios", "#ra-out .pl-kpi"], ["bflow", "#bf-out .pl-kpi"], ["tbal", "#tb-out .pl-kpi"], ["bsheet", "#bsh-out .pl-kpi"]]) {
    await p.go(k, sel);
    hs = await tileHeights(p);
    ok(hs.length === 4 && Math.max(...hs) - Math.min(...hs) <= 2 && Math.max(...hs) <= 112, `${k}: four tiles of one height ${hs.join(", ")}`);
    await icons(p, k);
  }
  /* v6.297: ratios compare with an earlier period, and the combined view opens a company */
  await p.go("ratios", "#ra-out .br-ratio"); await p.waitForFunction(() => !/…/.test(document.querySelector("#ra-out .br-ratio tbody")?.textContent || "…"), null, { timeout: 15000 });
  ok(await p.$$eval("#ra-out .br-ratio", ts => ts.length === 4 && ts.every(t => t.rows[0].cells.length === t.rows[1].cells.length && getComputedStyle(t).display === "table")), "Ratio Analysis: four tables with matching columns");
  await p.selectOption("#ra-co", "all"); await p.waitForSelector("[data-rco]"); ok(await p.$$eval("[data-rco]", b => b.length) >= 10, "Ratio Analysis: combined view lists the companies");
  await p.click("[data-rco='1']"); await p.waitForFunction(() => document.querySelectorAll("#ra-out .br-ratio").length === 4, null, { timeout: 15000 }); ok(await p.$eval("#ra-co", s => s.value) === "1", "Ratio Analysis: a company name opens that company");
  await p.go("bflow", "#bf-out .pl-kpi");
  await p.click('[data-tab="fund"]'); await p.waitForSelector("#bf-out table");
  ok(/Working Capital|ওয়ার্কিং ক্যাপিটাল/.test(await p.textContent("#bf-out")), "Balance Flow: Fund Flow tab renders Working Capital schedule");

  /* 2. Tally Dashboard tiles */
  await p.go("tallydash", ".td-root .as-metrics .as-kpi");
  hs = await tileHeights(p);
  ok(hs.length >= 6 && Math.max(...hs) <= 120, `Tally Dashboard: tiles at most 120 px ${hs.join(", ")}`);
  await icons(p, "Tally Dashboard");
  await p.shot("desk-tally");
  ok(!p.errs.length, `desktop: no page error ${p.errs.join(" | ")}`);

  /* phone */
  const q = await open(browser, base, 390, 860);
  await q.go("pl", "#pl-out .pl-kpi");
  const cols = await q.$$eval(".pl-kpi .pl-k", ts => new Set(ts.map(t => Math.round(t.getBoundingClientRect().left))).size);
  ok(cols === 2, `phone P&L: tiles in two columns (${cols})`);
  await q.click("[data-dd='exp']"); await q.waitForSelector("tr.pl-dd.l1");
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "phone P&L: opening expenses causes no sideways scroll");
  await icons(q, "phone P&L");
  await q.shot("phone-pl-drill");
  await q.go("boss", "#bs-out .pl-kpi"); await q.shot("phone-boss");
  await q.go("roi", "#pl-out .pl-kpi"); await q.shot("phone-roi");
  /* v6.310: Trial Balance name column: no word and no "(5)" count breaks over two lines, every group open (after a hyphen, as in Stock-in-Hand, is a normal break) */
  await q.go("tbal", "#tb-out .pl-t"); await q.click("#tb-ex"); while (await q.locator("#tb-out [data-s][aria-expanded=false]").count()) await q.locator("#tb-out [data-s][aria-expanded=false]").first().click();
  const split = await q.$$eval("#tb-out .pl-t tbody th", ths => ths.flatMap(th => { const out = [], tw = document.createTreeWalker(th, NodeFilter.SHOW_TEXT); let n, m; while ((n = tw.nextNode())) { const re = /[^\s-]+/g; while ((m = re.exec(n.data))) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (new Set([...g.getClientRects()].map(r => Math.round(r.top))).size > 1) out.push(m[0]); } } return out; }));
  ok(await q.locator("#tb-out tr.pl-dd.l2").count() > 0 && !split.length, `phone Trial Balance: no name breaks inside a word ${split.join(", ")}`);
  const cutOp = await q.$eval("#tb-out .rep-scroll", b => { const r = b.getBoundingClientRect().right; return [...b.querySelectorAll("tbody td:nth-child(2)")].filter(t => { const g = document.createRange(); g.selectNodeContents(t); return g.getBoundingClientRect().right > r; }).length; });
  ok(!cutOp, `phone Trial Balance: Opening fits beside the names (${cutOp} cut)`);
  await q.shot("phone-tbal");
  ok(!q.errs.length, `phone: no page error ${q.errs.join(" | ")}`);

  /* 7. v6.292: tiles fill their rows, no amount is cut, report total row readable in the dark theme, chart dates apart */
  const rowsOf = (pg, sel) => pg.$$eval(sel, ts => { const m = {}; ts.filter(t => t.offsetWidth).forEach(t => { m[t.offsetTop] = (m[t.offsetTop] || 0) + 1; }); return Object.values(m); });
  const cut = (pg, sel) => pg.$$eval(sel, bs => bs.filter(b => b.offsetWidth).filter(b => { const g = document.createRange(); g.selectNodeContents(b); const r = g.getBoundingClientRect(), c = b.closest(".dcx-stat,.sn-kp").getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.right > c.right - 4; }).map(b => b.textContent.trim()));
  for (const w of [820, 1180, 1366, 1600, 1920]) { const r = await open(browser, base, w);
    for (const [k, sel, tile] of [["boss", "#bs-out .pl-kpi", ".pl-kpi .pl-k"], ["pl", "#pl-out .pl-kpi", ".pl-kpi .pl-k"], ["roi", "#pl-out .ro-kpi", ".pl-kpi .pl-k"], ["tallydash", ".td-root .as-metrics .as-kpi", ".td-root .as-metrics .as-kpi"]]) {
      await r.go(k, sel); const rows = await rowsOf(r, tile); ok(rows.length && new Set(rows).size === 1, `${w}px ${k}: tile rows even (${rows.join("+")})`); }
    const over = await r.evaluate(() => { const c = document.querySelectorAll(".td-root .td-cols")[1], ls = [...c.querySelectorAll("small")]; return { n: ls.length, wrap: ls.filter(l => l.scrollWidth > l.clientWidth + 1 || l.getBoundingClientRect().width > l.parentElement.getBoundingClientRect().width + 1).length, hid: c.scrollWidth - c.clientWidth }; });
    ok(over.n > 20 && !over.wrap && (w < 1300 || over.hid <= 1), `${w}px Tally Dashboard: ${over.n} chart dates, ${over.wrap} overlapping, ${over.hid} px hidden`);
    for (const [k, sel] of [["ivdist", ".dcx-stat"], ["ivnir", ".dcx-stat"], ["crep", ".sn-kp"]]) {
      /* the demo balances end on 27 Nov 2026, so the default last-30-days range is empty from 27 Dec on: start the range in November */
      if (k === "crep") { await r.go(k, ".sn-hmsg:not(.load), .sn-kp"); await r.fill("#h-f", "2026-11-01"); await r.dispatchEvent("#h-f", "change"); await r.waitForSelector(sel); } else await r.go(k, sel); const c = await cut(r, `${sel} b, ${sel} small`); ok(!c.length, `${w}px ${k}: no cut figure or label ${c.join(", ")}`); if (w === 1366) await r.shot("desk-" + k); }
    if (w === 1366) { await r.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await r.waitForTimeout(300);
      const bg = await r.$$eval(".rep-t tr.tot td", ts => ts.map(t => getComputedStyle(t).backgroundImage)); ok(bg.length && bg.every(b => /rgb\(255, 247, 214\)/.test(b)), "dark theme: the report total row keeps its paper colour"); await r.shot("dark-crep"); }
    ok(!r.errs.length, `${w}px: no page error ${r.errs.join(" | ")}`); await r.context().close(); }

  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
