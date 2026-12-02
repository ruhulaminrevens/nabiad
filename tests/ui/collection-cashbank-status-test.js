#!/usr/bin/env node
/* Cash & Bank status test — mocked Supabase client, no network, no real data.
 *
 * Next to the Distribution "Tally" chip, the Admin sees a "C&B" chip for the mirror
 * Journal in Nabiad-Cash & Bank: queued, posted with its voucher number, waiting for
 * review (with the reason), being updated or cancelled. A cancelled collection whose
 * Cash & Bank voucher needs a manual step gets "Mark Cash & Bank action complete";
 * delete stays hidden while that voucher is active. Desktop and phone widths must fit.
 *
 *   node tests/ui/collection-cashbank-status-test.js [--shots dir]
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
      if (name === "distribution_collection_posting_status") return { data: T.dist, error: null };
      if (name === "cashbank_collection_posting_status") return T.cb === "missing" ? { data: null, error: { message: "not found", code: "PGRST202" } } : { data: T.cb, error: null };
      return { data: null, error: null };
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
const row = status => ({ id: "c-1", date: today, party: "Example Party", asm: "ASM", account: "BBL-1001", amount: 250000, status, created_at: today + "T04:00:00Z", user_id: "u1" });
const dist = (posting_status, number = "3102") => [{ collection_id: "c-1", tally_voucher_number: number, posting_status, queued_at: null, review_reason: null }];
const cb = (posting_status, number = null, review_reason = null) => [{ collection_id: "c-1", tally_voucher_number: number, posting_status, review_reason }];
const SHOTS = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : "";

// name, collection status, Distribution status, Cash & Bank status, expected C&B chip ("" = none), manual button, reason, delete button
const CASES = [
  ["not installed yet: no chip, nothing breaks", "approved", dist("posted"), "missing", "", false, "", false],
  ["switch off / not eligible: no chip", "approved", dist("posted"), [], "", false, "", false],
  ["queued after the Distribution voucher", "approved", dist("posted"), cb("queued"), "C&B · Queued", false, "", false],
  ["posted with voucher number", "approved", dist("posted"), cb("posted", "5210"), "C&B#5210", false, "", false],
  ["hand entry linked", "approved", dist("posted"), cb("manual_entry", "5233"), "C&B · Hand entry#5233", false, "", false],
  ["hand entry, collection changed", "approved", dist("posted"), cb("manual_changed", "5233"), "C&B · Fix in Tally#5233", false, "", false],
  ["no bank mapping: reason shown", "approved", dist("posted"), cb("review", null, "No Cash & Bank ledger is mapped for account Cash"), "C&B · Review needed", false, "No Cash & Bank ledger is mapped for account Cash", false],
  ["Distribution corrected: update queued", "approved", dist("posted"), cb("correction_queued", "5210"), "C&B · Update queued#5210", false, "", false],
  ["cancel queued: delete hidden", "cancelled", dist("tally_cancelled"), cb("cancel_queued", "5210"), "C&B · Cancel queued#5210", false, "", false],
  ["cancel stopped: manual button and reason", "cancelled", dist("tally_cancelled"), cb("cancel_review", "5210", "The Cash & Bank voucher was not found once. Check it in Tally."), "C&B · Action needed#5210", true, "The Cash & Bank voucher was not found once. Check it in Tally.", false],
  ["both vouchers cancelled: delete shown", "cancelled", dist("tally_cancelled"), cb("tally_cancelled", "5210"), "C&B · Cancelled#5210", false, "", true],
  ["Cash & Bank done by hand: delete shown", "cancelled", dist("manual_complete"), cb("manual_complete", "5210"), "C&B · Done#5210", false, "", true],
];

async function run(browser, base, [name, status, d, c, label, manual, reason, del], width) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block", deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addInitScript(sc => { window.__T = sc; try { localStorage.clear(); localStorage.setItem("nabiad_lang", "en"); } catch (e) { } },
    { rows: [row(status)], dist: d, cb: c });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(base + "/index.html#/dcol");
  await page.waitForSelector("tr.dcr .tps", { timeout: 15000 }).catch(() => { });
  await page.waitForTimeout(300);
  const got = await page.evaluate(() => {
    const chips = [...document.querySelectorAll("tr.dcr .tps")];
    const cbChip = chips.find(x => x.textContent.startsWith("C&B"));
    const reasons = [...document.querySelectorAll("tr.dcr .tpr")].map(x => x.textContent);
    return {
      chip: cbChip ? cbChip.textContent : "",
      manual: !!document.querySelector("tr.dcr [data-cb-complete]"),
      reason: reasons.find(x => !x.startsWith("Tally")) || "",
      del: !!document.querySelector("tr.dcr [data-dl]"),
      fits: [...document.querySelectorAll(".tw")].every(t => t.scrollWidth <= t.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth + 1,
    };
  });
  if (SHOTS && ["posted with voucher number", "no bank mapping: reason shown"].includes(name)) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.locator("tr.dcr").first().screenshot({ path: path.join(SHOTS, `cashbank-${width}-${name.split(" ")[0]}.png`) });
  }
  await ctx.close();
  const ok = got.chip === label && got.manual === manual && got.reason === reason && got.del === del && got.fits && !errors.length;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} (${width}px): ${JSON.stringify(got)}${errors.length ? "  errors: " + errors.join(" | ") : ""}`);
  return ok;
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  let fails = 0, total = 0;
  for (const width of [1366, 390]) for (const c of CASES) { total++; if (!(await run(browser, base, c, width))) fails++; }
  await browser.close(); srv.close();
  console.log(`\n${total - fails}/${total} scenarios passed`);
  process.exit(fails ? 1 : 0);
})();
