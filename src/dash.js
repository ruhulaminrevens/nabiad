/* v6.298 Dashboard: the KPI board at the top, Distribution delivery vs collection, and the compact Action & system card.
   vDash (src/app.js) draws the page and calls these. Balances come from ovdRows (src/inv.js), the same rows as the
   "Order vs Delivery" page, so both pages always show the same dues. */

/* ---------- top panel (v6.299): greeting + quick actions | total funds, then today's work and what needs attention ---------- */
const dhClk = (d = new Date()) => `${dig2(d.getHours() % 12 || 12)}:${dig2(d.getMinutes())}<small>:${dig2(d.getSeconds())}</small><i>${d.getHours() < 12 ? "AM" : "PM"}</i>`, dig2 = n => String(n).padStart(2, "0");
const dhStep = (st, l, go, sub, id = "") => `<a class="dsh-ck ${st}" href="${go}"${id ? ` id="${id}"` : ""}><i aria-hidden="true">${st === "ok" ? "✓" : st === "no" ? "!" : "…"}</i><span><b>${l}</b><small>${sub}</small></span></a>`;
/* "2 of 5 done" is counted from the steps on the page, so the number and the ticks can never disagree */
function dhCount(root) {
  const L = [...root.querySelectorAll(".dsh-ck")], n = L.filter(e => e.classList.contains("ok")).length, all = L.length; if (!all) return;
  $("#dsh-pn", root).textContent = n === all ? bi("সব সম্পন্ন", "All done") : bi(`${all}টির মধ্যে ${n}টি সম্পন্ন`, `${n} of ${all} done`);
  const nx = L.find(e => e.classList.contains("no")), go = $("#dsh-nx", root); go.hidden = !nx; if (nx) { go.href = nx.getAttribute("href"); go.textContent = bi("পরের কাজ: ", "Next: ") + $("b", nx).textContent + " →"; }
  $("#dsh-pb", root).style.width = n / all * 100 + "%"; $(".dsh-prog", root).classList.toggle("ok", n === all);
}
/* today's figures: big number, and the last day that had an entry beside it */
const dhCell = (id, go, ic, c, l, x = "—", sub = bi("লোড হচ্ছে…", "Loading…")) => `<a class="dh-c ${c}" href="${go}"><i aria-hidden="true">${ico(ic)}</i><span><small>${l}</small><b class="num" id="dh-${id}-v">${x}</b><em id="dh-${id}-s">${sub.replace(/৳ /g, "৳&nbsp;")}</em></span></a>`;
const dhPut = (v, id, x, sub) => { const el = $(`#dh-${id}-v`, v); if (!el) return; el.innerHTML = x; $(`#dh-${id}-s`, v).innerHTML = sub.replace(/৳ /g, "৳&nbsp;"); };
/* Bangla date, Bangladesh calendar in force since 2019: starts on 14 April; six months of 31 days, then 30, Falgun 29 (30 in a leap year) */
const BN_MON = [["বৈশাখ", "Boishakh"], ["জ্যৈষ্ঠ", "Joishtho"], ["আষাঢ়", "Asharh"], ["শ্রাবণ", "Srabon"], ["ভাদ্র", "Bhadro"], ["আশ্বিন", "Ashwin"], ["কার্তিক", "Kartik"], ["অগ্রহায়ণ", "Ogrohayon"], ["পৌষ", "Poush"], ["মাঘ", "Magh"], ["ফাল্গুন", "Falgun"], ["চৈত্র", "Choitro"]];
function bnDate(s) {
  const y = +s.slice(0, 4), a = s.slice(5) < "04-14" ? y - 1 : y, leap = !((a + 1) % 4) && (!!((a + 1) % 100) || !((a + 1) % 400)); let n = daysBetween(`${a}-04-14`, s), m = 0;
  for (const len of [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, leap ? 30 : 29]) { if (n < len) break; n -= len; m++; }
  return { d: n + 1, m, y: a - 593 };
}
const dhBn = s => { const { d, m, y } = bnDate(s), w = n => String(n).replace(/\d/g, c => "০১২৩৪৫৬৭৮৯"[c]); return bi(`${w(d)} ${BN_MON[m][0]} ${w(y)}`, `${d} ${BN_MON[m][1]} ${y}`); };
const dhLast = (x, tk) => x ? bi(`আগের: ${tk(x.n)} <span>(${dmy(x.d).slice(0, 5)})</span>`, `Last: ${tk(x.n)} <span>(${dmy(x.d).slice(0, 5)})</span>`) : bi("আগের এন্ট্রি নেই", "No earlier entry");
function dhToday(v, D, tk) {
  const w = D.wait.filter(c => c.date === today());
  dhPut(v, "del", tk(D.tdel), dhLast(D.ld, tk)); dhPut(v, "col", tk(D.tcol), w.length ? bi(`Approve বাকি ${w.length}টি · ${tk(ivSum(w, c => c.amount))}`, `${w.length} to approve · ${tk(ivSum(w, c => c.amount))}`) : dhLast(D.lc, tk));
  dhPut(v, "est", D.est ? "≈ " + tk(Math.round(D.est)) : "—", D.est ? D.fcol >= 1 ? bi(`গত মাসের মোটের ${(D.est / D.fcol * 100).toFixed(2)}%`, `${(D.est / D.fcol * 100).toFixed(2)}% of last month`) : bi("এখনকার গতিতে", "At the present pace") : D.tot.col > 0 ? bi("অনুমানের মতো দিন হয়নি", "Too early to estimate") : bi("এ মাসে কালেকশন নেই", "No collection this month"));
}
function dhHero({ t, boss, admin, workday, bankDone, cashDone, due, upcoming, pend, old, todayC, acts, att, first }) {
  const dim = new Date(+t.slice(0, 4), +t.slice(5, 7), 0).getDate(), dd = +t.slice(8), lc = S.cheques.filter(c => c.date < t && isLive(c)).map(c => c.date).sort().pop(), tk = n => "৳ " + money0(n);
  const pulse = [dhCell("del", "#/ivdist", "ivcart", "vi", bi("আজকের ডেলিভারি", "Delivery today")), dhCell("col", "#/dsum", "coins", "gr", bi("আজকের কালেকশন", "Collection today")),
    dhCell("chq", "#/cheques", "chq", "am", bi(`আজকের চেক (${todayC.length})`, `Cheques today (${todayC.length})`), tk(sumAmt(todayC)), dhLast(lc && { d: lc, n: sumAmt(S.cheques.filter(c => c.date === lc && isLive(c))) }, tk)), dhCell("csh", "#/cashsum", "wallet", "cy", bi("আজকের ক্যাশ (নিট)", "Cash today (net)"))];
  const lastCb = [S.lastBook, S.lastCash].filter(Boolean).sort().pop(), y = ok => ok ? "ok" : "no";
  const saved = (done, last) => done ? bi("আজ সেভ হয়েছে", "Saved today") : last ? bi("শেষ: ", "Last: ") + dmy(last) : bi("এখনো নেই", "None yet");
  const steps = [...(boss ? [] : [dhStep(y(bankDone || !workday), bi("ব্যাংক ক্লোজিং", "Bank closing"), "#/closing", saved(bankDone, S.lastBal)), dhStep(y(cashDone || !workday), bi("ক্যাশ খাতা", "Cash Book"), "#/cash", saved(cashDone, lastCb))]),
    dhStep(y(!due.length), bi("রিমাইন্ডার", "Reminders"), "#/rem", due.length ? bi(`${due.length}টি সময় হয়েছে`, `${due.length} due now`) : bi(`${upcoming.length}টি আসছে`, `${upcoming.length} upcoming`)),
    dhStep(y(!old.length), bi("Pending চেক", "Pending cheques"), "#/status", bi(`${pend.length}টি · পুরনো ${old.length}`, `${pend.length} · old ${old.length}`)),
    ...(admin ? [dhStep("wait", bi("ব্যাকআপ", "Backup"), "#/admin?tab=backup", bi("দেখা হচ্ছে…", "Checking…"), "d-bk")] : [])];
  return `<section class="dsh-hero" aria-label="${bi("আজকের অবস্থা", "Today's status")}">
      <div class="dsh-band">
        <div class="dsh-hl">
          <div class="dsh-hi"><div><h1>${greet()}, ${esc(S.me.name)}</h1>
          <p>${new Date().toLocaleDateString(LANG === "en" ? "en-GB" : "bn-BD", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} <span>| ${dhBn(t)}</span>${workday ? "" : bi(" · সাপ্তাহিক বন্ধ", " · Weekly off")}</p></div><div class="dsh-tm"><span class="dsh-clk num" id="dsh-clk" role="timer">${dhClk()}</span>${wxTile()}</div></div>
          <div class="dsh-qa">${acts.map(([k, ic, l], i) => `<a class="dsh-q q${i + 1}" href="#/${k}"><i aria-hidden="true">${ico(ic)}</i><span>${l}</span></a>`).join("")}</div>
        </div>
        <a class="dsh-liq" href="#/crep"><span class="dsh-lt"><small>${bi("মোট তহবিল", "Total funds")}</small><em id="dsh-lage"></em></span><b class="num" id="dsh-liq">—</b>
          <span class="dsh-liqbar" aria-hidden="true"><i id="dsh-lb"></i><i id="dsh-lc"></i></span>
          <span class="dsh-ls"><span class="b"><small>${bi("ব্যাংক", "Bank")}</small><b class="num" id="dsh-lbv">…</b></span><span class="c"><small>${bi("ক্যাশ", "Cash")}</small><b class="num" id="dsh-lcv">…</b></span></span></a>
      </div>
      <div class="dh-now">${pulse.join("")}<div class="dh-c dh-mo"><span><small>${bi("মাস শেষে কালেকশনের অনুমান", "Estimated collection by month end")}</small><b class="num" id="dh-est-v">—</b><em id="dh-est-s">${bi("লোড হচ্ছে…", "Loading…")}</em>
        <span class="dh-mb" aria-hidden="true"><i style="width:${dd / dim * 100}%"></i></span><em>${bi(`মাসের ${dd} দিন গেছে, বাকি ${dim - dd} দিন`, `Day ${dd} of ${dim}, ${dim - dd} left`)}</em></span></div></div>
      <div class="dsh-day">
        <div class="dsh-prog"><small>${bi("আজকের কাজ", "Today's work")}</small><b id="dsh-pn"></b><span aria-hidden="true"><i id="dsh-pb"></i></span><a id="dsh-nx" hidden></a><em id="d-streak"></em></div>
        <div class="dsh-cks" style="--n:${steps.length}">${steps.join("")}</div>
      </div>
      ${att ? `<a class="dg-alert" href="#d-att" data-jump="d-att"><span class="dg-ai">${ico("flag")}</span><span><b>${bi(`${att}টি বিষয়ে মনোযোগ দরকার`, `${att} ${att > 1 ? "items need" : "item needs"} attention`)}</b><small>${esc(first)}</small></span><u>${bi("দেখুন", "View")} ↓</u></a>` : ""}
    </section>`;
}
function dhBackup(v, ok, sub) { const el = $("#d-bk", v); if (!el) return; el.outerHTML = dhStep(ok ? "ok" : "no", bi("ব্যাকআপ", "Backup"), "#/admin?tab=backup", sub, "d-bk"); dhCount(v); }
/* returns set("b" | "c", amount or null, date); the total appears once both are known, with the age of the older closing */
function dhFunds(v, t) {
  const q = {}; dhCount(v);
  return (k, n, d) => {
    if (k in q) return; q[k] = { n, d }; const out = $(`#dsh-l${k}v`, v); if (!out) return; out.textContent = n == null ? bi("সেভ নেই", "No record") : "৳ " + money0(n);
    if (!q.b || !q.c || (q.b.n == null && q.c.n == null)) return;
    const b = Math.max(0, q.b.n || 0), c = Math.max(0, q.c.n || 0), s = b + c || 1; $("#dsh-liq", v).textContent = "৳ " + money0((q.b.n || 0) + (q.c.n || 0));
    $("#dsh-lb", v).style.width = b / s * 100 + "%"; $("#dsh-lc", v).style.width = c / s * 100 + "%";
    const od = [q.b.d, q.c.d].filter(Boolean).sort()[0], ag = od ? daysBetween(od, t) : 0; $("#dsh-lage", v).textContent = !od ? "" : ag <= 0 ? bi("আজকের", "Today") : bi(`${dmy(od)} পর্যন্ত`, `As of ${dmy(od)}`);
  };
}

/* one KPI tile: icon + label + chip | big figure | meter (only where a share means something) | two facts */
function dkTile({ id, go, ic, c, label, val = "—", chip = "", meter = false, facts = [] }) {
  return `<a class="dk ${c}" href="${go}" id="dk-${id}"><span class="dk-h"><i aria-hidden="true">${ico(ic)}</i><b>${label}</b><em id="dk-${id}-c">${chip}</em></span>
    <strong class="num" id="dk-${id}-v">${val}</strong>${meter ? `<span class="dk-m" aria-hidden="true"><i id="dk-${id}-m"></i></span>` : ""}
    <span class="dk-f">${facts.map(([l, x], i) => `<span><small>${l}</small><b class="num" id="dk-${id}-${i + 1}">${x ?? "—"}</b></span>`).join("")}</span></a>`;
}
/* fill a tile later, when its data arrives; keys: v value, c chip, m meter %, 1 / 2 facts */
function dkSet(v, id, o) {
  for (const [k, x] of Object.entries(o)) { const el = $(`#dk-${id}-${k}`, v); if (!el) continue; if (k === "m") el.style.width = Math.max(0, Math.min(100, x)) + "%"; else el.innerHTML = x; }
}
const dkChip = (tone, t) => `<span class="dk-c ${tone}">${t}</span>`;
/* change against an earlier figure; good says whether a rise is good */
const dkPct = (a, b, good = true) => { if (!(b > 0)) return ""; const p = (a - b) / b * 100; if (Math.abs(p) < .005) return dkChip("nt", "0.00%"); return dkChip(p > 0 === good ? "gr" : "rd", `${p > 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(2)}%`); };
/* how old a saved closing is */
const dkAge = (d, t) => { const n = daysBetween(d, t); return n <= 0 ? dkChip("gr", bi("আজকের", "Today")) : dkChip(n > 2 ? "am" : "nt", bi(`${n} দিন আগের`, `${n} day${n > 1 ? "s" : ""} old`)); };

function dkBoard({ mon, monAll, pend, clearedPct }) {
  const mn = bi("এই মাস", "this month"), load = bi("লোড হচ্ছে…", "Loading…");
  return `<div class="dk-wrap" id="d-kpi">
    <h2 class="dk-g">${bi("টাকা ও চেক", "Money & cheques")}</h2>
    <div class="dk-grid">
      ${dkTile({ id: "bank", go: "#/crep", ic: "bank", c: "vi", label: bi("ব্যাংক ব্যালেন্স", "Bank balance"), facts: [[bi("আগের ক্লোজিং থেকে", "Since last closing"), load], [bi("অ্যাকাউন্ট", "Accounts")]] })}
      ${dkTile({ id: "use", go: "#/reports", ic: "coins", c: "gr", label: bi("ব্যবহারযোগ্য", "Usable"), meter: true, facts: [[bi("ব্লক আছে", "Blocked"), load], [bi("ব্যাংকের অংশ", "Share of bank")]] })}
      ${dkTile({ id: "cash", go: "#/cashsum", ic: "wallet", c: "cy", label: bi("ক্যাশ ক্লোজিং", "Cash closing"), facts: [[bi("হাতে ক্যাশ", "Cash in hand"), load], [bi("আগের ক্লোজিং থেকে", "Since last closing")]] })}
      ${dkTile({ id: "chq", go: "#/cheques", ic: "list", c: "am", label: bi("চেক · ", "Cheques · ") + mn, val: `৳ ${money0(sumAmt(mon))}`, chip: dkChip("nt", bi(`${mon.length}টি`, `${mon.length}`)), meter: true,
    facts: [[bi("Clear হয়েছে", "Cleared"), monAll.length ? clearedPct + "%" : "—"], [bi(`Pending (${pend.length})`, `Pending (${pend.length})`), `৳ ${money0(sumAmt(pend))}`]] })}
    </div>
    <h2 class="dk-g">Distribution · ${mn}</h2>
    <div class="dk-grid">
      ${dkTile({ id: "del", go: "#/ivdist", ic: "ivcart", c: "vi", label: bi("ডেলিভারি", "Delivery"), facts: [[bi("গত মাসের একই সময়", "Same days last month"), load], [bi("গত মাসের মোট", "All of last month")]] })}
      ${dkTile({ id: "col", go: "#/dsum", ic: "coins", c: "gr", label: bi("কালেকশন", "Collection"), facts: [[bi("গত মাসের একই সময়", "Same days last month"), load], [bi("গত মাসের মোট", "All of last month")]] })}
      ${dkTile({ id: "pdl", go: "#/ivdist", ic: "clock", c: "am", label: bi("ডেলিভারি বাকি", "Pending delivery"), facts: [[bi("অর্ডার", "Orders"), load], [bi("৭ দিনের বেশি পুরনো", "Older than 7 days")]] })}
      ${dkTile({ id: "due", go: "#/ivdist", ic: "users", c: "rd", label: bi("মার্কেটে বাকি (Closing)", "Market due (closing)"), facts: [[bi("গত মাসের Closing", "Last month's closing"), load], [bi("কালেকশন ÷ ডেলিভারি", "Collection ÷ delivery")]] })}
    </div></div>`;
}

/* ---------- Distribution: figures (no page access, so it can be tested on its own) ----------
   rows: ovdRows().rows; orders: every order; cols: collections; t: today */
function ddCalc(rows, orders, cols, t) {
  const ms = t.slice(0, 8) + "01", pe = addDays(ms, -1), ps = pe.slice(0, 8) + "01";
  const last = addDays(t, 1).slice(8) === "01", dd = t.slice(8);   // on the last day of a month the whole earlier month is the fair comparison
  const pt = last || dd > pe.slice(8) ? pe : pe.slice(0, 8) + dd;
  const sum = (r, k, f, to) => r.ev.reduce((s, [d, w, a]) => s + (d >= f && d <= to && (w === "col") === (k === "col") ? +a : 0), 0);
  const all = (k, f, to) => rows.reduce((s, r) => s + sum(r, k, f, to), 0);
  const bal = (r, to) => +r.op0 + r.ev.reduce((s, [d, w, a]) => s + (d <= to ? (w === "col" ? -a : +a) : 0), 0);
  const by = new Map();
  rows.forEach(r => {
    const k = r.asm || "", o = by.get(k) || { asm: k, del: 0, col: 0, pcol: 0, now: 0, prev: 0 };
    o.del += sum(r, "del", ms, t); o.col += sum(r, "col", ms, t); o.pcol += sum(r, "col", ps, pe); o.now += bal(r, t); o.prev += bal(r, pe); by.set(k, o);
  });
  const asms = [...by.values()].filter(o => ["del", "col", "pcol", "now", "prev"].some(k => Math.abs(o[k]) >= 1)).sort((a, b) => b.now - a.now);
  const tot = asms.reduce((s, o) => { for (const k of ["del", "col", "pcol", "now", "prev"]) s[k] += o[k]; return s; }, { del: 0, col: 0, pcol: 0, now: 0, prev: 0 });
  const pend = orders.filter(o => o.ch === "dist" && ["pending", "today"].includes(o.status)).map(o => ({ o, days: Math.max(0, daysBetween(o.date, t)) })).sort((a, b) => b.days - a.days || b.o.value - a.o.value);
  const wait = cols.filter(c => c.status === "pending");
  const day = [...Array(7)].map((_, i) => { const d = addDays(t, i - 6); return { l: d.slice(8), n: dmy(d), del: all("del", d, d), col: all("col", d, d) }; });
  const month = []; for (let f = ms, to = t; month.length < 12 && f >= OVD_FROM; to = addDays(f, -1), f = to.slice(0, 8) + "01") month.unshift({ l: f.slice(5, 7) + "/" + f.slice(2, 4), n: f.slice(5, 7) + "-" + f.slice(0, 4), del: all("del", f, to), col: all("col", f, to) });
  /* the last earlier day that has an entry (Friday and holidays have none), and where this month's collection ends at the same daily pace */
  const lastOf = k => { const d = rows.flatMap(r => r.ev.filter(([d, w, a]) => d < t && +a && (w === "col") === (k === "col")).map(e => e[0])).sort().pop(); return d ? { d, n: all(k, d, d) } : null; };
  const tcol = all("col", t, t), wd = (f, to) => { let n = 0; for (let d = f; d <= to; d = addDays(d, 1)) if (!isFri(d)) n++; return n; }, me = addDays(addDays(ms, 32).slice(0, 8) + "01", -1);
  const done = wd(ms, tcol > 0 ? t : addDays(t, -1)), full = wd(ms, me), est = done >= 5 && tot.col > 0 ? tot.col / done * full : null;
  return { ms, me, pe, pt, asms, tot, pend, wait, day, month, est, ld: lastOf("del"), lc: lastOf("col"), fdel: all("del", ps, pe), fcol: all("col", ps, pe), pdel: all("del", ps, pt), pcol: all("col", ps, pt), tdel: all("del", t, t), tcol };
}
async function ddLoad(t) {
  await dpLoad(); await invLoad();
  // "dcol7" is the key collection writes clear, so a new or approved entry shows at once
  const [d, cols] = await Promise.all([ovdLoad(), cached("dcol7", 120000, () => API.dcolRange(OVD_FROM, t))]);
  return ddCalc(ovdRows(d, INV.orders, cols, t).rows, INV.orders, cols, t);
}

function ddShell() {
  const sk = h => `<div class="skel" style="height:${h}px"></div>`;
  return `<div class="card"><div class="ch ch-in"><h3>${bi("Distribution: ডেলিভারি বনাম কালেকশন", "Distribution: delivery vs collection")}</h3><div class="sp"></div><div class="seg mini-seg" id="dd-seg">${[["day", bi("৭ দিন", "7 days")], ["m6", bi("৬ মাস", "6 months")], ["m12", bi("১২ মাস", "12 months")]].map(([k, l]) => `<button type="button" class="chip${k === "m6" ? " on" : ""}" data-r="${k}" aria-pressed="${k === "m6"}">${l}</button>`).join("")}</div></div><div id="dd-ch">${sk(210)}</div></div>
    <div class="dd-two"><div class="card"><div class="ch ch-in"><h3>${bi("ASM অনুযায়ী Closing", "ASM-wise closing")}</h3><span class="mut sm">${bi("এই মাস", "This month")}</span><div class="sp"></div><a class="sm" href="#/ivdist">${bi("বিস্তারিত →", "Details →")}</a></div><div id="dd-asm">${sk(220)}</div></div>
    <div class="card"><div class="ch ch-in"><h3>${bi("ডেলিভারি বাকি", "Pending delivery")}</h3><span class="tag" id="dd-pn">…</span><div class="sp"></div><a class="sm" href="#/ivdist">${bi("সব →", "All →")}</a></div><div id="dd-pend">${sk(220)}</div></div></div>`;
}
/* first rows of a long list, with a button for the rest */
function ddMore(box, n, total) {
  const b = $(".dd-more", box); if (!b) return;
  b.onclick = () => { const on = box.classList.toggle("all"); b.setAttribute("aria-expanded", String(on)); b.textContent = on ? bi("কম দেখান", "Show fewer") : bi(`আরও ${total - n}টি দেখুন`, `Show ${total - n} more`); };
}
const DD_N = 8;
function ddDraw(v, D, ins) {
  const { tot } = D, pv = ivSum(D.pend, x => x.o.value), old = D.pend.filter(x => x.days > 7), ratio = (c, d) => d > 0 ? (c / d * 100).toFixed(2) + "%" : "—", tk = n => `${n < 0 ? "−" : ""}৳ ${money0(Math.abs(n))}`;
  dkSet(v, "del", { v: tk(tot.del), c: dkPct(tot.del, D.pdel), 1: tk(D.pdel), 2: tk(D.fdel) });
  dkSet(v, "col", { v: tk(tot.col), c: dkPct(tot.col, D.pcol), 1: tk(D.pcol), 2: tk(D.fcol) });
  dhToday(v, D, tk);
  dkSet(v, "pdl", { v: tk(pv), c: D.pend.length ? dkChip(D.pend[0].days > 7 ? "rd" : "nt", bi(`সবচেয়ে পুরনো ${D.pend[0].days} দিন`, `Oldest ${D.pend[0].days} d`)) : dkChip("gr", bi("কিছু বাকি নেই", "None")), 1: bi(`${D.pend.length}টি · ${ivQ(ivSum(D.pend, x => x.o.total_qty))} ctn`, `${D.pend.length} · ${ivQ(ivSum(D.pend, x => x.o.total_qty))} ctn`), 2: old.length ? bi(`${old.length}টি · `, `${old.length} · `) + tk(ivSum(old, x => x.o.value)) : "0" });
  dkSet(v, "due", { v: tk(tot.now), c: dkPct(tot.now, tot.prev, false), 1: tk(tot.prev), 2: ratio(tot.col, tot.del) });
  if (D.wait.length) ins("col", "am", "coins", bi(`${D.wait.length}টি কালেকশন এন্ট্রি (<b class="num">${tk(ivSum(D.wait, x => x.amount))}</b>) Approve বাকি।`, `${D.wait.length} collection entr${D.wait.length > 1 ? "ies" : "y"} (<b class="num">${tk(ivSum(D.wait, x => x.amount))}</b>) waiting for approval.`), "#/dsum", 2);
  if (tot.del > 0) ins("dvc", tot.col >= tot.del ? "gr" : "am", "trend", bi(`এই মাসে Distribution-এ ডেলিভারির <b class="num">${ratio(tot.col, tot.del)}</b> কালেকশন হয়েছে; বাকি ${tot.now >= tot.prev ? "বেড়েছে" : "কমেছে"} <b class="num">${tk(Math.abs(tot.now - tot.prev))}</b>।`, `Distribution collected <b class="num">${ratio(tot.col, tot.del)}</b> of this month's delivery; dues ${tot.now >= tot.prev ? "rose" : "fell"} <b class="num">${tk(Math.abs(tot.now - tot.prev))}</b>.`), "#/ivdist", 3);
  if (old.length) ins("pdo", "rd", "clock", bi(`${old.length}টি অর্ডার ৭ দিনের বেশি ধরে ডেলিভারি বাকি, <b class="num">${tk(ivSum(old, x => x.o.value))}</b>।`, `${old.length} order${old.length > 1 ? "s have" : " has"} waited over 7 days for delivery, <b class="num">${tk(ivSum(old, x => x.o.value))}</b>.`), "#/ivdist", 2);

  const N = [bi("ডেলিভারি", "Delivery"), bi("কালেকশন", "Collection")];
  const chart = r => {
    const box = $("#dd-ch", v), L = r === "day" ? D.day : D.month.slice(r === "m6" ? -6 : -12), del = ivSum(L, x => x.del), col = ivSum(L, x => x.col), gap = del - col;
    box.innerHTML = `<div class="dd-k"><div class="k1"><small>${N[0]}</small><b class="num">${tk(del)}</b></div><div class="k2"><small>${N[1]}</small><b class="num">${tk(col)}</b></div><div><small>${bi("কালেকশন ÷ ডেলিভারি", "Collection ÷ delivery")}</small><b class="num">${ratio(col, del)}</b></div><div><small>${gap >= 0 ? bi("বাকি বেড়েছে", "Dues went up by") : bi("বাকি কমেছে", "Dues went down by")}</small><b class="num ${gap > 0 ? "rd" : "gr"}">${tk(Math.abs(gap))}</b></div></div>
      ${barChart(L.map(x => ({ l: x.l, v: x.del, w: x.col, t: `${x.n} · ${N[0]} ${money0(x.del)} · ${N[1]} ${money0(x.col)}` })), { c: ["s", "g"], lab: L.map(x => `${x.n}: ${N[0]} ${money0(x.del)}, ${N[1]} ${money0(x.col)}`).join("; ") })}
      <div class="lgd"><span><i style="background:var(--pri)"></i>${N[0]}</span><span><i style="background:var(--gr)"></i>${N[1]} (Approved)</span>${D.wait.length ? `<a class="sm" href="#/dsum">${bi(`Approve বাকি ${D.wait.length}টি →`, `${D.wait.length} waiting for approval →`)}</a>` : ""}</div>`;
  };
  chart("m6");
  $$("#dd-seg [data-r]", v).forEach(b => b.onclick = () => { $$("#dd-seg [data-r]", v).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); chart(b.dataset.r); });

  /* closing = dues at the end of the period; its % of last month's closing: over 100% means the dues grew */
  const nm = a => { const m = /^(.+?)-((?:SM|ASM|RSM|TSE)-.+)$/.exec(a); return m ? `${esc(m[1])}<small>${esc(m[2])}</small>` : a ? esc(a) : bi("ASM নেই", "No ASM"); }, amt = n => `<span title="${tk(n)}">${n < 0 ? "−" : ""}${barVal(Math.abs(n)) || "0"}</span>`;
  const pc = o => { if (!(o.prev >= 1)) return `<span class="mut">—</span>`; const p = o.now / o.prev * 100, up = p > 100.004; return `<span class="dd-p ${up ? "up" : "dn"}"><b class="num">${p.toFixed(2)}%</b><i aria-hidden="true"><u style="width:${Math.max(0, Math.min(100, p / 1.5))}%"></u></i></span>`; };
  const cell = (o, n) => `<th scope="row">${n}</th><td class="r num">${amt(o.del)}</td><td class="r num">${amt(o.col)}<small>${o.pcol >= 1 ? bi("গত মাসের ", "") + (o.col / o.pcol * 100).toFixed(2) + "%" + bi("", " of last") : "&nbsp;"}</small></td><td class="r num"><b>${amt(o.now)}</b><small>${bi("আগে ", "was ")}${amt(o.prev)}</small></td><td class="r">${pc(o)}</td>`;
  const ab = $("#dd-asm", v), an = D.asms.length;
  ab.innerHTML = an ? `<table class="dd-t${an >= DD_N ? " full" : ""}"><thead><tr><th>ASM</th><th class="r">${N[0]}</th><th class="r">${N[1]}</th><th class="r">Closing</th><th class="r">${bi("গত মাসের Closing-এর %", "% of last closing")}</th></tr></thead><tbody>${D.asms.map((o, i) => `<tr${i >= DD_N ? ` class="x"` : ""}>${cell(o, nm(o.asm))}</tr>`).join("")}${an > DD_N ? `<tr class="dd-mr"><td colspan="5"><button type="button" class="btn sm dd-more" aria-expanded="false">${bi(`আরও ${an - DD_N}টি দেখুন`, `Show ${an - DD_N} more`)}</button></td></tr>` : ""}</tbody><tfoot><tr>${cell(tot, bi("মোট", "Total"))}</tr></tfoot></table><p class="mut xs dd-n">${bi(`Closing = মার্কেটে মোট বাকি। ১০০%-এর বেশি মানে ${dmy(D.pe)}-এর চেয়ে বাকি বেড়েছে।`, `Closing = total dues in the market. Over 100% means dues grew since ${dmy(D.pe)}.`)}</p>` : `<div class="empty">${bi("এখনো কোনো হিসাব নেই", "No figures yet")}</div>`;
  ddMore(ab, DD_N, an);

  const pb = $("#dd-pend", v), pn = D.pend.length; $("#dd-pn", v).textContent = pn;
  pb.innerHTML = pn ? `<ul class="dd-l${pn >= DD_N ? " full" : ""}">${D.pend.map(({ o, days }, i) => `<li${i >= DD_N ? ` class="x"` : ""}><span><b>${esc(ivPname(o))}</b><small>${[ivParty(o.party_id)?.asm || o.asm, dmy(o.date), o.status === "today" ? bi("আজ যাবে", "Going today") : ""].filter(Boolean).map(esc).join(" · ")}</small></span><span class="r"><b class="num">৳ ${money0(o.value)}</b><small>${ivQ(o.total_qty)} ctn · <em class="${days > 7 ? "rd" : ""}">${bi(`${days} দিন`, `${days} d`)}</em></small></span></li>`).join("")}</ul>${pn > DD_N ? `<button type="button" class="btn sm dd-more" aria-expanded="false">${bi(`আরও ${pn - DD_N}টি দেখুন`, `Show ${pn - DD_N} more`)}</button>` : ""}<p class="dd-sum"><span>${bi("মোট", "Total")}</span><span class="r"><b class="num">৳ ${money0(pv)}</b><small>${ivQ(ivSum(D.pend, x => x.o.total_qty))} ctn</small></span></p><p class="mut xs dd-n">${bi("লাল দিন মানে ৭ দিনের বেশি অপেক্ষায়।", "Days in red mean waiting for more than 7 days.")}</p>` : `<div class="empty">${bi("কোনো ডেলিভারি বাকি নেই", "Nothing is waiting for delivery")}</div>`;
  ddMore(pb, DD_N, pn);
}
async function dashDist(v, t, ins) {
  try { const D = await ddLoad(t); if ($("#dd-ch", v)) ddDraw(v, D, ins); }
  catch (e) {
    if (!$("#dd-ch", v)) return; const m = isNetErr(e) ? bi("ইন্টারনেট নেই", "No internet") : bi("Distribution-এর তথ্য আনা যায়নি", "Could not load the Distribution figures");
    ["#dd-ch", "#dd-asm", "#dd-pend"].forEach(s => { $(s, v).innerHTML = `<div class="mut sm" style="padding:14px 0">${m}</div>`; }); $("#dd-pn", v).textContent = "—";
    ["del", "col", "pdl", "due"].forEach(id => dkSet(v, id, { 1: bi("লোড হয়নি", "Not loaded") })); ["del", "col", "est"].forEach(id => dhPut(v, id, "—", m));
  }
}

/* ---------- Action & system, one compact card ---------- */
function dashAct(att, admin) {
  return `<div class="card d-act" id="d-att"><div class="ch ch-in"><h3>${admin ? bi("কাজ ও সিস্টেম", "Action & system") : bi("কাজ বাকি", "Action Center")}</h3><span class="tag ${att.length ? "t-due" : ""}">${att.length}</span>${admin ? `<div class="sp"></div><a class="sm" href="#/tallydash">${bi("বিস্তারিত →", "Details →")}</a>` : ""}</div>
    ${att.length ? `<div class="attl">${att.join("")}</div>` : `<p class="d-ok">${ico("check")} ${bi("কোনো কাজ বাকি নেই", "Nothing is pending")}</p>`}${admin ? `<div id="d-sys-b"><div class="skel" style="height:72px"></div></div>` : ""}</div>`;
}
/* one line for the backup, one for the Tally Bridge; only a company that is late or failed is named, the rest open on demand */
function dashSys(el, b, h) {
  const hrs = at => at ? (Date.now() - new Date(at)) / 36e5 : Infinity, lvl = (x, fail) => fail || x >= 72 ? "bad" : x >= 26 ? "warn" : "ok";
  const row = (k, name, sub, tip) => `<div class="sysh-r ${k}"${tip ? ` title="${esc(tip)}"` : ""}><i aria-hidden="true"></i><b>${esc(name)}</b><span>${sub}</span></div>`;
  const cos = tallyShown(h?.companies).map(c => ({ n: tco(c.company), x: hrs(c.last_ok_at), fail: c.last_run_ok === false, at: c.last_ok_at, err: c.last_error })).sort((a, z) => z.x - a.x);
  const co = c => row(lvl(c.x, c.fail), c.n, c.fail ? bi("শেষ sync ব্যর্থ", "Last sync failed") : c.at ? relTime(c.at) : bi("কখনো না", "Never"), c.fail ? c.err : ""), late = cos.filter(c => lvl(c.x, c.fail) !== "ok");
  el.innerHTML = `<div class="sysh">${row(lvl(hrs(b?.at)), "Backup", b ? relTime(b.at) : bi("এখনো হয়নি", "None yet"))}
    ${row(!h ? "warn" : late.some(c => lvl(c.x, c.fail) === "bad") ? "bad" : late.length ? "warn" : "ok", "Tally Bridge", h ? bi(`${cos.length - late.length}/${cos.length} company আপ-টু-ডেট`, `${cos.length - late.length}/${cos.length} companies up to date`) : bi("তথ্য পাওয়া যায়নি", "Not available"))}
    ${late.map(co).join("")}${cos.length > late.length ? `<details class="d-cos"><summary>${bi("সব company দেখুন", "Show every company")}</summary>${cos.filter(c => !late.includes(c)).map(co).join("")}</details>` : ""}</div>`;
}
