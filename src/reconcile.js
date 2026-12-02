/* NABIAD — Tally ↔ app reconcile for Nabiad-Cash & Bank (v6.226).
   Bank: daily app Bank Closing movement vs Tally bank-ledger movement, Tally drafts for missing days.
   Cash: Cash Book Tally vouchers vs the Bridge mirror, per day; sync from the mirror.
   Inter-company: Cash & Bank vouchers paired with each unit's vouchers (auto, suggested, manual).
   Admin and Boss read; only the Admin changes anything. DB: schema_cashbank_reconcile.sql (order 41). */
const RC_KEY = "nabiad_recon";
const RC_START = "2026-01-01";
const rcMissing = e => e && (e.code === "PGRST202" || /could not find the function/i.test(e.message || ""));
const rcNotSet = () => `<div class="empty">${bi("Tally মিলানো এখনো চালু হয়নি (SQL বাকি: schema_cashbank_reconcile.sql)।", "Tally reconcile is not set up yet (SQL pending: schema_cashbank_reconcile.sql).")}</div>`;
const rcAmt = n => n === null || n === undefined ? "—" : (n < 0 ? "−" : "") + money(Math.abs(Math.round(n * 100) / 100));
const rcSigned = n => n === null || n === undefined ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(Math.round(n * 100) / 100));
const rcAddDay = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
async function rcRpc(fn, args) {
  if (DEMO) return { data: null, error: { demo: true } };
  try { return await sb.rpc(fn, args); } catch (e) { return { data: null, error: e }; }
}
const rcErr = (r, what) => r.error?.demo ? `<div class="empty">${bi("ডেমোতে Tally ডাটা নেই।", "No Tally data in demo mode.")}</div>`
  : rcMissing(r.error) ? rcNotSet() : `<div class="empty">${what || bi("তথ্য আনা যায়নি।", "Could not load.")} ${esc(r.error?.message || "")}</div>`;

async function vRecon(v) {
  const admin = S.me.role === "admin";
  let F = { tab: "bank", from: RC_START, to: today(), only: "diff", co: "" };
  try { F = { ...F, ...JSON.parse(localStorage.getItem(RC_KEY) || "{}"), to: today() }; } catch { }
  const save = () => { try { localStorage.setItem(RC_KEY, JSON.stringify({ tab: F.tab, from: F.from, only: F.only, co: F.co })); } catch { } };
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
      <div class="card"><div class="ch ch-in"><h3 id="rc-dh">${F.only === "all" ? bi("সব দিন", "All days") : bi("অমিল দিন", "Different days")}</h3><span class="mut sm">${diffs.length > shown.length ? bi(`প্রথম ${shown.length}টি দেখানো হলো (Excel-এ সব)`, `First ${shown.length} shown (all in Excel)`) : diffs.length}</span><div class="sp" style="flex:1"></div><select class="in rc-acc" id="rc-acc" aria-label="A/C"><option value="">${bi("সব অ্যাকাউন্ট", "All accounts")}</option>${list.map(p => `<option>${esc(p.code)}</option>`).join("")}</select></div>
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
    X = { "Inter-company": [["Company", "C&B vouchers", "C&B amount", "Unit vouchers", "Unit amount", "Matched", "Suggested", "Open in C&B", "Open C&B amount", "Open in unit", "Open unit amount", "Marked"], ...S2.map(c => [c.unit_company, c.cb_n, +c.cb_amt, c.unit_n, +c.unit_amt, c.matched_n, c.suggested_n, c.cb_open_n, +c.cb_open_amt, c.unit_open_n, +c.unit_open_amt, c.marked_n])] };
    out.innerHTML = `<div class="card"><div class="ch ch-in"><h3>${bi("কোম্পানি অনুযায়ী", "By company")}</h3><span class="mut sm rc-sub">${bi("Cash & Bank-এর দিকের ভাউচার বনাম ইউনিটের দিকের ভাউচার", "Cash & Bank side vouchers vs the unit's side")}</span>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn sm" id="rc-am">${ico("refresh")} ${bi("আবার মিলান", "Match again")}</button>` : ""}</div>
      ${S2.length ? `<div class="rc-cos">${S2.map(c => { const pc = c.cb_n ? Math.round(c.matched_n / c.cb_n * 100) : 0; return `<button type="button" class="rc-co${c.unit_company === F.co ? " on" : ""}" data-co="${esc(c.unit_company)}"><b>${esc(c.unit_company)}</b>
          <div class="rc-bar-m"><i style="width:${pc}%" class="${pc >= 90 ? "ok" : pc >= 70 ? "mid" : "low"}"></i></div>
          <span class="mut sm">${bi("মিলেছে", "Matched")} ${money0(c.matched_n)} / ${money0(c.cb_n)}${c.suggested_n ? ` · ${bi("প্রস্তাব", "suggested")} ${c.suggested_n}` : ""}</span>
          <span class="rc-open"><em class="${c.cb_open_n ? "rd" : ""}">C&B ${money0(c.cb_open_n)} · ${tkS(+c.cb_open_amt)}</em><em class="${c.unit_open_n ? "rd" : ""}">${bi("ইউনিট", "Unit")} ${money0(c.unit_open_n)} · ${tkS(+c.unit_open_amt)}</em></span></button>`; }).join("")}</div>` : `<div class="empty">${bi("এই সময়ে কোনো ইন্টার-কোম্পানি ভাউচার নেই।", "No inter-company vouchers in this period.")}</div>`}</div>
      <div id="rc-icd"></div>`;
    $$("[data-co]", out).forEach(b => b.onclick = () => { F.co = b.dataset.co; save(); $$("[data-co]", out).forEach(x => x.classList.toggle("on", x === b)); icDetail(); });
    const am = $("#rc-am", out);
    if (am) am.onclick = async () => { am.disabled = true; const x = await rcRpc("ic_auto_match", { p_from: RC_START }); am.disabled = false; if (x.error) return toast(x.error.message || "Error", "err"); toast(bi(`নতুন: GUID ${x.data.guid}, একই দিন ${x.data.same_day}, প্রস্তাব ${x.data.suggested}`, `New: GUID ${x.data.guid}, same day ${x.data.same_day}, suggested ${x.data.suggested}`), "ok"); load(); };
    if (F.co) icDetail();
  };
  const icDetail = async () => {
    const box = $("#rc-icd", out), co = F.co, my = seq;
    if (!box || !co) return;
    box.innerHTML = `<div class="card"><div class="skel" style="height:220px"></div></div>`;
    const R = range(), r = await rcRpc("ic_unmatched", { p_company: co, ...R });
    if (my !== seq || !box.isConnected || co !== F.co) return;
    if (r.error || !r.data) { box.innerHTML = `<div class="card">${rcErr(r)}</div>`; return; }
    const rows = r.data, byGuid = new Map(rows.map(x => [x.side + ":" + x.guid, x]));
    const sug = rows.filter(x => x.side === "cb" && x.status === "suggested");
    const open = s => rows.filter(x => x.side === s && !x.status), marked = rows.filter(x => x.status && x.status !== "suggested" && (x.side === "cb" ? x.status !== "missing_cb" : x.status !== "missing_unit"));
    const stL = { missing_unit: bi("ইউনিটে নেই", "Missing in unit"), missing_cb: bi("C&B-তে নেই", "Missing in C&B"), ignored: bi("বাদ", "Ignored") };
    const vch = x => `<div class="rc-v"><div><b class="num">৳ ${rcAmt(+x.amount)}</b> <span class="mut sm">${dmy(x.vdate)} · ${esc(x.vtype || "")} #${esc(x.vno || "")}</span></div><div class="mut sm rc-led">${esc(x.ledgers || "")}</div>${x.narration ? `<div class="sm rc-nar">${esc(x.narration)}</div>` : ""}${x.note ? `<div class="sm am">${esc(x.note)}</div>` : ""}</div>`;
    const side = (s, title) => { const L = open(s); return `<div class="rc-side"><h4>${title} <span class="gn">${L.length}</span></h4>${L.length ? L.map(x => `<label class="rc-row">${admin ? `<input type="radio" name="rc-${s}" value="${esc(x.guid)}">` : ""}${vch(x)}${admin ? `<span class="rc-acts"><button type="button" class="btn sm" data-mk="missing" data-s="${s}" data-g="${esc(x.guid)}">${s === "cb" ? bi("ইউনিটে নেই", "Missing in unit") : bi("C&B-তে নেই", "Missing in C&B")}</button><button type="button" class="btn sm" data-mk="ignore" data-s="${s}" data-g="${esc(x.guid)}">${bi("বাদ", "Ignore")}</button></span>` : ""}</label>`).join("") : `<div class="empty">${bi("সব মিলেছে", "All matched")}</div>`}</div>`; };
    box.innerHTML = `${sug.length ? `<div class="card"><div class="ch ch-in"><h3>${bi("প্রস্তাবিত জোড়া", "Suggested pairs")}</h3><span class="mut sm rc-sub">${bi("একই টাকা, ৩ দিনের মধ্যে", "Same amount, within 3 days")}</span></div><div class="rc-pairs">${sug.map(x => { const u = byGuid.get("unit:" + x.pair_guid); return `<div class="rc-pair"><div>${vch(x)}</div><div class="rc-arrow" aria-hidden="true">⇄</div><div>${u ? vch(u) : "—"}</div>${admin ? `<span class="rc-acts"><button type="button" class="btn pri sm" data-ok="${esc(x.guid)}" data-u="${esc(x.pair_guid)}">${ico("check")} ${bi("ঠিক আছে", "Confirm")}</button><button type="button" class="btn sm" data-no="${esc(x.guid)}" data-u="${esc(x.pair_guid)}">${bi("না", "Not a pair")}</button></span>` : ""}</div>`; }).join("")}</div></div>` : ""}
      <div class="card"><div class="ch ch-in"><h3>${bi("মেলেনি", "Not matched")} · ${esc(co)}</h3>${admin ? `<div class="sp" style="flex:1"></div><button type="button" class="btn pri sm" id="rc-link" disabled>${ico("link")} ${bi("বাছাই করা দুটো লিংক করুন", "Link the two selected")}</button>` : ""}</div>
        <div class="rc-two">${side("cb", "Nabiad-Cash & Bank")}${side("unit", esc(co))}</div></div>
      ${marked.length ? `<div class="card"><div class="ch ch-in"><h3>${bi("চিহ্নিত", "Marked")}</h3><span class="gn">${marked.length}</span></div><div class="tw"><table class="rc-t"><thead><tr><th scope="col">${bi("দিক", "Side")}</th><th scope="col">${bi("ভাউচার", "Voucher")}</th><th scope="col">${bi("অবস্থা", "Status")}</th><th scope="col">${bi("কে", "By")}</th>${admin ? "<th></th>" : ""}</tr></thead><tbody>${marked.map(x => `<tr><td>${x.side === "cb" ? "C&B" : esc(co)}</td><td>${vch(x)}</td><td><span class="tag">${stL[x.status] || esc(x.status)}</span></td><td class="sm">${esc(x.by_name || "")}</td>${admin ? `<td><button type="button" class="btn sm" data-clr="${esc(x.guid)}" data-s="${x.side}">${bi("খুলুন", "Reopen")}</button></td>` : ""}</tr>`).join("")}</tbody></table></div></div>` : ""}`;
    X = { ...(X || {}), [`Open ${co}`.slice(0, 31)]: [["Side", "Date", "Type", "No", "Amount", "Ledgers", "Narration", "Status", "Note"], ...rows.map(x => [x.side === "cb" ? "Cash & Bank" : co, x.vdate, x.vtype, x.vno, +x.amount, x.ledgers, x.narration, x.status || "open", x.note || ""])] };
    if (!admin) return;
    const act = async (a, cb, u, note) => { const x = await rcRpc("ic_set", { p_action: a, p_company: co, p_cb_guid: cb || null, p_unit_guid: u || null, p_note: note || null }); if (x.error) { toast(x.error.message || "Error", "err"); return false; } return true; };
    $$("[data-ok]", box).forEach(b => b.onclick = async () => { if (await act("confirm", b.dataset.ok, b.dataset.u)) icDetail(); });
    $$("[data-no]", box).forEach(b => b.onclick = async () => { if (await act("clear", b.dataset.no, b.dataset.u)) icDetail(); });
    $$("[data-mk]", box).forEach(b => b.onclick = async e => { e.preventDefault(); const note = prompt(tr(b.dataset.mk === "missing" ? "নোট (ঐচ্ছিক): কেন অন্য দিকে নেই?" : "নোট (ঐচ্ছিক): কেন বাদ?"), "") ?? null; if (note === null) return; const cb = b.dataset.s === "cb" ? b.dataset.g : null, u = b.dataset.s === "unit" ? b.dataset.g : null; if (await act(b.dataset.mk, cb, u, note)) icDetail(); });
    $$("[data-clr]", box).forEach(b => b.onclick = async () => { const cb = b.dataset.s === "cb" ? b.dataset.clr : null, u = b.dataset.s === "unit" ? b.dataset.clr : null; if (await act("clear", cb, u)) icDetail(); });
    const link = $("#rc-link", box), picked = s => $(`input[name="rc-${s}"]:checked`, box)?.value;
    $$('input[type="radio"]', box).forEach(i => i.onchange = () => { link.disabled = !(picked("cb") && picked("unit")); });
    if (link) link.onclick = async () => {
      const a = byGuid.get("cb:" + picked("cb")), b = byGuid.get("unit:" + picked("unit"));
      if (!a || !b) return;
      if (Math.abs(+a.amount - +b.amount) >= 0.01 && !ask(`টাকা মেলে না (৳ ${rcAmt(+a.amount)} বনাম ৳ ${rcAmt(+b.amount)})। তবুও লিংক করবেন?`)) return;
      if (await act("link", a.guid, b.guid)) icDetail();
    };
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
