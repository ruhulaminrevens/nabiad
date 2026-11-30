#!/usr/bin/env node
/* Inventory order rate test — demo mode only, made-up data (tools/demo-fixtures).
 *
 * Checks that a user who can save an order can change the carton rate or the piece
 * rate of each line, that both stay in step, that a changed rate is highlighted and
 * can be reset to the standard rate, that the saved order keeps the line rate and
 * value, and that Boss (read-only) cannot edit rates.
 *
 *   node tools/inventory-rate-test.js
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };

async function login(browser, base, role, width = 1366) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "x"); } catch (e) { } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", e => errs.push(e.message));
  await page.goto(base);
  await page.waitForSelector("[data-demo]");
  await page.click(`[data-demo^='${role}']`);
  await page.waitForSelector(".shell");
  await page.evaluate(() => { localStorage.setItem("nabiad_seen_release", RELEASE_NOTES[0].v); location.hash = "#/ivdist"; });
  await page.waitForTimeout(900);
  await page.keyboard.press("Escape");
  return { ctx, page, errs };
}

const openOrder = page => page.evaluate(() => {
  const o = INV.orders.find(x => x.ch === "dist" && x.party === "Sample Store-Tongi");
  ivOrderModal("dist", o, () => { });
});

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();

  for (const width of [1366, 390]) {
    const { ctx, page, errs } = await login(browser, base, "staff", width);
    const tag = `staff ${width}px:`;
    await openOrder(page);
    await page.waitForSelector(".iv-ln[data-id='1']");
    const row = id => page.locator(`.iv-ln[data-id='${id}']`);
    ok(await row(1).locator(".r").isEnabled(), `${tag} carton rate is editable`);
    ok(await row(1).locator(".pr").inputValue() === "64.17", `${tag} piece rate shown from carton rate (1925 / 30 = 64.17)`);
    ok(await row(2).locator(".r").evaluate(e => e.classList.contains("cust")), `${tag} saved offer rate (1980 vs std 2050) is highlighted`);
    await row(1).locator(".pr").fill("60");
    ok(await row(1).locator(".r").inputValue() === "1800", `${tag} piece rate 60 × 30 pcs sets carton rate 1800`);
    ok(await row(1).locator(".r").evaluate(e => e.classList.contains("cust")), `${tag} changed rate is highlighted`);
    ok((await row(1).locator(".v").textContent()).replace(/\D/g, "") === "18000", `${tag} line value follows the new rate (10 × 1800)`);
    await row(2).locator("[data-rbk]").click();
    ok(await row(2).locator(".r").inputValue() === "2050", `${tag} reset puts back the standard rate`);
    await row(2).locator(".r").fill("1990");
    ok(await row(2).locator(".pr").inputValue() === "33.17", `${tag} carton rate 1990 shows piece rate 33.17`);
    await page.click("#io-s");
    await page.waitForTimeout(700);
    const saved = await page.evaluate(() => demoStore.inv.orders.find(x => x.party === "Sample Store-Tongi"));
    ok(saved.lines["1"].r === 1800 && saved.lines["2"].r === 1990, `${tag} saved line rates 1800 and 1990`);
    ok(saved.value === 10 * 1800 + 5 * 1990, `${tag} saved order value ${saved.value}`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(over <= 1, `${tag} no sideways scroll`);
    ok(!errs.length, `${tag} no page errors ${errs.join("; ")}`);
    await ctx.close();
  }

  {
    const { ctx, page, errs } = await login(browser, base, "boss");
    await openOrder(page);
    await page.waitForSelector(".iv-ln");
    const enabled = await page.locator(".iv-ln .r:enabled, .iv-ln .pr:enabled").count();
    ok(enabled === 0, "boss: rates are read-only");
    ok(await page.locator("[data-rbk]").count() === 0, "boss: no reset buttons");
    ok(!errs.length, "boss: no page errors");
    await ctx.close();
  }

  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} failed` : "all passed");
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
