#!/usr/bin/env node
/* v6.283: how the ROI page works out investment, profit, ROI and debtor days from group_roi() rows (made-up numbers).
 * Runs roiCalc from src/roi.js. node tests/unit/roi-calc-test.js */
"use strict";
const fs = require("fs"), assert = require("assert");
const src = fs.readFileSync(require("path").join(__dirname, "../../src/roi.js"), "utf8");
const days = src.match(/const roiDays = .*;/), calc = src.match(/function roiCalc\(c, pTo\) \{[\s\S]*?\n\}/);
assert(days && calc, "roiDays / roiCalc not found");
const roiCalc = new Function(`${days[0]}\n${calc[0]}\nreturn roiCalc;`)();
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m}: ${a} != ${b}`), ok = m => console.log("ok   " + m);
const row = (m, f, t, whole, hq, cum, stock, x = {}) => ({ m, f, t, whole, hq, cum, stock, oth: -hq - cum, sales: 0, profit: 0, interest: 0, debt: 0, ...x });
const co = (open, rows, x = {}) => ({ ready: true, first_vdate: "2026-01-01", last_vdate: "2026-03-20", rules: [], open: { t: "", start: false, hq: 0, cum: 0, debt: 0, oth: 0, stock: null, ...open }, rows, ...x });
const jan = row("2026-01", "2026-01-01", "2026-01-31", true, 1000, -700, 800, { sales: 310, interest: 10, debt: 200 });   // P 100, I 1,100
const feb = row("2026-02", "2026-02-01", "2026-02-28", true, 1100, -500, 700, { sales: 280, interest: 0, debt: 280 });      // P 200, I 1,300
const mar = row("2026-03", "2026-03-01", "2026-03-24", false, 900, -450, null, { sales: 200, debt: 395 });                  // open month

let a = roiCalc(co({ start: true }, [jan, feb, mar]), "2026-03-24");
near(a.fin.net, 200, "profit"); near(a.fin.avg, 1200, "average"); near(a.fin.roi, 200 / 1200 * 100, "roi"); near(a.fin.roiPre, 210 / 1200 * 100, "roi before");
near(a.fin.inv, 1300, "end"); assert.deepStrictEqual([a.fin.from, a.fin.to, a.fin.n, a.fin.days], ["2026-01-01", "2026-02-28", 2, 59]); near(a.fin.roiY, a.fin.roi * 365 / 59, "yearly");
ok("books start at zero: profit = accumulated profit, ROI on the average of the closed month ends");
assert.deepStrictEqual([a.openMonths, a.months[2].net, a.months[2].inv, a.months[2].roi], [["2026-03"], null, null, null]); ok("an open month has no profit, investment or ROI (null, not zero)");
assert.deepStrictEqual([a.end, a.days, a.sales, a.debt], ["2026-03-20", 79, 790, 395]); near(a.dso, 395 / 790 * 79, "dso"); ok("debtor days run to the last Tally voucher");
assert.deepStrictEqual([a.stock, a.stockAt], [700, "2026-02-28"]); assert.deepStrictEqual(a.fin.noInterest, ["2026-02"]); ok("latest stock with its date; a closed month without interest is named");
near(a.months[1].net, 100, "Feb net"); near(a.months[1].roi, 100 / 1300 * 100, "Feb roi"); ok("month figures are the change between month ends");

a = roiCalc(co({ hq: 1000, cum: -700, stock: 800 }, [feb]), "2026-02-28"); near(a.fin.net, 100, "Feb alone"); ok("a later range starts from the opening stock");
a = roiCalc(co({ hq: 1000, cum: -700, stock: null }, [feb]), "2026-02-28"); assert(a.fin === null && a.noOpen); ok("no opening stock: no ROI, and the reason is known");
const janPart = { ...jan, f: "2026-01-10", whole: false };
a = roiCalc(co({ stock: null }, [janPart, feb, mar]), "2026-03-24"); assert.deepStrictEqual([a.fin.from, a.fin.to], ["2026-02-01", "2026-02-28"]); near(a.fin.net, 100, "part"); ok("a range that starts inside a month: ROI from the next whole month");
a = roiCalc(co({ start: true }, [jan, { ...feb, stock: null }, { ...mar, t: "2026-03-31", whole: true, stock: 600 }]), "2026-03-31"); assert.deepStrictEqual([a.fin.to, a.openMonths], ["2026-01-31", ["2026-02", "2026-03"]]); ok("a month without stock ends the closed stretch");
a = roiCalc(co({ start: true }, [{ ...jan, hq: -500, oth: 1200 }]), "2026-01-31"); assert(a.fin.roi === null && a.months[0].roi === null); ok("zero or negative investment: no percentage");
a = roiCalc(co({ start: true }, [{ ...jan, oth: -250 }], { rules: [{ name: "HO", found: false }] }), "2026-01-31"); near(a.gap, 50, "gap"); assert.strictEqual(a.lost.length, 1); ok("a gap in the books and a renamed ledger are reported");
a = roiCalc(co({ start: true }, [{ ...jan, hq: 500, cum: 0, stock: 500, oth: -500, debt: null }], { stock0: 500, openings: false }), "2026-01-31"); assert.deepStrictEqual([a.fin.net, a.fin.inv, a.debt, a.dso, a.noOpenings], [0, 500, null, null, true]); ok("opening stock on a ledger is not profit; no customer group: dues are null, not zero");
assert.strictEqual(roiCalc({ ready: false, open: null, rows: [] }), null); assert.strictEqual(roiCalc(undefined), null); ok("a company that is not set up gives nothing");
console.log("\nall ROI checks passed");
