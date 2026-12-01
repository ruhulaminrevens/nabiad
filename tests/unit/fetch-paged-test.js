/* fetchPaged (src/app.js, v6.211): same rows in the same order as the old one-page-at-a-time loop, fewer round trips.
 * No browser, no network: the function is taken from src/app.js and run against an in-memory stand-in for the Supabase query builder
 * with 50 ms per request.  node tests/unit/fetch-paged-test.js */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8");
const start = src.indexOf("async function fetchPaged("), end = src.indexOf("/* BACKUP_TABLES:start");
assert(start > 0 && end > start, "fetchPaged not found in src/app.js");
const LAT = 50;
function makeDb(rows, { growAfterCount = 0 } = {}) {
  const db = { rows: rows.slice(), requests: 0, waves: 0, inflight: 0, counted: false };
  db.sb = { from: () => {
    let opts, lo = -Infinity, hi = Infinity;
    const q = {
      select(cols, o) { opts = o; return q; }, gte(c, v) { lo = v; return q; }, lte(c, v) { hi = v; return q; }, order() { return q; },
      range(a, b) {
        db.requests++; if (db.inflight === 0) db.waves++; db.inflight++;
        return new Promise(res => setTimeout(() => {
          db.inflight--;
          const all = db.rows.filter(r => r.date >= lo && r.date <= hi);   // rows are kept sorted by (date, code)
          const out = { data: all.slice(a, b + 1), error: null, count: opts?.count === "exact" ? all.length : null };
          if (opts?.count && growAfterCount) { for (let i = 0; i < growAfterCount; i++) db.rows.push({ date: "2099-12-31", code: "Z" + String(i).padStart(5, "0"), total: 1, block: 0 }); }
          res(out);
        }, LAT));
      }
    };
    return q;
  } };
  return db;
}
function rowsFor(n) {
  const out = []; for (let i = 0; i < n; i++) out.push({ date: "2026-" + String(1 + Math.floor(i / 2000)).padStart(2, "0") + "-" + String(1 + Math.floor((i % 2000) / 70)).padStart(2, "0"), code: "AC" + String(i % 70).padStart(3, "0") + "-" + i, total: i * 3, block: i % 7 });
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.code < b.code ? -1 : 1);
}
async function oldLoop(sb, from, to) {   // the v6.209 loop, kept here as the reference
  let out = [], f = 0;
  for (;;) { const { data, error } = await sb.from("balances").select("date,code,total,block").gte("date", from).lte("date", to).order("date").order("code").range(f, f + 999); if (error) throw error; out = out.concat(data); if (data.length < 1000) break; f += 1000; }
  return out;
}
(async () => {
  let pass = 0;
  for (const n of [0, 1, 999, 1000, 1001, 2400, 13327]) {
    const ref = makeDb(rowsFor(n)), neu = makeDb(rowsFor(n));
    const ctx = { sb: neu.sb, Number, Promise }; vm.createContext(ctx); vm.runInContext(src.slice(start, end) + ";this.fetchPaged=fetchPaged;this.balRangeQ=balRangeQ;", ctx);
    const a = await oldLoop(ref.sb, "0000", "9999"), t0 = Date.now(), b = await ctx.fetchPaged(ctx.balRangeQ("0000", "9999")), ms = Date.now() - t0;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(b)), a, `rows differ for ${n}`);
    const expectWaves = n < 1000 ? 1 : 2;
    assert.strictEqual(neu.waves, expectWaves, `${n} rows: ${neu.waves} round trips, expected ${expectWaves}`);
    console.log(`PASS ${String(n).padStart(5)} rows: same ${a.length} rows; round trips ${ref.waves} -> ${neu.waves} (${ms} ms at ${LAT} ms each)`); pass++;
  }
  { // rows added between the count and the other pages are still read (tail loop)
    const db = makeDb(rowsFor(2500), { growAfterCount: 1200 });
    const ctx = { sb: db.sb, Number, Promise }; vm.createContext(ctx); vm.runInContext(src.slice(start, end) + ";this.fetchPaged=fetchPaged;this.balRangeQ=balRangeQ;", ctx);
    const b = await ctx.fetchPaged(ctx.balRangeQ("0000", "9999"));
    assert.strictEqual(b.length, 3700, `growth: got ${b.length} rows, expected 3700`);
    assert.strictEqual(new Set(b.map(r => r.code)).size, 3700, "growth: duplicate rows");
    console.log("PASS rows added after the count are still read, no duplicates"); pass++;
  }
  { // an error on any page is raised, not swallowed
    const db = makeDb(rowsFor(3000)); const sb = { from: () => { const q = db.sb.from(); const r = q.range; q.range = (a, b) => a >= 2000 ? Promise.resolve({ data: null, error: new Error("boom") }) : r(a, b); return q; } };
    const ctx = { sb, Number, Promise }; vm.createContext(ctx); vm.runInContext(src.slice(start, end) + ";this.fetchPaged=fetchPaged;this.balRangeQ=balRangeQ;", ctx);
    await assert.rejects(ctx.fetchPaged(ctx.balRangeQ("0000", "9999")), /boom/); console.log("PASS a failed page raises the error"); pass++;
  }
  console.log(`fetch-paged-test: ${pass} passed`);
})().catch(e => { console.error("FAIL", e.message); process.exit(1); });
