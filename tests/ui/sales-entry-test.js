#!/usr/bin/env node
/* Sales order and collection entry test (v6.249, v6.252 form fixes) — demo mode only, made-up parties and items.
 * A sales login adds an order (rate from Items & rates), edits and deletes its own Pending order, cannot touch one the
 * office has moved on, the office sees the Sales tag and opens the slip, adds a collection with a deposit slip photo and note, and the share sheet builds.
 *   node tests/ui/sales-entry-test.js
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");
const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8BQz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC", "base64");

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "x"); } catch (e) { } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", e => errs.push(e.message)); page.on("dialog", d => d.accept());
  await page.goto(base); await page.waitForSelector("[data-demo]"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");
  await page.evaluate(async () => {
    localStorage.setItem("nabiad_seen_release", RELEASE_NOTES[0].v);
    demoStore.dparties = [["p-r", "Party R"], ["p-a", "Party A"], ["p-o", "Party O"]].map(([id, name], i) => ({ id, name, asm: "Karim ASM", active: true, phone: "", district: i < 2 ? "Dhaka" : "Gazipur" }));
    demoStore.dcols = [];
    demoStore.users = [{ id: "demo-sales", email: "sales@demo", name: "Selim", role: "sales", active: true }];
    demoStore.sales_groups = [{ user_id: "demo-sales", company: "Nabiad Distribution Ltd.", grp: "Dhaka Parties" }];
    const s = await DemoAPI.ivStore(); s.items = [{ id: 1, name: "Jambo 30", unit: "ctn", rate_dist: 1200, in_dist: true, active: true, sort: 1 }, { id: 2, name: "Mega", unit: "ctn", rate_dist: 800, in_dist: true, active: true, sort: 2 }, { id: 3, name: "Nir only", rate_nir: 5, in_nir: true, in_dist: false, active: true }];
    s.orders = [{ id: "o-old", ch: "dist", date: today(), party: "Party R", party_id: "p-r", lines: { 1: { q: 2, r: 1200 } }, status: "today", total_qty: 2, value: 2400, user_id: "demo-sales", entered_by: "Selim" }, { id: "o-x", ch: "dist", date: today(), party: "Party O", party_id: "p-o", lines: { 1: { q: 9, r: 1200 } }, status: "pending", total_qty: 9, value: 10800 }];
    DemoAPI.save(); await API.logout();
  });
  await page.goto(base); await page.waitForSelector("[data-demo^='sales']"); await page.click("[data-demo^='sales']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/sorder"; }); await page.waitForSelector("#so-pt");
  await page.waitForSelector("#so-ls");
  let rows = await page.$$eval("#so-ls tbody tr", t => t.map(r => r.innerText));
  ok(rows.length === 1 && rows[0].includes("Party R"), `My orders: only orders of own parties (${rows.length})`);
  ok(await page.locator("#so-ls [data-oed]").count() === 0, "order the office moved to Today has no Edit / Delete");
  // new order
  await page.fill("#so-pt", "Party A"); await page.waitForTimeout(150); await page.keyboard.press("Enter");
  await page.fill("#so-it", "Mega"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.fill("#so-qt", "3"); await page.keyboard.press("Enter");
  ok(/2,400/.test(await page.locator("#so-cn").innerText()), "cart: 3 ctn × 800 = 2,400 (rate from Items)");
  await page.click("#so-sv"); await page.waitForSelector("#sa-sh"); ok(true, "after save a Share prompt opens");
  await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await page.evaluate(async () => (await DemoAPI.ivStore()).orders.some(o => o.party_id === "p-a" && o.status === "pending" && o.value === 2400 && o.user_id === "demo-sales")), "order saved Pending, value 2,400, own user");
  ok(await page.locator("#so-ls [data-oed]").count() === 1, "own Pending order has Edit / Delete");
  // edit qty
  await page.click("#so-ls [data-oed]"); await page.waitForTimeout(200);
  await page.fill("#so-cart [data-cq='0']", "5"); await page.locator("#so-cart [data-cq='0']").press("Tab"); await page.click("#so-sv"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await page.evaluate(async () => (await DemoAPI.ivStore()).orders.filter(o => o.party_id === "p-a").map(o => o.value).join() === "4000"), "edit changes the same order (5 × 800)");
  // share sheet builds without error
  const shared = await page.evaluate(async () => { const o = (await DemoAPI.ivStore()).orders.find(x => x.party_id === "p-a"); const h = seOrderSheet(ivRow(o), new Map([["2", { name: "Mega" }]])); return h.includes("Mega") && seOrderText(ivRow(o), new Map([["2", { name: "Mega" }]])).includes("৳ 4,000"); });
  ok(shared, "order share sheet and text summary built");
  await page.click("#so-ls [data-odl]"); await page.waitForTimeout(300);
  ok(await page.evaluate(async () => !(await DemoAPI.ivStore()).orders.some(o => o.party_id === "p-a")), "own Pending order deleted");
  // v6.259: order Save never reaches the server, page reloads -> the cart comes back; one Save makes one order
  const nOA = () => page.evaluate(async () => (await DemoAPI.ivStore()).orders.filter(o => o.party_id === "p-a").length);
  await page.evaluate(() => { const f = DemoAPI.seOrderSave; let n = 1; DemoAPI.seOrderSave = async function (...a) { if (n-- > 0) throw new Error("Failed to fetch"); return f.apply(this, a); }; });
  await page.fill("#so-pt", "Party A"); await page.waitForTimeout(150); await page.keyboard.press("Enter");
  await page.fill("#so-it", "Mega"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.fill("#so-qt", "4"); await page.keyboard.press("Enter");
  await page.click("#so-sv"); await page.waitForTimeout(400);
  await page.reload(); await page.waitForSelector(".shell"); await page.evaluate(() => { location.hash = "#/sorder"; }); await page.waitForSelector("#so-ls"); await page.waitForTimeout(800);
  ok(await nOA() === 0 && /did not finish/.test(await page.textContent("#so-er")) && /4 ctn/.test(await page.locator("#so-cn").innerText()), "unsent order is back on the form after a reload");
  await page.click("#so-sv"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await nOA() === 1, "one Save after the reload makes exactly one order");
  // the order answer is lost, then a reload -> the order is already there; nothing comes back on the form
  await page.evaluate(() => { const f = DemoAPI.seOrderSave; let n = 1; DemoAPI.seOrderSave = async function (...a) { const r = await f.apply(this, a); if (n-- > 0) throw new Error("Failed to fetch"); return r; }; });
  await page.fill("#so-pt", "Party A"); await page.waitForTimeout(150); await page.keyboard.press("Enter");
  await page.fill("#so-it", "Mega"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.fill("#so-qt", "1"); await page.keyboard.press("Enter");
  await page.click("#so-sv"); await page.waitForTimeout(400);
  await page.reload(); await page.waitForSelector(".shell"); await page.evaluate(() => { location.hash = "#/sorder"; }); await page.waitForSelector("#so-ls"); await page.waitForTimeout(800);
  ok(await nOA() === 2 && !(await page.textContent("#so-er")).trim() && !(await page.locator("#so-cn").innerText()).trim(), "lost answer + reload: the saved order is not put back on the form (no second order)");
  await page.evaluate(async () => { const s = await DemoAPI.ivStore(); s.orders = s.orders.filter(o => o.party_id !== "p-a"); DemoAPI.save(); });
  // collection with slip
  await page.evaluate(() => { location.hash = "#/scol"; }); await page.waitForSelector("#sc-pt");
  await page.fill("#sc-pt", "Party R"); await page.waitForTimeout(150); await page.keyboard.press("Enter");
  ok(await page.evaluate(() => { const d = document.querySelector("#sc-d"), p = document.querySelector("#sc-pt"); return !!(d.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING); }), "Date comes before Party");
  await page.fill("#sc-am", "15000");
  await page.click("#sc-ac"); await page.waitForTimeout(150);
  ok(await page.locator(".se-acc .sg-list [data-i] .bdot").count() === 3, "Deposited into: picker list with bank dots, like office Collection entry");
  await page.fill("#sc-ac", "dbbl"); await page.waitForTimeout(150); await page.keyboard.press("Enter");
  ok(await page.inputValue("#sc-ac") === "DBBL-17 (Nabiad Distribution)", `picked account shows CODE (HOLDER) (${await page.inputValue("#sc-ac")})`);
  await page.setInputFiles("#sc-file", { name: "slip.png", mimeType: "image/png", buffer: PNG }); await page.waitForSelector("#sc-prev img");
  await page.fill("#sc-note", "Slip 4471, Mirpur branch");
  await page.click("#sc-sv"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  const col = await page.evaluate(() => { const c = demoStore.dcols.find(x => x.party_id === "p-r"); return c && { st: c.status, amt: c.amount, slip: (demoStore.slips || {})[c.id] }; });
  ok(col && col.st === "pending" && col.amt === 15000 && /^data:image\/jpeg/.test(col.slip?.img || "") && col.slip.note.includes("4471"), "collection saved Pending with the slip photo (JPEG) and note");
  ok(await page.evaluate(() => demoStore.dcols.find(x => x.party_id === "p-r")?.account === "DBBL-17"), "saved account is the plain code");
  const txt = await page.evaluate(() => seColText(dcRow(demoStore.dcols.find(x => x.party_id === "p-r")), null));
  ok(txt.includes("Account: DBBL-17 (Nabiad Distribution)\nDutch-Bangla Bank"), "WhatsApp text: Account: CODE (HOLDER), bank on the next line");
  ok(await page.locator("#sc-ls [data-ced]").count() === 1, "own Pending collection has Edit / Delete");
  await page.click("#sc-ls [data-ced]"); await page.waitForTimeout(300);
  ok(await page.inputValue("#sc-ac") === "DBBL-17 (Nabiad Distribution)", "Edit fills the account picker");
  await page.click("#sc-cl");
  // v6.258: the slip upload fails once -> the collection is saved once, Retry slip adds the slip to the same entry
  const nA = () => page.evaluate(() => demoStore.dcols.filter(x => x.party_id === "p-a").length);
  const fillA = async amt => { await page.fill("#sc-pt", "Party A"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.fill("#sc-am", amt);
    await page.fill("#sc-ac", "dbbl"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.setInputFiles("#sc-file", { name: "slip.png", mimeType: "image/png", buffer: PNG }); await page.waitForSelector("#sc-prev img"); };
  await page.evaluate(() => { const f = DemoAPI.seSlipSave; let n = 1; DemoAPI.seSlipSave = async function (...a) { if (n-- > 0) throw new Error("Failed to fetch"); return f.apply(this, a); }; });
  await fillA("7000"); await page.click("#sc-sv"); await page.waitForSelector("#sc-rw:not(.hide)");
  ok(await nA() === 1 && /slip did not upload/.test(await page.textContent("#sc-er")), "slip upload failed: collection saved once, the form says only the slip is missing");
  ok(/No slip/.test(await page.textContent("#sc-ls")), "My collections marks the Pending bank collection without a slip");
  await page.click("#sc-rs"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await nA() === 1 && await page.evaluate(() => { const c = demoStore.dcols.find(x => x.party_id === "p-a"); return /^data:image/.test((demoStore.slips || {})[c.id]?.img || ""); }), "Retry slip adds the slip to the same collection (still one entry)");
  // the answer of Save is lost once -> Save again updates the same entry instead of adding a second one
  await page.evaluate(() => { const f = DemoAPI.seColSave; let n = 1; DemoAPI.seColSave = async function (...a) { const r = await f.apply(this, a); if (n-- > 0) throw new Error("Failed to fetch"); return r; }; });
  await fillA("9000"); await page.click("#sc-sv"); await page.waitForTimeout(400);
  ok(await nA() === 2, "lost answer: the first Save reached the database (2 entries for Party A so far)");
  await page.click("#sc-sv"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await nA() === 2, "Save again after a lost answer does not create a second collection");
  // v6.259: the answer is lost AND the page reloads before the retry -> the form comes back with the same id
  const toScol = async () => { await page.reload(); await page.waitForSelector(".shell"); await page.evaluate(() => { location.hash = "#/scol"; }); await page.waitForSelector("#sc-ls"); await page.waitForTimeout(800); };
  await page.evaluate(() => { const f = DemoAPI.seColSave; let n = 1; DemoAPI.seColSave = async function (...a) { const r = await f.apply(this, a); if (n-- > 0) throw new Error("Failed to fetch"); return r; }; });
  await fillA("5000"); await page.click("#sc-sv"); await page.waitForTimeout(400);
  ok(await nA() === 3, "lost answer before a reload: the first Save reached the database");
  await toScol();
  ok(/saved but its slip was not/.test(await page.textContent("#sc-er")) && await page.isVisible("#sc-rs") && await page.inputValue("#sc-am") === "5000", "after the reload the form is back on that collection with Retry slip");
  await page.click("#sc-rs"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await nA() === 3 && await page.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith("nabiad_se_col"))), "Retry slip after the reload: still one entry, and the kept draft is removed");
  // the Save never reached the server, then a reload -> form restored, one Save makes exactly one entry
  await page.evaluate(() => { const f = DemoAPI.seColSave; let n = 1; DemoAPI.seColSave = async function (...a) { if (n-- > 0) throw new Error("Failed to fetch"); return f.apply(this, a); }; });
  await fillA("6000"); await page.click("#sc-sv"); await page.waitForTimeout(400);
  ok(await nA() === 3, "Save that never reached the server made nothing");
  await toScol();
  ok(/did not finish/.test(await page.textContent("#sc-er")) && await page.inputValue("#sc-am") === "6000", "after the reload the unsent collection is back on the form");
  await page.click("#sc-sv"); await page.waitForSelector("#sa-x"); await page.click("#sa-x"); await page.waitForTimeout(300);
  ok(await nA() === 4, "one Save after the reload makes exactly one collection");
  await toScol();
  ok(!(await page.textContent("#sc-er")).trim() && await page.inputValue("#sc-am") === "", "after success nothing is restored on the next visit");
  await page.evaluate(() => { demoStore.dcols.forEach(c => c.status = "approved"); DemoAPI.save(); }); await page.click("#sc-rf"); await page.waitForTimeout(1500);
  ok(await page.locator("#sc-ls [data-ced]").count() === 0, "approved collection is locked (no Edit / Delete)");
  // v6.262 period navigator: [Prev] [This month ▾] [Next]
  const mLbl = off => page.evaluate(o => { const x = new Date(today().slice(0, 7) + "-01T00:00:00"); x.setMonth(x.getMonth() + o); return x.toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }, off);
  ok((await page.textContent("#sc-c")).includes(await mLbl(0)) && await page.isDisabled("#sc-n"), "Collection list opens on this month; Next is off for the running month");
  await page.click("#sc-p"); await page.waitForTimeout(400);
  ok((await page.textContent("#sc-c")).includes(await mLbl(-1)) && !(await page.isDisabled("#sc-n")), "Prev moves to last month");
  await page.click("#sc-c"); await page.waitForSelector("#sq-ok");
  await page.fill("#sq-f", await page.evaluate(() => addDays(today(), -3))); await page.fill("#sq-t", await page.evaluate(() => today())); await page.click("#sq-ok"); await page.waitForTimeout(400);
  ok(/→/.test(await page.textContent("#sc-c")) && await page.locator("#sc-ls tbody tr").count() >= 1, "tapping the period picks any From → To range");
  await page.click("#sc-c"); await page.waitForSelector("[data-qr='m']"); await page.click("[data-qr='m']"); await page.waitForTimeout(400);
  ok((await page.textContent("#sc-c")).includes(await mLbl(0)), "This month from the period menu");
  // Sales home: orders summary, delivery status, month-wise movement
  await page.evaluate(() => { location.hash = "#/shome"; }); await page.waitForSelector("#sl-rf"); await page.waitForTimeout(800);
  const home = await page.locator("#view").innerText().catch(async () => await page.locator("body").innerText());
  ok(/Orders summary/.test(home) && /Delivery status/.test(home) && /Order movement/.test(home), "Sales home shows orders summary, delivery status and order movement");
  ok(await page.locator("a[href='#/sorder']").count() >= 1 && await page.locator("a[href='#/scol']").count() >= 1, "Sales home has New order / New collection buttons");
  // My ledgers: PDF and Image only (no Excel), Share
  await page.evaluate(() => { location.hash = "#/sledger"; }); await page.waitForSelector("#pt-sh");
  ok(await page.locator("#pt-xl").count() === 0 && await page.locator("#pt-pr").count() === 1 && await page.locator("#pt-img").count() === 1, "My ledgers: PDF and Image buttons, no Excel");
  // phone width
  await page.setViewportSize({ width: 390, height: 844 });
  for (const k of ["sorder", "scol"]) { await page.evaluate(h => { location.hash = "#/" + h; }, k); await page.waitForTimeout(600); const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `${k}: no horizontal overflow on a 390 px phone (${over})`); }
  const tabs = await page.$$eval(".mtab, .tabbar a, nav.tabs a, .mnav a", as => as.map(a => a.innerText.trim())).catch(() => []);
  ok(tabs.join("|").includes("Order") && tabs.join("|").includes("Collection"), `phone tab bar has Order and Collection (${tabs.join(" | ")})`);
  // office side: the Admin sees the Sales tag and opens the deposit slip in Distribution Collection
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => API.logout()); await page.goto(base); await page.waitForSelector("[data-demo^='admin']"); await page.click("[data-demo^='admin']"); await page.waitForSelector(".shell");
  await page.evaluate(() => { location.hash = "#/dcol"; }); await page.waitForSelector("#dc-d");
  await page.waitForSelector("#dc-list [data-slip], .dcx-list [data-slip], [data-slip]", { timeout: 8000 }).catch(() => null);
  const nSlip = await page.locator("[data-slip]").count(); ok(nSlip === 5, `Distribution Collection shows a Slip button on each sales collection with a slip (${nSlip}; Party R + 4 Party A, none doubled)`);
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
  const tg = await page.evaluate(() => { const t = document.querySelector(".dc-tags"), a = t.querySelector(".se-by"), b = t.querySelector("[data-slip]"), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return { one: Math.abs((ra.top + ra.bottom) / 2 - (rb.top + rb.bottom) / 2) < 4, tagH: ra.height, over: document.documentElement.scrollWidth - innerWidth }; });
  ok(tg.one && tg.tagH < 30 && tg.over <= 1, `phone: Sales tag and Slip on one line, tag not split (${JSON.stringify(tg)})`);
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/office-dcol-phone.png" : "/tmp/office-dcol-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1366, height: 900 });
  ok(await page.locator(".se-by").count() >= 1, "Distribution Collection shows the Sales tag");
  await page.click("[data-slip]"); await page.waitForSelector(".modal img", { timeout: 5000 }).catch(() => null);
  ok(await page.locator(".modal img").count() === 1 && (await page.locator(".modal").innerText()).includes("4471"), "Slip button opens the photo and note");
  // Admin → Users on a phone: the role filter with Sales must not push the page wider (seen live at 412 px)
  await page.keyboard.press("Escape"); await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { location.hash = "#/admin"; }); await page.waitForTimeout(1000);
  const ut = page.locator(".adm-nav [data-admin-tab=usr]").first(); if (await ut.count()) await ut.click();
  await page.waitForSelector("#u-find"); await page.waitForTimeout(600);
  const uo = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, r: document.querySelector("#u-new").getBoundingClientRect().right, hint: document.querySelector("#u-kpi").innerText }));
  ok(uo.over <= 1 && uo.r <= 390, `Admin → Users fits a 390 px phone (overflow ${uo.over}, New button right ${Math.round(uo.r)})`);
  ok(/1 Sales/.test(uo.hint), "Users tile counts Sales logins");
  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await browser.close(); srv.close();
  if (fails.length) { console.log(`\n${fails.length} check(s) failed`); process.exit(1); }
  console.log("\nall sales entry checks passed");
})().catch(e => { console.error(e); process.exit(1); });
