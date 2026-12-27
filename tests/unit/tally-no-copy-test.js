/* Tally explorers: a book that the Bridge sends under two names is left out of rows, count and pages (src/tally.js tdNoCopy).
 * Run: node tests/unit/tally-no-copy-test.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "../../src/tally.js"), "utf8"), a = src.indexOf("const tdCopies"), b = src.indexOf("async function tdVSearch");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL " + m); } else console.log("ok   " + m); };
const cos = ["Book A", "Book A copy", "Book B"], RAW = Array.from({ length: 431 }, (_, i) => ({ id: i, company: cos[(i * 7 + (i >> 3)) % 3] }));
const ctx = vm.createContext({ DEMO: false, S: { me: { id: "u" } }, tdRpc: async () => ({ data: { companies: cos.map(company => ({ company })) } }), tallyShown: L => L.filter(c => !/copy/.test(c.company)), Set, Map, Math, Promise, JSON });
vm.runInContext(src.slice(a, b) + ";this.run=tdNoCopy", ctx);
let calls = 0; const get = async (co, n, off) => { calls++; const L = RAW.filter(x => !co || x.company === co); return { data: { total: L.length, rows: L.slice(off, off + n) } }; };
const want = RAW.filter(x => !/copy/.test(x.company)), ids = L => L.map(x => x.id).join();
(async () => {
  for (const size of [25, 50, 100, 200]) {
    const f = { q: "", company: "", size }; let all = [], total = 0;
    for (let o = 0; o < want.length; o += size) { const r = await ctx.run("t" + size, f, o, size, get); total = r.data.total; all.push(...r.data.rows); ok(r.data.rows.length === Math.min(size, want.length - o), `${size} rows, from ${o}: full page`); }
    ok(total === want.length && ids(all) === ids(want), `${size} rows a page: every row once, no copy, total ${total}`);
    const back = await ctx.run("t" + size, f, size, size, get); ok(ids(back.data.rows) === ids(want.slice(size, 2 * size)), `${size} rows: Prev gives the same page`);
  }
  const jump = await ctx.run("j", { company: "" }, 150, 50, get); ok(ids(jump.data.rows) === ids(want.slice(150, 200)), "a page opened directly is right");
  calls = 0; const one = await ctx.run("o", { company: "Book A copy" }, 0, 50, get); ok(calls === 1 && one.data.rows.every(x => x.company === "Book A copy"), "a chosen company goes straight to the server");
  const err = await ctx.run("e", { company: "" }, 0, 50, async () => ({ error: { message: "x" } })); ok(err.error, "an error is passed on");
  process.exit(bad ? 1 : 0);
})();
