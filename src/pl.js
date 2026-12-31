/* NABIAD Profit & Loss (v6.239): the Command Center P&L page, moved out of app.js and redesigned.
   Statement with Trading / P&L sections, KPI tiles with change and trend, smart notes, waterfall, cost structure,
   company leaderboard, month charts, Excel, Print A4 and Share. Admin + Boss. Data: group_pl() (schema_group_pl.sql).
   Loaded after parties.js (uses GRP_CO, tkS from app.js; printSheet, repSheet, repBox, repKpi from collection.js; ptShareSheet from parties.js). */

const PL_KEY = "nabiad_pl";
const PL_MON = () => LANG === "en" ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] : ["জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];
const plLast = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
const plP2 = n => String(n).padStart(2, "0");
/* compare period from the chosen one: previous period of the same length, or the same months a year earlier */
function plCmp(F) {
  if (F.cmp === "none") return null;
  if (F.cmp === "custom") return [F.cy, F.cfm, F.cy, F.ctm];
  if (F.cmp === "ly") return [F.y - 1, F.fm, F.y - 1, F.tm];
  const n = F.tm - F.fm + 1; let ey = F.y, em = F.fm - 1; if (em < 1) { em += 12; ey--; } let sy = ey, sm = em - n + 1; while (sm < 1) { sm += 12; sy--; }
  return [sy, sm, ey, em];
}
const plLbl = (y1, m1, y2, m2) => { const M = PL_MON(); return y1 === y2 && m1 === m2 ? `${M[m1 - 1]} ${y1}` : y1 === y2 ? `${M[m1 - 1]}–${M[m2 - 1]} ${y1}` : `${M[m1 - 1]} ${y1} – ${M[m2 - 1]} ${y2}`; };
function plDemo(from, to, cf, ct) {
  const months = (a, b) => { const r = []; for (let d = new Date(a.slice(0, 7) + "-01T00:00:00Z"); d.toISOString().slice(0, 10) <= b; d.setUTCMonth(d.getUTCMonth() + 1)) r.push(d.toISOString().slice(0, 7)); return r; };
  const co = [["Nabiad-Cash & Bank", 0.6, 0, 0], ["Nabiad Distribution Ltd.", 6, 1, 1], ["Niramoy Traders", 5, 0, 1], ["Nabiad-ChawkBazar", 7, 1, 1], ["N.Zaman Ch.", 3, 0, 0], ["N.Zaman Veg.", 2, 0, 0], ["Nabiad Savar Coil Factory", 8, 1, 1], ["Nabiad Detergent Factory", 1, 0, 0], ["Lalmatia Depo", 0.4, 0, 0],
    ["Nabiad CM Factory", 1.4, 0, 0], ["Nabiad-RM Factory-Vulta, Gausia", 0.05, 0, 0], ["Nabiad Sub-Contact Cosmetics", 0.1, 0, 0], ["EZ Trade Link", 0.8, 0, 0], ["NABIAD-CASH & BANK", 0.4, 0, 0], ["Dragon Mart-Dubai", 0, 0, 0], ["NZ Corporation", 0, 0, 0], ["MD. NURUZZAMAN", 0, 0, 0], ["Nabiad New Factory-Vulta, Gausia", 0.02, 0, 0]];
  const first = i => i > 9 && i < 13 ? "2026-10-26" : i === 8 ? "2024-07-01" : i === 3 || i === 4 || i === 5 || i === 7 ? "2026-01-01" : "2023-01-01";
  const per = (i, w, x, a, b) => { if (!a) return null; const f0 = first(i), cov = b < f0 ? "none" : a < f0 ? "partial" : "full";
    const ms = cov === "none" ? [] : months(a, b).filter(m => m + "-01" >= f0.slice(0, 8) + "01").map(m => { const j = +m.slice(5, 7), f = 1 + Math.sin(i * 2 + j + +m.slice(2, 4)) * 0.16, s = Math.round(w * 3.1e6 * f);
      return { m, sales: s, dinc: i === 6 ? Math.round(s * 0.01) : 0, purchase: Math.round(s * (0.7 + 0.04 * Math.cos(j))), dexp: Math.round(s * 0.05), iinc: i === 0 ? 1.2e5 : 0, iexp: Math.round(s * (x ? 0.07 : 0.11)), xexp: x ? Math.round(s * 0.04) : 0 }; });
    const T = k => cov === "none" ? null : ms.reduce((q, r) => q + r[k], 0), stk = !!a && i % 2 === 1 ? 1 : 0;
    return { from: a, to: b, cov, sales: T("sales"), dinc: i === 6 ? T("dinc") : null, purchase: i ? T("purchase") : null, dexp: T("dexp"), iinc: i === 0 ? T("iinc") : null, iexp: T("iexp"), xexp: x ? T("xexp") : null,
      open_stock: stk && cov === "full" ? Math.round(w * 4.2e6) : null, close_stock: stk && cov === "full" ? Math.round(w * 4.5e6) : null, months: ms }; };
  return { from, to, cmp_from: cf || null, cmp_to: ct || null, refreshed_at: new Date(Date.now() - 6e5).toISOString(),
    companies: co.map(([c, w, x], i) => ({ company: c, first_vdate: first(i), last_vdate: i > 13 && i < 17 ? "2024-03-20" : i === 8 ? "2026-11-24" : "2026-11-30", tree: false, cur: per(i, w, x, from, to), cmp: per(i, w, x, cf, ct) })) };
}
/* P&L lines from one period; null head = no ledger of that kind (shown as —, counted as 0 in profit) */
function plCalc(p) {
  if (!p || p.cov === "none") return null;
  const z = k => +(p[k] || 0), stock = p.open_stock != null && p.close_stock != null;
  const gross = z("sales") + z("dinc") - z("purchase") - z("dexp") + (stock ? p.close_stock - p.open_stock : 0);
  const net = gross + z("iinc") - z("iexp") - z("xexp");
  return { ...p, stock, gross, net, exp: z("dexp") + z("iexp") + z("xexp"), margin: z("sales") ? net / z("sales") * 100 : null, gmargin: z("sales") ? gross / z("sales") * 100 : null };
}
/* combined period: sum of companies with data; stock only when every company with data has it */
function plSum(ps) {
  const live = ps.filter(p => p && p.cov !== "none"); if (!live.length) return null;
  const gap = ps.some(p => p && p.cov !== "full"); /* a company with no or partial data in this period: the combined figure is incomplete */
  const S1 = k => { const v = live.map(p => p[k]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, x) => a + +x, 0) : null; };
  const stk = live.every(p => p.open_stock != null && p.close_stock != null);
  const mm = {}; live.forEach(p => (p.months || []).forEach(r => { const o = mm[r.m] ||= { m: r.m }; ["sales", "dinc", "purchase", "dexp", "iinc", "iexp", "xexp"].forEach(k => o[k] = (o[k] || 0) + +(r[k] || 0)); }));
  return { from: live[0].from, to: live[0].to, cov: gap ? "partial" : "full", sales: S1("sales"), dinc: S1("dinc"), purchase: S1("purchase"), dexp: S1("dexp"), iinc: S1("iinc"), iexp: S1("iexp"), xexp: S1("xexp"),
    open_stock: stk ? S1("open_stock") : null, close_stock: stk ? S1("close_stock") : null, months: Object.values(mm).sort((a, b) => a.m < b.m ? -1 : 1) };
}
/* month row: profit before stock (stock is known only at the period ends) */
const plMrow = r => { const z = k => +(r[k] || 0), g = z("sales") + z("dinc") - z("purchase") - z("dexp"); return { ...r, gross: g, net: g + z("iinc") - z("iexp") - z("xexp"), exp: z("dexp") + z("iexp") + z("xexp") }; };
/* statement rows: [key, label, sign, section]; section t = Trading account, p = Profit & Loss account */
const PL_ROWS = () => [
  ["sales", bi("বিক্রি (Sales Accounts)", "Sales (Sales Accounts)"), 1, "t"], ["dinc", bi("Direct Incomes", "Direct incomes"), 1, "t"], ["close_stock", bi("Closing Stock", "Closing stock"), 1, "t"], ["open_stock", bi("Opening Stock", "Opening stock"), -1, "t"],
  ["purchase", bi("ক্রয় (Purchase Accounts)", "Purchase (Purchase Accounts)"), -1, "t"], ["dexp", bi("Direct Expenses", "Direct expenses"), -1, "t"], ["gross", bi("মোট লাভ (Gross Profit)", "Gross profit"), 0, "t"],
  ["iinc", bi("Indirect Incomes", "Indirect incomes"), 1, "p"], ["iexp", bi("Indirect Expenses", "Indirect expenses"), -1, "p"], ["xexp", bi("নিজস্ব খরচের group (আনুমানিক)*", "Own expense groups (approx.)*"), -1, "p"], ["net", bi("নিট লাভ / ক্ষতি (Net Profit)", "Net profit / loss"), 0, "p"], ["margin", bi("নিট মার্জিন", "Net margin"), 0, "p"]];
const PL_GOOD_UP = ["gross", "net", "sales", "dinc", "iinc", "close_stock", "margin", "gmargin"];
const plFmt = (k, n) => n === null || n === undefined ? `<span class="mut" title="${bi("এই ধরনের ledger বা data নেই", "No ledger or data of this kind")}">—</span>` : k === "margin" ? `${n.toFixed(2)}%` : (n < 0 ? "−" : "") + money0(Math.abs(n));
/* short money for tiles and charts, plain text (no markup) */
const plS = n => barVal(n) || "—";   // the app-wide short form: 0.00L, 0.00Cr
/* change between two values: { d, pc, cls } where cls says good (up) or bad (dn) for this head */
const plD = (k, a, b) => { if (a == null || b == null) return null; const d = a - b, pc = k === "margin" || k === "gmargin" ? null : b ? d / Math.abs(b) * 100 : null, good = PL_GOOD_UP.includes(k) ? d >= 0 : d <= 0; return { d, pc, cls: d ? good ? "pl-up" : "pl-dn" : "" }; };
const plChg = (k, a, b) => { const c = k === "margin" ? null : plD(k, a, b); if (!c) return ["", ""];
  return [`<span class="${c.cls}">${c.d > 0 ? "+" : c.d < 0 ? "−" : ""}${money0(Math.abs(c.d))}</span>`, c.pc === null ? "—" : `<span class="${c.cls}">${c.pc > 0 ? "+" : ""}${c.pc.toFixed(2)}%</span>`]; };
/* delta badge for tiles and cards */
const plBadge = (k, a, b) => { const c = plD(k, a, b); if (!c) return ""; const pp = k === "margin" || k === "gmargin";
  const t = pp ? `${c.d > 0 ? "+" : c.d < 0 ? "−" : ""}${Math.abs(c.d).toFixed(2)} pp` : c.pc === null ? (c.d ? (c.d > 0 ? "+" : "−") + plS(Math.abs(c.d)) : "0") : `${c.pc > 0 ? "+" : ""}${c.pc.toFixed(2)}%`;
  return `<em class="pl-dl ${c.cls || "eq"}">${c.d > 0 ? "▲" : c.d < 0 ? "▼" : "■"} ${t}</em>`; };
/* tiny trend line from month values (needs 2+ months) */
const plSpark = vals => { if (!vals || vals.length < 2) return ""; const mx = Math.max(...vals), mn = Math.min(...vals), rg = mx - mn || 1, W = 100, H = 28;
  const pts = vals.map((x, i) => `${(i / (vals.length - 1) * W).toFixed(1)},${(H - 3 - (x - mn) / rg * (H - 6)).toFixed(1)}`).join(" ");
  return `<svg class="pl-spk" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" points="${pts}"/></svg>`; };

/* v6.290 one KPI tile for every MIS page: label, figure, then change and note on one line, trend line top right.
   o.at (extra attributes) makes the tile a button that opens a breakdown or another page. */
const plTile = o => { const tag = o.at ? "button" : "div";
  return `<${tag}${o.at ? ` type="button" ${o.at}` : ""} class="pl-k ${o.cls || ""}"><span class="pl-kh"><span class="si">${ico(o.ic)}</span><small${o.labT ? ` title="${esc(o.labT)}"` : ""}>${o.lab}</small></span><b class="num">${o.val}</b><span class="pl-kr">${o.badge || ""}<i class="pl-ks"${o.subT ? ` title="${esc(o.subT)}"` : ""}>${o.sub || ""}</i></span>${o.spark || ""}${o.at ? `<span class="pl-go" aria-hidden="true">${ico("chev")}</span>` : ""}</${tag}>`; };

/* ---------- v6.290 drill-down: a statement head opens into companies, Tally groups and ledgers ----------
   Read-only: the ledger movements come from tally_ledger_balances (schema_tally_ledger_balances.sql), the same function as the Parties page.
   A ledger is put under a head by the rule group_pl uses: its primary group through the Tally group tree, or, without a tree, its parent. */
const PL_DDK = ["sales", "dinc", "close_stock", "open_stock", "purchase", "dexp", "iinc", "iexp", "xexp"];
const PL_PRI = { sales: "Sales Accounts", dinc: "Direct Incomes", purchase: "Purchase Accounts", dexp: "Direct Expenses", iinc: "Indirect Incomes", iexp: "Indirect Expenses" };
const PL_CRK = ["sales", "dinc", "iinc"];   // credit-side heads: credit minus debit
const PL_BI_OTHER = ["Direct Incomes", "Indirect Incomes", "Sundry Debtors", "Sundry Creditors", "Current Assets", "Current Liabilities", "Capital Account", "Loans (Liability)", "Loans & Advances (Asset)", "Fixed Assets", "Investments",
  "Duties & Taxes", "Provisions", "Stock-in-Hand", "Deposits (Asset)", "Misc. Expenses (ASSET)", "Secured Loans", "Unsecured Loans", "Reserves & Surplus", "Suspense A/c", "Branch / Divisions"];
/* tally_bi_class(parent) = 'xexp': the company's own expense sub-groups, for companies without a group tree */
const plBiX = p => !!p && !["Sales Accounts", "Purchase Accounts", "Direct Expenses", "Indirect Expenses", "Cash-in-hand", "Bank Accounts", "Bank OD A/c"].includes(p) && !/^bank (od|cc)/i.test(p) && !PL_BI_OTHER.includes(p) && !/\(asset\)/i.test(p) && /(exp|salar|bank charge|interest)/i.test(p);
const plHeadOf = (r, tree) => { if (DEMO && r.x) return r.x; const g = tree ? r.grp : r.parent; for (const k in PL_PRI) if (PL_PRI[k] === g) return k; return !tree && plBiX(r.parent) ? "xexp" : null; };
const plAmt = (k, r) => PL_CRK.includes(k) ? (+r.cr || 0) - (+r.dr || 0) : (+r.dr || 0) - (+r.cr || 0);
/* groups of one head: Map(group -> { g, v, L: [{ n, v }] }) */
const plGroups = (d, k) => { const tree = !!d.tree, G = new Map();
  (d.rows || []).forEach(r => { if (plHeadOf(r, tree) !== k) return; const v = plAmt(k, r), g = r.parent || "—", o = G.get(g) || { g, v: 0, L: [] }; o.v += v; o.L.push({ n: r.ledger, v }); G.set(g, o); });
  return G; };
/* demo: the P&L demo heads split into made-up groups and ledgers that add up to the same figures */
const PL_DD_DEMO = { sales: [["Sales Accounts", ["Local Sales", "Corporate Sales"]], ["Dhaka Zone Sales", ["Mirpur Sales", "Uttara Sales", "Savar Sales"]], ["Outside Dhaka Sales", ["Gazipur Sales", "Narayanganj Sales"]]],
  dinc: [["Direct Incomes", ["Scrap Sales", "Job Work Income"]]], purchase: [["Purchase Accounts", ["Local Purchase"]], ["Import Purchase", ["LC Purchase China", "LC Purchase India"]], ["Raw Material Purchase", ["Chemicals", "Packing Material"]]],
  dexp: [["Direct Expenses", ["Carriage Inward", "Factory Wages"]], ["Factory Overhead", ["Factory Electricity", "Machine Repair"]]], iinc: [["Indirect Incomes", ["Bank Interest Received", "Discount Received"]]],
  iexp: [["Indirect Expenses", ["Office Rent", "Utility Bills"]], ["Salary & Allowances", ["Office Salary", "Sales Team Salary", "Festival Bonus"]], ["Selling & Distribution", ["Delivery Van Fuel", "Sales Commission", "Advertisement"]], ["Finance Cost", ["Bank Charges", "Bank Interest"]]],
  xexp: [["Savar All Expenses", ["Staff Food", "Local Conveyance"]]] };
function plDdDemo(company, from, to) {
  const c = plDemo(from, to).companies.find(x => x.company === company), p = c && c.cur, rows = [], h = s => [...s].reduce((a, ch) => a * 31 + ch.charCodeAt(0) >>> 0, 7);
  if (p && p.cov !== "none") Object.entries(PL_DD_DEMO).forEach(([k, gs]) => { const v = +p[k] || 0; if (!v) return;
    const L = gs.flatMap(([g, ls]) => ls.map(n => ({ g, n, w: 1 + h(company + n) % 7 }))), W = L.reduce((s, l) => s + l.w, 0); let left = Math.round(v * 100) / 100;
    L.forEach((l, j) => { const amt = j === L.length - 1 ? left : Math.round(v * l.w / W * 100) / 100, cr = PL_CRK.includes(k); left = Math.round((left - amt) * 100) / 100;
      rows.push({ ledger: l.n, parent: l.g, grp: PL_PRI[k] || l.g, x: k === "xexp" ? "xexp" : undefined, dr: cr ? 0 : amt, cr: cr ? amt : 0, n: 1 + h(l.n) % 40 }); }); });
  return { company, from, to, tree: true, rows };
}
const plLedgerRpc = (company, from, to) => ptRpc("tally_ledger_balances", { p_company: company, p_from: from, p_to: to }, () => plDdDemo(company, from, to));
/* the tiles that open statement heads */
const PL_TILE_DD = { sales: ["sales"], purchase: ["purchase"], exp: ["dexp", "iexp", "xexp"] };

async function vPl(v) {
  const t = today(), ty = +t.slice(0, 4), tm = +t.slice(5, 7);
  let F = { y: ty, fm: 1, tm, cmp: "ly", cy: ty - 1, cfm: 1, ctm: tm, co: "all", view: "st", sort: "net" };
  try { F = { ...F, ...JSON.parse(localStorage.getItem(PL_KEY) || "{}") }; } catch { }
  if (F.co !== "all" && !grpSeen(F.co)) F.co = "all";
  const save = () => { try { localStorage.setItem(PL_KEY, JSON.stringify(F)); } catch { } };
  /* open statement heads (the Business status page can ask for some), and which groups show all their ledgers */
  const DD = { open: new Set(Array.isArray(F.dd) ? F.dd.filter(k => PL_DDK.includes(k)).map(k => "h:" + k) : []), more: new Set(), jump: Array.isArray(F.dd) && F.dd.length ? "h:" + F.dd[0] : "" }; delete F.dd;
  let yrs = []; const mkYrs = () => { yrs = []; for (let y = ty; y >= tallyY0(); y--) yrs.push(y); }; mkYrs();
  const M = PL_MON(), mo = sel => M.map((l, i) => `<option value="${i + 1}"${i + 1 === sel ? " selected" : ""}>${l}</option>`).join(""), yo = sel => yrs.map(y => `<option${y === sel ? " selected" : ""}>${y}</option>`).join("");
  const QK = [["m", bi("এই মাস", "This month")], ["pm", bi("গত মাস", "Last month")], ["q", bi("এই কোয়ার্টার", "This quarter")], ["ytd", bi("বছর শুরু থেকে", "Year to date")], ["fy", bi("পুরো বছর", "Full year")], ["ly", bi("গত বছর", "Last year")]];
  const qOf = () => { const q0 = Math.floor((tm - 1) / 3) * 3 + 1;
    return F.y === ty && F.fm === tm && F.tm === tm ? "m" : (tm > 1 ? F.y === ty && F.fm === tm - 1 && F.tm === tm - 1 : F.y === ty - 1 && F.fm === 12 && F.tm === 12) ? "pm" : F.y === ty && F.fm === q0 && F.tm === tm && q0 !== tm ? "q"
      : F.y === ty && F.fm === 1 && F.tm === tm ? "ytd" : F.y === ty && F.fm === 1 && F.tm === 12 ? "fy" : F.y === ty - 1 && F.fm === 1 && F.tm === 12 ? "ly" : ""; };
  v.innerHTML = head(bi("লাভ-ক্ষতি (Profit & Loss)", "Profit & Loss"), `<button class="btn" id="pl-x">${ico("dl")} Excel</button><button class="btn" id="pl-pdf">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn pri" id="pl-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`) +
    `<div class="card noprint pl-cmd">
      <div class="pl-cmd-top">
        <div class="seg mini-seg pl-q" id="pl-q" role="group" aria-label="${bi("দ্রুত সময়", "Quick period")}">${QK.map(([k, l]) => `<button type="button" class="chip" data-q="${k}">${l}</button>`).join("")}</div>
        <div class="pl-seg" id="pl-v" role="tablist" aria-label="${bi("দেখার ধরন", "View")}">${[["st", "list", bi("Statement", "Statement")], ["co", "grid", bi("কোম্পানি", "Companies")], ["mo", "chart", bi("মাসভিত্তিক", "Month by month")]].map(([k, ic, l]) => `<button type="button" data-v="${k}" role="tab" aria-selected="${k === F.view}">${ico(ic)} ${l}</button>`).join("")}</div>
      </div>
      <div class="pl-f">
        <div class="pl-fy"><label class="f" for="pl-y">${bi("বছর", "Year")}</label><select class="in" id="pl-y">${yo(F.y)}</select></div>
        <div class="pl-fy"><label class="f" for="pl-fm">${bi("মাস থেকে", "From month")}</label><select class="in" id="pl-fm">${mo(F.fm)}</select></div>
        <div class="pl-fy"><label class="f" for="pl-tm">${bi("মাস পর্যন্ত", "To month")}</label><select class="in" id="pl-tm">${mo(F.tm)}</select></div>
        <div><label class="f" for="pl-c">${bi("তুলনা", "Compare with")}</label><select class="in" id="pl-c">${[["none", bi("তুলনা নয়", "No comparison")], ["prev", bi("আগের সময়", "Previous period")], ["ly", bi("গত বছরের একই মাস", "Same months last year")], ["custom", bi("নিজে বাছাই", "Custom")]].map(([k, l]) => `<option value="${k}"${k === F.cmp ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="pl-fco"><label class="f" for="pl-co">${bi("কোম্পানি", "Company")}</label><select class="in" id="pl-co"><option value="all">${bi("সব কোম্পানি (Combined)", "All companies (combined)")}</option>${grpOpts(F.co)}</select></div>
        <div class="pl-cc pl-fy"${F.cmp === "custom" ? "" : " hidden"}><label class="f" for="pl-cy">${bi("তুলনার বছর", "Compare year")}</label><select class="in" id="pl-cy">${yo(F.cy)}</select></div>
        <div class="pl-cc pl-fy"${F.cmp === "custom" ? "" : " hidden"}><label class="f" for="pl-cfm">${bi("মাস থেকে", "From month")}</label><select class="in" id="pl-cfm">${mo(F.cfm)}</select></div>
        <div class="pl-cc pl-fy"${F.cmp === "custom" ? "" : " hidden"}><label class="f" for="pl-ctm">${bi("মাস পর্যন্ত", "To month")}</label><select class="in" id="pl-ctm">${mo(F.ctm)}</select></div>
      </div>
      <div class="pl-sum" id="pl-sum" aria-live="polite"></div>
    </div>
    <div id="pl-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;
  const out = $("#pl-out", v); let D = null, seq = 0;
  const range = () => { if (F.tm < F.fm) [F.fm, F.tm] = [F.tm, F.fm]; if (F.ctm < F.cfm) [F.cfm, F.ctm] = [F.ctm, F.cfm]; const c = plCmp(F);
    return { from: `${F.y}-${plP2(F.fm)}-01`, to: plLast(F.y, F.tm), cf: c ? `${c[0]}-${plP2(c[1])}-01` : null, ct: c ? plLast(c[2], c[3]) : null, lc: c ? plLbl(...c) : "", ll: plLbl(F.y, F.fm, F.y, F.tm) }; };
  const markQ = () => { const q = qOf(); $$("[data-q]", v).forEach(b => { b.classList.toggle("on", b.dataset.q === q); b.setAttribute("aria-pressed", b.dataset.q === q); }); };
  const load = async () => {
    save(); markQ(); const R = range(), my = ++seq; tlSkel(out, `<div class="card"><div class="skel" style="height:320px"></div></div>`);
    let r; try { r = DEMO ? { data: plDemo(R.from, R.to, R.cf, R.ct) } : await tallyCached(`gpl:${R.from}:${R.to}:${R.cf}:${R.ct}`, () => sb.rpc("group_pl", { p_from: R.from, p_to: R.to, p_cmp_from: R.cf, p_cmp_to: R.ct })); } catch (e) { r = { error: e }; }
    if (my !== seq || !out.isConnected) return;
    if (r.error || !r.data) { const miss = r.error && (r.error.code === "PGRST202" || /could not find the function/i.test(r.error.message || "")); D = null; $("#pl-sum", v).innerHTML = ""; out.innerHTML = `<div class="card"><div class="empty">${miss ? bi("P&L এখনো চালু হয়নি (SQL বাকি: schema_group_pl.sql)।", "P&L is not set up yet (SQL pending: schema_group_pl.sql).") : bi("তথ্য আনা যায়নি।", "Could not load.")}</div></div>`; return; }
    D = { ...r.data, R };
    if (!DEMO && tallyY0Seen(D.companies)) { mkYrs(); const ys = $("#pl-y", v), cs = $("#pl-cy", v); if (ys) ys.innerHTML = yo(F.y); if (cs) cs.innerHTML = yo(F.cy); }   // older history arrived: offer its years
    draw();
  };
  const cos = () => GRP_CO.map(([re, name, , , n], i) => ({ i, name, n, c: (D.companies || []).find(c => re.test(c.company)) }));
  const all = which => plSum(cos().map(x => grpPart(x.i, x.c, which)));   // combined: counted companies only
  const scope = () => F.co === "all" ? cos().filter(x => x.n) : [cos()[+F.co]].filter(Boolean);
  const pick = which => { if (F.co === "all") return all(which); const x = cos()[+F.co]; return x && x.c ? x.c[which] : null; };
  const coName = () => F.co === "all" ? bi("সব কোম্পানি (Combined)", "All companies (combined)") : GRP_CO[+F.co][1];
  const covNote = p => !p ? `<span class="pl-cov none">${bi("data নেই", "no data")}</span>` : p.cov === "partial" ? `<span class="pl-cov part" title="${bi("এই সময়ের সব data mirror-এ নেই (কোনো company-র Tally data পরে শুরু); তুলনা সাবধানে দেখুন", "Not all of this period is in the mirror (a company's Tally data starts later); compare with care")}">${bi("আংশিক", "partial")}</span>` : "";
  /* last voucher date in scope: tells whether the period is fully synced */
  const lastV = () => { const d = scope().filter(x => F.co !== "all" || x.n !== "new").map(x => x.c && x.c.last_vdate).filter(Boolean).sort(); return d.length ? d[0] : null; };
  const sumLine = () => { const lv = lastV(), live = scope().filter(x => x.c).length, end = D.R.to > t ? t : D.R.to;
    return `<span class="pl-pill pri">${ico("cal")} ${D.R.ll}${D.R.to > t && D.R.from <= t ? ` <small>${bi("(আজ পর্যন্ত)", "(to date)")}</small>` : ""}</span>${D.R.cf ? `<span class="pl-pill">${bi("তুলনা", "vs")} ${D.R.lc}</span>` : ""}
      <span class="pl-pill">${ico("grid")} ${F.co === "all" ? bi(`${live}টি কোম্পানি`, `${live} companies`) : esc(coName())}</span>
      ${lv ? `<span class="pl-pill ${lv < end ? "am" : "gr"}" title="${bi("Tally mirror-এ শেষ voucher-এর তারিখ", "Date of the last voucher in the Tally mirror")}">${ico("refresh")} ${bi("Tally data", "Tally data to")} ${dmy(lv)}</span>` : ""}
      <span class="pl-pill mut">${ico("clock")} ${bi("হালনাগাদ", "Updated")} ${D.refreshed_at ? relTime(D.refreshed_at) : "—"}</span>`; };
  const notes = ps => { const anyX = ps.some(p => p && +p.xexp > 0), noStk = ps.some(p => p && p.cov !== "none" && !p.stock);
    return `<div class="pl-notes mut sm">${noStk ? `<p>${bi("Opening/Closing stock এখনো Tally থেকে আসেনি, তাই লাভ <b>stock adjustment ছাড়া</b> (Bridge আপডেটের পরে Tally P&L-এর মতো হবে)।", "Opening/closing stock has not come from Tally for this period, so profit is <b>before stock adjustment</b>.")}</p>` : ""}${anyX ? `<p>${bi("* কোম্পানির নিজস্ব খরচের sub-group নাম দেখে ধরা (আনুমানিক)।", "* Counted from the company's own expense sub-group names (approximate).")}</p>` : ""}${F.co === "all" ? `<p>${bi("Combined = company-গুলোর যোগ; company-র মধ্যে বিক্রি/ক্রয় বাদ দেওয়া হয়নি।", "Combined = sum of companies; inter-company sales/purchases are not eliminated.")} ${bi("মোটে ধরা হয় না:", "Not in the total:")} ${cos().filter(x => !x.n && grpSeen(x.i)).map(x => esc(x.name)).join(", ")}${bi("।", ".")}</p>` : ""}<p>${bi("Tally mirror থেকে; বাতিল, মুছে ফেলা ও non-accounting voucher বাদ।", "From the Tally mirror; cancelled, deleted and non-accounting vouchers left out.")}</p></div>`; };
  const rowLbl = (k, l, p) => k === "gross" || k === "net" ? (p && !p.stock ? `${l} <small class="mut">${bi("(stock ছাড়া)", "(before stock)")}</small>` : l) : l;
  /* a head is shown when it has a value in some period (Sales, Purchase and the totals always) */
  const showRow = (k, ps) => ["sales", "purchase", "gross", "net", "margin"].includes(k) || ps.some(p => p && p[k] != null && (k !== "xexp" || +p.xexp > 0));

  /* ---------- v6.290 drill-down rows under a statement head ---------- */
  const LB = new Map();   // company|from|to -> { st: load | ok | err, d, e }
  let ST = null;          // the statement on screen: { a, b, cmp, rows, sb0 }
  const lb = (co, f, t2) => { const key = `${co}|${f}|${t2}`, hit = LB.get(key); if (hit) return hit; const o = { st: "load" }; LB.set(key, o);
    plLedgerRpc(co, f, t2).then(r => { if (r.error || !r.data) Object.assign(o, { st: "err", e: r.error }); else Object.assign(o, { st: "ok", d: r.data }); }, e => Object.assign(o, { st: "err", e })).finally(() => redrawSt());
    return o; };
  const STK_NOTE = () => bi("Stock-এর group বা item অনুযায়ী ভাগ Tally Bridge এখনো পাঠায় না; শুধু মাস শেষের মোট stock আসে।", "Tally Bridge does not send stock by group or item yet; only the month-end total comes in.");
  const dShare = (x, sb0) => !sb0 || x == null ? "" : `<span class="pl-dsh"><i style="width:${Math.min(100, Math.abs(x) / sb0 * 100).toFixed(1)}%"></i></span>${(x / sb0 * 100).toFixed(2)}%`;
  const ddTr = o => { const [d, pc] = o.cmp && o.y != null ? plChg(o.k, o.x, o.y) : ["", ""];
    const lab = o.id ? `<button type="button" class="pl-x" data-ddx="${esc(o.id)}" aria-expanded="${!!o.open}"><span class="pl-ch">${ico("chev")}</span><span>${o.lab}</span></button>` : o.lab;
    return `<tr class="pl-dd l${o.lv}${o.cls ? " " + o.cls : ""}" style="--lv:${o.lv}"><th scope="row">${lab}</th><td class="r num">${plFmt(o.k, o.x)}</td><td class="r num pl-pc">${dShare(o.x, o.sb0)}</td>${o.cmp ? `<td class="r num pl-cv">${plFmt(o.k, o.y)}</td><td class="r num">${d}</td><td class="r num">${pc}</td>` : ""}</tr>`; };
  const ddMsg = (lv, cmp, html) => `<tr class="pl-dd pl-dm l${lv}" style="--lv:${lv}"><th scope="row" colspan="${cmp ? 6 : 3}">${html}</th></tr>`;
  const ddErr = e => ptMissing(e) ? bi("Ledger-এর হিসাব এখনো চালু হয়নি (SQL বাকি: schema_tally_ledger_balances.sql)।", "Ledger figures are not set up yet (SQL pending: schema_tally_ledger_balances.sql).") : `${bi("Ledger আনা যায়নি", "Could not load the ledgers")}: ${ptErr(e)}`;
  const nz = x => x != null && Math.abs(x) >= 0.5;
  /* ledgers of one group, largest first; 12 unless "show all" */
  const ddLedgers = (k, o, lv, cmp, sb0, gid, bOk) => { const m = new Map();
    (o.A ? o.A.L : []).forEach(l => m.set(l.n, { n: l.n, x: (m.get(l.n)?.x || 0) + l.v, y: bOk ? 0 : null }));
    (o.B ? o.B.L : []).forEach(l => { const e = m.get(l.n) || { n: l.n, x: 0, y: 0 }; e.y = (e.y || 0) + l.v; m.set(l.n, e); });
    const L = [...m.values()].filter(e => nz(e.x) || nz(e.y)).sort((p, q) => Math.abs(q.x) - Math.abs(p.x) || Math.abs(q.y || 0) - Math.abs(p.y || 0)), all = DD.more.has(gid), N = 12;
    return L.slice(0, all ? L.length : N).map(e => ddTr({ k, lv, lab: esc(e.n), x: e.x, y: cmp ? e.y : null, cmp, sb0 })).join("")
      + (L.length > N ? ddMsg(lv, cmp, `<button type="button" class="btn sm" data-ddm="${esc(gid)}">${all ? bi("কম দেখান", "Show fewer") : bi(`আরো ${L.length - N}টি ledger দেখুন`, `Show ${L.length - N} more ledgers`)}</button>`) : ""); };
  /* Tally groups of one head in one company, each opening into its ledgers; head = the statement's own figures, to show any difference */
  const ddGroups = (k, i, co, lv, cmp, sb0, head) => {
    const A = lb(co, D.R.from, D.R.to), B = cmp ? lb(co, D.R.cf, D.R.ct) : null;
    if (A.st === "load" || (B && B.st === "load")) return ddMsg(lv, cmp, `<span class="mut">${bi("Tally ledger আনা হচ্ছে…", "Loading the Tally ledgers…")}</span>`);
    if (A.st === "err") return ddMsg(lv, cmp, ddErr(A.e));
    const bOk = !!B && B.st === "ok", ga = plGroups(A.d, k), gb = bOk ? plGroups(B.d, k) : null;
    const L = [...new Set([...ga.keys(), ...(gb ? gb.keys() : [])])].map(g => ({ g, A: ga.get(g), B: gb && gb.get(g), x: ga.get(g)?.v ?? 0, y: bOk ? gb.get(g)?.v ?? 0 : null }))
      .filter(o => nz(o.x) || nz(o.y)).sort((p, q) => Math.abs(q.x) - Math.abs(p.x) || Math.abs(q.y || 0) - Math.abs(p.y || 0));
    let h = L.length ? "" : ddMsg(lv, cmp, bi("এই খাতে এই সময়ে কোনো ledger-এ লেনদেন নেই।", "No ledger under this head has entries in this period."));
    h += L.map(o => { const id = `g:${k}:${i}:${encodeURIComponent(o.g)}`, open = DD.open.has(id), n = new Set([...(o.A ? o.A.L : []), ...(o.B ? o.B.L : [])].filter(l => nz(l.v)).map(l => l.n)).size;
      return ddTr({ k, lv, lab: `${esc(o.g === PL_PRI[k] ? bi(`সরাসরি ${o.g}-এ`, `Directly under ${o.g}`) : o.g)} <small class="mut">· ${bi(`${n}টি ledger`, `${n} ledger${n === 1 ? "" : "s"}`)}</small>`, x: o.x, y: cmp ? o.y : null, id, open, cmp, sb0 }) + (open ? ddLedgers(k, o, lv + 1, cmp, sb0, id, bOk) : ""); }).join("");
    const sx = L.reduce((q, o) => q + o.x, 0), sy = bOk ? L.reduce((q, o) => q + o.y, 0) : null, dx = head.x != null ? head.x - sx : null, dy = bOk && head.y != null ? head.y - sy : null;
    if ((dx != null && Math.abs(dx) >= 1) || (dy != null && Math.abs(dy) >= 1)) h += ddTr({ k, lv, lab: `<span class="mut">${bi("Statement-এর সাথে পার্থক্য", "Difference from the statement")}</span>`, x: dx, y: cmp ? dy : null, cmp, sb0, cls: "pl-dm" });
    if (B && B.st === "err") h += ddMsg(lv, cmp, `${bi("তুলনার সময়ের", "Comparison period")}: ${ddErr(B.e)}`);
    return h; };
  /* what opens under a head: the companies (combined view) or the company's Tally groups */
  const ddHead = (k, a, b, cmp, sb0) => {
    const stock = k === "open_stock" || k === "close_stock";
    if (F.co === "all") {
      const L = scope().map(x => { const pa = grpPart(x.i, x.c, "cur"), pb = cmp ? grpPart(x.i, x.c, "cmp") : null; return { x, va: pa ? pa[k] ?? null : null, vb: pb ? pb[k] ?? null : null }; })
        .filter(o => nz(o.va) || nz(o.vb)).sort((p, q) => Math.abs(q.va || 0) - Math.abs(p.va || 0) || Math.abs(q.vb || 0) - Math.abs(p.vb || 0));
      return (L.length ? "" : ddMsg(1, cmp, bi("কোনো কোম্পানির এই খাতে অঙ্ক নেই।", "No company has a figure under this head."))) + L.map(o => { const id = stock ? "" : `c:${k}:${o.x.i}`, open = !!id && DD.open.has(id);
        return ddTr({ k, lv: 1, lab: esc(o.x.name), x: o.va, y: cmp ? o.vb : null, id, open, cmp, sb0 }) + (open ? ddGroups(k, o.x.i, o.x.c.company, 2, cmp, sb0, { x: o.va, y: o.vb }) : ""); }).join("") + (stock ? ddMsg(1, cmp, STK_NOTE()) : "");
    }
    const x = cos()[+F.co]; if (!x || !x.c) return ddMsg(1, cmp, bi("এই কোম্পানির Tally data নেই।", "No Tally data for this company."));
    if (stock) return ddMsg(1, cmp, `${k === "open_stock" ? bi(`${dmy(addDays(D.R.from, -1))} তারিখের closing stock।`, `Closing stock on ${dmy(addDays(D.R.from, -1))}.`) : bi(`${dmy(D.R.to)} তারিখের closing stock।`, `Closing stock on ${dmy(D.R.to)}.`)} ${STK_NOTE()}`);
    return ddGroups(k, x.i, x.c.company, 1, cmp, sb0, { x: a ? a[k] ?? null : null, y: b ? b[k] ?? null : null }); };
  const stBody = () => { if (!ST) return ""; const { a, b, cmp, rows, sb0 } = ST, share = (k, x) => !sb0 || x == null || k === "margin" ? "" : `<span class="pl-sh"><i style="width:${Math.min(100, Math.abs(x) / sb0 * 100).toFixed(1)}%"></i></span>${(x / sb0 * 100).toFixed(2)}%`;
    let sec = "";
    return rows.map(([k, l, sg, s]) => { const x = a ? a[k] : null, y = b ? b[k] : null, [d, pc] = cmp ? plChg(k, x, y) : ["", ""], tot = k === "gross" || k === "net", can = PL_DDK.includes(k) && (x != null || y != null), id = "h:" + k, open = can && DD.open.has(id);
      const hd = s !== sec ? (sec = s, `<tr class="pl-sec"><th scope="rowgroup" colspan="${cmp ? 6 : 3}"><span>${s === "t" ? bi("Trading account — বিক্রি থেকে মোট লাভ", "Trading account — sales to gross profit") : bi("Profit & Loss account — মোট লাভ থেকে নিট", "Profit & Loss account — gross to net")}</span></th></tr>`) : "";
      const sgn = `<span class="pl-sg ${sg === -1 ? "m" : sg === 1 && k !== "sales" ? "p" : tot ? "e" : ""}">${sg === -1 ? "−" : sg === 1 && k !== "sales" ? "+" : tot ? "=" : ""}</span>`, lab = rowLbl(k, l, a || b);
      return hd + `<tr class="${tot ? "pl-tot" : ""}${tot && x != null && x < 0 ? " neg" : ""}${k === "margin" ? " pl-mg" : ""}"><th scope="row">${can ? `<button type="button" class="pl-x" data-ddx="${id}" aria-expanded="${open}" title="${esc(bi("ভেঙে দেখুন", "Break it down"))}"><span class="pl-ch">${ico("chev")}</span>${sgn}<span>${lab}</span></button>` : sgn + lab}</th><td class="r num">${a ? plFmt(k, x) : "—"}</td><td class="r num pl-pc">${a ? share(k, x) : ""}</td>${cmp ? `<td class="r num pl-cv">${b ? plFmt(k, y) : "—"}</td><td class="r num">${d}</td><td class="r num">${pc}</td>` : ""}</tr>`
        + (open ? ddHead(k, a, b, cmp, sb0) : ""); }).join(""); };
  const redrawSt = () => { const tb = out.isConnected && F.view === "st" && $("#pl-stb", out); if (!tb) return; tb.innerHTML = stBody();
    $$("[data-dd]", out).forEach(t => t.setAttribute("aria-expanded", (PL_TILE_DD[t.dataset.dd] || []).filter(k => tb.querySelector(`[data-ddx="h:${k}"]`)).every(k => DD.open.has("h:" + k)))); };
  /* one click handler for tiles, heads, groups and "show all" */
  out.addEventListener("click", e => {
    const tile = e.target.closest("[data-dd]"), row = e.target.closest("[data-ddx]"), more = e.target.closest("[data-ddm]");
    if (more) { const g = more.dataset.ddm; DD.more.has(g) ? DD.more.delete(g) : DD.more.add(g); redrawSt(); return; }
    if (row) { const id = row.dataset.ddx, [lv, k, i] = id.split(":");
      if (DD.open.has(id)) { DD.open.delete(id); const sub = lv === "h" ? [`c:${k}:`, `g:${k}:`] : lv === "c" ? [`g:${k}:${i}:`] : []; [...DD.open].forEach(x => { if (sub.some(p => x.startsWith(p))) DD.open.delete(x); }); }
      else DD.open.add(id);
      redrawSt(); return; }
    if (tile) { const ks = (PL_TILE_DD[tile.dataset.dd] || []).map(k => "h:" + k), shown = F.view === "st" ? ks.filter(id => out.querySelector(`[data-ddx="${id}"]`)) : ks, close = F.view === "st" && shown.length && shown.every(id => DD.open.has(id));
      shown.forEach(id => close ? DD.open.delete(id) : DD.open.add(id)); if (!close) DD.jump = shown[0] || ks[0];
      if (F.view !== "st") setView("st"); else { redrawSt(); jump(); } }
  });
  const jump = () => { const id = DD.jump; DD.jump = ""; const el = id && out.querySelector(`[data-ddx="${id}"]`); if (el) el.closest("tr").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };

  /* ---------- KPI tiles ---------- */
  const tiles = (a, b) => {
    const ms = (a && a.months || []).map(plMrow), sp = k => plSpark(ms.map(r => k === "margin" ? (+r.sales ? r.net / r.sales * 100 : 0) : +(r[k] || 0)));
    const pc = (x, of) => of ? `${(x / of * 100).toFixed(2)}% ${bi("বিক্রির", "of sales")}` : "";
    const ddOn = g => (PL_TILE_DD[g] || []).filter(k => a[k] != null || (b && b[k] != null)), at = g => { const ks = ddOn(g); return ks.length ? `data-dd="${g}" aria-expanded="${F.view === "st" && ks.every(k => DD.open.has("h:" + k))}" title="${esc(bi("Statement-এ ভেঙে দেখুন", "Break it down in the statement"))}"` : ""; };
    const T = (cls, ic, lab, k, val, sub, g) => plTile({ cls, ic, lab, val, badge: b ? plBadge(k, a[k], b[k]) : "", sub, subT: String(sub || "").replace(/<[^>]+>/g, ""), spark: sp(k), at: g ? at(g) : "" });
    const was = k => b && b[k] != null ? `${bi("আগে", "was")} ${k === "margin" ? b[k].toFixed(2) + "%" : "৳ " + plS(b[k])}` : "";
    return `<div class="pl-kpi">${[
      T("s", "coins", bi("বিক্রি", "Sales"), "sales", "৳ " + plS(a.sales), was("sales") || bi("Sales Accounts", "Sales Accounts"), "sales"),
      T("g" + (a.gross < 0 ? " neg" : ""), "trend", bi("মোট লাভ", "Gross profit") + (a.stock ? "" : " *"), "gross", "৳ " + plS(a.gross), a.gmargin == null ? was("gross") : `${a.gmargin.toFixed(2)}% ${bi("মার্জিন", "margin")}`),
      T("n" + (a.net < 0 ? " neg" : ""), "pulse", (a.net < 0 ? bi("নিট ক্ষতি", "Net loss") : bi("নিট লাভ", "Net profit")) + (a.stock ? "" : " *"), "net", "৳ " + plS(a.net), was("net")),
      T("m" + (a.margin != null && a.margin < 0 ? " neg" : ""), "chart", bi("নিট মার্জিন", "Net margin"), "margin", a.margin == null ? "—" : a.margin.toFixed(2) + "%", a.margin == null ? bi("বিক্রি নেই", "no sales") : was("margin")),
      T("p", "ivbox", bi("ক্রয়", "Purchase"), "purchase", "৳ " + plS(a.purchase), pc(+a.purchase || 0, +a.sales) || was("purchase"), "purchase"),
      T("e", "wallet", bi("মোট খরচ", "Total expenses"), "exp", "৳ " + plS(a.exp), pc(a.exp, +a.sales) || was("exp"), "exp")].join("")}</div>`;
  };
  /* ---------- smart notes ---------- */
  const insights = (a, b) => {
    const L = [], end = D.R.to > t ? t : D.R.to, lv = lastV();
    if (lv && lv < end) L.push(["am", "refresh", bi(`Tally data ${dmy(lv)} পর্যন্ত এসেছে; এর পরের লেনদেন এখনো যোগ হয়নি।`, `Tally data is in up to ${dmy(lv)}; later entries are not in yet.`)]);
    if (!+a.sales && (+a.purchase || a.exp)) L.push(["am", "info", bi(`এই সময়ে কোনো বিক্রি নেই, কিন্তু খরচ/ক্রয় ৳ ${plS((+a.purchase || 0) + a.exp)}।`, `No sales in this period, but costs and purchases of ৳ ${plS((+a.purchase || 0) + a.exp)}.`)]);
    if (b) { const dn = a.net - b.net, heads = [["sales", 1, bi("বিক্রি", "sales")], ["dinc", 1, "direct incomes"], ["purchase", -1, bi("ক্রয়", "purchase")], ["dexp", -1, "direct expenses"], ["iinc", 1, "indirect incomes"], ["iexp", -1, "indirect expenses"], ["xexp", -1, bi("নিজস্ব খরচ", "own expenses")]];
      const drv = heads.map(([k, s, l]) => [l, s * ((+a[k] || 0) - (+b[k] || 0)), (+a[k] || 0) - (+b[k] || 0)]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
      if (dn && drv && drv[1]) L.push([dn > 0 ? "gr" : "rd", "trend", bi(`নিট ফল ${dn > 0 ? "ভালো" : "খারাপ"} হয়েছে ৳ ${plS(Math.abs(dn))}; সবচেয়ে বড় কারণ ${drv[0]} (${drv[2] > 0 ? "+" : "−"}৳ ${plS(Math.abs(drv[2]))})।`, `Net result ${dn > 0 ? "improved" : "fell"} by ৳ ${plS(Math.abs(dn))}, mostly from ${drv[2] > 0 ? "higher" : "lower"} ${drv[0]} (${drv[2] > 0 ? "+" : "−"}৳ ${plS(Math.abs(drv[2]))}).`)]); }
    if (+a.sales > 0 && +a.iexp / a.sales > 0.15) L.push(["am", "wallet", bi(`Indirect expenses বিক্রির ${(a.iexp / a.sales * 100).toFixed(2)}% — নজর দিন।`, `Indirect expenses are ${(a.iexp / a.sales * 100).toFixed(2)}% of sales — worth a look.`)]);
    if (F.co === "all") { const rk = scope().map(x => ({ n: x.name, p: x.c ? plCalc(x.c.cur) : null })).filter(x => x.p && (+x.p.sales || x.p.net));
      if (rk.length > 1) { rk.sort((x, y) => y.p.net - x.p.net); const best = rk[0], worst = rk[rk.length - 1];
        L.push(["pri", "grid", bi(`সবচেয়ে বেশি লাভ ${esc(best.n)} (৳ ${plS(best.p.net)})${worst.p.net < 0 ? `; সবচেয়ে বেশি ক্ষতি ${esc(worst.n)} (৳ ${plS(worst.p.net)})` : ""}।`, `Top profit: ${esc(best.n)} (৳ ${plS(best.p.net)})${worst.p.net < 0 ? `; biggest loss: ${esc(worst.n)} (৳ ${plS(worst.p.net)})` : ""}.`)]); } }
    if (!a.stock) L.push(["mut", "ivbox", bi("Stock adjustment ছাড়া লাভ দেখানো হচ্ছে (এই সময়ের opening/closing stock নেই)।", "Profit is shown before stock adjustment (no opening/closing stock for this period).")]);
    return L.length ? `<div class="pl-ins" role="list">${L.slice(0, 4).map(([c, ic, x]) => `<div class="pl-in ${c}" role="listitem"><span>${ico(ic)}</span><p>${x}</p></div>`).join("")}</div>` : "";
  };
  /* ---------- waterfall: how sales turn into net profit ---------- */
  const waterfall = a => {
    const st = a.stock ? a.close_stock - a.open_stock : null, steps = [[bi("বিক্রি", "Sales"), (+a.sales || 0) + (+a.dinc || 0), "s"], [bi("ক্রয়", "Purchase"), -(+a.purchase || 0)], ["Direct exp.", -(+a.dexp || 0)]];
    if (st) steps.push([bi("Stock পরিবর্তন", "Stock change"), st]);
    steps.push([bi("মোট লাভ", "Gross"), a.gross, "t"]);
    if (+a.iinc) steps.push(["Indirect inc.", +a.iinc]);
    steps.push(["Indirect exp.", -(+a.iexp || 0)]);
    if (+a.xexp) steps.push([bi("নিজস্ব খরচ", "Own exp."), -(+a.xexp)]);
    steps.push([bi("নিট", "Net"), a.net, "t"]);
    let run = 0; const bars = steps.map(([l, x, k]) => { const from = k ? 0 : run, to = k ? x : run + x; run = to; return { l, x, k, lo: Math.min(from, to), hi: Math.max(from, to) }; });
    const mx = Math.max(0, ...bars.map(b => b.hi)), mn = Math.min(0, ...bars.map(b => b.lo)), rg = mx - mn || 1, Y = n => ((mx - n) / rg * 100).toFixed(2);
    return `<div class="pl-wf" role="img" aria-label="${bi("বিক্রি থেকে নিট লাভ", "From sales to net profit")}">${mn < 0 ? `<i class="pl-wz" style="top:${Y(0)}%"></i>` : ""}${bars.map(b => `<div class="pl-wc"><div class="pl-wp"><i class="${b.k === "t" ? b.x < 0 ? "tn" : "t" : b.k === "s" ? "s" : b.x < 0 ? "dn" : "up"}" style="top:${Y(b.hi)}%;bottom:${(100 - +Y(b.lo)).toFixed(2)}%" title="${esc(b.l)}: ৳ ${plS(b.x)}"></i><span class="pl-wv" style="bottom:${(100 - +Y(b.hi)).toFixed(2)}%">${plS(b.x)}</span></div><small>${b.l}</small></div>`).join("")}</div>`;
  };
  /* ---------- where each 100 taka of sales goes ---------- */
  const costMix = a => {
    const s = (+a.sales || 0) + (+a.dinc || 0); if (s <= 0) return `<div class="empty sm">${bi("বিক্রি নেই, তাই ভাগ দেখানো যাচ্ছে না।", "No sales, so there is no split to show.")}</div>`;
    const parts = [[bi("ক্রয়", "Purchase"), +a.purchase || 0, "c1"], ["Direct exp.", +a.dexp || 0, "c2"], ["Indirect exp.", +a.iexp || 0, "c3"], [bi("নিজস্ব খরচ", "Own exp."), +a.xexp || 0, "c4"], [a.net >= 0 ? bi("নিট লাভ", "Net profit") : bi("নিট ক্ষতি", "Net loss"), a.net, a.net >= 0 ? "c5" : "c6"]].filter(p => p[1]);
    const tot = parts.reduce((q, p) => q + Math.abs(p[1]), 0) || 1;
    return `<div class="pl-mix" role="img" aria-label="${bi("বিক্রির ভাগ", "Split of sales")}">${parts.map(([l, x, c]) => `<i class="${c}" style="width:${(Math.abs(x) / tot * 100).toFixed(2)}%" title="${esc(l)}: ${(x / s * 100).toFixed(2)}%"></i>`).join("")}</div>
      <ul class="pl-mxl">${parts.map(([l, x, c]) => `<li><i class="${c}"></i><span>${l}</span><b class="num">${(x / s * 100).toFixed(2)}%</b><em class="num">৳ ${plS(x)}</em></li>`).join("")}</ul>
      <p class="mut sm pl-mxn">${bi(`প্রতি ৳১০০ বিক্রিতে ${a.net >= 0 ? "লাভ" : "ক্ষতি"} ৳ ${Math.abs(a.net / s * 100).toFixed(2)}`, `Out of every ৳100 of sales, ${a.net >= 0 ? "profit" : "loss"} is ৳ ${Math.abs(a.net / s * 100).toFixed(2)}`)}</p>`;
  };
  /* ---------- Statement view ---------- */
  const drawSt = () => {
    const a = plCalc(pick("cur")), b = D.R.cf ? plCalc(pick("cmp")) : null, cmp = !!D.R.cf;
    if (!a && !b) return `<div class="card"><div class="empty">${bi("এই সময়ের কোনো data নেই।", "No data for this period.")}</div></div>`;
    const rows = PL_ROWS().filter(([k]) => showRow(k, [a, b])), sb0 = a ? (+a.sales || 0) + (+a.dinc || 0) : 0; ST = { a, b, cmp, rows, sb0 };
    const tbl = `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("list")} ${esc(coName())}</h3><span class="mut sm">${D.R.ll}${cmp ? ` · ${bi("তুলনা", "vs")} ${D.R.lc}` : ""}</span></div>
      <div class="rep-scroll pl-wide"><table class="pl-t"><thead><tr><th scope="col">${bi("খাত", "Head")}</th><th scope="col" class="r">${D.R.ll} ${covNote(a)}</th><th scope="col" class="r">${bi("বিক্রির %", "% of sales")}</th>${cmp ? `<th scope="col" class="r">${D.R.lc} ${covNote(b)}</th><th scope="col" class="r">${bi("পরিবর্তন", "Change")}</th><th scope="col" class="r">%</th>` : ""}</tr></thead>
      <tbody id="pl-stb">${stBody()}</tbody></table></div>${notes([a, b])}${PL_DDK.some(k => rows.some(r => r[0] === k)) ? `<p class="mut sm pl-ddh">${ico("info")} ${bi("খাতের নামে চাপ দিলে কোম্পানি, Tally group আর ledger অনুযায়ী ভাগ দেখা যাবে।", "Tap a head to see it by company, Tally group and ledger.")}</p>` : ""}</div>`;
    if (!a) return tbl;
    return `${tiles(a, b)}${insights(a, b)}<div class="pl-grid">${tbl}<div class="pl-side">
      <div class="card pl-card"><div class="ch ch-in"><h3>${ico("chart")} ${bi("বিক্রি থেকে নিট লাভ", "Sales to net profit")}</h3></div>${waterfall(a)}</div>
      <div class="card pl-card"><div class="ch ch-in"><h3>${ico("pulse")} ${bi("প্রতি ৳১০০ বিক্রি কোথায় যায়", "Where each ৳100 of sales goes")}</h3></div>${costMix(a)}</div></div></div>`;
  };
  /* ---------- Companies view: leaderboard + side-by-side table ---------- */
  const drawCo = () => {
    const list = cos(), cmp = !!D.R.cf, every = list.map(x => ({ ...x, a: x.c ? plCalc(x.c.cur) : null, b: x.c && cmp ? plCalc(x.c.cmp) : null }));
    const cols = every.filter(c => c.n), sep = every.filter(c => !c.n && grpSeen(c.i)), tot1 = { name: bi("Combined", "Combined"), a: plCalc(all("cur")), b: cmp ? plCalc(all("cmp")) : null, tot: true };
    const idle = c => !c.n && c.a && !["sales", "purchase", "exp", "net"].some(k => +c.a[k]);   // an old book with no entry in this period
    const C = [tot1, ...cols, ...sep.filter(c => c.a && !idle(c))], rows = PL_ROWS().filter(([k]) => showRow(k, C.map(c => c.a)));
    const sk = { net: c => c.a ? c.a.net : -Infinity, sales: c => c.a ? +c.a.sales || 0 : -Infinity, margin: c => c.a && c.a.margin != null ? c.a.margin : -Infinity }[F.sort] || (c => 0);
    const rk = cols.slice().sort((x, y) => sk(y) - sk(x)), mxs = Math.max(1, ...cols.map(c => c.a ? +c.a.sales || 0 : 0));
    const card = (c, n) => idle(c) ? `<div class="pl-cc0"><b>${esc(c.name)}</b><small>${bi("এই সময়ে কোনো এন্ট্রি নেই", "No entry in this period")}${c.c.last_vdate ? ` · ${bi("শেষ", "last")} ${dmy(c.c.last_vdate)}` : ""}</small></div>` : !c.a ? `<div class="pl-cc0"><b>${esc(c.name)}</b><small>${c.c === undefined ? bi("Bridge বাকি", "Bridge pending") : bi("এই সময়ের data নেই", "No data for this period")}</small></div>`
      : `<button type="button" class="pl-cco${c.a.net < 0 ? " neg" : ""}" data-co="${c.i}" title="${bi("Statement খুলুন", "Open statement")}"><span class="pl-rk">${n}</span><span class="pl-cn">${esc(c.name)} ${covNote(c.a)}</span>
        <b class="num">৳ ${plS(c.a.net)}</b><span class="pl-cm"><span>${bi("বিক্রি", "Sales")} ৳ ${plS(c.a.sales)}</span><span>${c.a.margin == null ? "—" : c.a.margin.toFixed(2) + "%"}</span></span>
        <span class="pl-sh w"><i style="width:${((+c.a.sales || 0) / mxs * 100).toFixed(1)}%"></i></span>${cmp ? (c.b ? plBadge("net", c.a.net, c.b.net) : `<em class="pl-dl eq">${bi("তুলনা নেই", "no comparison")}</em>`) : ""}</button>`;
    const sorts = [["net", bi("নিট লাভ", "Net profit")], ["sales", bi("বিক্রি", "Sales")], ["margin", bi("মার্জিন", "Margin")]];
    return (tot1.a ? tiles(tot1.a, tot1.b) : "") + `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("grid")} ${bi("কোম্পানি র‍্যাংকিং", "Company ranking")}</h3><span class="mut sm">${D.R.ll}</span>
        <label class="pl-srt">${bi("সাজান", "Sort")} <select class="in" id="pl-srt">${sorts.map(([k, l]) => `<option value="${k}"${k === F.sort ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="pl-cgrid">${rk.map((c, j) => card(c, j + 1)).join("")}</div>
      <h4 class="grp-gh"><span>${GRP_G()[3]}</span><small class="num">${sep.length}</small></h4><div class="pl-cgrid">${sep.map(c => card(c, "•")).join("")}</div></div>
      <div class="card pl-card"><div class="ch ch-in"><h3>${ico("table")} ${bi("কোম্পানি পাশাপাশি", "Companies side by side")}</h3><span class="mut sm">${D.R.ll}${cmp ? ` · ${bi("ছোট লেখা: পরিবর্তন, তুলনা", "small: change vs")} ${D.R.lc}` : ""}</span></div>
      <div class="rep-scroll pl-wide"><table class="pl-t pl-cot"><thead><tr><th scope="col">${bi("খাত", "Head")}</th>${C.map(c => `<th scope="col" class="r${c.tot ? " pl-ct" : ""}">${esc(c.name)}${c.c === undefined && !c.tot ? `<br><small class="grp-pend">${bi("Bridge বাকি", "Bridge pending")}</small>` : c.tot ? "" : `<br>${covNote(c.a)}`}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([k, l]) => `<tr class="${k === "gross" || k === "net" ? "pl-tot" : ""}${k === "margin" ? " pl-mg" : ""}"><th scope="row">${rowLbl(k, l, tot1.a)}</th>${C.map(c => { const x = c.a ? c.a[k] : null; const [, pc] = cmp && c.b ? plChg(k, x, c.b[k]) : ["", ""], heat = (k === "net" || k === "gross") && x ? x < 0 ? " pl-hn" : " pl-hp" : "";
        return `<td class="r num${c.tot ? " pl-ct" : ""}${heat}">${c.a ? plFmt(k, x) : "—"}${pc ? `<small class="pl-sub">${pc}</small>` : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>${notes(C.map(c => c.a))}</div>`;
  };
  /* ---------- Month view: sales and net charts + table ---------- */
  const drawMo = () => {
    const a = pick("cur"), b = D.R.cf ? pick("cmp") : null, cmp = !!b;
    const am = (a && a.cov !== "none" ? a.months : []).map(plMrow), bm = (b && b.cov !== "none" ? b.months : []).map(plMrow);
    if (!am.length && !bm.length) return `<div class="card"><div class="empty">${bi("এই সময়ের কোনো data নেই।", "No data for this period.")}</div></div>`;
    const ML = m => `${PL_MON()[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`, mon = (d, i) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 7);
    /* one slot per calendar month, so a month without entries never shifts the comparison under another month */
    const slots = []; for (let i = 0; mon(D.R.from, i) <= D.R.to.slice(0, 7) || (cmp && mon(D.R.cf, i) <= D.R.ct.slice(0, 7)); i++) slots.push([mon(mon(D.R.from, i) <= D.R.to.slice(0, 7) ? D.R.from : D.R.cf, i), am.find(r => r.m === mon(D.R.from, i)), cmp ? bm.find(r => r.m === mon(D.R.cf, i)) : null]);
    while (slots.length && !slots.at(-1)[1] && !slots.at(-1)[2]) slots.pop();
    const chart = (k, lab) => {
      const cols = slots.map(([m, x, y]) => ({ l: PL_MON()[+m.slice(5) - 1], v: x ? x[k] : null, w: y ? y[k] : null, t: [x, y].filter(Boolean).map(r => `${ML(r.m)}: ৳ ${plS(r[k])}`).join(" · ") }));
      return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico(k === "net" ? "pulse" : "coins")} ${lab}</h3></div>${barChart(cols, { lab: `${lab}: ${cols.map(c => c.t).filter(Boolean).join("; ")}` })}
        <div class="lgd"><span><i class="pl-la"></i>${D.R.ll}</span>${cmp ? `<span><i class="pl-lb"></i>${D.R.lc}</span>` : ""}${k === "net" ? `<span class="mut">${bi("লাল = ক্ষতি", "red = loss")}</span>` : ""}</div></div>`; };
    const keys = [["sales", bi("বিক্রি", "Sales")], ["purchase", bi("ক্রয়", "Purchase")], ["dexp", "Direct exp."], ["gross", bi("মোট লাভ*", "Gross*")], ["iinc", "Indirect inc."], ["iexp", "Indirect exp."], ["xexp", bi("নিজস্ব খরচ*", "Own exp.*")], ["net", bi("নিট*", "Net*")]].filter(([k]) => k !== "xexp" || am.concat(bm).some(r => +r.xexp > 0));
    const tbl = (ms, lab) => { if (!ms.length) return ""; const best = ms.reduce((p, r) => r.net > p.net ? r : p), worst = ms.reduce((p, r) => r.net < p.net ? r : p);
      return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("table")} ${lab}</h3>${ms.length > 1 ? `<span class="mut sm">${bi("সেরা", "Best")} ${ML(best.m)} · ${bi("দুর্বল", "Weakest")} ${ML(worst.m)}</span>` : ""}</div><div class="rep-scroll pl-wide"><table class="pl-t pl-mt"><thead><tr><th scope="col">${bi("খাত", "Head")}</th>${ms.map(r => `<th scope="col" class="r${ms.length > 1 && r === best ? " pl-best" : ""}">${ML(r.m)}</th>`).join("")}<th scope="col" class="r pl-ct">${bi("মোট", "Total")}</th>${ms.length > 1 ? `<th scope="col" class="r">${bi("গড়", "Average")}</th>` : ""}</tr></thead>
      <tbody>${keys.map(([k, l]) => { const s = ms.reduce((q, r) => q + +(r[k] || 0), 0); return `<tr class="${k === "gross" || k === "net" ? "pl-tot" : ""}"><th scope="row">${l}</th>${ms.map(r => `<td class="r num">${plFmt(k, r[k])}</td>`).join("")}<td class="r num pl-ct">${plFmt(k, s)}</td>${ms.length > 1 ? `<td class="r num mut">${plFmt(k, s / ms.length)}</td>` : ""}</tr>`; }).join("")}</tbody></table></div></div>`; };
    return `<div class="pl-two">${chart("sales", bi("মাসভিত্তিক বিক্রি", "Sales by month"))}${chart("net", bi("মাসভিত্তিক নিট লাভ (stock ছাড়া)", "Net profit by month (before stock)"))}</div>${tbl(am, D.R.ll)}${cmp ? tbl(bm, D.R.lc) : ""}<div class="pl-notes mut sm"><p>${bi("* প্রতি মাসের লাভ stock adjustment ছাড়া (stock শুধু সময়ের শুরু আর শেষে জানা যায়)।", "* Monthly profit is before stock adjustment (stock is known only at the period ends).")}</p></div>`;
  };
  const draw = () => { if (!D) return; $("#pl-sum", v).innerHTML = sumLine(); ST = null; out.innerHTML = F.view === "co" ? drawCo() : F.view === "mo" ? drawMo() : drawSt(); if (F.view === "st") jump();
    $$("[data-co]", out).forEach(b => b.onclick = () => { F.co = b.dataset.co; $("#pl-co", v).value = F.co; setView("st"); });
    const srt = $("#pl-srt", out); if (srt) srt.onchange = () => { F.sort = srt.value; save(); draw(); }; };
  const setView = k => { F.view = k; $$("[data-v]", v).forEach(x => x.setAttribute("aria-selected", x.dataset.v === k)); save(); draw(); };
  const num = id => +$(id, v).value;
  [["#pl-y", "y"], ["#pl-fm", "fm"], ["#pl-tm", "tm"], ["#pl-cy", "cy"], ["#pl-cfm", "cfm"], ["#pl-ctm", "ctm"]].forEach(([id, k]) => $(id, v).onchange = () => { F[k] = num(id); load(); });
  $("#pl-c", v).onchange = e => { F.cmp = e.target.value; $$(".pl-cc", v).forEach(x => x.hidden = F.cmp !== "custom"); load(); };
  $("#pl-co", v).onchange = e => { F.co = e.target.value; save(); draw(); };
  $$("[data-v]", v).forEach(b => b.onclick = () => setView(b.dataset.v));
  $$("[data-q]", v).forEach(b => b.onclick = () => { const q = b.dataset.q; F.y = ty;
    if (q === "m") F.fm = F.tm = tm; else if (q === "pm") { if (tm === 1) { F.y = ty - 1; F.fm = F.tm = 12; } else F.fm = F.tm = tm - 1; }
    else if (q === "q") { F.fm = Math.floor((tm - 1) / 3) * 3 + 1; F.tm = tm; } else if (q === "ytd") { F.fm = 1; F.tm = tm; } else if (q === "fy") { F.fm = 1; F.tm = 12; } else { F.y = ty - 1; F.fm = 1; F.tm = 12; }
    $("#pl-y", v).value = F.y; $("#pl-fm", v).value = F.fm; $("#pl-tm", v).value = F.tm; load(); });
  /* ---------- A4 sheet (print and share) ---------- */
  const sheet = () => {
    const a = plCalc(pick("cur")), b = D.R.cf ? plCalc(pick("cmp")) : null, cmp = !!b, rows = PL_ROWS().filter(([k]) => showRow(k, [a, b]));
    const f = x => x === null || x === undefined ? "—" : (x < 0 ? "−" : "") + money0(Math.abs(x)), fk = (k, x) => k === "margin" ? (x == null ? "—" : x.toFixed(2) + "%") : f(x);
    const body = rows.map(([k, l, sg]) => { const x = a ? a[k] : null, y = b ? b[k] : null, c = cmp && k !== "margin" ? plD(k, x, y) : null, tot = k === "gross" || k === "net";
      return `<tr${tot ? ' style="font-weight:700;background:#eaf3f9"' : ""}><td>${sg === -1 ? "− " : sg === 1 && k !== "sales" ? "+ " : ""}${String(rowLbl(k, l, a || b)).replace(/<[^>]+>/g, "")}</td><td class="r">${fk(k, x)}</td>${cmp ? `<td class="r">${fk(k, y)}</td><td class="r">${c ? (c.d > 0 ? "+" : c.d < 0 ? "−" : "") + money0(Math.abs(c.d)) : ""}</td>` : ""}</tr>`; }).join("");
    const st = repBox(`${esc(coName())} · ${D.R.ll}${cmp ? ` vs ${D.R.lc}` : ""}`, [bi("খাত", "Head"), D.R.ll, ...(cmp ? [D.R.lc, bi("পরিবর্তন", "Change")] : [])], body);
    const coBox = F.co === "all" ? repBox(bi("কোম্পানি অনুযায়ী", "By company"), [bi("কোম্পানি", "Company"), bi("বিক্রি", "Sales"), bi("মোট লাভ", "Gross"), bi("নিট", "Net"), bi("মার্জিন", "Margin")],
      scope().map(x => ({ n: x.name, p: x.c ? plCalc(x.c.cur) : null })).filter(x => x.p).sort((p, q) => q.p.net - p.p.net).map(x => `<tr><td>${esc(x.n)}</td><td class="r">${f(x.p.sales)}</td><td class="r">${f(x.p.gross)}</td><td class="r">${f(x.p.net)}</td><td class="r">${x.p.margin == null ? "—" : x.p.margin.toFixed(2) + "%"}</td></tr>`).join("")) : "";
    const kpi = a ? repKpi([[bi("বিক্রি", "Sales"), "৳ " + plS(a.sales), "k1"], [bi("মোট লাভ", "Gross profit"), "৳ " + plS(a.gross)], [a.net < 0 ? bi("নিট ক্ষতি", "Net loss") : bi("নিট লাভ", "Net profit"), "৳ " + plS(a.net), a.net < 0 ? "k2" : "k3"], [bi("নিট মার্জিন", "Net margin"), a.margin == null ? "—" : a.margin.toFixed(2) + "%"]]) : "";
    return repSheet("pl-sheet", bi("লাভ-ক্ষতি · Profit & Loss", "Profit & Loss"), D.R.from, D.R.to > t && D.R.from <= t ? t : D.R.to, kpi, repOne(st) + (coBox ? repOne(coBox) : ""), a && !a.stock ? bi("লাভ stock adjustment ছাড়া। Tally mirror থেকে।", "Profit before stock adjustment. From the Tally mirror.") : bi("Tally mirror থেকে।", "From the Tally mirror."));
  };
  const fname = () => `Profit_Loss_${F.co === "all" ? "Group" : GRP_CO[+F.co][1].replace(/[^A-Za-z0-9]+/g, "_")}_${D.R.from}_${D.R.to}`;
  $("#pl-pdf", v).onclick = () => { if (!D) return toast(bi("ডাটা নেই", "No data"), "err"); printSheet(sheet(), fname()); };
  $("#pl-sh", v).onclick = async () => { if (!D) return toast(bi("ডাটা নেই", "No data"), "err"); const a = plCalc(pick("cur"));
    await ptShareSheet(sheet(), fname(), `${coName().replace(/<[^>]+>/g, "")} · ${D.R.ll}${a ? ` · ${bi("বিক্রি", "Sales")} ৳ ${plS(a.sales)} · ${a.net < 0 ? bi("নিট ক্ষতি", "Net loss") : bi("নিট লাভ", "Net profit")} ৳ ${plS(a.net)}` : ""}`); };
  $("#pl-x", v).onclick = async () => {
    if (!D) return toast(bi("ডাটা নেই", "No data"), "err");
    const nm = x => x.n ? x.name : `${x.name} (${bi("মোটে নেই", "not in total")})`, list = cos().filter(x => grpSeen(x.i)), cmp = !!D.R.cf, hd = PL_ROWS().map(([k, l]) => [k, l.replace(/<[^>]+>/g, "")]), val = (p, k) => p ? (p[k] == null ? "" : k === "margin" ? +p[k].toFixed(2) : Math.round(p[k])) : "";
    const st = [[bi("কোম্পানি", "Company"), bi("খাত", "Head"), D.R.ll, ...(cmp ? [D.R.lc] : [])]];
    [...list.map(x => [nm(x), x.c && plCalc(x.c.cur), x.c && cmp && plCalc(x.c.cmp)]), ["Combined", plCalc(all("cur")), cmp && plCalc(all("cmp"))]].forEach(([n, a, b]) => hd.forEach(([k, l]) => st.push([n, l, val(a, k), ...(cmp ? [val(b, k)] : [])])));
    const mo = [[bi("কোম্পানি", "Company"), bi("মাস", "Month"), "Sales", "Direct Incomes", "Purchase", "Direct Expenses", "Indirect Incomes", "Indirect Expenses", "Own expense groups (approx.)"]];
    list.forEach(x => ["cur", "cmp"].forEach(w => ((x.c && x.c[w] && x.c[w].months) || []).forEach(r => mo.push([nm(x), r.m, ...["sales", "dinc", "purchase", "dexp", "iinc", "iexp", "xexp"].map(k => Math.round(+r[k] || 0))]))));
    await exportXlsx({ "P&L": st, Monthly: mo }, `${fname()}.xlsx`);
  };
  tlPage(load); load();
}
