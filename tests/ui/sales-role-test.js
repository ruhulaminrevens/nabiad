#!/usr/bin/env node
/* Sales login role test (v6.247) — demo mode only, made-up parties and people.
 *
 * A 'sales' login gets only the Sales team pages (Sales home, My parties), every other page sends it back there,
 * it sees only the parties (and their collections) of the Tally groups the Admin gave it, and nothing from cheques / bank / cash is loaded or shown.
 * The Admin can pick the Sales role and give Party groups, and "view as user" for a sales login shows the same Sales pages.
 *
 *   node tests/ui/sales-role-test.js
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
      { id: "s-o", name: "Other ASM", active: true, level: "ASM", manager_id: null }];
    demoStore.dparties = [["p-r", "Party R", "Rahim RSM"], ["p-a", "Party A", "Karim ASM"], ["p-o", "Party O", "Other ASM"]]
      .map(([id, name, asm], i) => ({ id, name, asm, active: true, phone: "01711000000", district: i < 2 ? "Dhaka" : "Gazipur" }));
    demoStore.dcols = demoStore.dparties.map((p, i) => ({ id: "c" + i, date: t, party_id: p.id, party: p.name, asm: p.asm, account: "Cash", amount: 1000 * (i + 1), status: "approved", created_at: new Date().toISOString() }));
    demoStore.users = [{ id: "demo-sales", email: "sales@demo", name: "Selim", role: "sales", active: true }];
    demoStore.sales_groups = [];
    DemoAPI.save();
  });

  // Admin: the role pickers offer Sales
  await page.evaluate(() => { location.hash = "#/admin?tab=usr"; });
  await page.waitForSelector("[data-role='sales']", { timeout: 15000 });
  ok(await page.locator("[data-role='sales']").count() === 1, "Admin users list has a Sales role filter");

  // Admin gives the sales login the Tally group "Dhaka Parties"
  await page.locator("[data-sg='demo-sales']").click(); await page.waitForSelector("#sg-l [data-g]");
  const groups = await page.$$eval("#sg-l [data-g]", cs => cs.map(c => c.dataset.g));
  ok(groups.includes("Dhaka Parties") && groups.includes("Gazipur Parties"), `Party groups lists the Tally groups (${groups.join(", ")})`);
  await page.check("#sg-l [data-g='Dhaka Parties']"); await page.click("#sg-ok"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => JSON.stringify(demoStore.sales_groups.map(g => g.grp)) === '["Dhaka Parties"]'), "the group is saved for that login");

  // v6.248: Admin → Sign-ins & security has the Sales login security options, all off, and saves them
  await page.evaluate(() => { location.hash = "#/admin?tab=sec"; });
  await page.waitForSelector("#sc-lp [data-lp]", { timeout: 15000, state: "attached" });
  const lp = await page.$$eval("#sc-lp [data-lp]", cs => cs.map(c => c.dataset.lp + ":" + c.checked));
  ok(JSON.stringify(lp) === JSON.stringify(["sales_email:false", "sales_phone:false", "sales_2fa:false"]), `Sales login security: 3 options, all off (${lp.join(", ")})`);
  ok(await page.locator("#sc-lp tbody tr").count() === 1, "the card lists the sales login's verification state");
  ok(await page.$$eval("#sc-lp .euac", bs => bs.every((b, i) => !i || b.getBoundingClientRect().top - bs[i - 1].getBoundingClientRect().bottom >= 8)), "v6.253: option boxes are spaced apart (8 px or more)");
  await page.locator("#sc-lp label.sw:has([data-lp='sales_2fa'])").click(); await page.click("#lp-save"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => demoStore.login_policy?.sales_2fa === true && demoStore.login_policy?.sales_email === false), "turning on 2FA alone is saved");
  await page.locator("#sc-lp label.sw:has([data-lp='sales_2fa'])").click(); await page.click("#lp-save"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => demoStore.login_policy?.sales_2fa === false), "and turned off again");
  await page.evaluate(() => { location.hash = "#/admin?tab=usr"; }); await page.waitForSelector("[data-va='demo-sales']");

  // Admin "view as user" for the sales login shows the Sales pages
  await page.locator("[data-va='demo-sales']").click(); await page.waitForSelector("#va-go"); await page.click("#va-go");
  await page.waitForSelector(".shell .nav a[data-k='shome']");
  let keys = await page.$$eval(".shell .nav a[data-k]", as => as.map(a => a.dataset.k));
  ok(keys.includes("shome") && keys.includes("sparty") && !keys.includes("cheques") && !keys.includes("dash"), `view as sales login shows only Sales pages (${keys.join(",")})`);
  await page.evaluate(() => { localStorage.setItem("nabiad_sl_pv", "list"); location.hash = "#/sparty"; }); await page.waitForSelector("#sl-b tr");
  ok(await page.locator("#sl-b tr").count() === 2, "view as sales login lists only that login's 2 group parties");
  const vb = await page.evaluate(() => { const v = document.querySelector(".va-bar"); return { h: v.getBoundingClientRect().height, svg: Math.max(...[...v.querySelectorAll("svg")].map(x => x.getBoundingClientRect().height)), txt: v.innerText }; });
  ok(vb.h < 160 && vb.svg <= 24, `v6.261: view-as bar stays small, icons 24 px or less (bar ${Math.round(vb.h)} px, icon ${Math.round(vb.svg)} px)`);
  ok(!/Sales team:\s*·/.test(vb.txt) && /· Sales/.test(vb.txt), "view-as bar shows no empty sales person name and the role reads Sales");
  await page.click("#va-exit"); await page.waitForSelector("[data-demo], .shell");

  // sign in as the sales login
  await page.evaluate(async () => { await API.logout(); });
  await page.goto(base); await page.waitForSelector("[data-demo^='sales']"); await page.click("[data-demo^='sales']");
  await page.waitForSelector(".shell"); await page.waitForSelector(".dcx-stats");
  keys = await page.$$eval(".shell .nav a[data-k]", as => as.map(a => a.dataset.k));
  ok(JSON.stringify(keys.sort()) === JSON.stringify(["scol", "shome", "sledger", "sorder", "sparty"]), `sales login sidebar has only the Sales pages (home, parties, ledgers, order, collection; New party is a tab of My parties) (${keys.join(",")})`);
  ok(await page.evaluate(() => (S.cheques || []).length === 0 && (S.accounts || []).length === 0), "no cheques or bank accounts are loaded for a sales login");
  ok(await page.locator("#qs").isHidden(), "cheque / account search is hidden");
  const kpi = await page.locator(".dcx-stats").first().innerText();
  ok(/My parties\s*2/i.test(kpi), `Sales home counts the parties of its groups (2): ${kpi.replace(/\s+/g, " ").slice(0, 80)}`);
  ok(/3,000/.test(kpi) && !/6,000/.test(kpi), "approved collection = own groups' parties only (1,000 + 2,000)");
  ok(await page.locator(".sl-gl summary").count() === 1, "the Party group list is folded into one line");

  for (const k of ["cheques", "dash", "dcol", "accounts", "admin", "closing"]) {
    await page.evaluate(h => { location.hash = "#/" + h; }, k); await page.waitForTimeout(250);
    const on = await page.$eval(".shell .nav a.on", a => a.dataset.k).catch(() => "");
    ok(on === "shome", `#/${k} sends a sales login back to Sales home`);
  }

  // v6.263: My parties opens on the Tally group view (group -> party ledger, opening / debit / credit / closing)
  await page.evaluate(() => { localStorage.removeItem("nabiad_sl_pv"); localStorage.removeItem("nabiad_sl_tree"); location.hash = "#/shome"; location.hash = "#/sparty"; });
  await page.waitForSelector(".sg-t tr.sg-g");
  ok(await page.locator("[data-slpv='tree'][aria-selected='true']").count() === 1, "My parties opens on the Tally groups tab");
  ok(/Opening/.test(await page.textContent(".sg-t thead")) && /Closing/.test(await page.textContent(".sg-t thead")), "group view has Opening / Debit / Credit / Closing");
  const nP = await page.locator(".sg-t tr.sg-p").count();
  await page.click("#pg-ca"); await page.waitForTimeout(100);
  ok(await page.locator(".sg-t tr.sg-p").count() === 0 && await page.locator(".sg-t tr.sg-g").count() > 0, "Collapse all hides the party ledgers, groups stay");
  await page.click(".sg-t tr.sg-g"); await page.waitForTimeout(100);
  ok(await page.locator(".sg-t tr.sg-p").count() > 0, "tapping a group shows its party ledgers");
  await page.click("#pg-ea"); await page.waitForTimeout(100);
  ok(await page.locator(".sg-t tr.sg-p").count() >= nP, `Expand all shows every ledger (${nP})`);
  ok(await page.locator("#pg-pr").count() === 1 && await page.locator("#pg-xl").count() === 1, "group view has PDF and Excel");
  await page.click("[data-slpv='list']"); await page.waitForSelector("#sl-b tr");
  ok(await page.locator("[data-slpv='list'][aria-selected='true']").count() === 1, "Party list tab opens the list");
  await page.click("[data-slpv='new']"); await page.waitForSelector("#pq-form");
  ok(await page.locator("[data-slpv='new'][aria-selected='true']").count() === 1 && await page.locator("#pq-ls").count() === 1, "New party is a tab of My parties: form and my requests");
  await page.evaluate(() => { location.hash = "#/shome"; }); await page.waitForTimeout(300); await page.evaluate(() => { location.hash = "#/snparty"; }); await page.waitForSelector("#pq-form");
  ok(await page.evaluate(() => location.hash) === "#/sparty" && await page.locator("[data-slpv='new'][aria-selected='true']").count() === 1, "old #/snparty link still opens the New party tab");
  await page.evaluate(() => { location.hash = "#/shome"; }); await page.waitForTimeout(300); await page.evaluate(() => { location.hash = "#/sparty"; }); await page.waitForSelector("[data-slpv='list'][aria-selected='true']");
  ok(true, "My parties opens again on the remembered tab (list), not on New party");
  await page.evaluate(() => { location.hash = "#/sparty"; }); await page.waitForSelector("#sl-b tr");
  const rows = await page.$$eval("#sl-b tr", trs => trs.map(t => t.innerText));
  ok(rows.length === 2 && rows.some(r => r.includes("Party R")) && rows.some(r => r.includes("Party A")) && !rows.some(r => r.includes("Party O")), "My parties lists the parties of its groups, not another group");
  ok(await page.locator("#sl-b a[href^='https://wa.me/8801711000000']").count() === 2, "phone has a WhatsApp link with the 88 country code");
  await page.fill("#sl-q", "karim"); await page.waitForTimeout(100);
  ok(await page.locator("#sl-b tr").count() === 1, "search narrows the list");
  // v6.262: KPI cards filter, sort, Reset
  await page.click("#sl-rs"); await page.waitForTimeout(100);
  ok(await page.locator(".sl-pf [data-st]").count() === 4, "My parties has 4 KPI cards");
  await page.click(".sl-pf [data-st='ph']").catch(() => { });
  await page.selectOption("#sl-st", "nocol"); await page.waitForTimeout(100);
  ok(await page.locator(".sl-pf [data-st='nocol'].on").count() === 1, "status filter marks its KPI card");
  await page.click(".sl-pf [data-st='nocol']"); await page.waitForTimeout(100);
  ok(await page.$eval("#sl-st", e => e.value) === "" && await page.locator("#sl-b tr").count() === 2, "tapping the marked card clears the filter");
  await page.selectOption("#sl-so", "-name"); await page.waitForTimeout(100);
  const nm = await page.$$eval("#sl-b tr td:first-child", t => t.map(x => x.innerText));
  ok(nm[0] === "Party R" && nm[1] === "Party A", `sort Z -> A (${nm.join(",")})`);
  // v6.262: Sales home sections fold and stay folded
  await page.evaluate(() => { location.hash = "#/shome"; }); await page.waitForSelector(".sl-sec[data-sec='asm'] .sl-fb");
  await page.click(".sl-sec[data-sec='asm'] .sl-fb");
  ok(await page.locator(".sl-sec[data-sec='asm'] .sl-sb").isHidden(), "Sales home section folds");
  await page.evaluate(() => route()); await page.waitForSelector(".sl-sec[data-sec='asm']");
  ok(await page.locator(".sl-sec[data-sec='asm'].fold").count() === 1, "folded section stays folded after reload");
  await page.click(".sl-sec[data-sec='asm'] .sl-fb");
  ok(await page.locator(".sl-sec[data-sec='asm'] .sl-sb").isVisible(), "section shows again");
  const gap = await page.$$eval("#view > .card", cs => cs.slice(1).map((c, i) => Math.round(c.getBoundingClientRect().top - cs[i].getBoundingClientRect().bottom)));
  ok(gap.length >= 3 && gap.every(g => g >= 12), `Sales home sections never touch (${gap.join(",")})`);

  // My ledgers: the Tally ledger view under the Sales title
  await page.evaluate(() => { location.hash = "#/sledger"; }); await page.waitForSelector("#pt-out");
  ok(/My ledgers/.test(await page.locator(".ph, h1, h2").first().innerText().catch(() => "")) || /My ledgers/.test(await page.locator("#view").innerText()), "My ledgers page opens with its title");
  ok(await page.locator("#pt-co").count() === 1, "My ledgers has the company picker of the ledger view");

  // phone width: no sideways overflow; tab bar in English
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const tabs = await page.$$eval(".mtab, .tabbar a, nav.tabs a, .mnav a", as => as.map(a => a.innerText.trim())).catch(() => []);
  ok(!tabs.join(" ").includes("সেলস"), `phone tab bar has no Bangla label in English mode (${tabs.join(" | ")})`);
  for (const k of ["shome", "sparty", "sledger"]) {
    await page.evaluate(h => { location.hash = "#/" + h; }, k); await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `${k}: no horizontal overflow on a 390 px phone (${over})`);
  }

  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await browser.close(); srv.close();
  if (fails.length) { console.log(`\n${fails.length} check(s) failed`); process.exit(1); }
  console.log("\nall sales role checks passed");
})().catch(e => { console.error(e); process.exit(1); });
