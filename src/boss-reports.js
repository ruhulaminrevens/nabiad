/* NABIAD Boss Reporting Suite (v6.294): Ratio Analysis, Balance Flow (Cash Flow & Fund Flow),
   Trial Balance and Balance Sheet inside the Business status section.
   Admin + Boss, read-only. Reads existing applied RPCs: tally_ledger_balances(), group_pl(), tally_ledger_book().
   Loaded after boss.js; uses plTile, plS, plCalc, plSum, plDemo, plLast, plP2, barChart, GRP_CO, grpOpts, grpSeen,
   ptRpc, ptBal, ptBalH, ptMissing, ptErr, ptLedgerModal, printSheet, repSheet, repBox, repOne, repKpi, ptShareSheet, exportXlsx. */
"use strict";

const BR_KEY = "nabiad_boss_rep";
const brNorm = s => String(s || "").trim().toLowerCase();

/* ---------- Accounting classifier (Tally primary groups, fallback to parent when !tree) ---------- */
function brClassify(row, tree) {
  const g = brNorm(tree ? (row.grp || row.parent) : (row.parent || row.grp));
  const p = brNorm(row.parent);
  const sub =
    /cash-in-hand|cash in hand/.test(p) || /cash-in-hand|cash in hand/.test(g) ? "cash" :
    /^bank (od|occ|cc)/.test(p) || /^bank (od|occ|cc)/.test(g) ? "bank_od" :
    /bank account/.test(p) || /bank account/.test(g) ? "bank" :
    /sundry debtor/.test(p) || /sundry debtor/.test(g) ? "debtors" :
    /sundry creditor/.test(p) || /sundry creditor/.test(g) ? "creditors" :
    /stock-in-hand|stock in hand/.test(p) || /stock-in-hand|stock in hand/.test(g) ? "stock" :
    /duties & taxes|duties and taxes/.test(p) || /duties & taxes/.test(g) ? "duties" :
    /provision/.test(p) || /provision/.test(g) ? "provisions" :
    /loans & advances/.test(p) || /loans & advances/.test(g) ? "loans_adv" :
    /deposits \(asset\)/.test(p) || /deposits \(asset\)/.test(g) ? "deposits" :
    /secured loan/.test(p) || /secured loan/.test(g) ? "secured_loan" :
    /unsecured loan/.test(p) || /unsecured loan/.test(g) ? "unsecured_loan" :
    /reserves & surplus/.test(p) || /reserves & surplus/.test(g) ? "reserves" :
    /sales account/.test(g) ? "sales" :
    /purchase account/.test(g) ? "purchase" :
    /direct income/.test(g) ? "dinc" :
    /indirect income/.test(g) ? "iinc" :
    /direct expense/.test(g) ? "dexp" :
    /indirect expense/.test(g) ? "iexp" : "";

  if (["sales", "dinc", "iinc"].includes(sub)) return { kind: "pl_inc", sub, group: row.grp || row.parent || "Income" };
  if (["purchase", "dexp", "iexp"].includes(sub) || (!tree && typeof plBiX === "function" && plBiX(row.parent)))
    return { kind: "pl_exp", sub: sub || "xexp", group: row.grp || row.parent || "Expenses" };
  if (/capital account|reserves & surplus/.test(g)) return { kind: "capital", sub: sub || "capital", group: row.grp || "Capital Account" };
  if (/loans \(liability\)|secured loan|unsecured loan|^bank (od|occ|cc)/.test(g) || sub === "bank_od")
    return { kind: "loans", sub: sub || "loans", group: row.grp || "Loans (Liability)" };
  if (/current liabilit|sundry creditor|duties & taxes|provision/.test(g))
    return { kind: "curr_liab", sub: sub || "other_cl", group: row.grp || "Current Liabilities" };
  if (/fixed asset/.test(g)) return { kind: "fixed_assets", sub: "fixed_assets", group: row.grp || "Fixed Assets" };
  if (/investment/.test(g)) return { kind: "investments", sub: "investments", group: row.grp || "Investments" };
  if (/current asset|sundry debtor|cash-in-hand|cash in hand|bank account|loans & advances|deposits \(asset\)|stock-in-hand|stock in hand/.test(g))
    return { kind: "curr_assets", sub: sub || "other_ca", group: row.grp || "Current Assets" };
  if (/misc\.?\s*expense/.test(g)) return { kind: "misc_asset", sub: "misc_asset", group: row.grp || "Misc. Expenses (ASSET)" };
  if (/branch \/ division|branch\/division/.test(g)) return { kind: "branch", sub: "branch", group: row.grp || "Branch / Divisions" };
  if (/suspense/.test(g)) return { kind: "suspense", sub: "suspense", group: row.grp || "Suspense A/c" };
  return { kind: "other", sub: "other", group: row.grp || row.parent || "Other" };
}

/* ---------- 1. Trial Balance calculation (Tally sign: negative = Dr, positive = Cr) ---------- */
function brTrialBalance(rows) {
  const gMap = new Map();
  let openDr = 0, openCr = 0, dr = 0, cr = 0, closeDr = 0, closeCr = 0;
  for (const r of (rows || [])) {
    const op = +(r.opening || 0), d = +(r.dr || 0), c = +(r.cr || 0), cl = +(r.closing != null ? r.closing : op + c - d);
    const oD = op < 0 ? -op : 0, oC = op > 0 ? op : 0;
    const cD = cl < 0 ? -cl : 0, cC = cl > 0 ? cl : 0;
    openDr += oD; openCr += oC; dr += d; cr += c; closeDr += cD; closeCr += cC;
    const top = r.grp || r.parent || "Uncategorized";
    const par = r.parent || top;
    let g = gMap.get(top);
    if (!g) { g = { name: top, opening: 0, openDr: 0, openCr: 0, dr: 0, cr: 0, closing: 0, closeDr: 0, closeCr: 0, subs: new Map(), count: 0 }; gMap.set(top, g); }
    g.opening += op; g.openDr += oD; g.openCr += oC; g.dr += d; g.cr += c; g.closing += cl; g.closeDr += cD; g.closeCr += cC; g.count++;
    let s = g.subs.get(par);
    if (!s) { s = { name: par, opening: 0, dr: 0, cr: 0, closing: 0, ledgers: [] }; g.subs.set(par, s); }
    s.opening += op; s.dr += d; s.cr += c; s.closing += cl;
    s.ledgers.push({ ...r, opening: op, dr: d, cr: c, closing: cl });
  }
  const groups = [...gMap.values()].map(g => ({
    ...g,
    subs: [...g.subs.values()].sort((a, b) => Math.abs(b.closing) - Math.abs(a.closing))
  })).sort((a, b) => Math.abs(b.closing) - Math.abs(a.closing));
  const diffOpen = Math.round((openDr - openCr) * 100) / 100;
  const diffClose = Math.round((closeDr - closeCr) * 100) / 100;
  return {
    groups,
    totals: { openDr, openCr, dr, cr, closeDr, closeCr, diffOpen, diffClose, balanced: Math.abs(diffClose) < 1, count: (rows || []).length }
  };
}

/* ---------- 2. Balance Sheet calculation (T-account: Sources/Liabilities vs Application/Assets) ---------- */
function brBalanceSheet(rows, tree, stockOverride) {
  const mkSec = (key, label) => ({ key, label, amount: 0, subs: new Map() });
  const liabMap = new Map([
    ["capital", mkSec("capital", "Capital & Reserves")],
    ["loans", mkSec("loans", "Loans (Liability)")],
    ["curr_liab", mkSec("curr_liab", "Current Liabilities")],
    ["branch_l", mkSec("branch_l", "Branch / Divisions")],
    ["suspense_l", mkSec("suspense_l", "Suspense A/c")]
  ]);
  const assetMap = new Map([
    ["fixed_assets", mkSec("fixed_assets", "Fixed Assets")],
    ["investments", mkSec("investments", "Investments")],
    ["curr_assets", mkSec("curr_assets", "Current Assets")],
    ["misc_asset", mkSec("misc_asset", "Misc. Expenses (ASSET)")],
    ["branch_a", mkSec("branch_a", "Branch / Divisions")],
    ["suspense_a", mkSec("suspense_a", "Suspense A/c")]
  ]);
  const addTo = (map, key, row, amt) => {
    const sec = map.get(key);
    sec.amount += amt;
    const subName = row.parent || row.grp || sec.label;
    let sub = sec.subs.get(subName);
    if (!sub) { sub = { name: subName, amount: 0, ledgers: [] }; sec.subs.set(subName, sub); }
    sub.amount += amt;
    sub.ledgers.push({ ...row, amount: amt });
  };

  let plNetLedger = 0, cashBank = 0, debtors = 0, creditors = 0, stockLedger = 0;
  for (const r of (rows || [])) {
    const cl = +(r.closing != null ? r.closing : +(r.opening || 0) + +(r.cr || 0) - +(r.dr || 0));
    const c = brClassify(r, tree);
    if (c.kind === "pl_inc" || c.kind === "pl_exp") { plNetLedger += cl; continue; }
    if (c.kind === "capital") addTo(liabMap, "capital", r, cl);
    else if (c.kind === "loans") addTo(liabMap, "loans", r, cl);
    else if (c.kind === "curr_liab") { addTo(liabMap, "curr_liab", r, cl); if (c.sub === "creditors") creditors += cl; }
    else if (c.kind === "fixed_assets") addTo(assetMap, "fixed_assets", r, -cl);
    else if (c.kind === "investments") addTo(assetMap, "investments", r, -cl);
    else if (c.kind === "curr_assets") {
      addTo(assetMap, "curr_assets", r, -cl);
      if (c.sub === "cash" || c.sub === "bank") cashBank += -cl;
      if (c.sub === "debtors") debtors += -cl;
      if (c.sub === "stock") stockLedger += -cl;
    } else if (c.kind === "misc_asset") addTo(assetMap, "misc_asset", r, -cl);
    else if (c.kind === "branch") { if (cl >= 0) addTo(liabMap, "branch_l", r, cl); else addTo(assetMap, "branch_a", r, -cl); }
    else if (c.kind === "suspense") { if (cl >= 0) addTo(liabMap, "suspense_l", r, cl); else addTo(assetMap, "suspense_a", r, -cl); }
    else { if (cl >= 0) addTo(liabMap, "curr_liab", r, cl); else addTo(assetMap, "curr_assets", r, -cl); }
  }

  /* If Tally closing stock snapshot is known, align Stock-in-Hand and Profit & Loss A/c by the exact same delta */
  const stockUsed = stockOverride !== null && stockOverride !== undefined && !isNaN(+stockOverride);
  const stockAdj = stockUsed ? (+stockOverride - stockLedger) : 0;
  if (stockUsed && Math.abs(stockAdj) >= 0.01) {
    addTo(assetMap, "curr_assets", { ledger: "Closing Stock (Tally snapshot)", parent: "Stock-in-Hand", grp: "Current Assets", closing: -stockAdj, synthetic: true }, stockAdj);
  }
  const stock = stockUsed ? +stockOverride : stockLedger;
  const netProfit = plNetLedger + stockAdj;

  const pack = map => [...map.values()]
    .filter(s => Math.abs(s.amount) >= 0.5 || s.subs.size > 0)
    .map(s => ({ ...s, subs: [...s.subs.values()].filter(x => Math.abs(x.amount) >= 0.5 || x.ledgers.length > 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)) }))
    .filter(s => Math.abs(s.amount) >= 0.5 || s.subs.some(x => Math.abs(x.amount) >= 0.5));

  const liab = pack(liabMap);
  const assets = pack(assetMap);
  if (Math.abs(netProfit) >= 0.5) {
    if (netProfit >= 0) liab.push({ key: "pl_ac", label: "Profit & Loss A/c", amount: netProfit, subs: [] });
    else assets.push({ key: "pl_ac", label: "Profit & Loss A/c (Loss)", amount: -netProfit, subs: [] });
  }

  const rawLiab = liab.reduce((s, x) => s + x.amount, 0);
  const rawAssets = assets.reduce((s, x) => s + x.amount, 0);
  const diffOpening = Math.round((rawAssets - rawLiab) * 100) / 100;
  if (Math.abs(diffOpening) >= 1) {
    if (diffOpening > 0) liab.push({ key: "diff", label: "Diff. in Opening Balances", amount: diffOpening, subs: [] });
    else assets.push({ key: "diff", label: "Diff. in Opening Balances", amount: -diffOpening, subs: [] });
  }
  const totalLiab = liab.reduce((s, x) => s + x.amount, 0);
  const totalAssets = assets.reduce((s, x) => s + x.amount, 0);
  const capital = liabMap.get("capital").amount;
  const loans = liabMap.get("loans").amount;
  const currLiab = liabMap.get("curr_liab").amount;
  const fixedAssets = assetMap.get("fixed_assets").amount;
  const investments = assetMap.get("investments").amount;
  const currAssets = assetMap.get("curr_assets").amount;
  const equity = capital + netProfit;
  return {
    liab, assets,
    totals: {
      totalAssets, totalLiab, rawAssets, rawLiab, capital, equity, loans, currLiab,
      fixedAssets, investments, currAssets, workingCapital: currAssets - currLiab,
      cashBank, debtors, creditors, stock, netProfit, diffOpening,
      balanced: Math.abs(diffOpening) < 1, stockUsed
    }
  };
}

/* ---------- 3. Balance Flow: Cash Flow + Fund Flow from period movements ---------- */
function brBalanceFlow(rows, tree, stockOpen, stockClose) {
  let openCash = 0, closeCash = 0, cashIn = 0, cashOut = 0;
  const cashLedgers = [];
  let plMove = 0, dDebtors = 0, dStockLed = 0, dOtherCA = 0, dCreditors = 0, dOtherCL = 0;
  let dFixed = 0, dInvest = 0, dCapital = 0, dLoans = 0, dNonCurrOther = 0;
  const wcMap = new Map();
  const addWc = (side, name, op, cl) => {
    const k = side + ":" + name;
    let o = wcMap.get(k);
    if (!o) { o = { side, name, open: 0, close: 0 }; wcMap.set(k, o); }
    o.open += op; o.close += cl;
  };

  for (const r of (rows || [])) {
    const op = +(r.opening || 0), d = +(r.dr || 0), c = +(r.cr || 0);
    const cl = +(r.closing != null ? r.closing : op + c - d);
    const mv = cl - op; // Cr positive, Dr negative
    const clsf = brClassify(r, tree);
    if (clsf.kind === "pl_inc" || clsf.kind === "pl_exp") { plMove += (c - d); continue; }
    if (clsf.kind === "curr_assets") {
      const opA = -op, clA = -cl, incA = clA - opA; // asset increase = positive
      addWc("ca", r.parent || clsf.group, opA, clA);
      if (clsf.sub === "cash" || clsf.sub === "bank") {
        openCash += opA; closeCash += clA; cashIn += d; cashOut += c;
        cashLedgers.push({ ...r, openBal: opA, inflow: d, outflow: c, net: d - c, closeBal: clA, kind: clsf.sub });
      } else if (clsf.sub === "debtors") dDebtors += incA;
      else if (clsf.sub === "stock") dStockLed += incA;
      else dOtherCA += incA;
    } else if (clsf.kind === "curr_liab") {
      addWc("cl", r.parent || clsf.group, op, cl);
      if (clsf.sub === "creditors") dCreditors += mv;
      else dOtherCL += mv;
    } else if (clsf.kind === "fixed_assets") dFixed += -mv; // increase in asset = positive
    else if (clsf.kind === "investments") dInvest += -mv;
    else if (clsf.kind === "capital") dCapital += mv; // increase in capital = positive
    else if (clsf.kind === "loans") dLoans += mv;
    else dNonCurrOther += mv; // branch / suspense / misc: positive = source (Cr increase)
  }

  const stockBoth = stockOpen != null && stockClose != null && !isNaN(+stockOpen) && !isNaN(+stockClose);
  const dStockSnap = stockBoth ? (+stockClose - +stockOpen) : 0;
  if (stockBoth && Math.abs(dStockSnap - dStockLed) >= 0.01) {
    addWc("ca", "Stock-in-Hand (Tally snapshot)", +stockOpen - (wcMap.get("ca:Stock-in-Hand")?.open || 0), +stockClose - (wcMap.get("ca:Stock-in-Hand")?.close || 0));
  }
  const periodProfit = plMove + (stockBoth ? (dStockSnap - dStockLed) : 0);
  const dStock = stockBoth ? dStockSnap : dStockLed;

  /* Cash Flow (Indirect bridge + Direct Cash & Bank ledger summary) */
  const netCash = closeCash - openCash;
  const operating = periodProfit - dDebtors - dStock - dOtherCA + dCreditors + dOtherCL;
  const investing = -dFixed - dInvest;
  const financing = dCapital + dLoans;
  const otherFlow = dNonCurrOther;
  const bridgeTotal = operating + investing + financing + otherFlow;
  const cfDiff = Math.round((netCash - bridgeTotal) * 100) / 100;

  /* Fund Flow (Working Capital schedule + Sources vs Application) */
  const wcRows = [...wcMap.values()].map(x => ({
    ...x,
    change: x.close - x.open,
    effect: x.side === "ca" ? (x.close - x.open) : -(x.close - x.open) // positive = increases WC
  })).filter(x => Math.abs(x.open) >= 0.5 || Math.abs(x.close) >= 0.5);
  const openCA = wcRows.filter(x => x.side === "ca").reduce((s, x) => s + x.open, 0);
  const closeCA = wcRows.filter(x => x.side === "ca").reduce((s, x) => s + x.close, 0);
  const openCL = wcRows.filter(x => x.side === "cl").reduce((s, x) => s + x.open, 0);
  const closeCL = wcRows.filter(x => x.side === "cl").reduce((s, x) => s + x.close, 0);
  const openWC = openCA - openCL, closeWC = closeCA - closeCL, netWCChange = closeWC - openWC;

  const sources = [], apps = [];
  const pushSA = (label, val) => {
    if (Math.abs(val) < 0.5) return;
    if (val > 0) sources.push({ label, amount: val });
    else apps.push({ label, amount: -val });
  };
  pushSA("Funds from Operations (Net Profit)", periodProfit);
  pushSA("Capital & Reserves Movement", dCapital);
  pushSA("Loans & Borrowings Movement", dLoans);
  pushSA("Fixed Assets Movement", -dFixed);
  pushSA("Investments Movement", -dInvest);
  pushSA("Branch / Suspense / Other Non-Current", dNonCurrOther);
  if (Math.abs(netWCChange) >= 0.5) {
    if (netWCChange < 0) sources.push({ label: "Net Decrease in Working Capital", amount: -netWCChange });
    else apps.push({ label: "Net Increase in Working Capital", amount: netWCChange });
  }
  const totalSources = sources.reduce((s, x) => s + x.amount, 0);
  const totalApps = apps.reduce((s, x) => s + x.amount, 0);
  const ffDiff = Math.round((totalSources - totalApps) * 100) / 100;

  return {
    cash: {
      openCash, closeCash, cashIn, cashOut, netCash,
      operating, investing, financing, otherFlow, bridgeTotal, diff: cfDiff,
      parts: { periodProfit, dDebtors, dStock, dOtherCA, dCreditors, dOtherCL, dFixed, dInvest, dCapital, dLoans },
      ledgers: cashLedgers.sort((a, b) => Math.abs(b.closeBal) - Math.abs(a.closeBal)),
      stockBoth
    },
    fund: {
      wcRows, openCA, closeCA, openCL, closeCL, openWC, closeWC, netWCChange,
      sources, apps, totalSources, totalApps, diff: ffDiff, stockBoth
    }
  };
}

/* ---------- 4. Ratio Analysis (only mathematically verified ratios from current Tally data) ---------- */
function brRatios(bs, pl, days) {
  const T = bs ? bs.totals : null;
  const sales = pl ? +(pl.sales || 0) : 0;
  const purchase = pl ? +(pl.purchase || 0) : 0;
  const gross = pl ? pl.gross : null;
  const net = pl ? pl.net : null;
  const exp = pl ? pl.exp : null;
  const hasStock = !!(pl && pl.stock);
  const cogs = pl ? (purchase + +(pl.dexp || 0) + (hasStock ? +(pl.open_stock || 0) - +(pl.close_stock || 0) : 0)) : null;
  const div = (n, d) => (n == null || d == null || Math.abs(d) < 0.01) ? null : n / d;
  const st = (v, good, watch, highIsGood = true) => {
    if (v == null || isNaN(v)) return "na";
    return highIsGood ? (v >= good ? "gr" : v >= watch ? "am" : "rd") : (v <= good ? "gr" : v <= watch ? "am" : "rd");
  };

  const list = [];
  const add = o => list.push(o);

  /* Profitability (always available from group_pl) */
  const gpm = sales > 0 && gross != null ? gross / sales * 100 : null;
  const npm = sales > 0 && net != null ? net / sales * 100 : null;
  const oer = sales > 0 && exp != null ? exp / sales * 100 : null;
  const cogsR = sales > 0 && cogs != null ? cogs / sales * 100 : null;
  add({ id: "gpm", cat: "prof", name: "Gross Profit Margin", formula: "Gross Profit ÷ Sales × 100", value: gpm, fmt: "pct", status: st(gpm, 18, 10, true), numLabel: "Gross Profit", numVal: gross, denLabel: "Sales", denVal: sales, note: hasStock ? "" : "Before stock adjustment" });
  add({ id: "npm", cat: "prof", name: "Net Profit Margin", formula: "Net Profit ÷ Sales × 100", value: npm, fmt: "pct", status: st(npm, 8, 2, true), numLabel: "Net Profit", numVal: net, denLabel: "Sales", denVal: sales, note: hasStock ? "" : "Before stock adjustment" });
  add({ id: "oer", cat: "prof", name: "Operating Expense Ratio", formula: "Total Expenses ÷ Sales × 100", value: oer, fmt: "pct", status: st(oer, 15, 25, false), numLabel: "Total Expenses", numVal: exp, denLabel: "Sales", denVal: sales, note: "" });
  add({ id: "cogs", cat: "prof", name: "Cost of Sales Ratio", formula: "COGS / Purchase ÷ Sales × 100", value: cogsR, fmt: "pct", status: st(cogsR, 75, 85, false), numLabel: hasStock ? "COGS" : "Purchase + Direct Exp", numVal: cogs, denLabel: "Sales", denVal: sales, note: hasStock ? "" : "Stock adjustment pending" });

  if (T) {
    const roe = T.equity > 0 && net != null ? net / T.equity * 100 : null;
    const capEmp = T.totalAssets - T.currLiab;
    const roce = capEmp > 0 && net != null ? net / capEmp * 100 : null;
    add({ id: "roe", cat: "prof", name: "Return on Equity (ROE)", formula: "Net Profit ÷ Equity × 100", value: roe, fmt: "pct", status: st(roe, 12, 4, true), numLabel: "Net Profit", numVal: net, denLabel: "Equity", denVal: T.equity, note: T.equity <= 0 ? "Equity is zero or negative" : !T.stockUsed ? "Before closing stock" : "" });
    add({ id: "roce", cat: "prof", name: "Return on Capital Employed", formula: "Net Profit ÷ Capital Employed × 100", value: roce, fmt: "pct", status: st(roce, 10, 4, true), numLabel: "Net Profit", numVal: net, denLabel: "Capital Employed", denVal: capEmp, note: capEmp <= 0 ? "Capital employed ≤ 0" : !T.stockUsed ? "Before closing stock" : "" });

    /* Liquidity */
    const cr = T.currLiab > 0 ? T.currAssets / T.currLiab : null;
    const quickAssets = T.currAssets - Math.max(0, T.stock);
    const qr = T.currLiab > 0 ? quickAssets / T.currLiab : null;
    const cashR = T.currLiab > 0 ? T.cashBank / T.currLiab : null;
    add({ id: "cr", cat: "liq", name: "Current Ratio", formula: "Current Assets ÷ Current Liabilities", value: cr, fmt: "x", status: st(cr, 1.5, 1.0, true), numLabel: "Current Assets", numVal: T.currAssets, denLabel: "Current Liabilities", denVal: T.currLiab, note: T.currLiab <= 0 ? "No current liabilities" : "" });
    add({ id: "qr", cat: "liq", name: "Quick Ratio (Acid-Test)", formula: "(Current Assets − Stock) ÷ Current Liabilities", value: qr, fmt: "x", status: st(qr, 1.0, 0.7, true), numLabel: "Quick Assets", numVal: quickAssets, denLabel: "Current Liabilities", denVal: T.currLiab, note: T.currLiab <= 0 ? "No current liabilities" : "" });
    add({ id: "cashr", cat: "liq", name: "Cash Ratio", formula: "Cash & Bank ÷ Current Liabilities", value: cashR, fmt: "x", status: st(cashR, 0.3, 0.1, true), numLabel: "Cash & Bank", numVal: T.cashBank, denLabel: "Current Liabilities", denVal: T.currLiab, note: T.currLiab <= 0 ? "No current liabilities" : "" });
    add({ id: "wc", cat: "liq", name: "Net Working Capital", formula: "Current Assets − Current Liabilities", value: T.workingCapital, fmt: "tk", status: st(T.workingCapital, 1, 0, true), numLabel: "Current Assets", numVal: T.currAssets, denLabel: "Current Liabilities", denVal: T.currLiab, note: "" });

    /* Efficiency */
    const dso = sales > 0 && T.debtors >= 0 ? T.debtors / sales * Math.max(1, days || 30) : null;
    const dpo = purchase > 0 && T.creditors >= 0 ? T.creditors / purchase * Math.max(1, days || 30) : null;
    const wcTurn = T.workingCapital > 0 && sales > 0 ? sales / T.workingCapital : null;
    const avgStock = hasStock ? (+(pl.open_stock || 0) + +(pl.close_stock || 0)) / 2 : null;
    const invTurn = hasStock && avgStock > 0 && cogs > 0 ? cogs / avgStock : null;
    add({ id: "dso", cat: "eff", name: "Debtor Days (Receivable Period)", formula: "Sundry Debtors ÷ Sales × Days", value: dso, fmt: "days", status: st(dso, 45, 75, false), numLabel: "Sundry Debtors", numVal: T.debtors, denLabel: "Sales", denVal: sales, note: sales <= 0 ? "No sales in period" : "" });
    add({ id: "dpo", cat: "eff", name: "Creditor Days (Payable Period)", formula: "Sundry Creditors ÷ Purchase × Days", value: dpo, fmt: "days", status: st(dpo, 60, 90, false), numLabel: "Sundry Creditors", numVal: T.creditors, denLabel: "Purchase", denVal: purchase, note: purchase <= 0 ? "No purchase in period" : "" });
    add({ id: "wct", cat: "eff", name: "Working Capital Turnover", formula: "Sales ÷ Working Capital", value: wcTurn, fmt: "x", status: st(wcTurn, 2, 1, true), numLabel: "Sales", numVal: sales, denLabel: "Working Capital", denVal: T.workingCapital, note: T.workingCapital <= 0 ? "Working capital ≤ 0" : "" });
    add({ id: "invt", cat: "eff", name: "Inventory Turnover", formula: "COGS ÷ Average Stock", value: invTurn, fmt: "x", status: st(invTurn, 4, 2, true), numLabel: "COGS", numVal: cogs, denLabel: "Average Stock", denVal: avgStock, note: hasStock ? "" : "Needs Tally opening & closing stock" });

    /* Solvency */
    const dte = T.equity > 0 ? T.loans / T.equity : null;
    const dta = T.totalAssets > 0 ? (T.loans + T.currLiab) / T.totalAssets * 100 : null;
    const eqR = T.totalAssets > 0 ? T.equity / T.totalAssets * 100 : null;
    add({ id: "dte", cat: "solv", name: "Debt-to-Equity Ratio", formula: "Total Loans ÷ Equity", value: dte, fmt: "x", status: st(dte, 1.0, 2.0, false), numLabel: "Total Loans", numVal: T.loans, denLabel: "Equity", denVal: T.equity, note: T.equity <= 0 ? "Equity is zero or negative" : "" });
    add({ id: "dta", cat: "solv", name: "Debt-to-Assets Ratio", formula: "(Loans + Current Liab.) ÷ Total Assets × 100", value: dta, fmt: "pct", status: st(dta, 50, 75, false), numLabel: "Total Liabilities", numVal: T.loans + T.currLiab, denLabel: "Total Assets", denVal: T.totalAssets, note: "" });
    add({ id: "eqr", cat: "solv", name: "Equity Ratio", formula: "Equity ÷ Total Assets × 100", value: eqR, fmt: "pct", status: st(eqR, 40, 20, true), numLabel: "Equity", numVal: T.equity, denLabel: "Total Assets", denVal: T.totalAssets, note: "" });
  }
  return list;
}

/* ---------- Balanced double-entry DEMO ledger generator (matches plDemo sales/purchase/expense & balances to 0) ---------- */
function brDemoBalances(company, from, to) {
  const pl = plDemo(from, to), c = pl.companies.find(x => x.company === company) || pl.companies[1];
  const p = (c && c.cur && c.cur.cov !== "none") ? c.cur : { sales: 18e6, purchase: 12.6e6, dexp: 9e5, iexp: 1.4e6, dinc: 1e5, iinc: 8e4, open_stock: 4.2e6, close_stock: 4.5e6 };
  const s = +(p.sales || 12e6), pur = +(p.purchase || s * 0.7), de = +(p.dexp || s * 0.05), ie = +(p.iexp || s * 0.08), di = +(p.dinc || 0), ii = +(p.iinc || 0);
  const opStk = +(p.open_stock || Math.round(s * 0.22));
  const h = [...String(company || "Co")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 11);
  const w = 0.8 + (h % 7) * 0.1;

  const capOp = Math.round(2.4e7 * w), loanOp = Math.round(9.5e6 * w), credOp = Math.round(6.2e6 * w), taxOp = Math.round(4.5e5 * w);
  const fixedOp = Math.round(1.6e7 * w), invOp = Math.round(2.5e6 * w), debtOp = Math.round(9.8e6 * w), cashOp = Math.round(1.4e6 * w), bankOp = Math.round(5.4e6 * w);
  const advOp = (capOp + loanOp + credOp + taxOp) - (fixedOp + invOp + debtOp + cashOp + bankOp + opStk);

  const rows = [];
  const mk = (ledger, parent, grp, opening, dr, cr) => {
    const closing = Math.round((opening + cr - dr) * 100) / 100;
    rows.push({ ledger, parent, grp, opening: Math.round(opening * 100) / 100, dr: Math.round(dr * 100) / 100, cr: Math.round(cr * 100) / 100, closing, n: 12 });
  };
  /* P&L ledgers (opening 0 for period statement) */
  mk("Local Sales", "Sales Accounts", "Sales Accounts", 0, Math.round(s * 0.02), Math.round(s * 1.02));
  if (di > 0) mk("Scrap & Misc Income", "Direct Incomes", "Direct Incomes", 0, 0, di);
  if (ii > 0) mk("Bank Interest Received", "Indirect Incomes", "Indirect Incomes", 0, 0, ii);
  mk("Local & Raw Material Purchase", "Purchase Accounts", "Purchase Accounts", 0, Math.round(pur * 1.01), Math.round(pur * 0.01));
  mk("Factory Wages & Carriage", "Direct Expenses", "Direct Expenses", 0, de, 0);
  mk("Salary & Office Expenses", "Indirect Expenses", "Indirect Expenses", 0, ie, 0);

  /* Balance Sheet movements: keep double-entry balanced (sum(dr) === sum(cr)) */
  const cashRec = Math.round(s * 0.92 + di + ii), cashPay = Math.round(pur * 0.88 + de + ie + 6e5);
  const bankRec = Math.round(cashRec * 0.72), bankPay = Math.round(cashPay * 0.75);
  const handRec = cashRec - bankRec, handPay = cashPay - bankPay;
  const debtDr = s, debtCr = Math.round(s * 0.92);
  const credDr = Math.round(pur * 0.88), credCr = pur;
  const fixedDr = 350000, loanDr = 250000;
  /* Compute exact balancing adjustment in Bank Accounts so total period Dr === total period Cr */
  mk("Owner Capital A/c", "Capital Account", "Capital Account", capOp, 0, 0);
  mk("Term Loan — Bank", "Secured Loans", "Loans (Liability)", loanOp, loanDr, 0);
  mk("Trade Suppliers", "Sundry Creditors", "Current Liabilities", credOp, credDr, credCr);
  mk("VAT & Tax Payable", "Duties & Taxes", "Current Liabilities", taxOp, 0, 0);
  mk("Plant, Machinery & Vehicles", "Fixed Assets", "Fixed Assets", -fixedOp, fixedDr, 0);
  mk("Fixed Deposit / Investments", "Investments", "Investments", -invOp, 0, 0);
  mk("Stock-in-Hand", "Stock-in-Hand", "Current Assets", -opStk, 0, 0);
  mk("Trade Customers", "Sundry Debtors", "Current Assets", -debtOp, debtDr, debtCr);
  mk("Advances & Deposits", "Loans & Advances (Asset)", "Current Assets", -advOp, 0, 0);
  mk("Petty Cash", "Cash-in-Hand", "Current Assets", -cashOp, handRec, handPay);
  const curDr = rows.reduce((a, r) => a + r.dr, 0) + bankRec;
  const curCr = rows.reduce((a, r) => a + r.cr, 0) + bankPay;
  const balBankPay = bankPay + (curDr - curCr);
  mk("Main Operating Bank A/c", "Bank Accounts", "Current Assets", -bankOp, bankRec, Math.max(0, balBankPay));
  if (balBankPay < 0) rows[rows.length - 1].dr += -balBankPay;
  rows[rows.length - 1].closing = Math.round((rows[rows.length - 1].opening + rows[rows.length - 1].cr - rows[rows.length - 1].dr) * 100) / 100;

  return { company: c ? c.company : company, from, to, first_vdate: c ? c.first_vdate : "2023-01-01", last_vdate: c ? c.last_vdate : to, synced_at: new Date().toISOString(), tree: true, opening_known: true, rows };
}

/* ---------- Shared UI helpers for the 4 reporting pages ---------- */
function brPrefs() { try { return JSON.parse(localStorage.getItem(BR_KEY) || "{}") || {}; } catch { return {}; } }
function brSave(o) { try { localStorage.setItem(BR_KEY, JSON.stringify({ ...brPrefs(), ...o })); } catch { } }
function brPeriods(t) {
  const ty = +t.slice(0, 4), tm = +t.slice(5, 7), pm = tm === 1 ? [ty - 1, 12] : [ty, tm - 1];
  const q0 = Math.floor((tm - 1) / 3) * 3 + 1;
  return {
    pm: [`${pm[0]}-${plP2(pm[1])}-01`, plLast(pm[0], pm[1])],
    m: [`${ty}-${plP2(tm)}-01`, t],
    q: [`${ty}-${plP2(q0)}-01`, t],
    ytd: [`${ty}-01-01`, t],
    ly: [`${ty - 1}-01-01`, `${ty - 1}-12-31`]
  };
}
const brQL = () => ({ pm: bi("গত মাস", "Last month"), m: bi("এই মাস", "This month"), q: bi("এই কোয়ার্টার", "This quarter"), ytd: bi("বছর শুরু থেকে", "Year to date"), ly: bi("গত বছর", "Last year") });
const brMoney = n => n == null || isNaN(n) ? "—" : (n < 0 ? "−" : "") + money0(Math.abs(n));
const brTk = n => n == null || isNaN(n) ? "—" : "৳ " + plS(n);
const brDays = (a, b) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1);

async function brLoadData(coIdx, from, to) {
  const plReq = DEMO
    ? Promise.resolve({ data: plDemo(from, to, null, null) })
    : tallyCached(`gpl:${from}:${to}:null:null`, () => sb.rpc("group_pl", { p_from: from, p_to: to, p_cmp_from: null, p_cmp_to: null })).catch(error => ({ error }));
  const coListReq = DEMO
    ? Promise.resolve({ data: { companies: plDemo(from, to).companies.map(c => ({ company: c.company })) } })
    : ptRpc("tally_ledger_balances", { p_company: null, p_from: null, p_to: null }, () => ({ companies: [] }));
  const [plR, coR] = await Promise.all([plReq, coListReq]);
  const plData = plR && !plR.error ? plR.data : null;
  const coNames = (coR && !coR.error && coR.data?.companies || []).map(x => x.company);
  if (coIdx === "all") return { plData, lbData: null, companyName: null, coRow: null, error: plR?.error || null };

  const re = GRP_CO[+coIdx]?.[0];
  const tallyName = coNames.find(n => re && re.test(n)) || (plData?.companies || []).find(c => re && re.test(c.company))?.company || null;
  if (!tallyName) return { plData, lbData: null, companyName: null, coRow: null, notInTally: true };

  const lbR = DEMO
    ? { data: brDemoBalances(tallyName, from, to) }
    : await ptRpc("tally_ledger_balances", { p_company: tallyName, p_from: from, p_to: to }, () => brDemoBalances(tallyName, from, to));
  const plCo = (plData?.companies || []).find(c => c.company === tallyName) || (plData?.companies || []).find(c => re && re.test(c.company));
  return { plData, plCo, lbData: lbR && !lbR.error ? lbR.data : null, companyName: tallyName, error: lbR?.error || null };
}

/* Shared filter bar builder */
function brBarHtml(id, F, t, opts = {}) {
  const QL = brQL();
  return `<div class="card noprint pl-cmd br-cmd">
    <div class="pl-cmd-top">
      <div class="seg mini-seg pl-q" role="group" aria-label="${bi("দ্রুত সময়", "Quick period")}">${Object.entries(QL).map(([k, l]) => `<button type="button" class="chip${F.q === k ? " on" : ""}" data-q="${k}" aria-pressed="${F.q === k}">${l}</button>`).join("")}</div>
      ${opts.tabs || ""}
    </div>
    <div class="br-flt">
      <div class="pl-fco"><label class="f" for="${id}-co">${bi("কোম্পানি", "Company")}</label><select class="in" id="${id}-co">${opts.allowAll ? `<option value="all"${F.co === "all" ? " selected" : ""}>${bi("সব কোম্পানি (Combined)", "All companies (combined)")}</option>` : ""}${grpOpts(F.co)}</select></div>
      <div><label class="f" for="${id}-fr">${bi("থেকে", "From")}</label><input class="in" type="date" id="${id}-fr" value="${F.from}" max="${t}"></div>
      <div><label class="f" for="${id}-to">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="${id}-to" value="${F.to}" max="${t}"></div>
      ${opts.extra || ""}
    </div>
    <div class="pl-sum" id="${id}-sum" aria-live="polite"></div>
  </div>`;
}

function brBindBar(v, id, F, t, reload) {
  const Q = brPeriods(t);
  $$("[data-q]", v).forEach(b => b.onclick = () => {
    F.q = b.dataset.q; [F.from, F.to] = Q[F.q];
    $("#" + id + "-fr", v).value = F.from; $("#" + id + "-to", v).value = F.to;
    $$("[data-q]", v).forEach(x => { x.classList.toggle("on", x.dataset.q === F.q); x.setAttribute("aria-pressed", x.dataset.q === F.q); });
    brSave({ q: F.q, from: F.from, to: F.to, co: F.co }); reload();
  });
  const onDate = () => {
    const a = $("#" + id + "-fr", v).value, b = $("#" + id + "-to", v).value;
    if (!a || !b) return;
    if (a > b) return toast(bi("শুরুর তারিখ শেষের তারিখের পরে", "Start date is after end date"), "err");
    F.q = ""; F.from = a; F.to = b;
    $$("[data-q]", v).forEach(x => { x.classList.remove("on"); x.setAttribute("aria-pressed", "false"); });
    brSave({ q: "", from: a, to: b }); reload();
  };
  $("#" + id + "-fr", v).onchange = onDate;
  $("#" + id + "-to", v).onchange = onDate;
  $("#" + id + "-co", v).onchange = e => { F.co = e.target.value; brSave({ co: F.co }); reload(); };
}

function brInitState(t, allowAll) {
  const Q = brPeriods(t), P = brPrefs();
  let F = { q: P.q && Q[P.q] ? P.q : "ytd", from: P.from || Q.ytd[0], to: P.to || Q.ytd[1], co: P.co != null ? String(P.co) : "1" };
  if (F.q && Q[F.q]) [F.from, F.to] = Q[F.q];
  if (F.co === "all" && !allowAll) F.co = "1";
  if (F.co !== "all" && !grpSeen(+F.co)) F.co = "1";
  return F;
}

function brErrBox(res, coLabel) {
  if (res.notInTally) return `<div class="card"><div class="empty">${bi(`${esc(coLabel)}-এর Tally ledger data এখনো app-এ আসেনি।`, `Tally ledger data for ${esc(coLabel)} is not in the app yet.`)}</div></div>`;
  const miss = res.error && ptMissing(res.error);
  return `<div class="card"><div class="empty">${miss ? bi("Ledger ব্যালেন্স ফাংশন এখনো চালু হয়নি (SQL বাকি: schema_tally_ledger_balances.sql)।", "Ledger balances function is not installed yet (SQL pending: schema_tally_ledger_balances.sql).") : bi("তথ্য আনা যায়নি। Internet দেখে আবার চেষ্টা করুন।", "Could not load data. Check your connection and try again.")}</div></div>`;
}

function brSummaryPills(F, lb, extra = "") {
  const name = F.co === "all" ? bi("সব কোম্পানি (Combined)", "All companies (combined)") : (GRP_CO[+F.co]?.[1] || "");
  return `<span class="pl-pill pri">${ico("cal")} ${dmy(F.from)} – ${dmy(F.to)}</span>
    <span class="pl-pill">${ico("grid")} ${esc(name)}</span>
    ${lb?.last_vdate ? `<span class="pl-pill ${lb.last_vdate < F.to ? "am" : "gr"}">${ico("refresh")} Tally ${dmy(lb.last_vdate)}</span>` : ""}
    ${lb && !lb.opening_known ? `<span class="pl-pill am">${ico("info")} ${bi("Opening balance অসম্পূর্ণ", "Opening balances incomplete")}</span>` : ""}
    ${extra}`;
}

/* Keyboard support for tablists (ArrowLeft/ArrowRight/Home/End) */
function brBindTabs(root, onSelect) {
  const tabs = $$('[role="tab"]', root);
  tabs.forEach((tab, idx) => {
    tab.onclick = () => onSelect(tab.dataset.tab);
    tab.onkeydown = e => {
      let next = null;
      if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;
      if (next !== null) { e.preventDefault(); tabs[next].focus(); onSelect(tabs[next].dataset.tab); }
    };
  });
}

/* ==========================================================================
   PAGE 1: TRIAL BALANCE (#/tbal)
   ========================================================================== */
async function vTbal(v) {
  const t = today(), F = brInitState(t, false);
  let mode = "grp", q = "", showZero = false, openG = new Set(), openS = new Set(), D = null, seq = 0;
  const tabs = `<div class="pl-seg" role="tablist" aria-label="${bi("দেখার ধরন", "View")}">
    <button type="button" role="tab" data-tab="grp" aria-selected="true">${ico("grid")} ${bi("গ্রুপ অনুযায়ী", "By group")}</button>
    <button type="button" role="tab" data-tab="flat" aria-selected="false">${ico("list")} ${bi("সব লেজার", "All ledgers")}</button>
  </div>`;
  const extra = `<div class="br-q"><label class="f" for="tb-q">${bi("খুঁজুন", "Search")}</label><input class="in" id="tb-q" type="search" autocomplete="off" placeholder="${bi("লেজার বা গ্রুপের নাম…", "Ledger or group name…")}"></div>`;
  v.innerHTML = head(bi("ট্রায়াল ব্যালেন্স", "Trial Balance"), `<button class="btn" id="tb-xl">${ico("dl")} Excel</button><button class="btn" id="tb-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn pri" id="tb-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`)
    + brBarHtml("tb", F, t, { tabs, extra })
    + `<div id="tb-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;

  const out = $("#tb-out", v), sumEl = $("#tb-sum", v);
  const coLabel = () => GRP_CO[+F.co]?.[1] || "";

  const draw = () => {
    if (!D) return;
    const tb = D.tb, T = tb.totals, ql = q.trim().toLowerCase();
    sumEl.innerHTML = brSummaryPills(F, D.lbData, `<span class="pl-pill ${T.balanced ? "gr" : "am"}">${ico(T.balanced ? "check" : "info")} ${T.balanced ? bi("মিলেছে (Balanced)", "Balanced") : `${bi("পার্থক্য", "Diff")} ৳ ${plS(Math.abs(T.diffClose))}`}</span>`);
    const kpis = `<div class="pl-kpi br-kpi4">${[
      plTile({ cls: "s", ic: "ledger", lab: bi("মোট লেজার", "Total ledgers"), labT: bi("মোট লেজার", "Total ledgers"), val: String(T.count), sub: `${tb.groups.length} ${bi("টি প্রাইমারি গ্রুপ", "primary groups")}` }),
      plTile({ cls: "e", ic: "trend", lab: bi("মোট ডেবিট (Dr)", "Total Debit (Dr)"), labT: bi("মোট ডেবিট (Dr)", "Total Debit (Dr)"), val: brTk(T.dr), sub: `${bi("ক্লোজিং Dr", "Closing Dr")} ${brTk(T.closeDr)}` }),
      plTile({ cls: "g", ic: "coins", lab: bi("মোট ক্রেডিট (Cr)", "Total Credit (Cr)"), labT: bi("মোট ক্রেডিট (Cr)", "Total Credit (Cr)"), val: brTk(T.cr), sub: `${bi("ক্লোজিং Cr", "Closing Cr")} ${brTk(T.closeCr)}` }),
      plTile({ cls: T.balanced ? "n" : "p neg", ic: T.balanced ? "check" : "alert", lab: bi("ক্লোজিং ব্যালেন্স চেক", "Closing check"), labT: bi("ক্লোজিং ব্যালেন্স চেক", "Closing check"), val: T.balanced ? bi("সমান", "Balanced") : brTk(Math.abs(T.diffClose)), sub: T.balanced ? bi("Dr ও Cr হুবহু সমান", "Dr equals Cr") : bi("Opening ব্যালেন্সে অমিল", "Opening difference") })
    ].join("")}</div>`;

    const hasVal = r => showZero || Math.abs(r.opening) >= 0.5 || r.dr >= 0.5 || r.cr >= 0.5 || Math.abs(r.closing) >= 0.5;
    let body = "";
    if (mode === "grp") {
      tb.groups.forEach((g, gi) => {
        const gMatch = !ql || g.name.toLowerCase().includes(ql) || g.subs.some(s => s.name.toLowerCase().includes(ql) || s.ledgers.some(l => l.ledger.toLowerCase().includes(ql)));
        if (!gMatch) return;
        const gKey = "g:" + gi, gOn = openG.has(gKey) || !!ql;
        body += `<tr class="br-grp"><th scope="row"><button type="button" class="pl-x" data-g="${gKey}" aria-expanded="${gOn}"><span class="pl-ch">${ico("chev")}</span><span>${esc(g.name)}</span> <small class="mut">(${g.count})</small></button></th>
          <td class="r num">${ptBalH(g.opening)}</td><td class="r num">${drH(brMoney(g.dr))}</td><td class="r num">${crH(brMoney(g.cr))}</td><td class="r num">${ptBalH(g.closing)}</td></tr>`;
        if (gOn) {
          g.subs.forEach((s, si) => {
            const ls = s.ledgers.filter(l => hasVal(l) && (!ql || l.ledger.toLowerCase().includes(ql) || s.name.toLowerCase().includes(ql) || g.name.toLowerCase().includes(ql)));
            if (!ls.length) return;
            const sKey = `s:${gi}:${si}`, sOn = openS.has(sKey) || !!ql;
            body += `<tr class="pl-dd l1" style="--lv:1"><th scope="row"><button type="button" class="pl-x" data-s="${sKey}" aria-expanded="${sOn}"><span class="pl-ch">${ico("chev")}</span><span>${esc(s.name)}</span> <small class="mut">(${ls.length})</small></button></th>
              <td class="r num">${ptBalH(s.opening)}</td><td class="r num">${drH(brMoney(s.dr))}</td><td class="r num">${crH(brMoney(s.cr))}</td><td class="r num">${ptBalH(s.closing)}</td></tr>`;
            if (sOn) {
              ls.forEach(l => {
                body += `<tr class="pl-dd l2" style="--lv:2"><th scope="row"><button type="button" class="td-link br-led" data-led="${esc(l.ledger)}">${esc(l.ledger)}</button></th>
                  <td class="r num">${ptBalH(l.opening)}</td><td class="r num">${l.dr >= 0.5 ? drH(brMoney(l.dr)) : "—"}</td><td class="r num">${l.cr >= 0.5 ? crH(brMoney(l.cr)) : "—"}</td><td class="r num">${ptBalH(l.closing)}</td></tr>`;
              });
            }
          });
        }
      });
    } else {
      const flat = (D.lbData.rows || []).filter(r => hasVal(r) && (!ql || r.ledger.toLowerCase().includes(ql) || (r.parent || "").toLowerCase().includes(ql) || (r.grp || "").toLowerCase().includes(ql)));
      body = flat.slice(0, 400).map(l => `<tr><th scope="row"><button type="button" class="td-link br-led" data-led="${esc(l.ledger)}">${esc(l.ledger)}</button><small class="pl-sub mut">${esc(l.parent || l.grp || "")}</small></th>
        <td class="r num">${ptBalH(l.opening)}</td><td class="r num">${l.dr >= 0.5 ? drH(brMoney(l.dr)) : "—"}</td><td class="r num">${l.cr >= 0.5 ? crH(brMoney(l.cr)) : "—"}</td><td class="r num">${ptBalH(l.closing)}</td></tr>`).join("");
      if (flat.length > 400) body += `<tr class="pl-dm"><th scope="row" colspan="5">${bi(`আরও ${flat.length - 400}টি লেজার আছে — খুঁজুন বা Excel ডাউনলোড করুন।`, `${flat.length - 400} more ledgers — use search or export Excel.`)}</th></tr>`;
    }

    out.innerHTML = kpis + `<div class="card pl-card">
      <div class="ch ch-in"><h3>${ico("table")} ${bi("ট্রায়াল ব্যালেন্স", "Trial Balance")} · ${esc(coLabel())}</h3>
        <div class="sp"></div>
        <label class="pt-tg"><input type="checkbox" id="tb-z" ${showZero ? "checked" : ""}> ${bi("শূন্য লেজারও", "Zero ledgers")}</label>
        ${mode === "grp" ? `<button type="button" class="btn sm" id="tb-ex">${openG.size ? bi("সব বন্ধ", "Collapse all") : bi("সব খুলুন", "Expand all")}</button>` : ""}
      </div>
      <div class="rep-scroll pl-wide" tabindex="0" role="region" aria-label="${bi("ট্রায়াল ব্যালেন্স টেবিল", "Trial Balance table")}">
        <table class="pl-t"><thead><tr>
          <th scope="col">${bi("খাত / লেজার", "Particulars")}</th>
          <th scope="col" class="r">${bi("ওপেনিং", "Opening")}</th>
          <th scope="col" class="r">${bi("ডেবিট (Dr)", "Debit (Dr)")}</th>
          <th scope="col" class="r">${bi("ক্রেডিট (Cr)", "Credit (Cr)")}</th>
          <th scope="col" class="r">${bi("ক্লোজিং", "Closing")}</th>
        </tr></thead>
        <tbody>${body || `<tr><td colspan="5" class="mut">${bi("কিছু পাওয়া যায়নি", "Nothing found")}</td></tr>`}
          <tr class="pl-tot"><th scope="row">${bi("মোট (Grand Total)", "Grand Total")}</th>
            <td class="r num">${drH(brMoney(T.openDr))} Dr / ${crH(brMoney(T.openCr))} Cr</td>
            <td class="r num">${drH(brMoney(T.dr))}</td>
            <td class="r num">${crH(brMoney(T.cr))}</td>
            <td class="r num">${drH(brMoney(T.closeDr))} Dr / ${crH(brMoney(T.closeCr))} Cr</td></tr>
        </tbody></table>
      </div>
      <div class="pl-notes mut sm"><p>${bi("যেকোনো লেজারে চাপ দিলে তার ভাউচার খাতা খুলবে। ডেবিট লাল (Dr), ক্রেডিট সবুজ (Cr)। Tally mirror থেকে; বাতিল ও non-accounting ভাউচার বাদ।", "Tap any ledger to open its voucher register. Debit is red (Dr), credit is green (Cr). From the Tally mirror; cancelled and non-accounting vouchers excluded.")}</p></div>
    </div>`;
    $("#tb-z", out).onchange = e => { showZero = e.target.checked; draw(); };
    if ($("#tb-ex", out)) $("#tb-ex", out).onclick = () => { if (openG.size) { openG.clear(); openS.clear(); } else tb.groups.forEach((_, i) => openG.add("g:" + i)); draw(); };
    $$("[data-g]", out).forEach(b => b.onclick = () => { const k = b.dataset.g; openG.has(k) ? openG.delete(k) : openG.add(k); draw(); });
    $$("[data-s]", out).forEach(b => b.onclick = () => { const k = b.dataset.s; openS.has(k) ? openS.delete(k) : openS.add(k); draw(); });
    $$("[data-led]", out).forEach(b => b.onclick = () => { const row = (D.lbData.rows || []).find(r => r.ledger === b.dataset.led); if (row) ptLedgerModal(D.companyName, row, F.from, F.to); });
  };

  const load = async () => {
    const my = ++seq; D = null; out.innerHTML = `<div class="card"><div class="skel" style="height:320px"></div></div>`;
    const res = await brLoadData(F.co, F.from, F.to);
    if (my !== seq || !out.isConnected) return;
    if (!res.lbData) { sumEl.innerHTML = brSummaryPills(F, null); out.innerHTML = brErrBox(res, coLabel()); return; }
    D = { ...res, tb: brTrialBalance(res.lbData.rows) };
    draw();
  };

  brBindBar(v, "tb", F, t, load);
  brBindTabs(v, k => { mode = k; $$('[role="tab"]', v).forEach(x => x.setAttribute("aria-selected", x.dataset.tab === k)); draw(); });
  $("#tb-q", v).oninput = e => { q = e.target.value; draw(); };

  const fname = () => `Trial_Balance_${coLabel().replace(/[^A-Za-z0-9]+/g, "_")}_${F.from}_${F.to}`;
  const sheet = () => {
    const T = D.tb.totals, rows = D.tb.groups.map(g => `<tr><td><b>${esc(g.name)}</b></td><td class="r">${ptBal(g.opening)}</td><td class="r">${brMoney(g.dr)}</td><td class="r">${brMoney(g.cr)}</td><td class="r">${ptBal(g.closing)}</td></tr>`).join("")
      + `<tr class="tot"><td>${bi("মোট", "Total")}</td><td class="r">${brMoney(T.openDr)} Dr / ${brMoney(T.openCr)} Cr</td><td class="r">${brMoney(T.dr)}</td><td class="r">${brMoney(T.cr)}</td><td class="r">${brMoney(T.closeDr)} Dr / ${brMoney(T.closeCr)} Cr</td></tr>`;
    const kpi = repKpi([[bi("লেজার", "Ledgers"), String(T.count), "k1"], [bi("মোট ডেবিট", "Total Debit"), brTk(T.dr), "k2"], [bi("মোট ক্রেডিট", "Total Credit"), brTk(T.cr), "k3"], [bi("অবস্থা", "Check"), T.balanced ? "Balanced" : brTk(Math.abs(T.diffClose))]]);
    return repSheet("tb-sheet", `${bi("ট্রায়াল ব্যালেন্স", "Trial Balance")} · ${esc(coLabel())}`, F.from, F.to, kpi, repOne(repBox(bi("গ্রুপ অনুযায়ী সারসংক্ষেপ", "Group Summary"), [bi("খাত", "Particulars"), bi("ওপেনিং", "Opening"), "Debit", "Credit", bi("ক্লোজিং", "Closing")], rows)), bi("Tally mirror থেকে তৈরি।", "Generated from the Tally mirror."));
  };
  $("#tb-pr", v).onclick = () => D ? printSheet(sheet(), fname()) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#tb-sh", v).onclick = () => D ? ptShareSheet(sheet(), fname(), `${coLabel()} · Trial Balance (${dmy(F.from)}–${dmy(F.to)})`) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#tb-xl", v).onclick = () => {
    if (!D) return toast(bi("ডাটা নেই", "No data"), "err");
    const s1 = [["Primary Group", "Opening", "Debit", "Credit", "Closing"], ...D.tb.groups.map(g => [g.name, Math.round(g.opening), Math.round(g.dr), Math.round(g.cr), Math.round(g.closing)])];
    const s2 = [["Ledger", "Sub-Group", "Primary Group", "Opening", "Debit", "Credit", "Closing"], ...(D.lbData.rows || []).map(r => [r.ledger, r.parent || "", r.grp || "", Math.round(r.opening || 0), Math.round(r.dr || 0), Math.round(r.cr || 0), Math.round(r.closing || 0)])];
    exportXlsx({ Summary: s1, Ledgers: s2 }, fname() + ".xlsx");
  };
  load();
  return () => { seq++; };
}

/* ==========================================================================
   PAGE 2: BALANCE SHEET (#/bsheet)
   ========================================================================== */
async function vBsheet(v) {
  const t = today(), F = brInitState(t, false);
  let open = new Set(), D = null, seq = 0;
  v.innerHTML = head(bi("ব্যালেন্স শিট", "Balance Sheet"), `<button class="btn" id="bsh-xl">${ico("dl")} Excel</button><button class="btn" id="bsh-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn pri" id="bsh-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`)
    + brBarHtml("bsh", F, t)
    + `<div id="bsh-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;

  const out = $("#bsh-out", v), sumEl = $("#bsh-sum", v);
  const coLabel = () => GRP_CO[+F.co]?.[1] || "";

  const draw = () => {
    if (!D) return;
    const bs = D.bs, T = bs.totals;
    sumEl.innerHTML = brSummaryPills(F, D.lbData, `<span class="pl-pill ${T.stockUsed ? "gr" : "am"}">${ico(T.stockUsed ? "check" : "ivbox")} ${T.stockUsed ? bi("Closing stock সহ", "Includes closing stock") : bi("Closing stock বাকি", "Closing stock pending")}</span>`);
    const kpis = `<div class="pl-kpi br-kpi4">${[
      plTile({ cls: "s", ic: "bank", lab: bi("মোট সম্পদ (Assets)", "Total Assets"), labT: bi("মোট সম্পদ (Assets)", "Total Assets"), val: brTk(T.totalAssets), sub: `${bi("চলতি সম্পদ", "Current")} ${brTk(T.currAssets)}` }),
      plTile({ cls: "p", ic: "list", lab: bi("মোট দায় ও মূলধন", "Liabilities & Equity"), labT: bi("মোট দায় ও মূলধন", "Liabilities & Equity"), val: brTk(T.totalLiab), sub: `${bi("মূলধন + লাভ", "Equity")} ${brTk(T.equity)}` }),
      plTile({ cls: T.workingCapital < 0 ? "e neg" : "g", ic: "wallet", lab: bi("ওয়ার্কিং ক্যাপিটাল", "Working Capital"), labT: bi("ওয়ার্কিং ক্যাপিটাল", "Working Capital"), val: brTk(T.workingCapital), sub: bi("চলতি সম্পদ − চলতি দায়", "Current Assets − Liabilities") }),
      plTile({ cls: T.netProfit < 0 ? "n neg" : "n", ic: "trend", lab: T.netProfit < 0 ? bi("নিট ক্ষতি (P&L)", "Net Loss (P&L)") : bi("নিট লাভ (P&L)", "Net Profit (P&L)"), labT: bi("নিট লাভ / ক্ষতি", "Net Profit / Loss"), val: brTk(T.netProfit), sub: T.stockUsed ? bi("Closing stock সহ", "With closing stock") : bi("Stock adjustment ছাড়া", "Before stock") })
    ].join("")}</div>`;

    const sideTable = (title, ic, list, total, sideKey) => {
      const rowsHtml = list.map(sec => {
        const k = `${sideKey}:${sec.key}`, isOpen = open.has(k), hasSubs = sec.subs && sec.subs.length > 0;
        let h = `<tr class="br-grp"><th scope="row">${hasSubs ? `<button type="button" class="pl-x" data-bex="${k}" aria-expanded="${isOpen}"><span class="pl-ch">${ico("chev")}</span><span>${esc(sec.label)}</span></button>` : esc(sec.label)}</th><td class="r num">${brMoney(sec.amount)}</td></tr>`;
        if (isOpen && hasSubs) {
          sec.subs.forEach(s => {
            h += `<tr class="pl-dd l1" style="--lv:1"><th scope="row">${esc(s.name)} <small class="mut">(${s.ledgers.length})</small></th><td class="r num">${brMoney(s.amount)}</td></tr>`;
            s.ledgers.filter(l => Math.abs(l.amount) >= 0.5).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 15).forEach(l => {
              h += `<tr class="pl-dd l2" style="--lv:2"><th scope="row">${l.synthetic ? `<span class="mut">${esc(l.ledger)}</span>` : `<button type="button" class="td-link br-led" data-led="${esc(l.ledger)}">${esc(l.ledger)}</button>`}</th><td class="r num">${brMoney(l.amount)}</td></tr>`;
            });
          });
        }
        return h;
      }).join("");
      return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico(ic)} ${title}</h3><span class="mut sm">${dmy(F.to)}</span></div>
        <div class="rep-scroll" tabindex="0" role="region" aria-label="${esc(title)}"><table class="pl-t"><thead><tr><th scope="col">${bi("খাত", "Particulars")}</th><th scope="col" class="r">${bi("টাকা (৳)", "Amount (৳)")}</th></tr></thead>
        <tbody>${rowsHtml}<tr class="pl-tot"><th scope="row">${bi("মোট", "Total")}</th><td class="r num">${brMoney(total)}</td></tr></tbody></table></div></div>`;
    };

    const notes = [];
    if (!T.stockUsed) notes.push(bi("এই তারিখের Closing stock Tally Bridge থেকে আসেনি, তাই Stock-in-Hand ও Profit & Loss A/c শুধু লেজার ব্যালেন্স দেখাচ্ছে।", "Closing stock for this date is not in Tally Bridge yet, so Stock-in-Hand and Profit & Loss A/c show ledger balances only."));
    if (!T.balanced) notes.push(bi(`Opening ব্যালেন্সে ৳ ${plS(Math.abs(T.diffOpening))} অমিল আছে (Tally-র মতো 'Diff. in Opening Balances' লাইনে দেখানো হয়েছে)।`, `Difference in opening balances of ৳ ${plS(Math.abs(T.diffOpening))} (shown as 'Diff. in Opening Balances', matching Tally).`));
    notes.push(bi("প্রতিটি মূল গ্রুপে চাপ দিলে সাব-গ্রুপ ও লেজার দেখা যায়; লেজারে চাপ দিলে ভাউচার খাতা খোলে।", "Tap any primary group to inspect sub-groups and ledgers; tap a ledger to open its voucher book."));

    out.innerHTML = kpis
      + `<div class="pl-two mis-row br-bs">${sideTable(bi("দায় ও মূলধন (Liabilities)", "Liabilities & Capital"), "list", bs.liab, T.totalLiab, "l")}${sideTable(bi("সম্পদ (Assets)", "Assets"), "bank", bs.assets, T.totalAssets, "a")}</div>`
      + `<div class="card pl-card"><div class="pl-notes mut sm">${notes.map(n => `<p>${n}</p>`).join("")}</div></div>`;

    $$("[data-bex]", out).forEach(b => b.onclick = () => { const k = b.dataset.bex; open.has(k) ? open.delete(k) : open.add(k); draw(); });
    $$("[data-led]", out).forEach(b => b.onclick = () => { const row = (D.lbData.rows || []).find(r => r.ledger === b.dataset.led); if (row) ptLedgerModal(D.companyName, row, F.from, F.to); });
  };

  const load = async () => {
    const my = ++seq; D = null; out.innerHTML = `<div class="card"><div class="skel" style="height:320px"></div></div>`;
    const res = await brLoadData(F.co, F.from, F.to);
    if (my !== seq || !out.isConnected) return;
    if (!res.lbData) { sumEl.innerHTML = brSummaryPills(F, null); out.innerHTML = brErrBox(res, coLabel()); return; }
    const stockClose = res.plCo?.cur?.close_stock ?? null;
    D = { ...res, bs: brBalanceSheet(res.lbData.rows, !!res.lbData.tree, stockClose) };
    draw();
  };

  brBindBar(v, "bsh", F, t, load);
  const fname = () => `Balance_Sheet_${coLabel().replace(/[^A-Za-z0-9]+/g, "_")}_${F.to}`;
  const sheet = () => {
    const bs = D.bs, T = bs.totals;
    const mkRows = (arr, tot) => arr.map(s => `<tr><td><b>${esc(s.label)}</b></td><td class="r">${brMoney(s.amount)}</td></tr>`).join("") + `<tr class="tot"><td>${bi("মোট", "Total")}</td><td class="r">${brMoney(tot)}</td></tr>`;
    const kpi = repKpi([[bi("মোট সম্পদ", "Total Assets"), brTk(T.totalAssets), "k1"], [bi("মূলধন ও লাভ", "Equity"), brTk(T.equity), "k3"], [bi("ওয়ার্কিং ক্যাপিটাল", "Working Capital"), brTk(T.workingCapital)], [bi("নিট লাভ", "Net Profit"), brTk(T.netProfit)]]);
    return repSheet("bsh-sheet", `${bi("ব্যালেন্স শিট", "Balance Sheet")} · ${esc(coLabel())}`, F.from, F.to, kpi,
      repOne(repBox(bi("দায় ও মূলধন (Liabilities)", "Liabilities & Capital"), [bi("খাত", "Particulars"), bi("টাকা", "Amount")], mkRows(bs.liab, T.totalLiab)))
      + repOne(repBox(bi("সম্পদ (Assets)", "Assets"), [bi("খাত", "Particulars"), bi("টাকা", "Amount")], mkRows(bs.assets, T.totalAssets))),
      T.stockUsed ? bi("Closing stock সহ। Tally mirror থেকে।", "Includes closing stock. From the Tally mirror.") : bi("Closing stock ছাড়া (লেজার ব্যালেন্স অনুযায়ী)।", "Before closing stock (ledger balances only)."));
  };
  $("#bsh-pr", v).onclick = () => D ? printSheet(sheet(), fname()) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#bsh-sh", v).onclick = () => D ? ptShareSheet(sheet(), fname(), `${coLabel()} · Balance Sheet (${dmy(F.to)})`) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#bsh-xl", v).onclick = () => {
    if (!D) return toast(bi("ডাটা নেই", "No data"), "err");
    exportXlsx({
      Liabilities: [["Group", "Amount"], ...D.bs.liab.map(s => [s.label, Math.round(s.amount)]), ["Total", Math.round(D.bs.totals.totalLiab)]],
      Assets: [["Group", "Amount"], ...D.bs.assets.map(s => [s.label, Math.round(s.amount)]), ["Total", Math.round(D.bs.totals.totalAssets)]]
    }, fname() + ".xlsx");
  };
  load();
  return () => { seq++; };
}

/* ==========================================================================
   PAGE 3: BALANCE FLOW — CASH FLOW & FUND FLOW (#/bflow)
   ========================================================================== */
async function vBflow(v) {
  const t = today(), F = brInitState(t, false);
  let tab = "cash", D = null, seq = 0;
  const tabs = `<div class="pl-seg" role="tablist" aria-label="${bi("ব্যালেন্স ফ্লো", "Balance Flow")}">
    <button type="button" role="tab" data-tab="cash" aria-selected="true">${ico("wallet")} ${bi("ক্যাশ ফ্লো", "Cash Flow")}</button>
    <button type="button" role="tab" data-tab="fund" aria-selected="false">${ico("trend")} ${bi("ফান্ড ফ্লো", "Fund Flow")}</button>
  </div>`;
  v.innerHTML = head(bi("ব্যালেন্স ফ্লো (ক্যাশ ও ফান্ড ফ্লো)", "Balance Flow (Cash & Fund Flow)"), `<button class="btn" id="bf-xl">${ico("dl")} Excel</button><button class="btn" id="bf-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn pri" id="bf-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`)
    + brBarHtml("bf", F, t, { tabs })
    + `<div id="bf-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;

  const out = $("#bf-out", v), sumEl = $("#bf-sum", v);
  const coLabel = () => GRP_CO[+F.co]?.[1] || "";

  const draw = () => {
    if (!D) return;
    const { cash, fund } = D.flow;
    sumEl.innerHTML = brSummaryPills(F, D.lbData, `<span class="pl-pill">${tab === "cash" ? bi("ক্যাশ ও ব্যাংক প্রবাহ", "Cash & bank flow") : bi("ওয়ার্কিং ক্যাপিটাল ও তহবিল প্রবাহ", "Working capital & fund flow")}</span>`);

    if (tab === "cash") {
      const kpis = `<div class="pl-kpi br-kpi4">${[
        plTile({ cls: "s", ic: "bank", lab: bi("শুরুর ক্যাশ ও ব্যাংক", "Opening Cash & Bank"), labT: bi("শুরুর ক্যাশ ও ব্যাংক", "Opening Cash & Bank"), val: brTk(cash.openCash), sub: dmy(F.from) }),
        plTile({ cls: "g", ic: "coins", lab: bi("মোট আগমন (Inflow)", "Total Inflow"), labT: bi("মোট আগমন (Inflow)", "Total Inflow"), val: brTk(cash.cashIn), sub: bi("ক্যাশ ও ব্যাংকে জমা", "Receipts to Cash & Bank") }),
        plTile({ cls: "e", ic: "wallet", lab: bi("মোট ব্যয় (Outflow)", "Total Outflow"), labT: bi("মোট ব্যয় (Outflow)", "Total Outflow"), val: brTk(cash.cashOut), sub: bi("ক্যাশ ও ব্যাংক থেকে প্রদান", "Payments from Cash & Bank") }),
        plTile({ cls: cash.netCash < 0 ? "n neg" : "n", ic: "pulse", lab: bi("শেষের ক্যাশ ও ব্যাংক", "Closing Cash & Bank"), labT: bi("শেষের ক্যাশ ও ব্যাংক", "Closing Cash & Bank"), val: brTk(cash.closeCash), sub: `${bi("নিট পরিবর্তন", "Net")} ${cash.netCash >= 0 ? "+" : ""}${brTk(cash.netCash)}` })
      ].join("")}</div>`;

      const chartCols = [
        { l: bi("শুরু", "Open"), v: cash.openCash, t: `${bi("শুরু", "Opening")}: ${brTk(cash.openCash)}` },
        { l: bi("আগমন", "Inflow"), v: cash.cashIn, t: `${bi("আগমন", "Inflow")}: ${brTk(cash.cashIn)}` },
        { l: bi("ব্যয়", "Outflow"), v: -cash.cashOut, t: `${bi("ব্যয়", "Outflow")}: ${brTk(cash.cashOut)}` },
        { l: bi("নিট", "Net"), v: cash.netCash, t: `${bi("নিট প্রবাহ", "Net flow")}: ${brTk(cash.netCash)}` },
        { l: bi("শেষ", "Close"), v: cash.closeCash, t: `${bi("শেষ", "Closing")}: ${brTk(cash.closeCash)}` }
      ];
      const P = cash.parts;
      const bridgeRows = [
        [bi("ব্যবসায়িক কার্যক্রম (Operating)", "Operating Activities"), cash.operating, true],
        [bi("সময়ের নিট লাভ / ক্ষতি", "Period Net Profit / Loss"), P.periodProfit],
        [bi("পার্টির বাকি (Debtors) পরিবর্তন", "Change in Sundry Debtors"), -P.dDebtors],
        [bi("স্টক (Stock) পরিবর্তন", "Change in Stock"), -P.dStock],
        [bi("সাপ্লায়ার বাকি (Creditors) পরিবর্তন", "Change in Sundry Creditors"), P.dCreditors],
        [bi("অন্যান্য চলতি সম্পদ/দায়", "Other Working Capital Changes"), P.dOtherCL - P.dOtherCA],
        [bi("বিনিয়োগ কার্যক্রম (Investing)", "Investing Activities"), cash.investing, true],
        [bi("স্থায়ী সম্পদ (Fixed Assets) ক্রয়/বিক্রয়", "Fixed Assets Movement"), -P.dFixed],
        [bi("বিনিয়োগ (Investments) পরিবর্তন", "Investments Movement"), -P.dInvest],
        [bi("অর্থায়ন কার্যক্রম (Financing)", "Financing Activities"), cash.financing, true],
        [bi("মূলধন ও রিজার্ভ পরিবর্তন", "Capital & Reserves Movement"), P.dCapital],
        [bi("লোন ও OD পরিবর্তন", "Loans & Bank OD Movement"), P.dLoans],
        ...(Math.abs(cash.otherFlow) >= 0.5 ? [[bi("ব্রাঞ্চ / সাসপেন্স ও অন্যান্য", "Branch / Suspense / Other"), cash.otherFlow, true]] : [])
      ];

      const ledRows = cash.ledgers.map(l => `<tr><th scope="row"><button type="button" class="td-link br-led" data-led="${esc(l.ledger)}">${esc(l.ledger)}</button><small class="pl-sub mut">${esc(l.parent || "")}</small></th>
        <td class="r num">${brMoney(l.openBal)}</td><td class="r num">${crH(brMoney(l.inflow))}</td><td class="r num">${drH(brMoney(l.outflow))}</td>
        <td class="r num ${l.net < 0 ? "pl-dn" : "pl-up"}">${l.net >= 0 ? "+" : ""}${brMoney(l.net)}</td><td class="r num"><b>${brMoney(l.closeBal)}</b></td></tr>`).join("");

      out.innerHTML = kpis
        + `<div class="pl-two mis-row">
            <div class="card pl-card"><div class="ch ch-in"><h3>${ico("list")} ${bi("ক্যাশ ফ্লো সারসংক্ষেপ (Indirect)", "Cash Flow Summary (Indirect)")}</h3></div>
              <div class="rep-scroll" tabindex="0" role="region" aria-label="${bi("ক্যাশ ফ্লো সারসংক্ষেপ", "Cash flow summary")}"><table class="pl-t"><thead><tr><th scope="col">${bi("কার্যক্রম", "Activity")}</th><th scope="col" class="r">${bi("টাকা (৳)", "Amount (৳)")}</th></tr></thead>
              <tbody>${bridgeRows.map(([l, x, sec]) => `<tr class="${sec ? "pl-sec" : ""}"><th scope="row">${sec ? `<span>${l}</span>` : l}</th><td class="r num ${!sec && x < 0 ? "pl-dn" : ""}">${brMoney(x)}</td></tr>`).join("")}
                <tr class="pl-tot"><th scope="row">${bi("নিট ক্যাশ ও ব্যাংক পরিবর্তন", "Net Change in Cash & Bank")}</th><td class="r num">${brMoney(cash.netCash)}</td></tr>
              </tbody></table></div>
            </div>
            <div class="card pl-card"><div class="ch ch-in"><h3>${ico("chart")} ${bi("ক্যাশ ও ব্যাংক প্রবাহ চিত্র", "Cash & Bank Flow Chart")}</h3><span class="mut sm">${esc(coLabel())}</span></div>
              ${barChart(chartCols, { lab: bi("ক্যাশ ফ্লো চার্ট", "Cash flow chart") })}
              <div class="pl-notes mut sm"><p>${bi("সরাসরি ক্যাশ ও ব্যাংক লেজারের ডেবিট (আগমন) ও ক্রেডিট (ব্যয়) এবং পরোক্ষ (Operating / Investing / Financing) দুই হিসাবই দেখানো হয়েছে।", "Shows both direct Cash & Bank receipts/payments and the indirect Operating, Investing & Financing bridge.")}</p></div>
            </div>
          </div>`
        + `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("bank")} ${bi("ক্যাশ ও ব্যাংক লেজার অনুযায়ী প্রবাহ", "Flow by Cash & Bank Ledger")}</h3><span class="mut sm">${cash.ledgers.length} ${bi("টি লেজার", "ledgers")}</span></div>
            <div class="rep-scroll pl-wide" tabindex="0" role="region" aria-label="${bi("ক্যাশ ও ব্যাংক লেজার টেবিল", "Cash & Bank ledger table")}"><table class="pl-t"><thead><tr>
              <th scope="col">${bi("লেজার", "Ledger")}</th><th scope="col" class="r">${bi("শুরু", "Opening")}</th><th scope="col" class="r">${bi("আগমন (Inflow)", "Inflow")}</th><th scope="col" class="r">${bi("ব্যয় (Outflow)", "Outflow")}</th><th scope="col" class="r">${bi("নিট", "Net")}</th><th scope="col" class="r">${bi("শেষ", "Closing")}</th>
            </tr></thead><tbody>${ledRows || `<tr><td colspan="6" class="mut">${bi("কোনো ক্যাশ বা ব্যাংক লেজার নেই", "No Cash or Bank ledgers")}</td></tr>`}
              <tr class="pl-tot"><th scope="row">${bi("মোট", "Total")}</th><td class="r num">${brMoney(cash.openCash)}</td><td class="r num">${brMoney(cash.cashIn)}</td><td class="r num">${brMoney(cash.cashOut)}</td><td class="r num">${brMoney(cash.netCash)}</td><td class="r num">${brMoney(cash.closeCash)}</td></tr>
            </tbody></table></div></div>`;
      $$("[data-led]", out).forEach(b => b.onclick = () => { const row = (D.lbData.rows || []).find(r => r.ledger === b.dataset.led); if (row) ptLedgerModal(D.companyName, row, F.from, F.to); });
    } else {
      const kpis = `<div class="pl-kpi br-kpi4">${[
        plTile({ cls: "s", ic: "wallet", lab: bi("শুরুর ওয়ার্কিং ক্যাপিটাল", "Opening Working Capital"), labT: bi("শুরুর ওয়ার্কিং ক্যাপিটাল", "Opening Working Capital"), val: brTk(fund.openWC), sub: dmy(F.from) }),
        plTile({ cls: "n", ic: "bank", lab: bi("শেষের ওয়ার্কিং ক্যাপিটাল", "Closing Working Capital"), labT: bi("শেষের ওয়ার্কিং ক্যাপিটাল", "Closing Working Capital"), val: brTk(fund.closeWC), sub: dmy(F.to) }),
        plTile({ cls: fund.netWCChange < 0 ? "e neg" : "g", ic: "trend", lab: bi("ওয়ার্কিং ক্যাপিটাল পরিবর্তন", "Working Capital Change"), labT: bi("ওয়ার্কিং ক্যাপিটাল পরিবর্তন", "Working Capital Change"), val: (fund.netWCChange >= 0 ? "+" : "") + brTk(fund.netWCChange), sub: fund.netWCChange >= 0 ? bi("তহবিল বেড়েছে", "Net increase") : bi("তহবিল কমেছে", "Net decrease") }),
        plTile({ cls: "p", ic: "coins", lab: bi("মোট তহবিল প্রবাহ", "Total Funds Flow"), labT: bi("মোট তহবিল প্রবাহ", "Total Funds Flow"), val: brTk(fund.totalSources), sub: bi("উৎস ও ব্যবহার সমান", "Sources equal Application") })
      ].join("")}</div>`;

      const saCard = (title, ic, rows, tot) => `<div class="card pl-card"><div class="ch ch-in"><h3>${ico(ic)} ${title}</h3></div>
        <div class="rep-scroll" tabindex="0" role="region" aria-label="${esc(title)}"><table class="pl-t"><thead><tr><th scope="col">${bi("খাত", "Particulars")}</th><th scope="col" class="r">${bi("টাকা (৳)", "Amount (৳)")}</th></tr></thead>
        <tbody>${rows.map(r => `<tr><th scope="row">${esc(r.label)}</th><td class="r num">${brMoney(r.amount)}</td></tr>`).join("") || `<tr><td colspan="2" class="mut">${bi("কোনো পরিবর্তন নেই", "No movement")}</td></tr>`}
          <tr class="pl-tot"><th scope="row">${bi("মোট", "Total")}</th><td class="r num">${brMoney(tot)}</td></tr></tbody></table></div></div>`;

      const wcHtml = fund.wcRows.map(r => `<tr><th scope="row">${esc(r.name)} <small class="mut">(${r.side === "ca" ? bi("চলতি সম্পদ", "Current Asset") : bi("চলতি দায়", "Current Liability")})</small></th>
        <td class="r num">${brMoney(r.open)}</td><td class="r num">${brMoney(r.close)}</td>
        <td class="r num ${r.effect < 0 ? "pl-dn" : r.effect > 0 ? "pl-up" : ""}">${r.effect >= 0 ? "+" : ""}${brMoney(r.effect)}</td></tr>`).join("");

      out.innerHTML = kpis
        + `<div class="pl-two mis-row">${saCard(bi("তহবিলের উৎস (Sources of Funds)", "Sources of Funds"), "coins", fund.sources, fund.totalSources)}${saCard(bi("তহবিলের ব্যবহার (Application of Funds)", "Application of Funds"), "wallet", fund.apps, fund.totalApps)}</div>`
        + `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("table")} ${bi("ওয়ার্কিং ক্যাপিটাল পরিবর্তনের বিবরণী", "Statement of Working Capital Changes")}</h3></div>
          <div class="rep-scroll pl-wide" tabindex="0" role="region" aria-label="${bi("ওয়ার্কিং ক্যাপিটাল বিবরণী", "Working capital schedule")}"><table class="pl-t"><thead><tr>
            <th scope="col">${bi("চলতি খাত", "Working Capital Head")}</th><th scope="col" class="r">${bi("শুরু", "Opening")}</th><th scope="col" class="r">${bi("শেষ", "Closing")}</th><th scope="col" class="r">${bi("ওয়ার্কিং ক্যাপিটালে প্রভাব", "Effect on WC")}</th>
          </tr></thead><tbody>${wcHtml}
            <tr class="pl-tot"><th scope="row">${bi("নিট ওয়ার্কিং ক্যাপিটাল (CA − CL)", "Net Working Capital (CA − CL)")}</th><td class="r num">${brMoney(fund.openWC)}</td><td class="r num">${brMoney(fund.closeWC)}</td><td class="r num">${fund.netWCChange >= 0 ? "+" : ""}${brMoney(fund.netWCChange)}</td></tr>
          </tbody></table></div></div>`;
    }
  };

  const load = async () => {
    const my = ++seq; D = null; out.innerHTML = `<div class="card"><div class="skel" style="height:320px"></div></div>`;
    const res = await brLoadData(F.co, F.from, F.to);
    if (my !== seq || !out.isConnected) return;
    if (!res.lbData) { sumEl.innerHTML = brSummaryPills(F, null); out.innerHTML = brErrBox(res, coLabel()); return; }
    const sOp = res.plCo?.cur?.open_stock ?? null, sCl = res.plCo?.cur?.close_stock ?? null;
    D = { ...res, flow: brBalanceFlow(res.lbData.rows, !!res.lbData.tree, sOp, sCl) };
    draw();
  };

  brBindBar(v, "bf", F, t, load);
  brBindTabs(v, k => { tab = k; $$('[role="tab"]', v).forEach(x => x.setAttribute("aria-selected", x.dataset.tab === k)); draw(); });
  const fname = () => `${tab === "cash" ? "Cash_Flow" : "Fund_Flow"}_${coLabel().replace(/[^A-Za-z0-9]+/g, "_")}_${F.from}_${F.to}`;
  const sheet = () => {
    const { cash, fund } = D.flow;
    if (tab === "cash") {
      const kpi = repKpi([[bi("শুরু", "Opening"), brTk(cash.openCash), "k1"], [bi("আগমন", "Inflow"), brTk(cash.cashIn), "k3"], [bi("ব্যয়", "Outflow"), brTk(cash.cashOut), "k2"], [bi("শেষ", "Closing"), brTk(cash.closeCash)]]);
      const rows = cash.ledgers.map(l => `<tr><td>${esc(l.ledger)}</td><td class="r">${brMoney(l.openBal)}</td><td class="r">${brMoney(l.inflow)}</td><td class="r">${brMoney(l.outflow)}</td><td class="r">${brMoney(l.closeBal)}</td></tr>`).join("");
      return repSheet("bf-sheet", `${bi("ক্যাশ ফ্লো", "Cash Flow")} · ${esc(coLabel())}`, F.from, F.to, kpi, repOne(repBox(bi("ক্যাশ ও ব্যাংক লেজার", "Cash & Bank Ledgers"), [bi("লেজার", "Ledger"), bi("শুরু", "Opening"), "Inflow", "Outflow", bi("শেষ", "Closing")], rows)), bi("Tally mirror থেকে।", "From the Tally mirror."));
    }
    const kpi = repKpi([[bi("শুরুর WC", "Opening WC"), brTk(fund.openWC), "k1"], [bi("শেষের WC", "Closing WC"), brTk(fund.closeWC), "k3"], [bi("পরিবর্তন", "WC Change"), brTk(fund.netWCChange)], [bi("মোট তহবিল", "Total Funds"), brTk(fund.totalSources)]]);
    const mk = a => a.map(x => `<tr><td>${esc(x.label)}</td><td class="r">${brMoney(x.amount)}</td></tr>`).join("");
    return repSheet("bf-sheet", `${bi("ফান্ড ফ্লো", "Fund Flow")} · ${esc(coLabel())}`, F.from, F.to, kpi, repOne(repBox("Sources of Funds", ["Particulars", "Amount"], mk(fund.sources))) + repOne(repBox("Application of Funds", ["Particulars", "Amount"], mk(fund.apps))), bi("Tally mirror থেকে।", "From the Tally mirror."));
  };
  $("#bf-pr", v).onclick = () => D ? printSheet(sheet(), fname()) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#bf-sh", v).onclick = () => D ? ptShareSheet(sheet(), fname(), `${coLabel()} · ${tab === "cash" ? "Cash Flow" : "Fund Flow"}`) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#bf-xl", v).onclick = () => {
    if (!D) return toast(bi("ডাটা নেই", "No data"), "err");
    const { cash, fund } = D.flow;
    exportXlsx({
      CashFlow: [["Ledger", "Opening", "Inflow", "Outflow", "Net", "Closing"], ...cash.ledgers.map(l => [l.ledger, Math.round(l.openBal), Math.round(l.inflow), Math.round(l.outflow), Math.round(l.net), Math.round(l.closeBal)])],
      FundFlowSources: [["Source", "Amount"], ...fund.sources.map(x => [x.label, Math.round(x.amount)])],
      FundFlowApplication: [["Application", "Amount"], ...fund.apps.map(x => [x.label, Math.round(x.amount)])],
      WorkingCapital: [["Head", "Side", "Opening", "Closing", "Effect"], ...fund.wcRows.map(r => [r.name, r.side === "ca" ? "Current Asset" : "Current Liability", Math.round(r.open), Math.round(r.close), Math.round(r.effect)])]
    }, fname() + ".xlsx");
  };
  load();
  return () => { seq++; };
}

/* ==========================================================================
   PAGE 4: RATIO ANALYSIS (#/ratios)
   ========================================================================== */
async function vRatios(v) {
  const t = today(), F = brInitState(t, true);
  let D = null, seq = 0;
  v.innerHTML = head(bi("অনুপাত বিশ্লেষণ (Ratio Analysis)", "Ratio Analysis"), `<button class="btn" id="ra-xl">${ico("dl")} Excel</button><button class="btn" id="ra-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn pri" id="ra-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`)
    + brBarHtml("ra", F, t, { allowAll: true })
    + `<div id="ra-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;

  const out = $("#ra-out", v), sumEl = $("#ra-sum", v);
  const coLabel = () => F.co === "all" ? bi("সব কোম্পানি (Combined)", "All companies (combined)") : (GRP_CO[+F.co]?.[1] || "");
  const fmtVal = r => r.value == null ? "—" : r.fmt === "pct" ? `${r.value.toFixed(2)}%` : r.fmt === "x" ? `${r.value.toFixed(2)} : 1` : r.fmt === "days" ? `${Math.round(r.value)} ${bi("দিন", "days")}` : brTk(r.value);
  const stPill = s => s === "gr" ? `<span class="pl-pill gr">${bi("স্বাস্থ্যকর", "Healthy")}</span>` : s === "am" ? `<span class="pl-pill am">${bi("নজর দিন", "Watch")}</span>` : s === "rd" ? `<span class="pl-pill rd">${bi("সতর্কতা", "Alert")}</span>` : `<span class="pl-pill mut">${bi("তথ্য বাকি", "Pending")}</span>`;

  const draw = () => {
    if (!D) return;
    const list = D.ratios, byId = id => list.find(x => x.id === id);
    const readyN = list.filter(x => x.value != null).length;
    sumEl.innerHTML = brSummaryPills(F, D.lbData, `<span class="pl-pill gr">${ico("check")} ${bi(`${readyN}টি ratio প্রস্তুত`, `${readyN} ratios ready`)}</span>`);

    const k1 = byId("npm"), k2 = byId("cr") || byId("gpm"), k3 = byId("dso") || byId("oer"), k4 = byId("dte") || byId("cogs");
    const kpis = `<div class="pl-kpi br-kpi4">${[
      plTile({ cls: k1?.status === "rd" ? "n neg" : "n", ic: "pulse", lab: k1.name, labT: k1.name, val: fmtVal(k1), sub: k1.note || k1.formula }),
      plTile({ cls: k2?.status === "rd" ? "s neg" : "s", ic: "wallet", lab: k2.name, labT: k2.name, val: fmtVal(k2), sub: k2.note || k2.formula }),
      plTile({ cls: k3?.status === "rd" ? "p neg" : "p", ic: "clock", lab: k3.name, labT: k3.name, val: fmtVal(k3), sub: k3.note || k3.formula }),
      plTile({ cls: k4?.status === "rd" ? "e neg" : "g", ic: "chart", lab: k4.name, labT: k4.name, val: fmtVal(k4), sub: k4.note || k4.formula })
    ].join("")}</div>`;

    const CATS = [
      ["prof", "trend", bi("লাভজনকতা (Profitability Ratios)", "Profitability Ratios")],
      ["liq", "wallet", bi("তারল্য (Liquidity & Working Capital)", "Liquidity & Working Capital")],
      ["eff", "clock", bi("দক্ষতা (Efficiency & Turnover)", "Efficiency & Turnover")],
      ["solv", "shield", bi("আর্থিক সক্ষমতা (Solvency & Leverage)", "Solvency & Leverage")]
    ];
    const cards = CATS.map(([ck, ic, title]) => {
      const items = list.filter(x => x.cat === ck);
      if (!items.length) return "";
      return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico(ic)} ${title}</h3></div>
        <div class="rep-scroll pl-wide" tabindex="0" role="region" aria-label="${esc(title)}"><table class="pl-t"><thead><tr>
          <th scope="col">${bi("অনুপাত", "Ratio")}</th><th scope="col" class="r">${bi("মান", "Value")}</th><th scope="col">${bi("অবস্থা", "Status")}</th><th scope="col">${bi("হিসাবের উপাদান", "Components")}</th>
        </tr></thead><tbody>${items.map(r => `<tr>
          <th scope="row"><b>${esc(r.name)}</b><small class="pl-sub mut">${esc(r.formula)}</small></th>
          <td class="r num"><b>${fmtVal(r)}</b></td>
          <td>${stPill(r.status)}</td>
          <td class="br-comp">${r.numLabel}: <span class="num">${brTk(r.numVal)}</span> · ${r.denLabel}: <span class="num">${brTk(r.denVal)}</span>${r.note ? `<small class="pl-sub mut">${esc(r.note)}</small>` : ""}</td>
        </tr>`).join("")}</tbody></table></div></div>`;
    }).filter(Boolean).join("");

    const allNote = F.co === "all"
      ? `<div class="pl-ins"><div class="pl-in pri"><span>${ico("info")}</span><p>${bi("সব কোম্পানি একসাথে বাছলে P&L-ভিত্তিক Profitability অনুপাত দেখানো হয়। Liquidity, Efficiency ও Solvency অনুপাত দেখতে নির্দিষ্ট একটি কোম্পানি বাছুন।", "All companies combined shows P&L profitability ratios. Pick a single company to see Liquidity, Efficiency and Solvency ratios from its Balance Sheet.")}</p></div></div>` : "";

    out.innerHTML = kpis + allNote + cards;
  };

  const load = async () => {
    const my = ++seq; D = null; out.innerHTML = `<div class="card"><div class="skel" style="height:320px"></div></div>`;
    const res = await brLoadData(F.co, F.from, F.to);
    if (my !== seq || !out.isConnected) return;
    if (!res.plData && !res.lbData) { sumEl.innerHTML = brSummaryPills(F, null); out.innerHTML = brErrBox(res, coLabel()); return; }
    let plPeriod = null;
    if (F.co === "all" && res.plData) {
      plPeriod = plCalc(plSum(GRP_CO.map(([re], i) => grpPart(i, (res.plData.companies || []).find(c => re.test(c.company)), "cur"))));
    } else if (res.plCo) {
      plPeriod = plCalc(res.plCo.cur);
    }
    const stockClose = res.plCo?.cur?.close_stock ?? null;
    const bs = res.lbData ? brBalanceSheet(res.lbData.rows, !!res.lbData.tree, stockClose) : null;
    D = { ...res, plPeriod, bs, ratios: brRatios(bs, plPeriod, brDays(F.from, F.to)) };
    draw();
  };

  brBindBar(v, "ra", F, t, load);
  const fname = () => `Ratio_Analysis_${coLabel().replace(/[^A-Za-z0-9]+/g, "_")}_${F.from}_${F.to}`;
  const sheet = () => {
    const rows = D.ratios.map(r => `<tr><td><b>${esc(r.name)}</b><br><small>${esc(r.formula)}</small></td><td class="r">${fmtVal(r)}</td><td>${r.status === "gr" ? "Healthy" : r.status === "am" ? "Watch" : r.status === "rd" ? "Alert" : "Pending"}</td><td>${esc(r.numLabel)}: ${brTk(r.numVal)} / ${esc(r.denLabel)}: ${brTk(r.denVal)}</td></tr>`).join("");
    return repSheet("ra-sheet", `${bi("অনুপাত বিশ্লেষণ", "Ratio Analysis")} · ${esc(coLabel())}`, F.from, F.to, "", repOne(repBox(bi("আর্থিক অনুপাত", "Financial Ratios"), [bi("অনুপাত", "Ratio"), bi("মান", "Value"), bi("অবস্থা", "Status"), bi("উপাদান", "Components")], rows)), bi("Tally mirror থেকে হিসাবকৃত।", "Computed from the Tally mirror."));
  };
  $("#ra-pr", v).onclick = () => D ? printSheet(sheet(), fname()) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#ra-sh", v).onclick = () => D ? ptShareSheet(sheet(), fname(), `${coLabel()} · Ratio Analysis`) : toast(bi("ডাটা নেই", "No data"), "err");
  $("#ra-xl", v).onclick = () => {
    if (!D) return toast(bi("ডাটা নেই", "No data"), "err");
    exportXlsx({ Ratios: [["Category", "Ratio", "Formula", "Value", "Status", "Numerator", "Denominator", "Note"], ...D.ratios.map(r => [r.cat, r.name, r.formula, fmtVal(r), r.status, Math.round(r.numVal || 0), Math.round(r.denVal || 0), r.note])] }, fname() + ".xlsx");
  };
  load();
  return () => { seq++; };
}
