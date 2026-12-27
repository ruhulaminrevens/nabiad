#!/usr/bin/env node
/* v6.294: unit checks for Boss Reporting Suite calculations (Trial Balance, Balance Sheet,
 * Cash Flow, Fund Flow, Ratio Analysis, and balanced DEMO generator).
 *   node tests/unit/boss-reports-test.js */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");

const src = fs.readFileSync(path.join(__dirname, "../../src/boss-reports.js"), "utf8");
const cut = src.indexOf("/* ---------- Shared UI helpers");
assert(cut > 0, "Pure calculation block boundary not found in src/boss-reports.js");
const pureCode = src.slice(0, cut);

/* Stub plDemo only for brDemoBalances verification */
const plDemoStub = () => ({
  companies: [{
    company: "Nabiad Distribution Ltd.",
    first_vdate: "2023-01-01",
    last_vdate: "2026-11-30",
    cur: { cov: "full", sales: 18000000, purchase: 12600000, dexp: 900000, iexp: 1400000, dinc: 100000, iinc: 80000, open_stock: 4200000, close_stock: 4500000 }
  }]
});

const api = new Function("plDemo", "plBiX", `${pureCode}\nreturn { brTag, brStock, brPeriodPl, brClassify, brTrialBalance, brBalanceSheet, brBalanceFlow, brRatios, brDemoBalances };`)(plDemoStub, () => false);
const { brTag, brStock, brPeriodPl, brClassify, brTrialBalance, brBalanceSheet, brBalanceFlow, brRatios, brDemoBalances } = api;
const near = (a, b, msg) => assert(Math.abs(a - b) < 1e-2, `${msg}: ${a} != ${b}`);
const ok = m => console.log("ok   " + m);

/* 1. Synthetic double-entry ledger set (Opening balanced, Period Dr === Period Cr, Closing balanced) */
const rows = [
  // Opening: Capital 1000 Cr, Loan 400 Cr, Creditors 200 Cr = 1600 Cr
  // Assets: Fixed 700 Dr, Stock 300 Dr, Debtors 350 Dr, Cash 100 Dr, Bank 150 Dr = 1600 Dr
  { ledger: "Capital A/c", parent: "Capital Account", grp: "Capital Account", opening: 1000, dr: 0, cr: 100, closing: 1100 },
  { ledger: "Term Loan", parent: "Secured Loans", grp: "Loans (Liability)", opening: 400, dr: 50, cr: 0, closing: 350 },
  { ledger: "Suppliers", parent: "Sundry Creditors", grp: "Current Liabilities", opening: 200, dr: 250, cr: 300, closing: 250 },
  { ledger: "Machinery", parent: "Fixed Assets", grp: "Fixed Assets", opening: -700, dr: 120, cr: 0, closing: -820 },
  { ledger: "Stock-in-Hand", parent: "Stock-in-Hand", grp: "Current Assets", opening: -300, dr: 0, cr: 0, closing: -300 },
  { ledger: "Customers", parent: "Sundry Debtors", grp: "Current Assets", opening: -350, dr: 500, cr: 420, closing: -430 },
  { ledger: "Cash", parent: "Cash-in-Hand", grp: "Current Assets", opening: -100, dr: 200, cr: 140, closing: -160 },
  { ledger: "Main Bank", parent: "Bank Accounts", grp: "Current Assets", opening: -150, dr: 320, cr: 260, closing: -210 },
  // Period P&L: Sales 500 Cr, Purchase 300 Dr, Direct Exp 40 Dr, Indirect Exp 60 Dr -> Ledger Net Profit = 100
  // Check period Dr = 50+250+120+500+200+320+300+40+60 = 1840
  // Check period Cr = 100+300+420+140+260+500 = 1720 -> need 120 more Cr: put Bank cr = 380 (net bank = -60, closing -90)
  { ledger: "Sales", parent: "Sales Accounts", grp: "Sales Accounts", opening: 0, dr: 0, cr: 500, closing: 500 },
  { ledger: "Purchase", parent: "Purchase Accounts", grp: "Purchase Accounts", opening: 0, dr: 300, cr: 0, closing: -300 },
  { ledger: "Wages", parent: "Direct Expenses", grp: "Direct Expenses", opening: 0, dr: 40, cr: 0, closing: -40 },
  { ledger: "Office Rent", parent: "Indirect Expenses", grp: "Indirect Expenses", opening: 0, dr: 60, cr: 0, closing: -60 }
];
// Balance Bank cr so sum(dr) === sum(cr)
rows[7].cr = 380;
rows[7].closing = rows[7].opening + rows[7].cr - rows[7].dr; // -150 + 380 - 320 = -90

/* 1a. Classifier */
assert.strictEqual(brClassify(rows[6], true).sub, "cash");
assert.strictEqual(brClassify(rows[7], true).sub, "bank");
assert.strictEqual(brClassify(rows[5], true).sub, "debtors");
assert.strictEqual(brClassify(rows[2], true).sub, "creditors");
assert.strictEqual(brClassify(rows[8], true).kind, "pl_inc");
assert.strictEqual(brClassify(rows[9], true).kind, "pl_exp");
ok("brClassify maps Tally primary groups and sub-buckets accurately");

/* 2. Trial Balance */
const tb = brTrialBalance(rows);
near(tb.totals.openDr, 1600, "TB open Dr");
near(tb.totals.openCr, 1600, "TB open Cr");
near(tb.totals.dr, tb.totals.cr, "TB period Dr === Cr");
near(tb.totals.closeDr, tb.totals.closeCr, "TB closing Dr === Cr");
assert.strictEqual(tb.totals.balanced, true);
ok("brTrialBalance totals balance across opening, period and closing");

/* 3. Balance Sheet without closing stock override */
const bsNoStk = brBalanceSheet(rows, true, null);
assert.strictEqual(bsNoStk.totals.balanced, true);
assert.strictEqual(bsNoStk.totals.stockUsed, false);
near(bsNoStk.totals.totalAssets, bsNoStk.totals.totalLiab, "BS Assets === Liabilities (no stock override)");
near(bsNoStk.totals.netProfit, 100, "BS ledger net profit = 100");
near(bsNoStk.totals.cashBank, 250, "BS Cash & Bank = 160 + 90");
near(bsNoStk.totals.currAssets, 980, "BS Current Assets = 300 + 430 + 160 + 90");
near(bsNoStk.totals.currLiab, 250, "BS Current Liabilities = 250");
near(bsNoStk.totals.workingCapital, 730, "BS Working Capital = 980 - 250");
ok("brBalanceSheet balances exactly without stock snapshot");

/* 4. Balance Sheet WITH closing stock override (350 instead of 300 -> +50 stock & +50 profit) */
const bsStk = brBalanceSheet(rows, true, 350);
assert.strictEqual(bsStk.totals.balanced, true);
assert.strictEqual(bsStk.totals.stockUsed, true);
near(bsStk.totals.totalAssets, bsStk.totals.totalLiab, "BS Assets === Liabilities (with closing stock)");
near(bsStk.totals.stock, 350, "BS closing stock updated to 350");
near(bsStk.totals.netProfit, 150, "BS net profit includes +50 closing stock delta");
near(bsStk.totals.totalAssets, bsNoStk.totals.totalAssets + 50, "Total assets increased by exact stock delta");
ok("brBalanceSheet balances exactly when Tally closing stock snapshot is supplied");

/* 5. Balance Flow: Cash Flow + Fund Flow */
const flow = brBalanceFlow(rows, true, 300, 350);
// Cash & Bank opening = 100 + 150 = 250; closing = 160 + 90 = 250; net = 0
near(flow.cash.openCash, 250, "Cash open = 250");
near(flow.cash.closeCash, 250, "Cash close = 250");
near(flow.cash.openCash + flow.cash.netCash, flow.cash.closeCash, "Cash open + net === close");
near(flow.cash.bridgeTotal, flow.cash.netCash, "Indirect CF Operating + Investing + Financing === Net Cash");
near(flow.cash.diff, 0, "Cash flow bridge difference is 0");
near(flow.fund.totalSources, flow.fund.totalApps, "Fund Flow Sources === Application");
near(flow.fund.diff, 0, "Fund flow difference is 0");
near(flow.fund.closeWC - flow.fund.openWC, flow.fund.netWCChange, "WC change identity");
ok("brBalanceFlow Cash Flow bridge and Fund Flow Sources/Application reconcile to zero difference");

/* 6. Ratio Analysis */
const pl = { sales: 500, purchase: 300, dexp: 40, iexp: 60, open_stock: 300, close_stock: 350, stock: true, gross: 210, net: 150, exp: 100 };
const rs = brRatios(bsStk, pl, 30);
const by = id => rs.find(x => x.id === id);
near(by("gpm").value, 42, "Gross Profit Margin = 210/500*100");
near(by("npm").value, 30, "Net Profit Margin = 150/500*100");
near(by("oer").value, 20, "Operating Expense Ratio = 100/500*100");
near(by("cr").value, 1030 / 250, "Current Ratio = 1030/250");
near(by("qr").value, (1030 - 350) / 250, "Quick Ratio = 680/250");
near(by("dso").value, 430 / 500 * 30, "Debtor Days");
near(by("dte").value, 350 / (1100 + 150), "Debt-to-Equity");
assert(by("invt").value > 0, "Inventory Turnover computed when stock available");
const rsNoStk = brRatios(bsNoStk, { ...pl, stock: false, open_stock: null, close_stock: null }, 30);
assert.strictEqual(rsNoStk.find(x => x.id === "invt").value, null, "Inventory Turnover stays null without stock");
ok("brRatios computes verified ratios and guards missing stock / zero denominators");

/* 7. DEMO data generator self-consistency */
const demo = brDemoBalances("Nabiad Distribution Ltd.", "2026-01-01", "2026-11-30");
const demoTb = brTrialBalance(demo.rows);
const demoBs = brBalanceSheet(demo.rows, true, 4500000);
const demoFlow = brBalanceFlow(demo.rows, true, 4200000, 4500000);
assert.strictEqual(demoTb.totals.balanced, true, "DEMO Trial Balance must balance");
assert.strictEqual(demoBs.totals.balanced, true, "DEMO Balance Sheet must balance");
near(demoFlow.cash.diff, 0, "DEMO Cash Flow must reconcile");
near(demoFlow.fund.diff, 0, "DEMO Fund Flow must reconcile");
ok("brDemoBalances generates balanced double-entry demo data across all 4 reports");

/* 8. v6.297: ledgers in the user's own sub-groups, stock and earlier years */
const groups = [["Current Assets", ""], ["Sundry Debtors", "Current Assets"], ["Party North", "Sundry Debtors"], ["Route 7", "Party North"], ["Bank Accounts", "Current Assets"], ["Regular Bank", "Bank Accounts"],
  ["Current Liabilities", ""], ["Sundry Creditors", "Current Liabilities"], ["Raw Suppliers", "Sundry Creditors"], ["Loans (Liability)", ""], ["Bank OD A/c", "Loans (Liability)"], ["Own OD", "Bank OD A/c"], ["Loop A", "Loop B"], ["Loop B", "Loop A"]].map(([name, parent]) => ({ name, parent }));
const led = (ledger, parent, grp, opening, dr, cr) => ({ ledger, parent, grp, opening, dr, cr, closing: opening + cr - dr });
/* books began earlier with 100 of stock (openings add up to +100); 40 profit before stock was made before the period */
const live = brTag([
  led("Capital", "Capital Account", "Capital Account", 600, 0, 0), led("Shop A", "Route 7", "Current Assets", -300, 200, 50), led("Nabiad Depot", "Party North", "Current Assets", -100, 0, 0),
  led("Bank X", "Regular Bank", "Current Assets", -200, 50, 90), led("Mill", "Raw Suppliers", "Current Liabilities", 100, 0, 80), led("OD Y", "Own OD", "Loans (Liability)", 60, 0, 0), led("Odd", "Loop A", "Loop A", -100, 0, 0),
  led("Sales", "Sales Accounts", "Sales Accounts", 500, 0, 200), led("Purchase", "Purchase Accounts", "Purchase Accounts", -460, 80, 0), led("Rent", "Indirect Expenses", "Indirect Expenses", 0, 90, 0),
  led("Discount", "Indirect Incomes", "Indirect Incomes", 0, 0, 0), led("Profit & Loss A/c", null, null, 0, 0, 0)], groups, ["Nabiad Distribution Ltd."]);
const cls = n => brClassify(live.find(r => r.ledger === n), true);
assert.deepStrictEqual(["Shop A", "Nabiad Depot", "Bank X", "Mill", "OD Y", "Discount", "Rent"].map(n => cls(n).sub), ["debtors", "debtors", "bank", "creditors", "bank_od", "iinc", "iexp"]);
assert.strictEqual(cls("Profit & Loss A/c").kind, "pl_ac"); assert.strictEqual(cls("Odd").kind, "other", "a group loop ends and stays ungrouped");
assert.strictEqual(live.find(r => r.ledger === "Nabiad Depot").own, true); assert.strictEqual(live.find(r => r.ledger === "Shop A").own, false);
ok("a ledger in a sub-group is found under Tally's own nearest group; own companies are marked");
const S1 = brStock(live, true, "2026-01-01", "2026-11-30", "2023-01-01", { open_stock: 120, close_stock: 150 });
assert.deepStrictEqual([S1.open, S1.close, S1.s0, S1.first], [120, 150, 100, false]);
assert.strictEqual(brStock(live, true, "2026-01-01", "2026-11-20", "2023-01-01", { open_stock: 120, close_stock: 150 }).close, null, "no month-end stock on another day");
assert.strictEqual(brStock(live, true, "2026-01-10", "2026-11-30", "2023-01-01", { open_stock: 120, close_stock: 150 }).open, null, "no opening stock inside a month");
assert.strictEqual(brStock(live, true, "2026-01-01", "2026-11-30", "2026-01-01", { open_stock: null, close_stock: 150 }).open, 100, "books that start in the period open with their own stock");
assert.deepStrictEqual([brStock([led("Capital", "Capital Account", "Capital Account", 0, 5, 5)], true, "2026-01-01", "2026-11-20", "2023-01-01", null)].map(x => [x.open, x.close, x.none])[0], [0, 0, true]);
const b2 = brBalanceSheet(live, true, S1.close, { stockOpen: S1.open, first: S1.first }).totals;
near(b2.debtors, 550, "debtors in sub-groups"); near(b2.debtorsOwn, 100, "own part"); near(b2.cashBank, 160, "bank in a sub-group"); near(b2.creditors, 180, "creditors in a sub-group"); near(b2.loans, 60, "OD under loans");
near(b2.curProfit, 200 - 80 - 90 + 150 - 120, "period profit"); near(b2.priorProfit, 40 + 120 - 100, "earlier profit"); near(b2.netProfit, 120, "profit since the books began"); assert.strictEqual(b2.balanced, true); near(b2.totalAssets, b2.totalLiab, "sheet balances");
const b3 = brBalanceSheet(live, true, null).totals; assert.strictEqual(b3.balanced, true, "opening stock is not called a difference"); assert.strictEqual(b3.curProfit, null);
const p2 = brPeriodPl(live, true, S1); near(p2.sales, 200, "sales"); near(p2.purchase, 80, "purchase"); near(p2.iexp, 90, "expense");
const t2 = brTrialBalance(live, true); assert.strictEqual(t2.totals.balanced, true); near(t2.rows.find(r => r.ledger === "Sales").closing, 200, "sales of the period only"); near(t2.rows.find(r => /^Earlier profit/.test(r.ledger)).closing, 40, "earlier profit line");
const f2 = brBalanceFlow(live, true, S1.open, S1.close); near(f2.cash.openCash, 200, "opening bank"); near(f2.cash.diff, 0, "cash bridge"); near(f2.fund.diff, 0, "fund flow"); near(f2.cash.parts.periodProfit, b2.curProfit, "same profit on both pages");
const r3 = brRatios(brBalanceSheet(live, true, null), { sales: 200, purchase: 80, dexp: 0, stock: false, gross: 120, net: 30, exp: 90 }, 334), v3 = id => r3.find(x => x.id === id).value;
assert.deepStrictEqual(["gpm", "npm", "roe", "cr", "wc", "dte", "eqr"].map(v3), Array(7).fill(null), "nothing that needs stock is shown without it"); near(v3("dso"), 550 / 200 * 334, "debtor days need no stock"); near(v3("qr"), (550 + 160) / 180, "quick ratio needs no stock");
ok("stock, earlier profit, opening stock and missing stock are handled on all four reports");

console.log("\nall Boss reporting suite checks passed");
