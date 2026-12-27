/* v6.298 Dashboard, Distribution section: figures of ddCalc (src/dash.js) on made-up rows from ovdRows (src/inv.js). */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = f => fs.readFileSync(path.join(__dirname, "../../src", f), "utf8");
const inv = src("inv.js"), a = inv.indexOf("function ovdRows("), rowsSrc = inv.slice(a, inv.indexOf("function ivLedger(", a));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const P = { p1: { name: "Party 1", asm: "A" }, p2: { name: "Party 2", asm: "B" } };
const ctx = vm.createContext({ OVD_FROM: "2026-01-01", ivParty: id => P[id], isFri: s => new Date(s + "T00:00:00").getDay() === 5, dmy: s => s, daysBetween: (x, y) => Math.round((Date.parse(y) - Date.parse(x)) / 864e5), addDays: (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d); } });
vm.runInContext(rowsSrc + src("dash.js") + ";globalThis.T = { ovdRows, ddCalc, dkPct, bnDate };", ctx);
let bad = 0; const eq = (g, w, n) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${n}${ok ? "" : ` got ${JSON.stringify(g)} want ${JSON.stringify(w)}`}`); };

const d = { opening: [{ party_id: "p1", party_name: "Party 1", opening: 1000 }, { party_id: "p2", party_name: "Party 2", opening: 500 }],
  sales: [{ sale_date: "2026-11-10", party_id: "p1", party_name: "Party 1", amount: 400 }] };
const ord = (id, date, dd, status, value, party_id = "p1", ch = "dist") => ({ id, ch, date, delivery_date: dd, status, value, total_qty: 1, party_id, party: party_id });
const orders = [ord("in-register", "2026-11-05", "2026-11-09", "ok", 999), ord("app", "2026-11-19", "2026-11-20", "ok", 100), ord("dec", "2026-11-28", "2026-12-03", "ok", 600), ord("today", "2026-12-15", "2026-12-15", "ok", 50, "p2"),
  ord("wait", "2026-12-01", null, "pending", 70), ord("going", "2026-12-14", null, "today", 30, "p2"), ord("cancelled", "2026-12-02", null, "cancel", 5000), ord("other", "2026-12-02", null, "pending", 5000, "p1", "nir")];
const col = (date, amount, status = "approved", party_id = "p1") => ({ date, amount, status, party_id });
const cols = [col("2026-11-12", 200), col("2026-11-25", 300), col("2026-12-05", 900), col("2026-12-15", 40, "approved", "p2"), col("2026-12-10", 777, "pending"), col("2026-12-11", 888, "cancelled")];
const calc = t => ctx.T.ddCalc(ctx.T.ovdRows(d, orders, cols, t).rows, orders, cols, t), D = calc("2026-12-15");

eq([D.tot.del, D.tot.col], [650, 940], "this month: app deliveries by delivery date, approved collections only");
eq([D.tot.prev, D.tot.now], [1500, 1210], "closing: opening + deliveries - collections; an order already in the Tally register is not counted twice");
eq(D.asms.map(x => [x.asm, x.prev, x.now, x.pcol]), [["A", 1000, 700, 500], ["B", 500, 510, 0]], "closing per ASM, highest first");
eq(D.asms.reduce((s, x) => s + x.now, 0), D.tot.now, "the ASM rows add up to the total");
eq([D.pt, D.pdel, D.pcol], ["2026-11-15", 400, 200], "compared with the same days of last month");
eq(D.pend.map(x => [x.o.id, x.days]), [["wait", 14], ["going", 1]], "waiting orders: Distribution only, oldest first, no cancelled");
eq(D.wait.length, 1, "one collection waits for approval");
eq([D.tdel, D.tcol, D.day.length, D.day[6].del, D.day[6].col], [50, 40, 7, 50, 40], "today and the seven days");
eq([D.ld, D.lc], [{ d: "2026-12-03", n: 600 }, { d: "2026-12-05", n: 900 }], "the last earlier day that has a delivery or an approved collection");
eq([D.fdel, D.fcol, D.me], [500, 500, "2026-12-31"], "the whole of last month, and the last day of this month");
eq([D.est, calc("2026-12-04").est], [940 / 13 * 27, null], "month end estimate: per working day so far (13 of 27, no Friday), none in the first days");
eq([D.month.length, D.month[11].n, D.month[11].del, D.month[10].del, D.month[10].col], [12, "12-2026", 650, 500, 500], "months end with the running one and start no earlier than the opening balance");
eq(calc("2026-12-31").pt, "2026-11-30", "last day of a month compares with the whole last month");
eq(calc("2026-03-30").pt, "2026-02-28", "a day last month did not have falls back to its last day");
eq(calc("2026-02-10").month.length, 2, "no months before the opening balance");
eq([ctx.T.dkPct(110, 100).includes("gr"), ctx.T.dkPct(110, 100, false).includes("rd"), ctx.T.dkPct(5, 0)], [true, true, ""], "a rise is good for collection, bad for dues; no percent without a base");
eq(["2026-04-13", "2026-04-14", "2026-12-16", "2026-12-27", "2027-02-21", "2027-03-26", "2028-03-14", "2028-04-13"].map(s => Object.values(ctx.T.bnDate(s)).join("/")),
  ["30/11/1432", "1/0/1433", "1/8/1433", "12/8/1433", "8/10/1433", "12/11/1433", "30/10/1434", "30/11/1434"], "Bangla date: Pohela Boishakh, Victory Day, 21 February, Independence Day, a leap year");
console.log(bad ? `\n${bad} failed` : "\nall Dashboard Distribution checks passed"); process.exit(bad ? 1 : 0);
