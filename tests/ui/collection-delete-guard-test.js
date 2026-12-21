#!/usr/bin/env node
/* Collection delete guard test — mocked Supabase client, no network, no real data.
 *
 * A Distribution collection that is in the Tally posting queue must not be
 * deleted from Collection Entry while its Tally voucher is active (it would leave
 * a Tally voucher with no record in Nabiad). The Admin must cancel it instead;
 * once the voucher is cancelled in Tally or the manual Tally action is marked
 * complete, the cancelled collection may be deleted. The check fails closed: if
 * the posting status cannot be read, delete is blocked.
 *
 *   node tests/ui/collection-delete-guard-test.js
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "https://mock.invalid", SUPABASE_ANON_KEY: "mock", START_DATE: "2026-11-14" };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

/* Scripted supabase-js stand-in. window.__T sets: rows, statusAtLoad, statusAtClick ("error" or an array). */
const MOCK = `window.supabase = { createClient() {
  const T = window.__T; T.deleted = []; T.statusCalls = 0;
  const chain = (table, res) => { const o = {}; let del = false, delId = null;
    for (const m of ["select","neq","order","range","limit","in","gte","lte","lt","gt","is","not","or","filter","match","ilike","like","contains","update","insert","upsert"]) o[m] = () => o;
    o.delete = () => { del = true; return o; };
    o.eq = (k, v) => { if (del && k === "id") delId = v; return o; };
    o.maybeSingle = o.single = async () => res.one;
    o.then = (a, b) => { if (del) { T.deleted.push(table + ":" + delId); return Promise.resolve({ data: null, error: null }).then(a, b); } return Promise.resolve(res.many).then(a, b); };
    return o; };
  return {
    from: t => t === "profiles" ? chain(t, { one: { data: { id: "u1", email: "a@x", name: "Admin", role: "admin", active: true }, error: null }, many: { data: [], error: null } })
      : t === "dist_collections" ? chain(t, { one: { data: null, error: null }, many: { data: T.rows, error: null } })
      : chain(t, { one: { data: null, error: null }, many: { data: [], error: null, count: 0 } }),
    rpc: async name => {
      if (name !== "distribution_collection_posting_status") return { data: null, error: null };
      const s = T.statusCalls++ === 0 ? T.statusAtLoad : T.statusAtClick;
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
const ROWS = [row("posted-1", "Posted Party", 1000), row("free-1", "Free Party", 500), { ...row("void-1", "Void Party", 20), status: "cancelled" }];
const POSTED = [{ collection_id: "posted-1", tally_voucher_number: "3226", posting_status: "posted" }];
const VOID = st => [{ collection_id: "void-1", tally_voucher_number: "102", posting_status: st }];

// name, scenario, which row's delete to click (or null), expected: { buttons: [...ids with a delete button], deleted: [...] }
const CASES = [
  ["posted collection has no delete button", { statusAtLoad: [...POSTED, ...VOID("cancel_review")], statusAtClick: POSTED }, null, { buttons: ["free-1"], deleted: [] }],
  ["collection not in Tally posting can be deleted", { statusAtLoad: [...POSTED, ...VOID("cancel_review")], statusAtClick: [] }, "free-1", { buttons: ["free-1"], deleted: ["dist_collections:free-1"] }],
  ["status check fails at click: delete blocked", { statusAtLoad: [], statusAtClick: "error" }, "posted-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: [] }],
  ["posted after the page loaded: delete blocked", { statusAtLoad: [], statusAtClick: POSTED }, "posted-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: [] }],
  ["cancelled, manual Tally action complete: can be deleted", { statusAtLoad: VOID("manual_complete"), statusAtClick: VOID("manual_complete") }, "void-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: ["dist_collections:void-1"] }],
  ["cancelled, voucher cancelled in Tally: can be deleted", { statusAtLoad: VOID("tally_cancelled"), statusAtClick: VOID("tally_cancelled") }, "void-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: ["dist_collections:void-1"] }],
  ["v6.265: cancelled, never sent (idle): can be deleted", { statusAtLoad: VOID("idle"), statusAtClick: VOID("idle") }, "void-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: ["dist_collections:void-1"] }],
  ["v6.265: cancelled, never sent, old review status: can be deleted", { statusAtLoad: VOID("review"), statusAtClick: VOID("review") }, "void-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: ["dist_collections:void-1"] }],
  ["cancelled, Tally cancel still pending: no delete button", { statusAtLoad: VOID("cancel_pending"), statusAtClick: VOID("cancel_pending") }, null, { buttons: ["posted-1", "free-1"], deleted: [] }],
  ["Tally cancel became pending after load: delete blocked", { statusAtLoad: [], statusAtClick: VOID("cancel_queued") }, "void-1", { buttons: ["posted-1", "free-1", "void-1"], deleted: [] }],
];

async function run(browser, base, [name, sc, click, want]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(sc => { window.__T = sc; try { localStorage.clear(); localStorage.setItem("nabiad_lang", "en"); } catch (e) { } }, { ...sc, rows: ROWS });
  const page = await ctx.newPage(), errors = [], dialogs = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("dialog", d => { dialogs.push(d.message()); d.accept(); });
  await page.goto(base + "/index.html#/dcol");
  await page.waitForSelector("tr.dcr", { timeout: 15000 }).catch(() => { });
  await page.waitForTimeout(800);
  const buttons = await page.$$eval("[data-dl]", bs => bs.map(b => b.dataset.dl));
  let toast = "";
  if (click) {
    await page.click(`[data-dl="${click}"]`).catch(() => { });
    await page.waitForTimeout(1000);
    toast = await page.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | "));
  }
  const deleted = await page.evaluate(() => window.__T.deleted);
  await ctx.close();
  const ok = JSON.stringify(buttons) === JSON.stringify(want.buttons) && JSON.stringify(deleted) === JSON.stringify(want.deleted) && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: buttons=${JSON.stringify(buttons)} deleted=${JSON.stringify(deleted)}${toast ? "  toast: " + toast.slice(0, 90) : ""}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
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
