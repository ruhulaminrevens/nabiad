/* App speed samples (src/app.js, v6.213): what is sent, when nothing is sent, and that a missing table stops sending.
 * Runs the perf* functions from src/app.js in a small stand-in environment (no browser, no network).  node tests/unit/perf-samples-test.js */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8");
const a = src.indexOf("const PERF = {"), b = src.indexOf("/* ---------- button roles");
assert(a > 0 && b > a, "perf block not found");
function env({ demo = false, va = null, online = true, insertError = null } = {}) {
  let now = 1000; const listeners = {}, inserted = [], timers = [];
  const view = { isConnected: true, children: [1], skel: true, querySelector: () => view.skel ? {} : null };
  const ctx = {
    DEMO: demo, VA: va, RUN_V: "6.213", S: { me: { id: "u1" } }, ROUTE_TOK: 1, String, Math, Set, RegExp, Promise, console,
    navigator: { onLine: online, connection: { effectiveType: "4g" }, deviceMemory: 8 },
    matchMedia: () => ({ matches: false }),
    performance: { now: () => now, setResourceTimingBufferSize() {}, clearResourceTimings() {},
      getEntriesByType: () => [{ startTime: now - 5, name: "https://x.supabase.co/rest/v1/accounts" }, { startTime: now - 5, name: "https://app.nabiad.com/src/app.js" }] },
    document: { hidden: false, addEventListener: (e, f) => { (listeners[e] ||= []).push(f); } },
    requestAnimationFrame: f => f(), setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() {},
    sb: { from: t => ({ insert: async rows => { if (insertError) return { error: insertError }; inserted.push(...rows.map(r => ({ t, ...r }))); return { error: null }; } }) }
  };
  vm.createContext(ctx); vm.runInContext(src.slice(a, b) + ";this.PERF=PERF;this.perfWatch=perfWatch;this.perfFlush=perfFlush;", ctx);
  const run = async () => { while (timers.length) { const t = timers.shift(); if (t.ms >= 60000) { await ctx.perfFlush(); continue; } t.f(); } };
  return { ctx, view, inserted, listeners, run, tick: ms => { now += ms; } };
}
(async () => {
  let pass = 0; const ok = m => { console.log("PASS " + m); pass++; };
  { const e = env(); e.ctx.perfWatch("dash", e.view, 1); e.tick(1800); e.view.skel = false; await e.run();
    e.ctx.perfWatch("cash", e.view, 1); e.view.skel = true; e.tick(300); e.view.skel = false; await e.run();
    e.ctx.perfWatch("cash", e.view, 1); e.tick(40); await e.run();
    assert.strictEqual(e.inserted.length, 3);
    const [s, p1, p2] = e.inserted;
    assert.deepStrictEqual([s.kind, s.route, s.ms, s.first_visit], ["start", "dash", 2800, true]);
    assert.deepStrictEqual([p1.kind, p1.route, p1.first_visit, p2.first_visit], ["page", "cash", true, false]);
    assert.strictEqual(s.t, "perf_samples"); assert.strictEqual(s.requests, 1, "only database requests are counted");
    assert.deepStrictEqual(Object.keys(s).sort(), ["app_version", "device", "first_visit", "kind", "ms", "net", "requests", "route", "t"].sort());
    assert.strictEqual(s.device, "desktop-8gb"); assert.strictEqual(s.net, "4g"); assert.strictEqual(s.app_version, "6.213");
    ok("start-up and page samples: page key, ms, first visit, database request count; no other fields"); }
  { const e = env(); e.listeners.keydown[0](); e.ctx.perfWatch("dash", e.view, 1); e.tick(200); e.view.skel = false; await e.run();
    assert.strictEqual(e.inserted[0].kind, "page"); assert.ok(e.inserted[0].ms < 1000); ok("typing before the first page (login, 2FA) gives no start-up sample"); }
  { const e = env(); e.ctx.perfWatch("dash", e.view, 1); e.ctx.ROUTE_TOK = 2; e.view.skel = false; await e.run();
    assert.strictEqual(e.inserted.length, 0); ok("leaving the page before it is ready records nothing"); }
  { const e = env(); e.ctx.perfWatch("dash", e.view, 1); e.tick(25000); await e.run(); assert.strictEqual(e.inserted.length, 0); ok("a page that never becomes ready (20 s) is not a sample"); }
  for (const [name, opt] of [["demo mode", { demo: true }], ["view as user", { va: { target: {} } }], ["offline", { online: false }]]) {
    const e = env(opt); e.ctx.perfWatch("dash", e.view, 1); e.view.skel = false; await e.run(); assert.strictEqual(e.inserted.length, 0); ok(`${name}: nothing is sent`); }
  { const e = env({ insertError: { code: "PGRST205", message: "Could not find the table 'public.perf_samples' in the schema cache" } });
    e.ctx.perfWatch("dash", e.view, 1); e.view.skel = false; await e.run(); assert.strictEqual(e.ctx.PERF.off, true);
    e.ctx.perfWatch("cash", e.view, 1); await e.run(); assert.strictEqual(e.ctx.PERF.q.length, 0); ok("table not created yet: stops after one try, no errors shown"); }
  { const e = env(); e.ctx.PERF.sent = 300; e.ctx.perfWatch("dash", e.view, 1); e.view.skel = false; await e.run(); assert.strictEqual(e.inserted.length, 0); ok("at most 300 samples per page load"); }
  console.log(`perf-samples-test: ${pass} passed`);
})().catch(e => { console.error("FAIL", e.message); process.exit(1); });
