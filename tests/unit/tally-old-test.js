/* Older Tally years (src/tally-old.js): live and archived vouchers as one list, and the Admin table's sums.
 * Run: node tests/unit/tally-old-test.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "../../src/tally-old.js"), "utf8");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL " + m); } else console.log("ok   " + m); };
const ctx = vm.createContext({ DEMO: false, S: { me: { id: "u" } }, tdSize: () => 50, tallyShown: L => L.filter(c => !/copy/.test(c.company)), Set, Map, Math, Promise, JSON, Object, Array, Number, Date });
vm.runInContext(src + ";this.search=tdVSearch;this.model=otModel;this.chk=otCheck;this.stat=tdArcStatus", ctx);
const page = (L, o, n) => ({ data: { total: L.length, rows: L.slice(o, o + n) } });
(async () => {
  const LIVE = Array.from({ length: 73 }, (_, i) => ({ id: "L" + i })), OLD = Array.from({ length: 121 }, (_, i) => ({ id: "A" + i })), want = [...LIVE, ...OLD].map(x => x.id).join();
  const st = { sources: [{ company: "Co A", from: "2018-01-01", to: "2022-12-31", years: [{ year: 2022, vouchers: 5 }] }, { company: "Co B", from: "2018-01-01", to: "2025-12-31", years: [{ year: 2025, vouchers: 0 }] }] };
  let lives = 0, arcs = 0;
  const run = (f, o, n, L = LIVE, A = OLD) => ctx.search(f, o, n, async (_, a, b) => (lives++, page(L, a, b)), async (_, a, b) => (arcs++, page(A, a, b)), async () => ({ data: st }));
  for (const size of [25, 50, 73, 200]) {
    const f = { from: "2022-01-01", to: "2023-12-31", size }, all = []; let total;
    for (let o = 0; o < 194; o += size) { const r = await run(f, o, size); total = r.data.total; all.push(...r.data.rows); }
    ok(total === 194 && all.map(x => x.id).join() === want, `${size} a page: every voucher once, live first, total ${total}`);
    ok(all.filter(x => x.arc).length === 121 && !all.slice(0, 73).some(x => x.arc), `${size} a page: only archived rows are marked`);
  }
  lives = arcs = 0; await run({ from: "2023-01-01" }, 0, 50); ok(lives === 1 && arcs === 0, "a period after the archive does not read it");
  arcs = 0; await run({ company: "Co B", from: "2022-01-01" }, 0, 50); ok(arcs === 0, "nor does a company whose years are registered but empty");
  const r0 = await run({ from: "", to: "" }, 0, 50, [], OLD); ok(r0.data.total === 121 && r0.data.rows.length === 50, "no live voucher in the period: the archive alone");
  const e = await ctx.search({}, 0, 50, async () => page(LIVE, 0, 50), async () => ({ error: { message: "x" } }), async () => ({ data: st })); ok(e.error, "an archive error is shown, not hidden");
  const e2 = await ctx.search({}, 0, 50, async () => page(LIVE, 0, 50), null, async () => ({ error: { message: "x" } })); ok(e2.error, "a status error too");
  const none = await ctx.search({ z: 1 }, 0, 50, async () => page(LIVE, 0, 50), null, async () => ({ data: null })); ok(none.data.total === 73, "without the archive the live search is unchanged");

  let asked = 0; ctx.tdRpc = async () => (asked++, { missing: true, error: { code: "PGRST202" } });
  const off = [await ctx.stat(), await ctx.stat()]; ok(asked === 1 && off.every(r => r.data === null && !r.error), "SQL not applied: no archive, no error, asked once");
  const flags = []; await ctx.search({ x: 1 }, 0, 200, async () => page(LIVE.concat(LIVE, LIVE).slice(0, 200), 0, 200), async (_, a, b, xl) => (flags.push(b, xl), page(OLD, a, b)), async () => ({ data: st }));
  ok(flags.join() === "1,true", "an export page stays an export page in the archive too");

  const y = (year, days, days_read, vouchers, loaded_at) => ({ year, days, days_read, vouchers, loaded_at });
  const m = ctx.model({ live: { "Co A": { 2023: 9, 2024: 8 }, "Co C": { 2024: 3 }, "Co A copy": { 2024: 8 } }, sources: [
    { company: "Co A", source: "Co A old", years: [y(2021, 365, 365, 10, "a"), y(2022, 200, 200, 4, "b")] }, { company: "Co A", source: "Co A", years: [y(2022, 165, 165, 6, "c")] },
    { company: "Co D", source: "Co D", years: [y(2020, 366, 0, 0, null), y(2021, 365, 364, 7, "d")] }] });
  const row = c => m.rows.find(x => x.company === c), S = c => row(c).cells.map(x => x.s || "-").join();
  ok(m.years.join() === "2020,2021,2022,2023,2024" && S("Co A") === "-,ok,ok,live,live" && row("Co A").cells[2].n === 10, "two Tally files in one year are added");
  ok(S("Co D") === "no,go,-,-,-" && row("Co D").cells[1].pct === 99 && !row("Co D").done, "one day missing is not complete");
  ok(m.total === 27 && m.from === 2021 && m.to === 2022 && m.left === 2 && m.now.company === "Co D" && m.now.year === 2021, "totals, span, what is loading");
  ok(!row("Co A copy") && row("Co C").files.length === 0, "the second copy of a book is left out, live-only companies stay");
  ok(ctx.model({}).rows.length === 0 && ctx.model(null).years.length === 0, "an empty archive");
  const c = (complete, checked, different) => ({ complete, checked, different, rows: [] });
  ok(ctx.chk([c(true, true, 0)]).s === "ok" && ctx.chk([c(true, true, 0), c(true, true, 2)]).n === 2 && ctx.chk([c(true, false, 0)]).s === "wait" && ctx.chk([c(true, true, 0), c(true, false, 0)]).s === "wait" && ctx.chk([]).s === "wait", "matched only when every file was checked");
  process.exit(bad ? 1 : 0);
})();
