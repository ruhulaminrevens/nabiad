/* NABIAD Business status (v6.285): the Boss summary page. One period bar (day, week, month, quarter, year), one comparison,
   one company picker; key figures, 12-month sales, what needs attention, state of every section, company table;
   Snapshot, PDF, Excel, Print and Share. Admin + Boss, read-only.
   Whole months come from group_pl() with the same functions as the P&L page (pl.js), so profit is always the same there and here.
   Days, weeks, the running month and the customer balance come from group_pulse() (schema_group_pulse.sql).
   Loaded after pl.js; uses printSheet, repSheet, repBox, dcCanvas (collection.js), ptImgSheet, ptShareSheet (parties.js), cbRegisterPdf (cashbook.js). */

const BS_KEY = "nabiad_boss";
const BS_G = () => [["d", bi("দিন", "Day")], ["w", bi("সপ্তাহ", "Week")], ["m", bi("মাস", "Month")], ["q", bi("কোয়ার্টার", "Quarter")], ["y", bi("বছর", "Year")]];
const bsYm = (y, m) => { while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return [y, m]; };
/* first and last day of the period of kind g that holds day a; a week runs Saturday to Friday */
function bsSpan(g, a) {
  const y = +a.slice(0, 4), m = +a.slice(5, 7);
  if (g === "d") return [a, a];
  if (g === "w") { const f = addDays(a, -((new Date(a + "T00:00:00").getDay() + 1) % 7)); return [f, addDays(f, 6)]; }
  if (g === "m") return [`${y}-${plP2(m)}-01`, plLast(y, m)];
  if (g === "q") { const q = Math.floor((m - 1) / 3) * 3 + 1; return [`${y}-${plP2(q)}-01`, plLast(y, q + 2)]; }
  return [`${y}-01-01`, `${y}-12-31`];
}
const bsBackDay = d => { let x = addDays(d, -1); if (isFri(x)) x = addDays(x, -1); return x; };
/* the period to open with: the latest one whose figures are complete (a running quarter or year is shown up to its last full month) */
function bsStart(g, t) {
  if (g === "d") return bsBackDay(t);
  if (g === "w") return addDays(bsSpan("w", t)[0], -1);
  return addDays(t.slice(0, 8) + "01", -1);
}
const bsLbl = (f, e) => { if (f === e) return dmy(f); const [y1, m1, y2, m2] = [f, e].flatMap(d => [+d.slice(0, 4), +d.slice(5, 7)]);
  return f.endsWith("-01") && e === plLast(y2, m2) ? plLbl(y1, m1, y2, m2) : `${dmy(f)} – ${dmy(e)}`; };
/* what to load for the chosen period: mode "pl" = whole closed months (profit is known), "day" = figures by date */
function bsPlan(F, t) {
  const [f, e] = bsSpan(F.g, F.a), sm = f.slice(0, 7), months = (a, n) => { const [y, m] = bsYm(+a.slice(0, 4), +a.slice(5, 7) + n); return [y, m]; };
  const lastFull = addDays(t.slice(0, 8) + "01", -1), run = e >= t, big = F.g === "m" || F.g === "q" || F.g === "y";
  const yest = addDays(t, -1);   // Tally syncs at night, so a running period ends yesterday
  const P = { g: F.g, f, e, run, from: f, to: !run ? e : f > yest ? t : yest, mode: "day", part: false };
  if (big && (!run || f <= lastFull)) {
    P.mode = "pl"; P.to = run ? lastFull : e; P.part = run;
    const n = (+P.to.slice(0, 4) - +sm.slice(0, 4)) * 12 + +P.to.slice(5, 7) - +sm.slice(5, 7) + 1;
    const back = F.cmp === "ly" || F.g === "y" ? 12 : F.g === "q" ? 3 : 1, [y1, m1] = months(f, -back), [y2, m2] = bsYm(y1, m1 + n - 1);
    P.n = n; P.cf = `${y1}-${plP2(m1)}-01`; P.ct = plLast(y2, m2);
  } else if (big) { /* first month of a running period: the same number of days */
    const len = daysBetween(f, P.to), [y1, m1] = months(f, F.cmp === "ly" || F.g === "y" ? -12 : F.g === "q" ? -3 : -1), last = plLast(y1, m1);
    P.cf = `${y1}-${plP2(m1)}-01`; P.ct = addDays(P.cf, len); if (P.ct > last) P.ct = last;
  } else if (F.cmp === "ly") { P.cf = addDays(f, -364); P.ct = addDays(P.to, -364); }   // 52 weeks: the same weekday
  else if (F.g === "d") P.cf = P.ct = bsBackDay(f);
  else { P.cf = addDays(f, -7); P.ct = addDays(P.to, -7); }
  P.ll = bsLbl(P.from, P.to); P.lc = bsLbl(P.cf, P.ct);
  /* chart: the 12 closed months up to this period, beside the 12 before */
  const te = P.mode === "pl" ? P.to : addDays(P.from.slice(0, 8) + "01", -1), [ty, tm] = months(te, -11);
  P.tf = `${ty}-${plP2(tm)}-01`; P.tt = te; P.tcf = `${ty - 1}-${plP2(tm)}-01`; P.tct = plLast(+te.slice(0, 4) - 1, +te.slice(5, 7));
  return P;
}
/* made-up figures for the demo, from the P&L demo */
function bsPulseDemo(from, to, cf, ct) {
  const flow = daysBetween(from, to) <= 45, base = plDemo(from, to, cf, ct);
  const per = (c, p, i) => { if (!p || p.cov === "none") return p && { from: p.from, to: p.to, cov: "none" };
    const days = daysBetween(p.from, p.to) + 1, z = k => Math.round(p.months.reduce((q, r) => q + +(r[k] || 0), 0) * Math.min(1, days / (30 * p.months.length)));
    return { from: p.from, to: p.to, cov: p.cov, owed: Math.round((i + 2) * 21e5 * (1 + Math.sin(+p.to.slice(5, 7) + i) * 0.12)), adv: Math.round((i + 2) * (i === 4 ? 19e5 : 2e5)), own: 0, owed_n: 20 + i * 7,
      ...(flow ? { sales: z("sales"), purchase: z("purchase"), expense: z("dexp") + z("iexp") + z("xexp"), income: z("dinc") + z("iinc") } : {}) }; };
  return { from, to, cmp_from: cf, cmp_to: ct, flow, refreshed_at: base.refreshed_at, companies: base.companies.map((c, i) => ({ company: c.company, first_vdate: c.first_vdate, last_vdate: c.last_vdate, cur: per(c, c.cur, i), cmp: per(c, c.cmp, i) })) };
}
/* sum of day figures over companies; a company without data in the period marks the sum as incomplete */
function bsSum(ps) {
  const live = ps.filter(p => p && p.cov !== "none" && p.sales != null); if (!live.length) return null;
  const S1 = k => live.reduce((a, p) => a + +(p[k] || 0), 0);
  return { cov: ps.some(p => p && p.cov !== "full") ? "partial" : "full", sales: S1("sales"), purchase: S1("purchase"), expense: S1("expense"), income: S1("income") };
}
const bsMiss = e => !!e && (e.code === "PGRST202" || /could not find the function/i.test(e.message || ""));
const bsPct = (a, b) => a == null || !b ? null : (a - b) / Math.abs(b) * 100;

async function vBoss(v) {
  const t = today(); let F = { g: "m", a: bsStart("m", t), cmp: "prev", co: "all" };
  try { const s = JSON.parse(localStorage.getItem(BS_KEY) || "{}"); if (BS_G().some(([k]) => k === s.g)) F = { ...F, g: s.g, a: bsStart(s.g, t), cmp: s.cmp === "ly" ? "ly" : "prev", co: grpSeen(s.co) ? String(s.co) : "all" }; } catch { }
  const save = () => { try { localStorage.setItem(BS_KEY, JSON.stringify({ g: F.g, cmp: F.cmp, co: F.co })); } catch { } };
  const can = k => allowed().includes(k), act = (id, ic, l) => `<button class="btn" id="bs-${id}">${ico(ic)} ${l}</button>`;
  v.innerHTML = head(bi("ব্যবসার অবস্থা", "Business status"), act("img", "cam", "Snapshot").replace('class="btn"', 'class="btn cqh vi"') + act("pdf", "dl", "PDF") + act("xl", "table", "Excel") + act("pr", "print", bi("প্রিন্ট", "Print")).replace('class="btn"', 'class="btn cqh am"') + act("sh", "share", bi("শেয়ার", "Share"))) +
    `<div class="card noprint bs-bar">
      <div class="pl-seg bs-g" role="group" aria-label="${bi("সময়ের ধরন", "Period")}">${BS_G().map(([k, l]) => `<button type="button" data-g="${k}">${l}</button>`).join("")}</div>
      <div class="dnav bs-nav"><button type="button" class="btn" id="bs-p" aria-label="${bi("আগের সময়", "Previous period")}">‹ ${bi("আগের", "Prev")}</button><span class="pbw" id="bs-l" aria-live="polite"></span><button type="button" class="btn" id="bs-n" aria-label="${bi("পরের সময়", "Next period")}">${bi("পরের", "Next")} ›</button></div>
      <div class="bs-f"><label class="f" for="bs-c">${bi("তুলনা", "Compare with")}</label><select class="in" id="bs-c"><option value="prev">${bi("ঠিক আগের সময়", "Previous period")}</option><option value="ly">${bi("গত বছরের একই সময়", "Same time last year")}</option></select></div>
      <div class="bs-f"><label class="f" for="bs-o">${bi("কোম্পানি", "Company")}</label><select class="in" id="bs-o"><option value="all">${bi("পুরো group", "Whole group")}</option>${grpOpts(F.co)}</select></div>
    </div><div class="pl-sum bs-sum" id="bs-sum" aria-live="polite"></div>
    <div id="bs-out"></div>`;
  const out = $("#bs-out", v), sumEl = $("#bs-sum", v); let D = null, seq = 0;
  $("#bs-c", v).value = F.cmp; $("#bs-o", v).value = F.co;
  const ask1 = (key, fn, args, demo) => DEMO ? Promise.resolve({ data: demo() }) : tallyCached(key, () => sb.rpc(fn, args)).catch(error => ({ error }));
  const pl = (a, b, c, d) => ask1(`gpl:${a}:${b}:${c}:${d}`, "group_pl", { p_from: a, p_to: b, p_cmp_from: c, p_cmp_to: d }, () => plDemo(a, b, c, d));
  const pulse = (a, b, c, d) => ask1(`gpl:pulse:${a}:${b}:${c}:${d}`, "group_pulse", { p_from: a, p_to: b, p_cmp_from: c, p_cmp_to: d }, () => bsPulseDemo(a, b, c, d));
  const soft = p => Promise.resolve(p).catch(() => null);

  const load = async () => {
    save(); const P = bsPlan(F, t), my = ++seq; D = null;
    $$("[data-g]", v).forEach(b => b.setAttribute("aria-pressed", b.dataset.g === F.g));
    $("#bs-l", v).textContent = P.ll; $("#bs-n", v).disabled = P.run; tlSkel(sumEl, "");
    tlSkel(out, `<div class="card"><div class="skel" style="height:360px"></div></div>`);
    const recent = addDays(t, -60);
    const [main, due, trend, col, colB, colNew] = await Promise.all([P.mode === "pl" ? pl(P.from, P.to, P.cf, P.ct) : pulse(P.from, P.to, P.cf, P.ct),
      P.mode === "pl" ? pulse(P.to, P.to, P.ct, P.ct) : null, pl(P.tf, P.tt, P.tcf, P.tct), soft(API.dcolRange(P.from, P.to)), soft(API.dcolRange(P.cf, P.ct)), soft(API.dcolRange(recent, t))]);
    if (my !== seq || !out.isConnected) return;
    if (!main || main.error || !main.data) { out.innerHTML = `<div class="card"><div class="empty">${bsMiss(main?.error)
      ? P.mode === "pl" ? bi("এই পাতা এখনো চালু হয়নি (SQL বাকি: schema_group_pl.sql)।", "This page is not set up yet (SQL pending: schema_group_pl.sql).") : bi("দিন, সপ্তাহ আর চলতি মাসের হিসাব এখনো চালু হয়নি (SQL বাকি: schema_group_pulse.sql)। শেষ হওয়া মাস, কোয়ার্টার বা বছর দেখা যাবে।", "Day, week and running month are not set up yet (SQL pending: schema_group_pulse.sql). Closed months, quarters and years work.")
      : bi("তথ্য আনা যায়নি। Internet দেখে আবার চেষ্টা করুন।", "Could not load the figures. Check the connection and try again.")}<div class="bs-retry"><button type="button" class="btn sm" id="bs-r">${ico("refresh")} ${bi("আবার", "Retry")}</button></div></div></div>`;
      $("#bs-r", out).onclick = load; return; }
    const dueR = P.mode === "pl" ? due : main;
    D = { P, main: main.data, due: dueR && !dueR.error ? dueR.data : null, dueMiss: bsMiss(dueR?.error), trend: trend && !trend.error ? trend.data : null, col, colB, colNew };
    D.V = view(); draw();
  };

  /* ---------- every figure on the page, worked out once: the screen, the sheet and Excel all read this ---------- */
  const view = () => {
    const { P } = D, isPl = P.mode === "pl", find = (d, re) => d && (d.companies || []).find(c => re.test(c.company));
    /* net customer balance; when credits are more than half of the debits the ledgers are not matched yet, so that company stays out of the total */
    const one0 = F.co !== "all", net = p => p && p.owed != null ? +p.owed - +p.adv : null, cos = GRP_CO.map(([re, name], i) => { const c = find(D.main, re), q = find(D.due, re), calc = p => isPl ? plCalc(p) : p && p.cov !== "none" && p.sales != null ? p : null;
      return { i, name, c, a: c ? calc(c.cur) : null, b: c ? calc(c.cmp) : null, last: c?.last_vdate || null, dueOk: !!q?.cur && +q.cur.adv <= +q.cur.owed / 2, due: net(q?.cur), dueB: net(q?.cmp) ?? (!one0 && grpEarly(i, q, D.P.ct) ? 0 : null), dueN: q?.cur?.owed_n ?? null, adv: q?.cur?.adv ?? null }; });
    const sc = F.co === "all" ? cos.filter(x => GRP_CO[x.i][4]) : [cos[+F.co]], one = F.co !== "all";
    const sum = w => one ? sc[0][w] : (isPl ? p => plCalc(plSum(p)) : bsSum)(cos.map(x => grpPart(x.i, x.c, w === "a" ? "cur" : "cmp")));
    const a = sum("a"), b = sum("b"), dueCo = sc.filter(x => x.dueOk && x.due != null), noDue = sc.filter(x => !x.dueOk && x.due != null);
    const due = dueCo.length ? dueCo.reduce((s, x) => s + +x.due, 0) : null, dueB = dueCo.length && dueCo.every(x => x.dueB != null) ? dueCo.reduce((s, x) => s + +x.dueB, 0) : null;
    /* the app's own collection entries (Distribution); compared only when the earlier period was already being entered */
    const live = r => r.status !== "cancelled", hasCol = !one || GRP_CO[+F.co][0].test("Nabiad Distribution Ltd.");
    const cA = D.col ? D.col.filter(live) : null, cB = D.colB && D.colB.length && daysBetween(P.cf, D.colB[0].date) <= Math.min(5, daysBetween(P.cf, P.ct) + 1) ? D.colB.filter(live) : null;
    const noStock = isPl ? sc.filter(x => x.a && !x.a.stock) : [], lack = sc.filter(x => !x.a || x.a.cov !== "full");
    /* figures by date: are the entries in up to the last working day of the period? if not, a fall is not a real fall */
    const newest = sc.map(x => x.last).filter(Boolean).sort().pop(), fresh = isPl || (!!newest && workGap(newest, addDays(P.to, 1)) === 0);
    const V = { P, isPl, one, fresh, newest, sc, a, b, due, dueB, dueN: dueCo.reduce((s, x) => s + (+x.dueN || 0), 0), noDue, cmpOk: fresh && !!a && !!b && a.cov === "full" && b.cov === "full", hasCol, col: cA && cA.length ? dcSum(cA) : null, colN: cA ? cA.length : 0, colB: cB ? dcSum(cB) : null, noStock, lack,
      firm: !a ? "none" : !isPl ? "day" : a.cov !== "full" ? "part" : a.stock ? "ok" : "est", who: one ? sc[0].name : bi("পুরো group", "Whole group") };
    const tr1 = w => { const p = one ? find(D.trend, GRP_CO[+F.co][0])?.[w] : D.trend && plSum(GRP_CO.map(([re], i) => grpPart(i, find(D.trend, re), w))); if (w === "cmp") V.tFull = !!p && p.cov === "full"; return p && p.cov !== "none" ? (p.months || []).map(plMrow) : []; };
    V.tA = tr1("cur"); V.tB = tr1("cmp"); V.ms = []; for (let i = 0; i < 12; i++) { const [y, m] = bsYm(+P.tf.slice(0, 4), +P.tf.slice(5, 7) + i), k = `${y}-${plP2(m)}`, k2 = `${y - 1}-${plP2(m)}`; V.ms.push({ k, m, a: V.tA.find(r => r.m === k) || null, b: V.tB.find(r => r.m === k2) || null }); }
    V.kpi = kpis(V); V.sec = sections(V); V.att = attention(V); V.line = headline(V);
    return V;
  };
  const kpis = V => {
    const { a, b, isPl } = V, L = [], was = (x, pc) => x == null ? "" : `${bi("আগে", "was")} ${pc ? x.toFixed(2) + "%" : "৳ " + plS(x)}`, add = (cls, ic, lab, k, x, y, sub) => L.push({ cls, ic, lab, k, x, y, off: !["due", "col"].includes(k) && !V.cmpOk, sub: sub ?? was(y) });
    if (a) {
      add("s", "coins", bi("বিক্রি", "Sales"), "sales", +a.sales || 0, b ? +b.sales || 0 : null);
      if (isPl) { const st = a.stock ? "" : bi(" (stock ছাড়া)", " (before stock)");
        add("g" + (a.gross < 0 ? " neg" : ""), "trend", bi("মোট লাভ", "Gross profit") + st, "gross", a.gross, b ? b.gross : null, a.gmargin == null ? null : `${a.gmargin.toFixed(2)}% ${bi("মার্জিন", "margin")}`);
        add("n" + (a.net < 0 ? " neg" : ""), "pulse", (a.net < 0 ? bi("নিট ক্ষতি", "Net loss") : bi("নিট লাভ", "Net profit")) + st, "net", a.net, b ? b.net : null, a.margin == null ? null : `${a.margin.toFixed(2)}% ${bi("মার্জিন", "margin")}`);
        add("e", "wallet", bi("মোট খরচ", "Total expenses"), "exp", a.exp, b ? b.exp : null);
      } else {
        add("p", "ivbox", bi("ক্রয়", "Purchase"), "purchase", +a.purchase || 0, b ? +b.purchase || 0 : null);
        add("e", "wallet", bi("মোট খরচ", "Total expenses"), "exp", +a.expense || 0, b ? +b.expense || 0 : null);
        add("g", "trend", bi("অন্যান্য আয়", "Other income"), "iinc", +a.income || 0, b ? +b.income || 0 : null);
      }
    }
    add("m", "users", bi("বাজারের বাকি", "Customer dues"), "due", V.due, V.dueB, V.due == null ? D.dueMiss ? bi("SQL বাকি", "SQL pending") : V.noDue.length ? bi("Tally-তে মিলানো বাকি", "not matched in Tally yet") : bi("হিসাব নেই", "not available") : `${dmy(V.P.to)} · ${bi(`${V.dueN} পার্টি`, `${V.dueN} parties`)}`);
    if (V.hasCol) add("s", "check", bi("কালেকশন (Distribution)", "Collection (Distribution)"), "col", V.col, V.colB, V.col == null ? D.col ? bi("এই সময়ে এন্ট্রি নেই", "no entries in this period") : bi("আনা যায়নি", "not loaded") : bi(`${V.colN}টি এন্ট্রি`, `${V.colN} entries`));
    else if (a && isPl) L.push({ cls: "m", ic: "chart", lab: bi("নিট মার্জিন", "Net margin"), k: "margin", x: a.margin, y: b ? b.margin : null, off: !V.cmpOk, sub: b && b.margin != null ? was(b.margin, 1) : "" });
    return L;
  };
  const names = l => l.map(x => x.name).join(", ");
  /* what needs a look: [tone, icon, title, detail, link, link text]; red first, then amber, then good news */
  const attention = V => {
    const { P, isPl, sc, a, b } = V, L = [], tot = b ? +b.sales || 0 : 0;
    if (isPl) sc.filter(x => x.a && x.a.stock && x.a.net < 0).sort((x, y) => x.a.net - y.a.net).slice(0, 3).forEach(x => L.push(["rd", "trend", bi(`${x.name} লোকসানে`, `${x.name} made a loss`), bi(`নিট −৳ ${plS(-x.a.net)}, বিক্রি ৳ ${plS(x.a.sales)}।`, `Net −৳ ${plS(-x.a.net)} on sales of ৳ ${plS(x.a.sales)}.`), "#/pl", bi("লাভ-ক্ষতি দেখুন", "Open Profit & Loss")]));
    V.fresh && sc.filter(x => both(x) && bsPct(+x.a.sales, +x.b.sales) <= -20 && +x.b.sales - +x.a.sales >= tot * 0.02).sort((x, y) => (+x.a.sales - +x.b.sales) - (+y.a.sales - +y.b.sales)).slice(0, 3)
      .forEach(x => L.push(["am", "coins", bi(`${x.name}-এর বিক্রি ${Math.abs(bsPct(+x.a.sales, +x.b.sales)).toFixed(2)}% কমেছে`, `${x.name} sales fell ${Math.abs(bsPct(+x.a.sales, +x.b.sales)).toFixed(2)}%`), `৳ ${plS(x.b.sales)} → ৳ ${plS(x.a.sales)} (${bi("তুলনা", "vs")} ${P.lc})`, "", ""]));
    const dp = bsPct(V.due, V.dueB); if (dp != null && dp >= 10) L.push([dp >= 20 ? "rd" : "am", "users", bi(`বাজারের বাকি ${dp.toFixed(2)}% বেড়েছে`, `Customer dues are up ${dp.toFixed(2)}%`), `৳ ${plS(V.dueB)} → ৳ ${plS(V.due)}`, can("dparty") ? "#/dparty" : "", bi("পার্টি দেখুন", "See the parties")]);
    const stale = sc.filter(x => x.c && (!x.last || daysBetween(x.last, t) > 7)); if (stale.length) L.push(["am", "refresh", bi(`${stale.length}টি কোম্পানির Tally এন্ট্রি ৭ দিনের বেশি পুরনো`, `${stale.length} ${stale.length > 1 ? "companies have" : "company has"} no Tally entry for over 7 days`), stale.map(x => `${x.name}: ${x.last ? dmy(x.last) : "—"}`).join(" · "), "", ""]);
    if (V.noStock.length) L.push(["am", "ivbox", bi(`${V.noStock.length}টি কোম্পানির stock নেই, লাভ আনুমানিক`, `No stock figure for ${V.noStock.length} ${V.noStock.length > 1 ? "companies" : "company"}: profit is an estimate`), names(V.noStock), "#/pl", bi("লাভ-ক্ষতি দেখুন", "Open Profit & Loss")]);
    V.sec.forEach(s => s.att && L.push(s.att));
    if (V.cmpOk) { const up = isPl && a.stock && b.stock ? ["net", bsPct(a.net, b.net), bi("নিট লাভ", "Net profit")] : ["sales", bsPct(+a.sales, +b.sales), bi("বিক্রি", "Sales")];
      if (up[1] != null && up[1] >= 5) L.push(["gr", "trend", bi(`${up[2]} ${up[1].toFixed(2)}% বেশি`, `${up[2]} up ${up[1].toFixed(2)}%`), `${bi("তুলনা", "vs")} ${P.lc}`, "", ""]); }
    const rank = { rd: 0, am: 1, gr: 2 }; return L.sort((x, y) => rank[x[0]] - rank[y[0]]);
  };
  /* state of every section as of today; { ic, name, st: [tone, word], txt, go, att } */
  const sections = V => {
    const L = [], ok = bi("ঠিক আছে", "Up to date"), late = bi("বাকি আছে", "Behind"), look = bi("দেখুন", "Check"), add = (ic, name, tone, word, txt, go, att) => L.push({ ic, name, st: [tone, word], txt, go: go && can(go) ? "#/" + go : "", att });
    const lasts = V.sc.map(x => x.last).filter(Boolean).sort(), newest = lasts[lasts.length - 1], sg = newest ? daysBetween(newest, t) : 99;
    add("refresh", "Tally", sg <= 3 ? "gr" : "am", sg <= 3 ? ok : late, newest ? bi(`সবচেয়ে নতুন এন্ট্রি ${dmy(newest)}`, `Newest entry ${dmy(newest)}`) : bi("এন্ট্রি নেই", "No entries"), "tallydash");
    const closed = (ic, name, last, go) => { const g = last ? workGap(last, t) : null, bad = g == null || g > 1; add(ic, name, bad ? g == null || g > 5 ? "rd" : "am" : "gr", bad ? late : ok, last ? bi(`শেষ চূড়ান্ত ${dmy(last)}${bad ? `, ${g} কর্মদিবস বাকি` : ""}`, `Last final ${dmy(last)}${bad ? `, ${g} working days behind` : ""}`) : bi("কোনো চূড়ান্ত হিসাব নেই", "No final record"), go,
      bad ? [g == null || g > 5 ? "rd" : "am", ic, bi(`${name} ${g == null ? "নেই" : `${g} কর্মদিবস পিছিয়ে`}`, `${name} ${g == null ? "has no final record" : `is ${g} working days behind`}`), last ? bi(`শেষ চূড়ান্ত হিসাব ${dmy(last)}। এর পরের ব্যালেন্স নিশ্চিত নয়।`, `Last final record ${dmy(last)}. Balances after that are not confirmed.`) : "", can(go) ? "#/" + go : "", bi("সামারি দেখুন", "Open the summary")] : null); };
    closed("bank", bi("ব্যাংক ক্লোজিং", "Bank closing"), S.lastBal, "crep"); closed("book", bi("ক্যাশ খাতা", "Cash Book"), [S.lastBook, S.lastCash].filter(Boolean).sort().pop(), "cashsum");
    const pend = S.cheques.filter(c => c.status === "Pending"), old = pendingOld();
    add("list", bi("চেক", "Cheques"), old.length ? "am" : "gr", old.length ? look : ok, bi(`Pending ${pend.length}টি, ৳ ${plS(sumAmt(pend))}; পুরনো ${old.length}টি`, `${pend.length} pending, ৳ ${plS(sumAmt(pend))}; ${old.length} old`), "cheques",
      old.length ? ["am", "list", bi(`${old.length}টি চেক অনেক দিন Pending`, `${old.length} ${old.length > 1 ? "cheques have" : "cheque has"} been pending too long`), bi(`মোট ৳ ${plS(sumAmt(old))}।`, `Total ৳ ${plS(sumAmt(old))}.`), can("cheques") ? "#/cheques" : "", bi("চেক দেখুন", "See the cheques")] : null);
    if (D.colNew) { const w = D.colNew.filter(r => r.status === "pending"), oldW = w.filter(r => daysBetween(r.date, t) > 1);
      add("coins", bi("কালেকশন অনুমোদন", "Collection approval"), w.length ? "am" : "gr", w.length ? look : ok, w.length ? bi(`অপেক্ষায় ${w.length}টি, ৳ ${plS(dcSum(w))}`, `${w.length} waiting, ৳ ${plS(dcSum(w))}`) : bi("কিছু অপেক্ষায় নেই", "Nothing waiting"), "dsum",
        oldW.length ? ["am", "coins", bi(`${oldW.length}টি কালেকশন অনুমোদনের অপেক্ষায়`, `${oldW.length} ${oldW.length > 1 ? "collections are" : "collection is"} waiting for approval`), `৳ ${plS(dcSum(oldW))}`, can("dsum") ? "#/dsum" : "", bi("কালেকশন দেখুন", "See collections")] : null); }
    if (V.due != null) add("users", bi("পার্টির বাকি", "Customer dues"), V.noDue.length ? "am" : "gr", V.noDue.length ? look : ok, V.noDue.length ? bi(`মিলানো বাকি, মোটে ধরা হয়নি: ${names(V.noDue)}`, `Not matched yet, not in the total: ${names(V.noDue)}`) : bi("সব কোম্পানির হিসাব আছে", "All companies included"), "dparty");
    if (V.isPl) add("ivbox", bi("মাস শেষের stock", "Month-end stock"), V.noStock.length ? "am" : "gr", V.noStock.length ? late : ok, V.noStock.length ? bi(`নেই: ${names(V.noStock)}`, `Missing: ${names(V.noStock)}`) : bi("সব কোম্পানির আছে", "Available for every company"), "pl");
    const due = dueList(); add("bell", bi("রিমাইন্ডার", "Reminders"), due.length ? "am" : "gr", due.length ? look : ok, due.length ? bi(`${due.length}টির সময় হয়েছে`, `${due.length} due now`) : bi("কোনোটির সময় হয়নি", "None due"), "rem",
      due.length ? ["am", "bell", bi(`${due.length}টি রিমাইন্ডারের সময় হয়েছে`, `${due.length} ${due.length > 1 ? "reminders are" : "reminder is"} due`), due.slice(0, 2).map(r => r.title).join(" · "), "#/rem", bi("রিমাইন্ডার দেখুন", "See reminders")] : null);
    return L;
  };
  const headline = V => {
    const { a, b, P } = V; if (!a) return bi(`${P.ll}: এই সময়ের কোনো data নেই।`, `${P.ll}: no data for this period.`);
    const p = V.cmpOk ? bsPct(+a.sales, +b.sales) : null, s = [bi(`${P.ll}: বিক্রি ৳ ${plS(+a.sales || 0)}${p == null ? "" : Math.abs(p) < 0.05 ? `, ${P.lc}-এর সমান` : `, ${P.lc}-এর চেয়ে ${Math.abs(p).toFixed(2)}% ${p >= 0 ? "বেশি" : "কম"}`}।`, `${P.ll}: sales ৳ ${plS(+a.sales || 0)}${p == null ? "" : Math.abs(p) < 0.05 ? `, the same as ${P.lc}` : `, ${Math.abs(p).toFixed(2)}% ${p >= 0 ? "above" : "below"} ${P.lc}`}.`)];
    if (V.isPl) s.push(bi(`${a.net < 0 ? "নিট ক্ষতি" : "নিট লাভ"} ৳ ${plS(Math.abs(a.net))}${a.stock ? "" : " (stock ছাড়া, আনুমানিক)"}।`, `${a.net < 0 ? "Net loss" : "Net profit"} ৳ ${plS(Math.abs(a.net))}${a.stock ? "" : " (before stock, an estimate)"}.`));
    const w = V.att.find(x => x[0] === "rd") || V.att.find(x => x[0] === "am"); if (w) s.push(bi(`আগে দেখুন: ${w[2]}।`, `Look at first: ${w[2]}.`));
    return s.join(" ");
  };

  /* ---------- screen ---------- */
  /* dues: a rise is bad; the P&L badge treats unknown heads that way already */
  const badge = k => k.x == null || k.y == null || k.off ? "" : plBadge(k.k === "col" ? "sales" : k.k, k.x, k.y);
  const val = k => k.x == null ? "—" : k.k === "margin" ? k.x.toFixed(2) + "%" : "৳ " + plS(k.x);
  const FIRM = () => ({ ok: ["gr", bi("চূড়ান্ত: মাস শেষ, stock আছে", "Final: month closed, stock in")], est: ["am", bi("আনুমানিক: কিছু কোম্পানির stock নেই", "Estimate: stock missing for some companies")], part: ["am", bi("কিছু কোম্পানির পুরো সময়ের data নেই", "Data is incomplete for some companies")], day: ["am", bi("দিনের হিসাব: লাভ মাস শেষে জানা যায়", "By date: profit is known at month end")], none: ["am", bi("data নেই", "No data")] });
  const pills = V => { const { P } = V, lv = V.sc.map(x => x.last).filter(Boolean).sort().pop(), [ft, fl] = FIRM()[V.firm];
    return `<span class="pl-pill pri">${ico("cal")} ${P.ll}${P.part ? ` <small>${bi("(শেষ হওয়া মাস পর্যন্ত)", "(closed months)")}</small>` : P.run ? ` <small>${bi("(গতকাল পর্যন্ত)", "(up to yesterday)")}</small>` : ""}</span><span class="pl-pill">${bi("তুলনা", "vs")} ${P.lc}</span>
      <span class="pl-pill ${ft}">${ico(ft === "gr" ? "check" : "info")} ${fl}</span>${lv ? `<span class="pl-pill mut">${ico("refresh")} Tally ${dmy(lv)}</span>` : ""}${!V.fresh ? `<span class="pl-pill am">${bi(`Tally-র এন্ট্রি ${V.newest ? dmy(V.newest) : "—"} পর্যন্ত, তাই এই সময়ের হিসাব অসম্পূর্ণ`, `Tally entries end on ${V.newest ? dmy(V.newest) : "—"}, so this period is incomplete`)}</span>` : V.a && V.b && !V.cmpOk ? `<span class="pl-pill am">${bi("কিছু কোম্পানির তুলনার data নেই, তাই % দেখানো হয়নি", "Some companies have no data to compare, so no % is shown")}</span>` : ""}${D.dueMiss ? `<span class="pl-pill am">${bi("বাকির হিসাব: SQL বাকি", "Dues: SQL pending")}</span>` : ""}`; };
  const both = x => x.a && x.b && x.a.cov === "full" && x.b.cov === "full";
  const chg = (k, a, b) => a == null || b == null ? "" : plBadge(k, a, b);
  const coState = (V, x) => !x.c ? ["mut", bi("Bridge বাকি", "Bridge pending")] : !x.a ? ["mut", bi("data নেই", "No data")] : x.a.cov !== "full" ? ["am", bi("data কম", "Partial data")] : V.isPl ? !x.a.stock ? ["am", bi("আনুমানিক", "Estimate")] : x.a.net < 0 ? ["rd", bi("লোকসান", "Loss")] : ["gr", bi("লাভ", "Profit")] : ["gr", bi("আছে", "In")];
  const chart = V => { const M = PL_MON(), nm = (k) => `${M[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
    const txt = r => `${nm(r.k)}: ৳ ${r.a ? plS(r.a.sales) : "—"} · ${bi("আগের বছর", "year before")} ৳ ${r.b ? plS(r.b.sales) : "—"}`, sv = r => r ? +r.sales || 0 : null;
    return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("chart")} ${bi("মাসভিত্তিক বিক্রি", "Sales by month")}</h3><span class="mut sm">${esc(V.who)}</span></div>${V.tA.length || V.tB.length ? `<p class="bs-rd num" id="bs-rd">${txt(V.ms[11])}</p>
      ${barChart(V.ms.map(r => ({ l: M[r.m - 1], v: sv(r.a), w: sv(r.b), at: ` data-t="${esc(txt(r))}" aria-label="${esc(txt(r))}"` })), { btn: true, lab: bi("মাসভিত্তিক বিক্রি", "Sales by month") })}
      <div class="lgd"><span><i class="pl-la"></i>${bsLbl(V.P.tf, V.P.tt)}</span><span><i class="pl-lb"></i>${bi("তার আগের বছর", "year before")}</span>${V.tFull ? "" : `<span class="mut">${NOFULL()}</span>`}</div>` : `<div class="empty">${bi("ছবির data আনা যায়নি।", "The chart data could not be loaded.")}</div>`}</div>`; };
  const NOFULL = () => bi("আগের বছরে কিছু কোম্পানির data নেই", "some companies have no data for the year before");
  const cols = V => V.isPl ? [["gross", bi("মোট লাভ", "Gross")], ["net", bi("নিট", "Net")], ["margin", bi("মার্জিন", "Margin")]] : [["purchase", bi("ক্রয়", "Purchase")], ["expense", bi("খরচ", "Expense")]];
  const table = V => { const K = cols(V), cell = (k, x) => x == null ? "—" : k === "margin" ? x.toFixed(2) + "%" : plS(x), neg = (k, x) => K.length === 3 && x != null && x < 0 ? " pl-hn" : "";
    const row = (x, tot) => `<tr class="${tot ? "pl-tot" : ""}"><th scope="row">${tot || V.one || !x.c ? esc(x.name) : `<button type="button" class="bs-co" data-co="${x.i}" title="${bi("শুধু এই কোম্পানি দেখুন", "Show only this company")}">${esc(x.name)}</button>`}</th><td class="r num">${x.a ? plS(+x.a.sales || 0) : "—"}</td><td class="r">${V.fresh && both(x) ? chg("sales", +x.a.sales || 0, +x.b.sales || 0) : ""}</td>${K.map(([k]) => `<td class="r num${neg(k, x.a?.[k])}">${x.a ? cell(k, x.a[k]) : "—"}</td>`).join("")}<td class="r num">${x.due == null ? "—" : plS(x.due) + (tot || x.dueOk ? "" : "*")}</td><td>${x.last ? dmy(x.last) : ""}</td><td>${x.st ? `<span class="pl-pill ${x.st[0]}">${x.st[1]}</span>` : ""}</td></tr>`;
    return `<div class="card pl-card"><div class="ch ch-in"><h3>${ico("grid")} ${bi("কোন কোম্পানি কেমন করছে", "How each company is doing")}</h3><span class="mut sm">${V.P.ll}</span></div><div class="rep-scroll pl-wide"><table class="pl-t"><thead><tr><th scope="col">${bi("কোম্পানি", "Company")}</th><th scope="col" class="r">${bi("বিক্রি", "Sales")}</th><th scope="col" class="r">${bi("পরিবর্তন", "Change")}</th>${K.map(([, l]) => `<th scope="col" class="r">${l}</th>`).join("")}<th scope="col" class="r">${bi("বাজারের বাকি", "Dues")}</th><th scope="col">${bi("শেষ এন্ট্রি", "Last entry")}</th><th scope="col">${bi("অবস্থা", "Status")}</th></tr></thead>
      <tbody>${V.sc.map(x => row({ ...x, st: coState(V, x) })).join("")}${V.one ? "" : row({ name: V.who, a: V.a, b: V.b, due: V.due }, 1)}</tbody></table></div>
      <div class="pl-notes mut sm">${notesOf(V).map(n => `<p>${n}</p>`).join("")}</div></div>`; };
  const notesOf = V => [V.one ? "" : bi("মোট মানে কোম্পানিগুলোর যোগফল। নিজেদের মধ্যে বেচাকেনা বাদ দেওয়া হয়নি।", "The total adds the companies. Sales between them are not taken out.") + " " + bi("মোটে ধরা হয় না:", "Not in the total:") + " " + GRP_CO.filter((x, i) => !x[4] && grpSeen(i)).map(x => esc(x[1])).join(", ") + bi("।", "."),
    V.noStock.length ? bi("যে কোম্পানির stock নেই, তার লাভ stock adjustment ছাড়া। একটিরও না থাকলে group-এর মোট লাভও stock ছাড়া দেখানো হয়।", "A company without a stock figure shows profit before stock adjustment; if any is missing, so does the group total.") : "",
    V.due != null ? bi("বাজারের বাকি থেকে নিজেদের কোম্পানির হিসাব বাদ, আর অগ্রিম টাকা বিয়োগ করা।", "Customer dues leave out our own companies and are net of advances.") : "", V.noDue.length ? bi("* অনেক পার্টির ব্যালেন্স উল্টো (ক্রেডিট), তাই হিসাব মিলানোর আগে মোট বাকিতে ধরা হয়নি।", "* Many parties here are in credit, so this company is not in the total dues until the ledgers are matched.") : ""].filter(Boolean);
  const draw = () => {
    const V = D.V, n = V.att.filter(x => x[0] !== "gr").length; sumEl.innerHTML = pills(V);
    out.innerHTML = `<p class="bs-line">${esc(V.line)}</p>
      <div class="pl-kpi">${V.kpi.map(k => plTile({ cls: k.cls, ic: k.ic, lab: k.lab, labT: k.lab, val: val(k), badge: badge(k), sub: k.sub || "", subT: String(k.sub || "").replace(/<[^>]+>/g, ""), at: toPlOk(V, k.k) ? `data-pl="${k.k}" title="${esc(bi("লাভ-ক্ষতির পাতায় ভেঙে দেখুন", "Break it down on the Profit & Loss page"))}"` : "" })).join("")}</div>
      <div class="pl-grid bs-grid mis-row">${chart(V)}
        <div class="card pl-card"><div class="ch ch-in"><h3>${ico("flag")} ${bi("আজ নজর দিন", "Needs your attention")}</h3><span class="tag ${n ? "t-due" : ""}">${n}</span></div>${V.att.length ? `<div class="bs-att" role="list">${V.att.map(([c, ic, h, d, go, gl]) => `<div class="pl-in ${c}" role="listitem"><span>${ico(ic)}</span><p><b>${esc(h)}</b>${d ? `<br>${esc(d)}` : ""}${go ? ` <a href="${go}">${gl}</a>` : ""}</p></div>`).join("")}</div>` : `<div class="empty">${bi("নজর দেওয়ার মতো কিছু নেই।", "Nothing needs attention.")}</div>`}</div></div>
      ${table(V)}
      <div class="card pl-card"><div class="ch ch-in"><h3>${ico("check")} ${bi("কোন section-এ কাজের কী অবস্থা", "State of every section")}</h3><span class="mut sm">${bi("আজকের অবস্থা", "As of today")} · ${dmy(t)}</span></div>
        <div class="bs-secs">${V.sec.map(s => { const tag = s.go ? "a" : "div"; return `<${tag} class="bs-s"${s.go ? ` href="${s.go}"` : ""}><span class="bs-si">${ico(s.ic)}</span><span class="bs-sb"><b>${s.name}</b><small>${esc(s.txt)}</small></span><span class="pl-pill ${s.st[0]}">${s.st[1]}</span></${tag}>`; }).join("")}</div></div>`;
    $$("[data-t]", out).forEach(b => { const show = () => { $("#bs-rd", out).textContent = b.dataset.t; }; b.onpointerenter = b.onfocus = b.onclick = show; });
    $$("[data-co]", out).forEach(b => b.onclick = () => setCo(b.dataset.co));
    $$("[data-pl]", out).forEach(b => b.onclick = () => toPl(b.dataset.pl));
  };
  /* v6.290: a figure tile opens the same months on the Profit & Loss page, with that head broken down by company, Tally group and ledger */
  const PL_OF = { sales: ["sales"], gross: [], net: [], margin: [], exp: ["dexp", "iexp", "xexp"] };
  const toPlOk = (V, k) => V.isPl && k in PL_OF && D.P.from.slice(0, 4) === D.P.to.slice(0, 4) && allowed().includes("pl");
  const toPl = k => { const P = D.P; let s = {}; try { s = JSON.parse(localStorage.getItem(PL_KEY) || "{}") || {}; } catch { }
    try { localStorage.setItem(PL_KEY, JSON.stringify({ ...s, y: +P.from.slice(0, 4), fm: +P.from.slice(5, 7), tm: +P.to.slice(5, 7), cmp: F.cmp === "ly" ? "ly" : "prev", co: F.co, view: "st", dd: PL_OF[k] || [] })); } catch { }
    location.hash = "#/pl"; };
  const setCo = co => { F.co = co; $("#bs-o", v).value = co; save(); if (D) { D.V = view(); draw(); } };
  const go = a => { F.a = a; load(); };
  $$("[data-g]", v).forEach(b => b.onclick = () => { F.g = b.dataset.g; go(bsStart(F.g, t)); });
  $("#bs-p", v).onclick = () => { const f = bsSpan(F.g, F.a)[0]; go(F.g === "d" ? bsBackDay(F.a) : addDays(f, -1)); };
  $("#bs-n", v).onclick = () => { let n = addDays(bsSpan(F.g, F.a)[1], 1); if (F.g === "d" && isFri(n) && n < t) n = addDays(n, 1); go(n > t ? t : n); };
  $("#bs-c", v).onchange = e => { F.cmp = e.target.value; load(); };
  $("#bs-o", v).onchange = e => setCo(e.target.value);

  /* ---------- A4 sheet: page 1 = figures, attention, sections; page 2 = companies and months ---------- */
  const fname = () => `Business_Status_${F.co === "all" ? "Group" : GRP_CO[+F.co][1].replace(/[^A-Za-z0-9]+/g, "_")}_${D.P.from}_${D.P.to}`;
  const pgs = () => {
    const V = D.V, { P } = V, K = cols(V), td = (x, r) => `<td${r ? ' class="r"' : ""}>${x}</td>`, tone = { rd: bi("জরুরি", "Urgent"), am: bi("দেখুন", "Check"), gr: bi("ভালো", "Good") };
    const pc = (x, y) => { const p = bsPct(x, y); return p == null ? "" : `${p > 0 ? "+" : ""}${p.toFixed(2)}%`; }, num = (k, x) => x == null ? "—" : k === "margin" ? x.toFixed(2) + "%" : plS(x), title = `${bi("ব্যবসার অবস্থা", "Business status")} · ${esc(V.who)}`;
    const kp = repBox(`${P.ll} · ${bi("তুলনা", "vs")} ${P.lc}`, [bi("মূল অঙ্ক", "Key figure"), P.ll, P.lc, bi("পরিবর্তন", "Change")], V.kpi.map(k => `<tr>${td(k.lab)}${td(val(k), 1)}${td(k.y == null ? "—" : val({ ...k, x: k.y }), 1)}${td(k.x == null || k.y == null || k.off ? "" : k.k === "margin" ? `${k.x >= k.y ? "+" : "−"}${Math.abs(k.x - k.y).toFixed(2)} pp` : pc(k.x, k.y), 1)}</tr>`).join(""));
    const at = repBox(bi("আজ নজর দিন", "Needs attention"), [bi("গুরুত্ব", "Level"), "~" + bi("বিষয়", "Item"), "~" + bi("বিস্তারিত", "Detail")], V.att.map(x => `<tr>${td(tone[x[0]])}${td(esc(x[2]))}${td(esc(x[3]))}</tr>`).join(""));
    const se = repBox(`${bi("কোন section-এ কী অবস্থা", "State of every section")} · ${dmy(t)}`, [bi("Section", "Section"), "~" + bi("অবস্থা", "State"), "~" + bi("বিস্তারিত", "Detail")], V.sec.map(s => `<tr>${td(s.name)}${td(s.st[1])}${td(esc(s.txt))}</tr>`).join(""));
    const line = (x, tot) => `<tr${tot ? ' class="tot"' : ""}>${td(esc(x.name))}${td(x.a ? plS(+x.a.sales || 0) : "—", 1)}${td(V.fresh && both(x) ? pc(+x.a.sales, +x.b.sales) : "", 1)}${K.map(([k]) => td(x.a ? num(k, x.a[k]) : "—", 1)).join("")}${td(x.due == null ? "—" : plS(x.due) + (tot || x.dueOk ? "" : "*"), 1)}${td(tot ? "" : coState(V, x)[1])}</tr>`;
    const co = repBox(bi("কোম্পানি অনুযায়ী", "By company"), [bi("কোম্পানি", "Company"), bi("বিক্রি", "Sales"), bi("পরিবর্তন", "Change"), ...K.map(x => x[1]), bi("বাজারের বাকি", "Dues"), "~" + bi("অবস্থা", "Status")], V.sc.map(x => line(x)).join("") + (V.one ? "" : line({ name: V.who, a: V.a, b: V.b, due: V.due }, 1)));
    const mo = repBox(bi("মাসভিত্তিক বিক্রি", "Sales by month"), [bi("মাস", "Month"), bi("বিক্রি", "Sales"), bi("আগের বছর", "Year before"), bi("পরিবর্তন", "Change")], V.ms.map(r => `<tr>${td(`${PL_MON()[r.m - 1]} ${r.k.slice(0, 4)}`)}${td(r.a ? plS(r.a.sales) : "—", 1)}${td(r.b ? plS(r.b.sales) : "—", 1)}${td(r.a && r.b && V.tFull ? pc(+r.a.sales, +r.b.sales) : "", 1)}</tr>`).join(""));
    const sh = (id, body, note) => repSheet(id, title, P.from, P.to, "", body, note);
    return [sh("bs-s1", repOne(kp) + repOne(at) + repOne(se), esc(V.line)), sh("bs-s2", repOne(co) + repOne(mo), `${FIRM()[V.firm][1]}। ${notesOf(V).join(" ")}`)];
  };
  const snap = () => { const [a, b] = pgs(), w = document.createElement("div"); w.innerHTML = a + b; const [p, q] = w.children; $$(".dcs-one", q).forEach(x => p.insertBefore(x, $(".rep-ft", p))); return p.outerHTML; };
  const pdf = async () => { const w = document.createElement("div"); w.className = "rep-wrap pt-off"; w.innerHTML = pgs().join(""); document.body.appendChild(w);
    try { await document.fonts?.ready; await Promise.all($$("img", w).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 2000); })));
      const pages = []; for (const el of [...w.children]) { const cv = await dcCanvas(el), bl = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error("render failed")), "image/jpeg", 0.92)); pages.push({ bytes: new Uint8Array(await bl.arrayBuffer()), width: cv.width, height: cv.height }); }
      dlBlob(cbRegisterPdf(pages), fname() + ".pdf"); } finally { w.remove(); } };
  const xl = () => { const V = D.V, { P } = V, K = cols(V), r0 = x => x == null ? "" : Math.round(x), rk = (k, x) => x == null ? "" : k === "margin" ? +x.toFixed(2) : Math.round(x);
    return exportXlsx({ Summary: [[bi("মূল অঙ্ক", "Key figure"), P.ll, P.lc], ...V.kpi.map(k => [k.lab, rk(k.k, k.x), rk(k.k, k.y)]), [], [bi("হিসাবের অবস্থা", "Basis"), FIRM()[V.firm][1]], ...notesOf(V).map(n => [n])],
      Companies: [[bi("কোম্পানি", "Company"), bi("বিক্রি", "Sales"), `${bi("বিক্রি", "Sales")} ${P.lc}`, ...K.map(x => x[1]), bi("বাজারের বাকি", "Dues"), bi("শেষ এন্ট্রি", "Last entry"), bi("অবস্থা", "Status")], ...V.sc.map(x => [x.name, r0(x.a?.sales), r0(x.b?.sales), ...K.map(([k]) => rk(k, x.a?.[k])), r0(x.due), x.last ? dmy(x.last) : "", coState(V, x)[1]])],
      Months: [[bi("মাস", "Month"), bi("বিক্রি", "Sales"), bi("আগের বছর", "Year before")], ...V.ms.map(r => [r.k, r0(r.a?.sales), r0(r.b?.sales)])],
      Attention: [[bi("বিষয়", "Item"), bi("বিস্তারিত", "Detail")], ...V.att.map(x => [x[2], x[3]])],
      Sections: [["Section", bi("অবস্থা", "State"), bi("বিস্তারিত", "Detail")], ...V.sec.map(s => [s.name, s.st[1], s.txt])] }, fname() + ".xlsx"); };
  const on = (id, fn) => { const b = $("#bs-" + id, v); b.onclick = async () => { if (!D) return toast(bi("ডাটা নেই", "No data"), "err"); b.disabled = true; try { await fn(); } catch (e) { console.error(e); toast(bi("ফাইল তৈরি হয়নি: ", "Could not make the file: ") + (e.message || e), "err"); } finally { b.disabled = false; } }; };
  on("img", () => ptImgSheet(snap(), fname())); on("pdf", pdf); on("xl", xl); on("pr", () => printSheet(pgs().join(""), fname())); on("sh", () => ptShareSheet(snap(), fname(), D.V.line));
  tlPage(load); load();
  return () => { seq++; };
}
