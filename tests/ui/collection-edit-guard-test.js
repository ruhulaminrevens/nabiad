#!/usr/bin/env node
/* Collection edit guard test — mocked Supabase client, no network, no real data.
 *
 * An approved collection that is posted in Tally may be edited. After saving, the
 * Admin sees the before/after and authorizes the Bridge to update the same Tally
 * voucher. A collection that is queued, being verified, being updated or cancelled
 * in Tally stays locked. The check runs when Edit is clicked and again on Save,
 * and fails closed: if the posting status cannot be read, the edit is blocked.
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
  const T = window.__T; T.updated = []; T.statusCalls = 0; T.approved = [];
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
    rpc: async (name, args) => {
      if (name === "preview_distribution_posting_correction") return { data: {
        before: { date: "2026-11-30", party_id: "p1", account: "BBL-1001", amount: 1000 },
        after: { date: "2026-11-30", party_id: "p1", account: "BBL-1001", amount: 777 },
        before_party: "Posted Party", after_party: "Posted Party", voucher_number: "101", alter_id: "50" }, error: null };
      if (name === "approve_distribution_posting_correction") { T.approved.push(args.p_collection_id + ":" + args.p_expected_alter_id); return { data: "a1", error: null }; }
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
const row = (id, party, amount) => ({ id, date: today, party, party_id: "p-" + id, asm: "ASM", account: "BBL-1001", amount, status: "approved", created_at: today + "T04:00:00Z", user_id: "u1" });
const ROWS = [row("posted-1", "Posted Party", 1000), row("free-1", "Free Party", 500)];
const st = (id, posting_status) => [{ collection_id: id, tally_voucher_number: "101", posting_status }];
const POSTED = st("posted-1", "posted");

// name, status calls (load, click, save, ...), which row's edit to click (or null), expected, options:
// { buttons: ids with an edit button, modal: edit form opened, updated: saved rows, review: Tally update review shown,
//   approved: authorized corrections }; options: { party: typed party name, approve: click Authorize, link: click the link button }
const CASES = [
  ["posted collection can be edited; Admin authorizes the Tally update", [POSTED, POSTED, POSTED], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: ["dist_collections:posted-1"], review: true, approved: ["posted-1:50"] }, { approve: true }],
  ["posted collection edited, Tally update left for later", [POSTED, POSTED, POSTED], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: ["dist_collections:posted-1"], review: true, approved: [] }],
  ["edited posted collection shows the authorize button", [st("posted-1", "correction_needed")], null,
    { buttons: ["posted-1", "free-1"], modal: false, updated: [], review: true, approved: ["posted-1:50"] }, { link: true, approve: true }],
  ["posted collection needs a party from the list", [POSTED, POSTED, POSTED], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: [], review: false, approved: [] }, { party: "Someone New" }],
  ["collection not in Tally posting can be edited", [POSTED, [], []], "free-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: ["dist_collections:free-1"], review: false, approved: [] }],
  ["queued collection has no edit button", [st("posted-1", "queued")], null,
    { buttons: ["free-1"], modal: false, updated: [], review: false, approved: [] }],
  ["v6.265: never sent, stopped in review (new party ledger): can be edited", [st("posted-1", "review"), st("posted-1", "review"), st("posted-1", "review")], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: ["dist_collections:posted-1"], review: false, approved: [] }],
  ["Tally update in progress: no edit button", [st("posted-1", "correction_pending")], null,
    { buttons: ["free-1"], modal: false, updated: [], review: false, approved: [] }],
  ["status check fails at click: edit blocked", [[], "error"], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: false, updated: [], review: false, approved: [] }],
  ["queued after the page loaded: edit blocked", [[], st("posted-1", "verification_pending")], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: false, updated: [], review: false, approved: [] }],
  ["Tally update stopped while the form was open: save blocked", [POSTED, POSTED, st("posted-1", "correction_review")], "posted-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: [], review: false, approved: [] }],
  ["status check fails on save: save blocked", [[], [], "error"], "free-1",
    { buttons: ["posted-1", "free-1"], modal: true, updated: [], review: false, approved: [] }],
];

async function run(browser, base, [name, status, click, want, opt = {}]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(sc => { window.__T = sc; try { localStorage.clear(); localStorage.setItem("nabiad_lang", "en"); } catch (e) { } }, { status, rows: ROWS });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.goto(base + "/index.html#/dcol");
  await page.waitForSelector("tr.dcr", { timeout: 15000 }).catch(() => { });
  await page.waitForTimeout(800);
  const buttons = await page.$$eval("[data-ed]", bs => bs.map(b => b.dataset.ed));
  let toast = "", modal = false, review = false;
  if (click) {
    await page.click(`[data-ed="${click}"]`).catch(() => { });
    await page.waitForTimeout(800);
    modal = !!(await page.$("#de-ok"));
    if (modal) {
      await page.fill("#de-m", "777");
      if (opt.party) await page.fill("#de-p", opt.party);
      await page.click("#de-ok").catch(() => { });
      await page.waitForTimeout(1000);
    }
  }
  if (opt.link) { await page.click("[data-tally-correction]").catch(() => { }); await page.waitForTimeout(800); }
  review = !!(await page.$("[data-approve-correction]"));
  if (review) {
    await page.click(opt.approve ? "[data-approve-correction]" : "[data-later]").catch(() => { });
    await page.waitForTimeout(600);
  }
  toast = await page.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | "));
  const { updated, approved } = await page.evaluate(() => ({ updated: window.__T.updated, approved: window.__T.approved }));
  await ctx.close();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ok = same(buttons, want.buttons) && modal === want.modal && same(updated, want.updated)
    && review === want.review && same(approved, want.approved) && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: buttons=${JSON.stringify(buttons)} modal=${modal} updated=${JSON.stringify(updated)} review=${review} approved=${JSON.stringify(approved)}${toast ? "  toast: " + toast.slice(0, 90) : ""}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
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
