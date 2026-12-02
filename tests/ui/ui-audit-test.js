#!/usr/bin/env node
/* UI quality ratchet (Milestone 2, U1) — demo mode only, no network, no real data.
 *
 * Opens every page as the demo Admin at desktop (1366 px) and phone (390 px) width, light theme,
 * plus desktop dark (contrast) and a 360 px English phone (crowded rows), and counts per page:
 *   hscroll   sideways page scroll in px
 *   noName    visible controls with no accessible name (no text, aria-label, title, placeholder or label)
 *   small     visible buttons / block links smaller than 32 x 32 px (tap target; chart columns in .ivd-bars / .td-cols are not counted)
 *   fonts     distinct font sizes used by text in the page
 *   btnKinds  distinct looks (height | radius | font size) of action controls: .btn, .chip, .sn-chip, .iconbtn
 *             (v6.218: card-buttons, chart columns and stat tiles are not counted; they are not action buttons)
 *   lowContrast  text elements with contrast below 4.5:1 (3:1 for large text) against their background
 *   overflow  buttons, links and chips whose label spills outside their box (overlapping text), e.g. a chip squeezed in a row
 * and, from the CSS files: distinct hex colours and !important rules.
 *
 * The numbers are compared with tests/ui/ui-audit-baseline.json. A number that goes UP fails the test,
 * so the UI can only get cleaner. When a change makes numbers go DOWN, refresh the baseline:
 *   node tests/ui/ui-audit-test.js --update
 * Report only (never fails):  node tests/ui/ui-audit-test.js --report
 */
"use strict";
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");

const ROOT = path.resolve(__dirname, "..", ".."), BASE_FILE = path.join(__dirname, "ui-audit-baseline.json");
const UPDATE = process.argv.includes("--update"), REPORT = process.argv.includes("--report");
const FIXED_NOW = new Date("2026-11-20T11:00:00+06:00");   // same "today" every run, so demo counts do not drift by date
const RUNS = [["desk", 1366, "light", "bn"], ["phone", 390, "light", "bn"], ["desk-dark", 1366, "dark", "bn"], ["phone-en", 360, "light", "en"]];
const ONLY = { "desk-dark": ["lowContrast"], "phone-en": ["hscroll", "overflow", "small"] };   // extra runs keep only these numbers
const PAGE_KEYS = ["hscroll", "noName", "small", "fonts", "btnKinds", "lowContrast", "overflow"];

function cssStats() {
  const out = {};
  for (const f of fs.readdirSync(path.join(ROOT, "src")).filter(f => f.endsWith(".css")).sort()) {
    const s = fs.readFileSync(path.join(ROOT, "src", f), "utf8");
    out[f] = { hex: new Set((s.match(/#[0-9a-fA-F]{3,8}\b/g) || []).map(x => x.toLowerCase())).size, important: (s.match(/!important/g) || []).length };
  }
  return out;
}

/* runs inside the page */
function measure() {
  const CHART_MARKS = ".ivd-bars, .td-cols";   // chart columns are data marks, not tap targets or labels
  const vis = e => { const b = e.getBoundingClientRect(); const c = getComputedStyle(e); return b.width > 0 && b.height > 0 && c.visibility !== "hidden" && c.display !== "none"; };
  const view = document.querySelector("#view");
  const ctl = [...view.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea")].filter(vis);
  const named = e => {
    const t = (e.getAttribute("aria-label") || e.getAttribute("title") || e.textContent || e.getAttribute("placeholder") || (e.tagName === "INPUT" && /button|submit/.test(e.type) ? e.value : "") || "").trim();
    const lb = e.getAttribute("aria-labelledby") || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`));
    return !!(t || lb || e.closest("label") || e.querySelector("img[alt]:not([alt=''])"));
  };
  const small = ctl.filter(e => {
    if (e.tagName === "A" && getComputedStyle(e).display === "inline") return false;   // a link inside a sentence is exempt
    if (!(e.tagName === "BUTTON" || e.tagName === "A")) return false;
    if (e.closest(CHART_MARKS)) return false;   // chart columns: tall, narrow data marks; their width follows the number of days shown
    const b = e.getBoundingClientRect(); return b.height < 32 || b.width < 32;
  });
  const textEls = [...view.querySelectorAll("*")].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  const fonts = new Set(textEls.map(e => getComputedStyle(e).fontSize));
  const btnKinds = new Set([...view.querySelectorAll(".btn, .chip, .sn-chip, .iconbtn")].filter(vis).map(e => { const c = getComputedStyle(e); return Math.round(parseFloat(c.height)) + "|" + c.borderRadius + "|" + c.fontSize; }));
  // contrast: text colour against the first opaque background up the tree (gradients and images are skipped)
  const rgb = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = e => { for (let x = e; x; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.backgroundImage !== "none") return null; const c = rgb(cs.backgroundColor); if (c && c.a >= 0.99) return c; } return rgb(getComputedStyle(document.body).backgroundColor); };
  let lowContrast = 0;
  for (const e of textEls) {
    const cs = getComputedStyle(e); if (parseFloat(cs.opacity) < 1) continue;
    const fg = rgb(cs.color), bg = bgOf(e); if (!fg || !bg || fg.a < 0.99) continue;
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) lowContrast++;
  }
  const overflow = [...view.querySelectorAll("button, a[href], .chip, .pill, .badge, [data-mf]")].filter(vis).filter(e => !e.closest(CHART_MARKS)).filter(e => {
    const cs = getComputedStyle(e); if (cs.overflowX !== "visible" || cs.textOverflow === "ellipsis") return false;
    return e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0;
  }).length;
  const de = document.documentElement;
  return { overflow, hscroll: Math.max(0, de.scrollWidth - de.clientWidth), noName: ctl.filter(e => !named(e)).length, small: small.length, fonts: fonts.size, btnKinds: btnKinds.size, lowContrast };
}

async function run(browser, base, [tag, width, theme, lang]) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem("nabiad_theme", t); localStorage.setItem("nabiad_lang", l); } catch (e) { } }, [theme, lang]);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  await page.goto(base);
  await page.waitForSelector("[data-demo]", { timeout: 15000 });
  await page.click("[data-demo^='admin']");
  await page.waitForSelector(".shell", { timeout: 15000 });
  await page.waitForTimeout(600); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  const out = {};
  for (const k of await page.evaluate("allowed()")) {
    await page.evaluate(h => { location.hash = h; }, "#/" + k);
    try { await page.waitForFunction(() => { const v = document.querySelector("#view"); return v && v.children.length && !v.querySelector(".skel"); }, null, { timeout: 8000 }); } catch (e) { }
    await page.waitForTimeout(400); await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    // let entry animations finish first: a card that is still scaling in measures smaller than it is (flaky 'small' counts)
    await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => { }))), new Promise(r => setTimeout(r, 1500))]));
    const m = await page.evaluate(measure);
    out[k] = ONLY[tag] ? Object.fromEntries(ONLY[tag].map(x => [x, m[x]])) : m;
  }
  await ctx.close();
  return out;
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const now = { css: cssStats(), pages: {} };
  (await Promise.all(RUNS.map(r => run(browser, base, r)))).forEach((o, i) => { now.pages[RUNS[i][0]] = o; });   // the 4 runs are independent: run them side by side
  await browser.close(); srv.close();

  const totals = {};
  for (const [tag, pages] of Object.entries(now.pages)) for (const m of Object.values(pages)) for (const [k, v] of Object.entries(m)) totals[`${tag}.${k}`] = (totals[`${tag}.${k}`] || 0) + v;
  console.log("UI audit totals (all pages):", JSON.stringify(totals));
  console.log("CSS:", JSON.stringify(now.css));

  if (UPDATE || !fs.existsSync(BASE_FILE)) { fs.writeFileSync(BASE_FILE, JSON.stringify(now, null, 1) + "\n"); console.log("baseline written:", path.relative(ROOT, BASE_FILE)); return; }
  const base0 = JSON.parse(fs.readFileSync(BASE_FILE, "utf8")), worse = [], better = [];
  const cmp = (label, was, is) => { if (was === undefined) return; if (is > was) worse.push(`${label}: ${was} -> ${is}`); else if (is < was) better.push(`${label}: ${was} -> ${is}`); };
  for (const [f, s] of Object.entries(now.css)) for (const k of ["hex", "important"]) cmp(`css ${f} ${k}`, base0.css[f]?.[k], s[k]);
  for (const [tag, pages] of Object.entries(now.pages)) for (const [p, m] of Object.entries(pages)) for (const k of PAGE_KEYS) if (k in m) cmp(`${tag} #${p} ${k}`, base0.pages[tag]?.[p]?.[k], m[k]);
  if (better.length) console.log(`better than baseline (${better.length}); refresh with --update:\n  ` + better.join("\n  "));
  if (worse.length) { console.log(`WORSE than baseline (${worse.length}):\n  ` + worse.join("\n  ")); if (!REPORT) process.exit(1); }
  else console.log("ok: no UI number got worse than the baseline");
})().catch(e => { console.error(e); process.exit(1); });
