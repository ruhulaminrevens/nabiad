/* NABIAD company-wise ROI (v6.283): the Command Center page that shows how much each company earns on the money the group has in it.
   Investment (month by month), net profit, ROI after and before interest, customer dues with debtor days, stock.
   Admin + Boss; the Admin also keeps the list of ledgers behind the figures. Data: group_roi() (schema_group_roi.sql).
   Loaded after pl.js (uses plS, PL_MON, plLast, plP2, GRP_CO, tallyCached; printSheet, repSheet, repBox, repKpi from collection.js; ptShareSheet from parties.js). */

const ROI_KEY = "nabiad_roi";
const ROI_CHAWK = GRP_CO.findIndex(([re]) => re.test("Nabiad-ChawkBazar"));
const roiDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;

/* All figures of one company from group_roi(). The one place where ROI is worked out:
     profit since the books began  P = cum + stock           (cum = every P&L ledger, before stock; opening stock on a ledger, stock0, is taken off)
     investment on a date          I = hq + P                (hq = net of all group ledgers)
     ROI of the period             = (P at the end - P at the start) / average of the month-end I
   Only whole months that have a closing stock count ("closed"); an open month never changes the ROI. A figure that cannot be worked out is null. */
function roiCalc(c, pTo) {
  if (!c || !c.ready || !c.open || !(c.rows || []).length) return null;
  const N = x => x === null || x === undefined ? null : +x, s0 = +(c.stock0 || 0), P = r => N(r.stock) === null ? null : +r.cum + +r.stock - s0;
  const open = { ...c.open, p: P(c.open) ?? (c.open.start ? +c.open.cum : null) };
  const months = c.rows.map((r, i) => {
    const p = P(r), prev = i ? P(c.rows[i - 1]) : open.p, inv = p === null ? null : +r.hq + p, net = r.whole && p !== null && prev !== null ? p - prev : null;
    const pre = net === null ? null : net + +r.interest;
    return { m: r.m, f: r.f, t: r.t, whole: r.whole, closed: net !== null, sales: +r.sales, before: +r.profit, interest: +r.interest, debt: N(r.debt), stock: N(r.stock), hq: +r.hq, p, inv, net, pre,
      roi: net !== null && inv > 0 ? net / inv * 100 : null, roiPre: pre !== null && inv > 0 ? pre / inv * 100 : null, dso: N(r.debt) !== null && r.sales > 0 ? +r.debt / +r.sales * roiDays(r.f, r.t) : null, gap: +r.hq + +r.cum + +r.oth };
  });
  /* the closed stretch: from the first closed month up to the last month before a gap */
  const i0 = months.findIndex(r => r.closed); let i1 = i0; while (i0 >= 0 && i1 + 1 < months.length && months[i1 + 1].closed) i1++;
  const S = (a, k) => a.reduce((q, r) => q + r[k], 0), last = months[months.length - 1];
  let fin = null;
  if (i0 >= 0) {
    const ms = months.slice(i0, i1 + 1), end = ms[ms.length - 1], net = S(ms, "net"), interest = S(ms, "interest"), avg = S(ms, "inv") / ms.length, days = roiDays(ms[0].f, end.t);
    const pc = x => avg > 0 ? x / avg * 100 : null, yr = x => x === null ? null : x * 365 / days;
    fin = { from: ms[0].f, to: end.t, n: ms.length, days, net, interest, pre: net + interest, avg, inv: end.inv, hq: end.hq, p: end.p, stock: end.stock, sales: S(ms, "sales"),
      roi: pc(net), roiPre: pc(net + interest), roiY: yr(pc(net)), roiPreY: yr(pc(net + interest)), noInterest: interest > 0 ? ms.filter(r => !r.interest).map(r => r.m) : [] };
  }
  /* sales and dues run to the last day of the range, or to the last Tally voucher when that is earlier */
  const end = [last.t, c.last_vdate, pTo].filter(Boolean).sort()[0], from = months[0].f, days = Math.max(1, roiDays(from, end)), sales = S(months, "sales");
  const st = [...months].reverse().find(r => r.stock !== null);
  return { months, fin, from, end, days, sales, debt: last.debt, dso: last.debt !== null && sales > 0 ? last.debt / sales * days : null, stock: st ? st.stock : null, stockAt: st ? st.t : null,
    openMonths: months.slice(i1 + 1).map(r => r.m), noOpen: open.p === null, gap: months.reduce((q, r) => Math.abs(r.gap) > Math.abs(q) ? r.gap : q, 0), lost: (c.rules || []).filter(r => !r.found), noOpenings: c.openings === false };
}

/* made-up figures for the demo: only Chawkbazar has its ledger list, as on the first day */
function roiDemo(from, to) {
  const names = ["Nabiad-Cash & Bank", "Nabiad Distribution Ltd.", "Niramoy Traders", "Nabiad-ChawkBazar-2026", "N.Zaman Ch.", "N.Zaman Veg.", "Nabiad Savar Coil Factory", "Nabiad Detergent Factory", "Lalmatia Depo", "Nabiad New Factory-Vulta, Gausia", "Nabiad CM Factory", "Nabiad-RM Factory-Vulta, Gausia", "Nabiad Sub-Contact Cosmetics", "EZ Trade Link", "NABIAD-CASH & BANK", "Dragon Mart-Dubai", "NZ Corporation", "MD. NURUZZAMAN"];
  const now = today(), y0 = `${now.slice(0, 4)}-01-01`, rows = [];
  let hq = 4.4e7, cum = -1.6e7, stock = 1.64e7, open = { t: from, start: from <= y0, hq: 0, cum: 0, debt: 0, oth: 0, stock: null };
  for (let d = new Date(y0 + "T00:00:00Z"), i = 0; d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1), i++) {
    const m = d.toISOString().slice(0, 7), me = plLast(+m.slice(0, 4), +m.slice(5, 7)), f = m + "-01" < from ? from : m + "-01", t = me > to ? to : me, w = 1 + Math.sin(i * 1.7) * 0.2;
    const sales = Math.round(9.2e6 * w), interest = me > now ? 0 : 165000 + i * 2000, net = Math.round(5.2e5 * w - (i === 5 ? 9.5e5 : 0)), dStock = Math.round(Math.cos(i * 1.3) * 2.1e6), before = net - dStock;
    cum += before; stock += dStock; hq += Math.round(Math.sin(i * 0.9) * 1.5e6);
    const debt = Math.round(1.25e7 + Math.sin(i) * 2e6), st = me <= to && me < now ? stock : null, r = { m, f, t, whole: f === m + "-01" && t === me, sales, profit: before, interest, hq, cum, debt, oth: -hq - cum, stock: st };
    if (me < from) open = { t: me, start: false, hq, cum, debt, oth: -hq - cum, stock: st }; else rows.push(r);
  }
  const rules = [["ledger", "NABIAD-CASH & BANK", "group"], ["ledger", "Nabiad Distribution LTD.", "group"], ["group", "ChawkBazar Debtors", "debtors"], ["ledger", "Bank Interest on Loan Payment", "interest"], ["ledger", "ROI Interest Exp.", "interest"]].map(([kind, name, role]) => ({ kind, name, role, found: true }));
  return { from, to, refreshed_at: new Date(Date.now() - 6e5).toISOString(), companies: names.map((company, i) => i === ROI_CHAWK ? { company, first_vdate: y0, last_vdate: now < to ? now : to, ready: true, tree: true, rules, open, rows } : { company, first_vdate: "2023-01-01", last_vdate: now, ready: false, tree: true, rules: [], open: null, rows: [] }) };
}

const ROI_ROLE = () => ({ group: bi("Group-এর ledger (Investment)", "Group ledgers (investment)"), debtors: bi("Customer-এর বাকি", "Customer dues"), interest: bi("Interest খরচ", "Interest cost") });
/* Admin: which ledgers are group money, customers and interest */
function roiRules(c, name, done) {
  let rules = c.rules.map(r => ({ ...r }));
  const roles = ROI_ROLE(), row = r => `<li><span>${esc(r.name)}${r.kind === "group" ? ` <small class="mut">${bi("(পুরো group)", "(whole group)")}</small>` : ""}${r.found ? "" : ` <em class="pl-cov none">${bi("Tally-তে নেই", "not in Tally")}</em>`}</span><button type="button" class="btn sm" data-del="${rules.indexOf(r)}" aria-label="${esc(bi(`${r.name} বাদ দিন`, `Remove ${r.name}`))}">${ico("x")}</button></li>`;
  const list = () => Object.entries(roles).map(([k, l]) => { const a = rules.filter(r => r.role === k); return `<h4>${l}</h4>${a.length ? `<ul class="ro-rl">${a.map(row).join("")}</ul>` : `<p class="mut sm">${bi("কিছু নেই", "None")}</p>`}`; }).join("");
  modal(`<h2>${bi("ROI-এর ledger তালিকা", "ROI ledger list")} · ${esc(name)}</h2>
    <p class="mut sm">${bi("কোন ledger কোন হিসাবে যাবে তা এখানে ঠিক হয়। Tally-তে কিছু বদলায় না।", "This decides which ledger goes where. Nothing changes in Tally.")}</p>
    <div id="ro-l">${list()}</div>
    <h4>${bi("নতুন যোগ করুন", "Add")}</h4>
    <div class="ro-add"><select class="in" id="ro-role" aria-label="${bi("কোন হিসাবে", "Part")}">${Object.entries(roles).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
      <select class="in" id="ro-kind" aria-label="${bi("Ledger না group", "Ledger or group")}"><option value="ledger">Ledger</option><option value="group">${bi("পুরো group", "Whole group")}</option></select>
      <input class="in" id="ro-name" list="ro-names" autocomplete="off" placeholder="${bi("Tally-র নাম লিখুন (কমপক্ষে ৩ অক্ষর)", "Type the Tally name (3+ letters)")}" aria-label="${bi("Tally-র নাম", "Tally name")}"><datalist id="ro-names"></datalist></div>
    <div class="modal-actions"><button type="button" class="btn" id="ro-x">${bi("বন্ধ", "Close")}</button><button type="button" class="btn pri" id="ro-ok">${ico("plus")} ${bi("যোগ করুন", "Add")}</button></div>`, (root, close) => {
    const box = $("#ro-l", root), nm = $("#ro-name", root), kd = $("#ro-kind", root), rl = $("#ro-role", root);
    const set = async (r, on) => { if (!DEMO) { const { error } = await sb.rpc("group_roi_set_rule", { p_company: c.company, p_kind: r.kind, p_name: r.name, p_role: r.role, p_on: on }); if (error) throw error; } done(); };   // the page behind follows every change
    box.onclick = async e => { const b = e.target.closest("[data-del]"); if (!b) return; const r = rules[+b.dataset.del];
      if (!b.classList.contains("bad")) { b.classList.add("bad"); b.textContent = bi("বাদ দেব?", "Remove?"); return; }
      b.disabled = true; try { await set(r, false); rules = rules.filter(x => x !== r); box.innerHTML = list(); } catch (x) { b.disabled = false; toast(x.message || String(x), "err"); } };
    let seq = 0; const find = async () => { const q = nm.value.trim(), my = ++seq; if (q.length < 3 || DEMO) return;
      const { data } = await sb.from(kd.value === "group" ? "tally_groups" : "tally_ledgers").select("name").eq("company", c.company).ilike("name", `%${q.replace(/[%_\\]/g, "\\$&")}%`).order("name").limit(30);
      if (my === seq && root.isConnected) $("#ro-names", root).innerHTML = (data || []).map(x => `<option value="${esc(x.name)}"></option>`).join(""); };
    let tm; nm.oninput = () => { clearTimeout(tm); tm = setTimeout(find, 250); }; kd.onchange = find;
    $("#ro-x", root).onclick = close;
    $("#ro-ok", root).onclick = async e => { const r = { kind: kd.value, name: nm.value.trim(), role: rl.value, found: true }, b = e.currentTarget; if (!r.name) return nm.focus();
      if (rules.some(x => x.kind === r.kind && x.name === r.name && x.role === r.role)) return toast(bi("আগেই তালিকায় আছে", "Already on the list"), "err");
      b.disabled = true; try { await set(r, true); rules.push(r); box.innerHTML = list(); nm.value = ""; } catch (x) { toast(/no such ledger/.test(x.message || "") ? bi("Tally-তে হুবহু এই নামে কিছু নেই", "Nothing in Tally has exactly this name") : x.message || String(x), "err"); } b.disabled = false; };
  });
}

async function vRoi(v) {
  const t = today(), ty = +t.slice(0, 4), tm = +t.slice(5, 7), mStart = m => m + "-01", mEnd = m => plLast(+m.slice(0, 4), +m.slice(5, 7));
  const shift = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); }, cur = t.slice(0, 7);
  const Q = { m: [mStart(cur), t], pm: [mStart(shift(cur, -1)), mEnd(shift(cur, -1))], q: [mStart(`${ty}-${plP2(Math.floor((tm - 1) / 3) * 3 + 1)}`), t], ytd: [`${ty}-01-01`, t], ly: [`${ty - 1}-01-01`, `${ty - 1}-12-31`] };
  const QL = { m: bi("এই মাস", "This month"), pm: bi("গত মাস", "Last month"), q: bi("এই কোয়ার্টার", "This quarter"), ytd: bi("বছর শুরু থেকে", "Year to date"), ly: bi("গত বছর", "Last year") };
  let F = { q: "ytd", from: "", to: "", co: ROI_CHAWK, view: "one" };
  try { F = { ...F, ...JSON.parse(localStorage.getItem(ROI_KEY) || "{}") }; } catch { }
  if (Q[F.q]) [F.from, F.to] = Q[F.q]; else if (!/^\d{4}-\d\d-\d\d$/.test(F.from) || !/^\d{4}-\d\d-\d\d$/.test(F.to) || F.from > F.to) { F.q = "ytd"; [F.from, F.to] = Q.ytd; }
  if (!grpSeen(F.co)) F.co = ROI_CHAWK;
  const save = () => { try { localStorage.setItem(ROI_KEY, JSON.stringify(F)); } catch { } };
  const canEdit = S.me?.role === "admin" && !S.viewAs;
  v.innerHTML = head(bi("কোম্পানিভিত্তিক ROI", "Company ROI"), `<button class="btn" id="ro-xl">${ico("dl")} Excel</button><button class="btn" id="ro-pdf">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn" id="ro-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>${canEdit ? `<button class="btn" id="ro-set">${ico("sliders")} ${bi("Ledger তালিকা", "Ledger list")}</button>` : ""}`) +
    `<div class="card noprint pl-cmd">
      <div class="pl-cmd-top">
        <div class="seg mini-seg pl-q" role="group" aria-label="${bi("দ্রুত সময়", "Quick period")}">${Object.entries(QL).map(([k, l]) => `<button type="button" class="chip" data-q="${k}">${l}</button>`).join("")}</div>
        <div class="pl-seg" role="tablist" aria-label="${bi("দেখার ধরন", "View")}">${[["one", "pulse", bi("এক কোম্পানি", "One company")], ["mo", "chart", bi("মাসভিত্তিক", "By month")], ["co", "grid", bi("পাশাপাশি", "Side by side")]].map(([k, ic, l]) => `<button type="button" data-v="${k}" role="tab" aria-selected="${k === F.view}">${ico(ic)} ${l}</button>`).join("")}</div>
      </div>
      <div class="ro-f">
        <div class="ro-nav"><label class="f" for="ro-m">${bi("এক মাস", "One month")}</label><div class="dnav"><button type="button" class="btn" id="ro-pv" aria-label="${bi("আগের মাস", "Previous month")}">‹ ${bi("আগের", "Prev")}</button><input class="in" type="month" id="ro-m" max="${cur}"><button type="button" class="btn" id="ro-nx" aria-label="${bi("পরের মাস", "Next month")}">${bi("পরের", "Next")} ›</button></div></div>
        <div><label class="f" for="ro-fr">${bi("থেকে", "From")}</label><input class="in" type="date" id="ro-fr" max="${t}"></div>
        <div><label class="f" for="ro-to">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="ro-to" max="${t}"></div>
        <div class="pl-fco"><label class="f" for="ro-co">${bi("কোম্পানি", "Company")}</label><select class="in" id="ro-co">${grpOpts(F.co)}</select></div>
      </div>
      <div class="pl-sum" id="ro-sum" aria-live="polite"></div>
    </div>
    <div id="pl-out"><div class="card"><div class="skel" style="height:320px"></div></div></div>`;
  const out = $("#pl-out", v); let D = null, seq = 0;
  const pct = x => x === null || x === undefined ? "—" : `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}%`, tk = x => x === null || x === undefined ? "—" : "৳ " + plS(x), full = x => x === null || x === undefined ? `<span class="mut">${bi("নেই", "none")}</span>` : (x < 0 ? "−" : "") + money0(Math.abs(x));
  const ML = m => `${PL_MON()[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`, dN = x => x === null ? "—" : `${Math.round(x)} ${bi("দিন", "days")}`;
  const cos = () => GRP_CO.map(([re, name], i) => { const c = (D.companies || []).find(x => re.test(x.company)); return { i, name, c, a: roiCalc(c, F.to) }; });
  const one = () => cos()[F.co];
  /* why a company has no figures */
  const why = x => !x.c ? bi("এই company-র Tally data এখনো app-এ আসে না।", "This company's Tally data does not reach the app yet.") : !x.c.ready && !x.c.tree ? bi("এই company-র Tally group তালিকা এখনো app-এ আসেনি।", "This company's Tally group list has not reached the app yet.") : !x.c.ready ? bi("এই company-র কোন ledger গুলো investment, তা এখনো owner নিশ্চিত করেননি। তাই অনুমান করে কোনো অঙ্ক দেখানো হচ্ছে না।", "The owner has not confirmed which ledgers of this company are investment yet, so no figure is guessed.") : bi("এই সময়ের কোনো data নেই।", "No data for this period.");
  const finWhy = a => a.noOpen ? bi("শুরুর stock নেই", "no opening stock") : bi("মাস শেষ হয়নি বা stock নেই", "month still open, or no stock");

  const load = async fresh => {
    save(); $$("[data-q]", v).forEach(b => { b.classList.toggle("on", b.dataset.q === F.q); b.setAttribute("aria-pressed", b.dataset.q === F.q); });
    $("#ro-fr", v).value = F.from; $("#ro-to", v).value = F.to; const m1 = F.from.slice(0, 7) === F.to.slice(0, 7) ? F.to.slice(0, 7) : ""; $("#ro-m", v).value = m1; $("#ro-nx", v).disabled = (m1 || F.to.slice(0, 7)) >= cur;
    const my = ++seq, key = `roi:${F.from}:${F.to}`; if (fresh) dropCache("roi:"); out.innerHTML = `<div class="card"><div class="skel" style="height:320px"></div></div>`;
    let r; try { r = DEMO ? { data: roiDemo(F.from, F.to) } : await tallyCached(key, () => sb.rpc("group_roi", { p_from: F.from, p_to: F.to })); } catch (e) { r = { error: e }; }
    if (my !== seq || !out.isConnected) return;
    if (r.error || !r.data) { const miss = r.error && (r.error.code === "PGRST202" || /could not find the function/i.test(r.error.message || "")); D = null; $("#ro-sum", v).innerHTML = "";
      out.innerHTML = `<div class="card"><div class="empty">${miss ? bi("ROI এখনো চালু হয়নি (SQL বাকি: schema_group_roi.sql)।", "ROI is not set up yet (SQL pending: schema_group_roi.sql).") : bi("তথ্য আনা যায়নি।", "Could not load.")}</div></div>`; return; }
    D = r.data; draw();
  };
  const sumLine = () => { const x = one(), a = x.a, lv = x.c && x.c.last_vdate;
    return `<span class="pl-pill pri">${ico("cal")} ${dmy(F.from)} – ${dmy(F.to)}</span>${F.view === "co" ? "" : `<span class="pl-pill">${ico("grid")} ${esc(x.name)}</span>`}
      ${F.view !== "co" && a && a.fin ? `<span class="pl-pill gr">${ico("check")} ${bi("ROI চূড়ান্ত", "ROI final to")} ${dmy(a.fin.to)}${bi(" পর্যন্ত", "")}</span>` : ""}
      ${F.view !== "co" && lv ? `<span class="pl-pill ${lv < F.to ? "am" : "gr"}">${ico("refresh")} ${bi("Tally data", "Tally data to")} ${dmy(lv)}</span>` : ""}
      <span class="pl-pill mut">${ico("clock")} ${bi("হালনাগাদ", "Updated")} ${D.refreshed_at ? relTime(D.refreshed_at) : "—"}</span>`; };

  /* ---------- tiles ---------- */
  const tiles = a => {
    const f = a.fin, no = finWhy(a), sp = k => plSpark(a.months.map(r => r[k]).filter(x => x !== null));
    const T = (cls, ic, lab, val, sub, k) => `<div class="pl-k ${cls}"><div class="pl-kh"><span class="si">${ico(ic)}</span><small>${lab}</small></div><b class="num">${val}</b><i class="pl-ks" title="${esc(sub)}">${sub}</i>${k ? `<div class="pl-kf">${sp(k)}</div>` : ""}</div>`;
    const yr = x => f.days >= 360 && f.days <= 370 ? "" : `${bi("বছরে", "yearly")} ≈ ${pct(x)}`;
    return `<div class="pl-kpi ro-kpi">${[
      T("s", "wallet", bi("গড় Investment", "Average investment"), f ? tk(f.avg) : "—", f ? `${bi("শেষে", "at the end")} ${tk(f.inv)}` : no, "inv"),
      T("g" + (f && f.net < 0 ? " neg" : ""), "trend", f && f.net < 0 ? bi("নিট ক্ষতি", "Net loss") : bi("নিট লাভ", "Net profit"), f ? tk(f.net) : "—", f ? `${bi("Interest", "Interest")} ${tk(f.interest)}` : no, "net"),
      T("n" + (f && f.roi < 0 ? " neg" : ""), "pulse", bi("ROI (interest-এর পরে)", "ROI after interest"), f ? pct(f.roi) : "—", f ? yr(f.roiY) : no, "roi"),
      T("m" + (f && f.roiPre < 0 ? " neg" : ""), "chart", bi("ROI (interest-এর আগে)", "ROI before interest"), f ? pct(f.roiPre) : "—", f ? yr(f.roiPreY) : no, "roiPre"),
      T("p", "users", bi("Customer বাকি", "Customer dues"), tk(a.debt), a.debt === null ? bi("Customer group ঠিক করা হয়নি", "no customer group set") : dmy(a.end), "debt"),
      T("e", "clock", bi("বাকি কত দিনের", "Debtor days"), dN(a.dso), a.dso === null ? bi("বিক্রি নেই", "no sales") : bi("বিক্রির তুলনায়", "of sales"), "dso"),
      T("p", "ivbox", "Stock", tk(a.stock), a.stockAt ? dmy(a.stockAt) : bi("এই সময়ে নেই", "none in this period"), "stock"),
      T("s", "coins", bi("বিক্রি", "Sales"), tk(a.sales), `${a.days} ${bi("দিনে", "days")}`, "sales")].join("")}</div>`;
  };
  /* ---------- notes ---------- */
  /* anything here means the figures may be wrong: shown in every view and on every export */
  const alerts = a => {
    const L = [];
    if (a.lost.length) L.push(["rd", "alert", bi(`তালিকার এই নাম এখন Tally-তে নেই: ${a.lost.map(r => esc(r.name)).join(", ")}। নাম বদলালে তালিকাও বদলাতে হবে, না হলে হিসাব ভুল হবে।`, `Not in Tally any more: ${a.lost.map(r => esc(r.name)).join(", ")}. Update the ledger list, or the figures will be wrong.`)]);
    if (Math.abs(a.gap) >= 1) L.push(["rd", "alert", bi(`খাতার দুই দিকে ৳ ${plS(Math.abs(a.gap))} অমিল। শুরুর opening entry অসম্পূর্ণ থাকতে পারে।`, `The two sides of the books differ by ৳ ${plS(Math.abs(a.gap))}. Opening entries may be incomplete.`)]);
    if (a.noOpenings) L.push(["rd", "alert", bi("Tally থেকে opening balance আসেনি, তাই হিসাব অসম্পূর্ণ হতে পারে।", "Opening balances have not come from Tally, so the figures may be incomplete.")]);
    return L;
  };
  const noteHtml = L => L.length ? `<div class="pl-ins" role="list">${L.map(([c, ic, x]) => `<div class="pl-in ${c}" role="listitem"><span>${ico(ic)}</span><p>${x}</p></div>`).join("")}</div>` : "";
  const notes = a => {
    const L = alerts(a), f = a.fin;
    if (a.noOpen && !f) L.push(["am", "ivbox", bi(`${dmy(D.from)}-এর আগের দিনের stock নেই, তাই এই সময়ের লাভ বের করা যাচ্ছে না। মাসের ১ তারিখ থেকে সময় বাছুন।`, `There is no stock figure for the day before ${dmy(D.from)}, so profit cannot be worked out. Start from the 1st of a month.`)]);
    else if (a.openMonths.length) L.push(["am", "clock", f ? bi(`${a.openMonths.map(ML).join(", ")} এখনো বন্ধ হয়নি (stock বাকি), তাই লাভ আর ROI ${dmy(f.to)} পর্যন্ত। বিক্রি আর বাকি ${dmy(a.end)} পর্যন্ত।`, `${a.openMonths.map(ML).join(", ")} is not closed yet (stock pending), so profit and ROI run to ${dmy(f.to)}. Sales and dues run to ${dmy(a.end)}.`)
      : bi("এই সময়ে কোনো বন্ধ হওয়া মাস নেই (stock বাকি), তাই ROI দেখানো যাচ্ছে না।", "No closed month in this period (stock pending), so there is no ROI yet.")]);
    if (f && f.from > a.from) L.push(["am", "cal", bi(`সময়টা মাসের মাঝখান থেকে শুরু, তাই লাভ আর ROI ${dmy(f.from)} থেকে ধরা হয়েছে।`, `The range starts inside a month, so profit and ROI are counted from ${dmy(f.from)}.`)]);
    if (f && f.noInterest.length) L.push(["am", "coins", bi(`${f.noInterest.map(ML).join(", ")}-এ কোনো interest entry নেই; পরে বসলে ROI কমবে।`, `No interest entry in ${f.noInterest.map(ML).join(", ")}; ROI will fall when it is posted.`)]);
    if (f && f.avg <= 0) L.push(["am", "info", bi("গড় investment শূন্য বা ঋণাত্মক, তাই ROI-এর শতকরা হয় না।", "The average investment is zero or negative, so a percentage has no meaning.")]);
    const ms = a.months.filter(r => r.closed); if (ms.length > 2) { const b = ms.reduce((p, r) => r.net > p.net ? r : p), w = ms.reduce((p, r) => r.net < p.net ? r : p);
      L.push([w.net < 0 ? "rd" : "gr", "trend", bi(`সবচেয়ে ভালো মাস ${ML(b.m)} (${tk(b.net)}), সবচেয়ে দুর্বল ${ML(w.m)} (${tk(w.net)})।`, `Best month ${ML(b.m)} (${tk(b.net)}), weakest ${ML(w.m)} (${tk(w.net)}).`)]); }
    return noteHtml(L);
  };
  /* ---------- the sum, line by line ---------- */
  const steps = f => [[bi("Group-এর নিট টাকা", "Net group money"), f.hq], [bi("জমা লাভ (খাতার শুরু থেকে, stock সহ)", "Accumulated profit (since the books began, with stock)"), f.p, "p"], [`${bi("Investment", "Investment")} · ${dmy(f.to)}`, f.inv, "e"],
    [bi(`গড় Investment (${f.n} মাসের শেষের গড়)`, `Average investment (${f.n} month ends)`), f.avg], [`${bi("নিট লাভ", "Net profit")} · ${dmy(f.from)} – ${dmy(f.to)}`, f.net, "e"], [bi("Interest খরচ", "Interest cost"), f.interest, "p"], [bi("Interest-এর আগের লাভ", "Profit before interest"), f.pre, "e"]];
  const rates = f => [[bi("ROI (interest-এর পরে)", "ROI after interest"), f.roi, f.roiY], [bi("ROI (interest-এর আগে)", "ROI before interest"), f.roiPre, f.roiPreY]];
  const how = a => { const f = a.fin; if (!f) return "";
    return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("list")} ${bi("ROI কীভাবে এলো", "How the ROI is worked out")}</h3></div><div class="rep-scroll"><table class="pl-t ro-how"><tbody>
      ${steps(f).map(([l, x, k]) => `<tr class="${k === "e" ? "pl-tot" : ""}${x < 0 ? " neg" : ""}"><th scope="row"><span class="pl-sg ${k || ""}">${k === "p" ? "+" : k === "e" ? "=" : ""}</span>${l}</th><td class="r num">${full(x)}</td></tr>`).join("")}
      ${rates(f).map(([l, x, y]) => `<tr class="pl-tot"><th scope="row"><span class="pl-sg e">%</span>${l}</th><td class="r num">${pct(x)}<small class="pl-sub">${bi("বছরে", "yearly")} ≈ ${pct(y)}</small></td></tr>`).join("")}</tbody></table></div>
      <div class="pl-notes mut sm"><p>${bi("ROI = লাভ ÷ গড় investment। শুধু বন্ধ হওয়া মাস ধরা হয়। Tally mirror থেকে; বাতিল আর মুছে ফেলা voucher বাদ।", "ROI = profit ÷ average investment. Only closed months count. From the Tally mirror; cancelled and deleted vouchers left out.")}</p></div></div>`; };
  /* ---------- month charts ---------- */
  const chart = (a, k, lab, ic, fmt) => { const ms = a.months, mx = Math.max(...ms.map(r => Math.abs(r[k] || 0)), 1e-9), [f, u] = barFmt(ms.map(r => r[k]), fmt === pct), h = r => Math.max(2, Math.abs(r[k]) / mx * 100);
    return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico(ic)} ${lab}</h3><span class="mut sm">${u}</span></div><div class="pl-bars${ms.length > 13 ? " many" : ""}" role="img" aria-label="${esc(`${lab}: ${ms.filter(r => r[k] !== null).map(r => `${ML(r.m)} ${fmt(r[k])}`).join(", ")}`)}">${ms.map(r => `<div class="pl-bc" title="${ML(r.m)}: ${r[k] === null ? bi("নেই", "none") : fmt(r[k])}">${r[k] === null ? `<i class="nil"></i>` : `<i class="${r[k] < 0 ? "neg" : ""}" style="height:${h(r)}%"></i><b class="bv num${r[k] < 0 ? " neg" : ""}" style="bottom:${h(r)}%">${f(r[k])}</b>`}<small>${PL_MON()[+r.m.slice(5, 7) - 1]}</small></div>`).join("")}</div>
      <div class="lgd"><span class="mut">${k === "net" || k === "roi" ? bi("লাল = ক্ষতি; ফাঁকা = মাস বন্ধ হয়নি", "red = loss; empty = month not closed") : bi("মাসের শেষে", "at the month end")}</span></div></div>`; };
  const drawOne = a => tiles(a) + notes(a) + `<div class="pl-two">${how(a) || chart(a, "sales", bi("মাসভিত্তিক বিক্রি", "Sales by month"), "coins", tk)}<div class="pl-side ro-side">${chart(a, "roi", bi("মাসের ROI", "ROI by month"), "pulse", pct)}${chart(a, "debt", bi("Customer বাকি", "Customer dues"), "users", tk)}</div></div>`;
  const COLS = () => [["sales", bi("বিক্রি", "Sales"), full], ["net", bi("নিট লাভ", "Net profit"), full], ["interest", "Interest", full], ["pre", bi("Interest-এর আগে", "Before interest"), full], ["inv", "Investment", full], ["roi", "ROI", x => x === null ? full(null) : pct(x)], ["roiPre", bi("ROI (আগে)", "ROI before"), x => x === null ? full(null) : pct(x)], ["debt", bi("Customer বাকি", "Dues"), full], ["dso", bi("বাকি দিন", "Debtor days"), x => x === null ? full(null) : String(Math.round(x))], ["stock", "Stock", full]];
  const drawMo = a => { const C = COLS(), f = a.fin, tot = f ? { sales: f.sales, net: f.net, interest: f.interest, pre: f.pre, inv: f.avg, roi: f.roi, roiPre: f.roiPre } : null;
    return noteHtml(alerts(a)) + `<div class="pl-two">${chart(a, "inv", bi("Investment", "Investment"), "wallet", tk)}${chart(a, "net", bi("নিট লাভ", "Net profit"), "trend", tk)}</div>
      <div class="card pl-card"><div class="ch ch-in"><h3>${ico("table")} ${bi("মাসভিত্তিক হিসাব", "Month by month")}</h3><span class="mut sm">${esc(one().name)}</span></div><div class="rep-scroll pl-wide"><table class="pl-t"><thead><tr><th scope="col">${bi("মাস", "Month")}</th>${C.map(([, l]) => `<th scope="col" class="r">${l}</th>`).join("")}</tr></thead>
      <tbody>${a.months.map(r => `<tr><th scope="row">${ML(r.m)}${r.closed ? "" : ` <span class="pl-cov part">${bi("খোলা", "open")}</span>`}</th>${C.map(([k, , fm]) => `<td class="r num${(k === "net" || k === "roi") && r[k] < 0 ? " pl-hn" : ""}">${fm(r[k])}</td>`).join("")}</tr>`).join("")}
      ${tot ? `<tr class="pl-tot"><th scope="row">${bi("বন্ধ মাসের মোট*", "Closed months*")}</th>${C.map(([k, , fm]) => `<td class="r num">${k in tot ? fm(tot[k]) : ""}</td>`).join("")}</tr>` : ""}</tbody></table></div>
      <div class="pl-notes mut sm"><p>${bi("* মোট লাইনে investment হলো গড়, ROI হলো পুরো সময়ের। \"নেই\" মানে ওই মাসের stock Tally থেকে আসেনি।", "* On the total line, investment is the average and ROI is for the whole period. \"none\" means Tally has no stock for that month.")}</p></div></div>`; };
  const CO = () => [[bi("গড় Investment", "Average investment"), a => a.fin ? full(a.fin.avg) : full(null)], [bi("নিট লাভ", "Net profit"), a => a.fin ? full(a.fin.net) : full(null)], [bi("ROI (interest-এর পরে)", "ROI after interest"), a => a.fin ? pct(a.fin.roi) : full(null)], [bi("ROI (interest-এর আগে)", "ROI before interest"), a => a.fin ? pct(a.fin.roiPre) : full(null)],
    [bi("বাকি কত দিনের", "Debtor days"), a => dN(a.dso)], [bi("Customer বাকি", "Customer dues"), a => full(a.debt)], ["Stock", a => full(a.stock)], [bi("বিক্রি", "Sales"), a => full(a.sales)], [bi("ROI কোন তারিখ পর্যন্ত", "ROI runs to"), a => a.fin ? dmy(a.fin.to) : full(null)]];
  const drawCo = () => { const L = cos().filter(x => grpSeen(x.i)), on = L.filter(x => x.a).sort((x, y) => ((y.a.fin && y.a.fin.roi) ?? -1e9) - ((x.a.fin && x.a.fin.roi) ?? -1e9)), off = L.filter(x => !x.a);
    return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("grid")} ${bi("কোম্পানি", "Companies")}</h3><span class="mut sm">${bi(`${on.length}টির হিসাব আছে, ${off.length}টির বাকি`, `${on.length} ready, ${off.length} to set up`)}</span></div><div class="pl-cgrid">
      ${on.map((x, j) => `<button type="button" class="pl-cco${x.a.fin && x.a.fin.roi < 0 ? " neg" : ""}" data-co="${x.i}"><span class="pl-rk">${j + 1}</span><span class="pl-cn">${esc(x.name)}${alerts(x.a).length ? ` <span class="pl-cov none">${bi("সতর্কতা", "check")}</span>` : ""}</span><b class="num">${x.a.fin ? pct(x.a.fin.roi) : "—"}</b><span class="pl-cm"><span>${bi("লাভ", "Profit")} ${x.a.fin ? tk(x.a.fin.net) : "—"}</span><span>${dN(x.a.dso)}</span></span></button>`).join("")}
      ${off.map(x => `<div class="pl-cc0"><b>${esc(x.name)}</b><small>${!x.c ? bi("Tally data আসে না", "No Tally data") : !x.c.ready ? bi("Ledger যাচাই বাকি", "Ledgers to be confirmed") : bi("এই সময়ের data নেই", "No data for this period")}</small></div>`).join("")}</div></div>
      ${on.length ? `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("table")} ${bi("পাশাপাশি", "Side by side")}</h3></div><div class="rep-scroll pl-wide"><table class="pl-t pl-cot"><thead><tr><th scope="col">${bi("খাত", "Head")}</th>${on.map(x => `<th scope="col" class="r">${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${CO().map(([l, fn]) => `<tr><th scope="row">${l}</th>${on.map(x => `<td class="r num">${fn(x.a)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>` : ""}`; };
  const draw = () => { if (!D) return; $("#ro-sum", v).innerHTML = sumLine(); const x = one();
    out.innerHTML = F.view === "co" ? drawCo() : !x.a ? `<div class="card"><div class="empty">${why(x)}</div></div>` : F.view === "mo" ? drawMo(x.a) : drawOne(x.a);
    $$("[data-co]", out).forEach(b => b.onclick = () => { F.co = +b.dataset.co; $("#ro-co", v).value = F.co; setView("one"); }); };
  const setView = k => { F.view = k; $$("[data-v]", v).forEach(x => x.setAttribute("aria-selected", x.dataset.v === k)); save(); draw(); };
  const setRange = (a, b) => { F.q = ""; F.from = a; F.to = b > t ? t : b; if (F.from > F.to) F.from = mStart(F.to.slice(0, 7)); load(); };
  const setMonth = m => { if (/^\d{4}-\d\d$/.test(m) && m <= cur) setRange(mStart(m), mEnd(m)); };
  $$("[data-v]", v).forEach(b => b.onclick = () => setView(b.dataset.v));
  $$("[data-q]", v).forEach(b => b.onclick = () => { F.q = b.dataset.q; [F.from, F.to] = Q[F.q]; load(); });
  $("#ro-pv", v).onclick = () => setMonth(shift(F.to.slice(0, 7), $("#ro-m", v).value ? -1 : 0)); $("#ro-nx", v).onclick = () => setMonth(shift(F.to.slice(0, 7), 1)); $("#ro-m", v).onchange = e => setMonth(e.target.value);
  const okRange = () => { const a = $("#ro-fr", v).value, b = $("#ro-to", v).value; if (!a || !b) return; if (a > b) return toast(bi("শুরুর তারিখ শেষের তারিখের পরে", "The start date is after the end date"), "err"); if (roiDays(a, b) > 800) return toast(bi("সর্বোচ্চ ৮০০ দিন", "800 days at most"), "err"); setRange(a, b); };
  $("#ro-fr", v).onchange = okRange; $("#ro-to", v).onchange = okRange;
  $("#ro-co", v).onchange = e => { F.co = +e.target.value; if (F.view === "co") setView("one"); else { save(); draw(); } };
  if (canEdit) $("#ro-set", v).onclick = () => { const x = D && one(); if (!x || !x.c) return toast(bi("এই company-র data নেই", "No data for this company"), "err"); roiRules(x.c, x.name, () => load(true)); };

  /* ---------- A4 sheet, Excel ---------- */
  const plain = h => String(h).replace(/<[^>]+>/g, ""), ready = () => { const x = D && one(); if (!x || !x.a) { toast(bi("ডাটা নেই", "No data"), "err"); return null; } return x; };
  const sheet = x => { const a = x.a, f = a.fin, tr = (l, y) => `<tr><td>${l}</td><td class="r">${y}</td></tr>`;
    const kpi = repKpi([[bi("গড় Investment", "Avg. investment"), f ? tk(f.avg) : "—", "k1"], [bi("নিট লাভ", "Net profit"), f ? tk(f.net) : "—", f && f.net < 0 ? "k2" : "k3"], ["ROI", f ? pct(f.roi) : "—"], [bi("ROI interest-এর আগে", "ROI before interest"), f ? pct(f.roiPre) : "—"], [bi("বাকি", "Debtor days"), dN(a.dso)]]);
    const main = repBox(`${esc(x.name)} · ROI`, [bi("খাত", "Head"), bi("টাকা", "Amount")], (f ? steps(f).map(([l, y]) => tr(l, plain(full(y)))).join("") + rates(f).map(([l, y, z]) => tr(l, `${pct(y)} (${bi("বছরে", "yearly")} ≈ ${pct(z)})`)).join("") : "") + tr(`${bi("Customer বাকি", "Customer dues")} · ${dmy(a.end)}`, plain(full(a.debt))) + tr(`Stock${a.stockAt ? " · " + dmy(a.stockAt) : ""}`, plain(full(a.stock))));
    const C = COLS().filter(([k]) => ["sales", "net", "interest", "inv", "roi", "debt", "stock"].includes(k));
    const mo = repBox(bi("মাসভিত্তিক", "By month"), [bi("মাস", "Month"), ...C.map(c => c[1])], a.months.map(r => `<tr><td>${ML(r.m)}</td>${C.map(([k, , fm]) => `<td class="r">${plain(fm(r[k]))}</td>`).join("")}</tr>`).join(""));
    return repSheet("ro-sheet", "ROI", F.from, F.to, kpi, repOne(main) + repOne(mo), (f ? bi(`লাভ আর ROI ${dmy(f.to)} পর্যন্ত (বন্ধ হওয়া মাস)। Tally mirror থেকে।`, `Profit and ROI run to ${dmy(f.to)} (closed months). From the Tally mirror.`) : bi("এই সময়ে কোনো বন্ধ হওয়া মাস নেই।", "No closed month in this period.")) + alerts(a).map(l => `<br><b>${l[2]}</b>`).join("")); };
  const fname = x => `ROI_${x.name.replace(/[^A-Za-z0-9]+/g, "_")}_${F.from}_${F.to}`;
  $("#ro-pdf", v).onclick = () => { const x = ready(); if (x) printSheet(sheet(x), fname(x)); };
  $("#ro-sh", v).onclick = async () => { const x = ready(); if (x) await ptShareSheet(sheet(x), fname(x), `${x.name} · ROI${x.a.fin ? ` ${pct(x.a.fin.roi)} · ${dmy(x.a.fin.from)} – ${dmy(x.a.fin.to)}` : ""}`); };
  $("#ro-xl", v).onclick = async () => { const x = ready(); if (!x) return; const n = y => y === null || y === undefined ? "" : Math.round(y), p1 = y => y === null || y === undefined ? "" : +y.toFixed(2), f = x.a.fin;
    const s1 = [[bi("খাত", "Head"), x.name], [bi("সময়", "Period"), `${dmy(F.from)} – ${dmy(F.to)}`], ...(f ? [...steps(f).map(([l, y]) => [l, n(y)]), ...rates(f).flatMap(([l, y, z]) => [[`${l} %`, p1(y)], [`${l} ${bi("বছরে", "yearly")} %`, p1(z)]])] : []), [`${bi("Customer বাকি", "Customer dues")} · ${dmy(x.a.end)}`, n(x.a.debt)], [bi("বাকি কত দিনের", "Debtor days"), n(x.a.dso)], [`Stock${x.a.stockAt ? " · " + dmy(x.a.stockAt) : ""}`, n(x.a.stock)], [bi("বিক্রি", "Sales"), n(x.a.sales)], ...alerts(x.a).map(l => [bi("সতর্কতা", "Warning"), l[2]])];
    const C = COLS(), s2 = [[bi("মাস", "Month"), ...C.map(c => c[1])], ...x.a.months.map(r => [r.m, ...C.map(([k]) => k === "roi" || k === "roiPre" ? p1(r[k]) : n(r[k]))])];
    await exportXlsx({ ROI: s1, Monthly: s2 }, `${fname(x)}.xlsx`); };
  load();
}
