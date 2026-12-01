#!/usr/bin/env node
/* Collection edit guard test — mocked Supabase client, no network, no real data.
 *
 * An edit of a Distribution collection is not sent to Tally. So a collection that
 * is in the Tally posting queue must not be edited from Collection Entry, or
 * Nabiad and Tally would disagree. The Admin must cancel it and enter a new one.
 * The check runs when Edit is clicked and again on Save, and fails closed: if the
 * posting status cannot be read, the edit is blocked.
 *
 *   node tests/ui/collection-edit-guard-test.js
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "https://mock.invalid", SUPABASE_ANON_KEY: "mock", START_DATE: "2026-11-14" };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

/* Scripted supabase-js stand-in. window.__T sets: rows, status (one entry per status call, the last repeats; "error" or an array). */
const MOCK = `window.supabase = { createClient() {
  const T = window.__T; T.updated = []; T.statusCalls = 0;
  const chain = (table, res) => { const o = {}; let upd = false, updId = null;
    for (const m of ["select","neq","order","range","limit","in","gte","lte","lt","gt","is","not","or","filter","match","ilike","like","contains","delete","insert","upsert"]) o[m] = () => o;
    o.update = () => { upd = true; return o; };
    o.eq = (k, v) => { if (upd && k === "id") updId = v; return o; };
    o.maybeSingle = o.single = async () => { if (upd) { T.updated.push(table + ":" + updId); return { data: { ...T.rows.find(r => r.id === updId) }, error: null }; } return res.one; };
    o.then = (a, b) => { if (upd) { T.updated.push(table + ":" + updId); return Promise.resolve({ data: null, error: null }).then(a, b); } return Promise.resolve(res.many).then(a, b); };
    return o; };
  return {
    from: t => t === "profiles" ? chain(t, { one: { data: { id: "u1", email: "a@x", name: "Admin", role: "admin", active: true }, error: null }, many: { data: [], error: null } })
      : t === "dist_collections" ? chain(t, { one: { data: null, error: null }, many: { data: T.rows, error: null } })
      : chain(t, { one: { data: null, error: null }, many: { data: [], error: null, count: 0 } }),
    rpc: async name => {
      if (name !== "distribution_collection_posting_status") return { data: null, error: null };
      const s = T.status[Math.min(T.statusCalls++, T.status.length - 1)];
      return s === "error" ? { data: null, error: { message: "status failed", code: "XX000" } } : { data: s, error: null };
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null }), upload: async () => ({}) }) },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u1" }, access_token: "x" } }, error: null }),
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
      signOut: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2", nextLevel: "aal2", currentAuthenticationMethods: [] }, error: null }),
        listFactors: async () => ({ data: { totp: [{ id: "f1", status: "verified" }], all: [] }, error: null }),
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

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
const row = (id, party, amount) => ({ id, date: today, party, asm: "ASM", account: "BBL-1001", amount, status: "approved", created_at: today + "T04:00:00Z", user_id: "u1" });
const ROWS = [row("posted-1", "Posted Party", 1000), row("free-1", "Free Party", 500)];
const POSTED = [{ collection_id: "posted-1", tally_voucher_number: "101", posting_status: "posted" }];
const POSTED_FREE = [{ collection_id: "free-1", tally_voucher_number: "102", posting_status: "posted" }];

// name, status calls (load, click, save, ...), which row's edit to click (or null), expected:
// { buttons: ids with an edit button, modal: edit form opened, updated: saved rows }
const CASES = [
  ["posted collection has no edit button", [POSTED], null, { buttons: ["free-1"], modal: false, updated: [] }],
  ["collection not in Tally posting can be edited", [POSTED, [], []], "free-1", { buttons: ["free-1"], modal: true, updated: ["dist_collections:free-1"] }],
  ["status check fails at click: edit blocked", [[], "error"], "posted-1", { buttons: ["posted-1", "free-1"], modal: false, updated: [] }],
  ["posted after the page loaded: edit blocked", [[], POSTED], "posted-1", { buttons: ["posted-1", "free-1"], modal: false, updated: [] }],
  ["posted while the edit form was open: save blocked", [[], [], POSTED_FREE], "free-1", { buttons: ["posted-1", "free-1"], modal: true, updated: [] }],
  ["status check fails on save: save blocked", [[], [], "error"], "free-1", { buttons: ["posted-1", "free-1"], modal: true, updated: [] }],
];

async function run(browser, base, [name, status, click, want]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(sc => { window.__T = sc; try { localStorage.clear(); localStorage.setItem("nabiad_lang", "en"); } catch (e) { } }, { status, rows: ROWS });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.goto(base + "/index.html#/dcol");
  await page.waitForSelector("tr.dcr", { timeout: 15000 }).catch(() => { });
  await page.waitForTimeout(800);
  const buttons = await page.$$eval("[data-ed]", bs => bs.map(b => b.dataset.ed));
  let toast = "", modal = false;
  if (click) {
    await page.click(`[data-ed="${click}"]`).catch(() => { });
    await page.waitForTimeout(800);
    modal = !!(await page.$("#de-ok"));
    if (modal) {
      await page.fill("#de-m", "777");
      await page.click("#de-ok").catch(() => { });
      await page.waitForTimeout(1000);
    }
    toast = await page.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | "));
  }
  const updated = await page.evaluate(() => window.__T.updated);
  await ctx.close();
  const ok = JSON.stringify(buttons) === JSON.stringify(want.buttons) && modal === want.modal
    && JSON.stringify(updated) === JSON.stringify(want.updated) && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: buttons=${JSON.stringify(buttons)} modal=${modal} updated=${JSON.stringify(updated)}${toast ? "  toast: " + toast.slice(0, 90) : ""}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
  return ok;
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  let fails = 0;
  for (const c of CASES) if (!(await run(browser, base, c))) fails++;
  await browser.close(); srv.close();
  console.log(`\n${CASES.length - fails}/${CASES.length} scenarios passed`);
  process.exit(fails ? 1 : 0);
})();
