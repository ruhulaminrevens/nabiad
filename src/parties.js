/* NABIAD Parties (v6.238): Tally ledger view by company (Admin and Boss) and the app party master list.
   Loaded after collection.js (uses dpLoad, DPARTY, dcShare, dcPng, printSheet, repSheet, repBox, repKpi) and before tally.js. */

const PT_KEY = "nb_parties_v1";
const ptPrefs = () => { try { return JSON.parse(localStorage.getItem(PT_KEY) || "{}") || {}; } catch { return {}; } };
const ptSave = o => { try { localStorage.setItem(PT_KEY, JSON.stringify({ ...ptPrefs(), ...o })); } catch { } };
const ptCanTally = () => S.me?.role === "admin" || S.me?.role === "boss";
/* Tally sign: negative = debit. Shown as a positive amount with Dr / Cr. */
const ptAmt = n => Number(Math.abs(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ptSide = n => Math.abs(n) < 0.005 ? "" : n < 0 ? "Dr" : "Cr";
const ptBal = n => Math.abs(n) < 0.005 ? "0.00" : `${ptAmt(n)} ${ptSide(n)}`;
const ptBal0 = n => Math.abs(n) < 0.5 ? "0" : `${money0(Math.abs(n))} ${ptSide(n)}`;
const ptBalH = n => Math.abs(n) < 0.005 ? `<span class="mut">0.00</span>` : (n < 0 ? drH : crH)(`${ptAmt(n)} <small class="pt-sd">${ptSide(n)}</small>`);
const ptBal0H = n => Math.abs(n) < 0.5 ? "0" : (n < 0 ? drH : crH)(ptBal0(n));
const ptMonth0 = d => d.slice(0, 8) + "01";
const ptMissing = e => e && (e.code === "PGRST202" || /could not find the function|does not exist/i.test(e.message || ""));
const ptErr = e => e?.code === "42501" || /admin or boss only/i.test(e?.message || "") ? bi("এই অংশ শুধু Admin ও Boss দেখতে পারেন।", "Only the Admin and the Boss can see this.") : esc(e?.message || String(e || ""));
const PT_CACHE = new Map();

/* demo: balances computed from the Tally Dashboard demo vouchers */
function ptDemoAll() {
  const vs = typeof tdDemoVouchers === "function" ? tdDemoVouchers() : [], led = {};
  const par = l => /Cash/.test(l) ? "Cash-in-Hand" : /Bank/.test(l) ? "Bank Accounts" : /Sales/.test(l) ? "Sales Accounts" : /Purchase/.test(l) ? "Purchase Accounts" : /Store|Mart/.test(l) ? "Dhaka Parties" : "Sundry Debtors";
  const top = p => ({ "Cash-in-Hand": "Current Assets", "Bank Accounts": "Current Assets", "Dhaka Parties": "Sundry Debtors" }[p] || p);
  vs.forEach(x => x.entries.forEach(e => { const k = x.company + "\u0001" + e.ledger; if (!led[k]) { const h = [...e.ledger].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7); led[k] = { company: x.company, ledger: e.ledger, parent: par(e.ledger), grp: top(par(e.ledger)), master: /Sales|Purchase/.test(e.ledger) ? 0 : (h % 2 ? -1 : 1) * (h % 400000) }; } }));
  ["Alpha Trading Co", "Beta Distribution Ltd.", "Gamma Factory"].forEach(c => { const k = c + "\u0001Old Dues Suspense"; led[k] = { company: c, ledger: "Old Dues Suspense", parent: "Suspense A/c", grp: "Suspense A/c", master: -25000 }; });
  return { vs, led };
}
function ptDemo(company, from, to) {
  const { vs, led } = ptDemoAll();
  if (!company) { const cs = [...new Set(Object.values(led).map(l => l.company))].sort(); return { companies: cs.map(c => ({ company: c, ledgers: Object.values(led).filter(l => l.company === c).length, first_vdate: vs.filter(x => x.company === c).map(x => x.vdate).sort()[0], last_vdate: vs.filter(x => x.company === c).map(x => x.vdate).sort().pop(), synced_at: new Date().toISOString() })) }; }
  const rows = Object.values(led).filter(l => l.company === company).map(l => ({ ledger: l.ledger, parent: l.parent, grp: l.grp, opening: l.master, dr: 0, cr: 0, n: 0 }));
  const by = new Map(rows.map(r => [r.ledger, r]));
  vs.forEach(x => { if (x.cancelled || x.company !== company || x.vdate > to) return; x.entries.forEach(e => { const r = by.get(e.ledger); if (!r) return; if (x.vdate < from) r.opening += e.amount; else { e.amount < 0 ? r.dr -= e.amount : r.cr += e.amount; r.n++; } }); });
  rows.forEach(r => { r.closing = r.opening + r.cr - r.dr; });
  return { company, from, to, first_vdate: vs.map(x => x.vdate).sort()[0], last_vdate: vs.map(x => x.vdate).sort().pop(), synced_at: new Date().toISOString(), tree: true, opening_known: true, rows: rows.sort((a, b) => (a.grp || "").localeCompare(b.grp || "") || (a.parent || "").localeCompare(b.parent || "") || a.ledger.localeCompare(b.ledger)) };
}
function ptDemoBook(company, ledger, from, to) {
  const r = ptDemo(company, from, to).rows.find(x => x.ledger === ledger) || { opening: 0 };
  const rows = tdDemoVouchers().filter(x => !x.cancelled && x.company === company && x.vdate >= from && x.vdate <= to && x.entries.some(e => e.ledger === ledger)).sort((a, b) => a.vdate.localeCompare(b.vdate))
    .map(x => ({ vdate: x.vdate, vtype: x.vtype, vno: x.vno, narration: x.narration, amt: x.entries.filter(e => e.ledger === ledger).reduce((s, e) => s + e.amount, 0), other: x.entries.filter(e => e.ledger !== ledger).map(e => e.ledger).join(" · ") }));
  const dr = rows.reduce((s, x) => s + (x.amt < 0 ? -x.amt : 0), 0), cr = rows.reduce((s, x) => s + (x.amt > 0 ? x.amt : 0), 0);
  return { company, ledger, from, to, parent: r.parent, opening: r.opening, dr, cr, n: rows.length, closing: r.opening + cr - dr, truncated: false, rows };
}
async function ptRpc(name, args, demo) {
  if (DEMO) return { data: demo() };
  const key = name + JSON.stringify(args), hit = PT_CACHE.get(key);
  if (hit && Date.now() - hit.t < 180000) { hit.u = Date.now(); return { data: hit.data }; }   /* v6.253: 3 min (was 60 s): Tally ledgers change only when the Bridge syncs */
  const { data, error } = await sb.rpc(name, args);
  if (!error) { PT_CACHE.set(key, { t: Date.now(), u: Date.now(), data, name, args }); if (PT_CACHE.size > 30) PT_CACHE.delete(PT_CACHE.keys().next().value); }
  return { data, error };
}
/* a sales login reads the same figures through sales_ledger_* (only the ledgers under its Party groups; schema_sales_ledger_login.sql) */
const ptS = () => S.me?.role === "sales", ptU = a => ptS() ? { ...a, p_user: S.me.id } : a, ptFn = n => ptS() ? n.replace("tally_", "sales_") : n;
const ptFile = () => ptS() ? "schema_sales_ledger_login.sql" : "schema_tally_ledger_balances.sql";
const ptCompanies = () => ptRpc(ptFn("tally_ledger_balances"), ptU({ p_company: null, p_from: null, p_to: null }), () => ptDemo(null));
const ptBalances = (c, f, t) => ptRpc(ptFn("tally_ledger_balances"), ptU({ p_company: c, p_from: f, p_to: t }), () => ptDemo(c, f, t));
const ptBookRpc = (c, l, f, t) => ptRpc(ptFn("tally_ledger_book"), ptU({ p_company: c, p_ledger: l, p_from: f, p_to: t }), () => ptDemoBook(c, l, f, t));

/* share an A4 sheet as an image: built off screen, then the system share sheet (or a PNG download where sharing is not available) */
async function ptShareSheet(html, name, text) {
  const w = document.createElement("div"); w.className = "rep-wrap pt-off"; w.innerHTML = html; document.body.appendChild(w);
  try {
    await Promise.all([...w.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 2000); })));
    const el = w.firstElementChild;
    if (navigator.share) await dcShare(el, name, text); else { await dcPng(el, name); toast(bi("এই ডিভাইসে শেয়ার নেই — ছবি ডাউনলোড হয়েছে", "Sharing is not available here — the image was downloaded")); }
  } finally { w.remove(); }
}
async function ptImgSheet(html, name) {
  const w = document.createElement("div"); w.className = "rep-wrap pt-off"; w.innerHTML = html; document.body.appendChild(w);
  try { await Promise.all([...w.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 2000); }))); await dcPng(w.firstElementChild, name); } finally { w.remove(); }
}
/* export buttons: a Sales login gets PDF and Image only (no Excel) */
const ptExpBtns = (k) => ptS() ? `<button class="btn" id="${k}-pr">${ico("print")} PDF</button><button class="btn" id="${k}-img">${ico("img")} ${bi("ছবি", "Image")}</button>` : `<button class="btn" id="${k}-xl">${ico("dl")} Excel</button><button class="btn" id="${k}-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button>`;
async function ptShareText(title, text) {
  try { if (navigator.share) return await navigator.share({ title, text }); await navigator.clipboard.writeText(text); toast(bi("✔ কপি হয়েছে — যেকোনো জায়গায় পেস্ট করুন", "✔ Copied — paste it anywhere")); }
  catch (e) { if (e.name !== "AbortError") toast(e.message || "Error", "err"); }
}

/* ---------- Parties page: Tally ledgers (Admin, Boss) or the app party list ---------- */
async function vDparty(v) {
  let mode = ptCanTally() ? (ptPrefs().mode || "tally") : "app", stop = null;
  const seg = () => ptCanTally() ? `<div class="pt-seg" role="tablist" aria-label="${bi("দেখার ধরন", "View")}"><button type="button" role="tab" data-ptm="tally" aria-selected="${mode === "tally"}">${ico("ledger")} ${bi("Tally লেজার", "Tally ledgers")}</button><button type="button" role="tab" data-ptm="app" aria-selected="${mode === "app"}">${ico("users")} ${bi("অ্যাপ পার্টি", "App parties")}</button></div>` : "";
  const render = async () => {
    stop?.(); stop = null;
    stop = mode === "tally" ? await ptTallyView(v, seg()) : await ptAppView(v, seg());
    $$("[data-ptm]", v).forEach(b => b.onclick = () => { if (b.dataset.ptm === mode) return; mode = b.dataset.ptm; ptSave({ mode }); render(); });
  };
  await render();
  return () => stop?.();
}

async function ptTallyView(v, seg) {
  const P = ptPrefs(), t0 = today();
  const F = { company: P.company || "", from: ptMonth0(t0), to: t0, q: "", g: "", bal: "", zero: !!P.zero, grouped: P.grouped !== false, sort: "", dir: 1, lim: 300 };
  let D = null, vis = [], gone = false, epoch = 0, deb = 0;
  v.innerHTML = head(ptS() ? bi("আমার লেজার", "My ledgers") : bi("পার্টি ও লেজার", "Parties & Ledgers"), `${seg}${ptExpBtns("pt")}<button class="btn pri" id="pt-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button>`) + `
    <div class="card pt-bar noprint">
      <div class="pt-flt">
        <div class="pt-co"><label class="f" for="pt-co">${bi("Tally কোম্পানি", "Tally company")}</label><select class="in" id="pt-co"><option>…</option></select></div>
        <div><label class="f" for="pt-fr">${bi("থেকে", "From")}</label><input class="in" type="date" id="pt-fr" value="${F.from}"></div>
        <div><label class="f" for="pt-to">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="pt-to" value="${F.to}"></div>
        <div class="pt-pre chips" id="pt-pre">${[["tm", bi("চলতি মাস", "This month")], ["lm", bi("গত মাস", "Last month")], ["ty", bi("চলতি বছর", "This year")], ["td", bi("আজ", "Today")]].map(([k, l]) => `<button type="button" class="chip${k === "tm" ? " on" : ""}" data-pp="${k}">${l}</button>`).join("")}</div>
      </div>
      <div class="pt-kpi" id="pt-kpi" aria-live="polite"></div>
      <div class="pt-flt pt-flt2">
        <div class="pt-q"><label class="f" for="pt-q">${bi("লেজার খুঁজুন", "Find ledger")}</label><input class="in" id="pt-q" type="search" autocomplete="off" placeholder="${bi("লেজার বা গ্রুপের নাম…", "Ledger or group name…")}"></div>
        <div><label class="f" for="pt-g">${bi("গ্রুপ / Under", "Group / Under")}</label><select class="in" id="pt-g"></select></div>
        <div><label class="f" for="pt-b">${bi("ব্যালান্স", "Balance")}</label><select class="in" id="pt-b"><option value="">${bi("সব", "All")}</option><option value="dr">${bi("Dr ক্লোজিং", "Dr closing")}</option><option value="cr">${bi("Cr ক্লোজিং", "Cr closing")}</option><option value="mv">${bi("এই সময়ে লেনদেন আছে", "Moved in period")}</option><option value="idle">${bi("লেনদেন নেই", "No movement")}</option></select></div>
      </div>
      <div class="pt-fresh mut xs" id="pt-fresh"></div>
    </div>
    <div class="card flush pt-card"><div class="ch"><h3>${bi("লেজার", "Ledgers")}</h3><span class="tag" id="pt-cnt">0</span><div class="sp"></div>
      <label class="pt-tg"><input type="checkbox" id="pt-gp" ${F.grouped ? "checked" : ""}> ${bi("গ্রুপ অনুযায়ী", "By group")}</label>
      <label class="pt-tg"><input type="checkbox" id="pt-z" ${F.zero ? "checked" : ""}> ${bi("শূন্য লেজারও", "Zero ledgers")}</label>
      <button class="btn sm hide" id="pt-rs">${ico("x")} ${bi("ফিল্টার মুছুন", "Clear filters")}</button></div>
      <div id="pt-out"><div style="padding:14px"><div class="skel"></div><div class="skel" style="width:70%"></div></div></div></div>`;
  const out = $("#pt-out", v), co = $("#pt-co", v);
  const tok = ROUTE_TOK, c = await ptCompanies();
  if (gone) return;
  if (c.error) {
    out.innerHTML = ptMissing(c.error) ? `<div class="alert am" style="margin:12px"><span>⚠ <b>${bi("Tally লেজার ব্যালান্সের ফাংশন এখনো বসানো হয়নি", "The Tally ledger balance functions are not installed yet")}</b> — ${bi(`Admin: Supabase SQL Editor-এ আগে <code>select make_backup('manual');</code>, তারপর <code>${ptFile()}</code> চালান। এটি শুধু পড়ে, কোনো ডেটা বদলায় না। ততক্ষণ “অ্যাপ পার্টি” দেখুন।`, `Admin: run <code>select make_backup('manual');</code> in the Supabase SQL Editor first, then <code>${ptFile()}</code>. It only reads; no data changes. Meanwhile use “App parties”.`)}</span></div>` : `<div class="alert rd" style="margin:12px">${ptErr(c.error)}</div>`;
    co.innerHTML = ""; return () => { gone = true; };
  }
  const cos = tallyShown(c.data?.companies);
  if (!cos.some(x => x.company === F.company)) F.company = (cos.find(x => /distribution/i.test(x.company)) || cos[0] || {}).company || "";
  co.innerHTML = cos.map(x => `<option value="${esc(x.company)}" ${x.company === F.company ? "selected" : ""}>${esc(tco(x.company))} · ${money0(x.ledgers)}</option>`).join("") || `<option value="">${bi("কোনো Tally কোম্পানি নেই", "No Tally company")}</option>`;
  try { dpLoad().catch(() => { }); } catch { }

  const gSel = () => {
    const rows = D?.rows || [], g = $("#pt-g", v), tops = [...new Set(rows.map(r => r.grp || "—"))].sort();
    const opts = tops.map(tp => { const subs = [...new Set(rows.filter(r => (r.grp || "—") === tp && r.parent && r.parent !== tp).map(r => r.parent))].sort();
      return `<option value="g:${esc(tp)}">${esc(tp)} (${rows.filter(r => (r.grp || "—") === tp).length})</option>` + subs.map(s => `<option value="p:${esc(s)}">  └ ${esc(s)} (${rows.filter(r => r.parent === s).length})</option>`).join(""); }).join("");
    g.innerHTML = `<option value="">${bi("সব গ্রুপ", "All groups")}</option>` + opts;
    if (F.g && ![...g.options].some(o => o.value === F.g)) F.g = "";
    g.value = F.g;
  };
  const passes = r => {
    const q = norm(F.q), zero = Math.abs(r.opening) < 0.005 && Math.abs(r.closing) < 0.005 && !r.n;
    return (F.zero || !zero) && (!F.g || (F.g.startsWith("g:") ? (r.grp || "—") === F.g.slice(2) : r.parent === F.g.slice(2)))
      && (!F.bal || (F.bal === "dr" ? r.closing < -0.004 : F.bal === "cr" ? r.closing > 0.004 : F.bal === "mv" ? r.n > 0 : !r.n))
      && (!q || norm(r.ledger + " " + (r.parent || "") + " " + (r.grp || "")).includes(q));
  };
  const sum = (rs, k) => rs.reduce((a, r) => a + (+r[k] || 0), 0);
  const tile = (cls, ic, lab, val, sub, tip) => `<div class="pt-k ${cls}"${tip ? ` title="${esc(tip)}"` : ""}><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></div>`;
  function kpi() {
    const op = sum(vis, "opening"), cl = sum(vis, "closing"), dr = sum(vis, "dr"), cr = sum(vis, "cr"), drB = vis.filter(r => r.closing < -0.004), crB = vis.filter(r => r.closing > 0.004);
    $("#pt-kpi", v).innerHTML = tile("t", "ledger", bi("লেজার", "Ledgers"), money0(vis.length), bi(`মোট ${money0(D.rows.length)} · ${vis.filter(r => r.n).length}টিতে লেনদেন`, `of ${money0(D.rows.length)} · ${vis.filter(r => r.n).length} moved`))
      + tile("o", "clock", bi("ওপেনিং", "Opening"), ptBal0H(op), dmy(F.from))
      + tile("d", "trend", bi("ডেবিট", "Debit"), drH(money0(dr)), bi(`${money0(sum(vis, "n"))} এন্ট্রি`, `${money0(sum(vis, "n"))} entries`))
      + tile("c", "coins", bi("ক্রেডিট", "Credit"), crH(money0(cr)), dmy(F.from) + " → " + dmy(F.to))
      + tile("l", "wallet", bi("ক্লোজিং", "Closing"), ptBal0H(cl), dmy(F.to))
      + tile("b", "pie", bi("Dr / Cr ব্যালান্স", "Dr / Cr balances"), drH(`${money0(-sum(drB, "closing"))} <small>Dr</small>`), `${crH(money0(sum(crB, "closing")) + " Cr")} · ${drB.length} / ${crB.length} ${bi("লেজার", "ledgers")}`, bi("Dr ক্লোজিংগুলোর যোগফল (যেমন পাওনা) আর Cr ক্লোজিংগুলোর যোগফল (যেমন দেনা)", "Sum of Dr closings (e.g. receivables) and of Cr closings (e.g. payables)"));
  }
  function fresh() {
    const ago = D.synced_at ? new Date(D.synced_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";
    $("#pt-fresh", v).innerHTML = `${ico("info")} ${bi("Tally সিঙ্ক", "Tally sync")}: <b>${esc(ago)}</b> · ${bi("শেষ ভাউচার", "Last voucher")}: <b>${D.last_vdate ? dmy(D.last_vdate) : "—"}</b> · ${bi("মিরর শুরু", "Mirror starts")}: ${D.first_vdate ? dmy(D.first_vdate) : "—"}`
      + (D.opening_known === false ? ` · <span class="am">${bi("Tally থেকে opening এখনো আসেনি — Bridge আপডেট দরকার", "Opening balances not received from Tally yet — update the Bridge")}</span>` : "")
      + ` · ${bi("ওপেনিং = Tally মাস্টারের opening + আগের সব লেনদেন। বাতিল, মুছে ফেলা ও order/memo ভাউচার বাদ।", "Opening = Tally master opening + all earlier entries. Cancelled, deleted and order/memo vouchers left out.")}`;
  }
  const SORTS = { ledger: r => r.ledger.toLowerCase(), grp: r => ((r.grp || "") + "\u0001" + (r.parent || "")).toLowerCase(), opening: r => -r.opening, dr: r => r.dr, cr: r => r.cr, closing: r => -r.closing, n: r => r.n };
  const th = (k, l, cls = "") => `<th class="${cls}${k ? " pt-so" : ""}"${k ? ` data-so="${k}" aria-sort="${F.sort === k ? (F.dir > 0 ? "ascending" : "descending") : "none"}" tabindex="0"` : ""}>${l}${k && F.sort === k ? (F.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  function table() {
    let rows = vis.slice();
    if (F.sort) { const fn = SORTS[F.sort]; rows.sort((a, b) => { const x = fn(a), y = fn(b); return (x < y ? -1 : x > y ? 1 : 0) * F.dir; }); }
    const grouped = F.grouped && !F.sort, shown = rows.slice(0, F.lim), apps = new Map((DPARTY || []).map(p => [norm(p.name), p]));
    let html = "", lastG = null, i = 0;
    for (const r of shown) {
      const g = r.grp || "—";
      if (grouped && g !== lastG) { const gr = rows.filter(x => (x.grp || "—") === g); lastG = g;
        html += `<tr class="pt-gh"><td colspan="9"><span class="pt-gn">${ico("table")} ${esc(g)}</span><span class="pt-gm">${gr.length} ${bi("লেজার", "ledgers")} · ${bi("ক্লোজিং", "Closing")} <b class="num">${ptBalH(sum(gr, "closing"))}</b></span></td></tr>`; }
      const ap = apps.get(norm(r.ledger)), st = ptSide(r.closing);
      html += `<tr data-i="${i}"><td class="r mut">${++i}</td><td class="pt-ln"><b class="pt-lk" data-op="1">${typeof ivHl === "function" ? ivHl(r.ledger, F.q) : esc(r.ledger)}</b>${r.unknown ? ` <span class="tag" title="${bi("ভাউচারে আছে, Tally মাস্টারে নেই", "In vouchers, not in the Tally master")}">?</span>` : ""}</td>
        <td class="pt-gc"><b>${esc(r.parent || "—")}</b>${r.grp && r.grp !== r.parent ? `<small>${esc(r.grp)}</small>` : ""}</td>
        <td class="r num">${ptBalH(r.opening)}</td><td class="r num">${r.dr ? drH(ptAmt(r.dr)) : '<span class="mut">—</span>'}</td><td class="r num">${r.cr ? crH(ptAmt(r.cr)) : '<span class="mut">—</span>'}</td><td class="r num pt-cl">${ptBalH(r.closing)}</td>
        <td class="pt-stc"><span class="pt-st ${st ? st.toLowerCase() : "nil"}">${st || "Nil"}</span>${r.n ? `<span class="pt-n" title="${bi("এই সময়ের এন্ট্রি", "Entries in period")}">${r.n}</span>` : `<span class="pt-idle">${bi("লেনদেন নেই", "Idle")}</span>`}</td>
        <td class="r noprint pact"><div class="pa"><button class="iconbtn sm" data-op="1" title="${bi("লেজার খুলুন", "Open ledger")}" aria-label="${bi("লেজার খুলুন", "Open ledger")}">${ico("ledger")}</button><button class="iconbtn sm" data-sh="1" title="${bi("শেয়ার", "Share")}" aria-label="${bi("শেয়ার", "Share")}">${ico("share")}</button>${ap ? `<button class="iconbtn sm" data-ap="${esc(ap.id)}" title="${bi("অ্যাপের কালেকশন খাতা", "App collection ledger")}" aria-label="${bi("অ্যাপের কালেকশন খাতা", "App collection ledger")}">${ico("wallet")}</button>` : ""}</div></td></tr>`;
    }
    out.innerHTML = rows.length ? `<div class="tw cards pt-tw"><table class="pt-t"><thead><tr>${th("", "SL", "r")}${th("ledger", bi("লেজার", "Ledger"))}${th("grp", bi("গ্রুপ / Under", "Group / Under"))}${th("opening", bi("ওপেনিং", "Opening"), "r")}${th("dr", drH(bi("ডেবিট", "Debit")), "r")}${th("cr", crH(bi("ক্রেডিট", "Credit")), "r")}${th("closing", bi("ক্লোজিং", "Closing"), "r")}${th("n", bi("অবস্থা", "Status"))}<th class="noprint"></th></tr></thead>
      <tbody>${html}</tbody><tfoot><tr><td></td><td colspan="2"><b>${bi("মোট", "Total")}</b> <span class="mut xs">(${money0(rows.length)})</span></td><td class="r num">${ptBalH(sum(rows, "opening"))}</td><td class="r num">${drH(ptAmt(sum(rows, "dr")))}</td><td class="r num">${crH(ptAmt(sum(rows, "cr")))}</td><td class="r num">${ptBalH(sum(rows, "closing"))}</td><td colspan="2"></td></tr></tfoot></table></div>
      ${rows.length > F.lim ? `<div style="padding:12px;text-align:center"><button class="btn" id="pt-more">${bi(`আরও ${Math.min(300, rows.length - F.lim)}টি দেখান (মোট ${rows.length})`, `Show ${Math.min(300, rows.length - F.lim)} more (of ${rows.length})`)}</button></div>` : ""}`
      : `<div class="empty">${D.rows.length ? bi("এই ফিল্টারে কোনো লেজার নেই", "No ledger matches these filters") : bi("এই কোম্পানির কোনো লেজার Tally থেকে আসেনি", "No ledger of this company has come from Tally")}</div>`;
    labelTables(out);
    out._rows = rows;
    const mb = $("#pt-more", out); if (mb) mb.onclick = () => { F.lim += 300; table(); };
  }
  function draw() {
    if (!D) return;
    vis = D.rows.filter(passes);
    $("#pt-cnt", v).textContent = money0(vis.length);
    $("#pt-rs", v).classList.toggle("hide", !(F.q || F.g || F.bal));
    kpi(); table();
  }
  async function load() {
    const my = ++epoch; if (!TL.quiet) F.lim = 300;
    $("#pt-fr", v).value = F.from; $("#pt-to", v).value = F.to;
    $$("#pt-pre .chip", v).forEach(b => b.classList.toggle("on", b.dataset.pp === ptPreKey()));
    if (!F.company) { out.innerHTML = `<div class="empty">${bi("কোনো Tally কোম্পানি নেই", "No Tally company")}</div>`; return; }
    tlSkel(out, `<div style="padding:14px"><div class="skel"></div><div class="skel" style="width:70%"></div><div class="skel" style="width:85%"></div></div>`);
    let r; try { r = await ptBalances(F.company, F.from, F.to); } catch (e) { r = { error: e }; }
    if (gone || my !== epoch) return;
    if (r.error) { out.innerHTML = ptMissing(r.error) ? `<div class="alert am" style="margin:12px">${bi(`ফাংশন বসানো নেই: <code>${ptFile()}</code>`, `Function not installed: <code>${ptFile()}</code>`)}</div>` : `<div class="alert rd" style="margin:12px">${ptErr(r.error)}</div>`; $("#pt-kpi", v).innerHTML = ""; return; }
    D = r.data; D.rows = (D.rows || []).map(x => ({ ...x, opening: +x.opening || 0, dr: +x.dr || 0, cr: +x.cr || 0, closing: +x.closing || 0, n: +x.n || 0 }));
    gSel(); fresh(); draw();
  }
  const ptPreKey = () => { const y = today(), m0 = ptMonth0(y), lm = new Date(m0 + "T00:00:00"); lm.setMonth(lm.getMonth() - 1); const lmS = iso(lm), lmE = iso(new Date(new Date(m0 + "T00:00:00") - 864e5));
    return F.from === m0 && F.to === y ? "tm" : F.from === lmS && F.to === lmE ? "lm" : F.from === y.slice(0, 4) + "-01-01" && F.to === y ? "ty" : F.from === y && F.to === y ? "td" : ""; };
  $("#pt-pre", v).onclick = e => { const b = e.target.closest("[data-pp]"); if (!b) return; const y = today(), m0 = ptMonth0(y);
    if (b.dataset.pp === "tm") { F.from = m0; F.to = y; } else if (b.dataset.pp === "ty") { F.from = y.slice(0, 4) + "-01-01"; F.to = y; } else if (b.dataset.pp === "td") { F.from = F.to = y; }
    else { const lm = new Date(m0 + "T00:00:00"); lm.setMonth(lm.getMonth() - 1); F.from = iso(lm); F.to = iso(new Date(new Date(m0 + "T00:00:00") - 864e5)); }
    load(); };
  co.onchange = () => { F.company = co.value; F.g = ""; ptSave({ company: F.company }); load(); };
  $("#pt-fr", v).onchange = e => { if (!e.target.value) return; F.from = e.target.value; if (F.from > F.to) F.to = F.from; load(); };
  $("#pt-to", v).onchange = e => { if (!e.target.value) return; F.to = e.target.value; if (F.to < F.from) F.from = F.to; load(); };
  $("#pt-q", v).oninput = e => { clearTimeout(deb); deb = setTimeout(() => { F.q = e.target.value; F.lim = 300; draw(); }, 120); };
  $("#pt-g", v).onchange = e => { F.g = e.target.value; F.lim = 300; draw(); };
  $("#pt-b", v).onchange = e => { F.bal = e.target.value; F.lim = 300; draw(); };
  $("#pt-z", v).onchange = e => { F.zero = e.target.checked; ptSave({ zero: F.zero }); draw(); };
  $("#pt-gp", v).onchange = e => { F.grouped = e.target.checked; if (F.grouped) F.sort = ""; ptSave({ grouped: F.grouped }); draw(); };
  $("#pt-rs", v).onclick = () => { Object.assign(F, { q: "", g: "", bal: "", lim: 300 }); $("#pt-q", v).value = ""; $("#pt-g", v).value = ""; $("#pt-b", v).value = ""; draw(); };
  const sortBy = k => { if (F.sort === k) F.dir = -F.dir; else { F.sort = k; F.dir = ["ledger", "grp"].includes(k) ? 1 : -1; } if (F.sort) { F.grouped = false; $("#pt-gp", v).checked = false; } table(); };
  out.onclick = e => {
    const so = e.target.closest("[data-so]"); if (so) return sortBy(so.dataset.so);
    const tr = e.target.closest("tr[data-i]"); if (!tr) return; const r = out._rows[+tr.dataset.i]; if (!r) return;
    if (e.target.closest("[data-op]")) ptLedgerModal(F.company, r, F.from, F.to);
    else if (e.target.closest("[data-sh]")) ptShareText(r.ledger, `${r.ledger}\n${tco(F.company)}${r.parent ? " · " + r.parent : ""}\n${dmy(F.from)} → ${dmy(F.to)}\n${LANG === "en" ? "Opening" : "ওপেনিং"}: ${ptBal(r.opening)}\n${LANG === "en" ? "Debit" : "ডেবিট"}: ${ptAmt(r.dr)}\n${LANG === "en" ? "Credit" : "ক্রেডিট"}: ${ptAmt(r.cr)}\n${LANG === "en" ? "Closing" : "ক্লোজিং"}: ${ptBal(r.closing)}\n— NABIAD Smart Finance Suite`);
    else { const ap = e.target.closest("[data-ap]"); if (ap) { const p = (DPARTY || []).find(x => x.id === ap.dataset.ap); if (p) partyLedgerModal(p); } }
  };
  out.onkeydown = e => { const so = e.target.closest("[data-so]"); if (so && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); sortBy(so.dataset.so); } };
  const sheetRows = () => (out._rows || vis);
  const sheet = (rows, cap) => {
    const body = repBox(esc(tco(F.company)) + (F.g ? " · " + esc(F.g.slice(2)) : ""), ["SL", "~" + bi("লেজার", "Ledger"), "~" + bi("গ্রুপ / Under", "Group / Under"), bi("ওপেনিং", "Opening"), drH(bi("ডেবিট", "Debit")), crH(bi("ক্রেডিট", "Credit")), bi("ক্লোজিং", "Closing")],
      rows.slice(0, cap).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.ledger)}</td><td>${esc(r.parent || "")}</td><td class="r">${ptBalH(r.opening)}</td><td class="r">${r.dr ? drH(ptAmt(r.dr)) : ""}</td><td class="r">${r.cr ? crH(ptAmt(r.cr)) : ""}</td><td class="r">${ptBalH(r.closing)}</td></tr>`).join(""),
      `<tr class="tot"><td></td><td colspan="2"><b>${bi("মোট", "Total")} (${rows.length})</b></td><td class="r"><b>${ptBalH(sum(rows, "opening"))}</b></td><td class="r"><b>${drH(ptAmt(sum(rows, "dr")))}</b></td><td class="r"><b>${crH(ptAmt(sum(rows, "cr")))}</b></td><td class="r"><b>${ptBalH(sum(rows, "closing"))}</b></td></tr>`);
    return repSheet("pt-sheet", bi("লেজার ব্যালান্স", "Ledger balances"), F.from, F.to, repKpi([[bi("লেজার", "Ledgers"), rows.length], [bi("ওপেনিং", "Opening"), ptBalH(sum(rows, "opening"))], [bi("ডেবিট", "Debit"), drH(ptAmt(sum(rows, "dr")))], [bi("ক্রেডিট", "Credit"), crH(ptAmt(sum(rows, "cr")))], [bi("ক্লোজিং", "Closing"), ptBalH(sum(rows, "closing")), "k1"]]), body, rows.length > cap ? bi(`প্রথম ${cap}টি লেজার; মোট সব লেজারের।`, `First ${cap} ledgers; totals cover all.`) : "");
  };
  const fname = () => `Ledgers_${norm(F.company).slice(0, 24)}_${F.from}_${F.to}`;
  if ($("#pt-img", v)) $("#pt-img", v).onclick = async e => { const rows = sheetRows(); if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err"); const b = e.currentTarget; b.disabled = true; try { await ptImgSheet(sheet(rows, 250), fname()); } finally { b.disabled = false; } };
  if ($("#pt-xl", v)) $("#pt-xl", v).onclick = () => { const rows = sheetRows(); if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err");
    exportXlsx({ Ledgers: [["SL", "Ledger", "Under (parent)", "Primary group", `Opening ${F.from} (Dr-/Cr+)`, "Debit", "Credit", `Closing ${F.to} (Dr-/Cr+)`, "Side", "Entries"], ...rows.map((r, i) => [i + 1, r.ledger, r.parent || "", r.grp || "", r.opening, r.dr, r.cr, r.closing, ptSide(r.closing) || "Nil", r.n])] }, fname() + ".xlsx"); };
  $("#pt-pr", v).onclick = () => { const rows = sheetRows(); if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err"); printSheet(sheet(rows, 5000), fname()); };
  $("#pt-sh", v).onclick = async e => { const rows = sheetRows(); if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err"); const b = e.currentTarget; b.disabled = true;
    try { await ptShareSheet(sheet(rows, 250), fname(), `${tco(F.company)} — ${dmy(F.from)} → ${dmy(F.to)} · ${rows.length} ${LANG === "en" ? "ledgers" : "লেজার"} · ${LANG === "en" ? "Closing" : "ক্লোজিং"} ${ptBal(sum(rows, "closing"))}`); } finally { b.disabled = false; } };
  tlPage(load, false, tok); await load();
  return () => { gone = true; clearTimeout(deb); };
}

/* one ledger in a window: opening, entries with running balance, closing; Excel, Print A4, Share */
function ptLedgerModal(company, row, from, to) {
  let f = from, t = to, d = null;
  const k4 = () => d ? `<div class="pt-mk"><div class="o"><span>${bi("ওপেনিং", "Opening")}</span><b class="num">${ptBalH(d.opening)}</b><i>${dmy(f)}</i></div><div class="d"><span>${bi("ডেবিট", "Debit")}</span><b class="num">${drH(ptAmt(d.dr))}</b><i>${money0(d.n)} ${bi("এন্ট্রি", "entries")}</i></div><div class="c"><span>${bi("ক্রেডিট", "Credit")}</span><b class="num">${crH(ptAmt(d.cr))}</b><i>${dmy(f)} → ${dmy(t)}</i></div><div class="l"><span>${bi("ক্লোজিং", "Closing")}</span><b class="num">${ptBalH(d.closing)}</b><i>${dmy(t)}</i></div></div>` : "";
  const lines = () => { let run = +d.opening || 0; return (d.rows || []).map(x => { run += +x.amt; return { ...x, run }; }); };
  const draw = root => {
    $("#pl-k", root).innerHTML = k4();
    const ls = lines();
    $("#pl-t", root).innerHTML = `${d.truncated ? `<div class="alert am" style="margin-bottom:8px">${bi("প্রথম ৩,০০০ এন্ট্রি দেখানো হচ্ছে; মোট সবগুলোর। সময় ছোট করুন।", "Showing the first 3,000 entries; totals cover all. Narrow the period.")}</div>` : ""}<div class="tw pt-mt"><table><thead><tr><th>${bi("তারিখ", "Date")}</th><th>${bi("ধরন / নং", "Type / No.")}</th><th>${bi("বিবরণ", "Particulars")}</th><th class="r">${drH(bi("ডেবিট", "Debit"))}</th><th class="r">${crH(bi("ক্রেডিট", "Credit"))}</th><th class="r">${bi("ব্যালান্স", "Balance")}</th></tr></thead><tbody>
      <tr class="pt-ob"><td>${dmy(f)}</td><td colspan="4"><b>${bi("ওপেনিং ব্যালান্স", "Opening balance")}</b></td><td class="r num"><b>${ptBalH(d.opening)}</b></td></tr>
      ${ls.map(x => `<tr><td>${dmy(x.vdate)}</td><td>${esc(x.vtype || "—")}<div class="mut xs">${esc(x.vno || "")}</div></td><td>${esc(x.other || "—")}${x.narration ? `<div class="mut xs">${esc(x.narration)}</div>` : ""}</td><td class="r num">${x.amt < 0 ? drH(ptAmt(x.amt)) : ""}</td><td class="r num">${x.amt > 0 ? crH(ptAmt(x.amt)) : ""}</td><td class="r num">${ptBalH(x.run)}</td></tr>`).join("") || `<tr><td colspan="6" class="mut" style="text-align:center">${bi("এই সময়ে কোনো এন্ট্রি নেই", "No entries in this period")}</td></tr>`}
      </tbody><tfoot><tr><td colspan="3"><b>${bi("মোট / ক্লোজিং", "Total / Closing")}</b></td><td class="r num"><b>${drH(ptAmt(d.dr))}</b></td><td class="r num"><b>${crH(ptAmt(d.cr))}</b></td><td class="r num"><b>${ptBalH(d.closing)}</b></td></tr></tfoot></table></div>`;
    labelTables($("#pl-t", root));
  };
  const sheet = () => { const ls = lines();
    return repSheet("pt-lsheet", bi("লেজার", "Ledger") + " · " + esc(row.ledger), f, t, repKpi([[bi("ওপেনিং", "Opening"), ptBalH(d.opening)], [bi("ডেবিট", "Debit"), drH(ptAmt(d.dr))], [bi("ক্রেডিট", "Credit"), crH(ptAmt(d.cr))], [bi("ক্লোজিং", "Closing"), ptBalH(d.closing), "k1"]]),
      repBox(esc(row.ledger) + " · " + esc(tco(company)) + (d.parent ? " · " + esc(d.parent) : ""), ["~" + bi("তারিখ", "Date"), "~" + bi("ধরন / নং", "Type / No."), "~" + bi("বিবরণ", "Particulars"), drH(bi("ডেবিট", "Debit")), crH(bi("ক্রেডিট", "Credit")), bi("ব্যালান্স", "Balance")],
        `<tr><td>${dmy(f)}</td><td colspan="4"><b>${bi("ওপেনিং ব্যালান্স", "Opening balance")}</b></td><td class="r"><b>${ptBalH(d.opening)}</b></td></tr>` + ls.map(x => `<tr><td>${dmy(x.vdate)}</td><td>${esc(x.vtype || "")} ${esc(x.vno || "")}</td><td>${esc(x.other || "")}${x.narration ? ` — ${esc(x.narration)}` : ""}</td><td class="r">${x.amt < 0 ? drH(ptAmt(x.amt)) : ""}</td><td class="r">${x.amt > 0 ? crH(ptAmt(x.amt)) : ""}</td><td class="r">${ptBalH(x.run)}</td></tr>`).join(""),
        `<tr class="tot"><td colspan="3"><b>${bi("মোট / ক্লোজিং", "Total / Closing")}</b></td><td class="r"><b>${drH(ptAmt(d.dr))}</b></td><td class="r"><b>${crH(ptAmt(d.cr))}</b></td><td class="r"><b>${ptBalH(d.closing)}</b></td></tr>`)); };
  const fname = () => `Ledger_${norm(row.ledger).slice(0, 28)}_${f}_${t}`;
  modal(`<h2 class="pt-mh"><span class="pt-mi">${ico("ledger")}</span><span><b>${esc(row.ledger)}</b><small>${esc(tco(company))}${row.parent ? " · " + esc(row.parent) : ""}${row.grp && row.grp !== row.parent ? " · " + esc(row.grp) : ""}</small></span></h2>
    <div class="row pt-mf"><div><label class="f" for="pl-f">${bi("থেকে", "From")}</label><input class="in" type="date" id="pl-f" value="${f}"></div><div><label class="f" for="pl-t2">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="pl-t2" value="${t}"></div>
      <div class="chips"><button class="chip" type="button" data-mp="m">${bi("চলতি মাস", "This month")}</button><button class="chip" type="button" data-mp="y">${bi("চলতি বছর", "This year")}</button></div></div>
    <div id="pl-k" style="margin:12px 0"><div class="skel"></div></div><div id="pl-t"><div class="skel"></div><div class="skel" style="width:60%"></div></div>
    <div class="modal-actions pt-ma">${ptExpBtns("pl")}<button class="btn" id="pl-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button><button class="btn pri" id="pl-x">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
    $(".modal", root).classList.add("pt-modal");
    const load = async () => { $("#pl-f", root).value = f; $("#pl-t2", root).value = t; $("#pl-k", root).innerHTML = `<div class="skel"></div>`;
      let r; try { r = await ptBookRpc(company, row.ledger, f, t); } catch (e) { r = { error: e }; }
      if (!root.isConnected) return;
      if (r.error) { d = null; $("#pl-k", root).innerHTML = ""; $("#pl-t", root).innerHTML = `<div class="alert ${ptMissing(r.error) ? "am" : "rd"}">${ptMissing(r.error) ? bi(`ফাংশন বসানো নেই: <code>${ptFile()}</code>`, `Function not installed: <code>${ptFile()}</code>`) : ptErr(r.error)}</div>`; return; }
      d = r.data; draw(root); };
    $("#pl-x", root).onclick = close;
    $("#pl-f", root).onchange = e => { if (!e.target.value) return; f = e.target.value; if (f > t) t = f; load(); };
    $("#pl-t2", root).onchange = e => { if (!e.target.value) return; t = e.target.value; if (t < f) f = t; load(); };
    $$("[data-mp]", root).forEach(b => b.onclick = () => { const y = today(); f = b.dataset.mp === "m" ? ptMonth0(y) : y.slice(0, 4) + "-01-01"; t = y; load(); });
    if ($("#pl-img", root)) $("#pl-img", root).onclick = async e => { if (!d) return; const b = e.currentTarget; b.disabled = true; try { await ptImgSheet(sheet(), fname()); } finally { b.disabled = false; } };
    if ($("#pl-xl", root)) $("#pl-xl", root).onclick = () => { if (!d) return; exportXlsx({ Ledger: [["Date", "Type", "Voucher No", "Particulars", "Narration", "Debit", "Credit", "Balance (Dr-/Cr+)", "Side"], [f, "", "", "Opening balance", "", "", "", +d.opening, ptSide(d.opening)], ...lines().map(x => [x.vdate, x.vtype || "", x.vno || "", x.other || "", x.narration || "", x.amt < 0 ? -x.amt : 0, x.amt > 0 ? +x.amt : 0, x.run, ptSide(x.run)]), [t, "", "", "Closing balance", "", +d.dr, +d.cr, +d.closing, ptSide(d.closing)]] }, fname() + ".xlsx"); };
    $("#pl-pr", root).onclick = () => d && printSheet(sheet(), fname());
    $("#pl-sh", root).onclick = async e => { if (!d) return; const b = e.currentTarget; b.disabled = true; try { await ptShareSheet(sheet(), fname(), `${row.ledger} — ${tco(company)}\n${dmy(f)} → ${dmy(t)} · ${LANG === "en" ? "Closing" : "ক্লোজিং"} ${ptBal(d.closing)}`); } finally { b.disabled = false; } };
    load();
  });
}

/* ---------- App party master list (Distribution collection parties) ---------- */
async function ptAppView(v, seg) {
  const admin = S.me.role === "admin", canAdd = S.me.role !== "boss"; const F = { q: "", asm: "", ph: "", act: "1", lim: 200 }; let list = [];
  v.innerHTML = head(bi("পার্টি তালিকা", "Parties"), `${seg}<button class="btn" id="dp-asm">${ico("users")} ASM তালিকা</button><button class="btn" id="dp-xl">${ico("dl")} Excel</button>${canAdd ? `<button class="btn pri" id="dp-new">${ico("plus")} নতুন পার্টি</button>` : ""}`) + `<div class="card tbar tb-stack noprint"><div class="dcx-stats s4" id="dp-kpi"></div><div class="row pflt"><div class="pq"><label class="f">খুঁজুন</label><input class="in" id="dp-q" type="search" autocomplete="off" placeholder="${bi("পার্টি, ASM, ফোন, ঠিকানা…", "Party, ASM, phone, address…")}"></div><div><label class="f">ASM</label><select class="in" id="dp-fa"></select></div><div><label class="f">অবস্থা</label><select class="in" id="dp-fs"><option value="1">সক্রিয়</option><option value="0">নিষ্ক্রিয়</option><option value="">সব</option></select></div></div></div>
   <p class="iv-desc noprint">${ico("info")}<span>${bi("“ASM ঠিক করা নেই” বা “ফোন নেই” কার্ডে চাপলে শুধু সেগুলো দেখাবে। “ASM তালিকা” থেকে কোনো নামে চাপলে তালিকা সেটা দিয়ে ফিল্টার হবে।", "Tap “ASM not set” or “No phone” to see only those parties. In “ASM list”, tap a name to filter this list by it.")}</span></p>
   <div class="card flush"><div class="ch"><h3>পার্টি তালিকা</h3><span class="tag" id="dp-cnt">0</span><div class="sp"></div><button class="btn sm hide" id="dp-rs">${ico("x")} ${bi("ফিল্টার মুছুন", "Clear filters")}</button></div><div id="dp-out"></div></div>`;
  const out = $("#dp-out", v);
  try { list = await dpLoad(true); } catch (e) { out.innerHTML = `<div class="alert rd" style="margin:12px">${esc(dcErr(e))}</div>`; return; }
  function filters() {
    const fa = $("#dp-fa", v), a0 = F.asm;
    fa.innerHTML = `<option value="">সব ASM</option><option value="__none" ${a0 === "__none" ? "selected" : ""}>ASM নেই</option>` + dcAsms().map(a => `<option ${a === a0 ? "selected" : ""}>${esc(a)}</option>`).join("");
  }
  function draw() {
    list = DPARTY || list; const q = norm(F.q);
    const vis = list.filter(p => (F.act === "" || (F.act === "1") === p.active) && (!F.asm || (F.asm === "__none" ? !p.asm : p.asm === F.asm)) && (!F.ph || !p.phone) && (!q || norm([p.name, p.asm, p.phone, p.contact_person, p.address, p.note].join(" ")).includes(q)));
    $("#dp-kpi", v).innerHTML = (() => { const tip = bi("ট্যাপ করলে শুধু এগুলো দেখাবে", "Tap to filter"), tile = (cls, ic, lab, val, sub, kf) => `<${kf ? "button type=\"button\"" : "div"} class="dcx-stat ${cls}${kf ? " kclick" : ""}"${kf ? ` data-kf="${kf}" title="${tip}"` : ""}><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></${kf ? "button" : "div"}>`; return tile("t", "users", bi("মোট পার্টি", "Total parties"), list.length, bi(`সক্রিয় ${list.filter(p => p.active).length}`, `Active ${list.filter(p => p.active).length}`)) + tile("a", "users", "ASM / Salesman", dcAsms().length, bi("জন", "people")) + tile("p", "flag", bi("ASM ঠিক করা নেই", "ASM not set"), list.filter(p => !p.asm).length, bi("পার্টি", "Party"), "asm") + tile("h", "flag", bi("ফোন নম্বর নেই", "No phone"), list.filter(p => !p.phone).length, bi("পার্টি", "Party"), "ph"); })();
    $("#dp-cnt", v).textContent = vis.length;
    $$(".kclick", v).forEach(k => k.onclick = () => { if (k.dataset.kf === "asm") F.asm = "__none"; else F.ph = "1"; F.act = ""; $("#dp-fs", v).value = ""; F.lim = 200; filters(); draw(); window.scrollTo({ top: $("#dp-out", v).getBoundingClientRect().top + scrollY - 120, behavior: "smooth" }); });
    $("#dp-rs", v).classList.toggle("hide", !(F.q || F.asm || F.ph || F.act !== "1"));
    out.innerHTML = vis.length ? `<div class="tw cards"><table class="ptab"><thead><tr><th class="r">#</th><th>পার্টি</th><th>ASM / Salesman</th><th>${bi("যোগাযোগ", "Contact")}</th><th>অবস্থা</th><th class="r noprint"></th></tr></thead><tbody>${vis.slice(0, F.lim).map((p, i) => `<tr class="${p.active ? "" : "dim"}"><td class="r mut">${i + 1}</td><td><b>${typeof ivHl === "function" ? ivHl(p.name, F.q) : esc(p.name)}</b>${p.contact_person ? `<div class="mut xs">${esc(p.contact_person)}</div>` : ""}${p.address ? `<div class="mut xs">${esc(p.address)}</div>` : ""}</td><td>${esc(p.asm) || '<span class="am">—</span>'}</td><td>${p.phone ? `<a href="tel:${esc(p.phone)}">${esc(p.phone)}</a>` : '<span class="am">—</span>'}</td><td>${p.active ? '<span class="dst approved">সক্রিয়</span>' : '<span class="dst cancelled">নিষ্ক্রিয়</span>'}</td><td class="r noprint pact"><div class="pa"><button class="iconbtn sm" data-lg="${p.id}" title="${bi("খাতা", "Ledger")}" aria-label="${bi("খাতা", "Ledger")}">${ico("ledger")}</button>${admin ? `<button class="iconbtn sm" data-ed="${p.id}" title="${bi("এডিট", "Edit")}" aria-label="${bi("এডিট", "Edit")}">${ico("edit")}</button>` : ""}</div></td></tr>`).join("")}</tbody></table></div>${vis.length > F.lim ? `<div style="padding:12px;text-align:center"><button class="btn" id="dp-more">আরও ${Math.min(200, vis.length - F.lim)}টি দেখান (মোট ${vis.length})</button></div>` : ""}` : `<div class="empty">কোনো পার্টি পাওয়া যায়নি</div>`;
    labelTables(out);
    $$("[data-ed]", out).forEach(b => b.onclick = () => dpartyModal(list.find(p => p.id === b.dataset.ed), () => { filters(); draw(); }));
    $$("[data-lg]", out).forEach(b => b.onclick = () => partyLedgerModal(list.find(p => p.id === b.dataset.lg)));
    const mb = $("#dp-more", out); if (mb) mb.onclick = () => { F.lim += 200; draw(); };
  }
  filters(); draw();
  $("#dp-rs", v).onclick = () => { Object.assign(F, { q: "", asm: "", ph: "", act: "1", lim: 200 }); $("#dp-q", v).value = ""; $("#dp-fs", v).value = "1"; filters(); draw(); };
  $("#dp-q", v).oninput = e => { F.q = e.target.value; F.lim = 200; draw(); };
  $("#dp-fa", v).onchange = e => { F.asm = e.target.value; F.lim = 200; draw(); }; $("#dp-fs", v).onchange = e => { F.act = e.target.value; F.lim = 200; draw(); };
  const nw = $("#dp-new", v); if (nw) nw.onclick = () => dpartyModal({}, () => { filters(); draw(); });
  $("#dp-xl", v).onclick = () => exportXlsx({ Parties: [["Party", "ASM / Salesman", "Contact Person", "Contact No.", "Full Address", "District", "Division", "Active"], ...list.map(p => [p.name, p.asm, p.contact_person, p.phone, p.address, p.district, p.division, p.active ? "Yes" : "No"])] }, `Distribution_Parties_${today()}.xlsx`);
  $("#dp-asm", v).onclick = function openAsm() {
    const canAdd = S.me.role !== "boss";
    const names = new Map(); DASM.forEach(a => names.set(a.name, { ...a, n: 0 })); list.forEach(p => { if (!p.asm) return; const o = names.get(p.asm) || { id: null, name: p.asm, active: true, n: 0 }; o.n++; names.set(p.asm, o); });
    const rows = [...names.values()].sort((a, b) => a.name.localeCompare(b.name));
    modal(`<h2>ASM / Salesman তালিকা</h2><div class="mut sm" style="margin-bottom:8px">${admin ? bi("নাম বদলালে সংশ্লিষ্ট পার্টি আপডেট হবে। আগের কালেকশনে পুরনো নাম থাকবে।", "Renaming updates linked parties. Past collections keep the old name.") : ""}</div>${canAdd ? `<button class="btn pri sm" id="am-add" style="margin-bottom:10px">${ico("plus")} নতুন ASM</button>` : ""}<div class="ivd-find"><span class="ivd-find-i" aria-hidden="true">${ico("search")}</span><input class="in" id="am-q" type="search" autocomplete="off" placeholder="${bi("ASM খুঁজুন…", "Find ASM…")}"></div>
      <div class="iv-cg" id="am-f" style="margin:8px 0">${[["", bi("সব", "All"), rows.length], ["on", bi("সক্রিয়", "Active"), rows.filter(r => r.active).length], ["off", bi("নিষ্ক্রিয়", "Inactive"), rows.filter(r => !r.active).length], ["zero", bi("পার্টি নেই", "No parties"), rows.filter(r => !r.n).length]].map(([k, l, n]) => `<button type="button" class="chip sm${k ? "" : " on"}" data-amf="${k}">${l} <b>${n}</b></button>`).join("")}</div>
      <p class="mut xs" style="margin:0 0 8px">${bi("নামে চাপলে শুধু সেই ASM-এর পার্টি দেখাবে।", "Tap a name to show only that ASM's parties.")}</p>
      <div class="am-list">${rows.map((r, i) => { const mxn = Math.max(1, ...rows.map(x => x.n)); return `<div class="am-it${r.active ? "" : " dim"}" data-amq="${esc(norm(r.name))}" data-amk="${r.active ? "on" : "off"}${r.n ? "" : " zero"}"><button type="button" class="am-nm" data-amgo="${i}" title="${bi("এই ASM-এর পার্টি দেখুন", "Show this ASM's parties")}"><b>${esc(r.name)}</b><span class="am-meta"><i class="gx-bar sm"><s style="width:${(r.n / mxn * 100).toFixed(1)}%"></s></i><span class="num">${r.n} ${bi("পার্টি", r.n === 1 ? "party" : "parties")}</span>${r.level ? `<span class="tag sl-lv">${esc(r.level)}</span>` : ""}${r.manager_id && DASM.find(a => a.id === r.manager_id) ? `<span class="mut xs">↑ ${esc(DASM.find(a => a.id === r.manager_id).name)}</span>` : ""}${r.active ? `<span class="dst approved">${bi("সক্রিয়", "Active")}</span>` : `<span class="dst cancelled">${bi("নিষ্ক্রিয়", "Inactive")}</span>`}</span></button>${admin ? `<div class="am-act">${r.id && SALES_LEVELS ? `<button class="iconbtn sm" data-lv="${i}" title="${bi("লেভেল ও ম্যানেজার", "Level and manager")}" aria-label="${bi("লেভেল ও ম্যানেজার", "Level and manager")}">${ico("sliders")}</button>` : ""}<button class="iconbtn sm" data-rn="${i}" title="${bi("নাম বদলান", "Rename")}" aria-label="${bi("নাম বদলান", "Rename")}">${ico("edit")}</button>${r.id ? `<button class="iconbtn sm ${r.active ? "" : "gr"}" data-ac="${i}" title="${r.active ? bi("নিষ্ক্রিয় করুন", "Mark inactive") : bi("সক্রিয় করুন", "Mark active")}" aria-label="${r.active ? bi("নিষ্ক্রিয় করুন", "Mark inactive") : bi("সক্রিয় করুন", "Mark active")}">${ico(r.active ? "xmark" : "check")}</button><button class="iconbtn sm rd" data-dl="${i}" title="${bi("মুছুন", "Delete")}" aria-label="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : ""}</div>` : ""}</div>`; }).join("") || `<div class="empty">${bi("কোনো ASM নেই", "No ASM yet")}</div>`}</div><div class="hint rd" id="am-e"></div><div class="row" style="margin-top:14px"><button class="btn" id="am-x">বন্ধ</button></div>`, (root, close) => {
      $("#am-x", root).onclick = close; const e = m => $("#am-e", root).textContent = m || "";
      $(".modal", root).classList.add("iv-modal");
      let amF = ""; const amFilt = () => { const q = norm($("#am-q", root).value); $$(".am-it", root).forEach(it => { it.hidden = !((!q || it.dataset.amq.includes(q)) && (!amF || it.dataset.amk.split(" ").includes(amF))); }); };
      $("#am-q", root).oninput = amFilt;
      $("#am-f", root).onclick = ev => { const b = ev.target.closest("[data-amf]"); if (!b) return; amF = b.dataset.amf; $$("#am-f .chip", root).forEach(x => x.classList.toggle("on", x === b)); amFilt(); };
      $$("[data-amgo]", root).forEach(b => b.onclick = () => { const r = rows[+b.dataset.amgo]; F.asm = r.name; F.act = ""; $("#dp-fs", v).value = ""; F.lim = 200; close(); filters(); draw(); window.scrollTo({ top: $("#dp-out", v).getBoundingClientRect().top + scrollY - 120, behavior: "smooth" }); });
      const again = async () => { await dpLoad(true); list = DPARTY; filters(); draw(); openAsm(); };
      const add = $("#am-add", root); if (add) add.onclick = () => askText("নতুন ASM / Salesman", "নাম লিখুন (যেমন: Rahim-ASM-Bogura)", "", async n => { if (names.has(n) || [...names.keys()].some(k => norm(k) === norm(n))) throw new Error("এই নামে ASM আগেই আছে"); await API.asmAdd(n); toast("✔ ASM যোগ হয়েছে"); again(); });
      $$("[data-rn]", root).forEach(b => b.onclick = () => { const r = rows[+b.dataset.rn]; askText("ASM-এর নাম বদলান", "নতুন নাম", r.name, async n => { if (n === r.name) return; await API.asmRename(r, n); toast("✔ ASM-এর নাম বদলানো হয়েছে"); again(); }); });
      $$("[data-lv]", root).forEach(b => b.onclick = () => salesLevelModal(rows[+b.dataset.lv], again));
      $$("[data-ac]", root).forEach(b => b.onclick = async () => { const r = rows[+b.dataset.ac]; try { await API.asmActive(r.id, !r.active); toast(r.active ? "✔ নিষ্ক্রিয় করা হয়েছে" : "✔ সক্রিয় করা হয়েছে"); again(); } catch (x) { e(dcErr(x)); } });
      $$("[data-dl]", root).forEach(b => b.onclick = async () => {
        const r = rows[+b.dataset.dl]; e("");
        try {
          const c = await API.asmUsage(r.name);
          if (r.n > 0 || c > 0) return e(bi(`"${r.name}" — ${r.n}টি পার্টি ও ${c}টি কালেকশন রেকর্ডে আছে, মুছা যাবে না। "নিষ্ক্রিয়" করুন।`, `"${r.name}" is used by ${r.n} part${r.n === 1 ? "y" : "ies"} and ${c} collection record(s) — it cannot be deleted. Mark it "Inactive" instead.`));
          if (!ask(bi(`"${r.name}" মুছে ফেলবেন? (কোনো পার্টি বা রেকর্ড নেই)`, `Delete "${r.name}"? (No parties or records)`))) return;
          await API.asmDelete(r.id); toast("✔ মুছে ফেলা হয়েছে"); again();
        } catch (x) { e(dcErr(x)); }
      });
    });
  };
}

