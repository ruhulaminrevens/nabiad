#!/usr/bin/env node
/* v6.288 polish rules that must hold on every page (demo mode, no network):
 *   1. no stylesheet underlines text, and a hovered link or name is not underlined
 *   2. phone (360 and 392 px): the buttons of a page header sit in one row
 *   3. a wide table's sticky first column sits flush with the left edge of its scroll box
 *   4. phone: no page scrolls sideways, also when the device's font is a little wider
 *   5. an A4 page of a report PDF uses the full page width */
"use strict";
const fs = require("fs"), path = require("path"), { chromium } = require("playwright"), { serve } = require("./ui-smoke-test.js");
const SRC = path.resolve(__dirname, "..", "..", "src");
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

async function phone(browser, base, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript(() => localStorage.setItem("nabiad_lang", "en")); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage(); await p.goto(base); await p.click("[data-demo^='admin']"); await p.waitForSelector(".shell"); await p.waitForTimeout(500); await p.keyboard.press("Escape");
  const go = async k => { await p.evaluate(h => { location.hash = h; }, "#/" + k); await p.waitForFunction(() => { const v = document.querySelector("#view"); return v && v.children.length && !v.querySelector(".skel"); }, null, { timeout: 8000 }).catch(() => { }); await p.waitForTimeout(250); await p.keyboard.press("Escape"); };
  const rows = [], gaps = [], wide = [];
  for (const k of await p.evaluate("allowed()")) {
    await go(k);
    const n = await p.evaluate(() => new Set([...document.querySelectorAll("#view .top.ph:not(.tc) .acts > .btn")].filter(b => b.offsetWidth).map(b => { const r = b.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); })).size);
    if (n > 1) rows.push(`${k} (${n} rows)`);
    // fonts differ between devices: with slightly wider letters the page must still not scroll sideways
    const over = await p.evaluate(() => { const t = document.createElement("style"); t.textContent = "#view *{letter-spacing:.8px!important}"; document.head.append(t); const d = document.documentElement, x = d.scrollWidth - d.clientWidth, b = [...document.querySelectorAll("#view .top.ph .acts > .btn")].filter(e => e.scrollWidth > e.clientWidth + 1).length; t.remove(); return [x, b]; });
    if (over[0] > 0 || over[1]) wide.push(`${k} (${over[0]} px, ${over[1]} clipped header buttons)`);
    gaps.push(...await p.evaluate(k => [...document.querySelectorAll(".pl-wide")].map(s => { s.scrollLeft = 120; const c = s.querySelector("tbody tr:not(.pl-sec) > th"); return c && s.scrollLeft ? [k, Math.round(c.getBoundingClientRect().left - s.getBoundingClientRect().left - s.clientLeft)] : null; }).filter(Boolean), k));
  }
  ok(!rows.length, `${width} px: header buttons in one row on every page ${rows.join(", ")}`);
  ok(!wide.length, `${width} px: no sideways scroll or clipped header button, also with wider letters ${wide.join(", ")}`);
  ok(gaps.length >= 2 && gaps.every(g => g[1] === 0), `${width} px: sticky column flush with the left edge ${JSON.stringify(gaps)}`);
  if (width === 392) {
    await go("boss"); await p.locator(".bs-co").first().hover();
    ok(await p.locator(".bs-co").first().evaluate(e => getComputedStyle(e).textDecorationLine === "none"), "hovered company name is not underlined");
    const a = p.locator(".bs-att a").first(); await a.hover();
    ok(await a.evaluate(e => getComputedStyle(e).textDecorationLine === "none"), "hovered link is not underlined");
    const pdf = await p.evaluate(async () => cbRegisterPdf([{ bytes: new Uint8Array(4), width: 794, height: 1123 }]).text()), m = pdf.match(/q\n([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm/);
    ok(m && +m[1] >= 560 && +m[3] <= 18 && +m[4] >= 10, `A4 sheet in the PDF is ${m && m[1]} of 595 pt wide`);
  }
  await ctx.close();
}
(async () => {
  const under = fs.readdirSync(SRC).filter(f => f.endsWith(".css") && /text-decoration[^;}]*underline/.test(fs.readFileSync(path.join(SRC, f), "utf8")));
  ok(!under.length, `no underline rule in the stylesheets ${under.join(", ")}`);
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
  await Promise.all([360, 392].map(w => phone(browser, base, w)));
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
