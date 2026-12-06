#!/usr/bin/env node
/* Sales team scope test — demo mode only, made-up parties and people.
 *
 * Checks that the Admin can give a sales person a level and a manager (and cannot make a loop), link a login to a sales
 * person, and that "view as user" for a linked login shows only that person's and their team's parties and collections,
 * while an unlinked login and the Admin's own view are not scoped.
 *
 *   node tests/ui/sales-scope-test.js
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "x"); } catch (e) { } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(base); await page.waitForSelector("[data-demo]"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");

  await page.evaluate(() => {
    localStorage.setItem("nabiad_seen_release", RELEASE_NOTES[0].v);
    const t = today();
    demoStore.dasms = [
      { id: "s-r", name: "Rahim RSM", active: true, level: "RSM", manager_id: null },
      { id: "s-a", name: "Karim ASM", active: true, level: "ASM", manager_id: "s-r" },
      { id: "s-s", name: "Selim SM", active: true, level: "", manager_id: null },
      { id: "s-o", name: "Other ASM", active: true, level: "ASM", manager_id: null }];
    demoStore.dparties = [["p-r", "Party R", "Rahim RSM"], ["p-a", "Party A", "Karim ASM"], ["p-s", "Party S", "Selim SM"], ["p-o", "Party O", "Other ASM"]]
      .map(([id, name, asm]) => ({ id, name, asm, active: true }));
    demoStore.dcols = demoStore.dparties.map((p, i) => ({ id: "c" + i, date: t, party_id: p.id, party: p.name, asm: p.asm, account: "Cash", amount: 1000 + i, status: "approved", created_at: new Date().toISOString() }));
    demoStore.users = [
      { id: "u-asm", email: "asm.sample@demo", name: "ASM Login", role: "staff", active: true, sales_person_id: "s-a" },
      { id: "u-sm", email: "sm.sample@demo", name: "SM Login", role: "staff", active: true },
      { id: "u-plain", email: "plain.sample@demo", name: "Plain Staff", role: "staff", active: true }];
    DemoAPI.save();
    location.hash = "#/dparty";
  });

  // Level + manager in Party list → ASM list
  // v6.238: Admin opens the Tally ledger view first; the ASM list is in the "App parties" tab
  await page.waitForSelector("[data-ptm='app']"); await page.click("[data-ptm='app']");
  await page.waitForSelector("#dp-asm"); await page.click("#dp-asm");
  await page.waitForSelector("[data-lv]");
  ok(await page.locator("[data-lv]").count() === 4, "Admin sees a Level and manager button for each sales person");
  const lvBtn = name => page.locator(".am-it").filter({ has: page.locator(".am-nm b", { hasText: new RegExp("^" + name + "$") }) }).locator("[data-lv]");
  await lvBtn("Selim SM").click(); await page.waitForSelector("#sl-lv");
  await page.selectOption("#sl-lv", "SM"); await page.selectOption("#sl-mg", "s-a"); await page.click("#sl-ok");
  await page.waitForTimeout(500);
  let s = await page.evaluate(() => demoStore.dasms.find(a => a.id === "s-s"));
  ok(s.level === "SM" && s.manager_id === "s-a", "Selim is saved as SM under Karim ASM");
  await page.waitForSelector("[data-lv]");
  await lvBtn("Rahim RSM").click(); await page.waitForSelector("#sl-mg");
  ok(await page.locator("#sl-mg option[value='s-s']").count() === 0 && await page.locator("#sl-mg option[value='s-a']").count() === 0, "someone below Rahim is not offered as Rahim's manager");
  await page.click("#sl-x");
  const loop = await page.evaluate(async () => { try { await API.asmSetLevel("s-r", "RSM", "s-s"); return "allowed"; } catch (e) { return "refused"; } });
  ok(loop === "refused", "a manager loop is refused");

  // Link a login in Admin → Users
  await page.evaluate(() => { location.hash = "#/admin?tab=usr"; });
  await page.waitForSelector("[data-sp='u-sm']");
  ok((await page.locator(".uc[data-u='u-asm']").textContent()).includes("Karim ASM"), "linked login shows its sales person on the card");
  await page.click("[data-sp='u-sm']"); await page.waitForSelector("#sp-sel");
  await page.selectOption("#sp-sel", "s-s"); await page.click("#sp-ok"); await page.waitForTimeout(500);
  ok(await page.evaluate(() => demoStore.users.find(u => u.id === "u-sm").sales_person_id) === "s-s", "Admin links SM Login to Selim SM");

  const preview = async id => {
    await page.waitForSelector(`[data-va='${id}']`); await page.click(`[data-va='${id}']`); await page.waitForSelector("#va-go"); await page.click("#va-go");
    await page.waitForSelector(".va-bar"); await page.waitForTimeout(700);
    return page.evaluate(async () => ({ bar: document.querySelector(".va-bar").textContent, parties: (await API.dparties()).map(p => p.name).sort(), cols: (await API.dcolRange(today(), today())).map(r => r.party).sort(), asms: (await API.asms()).map(a => a.name).sort() }));
  };
  const exit = async () => { await Promise.all([page.waitForEvent("load"), page.click("#va-exit")]); await page.waitForSelector(".shell"); await page.waitForTimeout(400); };

  let r = await preview("u-asm");
  ok(r.bar.includes("Sales team") && r.bar.includes("Karim ASM") && r.bar.includes("2 parties"), "bar names the sales team and party count");
  ok(r.parties.join() === "Party A,Party S", "ASM preview shows own party + SM below (not RSM above, not other team)");
  ok(r.cols.join() === "Party A,Party S", "ASM preview collections follow the same parties");
  ok(r.asms.join() === "Karim ASM,Selim SM", "ASM preview lists only the team");
  await exit();

  r = await preview("u-sm");
  ok(r.parties.join() === "Party S" && r.cols.join() === "Party S", "SM preview shows only the SM's own party");
  await exit();

  r = await preview("u-plain");
  ok(!r.bar.includes("Sales team") && r.parties.length === 4, "unlinked login is not scoped");
  await exit();

  ok((await page.evaluate(async () => (await API.dparties()).length)) === 4, "Admin's own view is not scoped after the preview");
  ok(!errs.length, `no page errors${errs.length ? ": " + errs.join(" | ") : ""}`);
  await browser.close(); srv.close();
  if (fails.length) { console.log(`\n${fails.length} check(s) failed`); process.exit(1); }
  console.log("\nsales scope test: all checks passed");
})().catch(e => { console.error(e); process.exit(1); });
