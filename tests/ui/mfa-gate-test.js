#!/usr/bin/env node
/* 2FA start-up gate test — mocked Supabase client, no network, no real data.
 *
 * Serves the repo with a non-empty Supabase URL (so the app is NOT in demo mode)
 * and replaces vendor/supabase.js with a scripted mock. Each scenario sets the
 * session's assurance level, factors, errors, online state and the session saved
 * on the device, then checks which screen the app stops on:
 *   pass    = the app went past the 2FA check (cached data or loading)
 *   gate    = 6-digit code screen for an existing factor
 *   enroll  = 2FA setup screen (QR code)
 *   blocked = "Try again / Sign out" screen; nothing else is shown
 *
 *   node tests/ui/mfa-gate-test.js [--root DIR]
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const ROOT = args.includes("--root") ? path.resolve(args[args.indexOf("--root") + 1]) : path.resolve(__dirname, "..", "..");
const CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "https://mock.invalid", SUPABASE_ANON_KEY: "mock", START_DATE: "2026-11-14" };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

/* Scripted stand-in for supabase-js. Behaviour comes from window.__MFA (set per scenario). */
const MOCK = `window.supabase = { createClient() {
  const S = window.__MFA, log = S.log = [];
  const chain = res => { const o = {}; for (const m of ["select","eq","neq","order","range","limit","in","gte","lte","lt","gt","is","not","or","filter","match","ilike","like","contains","update","insert","upsert","delete"]) o[m] = () => o;
    o.maybeSingle = o.single = async () => res.one; o.then = (a, b) => Promise.resolve(res.many).then(a, b); return o; };
  return {
    from: t => t === "profiles" ? chain({ one: { data: { id: "u1", email: "u@x", name: "Test", role: S.role, active: true }, error: null }, many: { data: [], error: null } }) : chain({ one: { data: null, error: null }, many: { data: [], error: null, count: 0 } }),
    rpc: async n => n === "my_login_status" ? (S.login === "missing" ? { data: null, error: { code: "PGRST202", message: "Could not find the function" } } : { data: S.login || null, error: null })
      : n === "mark_email_verified" ? { data: null, error: { message: "email_code_needed" } } : { data: null, error: null }, functions: { invoke: async () => ({ data: null, error: null }) },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null }), upload: async () => ({}) }) },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u1" }, access_token: "x" } }, error: null }),
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
      signOut: async () => { log.push("signOut"); return { error: null }; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => { log.push("aal"); if (S.aalThrow) throw new Error(S.aalThrow); if (S.aalError) return { data: null, error: { message: S.aalError } }; return { data: { currentLevel: S.cur, nextLevel: S.next, currentAuthenticationMethods: [] }, error: null }; },
        listFactors: async () => { log.push("listFactors"); if (S.lfError) return { data: null, error: { message: "list failed" } }; const f = S.factors || []; return { data: { totp: f, all: f }, error: null }; },
        enroll: async () => { log.push("enroll"); return S.enrollError ? { data: null, error: { message: "enroll failed" } } : { data: { id: "f-new", totp: { qr_code: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", secret: "SECRET" } }, error: null }; },
        unenroll: async () => ({ error: null }),
        challengeAndVerify: async ({ code }) => { log.push("verify"); return code === "123456" ? { data: {}, error: null } : { data: null, error: { message: "bad code" } }; },
      },
    },
  };
} };`;

function serve() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]);
    if (u.endsWith("/config.js")) { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(CONFIG); }
    if (u.endsWith("/vendor/supabase.js")) { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(MOCK); }
    const f = path.join(ROOT, u === "/" ? "index.html" : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

const VF = [{ id: "f1", factor_type: "totp", status: "verified" }];
const jwt = aal => "h." + Buffer.from(JSON.stringify({ aal, sub: "u1" })).toString("base64url") + ".s";
const LS = (p, st = {}) => ({ policy: { sales_email: false, sales_phone: false, sales_2fa: false, ...p }, email: "u@x", email_verified: false, phone_verified: false, ...st });
const stored = (aal, factors) => ({ access_token: jwt(aal), user: { id: "u1", factors } });

// name, scenario, expected screen [, follow-up]
const CASES = [
  ["staff, no 2FA, online", { role: "staff", cur: "aal1", next: "aal1" }, "pass"],
  ["boss with 2FA, already verified", { role: "boss", cur: "aal2", next: "aal2" }, "pass"],
  ["user with 2FA, not yet verified: code screen", { role: "staff", cur: "aal1", next: "aal2", factors: VF }, "gate"],
  ["code screen: right code continues", { role: "staff", cur: "aal1", next: "aal2", factors: VF }, "gate", "code"],
  ["level check returns an error", { role: "staff", aalError: "server error" }, "blocked"],
  ["level check network error, no saved session", { role: "staff", aalThrow: "Failed to fetch" }, "blocked"],
  ["level check network error, saved session ok", { role: "staff", aalThrow: "Failed to fetch", stored: stored("aal1", []) }, "pass"],
  ["code screen: factor list fails", { role: "staff", cur: "aal1", next: "aal2", lfError: true }, "blocked"],
  ["admin without 2FA: setup screen", { role: "admin", cur: "aal1", next: "aal1", factors: [] }, "enroll"],
  ["admin without 2FA: setup cannot start", { role: "admin", cur: "aal1", next: "aal1", factors: [], enrollError: true }, "blocked"],
  ["admin: factor list fails", { role: "admin", cur: "aal1", next: "aal1", lfError: true }, "blocked"],
  ["admin: factor added on another device", { role: "admin", cur: "aal1", next: "aal1", factors: VF }, "gate"],
  ["offline staff without 2FA, cached data", { role: "staff", offline: true, stored: stored("aal1", []) }, "pass"],
  ["offline user with 2FA, session verified", { role: "staff", offline: true, stored: stored("aal2", VF) }, "pass"],
  ["offline user with 2FA, session not verified", { role: "staff", offline: true, stored: stored("aal1", VF) }, "blocked"],
  ["offline admin without 2FA", { role: "admin", offline: true, stored: stored("aal1", []) }, "blocked"],
  ["offline admin with 2FA, session verified", { role: "admin", offline: true, stored: stored("aal2", VF) }, "pass"],
  ["offline, no saved session", { role: "staff", offline: true }, "blocked"],
  ["blocked screen: Sign out", { role: "staff", aalError: "server error" }, "blocked", "signout"],
  // v6.248 Sales login security options (Admin switches; all off by default)
  ["sales, options off", { role: "sales", cur: "aal1", next: "aal1", login: LS({}) }, "pass"],
  ["sales, before migration 52 (no status function)", { role: "sales", cur: "aal1", next: "aal1", login: "missing" }, "pass"],
  ["sales, 2FA switched on, no factor yet: setup screen", { role: "sales", cur: "aal1", next: "aal1", factors: [], login: LS({ sales_2fa: true }) }, "enroll"],
  ["sales, 2FA switched on, factor: code screen", { role: "sales", cur: "aal1", next: "aal2", factors: VF, login: LS({ sales_2fa: true }) }, "gate"],
  ["sales, email switched on, not verified: email screen", { role: "sales", cur: "aal1", next: "aal1", login: LS({ sales_email: true }) }, "email"],
  ["sales, email verified, phone switched on: phone screen", { role: "sales", cur: "aal1", next: "aal1", login: LS({ sales_email: true, sales_phone: true }, { email_verified: true }) }, "phone"],
  ["sales, email and phone verified", { role: "sales", cur: "aal1", next: "aal1", login: LS({ sales_email: true, sales_phone: true }, { email_verified: true, phone_verified: true }) }, "pass"],
  ["staff ignores the sales options", { role: "staff", cur: "aal1", next: "aal1", login: LS({ sales_email: true, sales_phone: true, sales_2fa: true }) }, "pass"],
];

async function screen(page) {
  return page.evaluate(() => {
    if (document.querySelector("#mf-retry")) return "blocked";
    if (document.querySelector('#app img[alt="QR"]')) return "enroll";
    if (document.querySelector("#mf-c")) return "gate";
    if (document.querySelector("#sv-p")) return "phone";
    if (document.querySelector("#sv-send")) return "email";
    return "pass";
  });
}

async function run(browser, base, [name, sc, want, then]) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(sc => {
    window.__MFA = sc;
    Object.defineProperty(Navigator.prototype, "onLine", { get: () => !sc.offline, configurable: true });
    try {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("nabiad_lang", "en");
        localStorage.setItem("nabiad_cache_v2", JSON.stringify({ u: "u1", me: { id: "u1", email: "u@x", name: "Test", role: sc.role, edit_days: 0, module_access: null }, t: Date.now(), accounts: [], books: [], marks: [], cheques: [], reminders: [], lastBal: null, snap: null }));
        if (sc.stored) localStorage.setItem("sb-mock-auth-token", JSON.stringify(sc.stored));
      }
    } catch (e) { }
  }, sc);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(base + "/index.html");
  await page.waitForTimeout(1500);
  let got = await screen(page), note = "";
  // v6.308: on a wide screen every one of these cards stands in the middle
  if (got !== "pass") {
    await page.setViewportSize({ width: 1920, height: 950 });
    const off = await page.evaluate(() => { const r = document.querySelector(".login>.card").getBoundingClientRect(); return Math.max(Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2), r.height < innerHeight - 40 ? Math.abs(r.top + r.height / 2 - innerHeight / 2) : 0); });
    if (off > 2) errors.push(`card is ${Math.round(off)} px off the centre`);
  }
  if (then === "code" && got === "gate") {
    await page.fill("#mf-c", "123456"); await page.waitForTimeout(1200); got = await screen(page); want = "pass"; note = " (after code)";
  }
  if (then === "signout" && got === "blocked") {
    await page.click("#mf-out"); await page.waitForTimeout(1200);
    const signed = await page.evaluate(() => !localStorage.getItem("nabiad_cache_v2"));
    note = signed ? " (sign-out cleared cache)" : " (sign-out did NOT clear cache)"; if (!signed) got = "signout-failed";
  }
  const cached = got === "pass" ? await page.evaluate(() => !!document.querySelector("#view")) : false;
  await ctx.close();
  const ok = got === want && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: expected ${want}, got ${got}${note}${got === "pass" ? (cached ? " [app opened]" : " [loading]") : ""}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
  return ok;
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  let fails = 0;
  for (const c of CASES) if (!(await run(browser, base, c))) fails++;
  await browser.close(); srv.close();
  console.log(`\n${CASES.length - fails}/${CASES.length} scenarios passed (root: ${ROOT})`);
  process.exit(fails ? 1 : 0);
})();
