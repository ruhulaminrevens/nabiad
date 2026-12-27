#!/usr/bin/env node
/* PulsoIcon animated icon system verification (Phase C) — demo mode only.
 * Verifies upstream metadata, dual-track draw timing [100, 550], fill:"both" stagger,
 * smooth 250ms reset, instant spin reset, touch playback, live reduced-motion cancel,
 * safe SVG allowlist, zero <svg>undefined</svg> (F-10), and leak-free SPA navigation.
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails.push(msg); };

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block" });
    await ctx.addInitScript(() => { try { localStorage.setItem("nabiad_lang", "en"); localStorage.setItem("nabiad_seen_release", "99.0"); } catch { } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await ctx.newPage(), errs = [];
    page.on("pageerror", e => errs.push(e.message));
    page.on("dialog", d => d.accept());

    await page.goto(base);
    await page.waitForSelector("[data-demo]");
    await page.click("[data-demo^='admin']");
    await page.waitForSelector(".shell");

    // 1. Upstream runtime classification & metadata
    const rt = await page.evaluate(() => window.PulsoIcon && window.PulsoIcon.RUNTIME);
    ok(rt && rt.upstream === "CityPulso/PulsoIcon-Package", "PulsoIcon upstream matches CityPulso/PulsoIcon-Package");
    ok(rt && rt.commit === "b13f966ab49104e7be6d4392ec8f9c55cc6bc32d", "PulsoIcon pinned commit verified");
    ok(rt && rt.licenseSha === "19c35a748caeda0ab5092ae08501e9ec008612a0", "PulsoIcon LICENSE Git blob SHA verified");
    ok(rt && rt.engine === "waapi-port" && rt.motionLibraryParityClaimed === false, "Honest WAAPI runtime classification (no false motion-library parity claim)");
    ok(rt && rt.iconCount === 70, `70 semantic icons registered (got ${rt && rt.iconCount})`);

    // 2. Safe SVG allowlist & zero undefined icons across all 70 slots
    const safety = await page.evaluate(() => {
      const pi = window.PulsoIcon;
      const bad = [];
      for (const k of pi.KEYS) {
        const html = pi.render(k);
        if (!html || html.includes("undefined")) bad.push(`undefined:${k}`);
        if (/<script|<foreignObject|<use\b|on[a-z]+\s*=|javascript:/i.test(html)) bad.push(`unsafe:${k}`);
      }
      const f10Alert = ico("alert"), f10Dash = ico("dash");
      return { bad, alertOk: !!f10Alert && !f10Alert.includes("undefined"), dashOk: !!f10Dash && !f10Dash.includes("undefined") };
    });
    ok(safety.bad.length === 0, `Safe SVG allowlist & valid markup for all 70 icons (${safety.bad.join(",") || "clean"})`);
    ok(safety.alertOk && safety.dashOk, "F-10 fixed: ico('alert') and ico('dash') render valid PulsoIcons");

    // 3. Dual-track draw timing [100ms opacity, 550ms strokeDasharray] + fill:'both' + stagger + 250ms reset + 0ms spin reset
    await page.waitForTimeout(3500);   // v6.243: let the page-open entrance run (finite, auto-reset) end first
    const motion = await page.evaluate(async () => {
      const host = document.createElement("div");
      host.innerHTML = [
        `<button id="pi-shield" type="button">${ico("shield")}</button>`,
        `<button id="pi-dash" type="button">${ico("dash")}</button>`,
        `<button id="pi-refresh" type="button">${ico("refresh")}</button>`
      ].join("");
      document.body.appendChild(host);

      const shieldSvg = host.querySelector("#pi-shield svg");
      const dashSvg = host.querySelector("#pi-dash svg");
      const refreshSvg = host.querySelector("#pi-refresh svg");

      // Play shield (contains draw recipe on check path)
      window.PulsoIcon.play(shieldSvg);
      const drawEl = shieldSvg.querySelector('[data-pi-n="1"]');
      const drawAnims = drawEl.getAnimations();
      const drawDurs = drawAnims.map(a => a.effect.getTiming().duration).sort((a, b) => a - b);
      const drawFills = drawAnims.map(a => a.effect.getTiming().fill);

      // Play dash (4 staggered rect nodes: delays 0, 60, 120, 180)
      window.PulsoIcon.play(dashSvg);
      const dashDelays = [...dashSvg.querySelectorAll("[data-pi-n]")].map(el => el.getAnimations()[0]?.effect.getTiming().delay).sort((a, b) => a - b);

      // Reset dash -> should run 250ms ease-out normal animation
      window.PulsoIcon.reset(dashSvg);
      const resetDur = dashSvg.querySelector('[data-pi-n="0"]').getAnimations()[0]?.effect.getTiming().duration;

      // Play refresh (spin) then reset -> spin normal duration is 0ms (no running anims after reset)
      window.PulsoIcon.play(refreshSvg);
      const spinActive = refreshSvg.querySelector('[data-pi-n="0"]').getAnimations().length;
      window.PulsoIcon.reset(refreshSvg);
      const spinAfterReset = refreshSvg.querySelector('[data-pi-n="0"]').getAnimations().length;

      // Touch playback auto-resets cleanly (stop the page-open entrance players first: this check is about one touch play)
      window.PulsoIcon.stopAllActive();
      const touchDone = window.PulsoIcon.play(shieldSvg, { autoReset: true });
      await touchDone;
      await new Promise(r => setTimeout(r, 320));
      // on a slow machine the page may start its own finite entrance players meanwhile: let those end. A leaked player never ends.
      for (let i = 0; i < 40 && window.PulsoIcon.activeCount(); i++) await new Promise(r => setTimeout(r, 50));
      const activeAfterTouch = window.PulsoIcon.activeCount();

      host.remove();
      window.PulsoIcon.stopAllActive();
      return { drawDurs, drawFills, dashDelays, resetDur, spinActive, spinAfterReset, activeAfterTouch };
    });

    ok(JSON.stringify(motion.drawDurs) === "[100,550]", `draw recipe dual-track timing verified: ${JSON.stringify(motion.drawDurs)}`);
    ok(motion.drawFills.every(f => f === "both"), `fill:'both' active during hover/focus: ${JSON.stringify(motion.drawFills)}`);
    ok(JSON.stringify(motion.dashDelays) === "[0,60,120,180]", `layout-dashboard stagger delays verified: ${JSON.stringify(motion.dashDelays)}`);
    ok(motion.resetDur === 250, `smooth 250ms resting reset verified (got ${motion.resetDur}ms)`);
    ok(motion.spinActive > 0 && motion.spinAfterReset === 0, `spin plays and resets instantly at 0ms (active=${motion.spinActive}, after=${motion.spinAfterReset})`);
    ok(motion.activeAfterTouch === 0, `touch finite playback resets cleanly (activeCount=${motion.activeAfterTouch})`);

    // 4. Reduced motion via Settings toggle (#st-rm) and prefers-reduced-motion media query
    await page.evaluate(() => { location.hash = "#/settings"; });
    await page.waitForSelector("#st-rm");
    await page.evaluate(() => document.querySelector("#st-rm input[value='1']").click());   // What's new may be open on top
    const rmToggle = await page.evaluate(() => {
      const btn = document.querySelector("#st-sync");
      const svg = btn && btn.querySelector("svg[data-pulso]");
      window.PulsoIcon.play(svg);
      return {
        attr: document.documentElement.dataset.reducedMotion,
        reduced: window.PulsoIcon.reducedMotion(),
        active: window.PulsoIcon.activeCount()
      };
    });
    ok(rmToggle.attr === "true" && rmToggle.reduced === true && rmToggle.active === 0, "Settings Reduce Motion toggle suppresses WAAPI playback immediately");
    await page.evaluate(() => document.querySelector("#st-rm input[value='0']").click());   // What's new may be open on top

    // OS prefers-reduced-motion emulation
    await page.emulateMedia({ reducedMotion: "reduce" });
    const rmMedia = await page.evaluate(async () => {
      // the browser reports the changed setting to the page with its next frame; players that were running stop then
      for (let i = 0; i < 2; i++) await new Promise(r => requestAnimationFrame(r));
      const svg = document.querySelector("svg[data-pulso]");
      window.PulsoIcon.play(svg);
      return { reduced: window.PulsoIcon.reducedMotion(), active: window.PulsoIcon.activeCount() };
    });
    ok(rmMedia.reduced === true && rmMedia.active === 0, "OS prefers-reduced-motion suppresses animations");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // 5. SPA route-churn leak check + zero <svg>undefined</svg> across key routes
    // Park the cursor in a blank corner first: the cursor left over from the login click must not hover a new button
    // (a hover animation still running after 180 ms is not a leak; this check is about players left behind by route changes).
    await page.mouse.move(1, 899);
    const routes = ["#/dash", "#/cheques", "#/closing", "#/cash", "#/dcol", "#/ivdash", "#/accounts", "#/admin", "#/admin?tab=eng", "#/settings"];
    let undefCount = 0;
    for (const r of routes) {
      await page.evaluate(h => { location.hash = h; }, r);
      await page.waitForTimeout(180);
      const hit = await page.evaluate(() => [...document.querySelectorAll("svg")].filter(s => s.innerHTML.includes("undefined")).length);
      undefCount += hit;
    }
    // v6.243: a newly opened page plays each visible icon once (entrance, auto-reset). Give that finite run time to end:
    // a player still active after it would be a leak.
    await page.waitForTimeout(3500);
    const postChurnActive = await page.evaluate(() => window.PulsoIcon.activeCount());
    ok(undefCount === 0, `Zero <svg>undefined</svg> across ${routes.length} routes`);
    ok(postChurnActive === 0, `Zero leaked active PulsoIcon players after ${routes.length} SPA route transitions (active=${postChurnActive})`);
    ok(errs.length === 0, `Zero page errors (${errs.join("; ") || "clean"})`);

    await ctx.close();
  } finally {
    await browser.close();
    srv.close();
  }
  if (fails.length) { console.error("FAILED:", fails); process.exit(1); }
  console.log("pulsoicon-test PASS");
})();
