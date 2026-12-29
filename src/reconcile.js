/* NABIAD — Tally ↔ app reconcile for Nabiad-Cash & Bank (v6.226).
   Bank: daily app Bank Closing movement vs Tally bank-ledger movement, Tally drafts for missing days.
   Cash: Cash Book Tally vouchers vs the Bridge mirror, per day; sync from the mirror.
   Inter-company: Cash & Bank vouchers paired with each unit's vouchers (auto, suggested, manual).
   v6.230: Inter-company filters, several vouchers on each side as one group link, narration-aware
   matching and smart suggestions (same amount, sums, name match). DB: schema_ic_reconcile_v2.sql (order 44).
   Admin and Boss read; only the Admin changes anything. DB: schema_cashbank_reconcile.sql (order 41). */
const RC_KEY = "nabiad_recon";
const RC_START = "2026-01-01";
const rcMissing = e => e && (e.code === "PGRST202" || /could not find the function/i.test(e.message || ""));
const rcNotSet = () => `<div class="empty">${bi("Tally মিলানো এখনো চালু হয়নি (SQL বাকি: schema_cashbank_reconcile.sql)।", "Tally reconcile is not set up yet (SQL pending: schema_cashbank_reconcile.sql).")}</div>`;
const rcAmt = n => n === null || n === undefined ? "—" : (n < 0 ? "−" : "") + money(Math.abs(Math.round(n * 100) / 100));
const rcSigned = n => n === null || n === undefined ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(Math.round(n * 100) / 100));
const rcAddDay = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
/* demo mode: synthetic inter-company vouchers (no real names) so the matching screens can be tried */
const RC_DEMO_IC = (() => {
  const cb = (guid, vdate, vno, amount, narration, x = {}) => ({ side: "cb", guid, vdate, vtype: "Receipt", vno, amount, narration, ledgers: "Unit Alpha · Cash", party: null, status: null, method: null, pair_guid: null, grp: null, note: null, by_name: null, ...x });
  const un = (guid, vdate, vno, amount, narration, party, x = {}) => ({ side: "unit", guid, vdate, vtype: "Journal", vno, amount, narration, ledgers: "NABIAD-CASH & BANK · " + party, party, status: null, method: null, pair_guid: null, grp: null, note: null, by_name: null, ...x });
  return [
    cb("d1", "2026-11-30", "910", 250000, "Collection by area manager"),
    un("e1", "2026-11-30", "61", 50000, "Shop North", "Shop North-Town", { vtype: "Receipt" }), un("e2", "2026-11-30", "62", 150000, "Shop East", "Shop East-Town", { vtype: "Receipt" }),
    un("e3", "2026-11-30", "63", 20000, "Shop South", "Shop South-Town", { vtype: "Receipt" }), un("e4", "2026-11-30", "64", 20000, "Shop West", "Shop West-Town", { vtype: "Receipt" }),
    un("e5", "2026-11-30", "65", 10000, "Shop Centre", "Shop Centre-Town", { vtype: "Receipt" }),
    cb("d2", "2026-11-29", "905", 50000, "Brother"), un("e6", "2026-11-29", "58", 50000, "BTC", "Brothers Trade Center-Old Market"),
    cb("d3", "2026-11-26", "900", 7000, "Delta shop", { status: "suggested", method: "amount±3d+name", pair_guid: "e7" }), un("e7", "2026-11-28", "55", 7000, "Delta", "Delta Shop-Town", { status: "suggested", method: "amount±3d+name", pair_guid: "d3" }),
    cb("d4", "2026-11-25", "890", 100000, "Kamal Gulshan", { status: "auto", method: "date+amount+name", pair_guid: "e8" }), un("e8", "2026-11-25", "50", 100000, "KS", "Kamal Store-Gulshan", { status: "auto", method: "date+amount+name", pair_guid: "d4" }),
    cb("d5", "2026-11-24", "880", 30000, "Babul store", { status: "missing_unit", method: "manual", note: "Not posted yet", by_name: "Admin" })
  ];
})();
const rcDemo = (fn, args) => {
  const L = RC_DEMO_IC;
  if (fn === "ic_summary") return [{ unit_company: "Unit Alpha", cb_n: 5, cb_amt: 437000, unit_n: 8, unit_amt: 407000, matched_n: 1, suggested_n: 1, cb_open_n: 2, cb_open_amt: 300000, unit_open_n: 6, unit_open_amt: 300000, marked_n: 1 }];
  if (fn === "ic_list") return L.filter(x => args.p_mode === "all" || !IC_MATCHED.has(x.status));
  return undefined;
};
async function rcRpc(fn, args) {
  if (DEMO) { const d = rcDemo(fn, args); return d ? { data: d, error: null } : { data: null, error: { demo: true, message: bi("ডেমোতে সেভ হয় না", "Not saved in demo mode") } }; }
  /* v6.253 (speed): read-only answers are kept for 60 s so switching tabs or coming back is instant; any action (match, link, fill, sync) clears them */
  if (!RC_READ.has(fn)) { dropCache("rc:"); try { return await sb.rpc(fn, args); } catch (e) { return { data: null, error: e }; } finally { dropCache("rc:"); } }
  try { return await tallyCached("rc:" + fn + JSON.stringify(args || {}), () => sb.rpc(fn, args), 60000); } catch (e) { return { data: null, error: e }; }
}
const RC_READ = new Set(["bank_tally_daily", "cash_tally_day_check", "ic_summary", "ic_list", "ic_unmatched"]);
const rcErr = (r, what) => r.error?.demo ? `<div class="empty">${bi("ডেমোতে Tally ডাটা নেই।", "No Tally data in demo mode.")}</div>`
  : rcMissing(r.error) ? rcNotSet() : `<div class="empty">${what || bi("তথ্য আনা যায়নি।", "Could not load.")} ${esc(r.error?.message || "")}</div>`;

/* v6.230 inter-company helpers: word match like the DB's ic_words(), subset sums for group suggestions */
const IC = { co: "", cb: new Set(), unit: new Set() };   /* ticked vouchers, kept while the company stays the same */
const IC_MATCHED = new Set(["auto", "linked", "grouped"]);
const IC_STOP = new Set("nabiad cash bank ltd limited the and from for via paid received receipt payment amount taka vai bhai sir store stores trade traders trading enterprise ent company market bazar bazaar customer party against bill adjust adjustment chawkbazar dhaka".split(" "));
const icWords = t => { const s = new Set(); String(t || "").toLowerCase().split(/[^a-z0-9]+/).forEach(w => { if (w.length >= 3 && !/^\d+$/.test(w) && !IC_STOP.has(w)) s.add(w.slice(0, 4)); }); return s; };
const icKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const icSim = (a, b) => { if (!a || !b) return 0; let n = a.k.length >= 3 && a.k === b.k ? 10 : 0; a.w.forEach(w => { if (b.w.has(w)) n++; }); return n; };
const icDays = (a, b) => Math.round(Math.abs(Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 864e5);
const icErr = e => { const m = e?.message || ""; return /ic_group_diff_note/.test(m) ? bi("টাকা মেলেনি: নোট লিখুন", "Totals differ: write a note") : /ic_unknown_voucher/.test(m) ? bi("ভাউচারটি আর Tally-তে নেই; পাতা আবার খুলুন", "The voucher is no longer in Tally; reload") : /ic_need_both/.test(m) ? bi("দুই দিকেই ভাউচার বাছাই করুন", "Select vouchers on both sides") : /ic_group_too_big/.test(m) ? bi("একসাথে সর্বোচ্চ ৮০টি ভাউচার", "At most 80 vouchers at once") : m || "Error"; };
const icMethod = x => {
  const m = x.method || "";
  if (x.status === "grouped") return bi("গ্রুপ লিংক", "Group link");
  if (x.status === "linked") return m === "confirm" ? bi("প্রস্তাব নিশ্চিত", "Suggestion confirmed") : bi("হাতে লিংক", "Linked by hand");
  if (m === "guid") return bi("একই GUID", "Same GUID");
  const base = m.startsWith("amount±3d") ? bi("±৩ দিন, একই টাকা", "±3 days, same amount") : bi("একই দিন ও টাকা", "Same day and amount");
  return base + (m.endsWith("+narration") ? bi(" + একই narration", " + same narration") : m.endsWith("+name") ? bi(" + নামে মিল", " + name match") : m.endsWith("(tie)") ? bi(" (একাধিক সমান)", " (several equal)") : "");
};
const icBadges = (c, u, sc) => `<span class="tag">${esc(icMethod(c))}</span>${sc ? `<span class="tag gr">${sc >= 10 ? bi("একই narration", "Same narration") : bi("নামে মিল", "Name match") + " ★" + sc}</span>` : ""}${u && u.vdate !== c.vdate ? `<span class="tag">±${icDays(c.vdate, u.vdate)} ${bi("দিন", "d")}</span>` : ""}`;
function icCombos(target, pool, maxN = 6, maxOut = 6) {
  const T = Math.round(target * 100), items = pool.map(x => ({ x, c: Math.round(x.amount * 100) })).filter(i => i.c > 0 && i.c <= T + 100).slice(0, 34);
  const suf = []; let acc = 0; for (let i = items.length - 1; i >= 0; i--) { acc += items[i].c; suf[i] = acc; }
  const out = [], pick = []; let steps = 0;
  const dfs = (i, sum) => {
    if (out.length >= maxOut || ++steps > 150000) return;
    if (pick.length >= 2 && Math.abs(sum - T) <= 100) { out.push(pick.map(p => p.x)); return; }
    if (pick.length >= maxN || i >= items.length || sum + suf[i] < T - 100) return;
    for (let j = i; j < items.length && out.length < maxOut; j++) { if (sum + items[j].c > T + 100) continue; pick.push(items[j]); dfs(j + 1, sum + items[j].c); pick.pop(); }
  };
  dfs(0, 0); return out;
}

async function vRecon(v) {
  const admin = S.me.role === "admin";
  let F = { tab: "bank", from: RC_START, to: today(), only: "diff", co: "", icf: {} };
  try { F = { ...F, ...JSON.parse(localStorage.getItem(RC_KEY) || "{}"), to: today() }; } catch { }
  F.icf = { q: "", side: "", vt: "", min: "", max: "", st: "open", sort: "date", ...(F.icf || {}) };
  const save = () => { try { localStorage.setItem(RC_KEY, JSON.stringify({ tab: F.tab, from: F.from, only: F.only, co: F.co, icf: F.icf })); } catch { } };
  const tabs = [["bank", bi("ব্যাংক ক্লোজিং", "Bank Closing")], ["cash", bi("ক্যাশ খাতা", "Cash Book")], ["ic", bi("ইন্টার-কোম্পানি", "Inter-company")]];
  v.innerHTML = head(bi("Tally মিলানো · Cash & Bank", "Tally reconcile · Cash & Bank"), `<button class="btn" id="rc-x">${ico("dl")} Excel</button>`) +
    `<div class="card tbar noprint rc-bar">
      <div class="seg mini-seg" id="rc-tabs" role="tablist" aria-label="${bi("অংশ", "Section")}">${tabs.map(([k, l]) => `<button type="button" class="chip${k === F.tab ? " on" : ""}" data-t="${k}" role="tab" aria-selected="${k === F.tab}">${l}</button>`).join("")}</div>
      <div class="rc-f">
        <div><label class="f" for="rc-from">${bi("তারিখ থেকে", "From")}</label><input class="in" type="date" id="rc-from" min="${RC_START}" value="${F.from}"></div>
        <div><label class="f" for="rc-to">${bi("তারিখ পর্যন্ত", "To")}</label><input class="in" type="date" id="rc-to" value="${F.to}"></div>
        <div><label class="f" for="rc-only">${bi("দেখান", "Show")}</label><select class="in" id="rc-only"><option value="diff"${F.only === "diff" ? " selected" : ""}>${bi("শুধু অমিল", "Differences only")}</option><option value="all"${F.only === "all" ? " selected" : ""}>${bi("সব", "Everything")}</option></select></div>
      </div>
    </div>
    <div id="rc-out"><div class="card"><div class="skel" style="height:280px"></div></div></div>`;
  const out = $("#rc-out", v); let seq = 0, X = null; /* X = last export sheets */
  const busy = () => { out.innerHTML = `<div class="card"><div class="skel" style="height:280px"></div></div>`; };
  const range = () => { let a = $("#rc-from", v).value || RC_START, b = $("#rc-to", v).value || today(); if (b < a) [a, b] = [b, a]; if (a < RC_START) a = RC_START; F.from = a; F.to = b; return { p_from: a, p_to: b }; };

  /* ---------- Bank ---------- */
  const bank = async my => {
    const R = range(), r = await rcRpc("bank_tally_daily", R);
    if (my !== seq) return;
    if (r.error || !r.data) { out.innerHTML = `<div class="card">${rcErr(r)}</div>`; X = null; return; }
    const rows = r.data, app = rows.filter(x => x.kind === "app"), gap = rows.filter(x => x.kind === "gap");
    const acc = new Map(S.accounts.map(a => [a.code, a]));
    const per = new Map();
    app.forEach(x => { const p = per.get(x.code) || { code: x.code, days: 0, act: 0, ok: 0, near: 0, sum: 0 }; p.days++; if (+x.app_mv || +x.tally_mv) { p.act++; const d = Math.abs(+x.diff); if (d < 1) p.ok++; else if (d < 1000) p.near++; p.sum += +x.diff; } per.set(x.code, p); });
    const list = [...per.values()].sort((a, b) => (b.act - b.ok) - (a.act - a.ok) || a.code.localeCompare(b.code));
    const tot = list.reduce((q, p) => ({ act: q.act + p.act, ok: q.ok + p.ok, near: q.near + p.near }), { act: 0, ok: 0, near: 0 });
    const lastSaved = app.reduce((m, x) => x.d > m ? x.d : m, "");
    const gapDays = [...new Set(gap.map(x => x.d))].sort();
    const diffs = app.filter(x => F.only === "all" ? true : Math.abs(+x.diff) >= 1).sort((a, b) => b.d.localeCompare(a.d) || a.code.localeCompare(b.code));
    const shown = diffs.slice(0, 500);
    X = { Accounts: [["A/C", "Days", "Active days", "Exact", "Within 1000", "Sum of differences"], ...list.map(p => [p.code, p.days, p.act, p.ok, p.near, Math.round(p.sum)])],
      Days: [["Date", "A/C", "Previous closing date", "App closing", "App movement", "Tally movement", "Tally vouchers", "Difference"], ...app.map(x => [x.d, x.code, x.prev_date, +x.app_total, +x.app_mv, +x.tally_mv, x.tally_n, +x.diff])],
      "Tally after last closing": [["Date", "A/C", "Tally movement", "Tally vouchers"], ...gap.map(x => [x.d, x.code, +x.tally_mv, x.tally_n])] };
    out.innerHTML = `<div class="rc-kpis">
        <div class="card rc-k"><span>${bi("মিলেছে (হুবহু)", "Exact days")}</span><b class="num">${money0(tot.ok)}</b><small>${bi("লেনদেনের দিন", "of active days")} ${money0(tot.act)}</small></div>
        <div class="card rc-k am"><span>${bi("৳১,০০০-এর মধ্যে", "Within ৳1,000")}</span><b class="num">${money0(tot.near)}</b><small>${bi("সাধারণত bank charge", "usually bank charges")}</small></div>
        <div class="card rc-k rd"><span>${bi("অমিল দিন", "Different days")}</span><b class="num">${money0(tot.act - tot.ok - tot.near)}</b><small>${bi("missing / late posting দেখুন", "check missing / late postings")}</small></div>
        <div class="card rc-k vi"><span>${bi("শেষ সেভ করা ক্লোজিং", "Last saved closing")}</span><b class="num">${lastSaved ? dmy(lastSaved) : "—"}</b><small>${gapDays.length ? bi(`এরপর Tally-তে ${gapDays.length} দিন`, `${gapDays.length} Tally days after it`) : bi("ফাঁকা দিন নেই", "No gap")}</small></div>
      </div>
      ${gapDays.length ? `<div class="card rc-gap"><div class="rc-gh"><div><b>${bi("ক্লোজিং নেই এমন দিন", "Days without a closing")}</b> <span class="mut sm">${dmy(gapDays[0])} – ${dmy(gapDays[gapDays.length - 1])}</span></div>${admin ? `<button type="button" class="btn pri sm" id="rc-fill">${ico("save")} ${bi("Tally থেকে ড্রাফট তৈরি", "Make drafts from Tally")}</button>` : ""}</div>
        <p class="mut sm">${bi("ড্রাফট = আগের সেভ করা ক্লোজিং + Tally movement। স্টাফ ব্যাংক স্টেটমেন্ট দেখে ব্যাংক ক্লোজিং পাতায় Save করলে তবেই ফাইনাল হবে; আগের কোনো সেভ করা ক্লোজিং বা ড্রাফট বদলাবে না।", "Draft = last saved closing + Tally movement. It becomes final only when staff check the statement and Save on the Bank Closing page; no saved closing or existing draft is changed.")}</p></div>` : ""}
      <div class="card"><div class="ch ch-in"><h3>${bi("অ্যাকাউন্ট অনুযায়ী", "By account")}</h3><span class="mut sm rc-sub">${bi("অ্যাপের দৈনিক পরিবর্তন (ক্লোজিং − আগের ক্লোজিং) বনাম Tally ledger movement", "App daily change (closing − previous closing) vs Tally ledger movement")}</span>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn sm" id="rc-map">${ico("link")} ${bi("Tally ledger ম্যাপ", "Tally ledger map")}</button>` : ""}</div>
        ${list.length ? `<div class="tw"><table class="rc-t"><thead><tr><th scope="col">A/C</th><th scope="col" class="r">${bi("লেনদেনের দিন", "Active days")}</th><th scope="col" class="r">${bi("হুবহু", "Exact")}</th><th scope="col" class="r">≤ ৳1,000</th><th scope="col" class="r">${bi("অমিল", "Different")}</th><th scope="col">${bi("মিলের হার", "Match")}</th></tr></thead><tbody>
          ${list.map(p => { const pc = p.act ? Math.round((p.ok + p.near) / p.act * 100) : 100, bad = p.act - p.ok - p.near; return `<tr data-code="${esc(p.code)}" class="rc-click" tabindex="0"><th scope="row"><b>${esc(p.code)}</b><div class="mut sm">${esc(acc.get(p.code)?.holder || "")}</div></th><td class="r num">${p.act}</td><td class="r num">${p.ok}</td><td class="r num">${p.near}</td><td class="r num ${bad ? "rd" : ""}">${bad}</td><td><div class="rc-bar-m" role="img" aria-label="${pc}%"><i style="width:${pc}%" class="${pc >= 90 ? "ok" : pc >= 70 ? "mid" : "low"}"></i></div><small class="mut">${pc}%</small></td></tr>`; }).join("")}
        </tbody></table></div>` : `<div class="empty">${bi("কোনো ম্যাপ করা অ্যাকাউন্ট নেই। Admin আগে Tally ledger ম্যাপ করুন।", "No mapped accounts. An Admin maps the Tally ledgers first.")}</div>`}</div>
      <div class="card"><div class="ch ch-in"><h3 id="rc-dh">${F.only === "all" ? bi("সব দিন", "All days") : bi("সব অমিল (৳১,০০০-এর কমসহ)", "All differences (within ৳1,000 included)")}</h3><span class="mut sm">${diffs.length > shown.length ? bi(`প্রথম ${shown.length}টি দেখানো হলো (Excel-এ সব)`, `First ${shown.length} shown (all in Excel)`) : `${diffs.length}${F.only === "all" ? "" : ` · ${bi("৳১,০০০-এর বেশি", "over ৳1,000")} ${diffs.filter(x => Math.abs(+x.diff) >= 1000).length}`}`}</span><div class="sp" style="flex:1"></div><select class="in rc-acc" id="rc-acc" aria-label="A/C"><option value="">${bi("সব অ্যাকাউন্ট", "All accounts")}</option>${list.map(p => `<option>${esc(p.code)}</option>`).join("")}</select></div>
        ${shown.length ? `<div class="tw"><table class="rc-t" id="rc-days"><thead><tr><th scope="col">${bi("তারিখ", "Date")}</th><th scope="col">A/C</th><th scope="col" class="r">${bi("অ্যাপ পরিবর্তন", "App change")}</th><th scope="col" class="r">${bi("Tally movement", "Tally movement")}</th><th scope="col" class="r">${bi("পার্থক্য", "Difference")}</th></tr></thead><tbody>
          ${shown.map(x => `<tr data-a="${esc(x.code)}"><td>${dmy(x.d)}${x.prev_date && rcAddDay(x.prev_date, 1) !== x.d ? `<div class="mut sm">${bi("আগের ক্লোজিং", "prev.")} ${dmy(x.prev_date)}</div>` : ""}</td><td><b>${esc(x.code)}</b></td><td class="r num">${rcSigned(+x.app_mv)}</td><td class="r num">${rcSigned(+x.tally_mv)}${x.tally_n ? `<small class="mut"> · ${x.tally_n}</small>` : ""}</td><td class="r num ${Math.abs(+x.diff) >= 1000 ? "rd" : Math.abs(+x.diff) >= 1 ? "am" : "gr"}">${rcSigned(+x.diff)}</td></tr>`).join("")}
        </tbody></table></div>` : `<div class="empty">${bi("এই সময়ে কোনো অমিল নেই।", "No differences in this period.")}</div>`}
        <p class="mut sm rc-note">${bi("পার্থক্য = অ্যাপ − Tally। ধনাত্মক মানে ব্যাংকে বেশি এসেছে কিন্তু Tally-তে post হয়নি; ঋণাত্মক মানে Tally-তে আছে কিন্তু ব্যাংকে দেখা যায়নি।", "Difference = app − Tally. Positive: more arrived in the bank than Tally shows (posting missing in Tally); negative: Tally has it but the bank closing does not.")}</p></div>`;
    const sel = $("#rc-acc", out), filt = () => $$("#rc-days tbody tr", out).forEach(tr => tr.hidden = !!sel.value && tr.dataset.a !== sel.value);
    if (sel) sel.onchange = filt;
    $$(".rc-click", out).forEach(tr => { const go = () => { if (sel) { sel.value = tr.dataset.code; filt(); $("#rc-dh", out)?.scrollIntoView({ behavior: "smooth", block: "start" }); } }; tr.onclick = go; tr.onkeydown = e => { if (e.key === "Enter") go(); }; });
    const fill = $("#rc-fill", out);
    if (fill) fill.onclick = async () => {
      const from = gapDays[0], to = gapDays[gapDays.length - 1];
      fill.disabled = true;
      const dry = await rcRpc("bank_tally_fill_drafts", { p_from: from, p_to: to, p_dry: true });
      fill.disabled = false;
      if (dry.error) return toast(bi("ড্রাফট হিসাব করা যায়নি: ", "Could not prepare drafts: ") + (dry.error.message || ""), "err");
      const days = dry.data?.days || [], skipped = dry.data?.skipped || [];
      if (!days.length) return toast(bi("নতুন ড্রাফট লাগবে এমন দিন নেই (আগেই ক্লোজিং বা ড্রাফট আছে)।", "No day needs a new draft (closing or draft already there)."), "ok");
      if (!ask(`${days.length} দিনের Bank Closing ড্রাফট তৈরি হবে (${dmy(days[0].date)} – ${dmy(days[days.length - 1].date)}, ${days[0].accounts}টি অ্যাকাউন্ট)।${skipped.length ? ` ${skipped.length} দিন বাদ (আগেই আছে)।` : ""} চালাবেন?`)) return;
      fill.disabled = true;
      const r2 = await rcRpc("bank_tally_fill_drafts", { p_from: from, p_to: to, p_dry: false });
      fill.disabled = false;
      if (r2.error) return toast(bi("ড্রাফট সেভ হয়নি: ", "Drafts not saved: ") + (r2.error.message || ""), "err");
      toast(bi(`${(r2.data?.days || []).length} দিনের ড্রাফট তৈরি হয়েছে। ব্যাংক ক্লোজিং পাতায় দেখে Save করুন।`, `${(r2.data?.days || []).length} day drafts made. Check and Save them on the Bank Closing page.`), "ok");
    };
    const mapBtn = $("#rc-map", out);
    if (mapBtn) mapBtn.onclick = () => rcMapEditor(() => load());
  };

  /* ---------- Cash Book ---------- */
  const cash = async my => {
    const R = range(), r = await rcRpc("cash_tally_day_check", R);
    if (my !== seq) return;
    if (r.error || !r.data) { out.innerHTML = `<div class="card">${rcErr(r)}</div>`; X = null; return; }
    const rows = r.data, bad = rows.filter(x => !x.same), show = F.only === "all" ? rows : bad;
    const appOnly = bad.filter(x => !x.tally_n).length, tallyOnly = bad.filter(x => !x.app_n).length;
    const days = new Set(rows.map(x => x.d)).size, badDays = new Set(bad.map(x => x.d)).size;
    X = { "Cash Book vs Tally": [["Date", "Side", "App vouchers", "App amount", "Tally vouchers", "Tally amount", "Same"], ...rows.map(x => [x.d, x.type, x.app_n, +x.app_amt, x.tally_n, +x.tally_amt, x.same ? "yes" : "no"])] };
    out.innerHTML = `<div class="rc-kpis">
        <div class="card rc-k"><span>${bi("দিন মিলেছে", "Days matching")}</span><b class="num">${money0(days - badDays)}</b><small>${bi("মোট দিন", "of days")} ${money0(days)}</small></div>
        <div class="card rc-k rd"><span>${bi("অমিল দিন", "Days different")}</span><b class="num">${money0(badDays)}</b><small>${bi("প্রাপ্তি/পরিশোধ আলাদা", "receipt / payment side")}</small></div>
        <div class="card rc-k am"><span>${bi("অ্যাপে নেই", "Missing in app")}</span><b class="num">${money0(tallyOnly)}</b><small>${bi("দিনের অংশ", "day sides")}</small></div>
        <div class="card rc-k vi"><span>${bi("Tally-তে নেই", "Missing in Tally")}</span><b class="num">${money0(appOnly)}</b><small>${bi("দিনের অংশ", "day sides")}</small></div>
      </div>
      <div class="card"><div class="ch ch-in"><h3>${bi("ক্যাশ খাতা (Tally অংশ) বনাম Tally", "Cash Book (Tally part) vs Tally")}</h3><span class="mut sm rc-sub">${bi("প্রতি দিনের প্রাপ্তি ও পরিশোধের সংখ্যা ও টাকা", "Count and amount of receipts and payments per day")}</span>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn pri sm" id="rc-sync">${ico("refresh")} ${bi("Tally থেকে আনুন", "Bring from Tally")}</button>` : ""}</div>
        ${show.length ? `<div class="tw"><table class="rc-t"><thead><tr><th scope="col">${bi("তারিখ", "Date")}</th><th scope="col">${bi("ধরন", "Side")}</th><th scope="col" class="r">${bi("অ্যাপ", "App")}</th><th scope="col" class="r">Tally</th><th scope="col" class="r">${bi("পার্থক্য", "Difference")}</th></tr></thead><tbody>
          ${show.slice().reverse().map(x => `<tr><td>${dmy(x.d)}</td><td>${x.type === "receipt" ? bi("প্রাপ্তি", "Receipt") : bi("পরিশোধ", "Payment")}</td><td class="r num">${rcAmt(+x.app_amt)}<small class="mut"> · ${x.app_n}</small></td><td class="r num">${rcAmt(+x.tally_amt)}<small class="mut"> · ${x.tally_n}</small></td><td class="r num ${x.same ? "gr" : "rd"}">${x.same ? "✓" : rcSigned(+x.app_amt - +x.tally_amt)}</td></tr>`).join("")}
        </tbody></table></div>` : `<div class="empty">${bi("এই সময়ে ক্যাশ খাতা আর Tally পুরো মিলেছে।", "Cash Book and Tally match for this period.")}</div>`}
        <p class="mut sm rc-note">${bi("নতুন Tally ক্যাশ ভাউচার প্রতি ১৫ মিনিটে আপনা-আপনি আসে (গত ১৪ দিন)। আগের এন্ট্রি, পার্টির নাম বা ক্যাশ খাতার এডিট বদলায় না; Tally-তে পরে বদলানো বা মুছে ফেলা ভাউচার এখানে অমিল হিসেবে দেখা যাবে।", "New Tally cash vouchers arrive by themselves every 15 minutes (last 14 days). Existing entries, party names and Cash Book edits are never changed; a voucher changed or deleted later in Tally shows here as a difference.")}</p></div>`;
    const sync = $("#rc-sync", out);
    if (sync) sync.onclick = async () => {
      const from = rcAddDay(today(), -62) < F.from ? F.from : rcAddDay(today(), -62);
      sync.disabled = true;
      const dry = await rcRpc("cash_tally_sync_from_mirror", { p_from: from, p_to: today(), p_dry: true });
      sync.disabled = false;
      if (dry.error) return toast(bi("আনা যায়নি: ", "Could not check: ") + (dry.error.message || ""), "err");
      const add = dry.data?.new || [], n = add.reduce((q, x) => q + +x.n, 0);
      if (!n) return toast(bi("নতুন কোনো Tally ক্যাশ ভাউচার নেই।", "No new Tally cash vouchers."), "ok");
      if (!ask(`${n}টি নতুন Tally ক্যাশ ভাউচার (${dmy(add[0].date)} – ${dmy(add[add.length - 1].date)}) ক্যাশ খাতায় যোগ হবে। আগের কিছু বদলাবে না। চালাবেন?`)) return;
      sync.disabled = true;
      const r2 = await rcRpc("cash_tally_sync_from_mirror", { p_from: from, p_to: today(), p_dry: false });
      sync.disabled = false;
      if (r2.error) return toast(bi("যোগ হয়নি: ", "Not added: ") + (r2.error.message || ""), "err");
      toast(bi(`${r2.data?.added || 0}টি ভাউচার যোগ হয়েছে।`, `${r2.data?.added || 0} vouchers added.`), "ok");
      load();
    };
  };

  /* ---------- Inter-company ---------- */
  const ic = async my => {
    const R = range(), r = await rcRpc("ic_summary", R);
    if (my !== seq) return;
    if (r.error || !r.data) { out.innerHTML = `<div class="card">${rcErr(r)}</div>`; X = null; return; }
    const S2 = r.data;
    if (!F.co || !S2.some(c => c.unit_company === F.co)) F.co = S2[0]?.unit_company || "";
    X = { "Inter-company": [["Company", "C&B vouchers", "C&B amount", "Unit vouchers", "Unit amount", "Matched", "Suggested", "Open in C&B", "Open C&B amount", "Open in unit", "Open unit amount", "Marked"], ...S2.map(c => [tco(c.unit_company), c.cb_n, +c.cb_amt, c.unit_n, +c.unit_amt, c.matched_n, c.suggested_n, c.cb_open_n, +c.cb_open_amt, c.unit_open_n, +c.unit_open_amt, c.marked_n])] };
    out.innerHTML = `<div class="card"><div class="ch ch-in"><h3>${bi("কোম্পানি অনুযায়ী", "By company")}</h3><span class="mut sm rc-sub">${bi("Cash & Bank-এর দিকের ভাউচার বনাম ইউনিটের দিকের ভাউচার", "Cash & Bank side vouchers vs the unit's side")}</span>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn sm" id="rc-am">${ico("refresh")} ${bi("আবার মিলান", "Match again")}</button>` : ""}</div>
      ${S2.length ? `<div class="rc-cos">${S2.map(c => { const pc = c.cb_n ? Math.round(c.matched_n / c.cb_n * 100) : 0; return `<button type="button" class="rc-co${c.unit_company === F.co ? " on" : ""}" data-co="${esc(c.unit_company)}"><b>${esc(tco(c.unit_company))}</b>
          <div class="rc-bar-m"><i style="width:${pc}%" class="${pc >= 90 ? "ok" : pc >= 70 ? "mid" : "low"}"></i></div>
          <span class="mut sm">${bi("মিলেছে", "Matched")} ${money0(c.matched_n)} / ${money0(c.cb_n)}${c.suggested_n ? ` · ${bi("প্রস্তাব", "suggested")} ${c.suggested_n}` : ""}</span>
          <span class="rc-open"><em class="${c.cb_open_n ? "rd" : ""}">C&B ${money0(c.cb_open_n)} · ${tkS(+c.cb_open_amt)}</em><em class="${c.unit_open_n ? "rd" : ""}">${bi("ইউনিট", "Unit")} ${money0(c.unit_open_n)} · ${tkS(+c.unit_open_amt)}</em></span></button>`; }).join("")}</div>` : `<div class="empty">${bi("এই সময়ে কোনো ইন্টার-কোম্পানি ভাউচার নেই।", "No inter-company vouchers in this period.")}</div>`}</div>
      <div id="rc-icd"></div>`;
    $$("[data-co]", out).forEach(b => b.onclick = () => { F.co = b.dataset.co; save(); $$("[data-co]", out).forEach(x => x.classList.toggle("on", x === b)); icDetail(); });
    const am = $("#rc-am", out);
    if (am) am.onclick = async () => { am.disabled = true; const x = await rcRpc("ic_auto_match", { p_from: RC_START }); am.disabled = false; if (x.error) return toast(x.error.message || "Error", "err"); toast(bi(`নতুন: GUID ${x.data.guid}, একই দিন ${x.data.same_day}, প্রস্তাব ${x.data.suggested}`, `New: GUID ${x.data.guid}, same day ${x.data.same_day}, suggested ${x.data.suggested}`), "ok"); load(); };
    if (F.co) icDetail();
  };
  /* v6.230: filters, several vouchers on each side (group link), smart suggestions by amount, date and names */
  const icDetail = async () => {
    const box = $("#rc-icd", out), co = F.co, my = seq;
    if (!box || !co) return;
    const fl = F.icf;
    box.innerHTML = `<div class="card"><div class="skel" style="height:220px"></div></div>`;
    const R = range(), mode = fl.st === "matched" || fl.st === "all" ? "all" : "open";
    let r = await rcRpc("ic_list", { p_company: co, ...R, p_mode: mode }), v2 = true;
    if (rcMissing(r.error)) { v2 = false; r = await rcRpc("ic_unmatched", { p_company: co, ...R }); }
    if (my !== seq || !box.isConnected || co !== F.co) return;
    if (r.error || !r.data) { box.innerHTML = `<div class="card">${rcErr(r)}</div>`; return; }
    if (IC.co !== co) { IC.cb.clear(); IC.unit.clear(); IC.co = co; }
    const all = r.data.map(x => ({ ...x, amount: +x.amount, k: icKey(x.narration), w: icWords(`${x.narration || ""} ${x.party ?? x.ledgers ?? ""}`) }));
    const by = new Map(all.map(x => [x.side + ":" + x.guid, x]));
    ["cb", "unit"].forEach(s => [...IC[s]].forEach(g => { if (!by.get(s + ":" + g)?.status) return; IC[s].delete(g); }));
    [...IC.cb].forEach(g => { if (!by.has("cb:" + g)) IC.cb.delete(g); }); [...IC.unit].forEach(g => { if (!by.has("unit:" + g)) IC.unit.delete(g); });
    const types = [...new Set(all.map(x => x.vtype).filter(Boolean))].sort();
    const coName = esc(tco(co)), sideName = s => s === "cb" ? "Cash & Bank" : coName;
    const stL = { missing_unit: bi("ইউনিটে নেই", "Missing in unit"), missing_cb: bi("C&B-তে নেই", "Missing in C&B"), ignored: bi("বাদ", "Ignored") };
    box.innerHTML = `<div class="card rc-icf-card noprint"><div class="rc-icf">
        <div class="rc-icf-q"><label class="f" for="icf-q">${bi("খুঁজুন", "Search")}</label><input class="in" id="icf-q" type="search" autocomplete="off" placeholder="${esc(bi("narration, ledger, ভাউচার নং, টাকা", "narration, ledger, voucher no, amount"))}" value="${esc(fl.q)}"></div>
        <div><label class="f" for="icf-st">${bi("অবস্থা", "Status")}</label><select class="in" id="icf-st">${[["open", bi("মেলেনি", "Not matched")], ["suggested", bi("প্রস্তাবিত", "Suggested")], ["marked", bi("চিহ্নিত", "Marked")], ["matched", bi("মিলেছে", "Matched")], ["all", bi("সব", "Everything")]].map(([k, l]) => `<option value="${k}"${fl.st === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        <div><label class="f" for="icf-side">${bi("দিক", "Side")}</label><select class="in" id="icf-side"><option value="">${bi("দুই দিক", "Both sides")}</option><option value="cb"${fl.side === "cb" ? " selected" : ""}>Cash & Bank</option><option value="unit"${fl.side === "unit" ? " selected" : ""}>${coName}</option></select></div>
        <div><label class="f" for="icf-vt">${bi("ভাউচারের ধরন", "Voucher type")}</label><select class="in" id="icf-vt"><option value="">${bi("সব", "All")}</option>${types.map(t => `<option${fl.vt === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
        <div class="rc-icf-amt"><label class="f" for="icf-min">${bi("টাকা (থেকে – পর্যন্ত)", "Amount (min – max)")}</label><span><input class="in" id="icf-min" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(fl.min)}"><input class="in" id="icf-max" type="number" inputmode="decimal" min="0" placeholder="∞" aria-label="${esc(bi("সর্বোচ্চ টাকা", "Maximum amount"))}" value="${esc(fl.max)}"></span></div>
        <div><label class="f" for="icf-sort">${bi("সাজান", "Sort")}</label><select class="in" id="icf-sort">${[["date", bi("তারিখ", "Date")], ["amt-d", bi("টাকা: বেশি আগে", "Amount: high first")], ["amt-a", bi("টাকা: কম আগে", "Amount: low first")]].map(([k, l]) => `<option value="${k}"${fl.sort === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        <button type="button" class="btn sm rc-icf-x" id="icf-x">${ico("xmark")} ${bi("ফিল্টার মুছুন", "Clear filters")}</button>
      </div>${v2 ? "" : `<div class="hint am">${bi("একাধিক ভাউচার একসাথে লিংক আর নতুন মিলানোর নিয়ম SQL চালানোর পর চালু হবে (schema_ic_reconcile_v2.sql)।", "Group links and the new matching rules start after the SQL is run (schema_ic_reconcile_v2.sql).")}</div>`}</div>
      <div id="rc-icb"></div>`;
    const body = $("#rc-icb", box);
    const pass = x => {
      if (fl.side && x.side !== fl.side) return false;
      if (fl.vt && x.vtype !== fl.vt) return false;
      if (fl.min !== "" && x.amount < +fl.min) return false;
      if (fl.max !== "" && x.amount > +fl.max) return false;
      if (fl.q) { const hay = `${x.narration || ""} ${x.ledgers || ""} ${x.vno || ""} ${x.vtype || ""} ${x.amount} ${money0(x.amount)} ${dmy(x.vdate)} ${x.note || ""}`.toLowerCase(); if (!fl.q.toLowerCase().split(/\s+/).filter(Boolean).every(t => hay.includes(t))) return false; }
      return true;
    };
    const sortF = (a, b) => fl.sort === "amt-d" ? b.amount - a.amount || a.vdate.localeCompare(b.vdate) : fl.sort === "amt-a" ? a.amount - b.amount || a.vdate.localeCompare(b.vdate) : a.vdate.localeCompare(b.vdate) || b.amount - a.amount;
    const isM = x => IC_MATCHED.has(x.status), isMk = x => x.status && !isM(x) && x.status !== "suggested";
    const vch = (x, extra = "") => `<div class="rc-v"><div><b class="num">৳ ${rcAmt(x.amount)}</b> <span class="mut sm">${dmy(x.vdate)} · ${esc(x.vtype || "")} #${esc(x.vno || "")}</span>${extra}</div><div class="mut sm rc-led">${esc(x.ledgers || "")}</div>${x.narration ? `<div class="sm rc-nar">${esc(x.narration)}</div>` : ""}${x.note ? `<div class="sm am">${esc(x.note)}</div>` : ""}</div>`;
    const act = async (a, cb, u, note) => { const x = await rcRpc("ic_set", { p_action: a, p_company: co, p_cb_guid: cb || null, p_unit_guid: u || null, p_note: note || null }); if (x.error) { toast(icErr(x.error), "err"); return false; } return true; };

    const paint = () => {
      const rows = all.filter(pass).sort(sortF);
      const sug = rows.filter(x => x.side === "cb" && x.status === "suggested");
      const open = s => rows.filter(x => x.side === s && !x.status), mk = rows.filter(isMk);
      const showOpen = fl.st === "open" || fl.st === "all", showSug = fl.st !== "marked" && fl.st !== "matched", showMk = fl.st === "open" || fl.st === "marked" || fl.st === "all", showM = fl.st === "matched" || fl.st === "all";
      const sum = L => L.reduce((t, x) => t + x.amount, 0);
      const side = (s, title) => { const L = open(s); return `<div class="rc-side"><h4>${title} <span class="gn">${L.length}</span> <span class="mut sm">৳ ${rcAmt(sum(L))}</span></h4>${L.length ? L.slice(0, 400).map(x => `<label class="rc-row${IC[s].has(x.guid) ? " on" : ""}">${admin ? `<input type="checkbox" data-pk="${s}" value="${esc(x.guid)}"${IC[s].has(x.guid) ? " checked" : ""} aria-label="${esc(bi("বাছাই", "Select"))} ৳ ${rcAmt(x.amount)} ${dmy(x.vdate)}">` : ""}${vch(x)}${admin ? `<span class="rc-acts"><button type="button" class="btn sm" data-mk="missing" data-s="${s}" data-g="${esc(x.guid)}">${s === "cb" ? bi("ইউনিটে নেই", "Missing in unit") : bi("C&B-তে নেই", "Missing in C&B")}</button><button type="button" class="btn sm" data-mk="ignore" data-s="${s}" data-g="${esc(x.guid)}">${bi("বাদ", "Ignore")}</button></span>` : ""}</label>`).join("") + (L.length > 400 ? `<div class="hint">${bi(`আরো ${L.length - 400}টি — ফিল্টার দিয়ে ছোট করুন`, `${L.length - 400} more — narrow with the filters`)}</div>` : "") : `<div class="empty">${fl.q || fl.min || fl.max || fl.vt ? bi("ফিল্টারে কিছু নেই", "Nothing for these filters") : bi("সব মিলেছে", "All matched")}</div>`}</div>`; };
      /* matched pairs and groups */
      let mHtml = "";
      if (showM) {
        const seen = new Set(), units = [];
        rows.filter(isM).forEach(x => {
          const key = x.grp ? "g:" + x.grp : x.side === "cb" ? "p:" + x.guid : "p:" + x.pair_guid;
          if (seen.has(key)) return; seen.add(key);
          let L, Rr;
          if (x.grp) { const G = all.filter(y => y.grp === x.grp); L = G.filter(y => y.side === "cb"); Rr = G.filter(y => y.side === "unit"); }
          else { const c = x.side === "cb" ? x : by.get("cb:" + x.pair_guid), u = x.side === "unit" ? x : by.get("unit:" + x.pair_guid); L = c ? [c] : []; Rr = u ? [u] : []; }
          units.push({ x, L, Rr });
        });
        mHtml = `<div class="card"><div class="ch ch-in"><h3>${bi("মিলেছে", "Matched")}</h3><span class="gn">${units.length}</span><span class="mut sm rc-sub">${bi("জোড়া আর গ্রুপ; ভুল হলে খুলে দিন", "Pairs and groups; reopen any that is wrong")}</span></div>
          ${units.length ? `<div class="rc-pairs">${units.slice(0, 300).map(({ x, L, Rr }) => { const d = sum(L) - sum(Rr); return `<div class="rc-pair rc-mt${x.grp ? " grp" : ""}"><div>${L.map(y => vch(y)).join("") || "—"}</div><div class="rc-arrow" aria-hidden="true">⇄</div><div>${Rr.map(y => vch(y)).join("") || "—"}</div>
            <div class="rc-mt-f"><span class="tag ${x.status === "auto" ? "" : "au-insert"}">${esc(icMethod(x))}</span>${x.grp ? `<span class="tag">${L.length} + ${Rr.length}</span>` : ""}${Math.abs(d) >= 1 ? `<span class="tag rd">${bi("পার্থক্য", "Difference")} ৳ ${rcSigned(d)}</span>` : ""}${x.by_name && x.by_name !== "auto" ? `<span class="mut sm">${esc(x.by_name)}</span>` : ""}
            ${admin ? `<button type="button" class="btn sm" data-clr="${esc(x.guid)}" data-s="${x.side}">${ico("refresh")} ${bi("খুলুন", "Reopen")}</button>` : ""}</div></div>`; }).join("")}</div>${units.length > 300 ? `<div class="hint">${bi("প্রথম ৩০০টি দেখানো হলো; Excel-এ সব আছে", "First 300 shown; Excel has all")}</div>` : ""}` : `<div class="empty">${bi("কিছু নেই", "Nothing here")}</div>`}</div>`;
      }
      body.innerHTML = `${showSug && sug.length ? `<div class="card"><div class="ch ch-in"><h3>${bi("প্রস্তাবিত জোড়া", "Suggested pairs")}</h3><span class="gn">${sug.length}</span><span class="mut sm rc-sub">${bi("একই টাকা; একই দিন বা ৩ দিনের মধ্যে", "Same amount; same day or within 3 days")}</span>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn sm" id="rc-okall">${ico("check")} ${bi("সব ঠিক আছে", "Confirm all")}</button>` : ""}</div><div class="rc-pairs">${sug.slice(0, 200).map(x => { const u = by.get("unit:" + x.pair_guid), sc = u ? icSim(x, u) : 0; return `<div class="rc-pair"><div>${vch(x)}</div><div class="rc-arrow" aria-hidden="true">⇄</div><div>${u ? vch(u) : "—"}</div><div class="rc-mt-f">${icBadges(x, u, sc)}${admin ? `<span class="rc-acts"><button type="button" class="btn pri sm" data-ok="${esc(x.guid)}" data-u="${esc(x.pair_guid)}">${ico("check")} ${bi("ঠিক আছে", "Confirm")}</button><button type="button" class="btn sm" data-no="${esc(x.guid)}" data-u="${esc(x.pair_guid)}">${bi("না", "Not a pair")}</button></span>` : ""}</div></div>`; }).join("")}</div></div>` : ""}
        ${showOpen ? `<div class="card"><div class="ch ch-in"><h3>${bi("মেলেনি", "Not matched")} · ${coName}</h3>${admin ? `<span class="mut sm rc-sub">${bi("দুই দিকে এক বা একাধিক ভাউচার বাছাই করুন, নিচে মোট আর পার্থক্য দেখুন", "Tick one or more vouchers on each side; totals and the difference show below")}</span>` : ""}</div>
          <div class="rc-two">${fl.side === "unit" ? "" : side("cb", "Nabiad-Cash & Bank")}${fl.side === "cb" ? "" : side("unit", coName)}</div>
          ${admin ? `<div id="rc-sug"></div><div class="rc-selbar" id="rc-sel" hidden></div>` : ""}</div>` : ""}
        ${showMk && mk.length ? `<div class="card"><div class="ch ch-in"><h3>${bi("চিহ্নিত", "Marked")}</h3><span class="gn">${mk.length}</span></div><div class="tw"><table class="rc-t"><thead><tr><th scope="col">${bi("দিক", "Side")}</th><th scope="col">${bi("ভাউচার", "Voucher")}</th><th scope="col">${bi("অবস্থা", "Status")}</th><th scope="col">${bi("কে", "By")}</th>${admin ? "<th></th>" : ""}</tr></thead><tbody>${mk.map(x => `<tr><td>${x.side === "cb" ? "C&B" : coName}</td><td>${vch(x)}</td><td><span class="tag">${stL[x.status] || esc(x.status)}</span></td><td class="sm">${esc(x.by_name || "")}</td>${admin ? `<td><button type="button" class="btn sm" data-clr="${esc(x.guid)}" data-s="${x.side}">${bi("খুলুন", "Reopen")}</button></td>` : ""}</tr>`).join("")}</tbody></table></div></div>` : ""}
        ${mHtml}
        ${!rows.length ? `<div class="card"><div class="empty">${bi("এই ফিল্টারে কোনো ভাউচার নেই।", "No vouchers for these filters.")}</div></div>` : ""}`;
      X = { ...(X || {}), [`${fl.st} ${co}`.slice(0, 31)]: [["Side", "Date", "Type", "No", "Amount", "Ledgers", "Narration", "Status", "Method", "Group", "Pair voucher", "Note", "By"], ...rows.map(x => [x.side === "cb" ? "Cash & Bank" : co, x.vdate, x.vtype, x.vno, x.amount, x.ledgers, x.narration, x.status || "open", x.method || "", x.grp || "", (x.pair_guid && by.get((x.side === "cb" ? "unit:" : "cb:") + x.pair_guid)?.vno) || "", x.note || "", x.by_name || ""])] };
      if (admin) wire();
    };

    /* selection bar and smart suggestions */
    const selRows = s => [...IC[s]].map(g => by.get(s + ":" + g)).filter(Boolean);
    const openOf = s => all.filter(x => x.side === s && !x.status);
    const updSel = () => {
      const bar = $("#rc-sel", body), sg = $("#rc-sug", body);
      if (!bar) return;
      const A = selRows("cb"), B = selRows("unit"), ta = A.reduce((t, x) => t + x.amount, 0), tb = B.reduce((t, x) => t + x.amount, 0), d = ta - tb;
      bar.hidden = !A.length && !B.length;
      bar.innerHTML = `<div class="rc-sel-t"><span><b>C&B</b> ${A.length} · ৳ ${rcAmt(ta)}</span><span><b>${coName}</b> ${B.length} · ৳ ${rcAmt(tb)}</span><span class="${Math.abs(d) < 1 ? "gr" : "rd"}"><b>${bi("পার্থক্য", "Difference")}</b> ৳ ${rcSigned(d)}</span></div>
        <div class="rc-acts"><button type="button" class="btn sm" id="rc-selx">${bi("বাছাই মুছুন", "Clear")}</button><button type="button" class="btn pri sm" id="rc-link"${A.length && B.length ? "" : " disabled"}>${ico("link")} ${A.length + B.length > 2 ? bi("গ্রুপ লিংক করুন", "Link as group") : bi("লিংক করুন", "Link")}</button></div>`;
      $("#rc-selx", bar).onclick = () => { IC.cb.clear(); IC.unit.clear(); $$("[data-pk]", body).forEach(i => { i.checked = false; i.closest(".rc-row")?.classList.remove("on"); }); updSel(); };
      $("#rc-link", bar).onclick = () => linkSel(A, B, d);
      if (sg) sg.innerHTML = suggest(A, B, d);
      if (sg) $$("[data-sg]", sg).forEach(b => b.onclick = () => { const it = SG[+b.dataset.sg]; if (!it) return; it.list.forEach(x => IC[x.side].add(x.guid)); paint(); $("#rc-sel", body)?.scrollIntoView({ block: "nearest" }); });
    };
    let SG = [];
    const suggest = (A, B, d) => {
      SG = [];
      const one = A.length && !B.length ? ["cb", A] : B.length && !A.length ? ["unit", B] : null;
      let target, other, ref, title;
      if (one) { ref = one[1]; other = one[0] === "cb" ? "unit" : "cb"; target = ref.reduce((t, x) => t + x.amount, 0); title = bi(`অন্য দিকে ৳ ${rcAmt(target)}-এর সাথে যা মিলতে পারে`, `What may match ৳ ${rcAmt(target)} on the other side`); }
      else if (A.length && B.length && Math.abs(d) >= 1) { ref = [...A, ...B]; other = d > 0 ? "unit" : "cb"; target = Math.abs(d); title = bi(`পার্থক্য ৳ ${rcAmt(target)} পূরণ করতে পারে`, `May fill the ৳ ${rcAmt(target)} difference`); }
      else return "";
      const picked = IC[other], dates = ref.map(x => x.vdate).sort(), lo = rcAddDay(dates[0], -7), hi = rcAddDay(dates[dates.length - 1], 7);
      const cand = openOf(other).filter(x => !picked.has(x.guid) && x.vdate >= lo && x.vdate <= hi).map(x => ({ x, sc: Math.max(0, ...ref.map(y => icSim(y, x))), dd: Math.min(...ref.map(y => icDays(y.vdate, x.vdate))) }));
      const singles = cand.filter(c => Math.abs(c.x.amount - target) < 1).sort((a, b) => b.sc - a.sc || a.dd - b.dd).slice(0, 4).map(c => ({ list: [c.x], sc: c.sc, dd: c.dd, kind: "one" }));
      const pool = cand.filter(c => c.dd <= 3 && c.x.amount < target + 1).sort((a, b) => b.sc - a.sc || a.dd - b.dd || b.x.amount - a.x.amount);
      const combos = icCombos(target, pool.map(c => c.x)).map(list => { const cs = list.map(x => pool.find(c => c.x === x)); return { list, sc: cs.reduce((t, c) => t + c.sc, 0), dd: Math.max(...cs.map(c => c.dd)), kind: "many" }; })
        .sort((a, b) => b.sc - a.sc || a.dd - b.dd || a.list.length - b.list.length).slice(0, 4);
      const names = one ? cand.filter(c => c.sc > 0 && Math.abs(c.x.amount - target) >= 1).sort((a, b) => b.sc - a.sc || a.dd - b.dd).slice(0, 3).map(c => ({ list: [c.x], sc: c.sc, dd: c.dd, kind: "name" })) : [];
      SG = [...singles, ...combos, ...names];
      const kindL = { one: bi("একই টাকা", "Same amount"), many: bi("যোগফল মেলে", "Sum matches"), name: bi("নাম মেলে, টাকা আলাদা", "Name matches, other amount") };
      return `<div class="rc-sug"><div class="rc-sug-h">${ico("bulb")} <b>${bi("স্মার্ট প্রস্তাব", "Smart suggestions")}</b> <span class="mut sm">${title} · ${bi("±৭ দিন; যোগফল ±৩ দিন", "±7 days; sums ±3 days")}</span></div>
        ${SG.length ? SG.map((it, i) => `<div class="rc-sg"><div class="rc-sg-l">${it.list.map(x => `<span class="rc-sg-v"><b class="num">৳ ${rcAmt(x.amount)}</b> <span class="mut">${dmy(x.vdate)} #${esc(x.vno || "")}</span> ${esc(x.narration || x.party || x.ledgers || "")}</span>`).join("")}</div>
          <div class="rc-sg-r"><span class="tag ${it.kind === "name" ? "" : "au-insert"}">${kindL[it.kind]}${it.kind === "many" ? ` · ${it.list.length}` : ""}</span>${it.sc ? `<span class="tag gr" title="${esc(bi("narration / লেজারের নামে মিল", "Narration / ledger name match"))}">${it.sc >= 10 ? bi("একই narration", "Same narration") : bi("নামে মিল", "Name match") + " ★" + it.sc}</span>` : ""}${it.dd ? `<span class="tag">±${it.dd} ${bi("দিন", "d")}</span>` : `<span class="tag">${bi("একই দিন", "Same day")}</span>`}
          <button type="button" class="btn sm pri" data-sg="${i}">${ico("plus")} ${bi("বাছাই করুন", "Select")}</button></div></div>`).join("") : `<div class="mut sm">${bi("কাছাকাছি তারিখে মেলার মতো কিছু পাওয়া যায়নি।", "Nothing that fits on nearby dates.")}</div>`}</div>`;
    };
    const linkSel = async (A, B, d) => {
      if (!A.length || !B.length) return;
      let note = null;
      if (Math.abs(d) >= 1) { note = prompt(tr(`টাকা মেলেনি (পার্থক্য ৳ ${rcSigned(d)})। কারণ লিখুন (দরকারি):`), ""); if (note === null) return; if (!note.trim()) return toast(bi("পার্থক্য থাকলে নোট লাগবে", "A note is needed when the totals differ"), "err"); }
      const btn = $("#rc-link", body); if (btn) btn.disabled = true;
      let x;
      if (v2) x = await rcRpc("ic_link_group", { p_company: co, p_cb: A.map(y => y.guid), p_unit: B.map(y => y.guid), p_note: note });
      else if (A.length === 1 && B.length === 1) x = await rcRpc("ic_set", { p_action: "link", p_company: co, p_cb_guid: A[0].guid, p_unit_guid: B[0].guid, p_note: note });
      else { if (btn) btn.disabled = false; return toast(bi("গ্রুপ লিংক SQL চালানোর পর চালু হবে", "Group links start after the SQL is run"), "err"); }
      if (x.error) { if (btn) btn.disabled = false; return toast(icErr(x.error), "err"); }
      toast(bi(A.length + B.length > 2 ? `গ্রুপ লিংক হয়েছে: ${A.length} C&B + ${B.length} ইউনিট` : "লিংক হয়েছে", A.length + B.length > 2 ? `Group linked: ${A.length} C&B + ${B.length} unit` : "Linked"), "ok");
      IC.cb.clear(); IC.unit.clear(); icDetail();
    };
    const wire = () => {
      $$("[data-pk]", body).forEach(i => i.onchange = () => { const s = i.dataset.pk; i.checked ? IC[s].add(i.value) : IC[s].delete(i.value); i.closest(".rc-row")?.classList.toggle("on", i.checked); updSel(); });
      $$("[data-ok]", body).forEach(b => b.onclick = async () => { b.disabled = true; if (await act("confirm", b.dataset.ok, b.dataset.u)) icDetail(); else b.disabled = false; });
      $$("[data-no]", body).forEach(b => b.onclick = async () => { b.disabled = true; if (await act("clear", b.dataset.no, b.dataset.u)) icDetail(); else b.disabled = false; });
      $$("[data-mk]", body).forEach(b => b.onclick = async e => { e.preventDefault(); const note = prompt(tr(b.dataset.mk === "missing" ? "নোট (ঐচ্ছিক): কেন অন্য দিকে নেই?" : "নোট (ঐচ্ছিক): কেন বাদ?"), "") ?? null; if (note === null) return; const cb = b.dataset.s === "cb" ? b.dataset.g : null, u = b.dataset.s === "unit" ? b.dataset.g : null; if (await act(b.dataset.mk, cb, u, note)) icDetail(); });
      $$("[data-clr]", body).forEach(b => b.onclick = async () => { const x = by.get(b.dataset.s + ":" + b.dataset.clr); if (x?.grp && !ask(bi("পুরো গ্রুপটি খুলে যাবে। ঠিক আছে?", "The whole group will reopen. OK?"))) return; const cb = b.dataset.s === "cb" ? b.dataset.clr : null, u = b.dataset.s === "unit" ? b.dataset.clr : null; if (await act("clear", cb, u)) icDetail(); });
      const okAll = $("#rc-okall", body);
      if (okAll) okAll.onclick = async () => {
        const n = all.filter(x => x.side === "cb" && x.status === "suggested").length;
        if (!ask(bi(`${n}টি প্রস্তাবিত জোড়া সব ঠিক আছে বলে নিশ্চিত করবেন?`, `Confirm all ${n} suggested pairs?`))) return;
        okAll.disabled = true;
        const x = v2 ? await rcRpc("ic_confirm_all", { p_company: co, ...R }) : { error: { message: bi("SQL চালানোর পর চালু হবে", "Starts after the SQL is run") } };
        if (x.error) { okAll.disabled = false; return toast(icErr(x.error), "err"); }
        toast(bi(`${x.data}টি জোড়া নিশ্চিত হলো`, `${x.data} pairs confirmed`), "ok"); icDetail();
      };
      updSel();
    };

    /* filter events: list filters repaint, the status filter may fetch again */
    const saveF = () => save();
    let qt = 0;
    $("#icf-q", box).oninput = e => { clearTimeout(qt); qt = setTimeout(() => { fl.q = e.target.value.trim(); saveF(); paint(); }, 220); };
    [["#icf-side", "side"], ["#icf-vt", "vt"], ["#icf-sort", "sort"]].forEach(([id, k]) => $(id, box).onchange = e => { fl[k] = e.target.value; saveF(); paint(); });
    [["#icf-min", "min"], ["#icf-max", "max"]].forEach(([id, k]) => $(id, box).oninput = e => { clearTimeout(qt); qt = setTimeout(() => { fl[k] = e.target.value; saveF(); paint(); }, 300); });
    $("#icf-st", box).onchange = e => { const was = mode; fl.st = e.target.value; saveF(); const now = fl.st === "matched" || fl.st === "all" ? "all" : "open"; if (now !== was) icDetail(); else paint(); };
    $("#icf-x", box).onclick = () => { Object.assign(fl, { q: "", side: "", vt: "", min: "", max: "", sort: "date" }); saveF(); icDetail(); };
    paint();
  };

  const load = () => { save(); const my = ++seq; busy(); return (F.tab === "cash" ? cash : F.tab === "ic" ? ic : bank)(my); };
  $$("[data-t]", $("#rc-tabs", v)).forEach(b => b.onclick = () => { F.tab = b.dataset.t; $$("[data-t]", $("#rc-tabs", v)).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); }); load(); });
  ["#rc-from", "#rc-to", "#rc-only"].forEach(id => $(id, v).onchange = e => { if (id === "#rc-only") F.only = e.target.value; load(); });
  $("#rc-x", v).onclick = async () => { if (!X) return toast(bi("ডাটা নেই", "No data"), "err"); await exportXlsx(X, `Tally_Reconcile_${F.tab}_${F.from}_${F.to}.xlsx`); };
  load();
}

/* Admin: app account -> Tally bank ledger map */
async function rcMapEditor(done) {
  const [m, l] = await Promise.all([
    DEMO ? { data: [] } : sb.from("bank_tally_map").select("code,ledger"),
    DEMO ? { data: [] } : sb.from("tally_ledgers").select("name,parent").eq("company", "Nabiad-Cash & Bank").in("parent", ["Regular Bank A/C", "Bank OD/CC A/C", "Irregular Bank A/C", "Cash-in-hand"])
  ]);
  if (m.error || l.error) return toast((m.error || l.error).message || "Error", "err");
  const map = new Map((m.data || []).map(x => [x.code, x.ledger])), names = (l.data || []).map(x => x.name).sort((a, b) => a.localeCompare(b));
  const accs = S.accounts.filter(a => a.status === "Active").sort((a, b) => String(a.code).localeCompare(String(b.code), "en", { numeric: true }));
  modal(`<h2>${bi("Tally ledger ম্যাপ", "Tally ledger map")}</h2>
    <p class="mut sm">${bi("প্রতিটি অ্যাপ অ্যাকাউন্টের জন্য Nabiad-Cash & Bank-এর ব্যাংক ledger। ফাঁকা রাখলে ম্যাপ মুছে যাবে।", "The Nabiad-Cash & Bank bank ledger for each app account. Leave empty to remove the map.")}</p>
    <datalist id="rc-led">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <div class="tw rc-map"><table class="rc-t"><thead><tr><th scope="col">A/C</th><th scope="col">Tally ledger</th></tr></thead><tbody>
      ${accs.map(a => `<tr><th scope="row"><b>${esc(a.code)}</b><div class="mut sm">${esc(a.holder || "")}</div></th><td><input class="in" list="rc-led" data-code="${esc(a.code)}" value="${esc(map.get(a.code) || "")}" aria-label="${esc(a.code)} Tally ledger" maxlength="300"></td></tr>`).join("")}
    </tbody></table></div>
    <div class="modal-actions"><button type="button" class="btn" data-role="close">${bi("বন্ধ", "Close")}</button><button type="button" class="btn pri" id="rc-msave">${ico("save")} ${bi("সেভ", "Save")}</button></div>`, (root, close) => {
    $$('[data-role="close"]', root).forEach(b => b.onclick = close);
    $("#rc-msave", root).onclick = async () => {
      const changed = $$("input[data-code]", root).filter(i => i.value.trim() !== (map.get(i.dataset.code) || ""));
      if (!changed.length) return close();
      const bad = changed.filter(i => i.value.trim() && !names.includes(i.value.trim()));
      if (bad.length) { bad[0].focus(); return toast(bi("এই নামের Tally ledger নেই: ", "No Tally ledger with this name: ") + bad[0].value, "err"); }
      for (const i of changed) {
        const { error } = await sb.rpc("bank_tally_map_set", { p_code: i.dataset.code, p_ledger: i.value.trim() });
        if (error) return toast(i.dataset.code + ": " + (error.message || "Error"), "err");
      }
      toast(bi(`${changed.length}টি ম্যাপ সেভ হয়েছে`, `${changed.length} map rows saved`), "ok");
      close(); done && done();
    };
  });
}

/* Bank Closing: small Tally movement line under "Expected" for Admin and Boss */
async function rcClosingHint(body, date, prevDate, rows) {
  if (DEMO || !["admin", "boss"].includes(S.me.role) || !body || !prevDate) return;
  const r = await rcRpc("bank_tally_daily", { p_from: rcAddDay(prevDate, 1) > date ? date : rcAddDay(prevDate, 1), p_to: date });
  if (r.error || !r.data || !body.isConnected) return;
  const mv = new Map();
  r.data.forEach(x => { if (x.kind === "app" && x.d === date) mv.set(x.code, { t: +x.tally_mv, app: true }); else if (x.kind === "gap" && x.d > prevDate && x.d <= date) { const p = mv.get(x.code); if (!p?.app) mv.set(x.code, { t: (p?.t || 0) + +x.tally_mv }); } });
  rows.forEach((row, i) => {
    const tr = $(`tr[data-i="${i}"]`, body), td = tr?.children[5];
    if (!td || $(".bc-tly", td)) return;
    const m = mv.get(row.code), t = m ? m.t : 0;
    const el = document.createElement("div");
    el.className = "bc-tly mut sm";
    el.title = bi("Tally (Nabiad-Cash & Bank) এই অ্যাকাউন্টের ledger movement, আগের ক্লোজিংয়ের পর থেকে", "Tally (Nabiad-Cash & Bank) ledger movement since the previous closing");
    el.textContent = "Tally " + rcSigned(t);
    td.append(el);
  });
}
