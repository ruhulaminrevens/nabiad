#!/usr/bin/env node
/* Admin-only Engineering Command Center verification (Phase I) — demo mode only.
 * Verifies:
 *  - Admin can open #/admin?tab=eng, sees LIVE TELEMETRY & VERIFIED SNAPSHOT separation,
 *    interactive roadmap filters/search, PulsoIcon gallery + sync status motion, and release checklist.
 *  - Staff, Boss, and Admin in View-As-User preview CANNOT reach #/admin?tab=eng.
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };

async function bootDemo(browser, base, rolePrefix) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "99.0"); } catch { } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(base);
  await page.waitForSelector("[data-demo]");
  await page.click(`[data-demo^='${rolePrefix}']`);
  await page.waitForSelector(".shell");
  return { ctx, page, errs };
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    // 1. Admin access & interactive workflows
    {
      const { ctx, page, errs } = await bootDemo(browser, base, "admin");
      await page.evaluate(() => { location.hash = "#/admin?tab=eng"; });
      await page.waitForSelector(".eng-cc");

      const badges = await page.evaluate(() => [...document.querySelectorAll(".eng-badge")].map(b => b.textContent.trim()));
      ok(badges.some(b => b.includes("LIVE TELEMETRY")), "Admin sees LIVE TELEMETRY badge");
      ok(badges.some(b => b.includes("VERIFIED SNAPSHOT")), "Admin sees VERIFIED SNAPSHOT badge");

      // Filter roadmap by Owner Gate
      await page.click('[data-eng-f="owner"]');
      const ownerCount = await page.locator(".eng-phase").count();
      ok(ownerCount === 2, `Owner Gate filter narrows phases to 2 (got ${ownerCount})`);

      // Search roadmap
      await page.click('[data-eng-f="all"]');
      await page.fill("#eng-q", "Web Locks");
      const searchCount = await page.locator(".eng-phase").count();
      ok(searchCount === 1, `Roadmap search for 'Web Locks' returns 1 phase (got ${searchCount})`);

      // Switch to Live Telemetry & Icons tab
      await page.click('[data-eng-tab="telemetry"]');
      await page.waitForSelector(".eng-icon-gallery");
      const galleryTiles = await page.locator(".eng-icon-tile").count();
      ok(galleryTiles === 16, `Interactive PulsoIcon gallery renders 16 tiles (got ${galleryTiles})`);

      // Toggle finite sync status motion
      await page.click("#eng-sync-demo");
      const syncState = await page.evaluate(() => document.querySelector("#eng-sync-demo svg")?.getAttribute("data-pulso-status"));
      ok(syncState === "syncing", "Sync status motion toggle sets data-pulso-status='syncing'");
      await page.click("#eng-sync-demo");
      const syncCleared = await page.evaluate(() => document.querySelector("#eng-sync-demo svg")?.getAttribute("data-pulso-status"));
      ok(!syncCleared, "Sync status motion clears cleanly when toggled off");

      // Switch to Security, Load & Release tab
      await page.click('[data-eng-tab="security"]');
      const secText = await page.locator(".eng-cc").textContent();
      ok(secText.includes("schema_security_hardening_v1.sql") && secText.includes("schema_tally_posting_reliability_v1.sql"), "Staged SQL migrations listed as NOT APPLIED");
      ok(secText.includes("READ60"), "60-user isolated Postgres load metrics shown");

      // View-As-User preview MUST NOT reach Engineering Command Center
      await page.evaluate(() => {
        demoStore.users = [{ id: "u-s1", email: "staff@demo", name: "Staff Demo", role: "staff", active: true, module_access: {} }];
        DemoAPI.save();
        location.hash = "#/admin?tab=usr";
      });
      await page.waitForSelector("[data-va='u-s1']");
      await page.click("[data-va='u-s1']");
      await page.waitForSelector("#va-go");
      await page.click("#va-go");
      await page.waitForSelector(".va-bar");
      await page.evaluate(() => { location.hash = "#/admin?tab=eng"; });
      await page.waitForTimeout(300);
      const vaHasCc = await page.locator(".eng-cc").count();
      ok(vaHasCc === 0, "View-As-User preview cannot access Engineering Command Center");

      ok(errs.length === 0, `Admin/View-As zero page errors (${errs.join("; ") || "clean"})`);
      await ctx.close();
    }

    // 2. Staff & Boss denied access
    for (const role of ["staff", "boss"]) {
      const { ctx, page, errs } = await bootDemo(browser, base, role);
      await page.evaluate(() => { location.hash = "#/admin?tab=eng"; });
      await page.waitForTimeout(300);
      const ccCount = await page.locator(".eng-cc").count();
      const adminNav = await page.locator("a[href='#/admin']").count();
      ok(ccCount === 0 && adminNav === 0, `${role} cannot access Engineering Command Center or Admin nav`);
      ok(errs.length === 0, `${role} zero page errors (${errs.join("; ") || "clean"})`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.close();
  }
  if (fails.length) { console.error("FAILED:", fails); process.exit(1); }
  console.log("command-center-test PASS");
})();
