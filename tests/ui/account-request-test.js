#!/usr/bin/env node
/* v6.307 registration (demo mode, no network): a visitor sends a request, the Admin sees it, rejects or approves it.
   The database rules (who may read, limits) are checked in tests/db/account-requests-test.sql. */
"use strict";
const { chromium } = require("playwright"), { serve } = require("./ui-smoke-test.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript(() => { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "99"); }); await ctx.route(/^https:/, r => r.abort());
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("dialog", d => d.accept());
  const send = async (n, e, m) => { await p.click("[data-lx=up]"); await p.fill("#rn", n); await p.fill("#re", e); await p.fill("#rp", m); await p.click("#rb"); };
  const open = () => p.evaluate(() => (demoStore.account_requests || []).filter(x => x.status === "pending").length);
  await p.goto(base); await p.waitForSelector("#rf", { state: "attached" });

  await send("Nadia Test", "not-an-email", "01700000000"); ok(await p.locator(".lx-f.bad #re").count() === 1 && await open() === 0, "a wrong email is marked, nothing is sent");
  await send("Nadia Test", "nadia@test.example", "12"); ok(await p.locator(".lx-f.bad #rp").count() === 1 && await open() === 0, "a wrong mobile number is marked, nothing is sent");
  await p.evaluate(() => { window._r = API.requestAccount; API.requestAccount = async () => { throw userErr("too_many_requests"); }; });
  await send("Nadia Test", "nadia@test.example", "01700000000"); await p.waitForFunction(() => document.querySelector("#rx").textContent);
  ok(/Too many requests/.test(await p.textContent("#rx")) && await p.locator("#rb").isEnabled(), "a refused request says why and can be sent again");
  await p.evaluate(() => { API.requestAccount = window._r; });
  await send("Nadia Test", " Nadia@Test.example ", "০১৭০০-০০০০০০"); await p.waitForSelector(".lx-ok");
  ok(await p.evaluate(() => { const x = demoStore.account_requests[0]; return x.email === "nadia@test.example" && x.phone === "01700000000"; }), "the request is saved with a clean email and number (Bangla digits too)");
  ok(await p.evaluate(() => { const b = document.querySelector(".lx-h").getBoundingClientRect(), c = document.querySelector(".lx-ok .btn").getBoundingClientRect(); return c.bottom <= b.bottom && document.documentElement.scrollWidth <= innerWidth; }), "the answer fits its card on a phone");
  await p.click(".lx-ok .btn"); ok(await p.locator(".lx-p.on[data-p=in] #em").count() === 1, "back to the log in form");
  await p.evaluate(async () => { await API.requestAccount("<b>Rafi</b>", "rafi@test.example", "01800000000"); });

  await p.click("[data-demo^='admin']"); await p.waitForSelector(".shell");
  await p.waitForFunction(() => sysAlerts().some(a => /2 registration requests/.test(a.t)));
  ok(true, "the Admin's bell counts the requests");
  await p.evaluate(() => { location.hash = "#/admin"; }); await p.waitForSelector(".adm-rows li:has-text('Registration requests') .adm-fix");
  ok(await p.textContent("[data-nb=usr]") === "2", "Admin menu badge"); await p.click(".adm-rows li:has-text('Registration requests') .adm-fix");
  await p.waitForSelector(".adm-req li"); ok(await p.locator(".adm-req li").count() === 2 && await p.locator(".adm-req b b").count() === 0, "both requests are listed, names are shown as text");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll at 360 px");
  await p.click(".adm-req li:has-text('rafi') [data-rj]"); await p.waitForFunction(() => document.querySelectorAll(".adm-req li").length === 1);
  ok(!await p.evaluate(() => (demoStore.users || []).some(u => u.email === "rafi@test.example")), "reject creates no login");
  await p.click(".adm-req [data-ap]"); await p.waitForSelector("#nu-ok");
  ok(await p.inputValue("#nu-n") === "Nadia Test" && await p.inputValue("#nu-e") === "nadia@test.example" && await p.locator("#nu-e[readonly]").count() === 1 && (await p.inputValue("#nu-p")).length >= 10, "approve opens the filled-in form with a password");
  await p.click("#nu-r [data-r=boss]"); await p.click("#nu-ok"); await p.waitForSelector(".cred");
  ok(await p.evaluate(() => demoStore.users.some(u => u.email === "nadia@test.example" && u.role === "boss")), "approve creates the login with the chosen role");
  await p.click("#cr-x"); await p.waitForFunction(() => !document.querySelector(".adm-req")); ok(await p.evaluate(() => !(S.regReq || []).length), "the list is gone when nothing is waiting");

  ok(await p.evaluate(async () => { await API.requestAccount("Nadia Again", "nadia@test.example", "01700000000"); return (await API.accountRequests()).length === 0; }), "an email that has a login adds nothing to the Admin's list");
  await p.evaluate(async () => { await API.requestAccount("Late Person", "late@test.example", "01900000000"); S.me.role = "staff"; S.regReq = null; regCount(true); await new Promise(r => setTimeout(r, 50)); });
  ok(await p.evaluate(() => !S.regReq), "a staff login never asks for the requests");
  ok(!errs.length, "no script error " + errs.join(" | "));
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
