#!/usr/bin/env node
/* Admin "view as user" test — demo mode only, made-up users.
 *
 * Checks that an Admin can preview the app as a Staff user (role, module access, menus), that the preview is
 * read-only (demo save, Outbox and every Supabase write path refuse), that start and end are written to the
 * audit log, that nothing changed during the preview is kept, and that the auto-lock ends the preview first.
 *
 *   node tests/ui/view-as-test.js
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };
const STAFF = { id: "u-staff", email: "staff.sample@demo", name: "Sample Staff", role: "staff", active: true, module_access: { inventory: { entry: true, edit: true } } };

async function adminUsers(browser, base, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "x"); } catch (e) { } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("dialog", d => d.accept());
  page.on("console", m => /view_as/.test(m.text()) && errs.push(m.text()));
  await page.goto(base);
  await page.waitForSelector("[data-demo]");
  await page.click("[data-demo^='admin']");
  await page.waitForSelector(".shell");
  await page.evaluate(staff => { localStorage.setItem("nabiad_seen_release", RELEASE_NOTES[0].v); demoStore.users = [staff]; DemoAPI.save(); location.hash = "#/admin?tab=usr"; }, STAFF);
  await page.waitForSelector(`[data-va='${STAFF.id}']`);
  return { ctx, page, errs };
}
const startPreview = async page => {
  await page.click(`[data-va='${STAFF.id}']`);
  await page.waitForSelector("#va-go");
  await page.click("#va-go");
  await page.waitForSelector(".va-bar");
  await page.waitForTimeout(400);
};
const viewAsEvents = page => page.evaluate(() => JSON.parse(localStorage.getItem(DEMO_KEY)).audit.filter(r => /^view_as_/.test(r.new?.event || "")).map(r => r.new.event).reverse());   // audit is newest first

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();

  for (const width of [1366, 390]) {
    const tag = `${width}px:`;
    const { ctx, page, errs } = await adminUsers(browser, base, width);
    ok(await page.locator("[data-va]").count() === 1, `${tag} only the non-Admin card has "View as user"`);
    const before = await page.evaluate(() => localStorage.getItem(DEMO_KEY));

    await startPreview(page);
    const st = await page.evaluate(() => ({ role: S.me.role, id: S.me.id, viewAs: S.viewAs, admin: allowed().includes("admin"), inv: moduleCan("inventory", "entry"), cheque: moduleCan("cheque", "entry"), hash: location.hash }));
    ok(st.viewAs && st.role === "staff" && st.id === STAFF.id, `${tag} app now runs as the Staff user`);
    ok(!st.admin, `${tag} Admin page is not reachable in the preview`);
    ok(st.inv && !st.cheque, `${tag} the user's custom module access applies (inventory yes, cheque no)`);
    ok(st.hash === "#/dash", `${tag} preview opens on the dashboard`);
    ok(await page.locator(".side [data-k='admin']").count() === 0, `${tag} Admin link is gone from the menu`);
    ok((await page.locator(".va-bar").textContent()).includes("Sample Staff"), `${tag} bar names the user`);
    ok((await viewAsEvents(page)).join() === "view_as_start", `${tag} start written to the audit log before the preview`);
    if (width === 390) ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} no sideways scroll on a phone`);

    const blocked = await page.evaluate(async () => {
      const r = {}, tryIt = async f => { try { await f(); return "allowed"; } catch (e) { return e.code || e.message; } };
      r.save = await tryIt(() => DemoAPI.save());
      r.outbox = await tryIt(() => Outbox.add("cheque", { id: "x" }));
      demoStore.cheques.push({ id: "preview-only" });   // a write that slipped into memory must not be kept
      const calls = [], q = { select: () => (calls.push("select"), "rows"), insert: () => calls.push("insert"), upsert: () => calls.push("upsert"), update: () => calls.push("update"), delete: () => calls.push("delete") };
      const fake = { from: () => q, rpc: n => (calls.push("rpc:" + n), "rpc"), schema: () => fake, rest: {},
        storage: { from: () => ({ upload: () => calls.push("upload"), remove: () => calls.push("remove"), createSignedUrl: () => "url" }) },
        auth: { getUser: () => "me", updateUser: () => calls.push("updateUser"), mfa: { enroll: () => calls.push("enroll"), listFactors: () => "factors" } },
        functions: { invoke: () => calls.push("invoke") } };
      const c = viewAsClient(fake);
      for (const k of ["insert", "upsert", "update", "delete"]) r[k] = await tryIt(() => c.from("cheques")[k]({}));
      r.select = c.from("cheques").select("*");
      r.rpcWrite = await tryIt(() => c.rpc("dist_set_status", {}));
      r.rpcRead = c.rpc("tally_overview", {});
      r.upload = await tryIt(() => c.storage.from("cheque-photos").upload("p", null));
      r.remove = await tryIt(() => c.storage.from("cheque-photos").remove(["p"]));
      r.signed = c.storage.from("cheque-photos").createSignedUrl("p");
      r.updateUser = await tryIt(() => c.auth.updateUser({ password: "x" }));
      r.enroll = await tryIt(() => c.auth.mfa.enroll({}));
      r.factors = c.auth.mfa.listFactors(); r.getUser = c.auth.getUser();
      r.invoke = await tryIt(() => c.functions.invoke("notify"));
      r.schema = await tryIt(() => c.schema("public"));
      r.calls = calls.join();
      return r;
    });
    const deny = "view_as_read_only";
    ok(blocked.save === deny && blocked.outbox === deny, `${tag} demo save and offline Outbox refuse`);
    ok(["insert", "upsert", "update", "delete"].every(k => blocked[k] === deny), `${tag} table insert / upsert / update / delete refuse`);
    ok(blocked.rpcWrite === deny && blocked.rpcRead === "rpc", `${tag} write RPC refused, read-only RPC passes`);
    ok(blocked.upload === deny && blocked.remove === deny && blocked.signed === "url", `${tag} photo upload / remove refused, viewing a photo works`);
    ok(blocked.updateUser === deny && blocked.enroll === deny && blocked.factors === "factors" && blocked.getUser === "me", `${tag} password and 2FA changes refused, session checks work`);
    ok(blocked.invoke === deny && blocked.schema === deny, `${tag} functions and other schemas refused`);
    ok(blocked.select === "rows" && blocked.calls === "select,rpc:tally_overview", `${tag} only reads reached the client`);

    await Promise.all([page.waitForEvent("load"), page.click("#va-exit")]);
    await page.waitForSelector(".shell");
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({ role: S.me.role, viewAs: !!S.viewAs, bar: !!document.querySelector(".va-bar"), hash: location.hash, kept: JSON.parse(localStorage.getItem(DEMO_KEY)).cheques.some(c => c.id === "preview-only") }));
    ok(after.role === "admin" && !after.viewAs && !after.bar, `${tag} Exit preview brings the Admin back`);
    ok(after.hash.startsWith("#/admin"), `${tag} returns to Admin → Users`);
    ok(!after.kept, `${tag} nothing changed during the preview was kept`);
    ok((await viewAsEvents(page)).join() === "view_as_start,view_as_end", `${tag} end written to the audit log`);
    const now = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem(DEMO_KEY)); s.audit = []; return JSON.stringify(s); });
    const was = JSON.parse(before); was.audit = [];
    ok(now === JSON.stringify(was), `${tag} stored data is the same as before the preview (apart from the two audit lines)`);

    if (width === 1366) {   // auto-lock during a preview: end it first, then lock as the Admin
      await page.waitForSelector(`[data-va='${STAFF.id}']`);
      await startPreview(page);
      await Promise.all([page.waitForEvent("load"), page.evaluate(() => lockNow())]);
      await page.waitForSelector("#lockroot .lkc");
      const lk = await page.evaluate(() => ({ role: S.me.role, viewAs: !!S.viewAs, who: document.querySelector("#lockroot").textContent }));
      ok(lk.role === "admin" && !lk.viewAs && !lk.who.includes("Sample Staff"), `${tag} auto-lock ends the preview and locks as the Admin`);
      ok((await viewAsEvents(page)).join() === "view_as_start,view_as_end,view_as_start,view_as_end", `${tag} lock also writes the end to the audit log`);
    }
    ok(!errs.length, `${tag} no page errors${errs.length ? ": " + errs.join(" | ") : ""}`);
    await ctx.close();
  }

  // Staff and Boss never get the button or the preview
  for (const role of ["staff", "boss"]) {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await ctx.newPage();
    await page.goto(base); await page.waitForSelector("[data-demo]"); await page.click(`[data-demo^='${role}']`); await page.waitForSelector(".shell");
    const r = await page.evaluate(staff => { viewAsStart(staff); return { modal: !!document.querySelector("#va-go"), viewAs: !!S.viewAs }; }, STAFF);
    ok(!r.modal && !r.viewAs, `${role}: cannot start a preview`);
    await ctx.close();
  }

  await browser.close(); srv.close();
  if (fails.length) { console.log(`\n${fails.length} check(s) failed`); process.exit(1); }
  console.log("\nview-as test: all checks passed");
})().catch(e => { console.error(e); process.exit(1); });
