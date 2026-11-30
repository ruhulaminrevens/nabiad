#!/usr/bin/env node
/* UI smoke test — demo mode only, no network, no real data.
 *
 * Serves the repo on localhost, forces DEMO mode (config.js is replaced with an
 * empty Supabase URL), signs in as each demo role and opens every page that role
 * can reach, at phone and desktop width, light and dark theme, Bangla and English.
 * Fails on any page error, console error, or sideways page scroll.
 *
 *   npm i --no-save playwright && npx playwright install chromium   (once)
 *   node tests/ui/ui-smoke-test.js [--quick] [--shots DIR]
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", ".."), FIX = path.join(ROOT, "tests", "fixtures");
const args = process.argv.slice(2);
const QUICK = args.includes("--quick");
const SHOTS = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
const DEMO_CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "", SUPABASE_ANON_KEY: "", START_DATE: "2026-11-14", PENDING_ALERT_DAYS: 3, CLOSING_REMIND_HOUR: 17, SKIP_FRIDAY: true };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".wasm": "application/wasm" };
const IGNORE = [/\/dev\/dist_parties/, /fonts\.g/, /favicon/, /ERR_FAILED/, /ERR_INTERNET_DISCONNECTED/];

function serve() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]);
    if (u.endsWith("/config.js")) { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(DEMO_CONFIG); }
    // made-up sample data for DEMO mode (real dev/ data is git-ignored and never used here)
    const f = u.startsWith("/dev/") ? path.join(FIX, "demo-" + path.basename(u)) : path.join(ROOT, u === "/" ? "index.html" : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

async function combo(browser, base, role, width, theme, lang) {
  const tag = `${role}/${width}px/${theme}/${lang}`, problems = [], errs = [];
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem("nabiad_theme", t); localStorage.setItem("nabiad_lang", l); } catch (e) { } }, [theme, lang]);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("response", r => { if (r.status() >= 400 && !IGNORE.some(rx => rx.test(r.url()))) errs.push(`http ${r.status()}: ${r.url().replace(base, "/")}`); });
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text()) && !IGNORE.some(rx => rx.test(m.text()))) errs.push("console: " + m.text()); });
  await page.goto(base);
  await page.waitForSelector("[data-demo]", { timeout: 15000 });
  await page.click(`[data-demo^='${role}']`);
  await page.waitForSelector(".shell", { timeout: 15000 });
  if (errs.length) problems.push(...errs.map(e => `${tag} login: ${e}`));
  // feature checks: What's new opens once on its own, Shift+N reopens it, ? opens shortcut help
  const seen = sel => page.waitForSelector(sel, { timeout: 4000 }).then(() => true, () => false);
  if (!(await seen(".modal .wn"))) problems.push(`${tag}: What's new did not open after the release`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await page.keyboard.press("Shift+N"); if (!(await seen(".modal .wn"))) problems.push(`${tag}: Shift+N did not open What's new`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await page.keyboard.press("?"); if (!(await seen(".modal .kbd-help"))) problems.push(`${tag}: ? did not open shortcut help`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  const keys = await page.evaluate("allowed()");
  for (const k of keys) {
    errs.length = 0;
    await page.evaluate(h => { location.hash = h; }, "#/" + k);
    await page.waitForTimeout(450);
    await page.keyboard.press("Escape");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 1) problems.push(`${tag} #${k}: page scrolls sideways by ${over}px`);
    const h1 = await page.evaluate(() => !!document.querySelector("#view, main, .content"));
    if (!h1) problems.push(`${tag} #${k}: no content area`);
    problems.push(...errs.map(e => `${tag} #${k}: ${e}`));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${role}-${width}-${theme}-${lang}-${k}.png`) }); }
  }
  await ctx.close();
  return { keys, problems };
}

module.exports = { serve };
if (require.main === module) (async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const roles = QUICK ? ["admin"] : ["admin", "staff", "boss"], themes = QUICK ? ["light"] : ["light", "dark"];
  let views = 0; const all = [];
  for (const r of roles) for (const w of [390, 1366]) for (const t of themes) for (const l of ["bn", "en"]) {
    const { keys, problems } = await combo(browser, base, r, w, t, l);
    views += keys.length; all.push(...problems);
    console.log(`${problems.length ? "FAIL" : "ok  "} ${r.padEnd(5)} ${String(w).padStart(4)}px ${t.padEnd(5)} ${l}  ${keys.length} pages, ${problems.length} problems`);
  }
  await browser.close(); srv.close();
  all.forEach(p => console.log("  - " + p));
  console.log(`${views} page views, ${all.length} problems`);
  process.exit(all.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
