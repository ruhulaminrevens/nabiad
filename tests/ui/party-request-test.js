#!/usr/bin/env node
/* New Party request test (v6.251) — demo mode only, made-up names.
 * A sales login files a request under its own group, edits it, cannot reuse a taken name; the Admin sees it in
 * Party requests, edits it, approves it (the app party is created, queued for Tally), rejects another (reason needed),
 * and switches Tally creation on. Phone width has no overflow.
 *   node tests/ui/party-request-test.js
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
  const page = await ctx.newPage(), errs = [], prompts = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("dialog", d => { if (d.type() === "prompt") { prompts.push(d.message()); d.accept(prompts.length === 1 ? "" : "Same shop as Party A"); } else d.accept(); });
  await page.goto(base); await page.waitForSelector("[data-demo]"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");
  await page.evaluate(async () => {
    localStorage.setItem("nabiad_seen_release", RELEASE_NOTES[0].v);
    demoStore.dparties = [["p-r", "Party R"], ["p-a", "Party A"]].map(([id, name]) => ({ id, name, asm: "Karim ASM", active: true, phone: "", district: "Dhaka" }));
    demoStore.users = [{ id: "demo-sales", email: "sales@demo", name: "Selim", role: "sales", active: true }];
    demoStore.sales_groups = [{ user_id: "demo-sales", company: "Nabiad Distribution Ltd.", grp: "Dhaka Parties" }];
    demoStore.party_requests = []; demoStore.pr_create = false;
    DemoAPI.save(); await API.logout();
  });
  await page.goto(base); await page.waitForSelector("[data-demo^='sales']"); await page.click("[data-demo^='sales']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/snparty"; }); await page.waitForSelector("#pq-nm");
  const opts = await page.$$eval("#pq-gp option", o => o.map(x => x.value).filter(Boolean));
  ok(opts.length === 2 && opts[0] === "Dhaka Parties", `group list: only the login's group and its sub-group (${opts.join(", ")})`);
  ok(await page.inputValue("#pq-gp") === "Dhaka Parties", "Under group is picked by itself from the login's own group");
  await page.click("#pq-sv"); ok(/business name/i.test(await page.locator("#pq-er").innerText()), "empty form refused with a message");
  await page.fill("#pq-bn", "Exclusive Store"); await page.fill("#pq-ad", "19/25 Begum Bazar, Chawk Bazar, Dhaka");
  ok(await page.inputValue("#pq-nm") === "Exclusive Store-Begum Bazar, Chawk Bazar", `ledger fills itself: name-zone, thana (${await page.inputValue("#pq-nm")})`);
  ok(await page.locator("#pq-ix .chip").count() >= 3, "ledger name ideas shown as chips");
  await page.fill("#pq-ph", "0171100000"); await page.click("#pq-sv");
  ok(/11-digit/.test(await page.locator("#pq-er").innerText()), "a 10-digit phone is refused");
  await page.fill("#pq-ph", "01211000000"); await page.click("#pq-sv");
  ok(/11-digit/.test(await page.locator("#pq-er").innerText()), "012 (no operator) is refused");
  await page.fill("#pq-ph", "+880 1711-000000"); await page.locator("#pq-ph").blur();
  ok(await page.inputValue("#pq-ph") === "01711000000" && /Grameenphone/.test(await page.locator("#pq-op").innerText()), "+880 number tidied to 11 digits, operator shown");
  await page.fill("#pq-nm", "party a"); await page.click("#pq-sv"); await page.waitForTimeout(300);
  ok(/already exists/.test(await page.locator("#pq-er").innerText()), "a name that is already a party is refused");
  await page.fill("#pq-nm", ""); await page.fill("#pq-bn", "New  Store"); await page.fill("#pq-ad", "Road 5, Mirpur 10, Dhaka"); await page.fill("#pq-cp", "Rafiq");
  ok(await page.inputValue("#pq-nm") === "New Store-Mirpur 10, Dhaka", `ledger refills after it was cleared (${await page.inputValue("#pq-nm")})`);
  await page.fill("#pq-nm", "New Store-Mirpur");
  await page.click("#pq-sv"); await page.waitForTimeout(400);
  ok(await page.evaluate(() => demoStore.party_requests.some(r => r.name === "New Store-Mirpur" && r.status === "pending" && r.grp === "Dhaka Parties" && r.requested_by === "Selim (Sales)" && r.phone === "01711000000" && r.district === "Dhaka" && r.contact_person === "Rafiq")), "request saved Pending with phone, proprietor, district from the address");
  ok(await page.locator("#pq-ls [data-ed]").count() === 1, "own Pending request has Edit / Delete");
  await page.click("#pq-ls [data-ed]"); ok(await page.inputValue("#pq-bn") === "New Store", "edit fills the business name back"); await page.fill("#pq-cp", "Rafiq Uddin"); await page.click("#pq-sv"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => demoStore.party_requests.length === 1 && demoStore.party_requests[0].contact_person === "Rafiq Uddin"), "edit changes the same request");
  // popup from the Sales Order and Collection forms
  for (const [h, form] of [["sorder", "Order"], ["scol", "Collection"]]) {
    await page.evaluate(k => { location.hash = "#/" + k; }, h); await page.waitForSelector(".ent .ent-h .pr-newbtn");
    ok(await page.locator(".ent .ent-h .pr-newbtn").count() === 1, `${form} form: New party button at the top`);
  }
  await page.click(".pr-newbtn"); await page.waitForSelector("#pn-bn");
  ok(await page.inputValue("#pn-gp") === "Dhaka Parties", "popup: Under group picked by itself (last used)");
  await page.fill("#pn-bn", "Second Store"); await page.fill("#pn-ad", "House 3, Sector 7, Uttara, Dhaka"); await page.fill("#pn-ph", "01911000000");
  ok(await page.inputValue("#pn-nm") === "Second Store-Sector 7, Uttara", `popup ledger: ${await page.inputValue("#pn-nm")}`);
  await page.fill("#pn-nm", "Second Store-Uttara");
  await page.click("#pn-sv"); await page.waitForTimeout(400);
  ok(await page.locator("#pn-bn").count() === 0 && await page.evaluate(() => demoStore.party_requests.some(r => r.name === "Second Store-Uttara" && r.status === "pending")), "popup Save sends the request and closes");
  ok(await page.locator(".ent #sc-h, .ent [id$='-h']").count() >= 1, "collection form still there after the popup");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const k of ["sorder", "scol"]) { await page.evaluate(h => { location.hash = "#/" + h; }, k); await page.waitForTimeout(600); const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `${k} with New party button: no overflow at 390 px (${over})`); }
  await page.click(".pr-newbtn"); await page.waitForSelector("#pn-bn"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => { const m = document.querySelector(".modal"); return m.scrollWidth <= m.clientWidth + 1; }), "popup fits a 390 px phone");
  await page.click("#pn-x"); await page.setViewportSize({ width: 1366, height: 900 });
  // office side
  await page.evaluate(() => API.logout()); await page.goto(base); await page.waitForSelector("[data-demo^='admin']"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/preq"; }); await page.waitForSelector("#po-ls");
  await page.waitForTimeout(400);
  ok(await page.locator("#po-ls [data-ap]").count() === 2, "Admin sees both Pending requests with Approve");
  ok(await page.locator("#po-on").count() === 0 && /Creating ledgers in Tally is off/.test(await page.textContent("#po-sw")), "v6.262: no on/off card; a one-line warning shows while Tally creation is off");
  const r1 = "#po-ls tr:has-text('New Store-Mirpur')";
  await page.click(`${r1} [data-ed]`); await page.waitForSelector("#pe-nm"); await page.fill("#pe-ad", "Road 2, Mirpur"); await page.click("#pe-sv"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => demoStore.party_requests.find(r => r.name === "New Store-Mirpur").address === "Road 2, Mirpur"), "Admin edits the request before approving");
  await page.click(`${r1} [data-ap]`); await page.waitForTimeout(400);
  ok(await page.evaluate(() => { const r = demoStore.party_requests.find(x => x.name === "New Store-Mirpur"); return r.status === "approved" && r.tally_status === "queued" && demoStore.dparties.some(p => p.id === r.party_id && p.address === "Road 2, Mirpur"); }), "approve: app party created with the fields, waiting for Tally");
  const r2 = "#po-ls tr:has-text('Second Store-Uttara')";
  await page.click(`${r2} [data-rj]`); await page.waitForTimeout(300);
  ok(await page.evaluate(() => demoStore.party_requests.find(r => r.name === "Second Store-Uttara").status === "pending"), "reject without a reason is refused");
  await page.click(`${r2} [data-rj]`); await page.waitForTimeout(300);
  ok(await page.evaluate(() => { const r = demoStore.party_requests.find(x => x.name === "Second Store-Uttara"); return r.status === "rejected" && r.decision_note === "Same shop as Party A"; }), "reject with a reason");
  await page.click("#po-st [data-st='']"); await page.waitForTimeout(200);
  ok((await page.locator("#po-ls").innerText()).includes("Waiting for Tally"), "approved row shows the Tally state");
  await page.evaluate(() => { demoStore.pr_create = true; DemoAPI.save(); }); await page.click("#po-rf"); await page.waitForTimeout(400);
  ok(!(await page.textContent("#po-sw")).trim(), "Tally creation on: no warning, no card");
  // v6.266: the office adds, edits and deletes parties on this page
  ok(await page.locator("#po-new").count() === 1, "v6.266: New party button in the header");
  await page.click("#po-new"); await page.waitForSelector("#pe-bn");
  const gopts = await page.$$eval("#pe-gp option", o => o.map(x => x.value).filter(Boolean));
  ok(gopts.join("|") === "Sundry Debtors|Dhaka Parties|North Bengal|Bogra ASM", `office group list = Sundry Debtors branch as a tree (${gopts.join(", ")})`);
  await page.fill("#pe-bn", "Office Store"); await page.fill("#pe-ad", "Shop 4, Rail Gate, Bogra Sadar, Bogra"); await page.fill("#pe-ph", "01811000000");
  await page.selectOption("#pe-gp", "Bogra ASM"); await page.click("#pe-ap"); await page.waitForTimeout(500);
  ok(await page.evaluate(() => { const r = demoStore.party_requests.find(x => x.name.startsWith("Office Store")); return r && r.status === "approved" && r.tally_status === "queued" && r.grp === "Bogra ASM" && demoStore.dparties.some(p => p.id === r.party_id); }), "New party → Save & approve: app party made, ledger queued for Tally");
  ok(await page.locator("#pe-bn").count() === 0, "modal closes after Save & approve");
  await page.click("#po-st [data-st='approved']"); await page.evaluate(() => { demoStore.party_requests.find(x => x.name.startsWith("Office Store")).tally_status = "created"; DemoAPI.save(); });
  await page.waitForTimeout(9000);
  ok((await page.locator("#po-ls tr:has-text('Office Store')").innerText()).includes("Created in Tally"), "page follows the Tally state by itself (no Refresh click)");
  await page.click("#po-new"); await page.waitForSelector("#pe-bn");
  await page.fill("#pe-bn", "Draft Store"); await page.fill("#pe-ad", "Mohakhali, Dhaka"); await page.fill("#pe-ph", "01511000000"); await page.selectOption("#pe-gp", "Dhaka Parties");
  await page.click("#pe-sv"); await page.waitForTimeout(400);
  ok(await page.evaluate(() => demoStore.party_requests.some(x => x.name.startsWith("Draft Store") && x.status === "pending")), "New party → Save as Pending");
  await page.click("#po-st [data-st='pending']"); await page.waitForTimeout(200);
  const rd = "#po-ls tr:has-text('Draft Store')";
  ok(await page.locator(`${rd} [data-dl]`).count() === 1, "Pending row has Delete");
  await page.click(`${rd} [data-dl]`); await page.waitForTimeout(400);
  ok(await page.evaluate(() => !demoStore.party_requests.some(x => x.name.startsWith("Draft Store"))), "Pending request deleted");
  await page.evaluate(() => { demoStore.party_requests.push({ id: "rej-1", company: "Nabiad Distribution Ltd.", name: "Old Store-Uttara", grp: "Dhaka Parties", asm: "Dhaka Parties", address: "Sector 4, Uttara, Dhaka", phone: "01711222333", status: "rejected", decision_note: "wrong area", user_id: "x", requested_by: "Demo", created_at: new Date().toISOString(), tally_attempts: 0 }); DemoAPI.save(); });
  await page.click("#po-rf"); await page.waitForTimeout(300); await page.click("#po-st [data-st='rejected']"); await page.waitForTimeout(200);
  const rr = "#po-ls tr:has-text('Old Store-Uttara')";
  ok(await page.locator(`${rr} [data-ed]`).count() === 1, "Rejected row has Edit and send again");
  await page.click(`${rr} [data-ed]`); await page.waitForSelector("#pe-nm"); await page.fill("#pe-nm", "Old Store-Uttara 7"); await page.click("#pe-sv"); await page.waitForTimeout(400);
  ok(await page.evaluate(() => { const a = demoStore.party_requests.filter(x => x.name.startsWith("Old Store")); return a.length === 1 && a[0].status === "pending" && a[0].name === "Old Store-Uttara 7" && a[0].id !== "rej-1"; }), "rejected request sent again as a new Pending, the rejected one removed");
  // sales sees the outcome
  await page.evaluate(() => API.logout()); await page.goto(base); await page.waitForSelector("[data-demo^='sales']"); await page.click("[data-demo^='sales']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/snparty"; }); await page.waitForSelector("#pq-ls"); await page.waitForTimeout(400);
  const mine = await page.locator("#pq-ls").innerText();
  ok(/Approved/.test(mine) && /Rejected/.test(mine) && mine.includes("Same shop as Party A") && await page.locator("#pq-ls [data-ed]").count() === 0, "sales sees Approved / Rejected with the reason, no Edit after the decision");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const k of ["snparty"]) { await page.evaluate(h => { location.hash = "#/" + h; }, k); await page.waitForTimeout(600); const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `${k}: no horizontal overflow on a 390 px phone (${over})`); }
  await page.evaluate(() => API.logout()); await page.goto(base); await page.waitForSelector("[data-demo^='admin']"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/preq"; }); await page.waitForSelector("#po-ls"); await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, "preq: no horizontal overflow on a 390 px phone");
  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await browser.close(); srv.close();
  if (fails.length) { console.log(`\n${fails.length} check(s) failed`); process.exit(1); }
  console.log("\nall party request checks passed");
})().catch(e => { console.error(e); process.exit(1); });
