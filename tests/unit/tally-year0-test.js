/* Year pickers follow the Tally mirror: tallyY0 / tallyY0Seen (src/app.js), used by pbBar and the P&L year lists.
 * Run: node tests/unit/tally-year0-test.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const app = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8"), pl = fs.readFileSync(path.join(__dirname, "../../src/pl.js"), "utf8");
const a = app.indexOf("const TALLY_Y0_KEY"), b = app.indexOf("function pbBar(");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL " + m); } else console.log("ok   " + m); };
const store = {}, ctx = vm.createContext({ today: () => "2026-12-31", Math, String, parseInt,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } });
vm.runInContext(app.slice(a, b) + ";this.y0=tallyY0;this.seen=tallyY0Seen", ctx);
ok(a > 0 && b > a, "helpers sit just before pbBar");
ok(ctx.y0() === 2023, "nothing seen yet: 2023, as before");
ok(ctx.seen([{ first_vdate: "2023-01-01" }, { first_vdate: "2026-01-01" }]) === false && ctx.y0() === 2023, "today's mirror (2023 onward): no change");
ok(ctx.seen([{ first_vdate: "2016-04-01" }, { first_vdate: "2023-01-01" }, { first_vdate: null }]) === true && ctx.y0() === 2016, "older history loaded: lists start at 2016");
ok(ctx.seen([]) === false && ctx.seen(null) === false && ctx.y0() === 2016, "an empty answer keeps what was seen");
ok(ctx.seen([{ first_vdate: "garbage" }, { first_vdate: "2099-01-01" }]) === false && ctx.y0() === 2016, "impossible years are ignored");
store.nabiad_tally_y0 = "1800"; ok(ctx.y0() === 2023, "a bad stored value falls back to 2023");
ok(!/y >= 2023/.test(app) && !/y >= 2023/.test(pl), "no year list is fixed at 2023 any more");
ok(/Math\.min\(tallyY0\(\), 2023\)/.test(app.slice(b, b + 400)), "period bar: starts at the mirror's first year, never later than 2023");
ok(/tallyY0Seen\(D\.companies\)/.test(pl) && /!DEMO && tallyY0Seen/.test(pl), "P&L learns the first year from real answers only (not demo)");
process.exit(bad ? 1 : 0);
