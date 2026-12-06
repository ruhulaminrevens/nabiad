#!/usr/bin/env node
/* Unit tests for SEC-01 (avatar allowlist), SEC-02 (Cheque Report escaping),
 * F-01 / SEC-03 (per-user Outbox isolation + clearUserStorage), and F-02 (atomic Outbox flush race).
 * Runs in Node with no browser or network required. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..", "..");
const appSrc = fs.readFileSync(path.join(ROOT, "src", "app.js"), "utf8");
const reportsSrc = fs.readFileSync(path.join(ROOT, "src", "reports.js"), "utf8");
const invSrc = fs.readFileSync(path.join(ROOT, "src", "inv.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

function pass(msg) { console.log("PASS ", msg); }

// 1. CSP script-src must NOT contain 'unsafe-inline'
{
  const m = indexHtml.match(/script-src\s+([^;"]+)/);
  assert(m, "CSP script-src directive missing");
  assert(!m[1].includes("unsafe-inline"), "CSP script-src must not allow 'unsafe-inline': " + m[1]);
  assert(!/onload="/i.test(indexHtml), "index.html must not contain inline onload handlers");
  pass("index.html CSP script-src drops 'unsafe-inline' and has no inline handlers");
}

// 2. SEC-01: safeAvatarSrc allowlist blocks XSS/SVG and accepts strict base64 jpeg/png/webp
{
  const rxMatch = appSrc.match(/const AVA_RX = [^\n]+/);
  const fnMatch = appSrc.match(/const safeAvatarSrc = [^\n]+/);
  assert(rxMatch && fnMatch, "safeAvatarSrc helper missing in src/app.js");
  const ctx = {};
  vm.runInNewContext(`${rxMatch[0]}\n${fnMatch[0]}\nthis.safeAvatarSrc = safeAvatarSrc;`, ctx);
  assert.strictEqual(ctx.safeAvatarSrc('data:image/png" onerror="alert(1)'), "");
  assert.strictEqual(ctx.safeAvatarSrc("data:image/svg+xml;base64,PHN2Zz4="), "");
  assert.strictEqual(ctx.safeAvatarSrc("javascript:alert(1)"), "");
  assert.strictEqual(ctx.safeAvatarSrc("data:image/jpeg;base64,/9j/4AAQ=="), "data:image/jpeg;base64,/9j/4AAQ==");
  assert.strictEqual(ctx.safeAvatarSrc("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");
  assert.strictEqual(ctx.safeAvatarSrc("data:image/webp;base64,UklGRg=="), "data:image/webp;base64,UklGRg==");
  pass("SEC-01 safeAvatarSrc blocks XSS/SVG payloads and allows base64 jpeg/png/webp");
}

// 3. SEC-02 & SEC-08: reports.js tbl() escapes by default; inv.js escapes p.code & x.p.name
{
  assert(reportsSrc.includes("<td>${raw ? r.k : esc(r.k)}</td>"), "reports.js tbl() must escape r.k by default");
  assert(!reportsSrc.includes("`${c.code} <span"), "reports.js T.acc must escape c.code");
  assert(invSrc.includes('data-c="${esc(p.code)}"'), "inv.js must escape p.code in HTML data-c attributes");
  assert(invSrc.includes('repBox(esc(x.p.name) + " — daily"'), "inv.js RM report must escape x.p.name");
  pass("SEC-02 & SEC-08 escaping verified in reports.js and inv.js");
}

// 4. F-01 & F-02: Per-user Outbox isolation & atomic flush (entry added mid-flush is NOT wiped!)
(async () => {
  const obStart = appSrc.indexOf("function clearUserStorage()");
  const obEnd = appSrc.indexOf("const DEAD_LABEL =");
  assert(obStart > 0 && obEnd > obStart, "Outbox block not found");
  const snippet = appSrc.slice(obStart, obEnd);

  const lsMap = new Map();
  const ssMap = new Map();
  const makeStorage = m => ({
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear()
  });
  // Shared FIFO lock fixture for both independent Outbox contexts.
  const locks = { tails: new Map(), request(name, opts, fn) {
    if (typeof opts === "function") { fn = opts; opts = {}; }
    if (opts.ifAvailable && this.tails.has(name)) return Promise.resolve().then(() => fn(null));
    const prev = this.tails.get(name) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => fn({ name }));
    this.tails.set(name, next);
    return next.finally(() => { if (this.tails.get(name) === next) this.tails.delete(name); });
  } };
  const inserted = [];
  let onInsert = null;
  const ctx = {
    CACHE_KEY: "nabiad_cache_v2",
    DEMO: false,
    CUR: "dash",
    S: { me: { id: "user-A" }, viewAs: null },
    DCACHE: { bal30: { t: 1, v: [] } },
    balCache: new Map([["2026-11-20", {}]]),
    localStorage: makeStorage(lsMap),
    sessionStorage: makeStorage(ssMap),
    navigator: { onLine: true, locks },
    crypto: require("crypto"),
    bi: (bn, en) => en,
    toast: () => {},
    syncBadge: () => {},
    reload: async () => {},
    refreshBadges: () => {},
    route: () => {},
    viewAsDenied: () => new Error("viewAs"),
    window: {},
    sb: {
      auth: { getSession: async () => ({ data: { session: { user: { id: ctx.S.me.id } } } }), refreshSession: async () => ({ data: { session: null } }) },
      from: tbl => ({
        insert: async p => {
          inserted.push({ tbl, p, user: ctx.S.me.id });
          if (onInsert) await onInsert(tbl, p);
          return { error: null };
        }
      })
    }
  };
  vm.runInNewContext(`${snippet}\nthis.Outbox = Outbox; this.clearUserStorage = clearUserStorage;`, ctx);

  // User A adds item 1 offline
  await ctx.Outbox.add("dcol", { id: "c1", party: "Party A", amount: 500 });
  assert.strictEqual(ctx.Outbox.count(), 1);

  // Switch to User B on shared device: User B must see 0 pending and NOT flush User A's item!
  ctx.S.me = { id: "user-B" };
  assert.strictEqual(ctx.Outbox.count(), 0, "User B must not count User A's outbox items");
  await ctx.Outbox.flush();
  assert.strictEqual(inserted.length, 0, "User B must NOT submit User A's outbox items");
  pass("F-01 cross-user Outbox isolation prevents User B from flushing User A's entries");

  // Switch back to User A; during flush of c1, User A adds c2 (simulates mid-flush concurrent write!)
  ctx.S.me = { id: "user-A" };
  assert.strictEqual(ctx.Outbox.count(), 1);
  let addedMidFlight = false;
  onInsert = async (tbl, p) => {
    if (!addedMidFlight && p.id === "c1") {
      addedMidFlight = true;
      await ctx.Outbox.add("dcol", { id: "c2", party: "Party A2", amount: 900 });
    }
  };
  await ctx.Outbox.flush();
  assert.deepStrictEqual(inserted.map(x => x.p.id), ["c1", "c2"], "c2 added mid-flush must NOT be wiped and must sync");
  assert.strictEqual(ctx.Outbox.count(), 0);
  pass("F-02 atomic Outbox removal preserves entries added while flush() is awaiting");

  // SEC-03: clearUserStorage purges cached financial/PII keys and sessionStorage
  ctx.localStorage.setItem("nabiad_cache_v2", "{}");
  ctx.localStorage.setItem("nabiad_dparty_v1", "[{\"name\":\"P1\"}]");
  ctx.localStorage.setItem("nabiad_draft_2026-11-20", "{}");
  ctx.localStorage.setItem("nabiad_ava_user-A", "data:image/jpeg;base64,AA==");
  ctx.sessionStorage.setItem("nabiad_td", "{\"tab\":\"vouchers\"}");
  ctx.clearUserStorage();
  assert.strictEqual(ctx.localStorage.getItem("nabiad_cache_v2"), null);
  assert.strictEqual(ctx.localStorage.getItem("nabiad_dparty_v1"), null);
  assert.strictEqual(ctx.localStorage.getItem("nabiad_draft_2026-11-20"), null);
  assert.strictEqual(ctx.localStorage.getItem("nabiad_ava_user-A"), null);
  assert.strictEqual(ctx.sessionStorage.getItem("nabiad_td"), null);
  assert.strictEqual(ctx.balCache.size, 0);
  assert.strictEqual(Object.keys(ctx.DCACHE).length, 0);
  pass("SEC-03 clearUserStorage purges financial caches, drafts, avatars, and sessionStorage");

  // Failed storage writes must never look like saved financial entries.
  const originalSet = ctx.localStorage.setItem;
  ctx.localStorage.setItem = (key, value) => { if (key === "nabiad_outbox_v1") throw new Error("QuotaExceededError"); return originalSet(key, value); };
  await assert.rejects(ctx.Outbox.add("dcol", { id: "lost" }), /NOT saved/);
  ctx.localStorage.setItem = originalSet;
  assert.strictEqual(ctx.Outbox.count(), 0);
  pass("Storage-full enqueue fails closed");
  ctx.localStorage.setItem("nabiad_outbox_v1", "{broken");
  await assert.rejects(ctx.Outbox.add("dcol", { id: "corrupt" }));
  assert.strictEqual(ctx.localStorage.getItem("nabiad_outbox_v1"), "{broken");
  pass("Corrupt queue is not overwritten");
  ctx.localStorage.setItem("nabiad_outbox_v1", JSON.stringify([{ k: "dcol", p: { id: "legacy" }, at: 1 }]));
  assert.strictEqual(ctx.Outbox.count(), 0);
  await ctx.Outbox.flush();
  assert(!inserted.some(x => x.p.id === "legacy"));
  assert.strictEqual(ctx.Outbox.list().length, 1);
  pass("Ownerless legacy record preserved, never submitted");
  const rejected = { oid: "reject-a", u: "user-A", k: "dcol", p: { id: "reject-a" }, at: 2 };
  ctx.localStorage.setItem("nabiad_outbox_v1", JSON.stringify([...ctx.Outbox.list(), rejected]));
  await ctx.Outbox.park(rejected, "fixture");
  ctx.S.me = { id: "user-B" };
  await ctx.Outbox.retry(rejected); await ctx.Outbox.discard(rejected);
  assert.strictEqual(ctx.Outbox.dead().length, 1);
  assert.strictEqual(ctx.Outbox.currentDead(rejected), undefined);
  ctx.S.me = { id: "user-A" };
  await ctx.Outbox.retry(rejected);
  assert.strictEqual(ctx.Outbox.dead().length, 0);
  assert.strictEqual(ctx.Outbox.count(), 1);
  pass("Rejected record operations enforce owner identity");
  const second = { ...ctx, S: { me: { id: "user-A" }, viewAs: null } };
  vm.runInNewContext(`${snippet}\nthis.Outbox = Outbox;`, second);
  await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? ctx : second).Outbox.add("dcol", { id: "parallel-" + i })));
  assert.strictEqual(ctx.Outbox.count(), 31);
  assert.strictEqual(new Set(ctx.Outbox.mine().map(x => x.oid)).size, 31);
  pass("Shared write lock serializes independent tab queues");
  const transfer = ctx.Outbox.mine()[0];
  ctx.localStorage.setItem = (key, value) => { if (key === "nabiad_outbox_v1") throw new Error("QuotaExceededError"); return originalSet(key, value); };
  await assert.rejects(ctx.Outbox.park(transfer, "fixture"), /NOT saved/);
  ctx.localStorage.setItem = originalSet;
  assert(ctx.Outbox.currentDead(transfer));
  const before = inserted.length;
  await ctx.Outbox.flush();
  assert.strictEqual(inserted.length, before, "Interrupted transfer must not post");
  await ctx.Outbox.discard(transfer);
  assert(!ctx.Outbox.mine().some(x => x.oid === transfer.oid));
  assert(!ctx.Outbox.currentDead(transfer));
  pass("Interrupted dead-letter transfer stops sync and is recoverable");
  ctx.navigator.locks = null;
  await assert.rejects(ctx.Outbox.add("dcol", { id: "no-lock" }), /updated browser/);
  await ctx.Outbox.flush();
  assert.strictEqual(inserted.length, before);
  ctx.navigator.locks = locks;
  await assert.rejects(ctx.Outbox.add("dcol", { id: "wrong-owner" }, "user-B"), /Session changed/);
  pass("Unsupported locking and stale session fail closed");
  console.log("security-outbox-test: 13 passed");
})().catch(e => { console.error(e); process.exit(1); });
