#!/usr/bin/env node
/* Tally cancel status test — mocked Supabase client, no network, no real data.
 *
 * A posted collection that is cancelled in Nabiad shows where its Tally voucher
 * cancel stands: queued for the Bridge, being verified, cancelled in Tally, or
 * needing the Admin (with the reason). The manual "Mark Tally action complete"
 * button stays available whenever the Admin may need it.
 *
 *   node tests/ui/collection-tally-cancel-status-test.js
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
const ROWS = [{ id: "c-1", date: today, party: "Example Party", asm: "ASM", account: "BBL-1001", amount: 1000, status: "cancelled", created_at: today + "T04:00:00Z", user_id: "u1" }];
const st = (posting_status, review_reason = null) => [{ collection_id: "c-1", tally_voucher_number: "101", posting_status, queued_at: null, review_reason }];

const LONG = "Tally did not confirm cancelling exactly one voucher (reply=ENVELOPE status=1 created=0 altered=0 cancelled=0 deleted=0 combined=0 ignored=0 errors=0 error=Cannot process 'empty' object: VOUCHER!)";

// name, posting status rows, expected chip label, manual button shown, reason shown
// Every case also checks that the collection table does not scroll sideways and the tooltip keeps the full reason.
const CASES = [
  ["manual step when automatic cancel is off", st("manual_pending"), "Action needed", true, ""],
  ["queued for the Bridge", st("cancel_queued"), "Cancel queued", true, ""],
  ["sent, waiting for read-back", st("cancel_pending"), "Verifying cancel", false, ""],
  ["Bridge stopped: reason and manual button", st("cancel_review", "Voucher not found once"), "Action needed", true, "Voucher not found once"],
  ["edited posted collection: Tally update needs approval", st("correction_needed"), "Update needs approval", false, ""],
  ["Tally update queued", st("correction_queued"), "Update queued", false, ""],
  ["Tally update stopped: reason shown, no cancel button", st("correction_review", "The original voucher changed in Tally"), "Action needed", false, "The original voucher changed in Tally"],
  ["long Tally answer: short reason, full text in tooltip, table fits", st("cancel_review", LONG), "Action needed", true, "Tally did not confirm cancelling exactly one voucher"],
  ["cancelled in Tally", st("tally_cancelled"), "Cancelled", false, ""],
  ["manual action already complete", st("manual_complete"), "Done", false, ""],
];

async function run(browser, base, [name, status, label, manual, reason]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(sc => { window.__T = sc; try { localStorage.clear(); localStorage.setItem("nabiad_lang", "en"); } catch (e) { } },
    { rows: ROWS, statusAtLoad: status, statusAtClick: status });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(base + "/index.html#/dcol");
  await page.waitForSelector("tr.dcr .tps", { timeout: 15000 }).catch(() => { });
  const got = await page.evaluate(() => ({
    chip: document.querySelector("tr.dcr .tps span")?.textContent || "",
    manual: !!document.querySelector("tr.dcr [data-tally-complete]"),
    reason: document.querySelector("tr.dcr .tpr")?.textContent || "",
    tooltip: document.querySelector("tr.dcr .tpr")?.title || "",
    fits: [...document.querySelectorAll(".tw")].every(t => t.scrollWidth <= t.clientWidth + 1),
  }));
  await ctx.close();
  const fullReason = status[0].review_reason || "";
  const ok = got.chip === "Tally · " + label && got.manual === manual && got.reason === reason
    && got.tooltip === (reason ? fullReason : "") && got.fits && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${JSON.stringify(got)}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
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
