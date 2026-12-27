/* Built from ruhulaminrevens/RAR-AI integrations/bot. Edit it there. */
"use strict";
(() => {
  const NC = s => String(s ?? "").normalize("NFC");
  const rx = s => new RegExp(NC(s), "i");
  const DIG = "০১২৩৪৫৬৭৮৯";
  const clean = s => NC(s).toLowerCase().replace(/[০-৯]/g, d => DIG.indexOf(d)).replace(/[।,?!"'“”‘’()]|\.(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  const isBn = s => /[\u0980-\u09F1\u09F4-\u09FF]/.test(s);
  const tk = n => "৳\u00A0" + money0(n);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
    set(area, k, v) { try { window[area].setItem(k, JSON.stringify(v)); } catch { } }
  };

  const X = window.RARBOT_TALK, norm = s => X ? X.norm(s) : s;
  let wide = false, lastQ = "";           
  const cut = n => wide ? 200 : n;
  let lg = "bn", topic = null;               // language of the current answer; subject of the last one ("and yesterday?")
  const T = (bn, en) => lg === "en" ? en : bn;
  const reply = v => v ? store.set("localStorage", "nabiad_bot_reply_" + uid, v) : store.get("localStorage", "nabiad_bot_reply_" + uid) === "en" ? "en" : "bn";
  const EN = "(?:english|ইংরেজি|ইংরেজী|ইংলিশ)", BN = "(?:bangla|বাংলা)", SAY = "বল|উত্তর|কথা|bol|kotha|answer|reply|speak|talk|tell";
  function tongue(q) {
    const is = p => rx(p).test(q), say = is(SAY), no = l => is(`${l}\\S*( \\S+){0,2} (না|নয়|na)( |$)|(don t|dont|not|no|stop) ([a-z]+ ){0,3}${l}`);
    const yes = l => !no(l) && (is(`^((only|full|in|শুধু) )?${l}(তে|য়|ে|y)?( (please|plz|only))?$`) || say && is(`(in|to|only|speak) ${l}|${l}[- ]?(এ|তে|ে|য়|e|te|y|ay)( |$)`)), e = yes(EN), b = yes(BN);
    if (is("মনে করি|mone kor|remind") || !say && !e && !b || !is(EN + "|" + BN)) return null;
    return is("mix|মিশ") ? "bn" : e !== b ? e ? "en" : "bn" : no(EN) ? "bn" : no(BN) ? "en" : null;
  }
  const more = q => q.split(" ").filter(w => !rx(`${EN}|${BN}|^(${SAY})|^(এ|তে|e|te|এখন|থেকে|এরপর|সব|সবসময়|সাথে|আর|আমা(র|কে)|তুমি|আপনি|শুধু|দা?[িে]?(ও|ন|বে|বেন)|কর(ো|ুন)?|না|নয়|ekhon|theke|sob|amar|sathe|dao|din|koro|na|in|to|only|please|now|on|from|me|with|always|can|you|don|t|do|not|mix|মিশিয়ে)$`).test(w)).length > 1;
  const MON = [["জানু", "jan"], ["ফেব্রু", "feb"], ["মার্চ", "mar"], ["এপ্রিল", "apr"], ["মে", "may"], ["জুন", "jun"], ["জুলাই", "jul"], ["আগস্ট|আগষ্ট", "aug"], ["সেপ্টে", "sep"], ["অক্টো", "oct"], ["নভে", "nov"], ["ডিসে", "dec"]];
  const NUMW = { "এক": 1, "একটা": 1, "দুই": 2, "দুটো": 2, "দুইটা": 2, "তিন": 3, "তিনটা": 3, "চার": 4, "চারটা": 4, "পাঁচ": 5, "পাঁচটা": 5, "ছয়": 6, "ছয়টা": 6, "সাত": 7, "সাতটা": 7, "আট": 8, "আটটা": 8, "নয়": 9, "নয়টা": 9, "দশ": 10, "দশটা": 10, "এগারো": 11, "এগারোটা": 11, "বারো": 12, "বারোটা": 12 };
  const NUMS = Object.fromEntries(Object.entries(NUMW).map(([k, v]) => [NC(k), v]));
  const has = (q, ...w) => { const ws = q.split(" "); return w.some(x => ws.includes(NC(x))); };

  function when(q, future) {
    const t = today(), one = (d, label) => ({ from: d, to: d, label });
    let m = q.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
    const real = (y, mo, d) => { const s = `${y}-${pad(mo)}-${pad(d)}`; return iso(new Date(s + "T00:00:00")) === s ? s : null; };
    if (m) { const d = real(m[3].length === 2 ? "20" + m[3] : m[3], m[2], m[1]); if (d) return one(d, dmy(d)); }
    for (let i = 0; i < 12; i++) {
      m = q.match(new RegExp(NC(`(\\d{1,2})(?:ই|লা|রা|ঠা|শে|st|nd|rd|th)? (?:${MON[i][0]}|${MON[i][1]})`))) || q.match(new RegExp(`\\b${MON[i][1]}[a-z]* (\\d{1,2})\\b`));
      if (!m) continue;
      let y = +t.slice(0, 4), d = real(y, i + 1, m[1]);
      if (d && !future && d > t) d = real(--y, i + 1, m[1]);
      if (d && future && d < t) d = real(++y, i + 1, m[1]);
      if (d) return one(d, dmy(d));
    }
    if (!future) for (let i = 0; i < 12; i++) {
      const bn = i === 4 ? "মে(র|তে)?( |$)" : MON[i][0], en = "jan(uary)? feb(ruary)? mar(ch)? apr(il)? (in_)may|may(?=_(month|মাস|20)) june? july? aug(ust)? sept?(ember)? oct(ober)? nov(ember)? dec(ember)?".split(" ")[i].replace(/_/g, " ");
      if (!new RegExp(NC(`(^| )(?:${bn}|(?:${en})(?= |$))`)).test(q)) continue;
      let y = +(q.match(/\b20\d\d\b/) || [t.slice(0, 4)])[0]; if (!/\b20\d\d\b/.test(q) && `${y}-${pad(i + 1)}-01` > t) y--;
      const from = `${y}-${pad(i + 1)}-01`, end = iso(new Date(y, i + 1, 0)), name = new Date(y, i, 1).toLocaleDateString(lg === "en" ? "en-GB" : "bn-BD", { month: "long" });
      return { from, to: end < t ? end : t, label: T(`${name} ${y}-এ`, `in ${name} ${y}`) };
    }
    if (rx("আজ|\\btoday\\b|\\baj(ker?)?\\b").test(q)) return one(t, T("আজ", "today"));
    if (rx("গতকাল|\\byesterday\\b|\\bgotokal\\b").test(q) || (!future && has(q, "কাল", "কালকে", "কালকের"))) return one(addDays(t, -1), T("গতকাল", "yesterday"));
    if (rx("সপ্তাহ|\\bweek\\b|7 (দিন|days?)").test(q)) return { from: addDays(t, -6), to: t, label: T("গত ৭ দিনে", "the last 7 days") };
    if (rx("(গত|আগের) মাস|last month").test(q)) { const e = addDays(t.slice(0, 7) + "-01", -1); return { from: e.slice(0, 7) + "-01", to: e, label: T("গত মাসে", "last month") }; }
    if (rx("মাস|\\bmonth\\b").test(q)) return { from: t.slice(0, 7) + "-01", to: t, label: T("এই মাসে", "this month") };
    return null;
  }

  const BANKS = [["ডাচ|\\bdutch|\\bdbbl", "DBBL"], ["ইসলামী ব্যাংক|ইসলামি ব্যাংক|\\bislami|\\bibbl", "IBBL"], ["ব্র্যাক|ব্রাক|\\bbrac", "BRAC"], ["সিটি|\\bcity", "CITY"], ["পূবালী|পুবালী|\\bpubali|\\bpbl", "PBL"], ["সোনালী|\\bsonali", "SONALI"], ["জনতা|\\bjanata", "JANATA"], ["অগ্রণী|\\bagrani", "AGRANI"], ["ইস্টার্ন|\\bebl", "EBL"], ["প্রাইম|\\bprime", "PRIME"], ["ট্রাস্ট|\\btrust", "TRUST"], ["উত্তরা|\\buttara", "UTTARA"]];
  async function aBank(q) {
    const w = when(q), d = w ? w.to : S.lastBal;
    if (!d) return { t: T("এখনো কোনো ব্যাংক ক্লোজিং সেভ করা নেই।", "No bank closing is saved yet.") };
    const map = await balancesOn(d), link = page("crep", "reports");
    if (!Object.keys(map).length) return { t: T(`${dmy(d)} তারিখে কোনো ব্যাংক ক্লোজিং সেভ করা নেই। শেষ ক্লোজিং ${dmy(S.lastBal)}।`, `No bank closing is saved for ${dmy(d)}. The last one is ${dmy(S.lastBal)}.`), link };
    let rows = S.accounts.filter(a => map[a.code]);
    const code = rows.filter(a => q.replace(/[\s-]/g, "").includes(a.code.toLowerCase().replace(/[\s-]/g, "")));
    const alias = BANKS.find(([p]) => rx(p).test(q)), named = alias && rows.filter(a => String(a.bank).toUpperCase().startsWith(alias[1]) || a.code.toUpperCase().startsWith(alias[1]));
    const holder = rows.filter(a => { const h = clean(a.holder); return h.length > 3 && q.includes(h); });
    let label = T("সব অ্যাকাউন্ট মিলিয়ে", "All accounts together");
    if (code.length) rows = code; else if (alias) { if (!named.length) return { t: T(`${alias[1]} নামে কোনো অ্যাকাউন্টের ব্যালেন্স পাইনি।`, `I found no ${alias[1]} account balance.`), link }; rows = named; } else if (holder.length) rows = holder;
    const picked = !!(code.length || alias || holder.length);
    if (picked) label = code.length || holder.length ? rows[0].holder : alias[1];
    const sum = rows.reduce((s, a) => s + (map[a.code].total || 0), 0), block = rows.reduce((s, a) => s + (map[a.code].block || 0), 0);
    let t = T(`${dmy(d)} তারিখের ক্লোজিং অনুযায়ী ${label} ব্যালেন্স ${tk(sum)}।`, `${label} at the ${dmy(d)} closing: ${tk(sum)}.`);
    if (!w && d < addDays(today(), -1)) t += T(" এর পরের কোনো ক্লোজিং সেভ করা নেই, তাই এটা আজকের ব্যালেন্স নয়।", " No later closing is saved, so this is not today's balance.");
    if (block) t += T(` এর মধ্যে ব্লক ${tk(block)}।`, ` Of this, ${tk(block)} is blocked.`);
    if (!picked) {
      const prev = await API.prevBalances(d);
      if (prev.date) { const df = sum - rows.reduce((s, a) => s + (prev.map[a.code]?.total || 0), 0); t += T(` আগের ক্লোজিং (${dmy(prev.date)}) থেকে ${tk(Math.abs(df))} ${df < 0 ? "কম" : "বেশি"}।`, ` That is ${tk(Math.abs(df))} ${df < 0 ? "less" : "more"} than the closing before it (${dmy(prev.date)}).`); }
    }
    if (rows.length > 1) t += "\n" + [...rows].sort((a, b) => map[b.code].total - map[a.code].total).slice(0, cut(4)).map(a => `${a.code}: ${tk(map[a.code].total)}`).join("\n") + (rows.length > cut(4) ? T(`\nআরও ${rows.length - 4}টা অ্যাকাউন্ট আছে।`, `\nand ${rows.length - 4} more accounts.`) : "");
    return { t, src: T(`ব্যাংক ক্লোজিং ${dmy(d)}`, `Bank closing ${dmy(d)}`), link };
  }

  async function aCash(q) {
    const link = page("cashchk", "cashsum"), t0 = today(), last = [S.lastBook, S.lastCash].filter(Boolean).sort().pop();
    if (!link) return { t: T("Cash-এর হিসাব দেখার অনুমতি আপনার নেই।", "You do not have access to the cash figures.") };
    if (!last) return { t: T("এখনো কোনো দিনের Cash খাতা ফাইনাল করা নেই।", "No Cash Book day has been closed yet."), link };
    const w = when(q) || { from: last.slice(0, 7) + "-01", to: t0, label: "" }, asks = rx("pending|পেন্ডিং|বাকি|\\bbaki|ভুল|\\bdiff|পার্থক্য|অমিল|মিল|গরমিল|কম|বেশি|\\bshort|\\bmismatch|\\bwrong|\\bmissing").test(q);
    const [old, books] = await Promise.all([API.cashRange(w.from, w.to), API.cbRange(w.from, w.to)]), by = new Map(old.map(r => [r.date, r])); books.forEach(b => by.set(b.date, { ...b, book: true }));
    const days = [...by.values()].sort((a, b) => a.date.localeCompare(b.date)), num = n => n == null ? null : Number(n), src = `Cash ${w.from === w.to ? dmy(w.from) : dmy(w.from) + " – " + dmy(w.to)}`;
    if (!asks && days.length) {
      const d = days[days.length - 1], c = num(d.cash_in_hand);
      return { t: (c == null ? T(`${dmy(d.date)} তারিখের Cash খাতায় গোনা নগদ লেখা নেই।`, `The Cash Book for ${dmy(d.date)} has no counted cash.`) : T(`${dmy(d.date)} তারিখে গোনা নগদ ${tk(c)}।`, `Counted cash on ${dmy(d.date)}: ${tk(c)}.`)) + (d.date === last && last < addDays(t0, -1) ? T(" এর পরের কোনো Cash খাতা নেই, তাই এটা আজকের নগদ নয়।", " There is no later Cash Book, so this is not today's cash.") : ""), src, link };
    }
    const bad = [], empty = [], draft = [], none = [];
    for (const d of days) {
      if (d.status !== "final") draft.push(d.date);
      const items = d.book ? cbGroup(d).items : cashItems(d.items), tot = cashTotals(items), c = num(d.cash_in_hand);
      if (!Object.keys(items).length) { empty.push(d.date); continue; }
      if (c == null) continue;
      const diff = Math.round((c - (Number(d.opening_cash) + tot.r - tot.p + (+items.bank_in?.a || 0) - (+items.bank_out?.a || 0))) * 100) / 100; if (diff) bad.push([d.date, diff]);
    }
    for (let d = w.from; d <= w.to && d < t0; d = addDays(d, 1)) if (!isFri(d) && !by.has(d)) none.push(d);
    const spans = l => { const o = []; l.forEach(d => { const p = o[o.length - 1]; let n = p && addDays(p[1], 1); if (n && isFri(n) && n !== d) n = addDays(n, 1); p && n === d ? p[1] = d : o.push([d, d]); }); return o.map(([a, b]) => a === b ? dmy(a) : T(`${dmy(a)} থেকে ${dmy(b)}`, `${dmy(a)} to ${dmy(b)}`)).join(", "); };
    const out = [];
    if (none.length) out.push(T(`Cash খাতা নেই ${none.length} দিনের (শুক্রবার বাদে): ${spans(none)}।`, `No Cash Book for ${none.length} day${none.length > 1 ? "s" : ""} (Fridays left out): ${spans(none)}.`));
    if (draft.length) out.push(T(`ফাইনাল করা বাকি: ${spans(draft)}।`, `Not closed yet: ${spans(draft)}.`));
    if (bad.length) out.push(T(`গোনা নগদ হিসাবের সাথে মেলেনি ${bad.length} দিন:`, `Counted cash differs on ${bad.length} day${bad.length > 1 ? "s" : ""}:`) + "\n" + bad.slice(0, 15).map(([d, n]) => `• ${dmy(d)}: ${tk(Math.abs(n))} ${n < 0 ? T("কম", "short") : T("বেশি", "over")}`).join("\n") + (bad.length > 15 ? T(`\nআরও ${bad.length - 15} দিন আছে।`, `\nand ${bad.length - 15} more.`) : ""));
    if (empty.length) out.push(T(`খাতায় জমা-খরচের কোনো লাইন নেই, তাই মেলানো যায়নি: ${spans(empty)}।`, `No receipt or payment lines, so these cannot be checked: ${spans(empty)}.`));
    if (!out.length) out.push(T("সব Cash খাতা করা আছে, নগদও মিলেছে।", "Every Cash Book is done and the cash matches."));
    if (w.to < t0 && workGap(last, t0) > 0) out.push(T(`শেষ Cash খাতা ${dmy(last)}, আজ পর্যন্ত ${workGap(last, t0)} কর্মদিবস বাকি।`, `The last Cash Book is ${dmy(last)}; ${workGap(last, t0)} working days are pending up to today.`));
    return { t: (w.label ? T(`${w.label} Cash-এর অবস্থা:`, `Cash ${w.label}:`) + "\n" : "") + out.join("\n"), src, link };
  }

  async function aDeposit(q) {
    const w = when(q) || shownDay() || { from: today(), to: today(), label: T("আজ", "today") }, link = page("dsum", "dcol"), src = T("কালেকশন", "Collections") + ` ${w.from === w.to ? dmy(w.from) : dmy(w.from) + " – " + dmy(w.to)}`;
    let rows = (await API.dcolRange(w.from, w.to)).filter(r => r.status === "approved" || r.status === "pending"); if (mineOnly(q)) rows = rows.filter(isMine);
    const flat = q.replace(/[\s-]/g, ""), one = rows.filter(r => r.account && flat.includes(r.account.toLowerCase().replace(/[\s-]/g, ""))), alias = BANKS.find(([p]) => rx(p).test(q));
    if (one.length) rows = one; else if (alias) rows = rows.filter(r => { const a = S.accounts.find(x => x.code === r.account); return [r.account, a?.bank].some(s => String(s || "").toUpperCase().startsWith(alias[1])); });
    const name = alias && !one.length ? alias[1] + ": " : "";
    if (!rows.length) return { t: name + T(`${w.label} কালেকশনের কোনো টাকা জমা নেই।`, `no collection money deposited ${w.label}.`), src, link };
    const by = {}; rows.forEach(r => { const x = by[r.account || T("অ্যাকাউন্ট লেখা নেই", "No account given")] ||= { s: 0, n: 0 }; x.s += r.amount; x.n++; });
    const list = Object.entries(by).sort((a, b) => b[1].s - a[1].s), pe = rows.filter(r => r.status === "pending");
    let t = name + T(`${w.label} কালেকশনের জমা ${tk(sumAmt(rows))} (${rows.length}টা)।`, `collection deposits ${w.label}: ${tk(sumAmt(rows))} (${rows.length}).`);
    if (pe.length) t += T(` এর মধ্যে Approve বাকি ${tk(sumAmt(pe))}।`, ` Of this, ${tk(sumAmt(pe))} waits for approval.`);
    return { t: t + "\n" + list.slice(0, cut(12)).map(([a, x]) => `${a}: ${tk(x.s)} (${x.n}${T("টা", "")})`).join("\n") + (list.length > cut(12) ? T(`\nআরও ${list.length - 12}টা অ্যাকাউন্ট আছে।`, `\nand ${list.length - 12} more accounts.`) : ""), src, link };
  }
  function shownDay() { const d = CUR === "dcol" && document.querySelector("#view input[type=date]")?.value; return d && /^\d{4}-\d\d-\d\d$/.test(d) ? { from: d, to: d, label: d === today() ? T("আজ", "today") : dmy(d) } : null; }

  const isMine = r => (r.uid || r.user_id) ? (r.uid || r.user_id) === S.me.id : (r.by || r.entered_by) === S.me.name;
  const mineOnly = q => S.me.role === "staff" && rx("আমার|\\bmy\\b|\\bamar\\b").test(q);

  const CST = [["Pending", "বাকি|পেন্ডিং|পেনডিং|\\bpending|\\bbaki"], ["Cleared", "ক্লিয়ার|পাস|\\bclear"], ["Bounced", "বাউন্স|\\bbounce"], ["Stopped", "স্টপ|\\bstop"], ["Cancelled", "বাতিল|\\bcancel"]];
  function aCheque(q) {
    const link = page("cheques"), src = T("চেক রেজিস্টার", "Cheque register"), row = c => `${c.code} · ${c.no}: ${tk(c.amount)}, ${dmy(c.date)}, ${c.status}`;
    const no = (q.match(/\b\d{4,}\b/) || [])[0];
    if (no) { const f = S.cheques.filter(c => String(c.no).replace(/^0+/, "") === no.replace(/^0+/, "")); return f.length ? { t: f.slice(0, 4).map(row).join("\n"), src, link } : { t: T(`${no} নম্বরের কোনো চেক পাইনি।`, `I found no cheque numbered ${no}.`), link }; }
    const w = when(q), st = (CST.find(([, p]) => rx(p).test(q)) || [])[0];
    const my = mineOnly(q);
    let list = S.cheques.filter(c => (!my || isMine(c)) && (!w || (c.date >= w.from && c.date <= w.to)) && (st ? c.status === st : w ? isLive(c) : c.status === "Pending"));
    const name = (my ? T("আপনার এন্ট্রি করা ", "of your ") : "") + (st || (w ? T("চালু", "live") : "Pending")), at = w ? w.label + " " : "";
    if (!list.length) return { t: T(`${at}কোনো ${name} চেক নেই।`, `No ${name} cheques${w ? " " + w.label : ""}.`), src, link };
    let t = T(`${at}${name} চেক ${list.length}টা, মোট ${tk(sumAmt(list))}।`, `${list.length} ${name} cheque${list.length > 1 ? "s" : ""}${w ? " " + w.label : ""}, ${tk(sumAmt(list))} in total.`);
    const old = list.filter(c => pendingOld().includes(c)).length;
    if (old) t += T(` এর মধ্যে ${old}টা পুরনো, ${CFG.PENDING_ALERT_DAYS ?? 3} দিনের বেশি হয়ে গেছে।`, ` ${old} of them ${old > 1 ? "are" : "is"} more than ${CFG.PENDING_ALERT_DAYS ?? 3} days old.`);
    list = [...list].sort((a, b) => a.date.localeCompare(b.date));
    return { t: t + "\n" + list.slice(0, cut(4)).map(row).join("\n") + (list.length > cut(4) ? T(`\nআরও ${list.length - 4}টা আছে।`, `\nand ${list.length - 4} more.`) : ""), src, link };
  }

  async function aCollection(q) {
    const w = when(q) || shownDay() || { from: today(), to: today(), label: T("আজ", "today") }, link = page("dsum", "dcol");
    let rows = await API.dcolRange(w.from, w.to); const my = mineOnly(q); if (my) rows = rows.filter(isMine);
    const src = T("কালেকশন", "Collections") + ` ${w.from === w.to ? dmy(w.from) : dmy(w.from) + " – " + dmy(w.to)}`;
    const party = [...new Set(rows.map(r => r.party))].find(p => { const n = clean(p); return n.length > 3 && q.includes(n); });
    if (party) rows = rows.filter(r => r.party === party);
    const of = s => rows.filter(r => r.status === s), ok = of("approved"), pe = of("pending"), who = (my ? T("আপনার এন্ট্রি: ", "Your entries: ") : "") + (party ? party + ": " : "");
    if (!ok.length && !pe.length) return { t: who + (w.from === today() ? T("আজ এখনো কোনো কালেকশন এন্ট্রি হয়নি।", "no collection entered yet today.") : T(`${w.label} কোনো কালেকশন নেই।`, `no collection ${w.label}.`)), src, link };
    let t = who + T(`${w.label} Approved কালেকশন ${tk(sumAmt(ok))} (${ok.length}টা)।`, `approved collection ${w.label} is ${tk(sumAmt(ok))} (${ok.length}).`);
    if (pe.length) t += T(` Approve বাকি ${pe.length}টা, মোট ${tk(sumAmt(pe))}।`, ` ${pe.length} still wait for approval, ${tk(sumAmt(pe))} in total.`);
    if (!party) {
      const by = {}; ok.forEach(r => by[r.party] = (by[r.party] || 0) + r.amount);
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, cut(3)); if (top.length > 1) t += "\n" + top.map(([p, n]) => `${p}: ${tk(n)}`).join("\n");
    }
    return { t, src, link };
  }

  const at = d => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  function aReminders() {
    const l = (S.reminders || []).filter(r => !r.done).sort((a, b) => remDue(a) - remDue(b)), due = dueList().length, link = page("rem"), src = T("রিমাইন্ডার", "Reminders");
    if (!l.length) return { t: T("কোনো রিমাইন্ডার বাকি নেই।", "No open reminders."), src, link };
    return { t: T(`${l.length}টা রিমাইন্ডার আছে${due ? `, ${due}টার সময় হয়ে গেছে` : ""}।`, `${l.length} open reminder${l.length > 1 ? "s" : ""}${due ? `, ${due} due now` : ""}.`) + "\n" + l.slice(0, cut(5)).map(r => `${at(remDue(r))}: ${r.title}`).join("\n"), src, link };
  }

  const eng = s => { const was = LANG; try { LANG = "en"; return tr(s); } finally { LANG = was; } };
  function alerts() { const was = LANG; try { LANG = lg; return sysAlerts().map(a => lg === "en" ? tr(a.t) : a.t); } finally { LANG = was; } }
  function aTodo() {
    const later = (S.reminders || []).filter(r => !r.done && remDue(r) > new Date() && iso(new Date(remDue(r))) === today()).sort((a, b) => remDue(a) - remDue(b));
    const o = [...dueList().map(r => r.title), ...later.map(r => `${at(remDue(r)).split(", ").pop()}: ${r.title}`), ...alerts()];
    return { t: o.length ? T("আজকের todo list:", "Today's to-do list:") + "\n" + o.slice(0, 10).map((x, i) => `${i + 1}. ${x}`).join("\n") : T("আজকের জন্য কোনো কাজ বাকি নেই।", "Nothing left to do today."), src: T("সতর্কতা ও রিমাইন্ডার", "Alerts and reminders"), link: page("rem") };
  }
  function aAttention() {
    const o = [...dueList().map(r => r.title), ...alerts()];
    return { mood: o.length ? "worried" : "cool", t: o.length ? T("এগুলো দেখা দরকার:", "These need attention:") + "\n" + o.slice(0, cut(6)).map(x => "• " + x).join("\n") : T("জরুরি কিছু নেই, সব ঠিক আছে।", "Nothing urgent. All good."), src: T("সতর্কতা ও রিমাইন্ডার", "Alerts and reminders"), link: page("rem") };
  }

  const ROLE = { admin: ["অ্যাডমিন", "Admin"], boss: ["বস", "Boss"], staff: ["স্টাফ", "Staff"] };
  const roleName = () => T(...(ROLE[S.me.role] || [S.me.role, S.me.role]));
  async function aMine() {
    const t = today(), ch = S.cheques.filter(c => isMine(c) && String(c.at || "").length && iso(new Date(c.at)) === t), co = (await API.dcolRange(t, t)).filter(isMine), o = [...dueList().map(r => r.title), ...alerts()];
    const done = [ch.length && T(`চেক ${ch.length}টা (${tk(sumAmt(ch))})`, `${ch.length} cheque${ch.length > 1 ? "s" : ""} (${tk(sumAmt(ch))})`), co.length && T(`কালেকশন ${co.length}টা (${tk(sumAmt(co))})`, `${co.length} collection${co.length > 1 ? "s" : ""} (${tk(sumAmt(co))})`)].filter(Boolean);
    return { t: (done.length ? T("আজ আপনার এন্ট্রি: ", "Your entries today: ") + done.join(", ") + T("।", ".") : T("আজ আপনার নামে কোনো চেক বা কালেকশন এন্ট্রি নেই।", "You have no cheque or collection entries today.")) + "\n" + (o.length ? T("এগুলো বাকি:", "Still to do:") + "\n" + o.slice(0, 5).map(x => "• " + x).join("\n") : T("আর কোনো কাজ বাকি দেখছি না।", "I see nothing else left to do.")), src: T("আজকের এন্ট্রি ও সতর্কতা", "Today's entries and alerts"), link: page("rem") };
  }
  const daypart = () => { const h = new Date().getHours(); return h < 5 ? T("হ্যালো", "Hello") : h < 12 ? T("শুভ সকাল", "Good morning") : h < 17 ? T("শুভ দুপুর", "Good afternoon") : h < 20 ? T("শুভ সন্ধ্যা", "Good evening") : T("হ্যালো", "Good evening"); };
  async function welcome(back) {
    lg = reply(); let t = `${daypart()}, ${S.me.name}! ` + (back ? T("আবার স্বাগতম। আগের কথাগুলো উপরে আছে, সেখান থেকেই চলুন।", "Welcome back. Our earlier chat is above, so we can go on from there.") : T("আমি আপনার নিজের assistant।", "I am your own assistant."));
    try {
      if (S.me.role === "staff") t += "\n" + (await aMine()).t;
      else {
        const y = addDays(today(), -1), two = await API.dcolRange(y, today()), rows = two.filter(r => r.date === today()), prev = two.filter(r => r.date === y && r.status === "approved"), ok = rows.filter(r => r.status === "approved"), wait = rows.filter(r => r.status === "pending"), pe = S.cheques.filter(c => c.status === "Pending"), o = [...dueList().map(r => r.title), ...alerts()], n = o.length;
        t += "\n" + (rows.length ? "" : T(`আজ এখনো কোনো কালেকশন এন্ট্রি হয়নি, গতকাল Approved ছিল ${tk(sumAmt(prev))}। `, `No collection entered yet today; approved yesterday: ${tk(sumAmt(prev))}. `)) + T(`${rows.length ? `আজ Approved কালেকশন ${tk(sumAmt(ok))}` : ""}${wait.length ? `, Approve বাকি ${wait.length}টা` : ""}${rows.length ? "। " : ""}Pending চেক ${pe.length}টা।`, `${rows.length ? `Approved collection today: ${tk(sumAmt(ok))}` : ""}${wait.length ? `, ${wait.length} waiting for approval` : ""}${rows.length ? ". " : ""}Pending cheques: ${pe.length}.`) + (n ? T(` ${n}টা বিষয় দেখা দরকার:`, ` ${n} thing${n > 1 ? "s need" : " needs"} a look:`) + "\n" + o.slice(0, 3).map(x => "• " + x).join("\n") + (n > 3 ? T(`\nআরও ${n - 3}টা আছে।`, `\nand ${n - 3} more.`) : "") : "");
      }
    } catch (e) { console.warn("rarbot brief", e); }
    return t;
  }

  function parseReminder(raw) {
    const q = clean(raw), now = new Date(); let day = null, h = null, mi = 0, m, exact = null;
    const words = q.split(" ").map(w => { const b = w.replace(rx("(য়|র)$"), ""), n = NUMS[w] ?? NUMS[b]; return n === undefined || w === NC("একটা") ? w : b.endsWith(NC("টা")) ? n + NC(" টা") : String(n); }).join(" ");
    if ((m = words.match(rx("(\\d+) ?(?:টা )?(মিনিট|minutes?|mins?|ঘণ্টা|ঘন্টা|hours?|দিন|days?) ?(পরে|পর|later)"))) || (m = words.match(/\bin (\d+) (minutes?|mins?|hours?|days?)/))) {
      const n = Math.min(+m[1], 1000), d = new Date(now);
      if (rx("^(দিন|day)").test(m[2])) day = addDays(today(), n); else { rx("^(মিনিট|min)").test(m[2]) ? d.setMinutes(d.getMinutes() + n) : d.setHours(d.getHours() + n); exact = d; }
    } else if (rx("পরশু").test(q)) day = addDays(today(), 2);
    else if (rx("আগামীকাল|\\btomorrow\\b|\\bagamikal\\b").test(q) || has(q, "কাল", "কালকে", "kal", "kalke")) day = addDays(today(), 1);
    else { const w = when(q, true); if (w && w.from === w.to && w.from >= today()) day = w.from; }
    const part = [["ভোর|সকাল|\\bsokal|\\bmorning|\\d ?am\\b", 0], ["দুপুর|\\bdupur|\\bnoon", 2], ["বিকেল|বিকাল|\\bbikel|\\bafternoon", 1], ["সন্ধ্যা|\\bevening", 1], ["রাত|\\brat\\b|\\bnight|\\d ?pm\\b", 1]].find(([p]) => rx(p).test(q));
    if ((m = words.match(rx("(\\d{1,2})(?::(\\d{2}))? ?(?:টা|ta\\b|am\\b|pm\\b|o'?clock)"))) || (m = words.match(/\bat (\d{1,2})(?::(\d{2}))?\b/)) || (m = words.match(/\b(\d{1,2}):(\d{2})\b/))) {
      h = +m[1]; mi = +(m[2] || 0);
      if (part ? part[1] === 1 && h < 12 : h < 8 && !m[2] && h > 0) h += 12; else if (part && part[1] === 2 && h < 6) h += 12; else if (part && part[1] === 0 && h === 12) h = 0;
      if (rx("রাত|night").test(q) && +m[1] === 12) h = 0;
      if (h > 23 || mi > 59) h = null;
    } else if (part) h = [9, 16, 13][part[1]] + (rx("সন্ধ্যা|evening").test(q) ? 2 : rx("রাত|night").test(q) ? 4 : 0);
    let due = exact;
    if (!due) { due = new Date((day || today()) + "T00:00:00"); due.setHours(h ?? 10, mi, 0, 0); if (h === null && day === today() && due <= now) { due = new Date(now); due.setHours(due.getHours() + 1); } if (due <= now && !day) due.setDate(due.getDate() + 1); }
    const W = "(?=$|[\\s,।.!?])", B = "(?:^|(?<=[\\s,।]))";
    const title = NC(raw).replace(rx("(করা|ওয়া|ানো)র\\s+কথা"), "$1 ").replace(rx("^\\s*(please\\s+)?(remind me|set a reminder|add a reminder)( to\\b| for\\b| about\\b)?"), " ")
      .replace(new RegExp(NC(`${B}(আমাকে|আমারে|একটা|একটি|দয়া করে|প্লিজ|please)${W}`), "gi"), " ")
      .replace(new RegExp(NC(`(কথা\\s+)?(মনে করিয়ে|মনে করায়ে|মনে করাবে|মনে করিও|স্মরণ করিয়ে)(\\s*(দিও|দেবেন|দিবেন|দেবে|দিবে|দিয়ো|দিন|দাও))?|(রিমাইন্ডার|reminder)(\\s*(দিও|দাও|দিন|সেট|set|লাগাও|রাখো|করো|কর|যোগ|বানাও|dao|dio|den))*|mone (koriye|korie) (dio|dao|den|diben)`), "gi"), " ")
      .replace(new RegExp(NC(`${B}(আগামীকাল|আজকে|আজ|কালকে|কাল|পরশু|tomorrow|today|agamikal|kalke|kal)${W}`), "gi"), " ")
      .replace(new RegExp(NC(`${B}(ভোর|সকাল|দুপুর|বিকেল|বিকাল|সন্ধ্যা|সন্ধ্যে|রাত|sokal|bikel|dupur)(ে|বেলা|বেলায়|e)?${W}|\\b(in the )?(morning|afternoon|evening)\\b`), "gi"), " ")
      .replace(new RegExp(NC(`${B}(at\\s+)?([\\d০-৯]{1,2}([:.][\\d০-৯]{2})?|${Object.keys(NUMW).join("|")})\\s*(টায়|টার|টা|য়|ta|tay|am|pm|o'?clock)${W}|\\bat\\s+\\d{1,2}(:\\d{2})?\\b`), "gi"), " ")
      .replace(new RegExp(NC(`${B}(in\\s+)?([\\d০-৯]+|${Object.keys(NUMW).join("|")})\\s*(মিনিট|ঘণ্টা|ঘন্টা|দিন|minutes?|mins?|hours?|days?)(\\s*(পরে|পর|later))?${W}`), "gi"), " ")
      .replace(/[।.!?]+\s*$/, "").replace(/\s+/g, " ").replace(/^[\s,:-]+|[\s,:-]+$/g, "").replace(rx("^(যে|to)\\s+|\\s+(যে|for|to)$"), "").trim().slice(0, 120);
    return { title, due: due.toISOString() };
  }

  const page = (...ks) => ks.find(k => allowed().includes(k)) || null;
  const pname = k => lg === "en" ? eng(ROUTES[k].t) : ROUTES[k].t;
  const NAV = [["rem", "রিমাইন্ডার|\\breminder"], ["dcol", "কালেকশন এন্ট্রি|collection entry"], ["drep", "কালেকশন রিপোর্ট|collection report"], ["dsum", "কালেকশন|\\bcollection"], ["closing", "ক্লোজিং|\\bclosing"], ["entry", "চেক পোস্টিং|চেক এন্ট্রি|cheque (posting|entry)"], ["books", "চেক বই|cheque book"], ["status", "চেক স্ট্যাটাস|cheque status"], ["cheques", "চেক|\\bcheque|\\bcheck"], ["crep", "ব্যাংক|\\bbank"], ["cashsum", "ক্যাশ সামারি|cash summary"], ["cash", "ক্যাশ|\\bcash"], ["accounts", "অ্যাকাউন্ট|একাউন্ট|\\baccounts?"], ["dparty", "পার্টি|\\bpart(y|ies)"], ["pl", "লাভ|\\bprofit"], ["settings", "সেটিং|\\bsetting"], ["dash", "ড্যাশবোর্ড|হোম|\\bdashboard|\\bhome"]];
  const TOPIC = { dash: "att", closing: "bank", crep: "bank", reports: "bank", accounts: "bank", entry: "chq", status: "chq", cheques: "chq", books: "chq", dcol: "col", dsum: "col", drep: "col", rem: "rem", cash: "cash", cashchk: "cash", cashsum: "cash", cashrep: "cash" };
  const RUN = { cash: aCash, dep: aDeposit, bank: aBank, chq: aCheque, col: aCollection, rem: aReminders, att: aAttention, todo: aTodo };
  const ctx = { T, when, tk, page, alerts, en: () => lg === "en", wide: () => wide };
  for (const k in X?.run) RUN[k] = q => X.run[k](q, ctx);
  const canDo = () => T("আমি এগুলো পারি:\n• ব্যাংক ব্যালেন্স, Cash খাতা, চেক, কালেকশন আর রিমাইন্ডারের হিসাব বলা\n• কোনো পেজ খুলে দেওয়া\n• রিমাইন্ডারের খসড়া করা, আপনি Approve করলে সেভ হয়", "I can:\n• tell you bank balances, the Cash Book, cheques, collections and reminders\n• open a page\n• draft a reminder, saved once you press Approve");

  function planned(raw) {
    if (/[?？]/.test(raw)) return null;
    const WILL = "(করবো|করব|দিবো|দিব|দেবো|দেব|পাঠাবো|পাঠাব|লিখবো|লিখব|বসাবো|বসাব|তুলবো|তুলব|আনবো|আনব|যাবো|যাব|মিলাবো|মিলাব|দেখবো|দেখব|ফেলবো|ফেলব|রাখবো|রাখব|korbo|dibo|debo|pathabo|dekhbo)";
    const part = raw.split(/[।!\n…]+|\.{2,}|\.\s/).map(s => s.trim()).filter(Boolean).find(s => { const c = clean(s); return (rx(`(^| )${WILL}$`).test(c) || /\bi('ll| will| am going to) /i.test(s)) && !rx("(^| )(কি|কী|কত|কবে|কখন|কোথায়|কোন|কোনটা|কীভাবে|কিভাবে|কেন|how|what|when|why|which|ki|kivabe)( |$)").test(c); });
    if (!part) return null;
    const timed = when(part, true) || rx("ভোর|সকাল|দুপুর|বিকেল|বিকাল|সন্ধ্যা|রাত|\\bbikel|\\bsokal|\\bmorning|\\bafternoon|\\bevening|\\btonight|tomorrow|কাল|পরশু|\\d ?(টা|ta|am|pm)|(মিনিট|ঘণ্টা|ঘন্টা) পর").test(clean(part));
    const hi = T(`ঠিক আছে, ${S.me.name}।`, `All right, ${S.me.name}.`);
    if (!timed) return { t: hi + T(" মনে করিয়ে দিতে হলে সময়টা বলুন, যেমন: বিকেল ৪টায় করবো।", " If you want a reminder, tell me the time, for example: I will do it at 4 pm.") };
    const r = parseReminder(part);
    r.title = r.title.replace(rx("^(আমি|আমরা|ami|i'll|i will|i am going to)\\s+"), "").replace(rx("\\s+(করবো|করব|korbo)$"), NC(" করা")).replace(rx("\\s+(দিবো|দিব|দেবো|দেব)$"), NC(" দেওয়া")).trim();
    if (!r.title) return { t: hi };
    return { t: hi + "\n" + T(`তখন মনে করিয়ে দেব? খসড়া:\n${r.title}\n${at(r.due)}\nApprove চাপলে সেভ হবে।`, `Shall I remind you then? Draft:\n${r.title}\n${at(r.due)}\nPress Approve to save it.`), draft: r };
  }

  const okKey = () => "nabiad_bot_ai_" + uid;
  async function askAI(raw) {
    const no = (bn, en) => ({ t: T(bn, en), mood: "confused" }), near = X?.hint(clean(raw), clean(norm(raw))).map(h => "\n• " + h).join(""), none = () => no("এটা এখনো জানি না। " + (near ? "এগুলো পারি:" + near : "\"সাহায্য\" লিখুন।"), "I cannot answer that yet. Type \"help\" to see what I can do.");
    if (DEMO || S.viewAs || !["admin", "boss", "staff"].includes(S.me.role) || [...raw].length > 500) return none();
    if (!store.get("localStorage", okKey())) return { t: T("জানি না। RAR-AI-কে জিজ্ঞেস করব? হ্যাঁ বললে এখন থেকে না-জানা প্রশ্ন সরাসরি বাইরের AI-এর কাছে যেতে পারে।", "I do not know. Ask RAR-AI? If yes, from now on questions I cannot answer may go straight to an outside AI."), ask: raw };
    let r = null; try { r = (await sb.functions.invoke("rar-ai-ask", { body: { question: raw, lang: lg, ...X?.ai?.(msgs, raw, S.me.role, CUR, allowed(), k => eng(ROUTES[k]?.t || k)) } })).data; } catch { }
    if (r?.status === "answer" && r.answer) return { t: String(r.answer).slice(0, 4000), src: r.note ? "RAR-AI · note: " + r.note : "RAR-AI" };
    if (r?.status === "private") return no("এই প্রশ্নে টাকা, নম্বর বা party-র নাম আছে, তাই AI-এর কাছে পাঠাইনি।", "This question has an amount, a number or a party name, so I did not send it to the AI.");
    if (r?.status === "busy") return { t: T("RAR-AI এখন ব্যস্ত। একটু পরে আবার জিজ্ঞেস করুন।", "RAR-AI is busy. Please ask again in a moment."), mood: "sad" };
    if (r?.status === "limit") return no("RAR-AI-এর প্রশ্নের সীমা এখন শেষ। পরে আবার পারব।", "RAR-AI has reached its limit for now. Ask again later.");
    if (r?.status === "unknown") return no("এটা আমার জানা নেই, RAR-AI-এর note-এও নেই। কী কী পারি জানতে \"সাহায্য\" লিখুন।", "I do not know this, and RAR-AI's notes do not have it either. Type \"help\" to see what I can do.");
    return r?.status === "off" ? no("RAR-AI আপনার জন্য এখনো চালু হয়নি।", "RAR-AI is not switched on for you yet.") : none();
  }

  function whichOnes(q) {
    if (q.split(" ").length > 8) return false;
    const N = "( (দুই|দুইটা|দুটো|দুটা|dui|duita|duto|two|ta+|টা|গুলো|গুলা|gulo|gula|\\d+ ?(টা|টি|ta+|ti)?))*", ASK = "(^| )(কোন|কোনটা|কোনগুলো|কোনগুলা|কী কী|কি কি|kon|konta|kongulo|kongula|ki ki|which|what)" + N;
    if (rx(ASK + "( |$)").test(q) && rx("দেখা দরকার|dekha dorkar|needs? (a look|attention)").test(q)) return true;
    return rx(ASK + "( (বিষয়|bis+h?[oa]?[iy]|bishoy)(গুলো|গুলা|টা|gulo|gula|ta)?| (things?|ones?|items?))?( (সেগুলো|ওগুলো|segulo|ogulo|are they|are those|বলো|বলুন|bolo|bolun))?$").test(q)
      && msgs.filter(m => !m.me).slice(-6).some(m => rx("দেখা দরকার|a look|need attention").test(NC(m.t)));
  }

  const REDO = "^((এখন|এবার|আবার|তাহলে|ekh?on|ebar|abar|tahole|now|ok) )*(বলেন|বলুন|বলো|বল|bolen|bolun|bolo|bol|tell me|say it|answer)( (এখন|এবার|আবার|ekh?on|ebar|abar|now|again))*$";
  const WIPE = "(chat|চ্যাট|আলাপ|history).*(clear|ক্লিয়ার|মুছ|\\bmuch[eo]|delete|ডিলিট)|(clear|delete|মুছ|\\bmuch[eo]).*(chat|চ্যাট|আলাপ|history)";
  const wipeQ = () => ({ t: T("আপনার এই chat-এর সব লেখা মুছে দেব? আর ফেরত আনা যাবে না।", "Delete everything in your chat with me? It cannot be brought back."), wipe: 1 });
  async function answer(raw) {
    wide = false;
    if (rx(REDO).test(clean(raw))) {
      const m = msgs.filter(m => m.me && !rx(REDO + "|" + WIPE).test(clean(m.t))).pop();
      if (!m) return { t: T("কী বলব, একটু লিখে দিন।", "Tell me what you would like to know.") };
      raw = m.t;
    }
    const asked = raw, q0 = clean(raw), want = tongue(q0); raw = norm(raw); const q = X ? X.lead(clean(raw)) : clean(raw); if (want) reply(want); lg = reply();
    if (want && !more(q0)) return { t: T("ঠিক আছে, এখন থেকে বাংলায় বলব।", "All right, I will answer in English from now on. To change back, say \"বাংলায় বলো\".") };
    if (rx("মনে করিয়ে|মনে করাবে|মনে করিও|স্মরণ করিয়ে|\\bremind me|mone kor|(রিমাইন্ডার|reminder) ?(দাও|দিন|দিও|সেট|লাগাও|যোগ|বানাও|dao|dio)|(set|add) a reminder").test(q)) {
      const r = parseReminder(raw);
      if (!r.title) return { t: T("কী মনে করাতে হবে সেটাও বলুন। যেমন: কাল সকাল ১০টায় চেক জমা দেওয়ার কথা মনে করিয়ে দিও।", "Tell me what to remind you about. For example: remind me tomorrow at 10 am to deposit the cheque.") };
      if (new Date(r.due) <= new Date()) return { t: T(`${at(r.due)} পেরিয়ে গেছে। নতুন সময় দিয়ে আবার বলুন।`, `${at(r.due)} has already passed. Please ask again with a new time.`) };
      return { t: T(`রিমাইন্ডারের খসড়া:\n${r.title}\n${at(r.due)}\nApprove চাপলে সেভ হবে।`, `Reminder draft:\n${r.title}\n${at(r.due)}\nPress Approve to save it.`), draft: r };
    }
    if (rx(`^(approve|অ্যাপ্রুভ|এপ্রুভ|অনুমোদন${!X || msgs.some(m => m.draft && !m.done) ? "|ok|okay|হ্যাঁ|yes" : ""})( (করো|করুন|কর|দাও|it))?$`).test(q)) return { t: T("সেভ করতে chat-এ খসড়ার নিচের Approve বাটন চাপুন। কথায় বা লিখে Approve হয় না।", "To save, press the Approve button under the draft in the chat. Approval by voice or text is not accepted.") };
    if (X) {
      const n = X.calc(asked) || X.clock(q, ctx); if (n) return { t: n };
      if (topic && lastQ && X.more(q)) { wide = true; return RUN[topic](lastQ); }
      const e = !whichOnes(q) && X.find(X.lead(q0), q); if (e) return { t: X.say(e, lg === "en", S.me.name), mood: e[3]?.m, link: page(e[3]?.l) };
    }
    if (rx("খোলো|খুলে|খুলুন|নিয়ে যাও|নিয়ে চলো|যেতে চাই|\\bopen\\b|\\bgo to\\b|\\bkholo\\b|\\bkhulo\\b").test(q)) {
      const k = (NAV.find(([k, p]) => rx(p).test(q)) || [])[0];
      if (k && !allowed().includes(k)) return { t: T("এই পেজ দেখার অনুমতি আপনার নেই।", "You do not have access to this page.") };
      if (k) return { t: T(`${pname(k)} পেজ খুলছি।`, `Opening ${pname(k)}.`), go: k };
    }
    if (q.split(" ").length <= 7 && rx(WIPE).test(q)) return wipeQ();
    const plan = planned(asked) || planned(raw); if (plan) return plan;
    const here = rx("এই (পেজ|পাতা|পৃষ্ঠা|page)|এখানে|কোথায় আছি|this page|where am i|what.?s here").test(q);
    if (here) {
      const k = TOPIC[CUR], r = k ? await RUN[k](k === "chq" || k === "cash" ? "pending" : "") : { t: T("এই পেজের হিসাব আমি এখনো পড়তে শিখিনি।", "I cannot read this page's figures yet.") };
      topic = k || topic; return { ...r, t: T(`আপনি ${pname(CUR)} পেজে আছেন।`, `You are on ${pname(CUR)}.`) + "\n" + r.t, link: null };
    }
    if (rx("আমি কে|আমার নাম|আমাকে চেনো|আমাকে চিনো|\\bwho am i\\b|\\bmy name\\b").test(q)) return { t: T(`আপনি ${S.me.name}, এই app-এ আপনার role ${roleName()}। আমি শুধু আপনার নিজের chat দেখি, অন্য কারও না।`, `You are ${S.me.name}, signed in as ${roleName()}. I only see your own chat, nobody else's.`) };
    if (rx("আমার (আজকের )?(কাজ|এন্ট্রি|entry|kaj)|আমি আজ|আজ আমি|\\bmy (work|entries|tasks?|day)\\b|what did i|amar (ajker )?(kaj|entry)").test(q)) return aMine();
    let k = X && await X.kind(q0, q) || (rx("রিমাইন্ডার|\\breminders?\\b").test(q) ? "rem" : rx("চেক|\\bcheques?\\b|\\bchecks?\\b").test(q) ? "chq" : rx("জমা|ডিপোজিট|\\bdeposit|\\bjoma\\b").test(q) || (rx("কালেকশন|কালেকসন|আদায়|\\bcollections?\\b").test(q) && rx("ব্যাংক|ব্যাঙ্ক|অ্যাকাউন্ট|একাউন্ট|\\bbanks?\\b|\\baccounts?\\b").test(q)) ? "dep" : rx("কালেকশন|কালেকসন|আদায়|\\bcollections?\\b").test(q) ? "col" : rx("ক্যাশ|নগদ|\\bcash\\b").test(q) ? "cash"
      : rx("ব্যাংক|ব্যালেন্স|ব্যালান্স|\\bbank|\\bbalance|ক্লোজিং|\\bclosing").test(q) || BANKS.some(([p]) => rx(p).test(q)) || S.accounts.some(a => q.replace(/[\s-]/g, "").includes(a.code.toLowerCase().replace(/[\s-]/g, ""))) ? "bank"
      : rx("\\bto.?do\\b|টুডু|টু ডু|(কাজের|কাজ).*(লিস্ট|তালিকা|\\blist)").test(q) ? "todo" : whichOnes(q) || rx("জরুরি|\\bjoruri|সতর্কতা|আজকের কাজ|(কী|কি) (কি |কী )?(কাজ|করতে হবে|করা লাগবে)|কি কাজ|\\burgent|\\balerts?\\b|attention").test(q) ? "att" : null);
    if (!k && topic && q.split(" ").length <= 8 && (when(q) || CST.some(([, p]) => rx(p).test(q)))) k = topic;
    if (k) { topic = k; return RUN[k](lastQ = q === q0 ? q : q + " " + q0); }
    const face = q.split(" ").length <= 6 && Object.keys(FACES).reverse().find(k => rx(FACES[k][2]).test(q));
    if (face && rx("(^| )(মুখ|ফেস|চেহারা|দেখাও|দেখান|করো|করে|দাও|হও|হাসো|face|show|make|be|look|expression|এক্সপ্রেশন)( |$)").test(q)) return { t: T(`এই যে দেখুন: ${FACES[face][0]}।`, `Here you go: ${FACES[face][1]}.`), mood: face };
    if (rx("^(hi|hello|hey|হাই|হ্যালো|হেলো|সালাম|আসসালামু|assalam|salam)").test(q)) return { t: `${daypart()}, ${S.me.name}! ` + T("বলুন, কী দেখব?", "What shall I look at?") };
    if (rx("কী পারো|কি পারো|কী পারেন|সাহায্য|\\bhelp\\b|what can you do").test(q)) return { t: canDo() };
    return askAI(asked);
  }

  /* RAR-AI shared look: integrations/bot/look.js in ruhulaminrevens/RAR-AI */
const LOOK = (() => {
const hex = v => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v.toLowerCase() : null;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const to = c => "#" + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return to(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const fit = (c, bg, toward, min) => { let t = 0, o = c; while (con(o, bg) < min && t < 1) { t = Math.min(1, t + .03); o = mix(c, toward, t); } return o; };
const W = 76, H = 84, IC = { x: "M6 6l12 12M18 6L6 18", up: "M12 20V5M5 12l7-7 7 7", mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4", clr: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" };
const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const ln = (d, w = 4.5) => `<path class="li" d="${d}" stroke-width="${w}"/>`, two = (x, y, r) => `<circle cx="${50 - x}" cy="${y}" r="${r}"/><circle cx="${50 + x}" cy="${y}" r="${r}"/>`;
const HEART = (x, y) => `<path class="ht" d="M${x} ${y + 7}q-8-6-7-11 2-5 7-1 5-4 7 1 1 5-7 11z"/>`, STAR = x => `<path class="st" d="M${x} 28l2.7 5.6 6.1.8-4.5 4.3 1.2 6.1-5.5-3-5.5 3 1.2-6.1-4.5-4.3 6.1-.8z"/>`;
const ARC = "M32 38q5-7 10 0M58 38q5-7 10 0", OPEN = `<path d="M41 45h18q-1 11-9 11t-9-11z"/>`, SMILE = ln("M43 48q7 6 14 0", 3.5), say = (t, c) => `<text class="fl ${c}" x="91" y="17">${t}</text>`;
const FACES = {
smile: ["হাসিমুখ", "Smile", "হাসিমুখ|স্মাইল|\\bsmil", ln(ARC), SMILE, ""],
happy: ["খুশি", "Happy", "খুশি|হাসো|হাসি(?!মুখ)|\\bhappy", ln("M31 38q6-9 12 0M57 38q6-9 12 0"), OPEN, ""],
laugh: ["অট্টহাসি", "Laughing", "অট্টহাসি|লাফিং|\\blaugh", ln("M32 31l9 5-9 5M68 31l-9 5 9 5", 4), OPEN, ""],
love: ["ভালোবাসা", "Loving", "ভালোবাসা|ভালবাসা|লাভিং|\\blov(e|ing)", HEART(37, 36) + HEART(63, 36), SMILE, HEART(91, 12)],
excited: ["উত্তেজিত", "Excited", "উত্তেজ|এক্সাইট|\\bexcit", STAR(37) + STAR(63), OPEN, say("!", "am")],
wink: ["চোখ টেপা", "Wink", "চোখ (টেপ|টিপ|মার)|উইংক|\\bwink", ln("M32 38q5-7 10 0M58 37h10"), ln("M43 48q8 6 14-2", 3.5), ""],
cool: ["Cool", "Cool", "চশমা|\\bcool\\b", `<path class="dk" d="M27 31h46l-2 8q-2 6-9 6t-10-9h-4q-3 9-10 9t-9-6z"/>` + ln("M33 35l4 5M60 35l4 5", 2), ln("M44 51q7 4 13-2", 3.5), ""],
shy: ["লজ্জা", "Shy", "লজ্জা|\\bshy|\\bblush", ln("M32 35q5 6 10 0M58 35q5 6 10 0") + `<ellipse class="bl" cx="30" cy="46" rx="5" ry="3"/><ellipse class="bl" cx="70" cy="46" rx="5" ry="3"/>`, ln("M46 49q4 3 8 0", 3.5), ""],
think: ["ভাবছি", "Thinking", "ভাবুক|\\bthinking", `<circle cx="39" cy="33" r="4.5"/><circle cx="65" cy="33" r="4.5"/>`, ln("M47 50h9", 3.5), `<g class="dts"><circle cx="84" cy="14" r="2.5"/><circle cx="91" cy="9" r="3.2"/><circle cx="99" cy="3" r="4"/></g>`],
listen: ["মন দিয়ে শোনা", "Listening", "শোনা|\\blistening", two(13, 37, 5.5), ln("M45 50q5 3 10 0", 3.5), ""],
confused: ["Confused", "Confused", "কনফিউ|বিভ্রান্ত|\\bconfus", `<circle cx="37" cy="38" r="6"/><circle cx="63" cy="39" r="3.5"/>` + ln("M57 30q6-4 12 0", 3), ln("M41 51q4.5-5 9 0t9 0", 3.5), say("?", "am")],
surprised: ["অবাক", "Surprised", "অবাক|\\bsurpris", two(13, 35, 6) + ln("M32 25q5-3 10 0M58 25q5-3 10 0", 2.5), `<ellipse cx="50" cy="50" rx="4" ry="5"/>`, ""],
worried: ["চিন্তিত", "Worried", "চিন্তিত|\\bworr", two(12, 39, 4.5) + ln("M31 32l10-4M69 32l-10-4", 3), ln("M43 52q7-5 14 0", 3.5), `<path class="dr" d="M91 4q7 9 0 13-7-4 0-13z"/>`],
sad: ["মন খারাপ", "Sad", "মন খারাপ|দুঃখ|কান্না|\\bsad\\b|\\bcry", ln("M32 36q5 6 10 0M58 36q5 6 10 0") + `<path class="dr" d="M66 42q5 7 0 10-5-3 0-10z"/>`, ln("M43 53q7-7 14 0", 3.5), ""],
angry: ["রাগ", "Angry", "রাগ|অ্যাংরি|এংরি|\\bangry", two(12, 40, 4.5) + ln("M29 29l13 6M71 29l-13 6", 4), ln("M42 53q8-7 16 0", 3.5), `<path class="ag" d="M86 5q3 5-1 8M94 3q-3 5 2 8M85 18q4-3 7 1M98 16q-4-1-5 4"/>`],
sleepy: ["ঘুম", "Sleepy", "ঘুম|\\bsleep", ln("M32 38q5 3 10 0M58 38q5 3 10 0", 4), `<ellipse cx="50" cy="50" rx="3" ry="2.5"/>`, say("z", "zz") + `<text class="fl zz b" x="99" y="7">z</text>`]
};
const robot = (id = "g", box = "0 0 100 110") => `<svg viewBox="${box}" aria-hidden="true"><defs><linearGradient id="${id}1" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#fff"/><stop offset="1" class="c6"/></linearGradient><linearGradient id="${id}2" x1="0" y1="0" x2="0" y2="1"><stop class="c1"/><stop offset="1" class="c2"/></linearGradient></defs>
<g class="all"><path class="c3" d="M17 27 21 7q4-2 5 1l1 21zM83 27 79 7q-4-2-5 1l-1 21z"/><rect class="c7" x="5" y="27" width="18" height="24" rx="9"/><rect class="c7" x="77" y="27" width="18" height="24" rx="9"/>
<path d="M27 70Q10 72 10 88q0 8 7 6 9-4 14-14z" fill="url(#${id}1)"/><path d="M27 64h46q3 24-9 36-14 10-28 0-12-12-9-36z" fill="url(#${id}1)"/><path class="c3" d="M38 78h24q2 13-12 17-14-4-12-17z"/>
<rect x="41" y="4" width="18" height="12" rx="5" fill="#e6eaf7"/><rect x="13" y="9" width="74" height="60" rx="29" fill="url(#${id}1)"/><rect class="c4" x="21" y="19" width="58" height="40" rx="19" fill="url(#${id}2)" stroke-width="2"/><path d="M52 22h9q13 1 15 13-14 1-24-13z" fill="#fff" opacity=".16"/>
<g class="face"></g>
<g class="talk"><rect x="42" y="46" width="3" height="8" rx="1.5"/><rect x="48.5" y="45" width="3" height="10" rx="1.5" style="animation-delay:-.2s"/><rect x="55" y="46" width="3" height="8" rx="1.5" style="animation-delay:-.35s"/></g>
<g class="arm"><path d="M71 84q18 0 25-15 2-9-6-9-11 2-20 13z" fill="url(#${id}1)" stroke="#aeb8da" stroke-width=".8"/></g></g></svg>`;
const wear = (box, k) => { const g = box?.querySelector(".face"); if (!g || !FACES[k] || g.dataset.k === k) return; g.dataset.k = k; const f = FACES[k]; g.innerHTML = `<g class="ey">${f[3]}</g><g class="mo">${f[4]}</g>${f[5]}`; };
const COLORS = [[null, "আসল নীল", "Original blue", "#3f6bff"], ["#0d9488", "Teal", "Teal"], ["#16a34a", "সবুজ", "Green"], ["#7c3aed", "বেগুনি", "Purple"], ["#db2777", "গোলাপি", "Pink"], ["#dc2626", "লাল", "Red"], ["#ea580c", "কমলা", "Orange"], ["#ca8a04", "সোনালি", "Gold"], ["#334155", "কালো", "Black"]];
const dye = (box, c) => { c = hex(c); const Wh = "#ffffff", K = "#000000", s = c && fit(c, "#e9fdff", K, 4);
[["1", s && mix(s, K, .5)], ["2", s], ["3", c && mix(c, K, .08)], ["4", c && mix(c, Wh, .55)], ["6", c && mix(c, Wh, .72)], ["7", c && mix(c, Wh, .5)]].forEach(([k, v]) => v ? box.style.setProperty("--b" + k, v) : box.style.removeProperty("--b" + k)); };
const BOTCSS = `.c1{stop-color:var(--b1,#1a2fa8)}.c2{stop-color:var(--b2,#3f6bff)}.c6{stop-color:var(--b6,#c3cbe6)}.c3{fill:var(--b3,#15a3af)}.c7{fill:var(--b7,#b4bddb)}.c4{stroke:var(--b4,#5ce1f0)}
.face,.talk{fill:#e9fdff}.li{fill:none;stroke:#e9fdff;stroke-linecap:round;stroke-linejoin:round}.ht{fill:#ff5c93;stroke:#fff;stroke-width:1.2}.st{fill:#ffe066;stroke:#fff;stroke-width:.8;stroke-linejoin:round}.dk{fill:#0b1026;stroke:#e9fdff;stroke-width:1.2}.bl{fill:#ff8fb3}.dr{fill:#8be3ff;stroke:#1a6fb5;stroke-width:.8}.ag{fill:none;stroke:#e11d48;stroke-width:3;stroke-linecap:round}
.dts{fill:var(--b2,#3f6bff);stroke:#fff;stroke-width:.8}.fl{font:800 22px/1 var(--font);text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}.am{fill:#d97706}.zz{fill:var(--b2,#3f6bff);font-size:17px}.zz.b{font-size:12px}
.ey{transform-box:fill-box;transform-origin:center;animation:blink 5s infinite}
.talk{display:none}.say .talk{display:block}.say .mo{display:none}.talk rect{animation:eq .5s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}
.all{animation:bob 3s ease-in-out infinite}.arm{transform-origin:75px 74px;animation:wave 3s ease-in-out infinite}
@keyframes blink{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}@keyframes eq{from{transform:scaleY(.4)}to{transform:scaleY(1.3)}}
@keyframes bob{50%{transform:translateY(-3px)}}@keyframes wave{0%,60%,100%{transform:rotate(0)}70%,90%{transform:rotate(-14deg)}80%{transform:rotate(8deg)}}
.still *{animation:none!important}@media(prefers-reduced-motion:reduce){*{animation:none!important}}`;
const PICKCSS = `#p{flex:none;width:92px;padding:8px 4px 4px;border:1px solid var(--line);border-radius:14px;background:var(--surface2);color:var(--mut);font:500 12px/1.3 var(--font);cursor:pointer}#p svg{width:64px;height:70px;overflow:visible;display:block;margin:0 auto 4px}
#c{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
#c button,#c label{position:relative;width:36px;height:36px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer;display:grid;place-items:center}#c i{width:26px;height:26px;border-radius:50%;border:1px solid rgba(0,0,0,.15)}
#c .on{box-shadow:inset 0 0 0 2px var(--pri)}#c input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}#c label i{background:conic-gradient(#f43f5e,#f59e0b,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)}
#c label:focus-within{outline:2px solid var(--pri);outline-offset:2px}`;
function picker({ preview, group, get, set, t, pressed }) {
const names = Object.keys(FACES), own = document.createElement("label"), inp = document.createElement("input"); let i = 0;
const face = () => { const f = FACES[names[i]]; wear(preview, names[i]); preview.querySelector("span").textContent = t(f[0], f[1]); };
const paint = () => { const v = hex(get()) || null; dye(preview, v); let hit = false; group.querySelectorAll("button").forEach((b, n) => { const on = COLORS[n][0] === v; hit ||= on; b.className = on ? "on" : ""; b.setAttribute("aria-pressed", on); }); own.className = hit ? "" : "on"; inp.value = v || COLORS[0][3]; };
const pick = v => { set(hex(v)); paint(); };
group.textContent = "";
COLORS.forEach(([v, bn, en, show]) => { const b = document.createElement("button"), d = document.createElement("i"); b.type = "button"; b.title = t(bn, en); b.setAttribute("aria-label", b.title); d.style.background = show || v; b.append(d); b.onclick = () => { pick(v); pressed?.(); }; group.append(b); });
inp.type = "color"; own.title = t("নিজের পছন্দের রং", "Your own colour"); inp.setAttribute("aria-label", own.title); inp.oninput = () => pick(inp.value); own.append(inp, document.createElement("i")); group.append(own);
preview.onclick = () => { i = (i + 1) % names.length; face(); }; preview.setAttribute("aria-label", t("মুখের expression দেখুন", "See the faces"));
face(); paint(); return { paint };
}
const CSS = `:host{all:initial;font:400 14px/1.5 var(--font);color:var(--txt);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
:host([hidden]),[hidden]{display:none!important}
@media print{:host{display:none!important}}
*{box-sizing:border-box;min-width:0}button,input,select{font:inherit;color:inherit;margin:0}button{cursor:pointer}
:focus-visible{outline:2px solid var(--pri);outline-offset:2px}
#chat{--bub:color-mix(in srgb,var(--txt) 9%,var(--surface))}#bot,#chat,#voice,#tip{position:fixed;z-index:var(--rbz,55)}
#bot{width:${W}px;height:${H}px;padding:0;border:0;background:none;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;border-radius:28px;z-index:calc(var(--rbz,55) + 1)}
#bot:focus-visible{outline:0}#bot:focus-visible>svg{transform:scale(1.06)}
#bot.drag{cursor:grabbing}#bot>svg{width:100%;height:100%;display:block;pointer-events:none;overflow:visible;filter:drop-shadow(0 4px 8px rgba(17,23,51,.28))}
#bot.drag .all{animation:none;transform:rotate(-6deg);transform-origin:50% 50%}
.ring{position:absolute;inset:6px 2px;border-radius:50%;border:3px solid var(--b3,#15b8c4);opacity:0;pointer-events:none}
#bot.live .ring{animation:ring 1.6s ease-out infinite}#bot.live .ring+.ring{animation-delay:.8s}
#n{position:absolute;top:0;right:0;min-width:22px;height:22px;border-radius:99px;background:#be123c;color:#fff;font-size:12px;line-height:22px;padding:0 6px;font-weight:600}
@keyframes ring{0%{transform:scale(.8);opacity:.9}100%{transform:scale(1.4);opacity:0}}
#chat,#voice{background:var(--surface);border:1px solid var(--line);box-shadow:var(--sh2)}
#chat{border-radius:20px;display:flex;flex-direction:column;overflow:hidden;--top:46px;--dock:84px}@media(pointer:coarse){#chat{--top:50px;--dock:92px}}
.hd,#ft{position:relative;z-index:2;flex:none;background:linear-gradient(170deg,color-mix(in srgb,var(--surface) 78%,transparent),color-mix(in srgb,var(--surface) 54%,transparent) 55%,color-mix(in srgb,var(--pri) 9%,color-mix(in srgb,var(--surface) 66%,transparent)));-webkit-backdrop-filter:blur(10px) saturate(1.9);backdrop-filter:blur(10px) saturate(1.9);
box-shadow:inset 0 0 0 1px var(--rim),inset 1px 2px 2px -1px var(--hi),inset -1px -2px 3px -1px var(--lo),0 0 0 .5px var(--lo),0 8px 20px -8px rgba(17,23,51,.4),0 2px 5px rgba(17,23,51,.08)}
#chat{--hi:color-mix(in srgb,#fff 45%,var(--surface));--rim:color-mix(in srgb,#fff 22%,color-mix(in srgb,var(--surface) 60%,transparent));--lo:color-mix(in srgb,var(--txt) 22%,transparent)}
.hd{display:flex;height:var(--top);align-items:center;gap:8px;padding:0 4px 0 10px}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.hd,#ft{background:var(--surface)}}@media(prefers-reduced-transparency:reduce){.hd,#ft{background:var(--surface);-webkit-backdrop-filter:none;backdrop-filter:none}}
.hd b{flex:1;font-weight:600;font-size:13px;line-height:1.3}#who{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#av{flex:none;width:32px;height:32px;border-radius:50%;background:var(--pri-soft);display:grid;place-items:center;padding:0;border:0}#av svg{width:27px;height:23px;overflow:hidden}#av .all{animation:none}.hd small{display:block;font-size:11px;font-weight:400;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ic{width:40px;height:40px;border:0;background:none;border-radius:10px;display:grid;place-items:center;flex:none}.ic:hover{background:var(--surface2)}.ic+.ic{margin-left:-8px}#x{color:#ef5b6b}#x:hover{background:none;color:#dc2626}
.ic svg,#f svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#mid{flex:1;min-height:0;position:relative;display:flex;margin:calc(-1*var(--top)) 0 calc(-1*var(--dock))}#look{position:relative;z-index:2;background:var(--surface)}
#log{flex:1;overflow-y:auto;-webkit-mask-image:linear-gradient(transparent 4px,#000 40px,#000 calc(100% - 40px),transparent calc(100% - 4px));mask-image:linear-gradient(transparent 4px,#000 40px,#000 calc(100% - 40px),transparent calc(100% - 4px));padding:calc(var(--top) + 2px) 14px calc(var(--dock) + 10px);display:flex;flex-direction:column;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;outline-offset:-2px;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--mut) 45%,transparent) transparent}
.tm{align-self:center;margin:10px 0 5px;font-size:10.5px;color:var(--mut)}.tm b{font-weight:600}
.m{max-width:84%;display:flex;flex-direction:column;align-items:flex-start;align-self:flex-start;margin-top:2px;transform-origin:0 100%}.m.me{align-self:flex-end;align-items:flex-end;transform-origin:100% 100%}.m.top{margin-top:8px}
.bb{position:relative;max-width:100%;padding:6px 12px;border-radius:16px;font-size:13px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere;background:var(--bub)}
.me .bb{background:#4f46e5;color:#fff}.bb b{font-weight:600;white-space:nowrap;color:var(--pri-ink)}
.bb i{font-style:normal;display:block;padding-left:13px;text-indent:-13px}.bb i+i{margin-top:3px}
.end .bb::after{content:"";position:absolute;left:-5px;bottom:0;width:14px;height:16px;background:var(--bub);clip-path:path("M14 0H5C5 9 4 13 0 16 6 16 11 14 14 11Z")}.end.me .bb::after{left:auto;right:-5px;transform:scaleX(-1);background:#4f46e5}
@media(pointer:coarse){.bb{font-size:13.5px}}.m small{font-size:10.5px;line-height:1.4;color:var(--mut);margin:3px 6px 0}.m .ac{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.m .bt{min-height:32px;border-radius:99px;font-size:12.5px}@media(pointer:coarse){.m .bt{min-height:38px}}
.new{animation:msg .34s cubic-bezier(.2,.9,.3,1.15) both}@keyframes msg{from{opacity:0;transform:translateY(14px) scale(.86)}}
.dot3{display:flex;gap:4px;padding:5px 0}.dot3 u{width:7px;height:7px;border-radius:50%;background:var(--mut);animation:dot 1.2s ease-in-out infinite}.dot3 u+u{animation-delay:.18s}.dot3 u+u+u{animation-delay:.36s}@keyframes dot{0%,60%,100%{opacity:.35;transform:none}30%{opacity:1;transform:translateY(-3px)}}
#down,.nx{position:absolute;border:1px solid var(--line);border-radius:50%;background:var(--surface);box-shadow:0 2px 8px rgba(17,23,51,.16);display:grid;place-items:center;padding:0}
#down{right:12px;bottom:calc(var(--dock) + 8px);width:36px;height:36px}#down svg,.nx svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.bt{border:1px solid var(--line);border-radius:10px;background:var(--surface2);min-height:44px;padding:0 14px;font-size:14px}.bt.pri{background:#4f46e5;border-color:#4f46e5;color:#fff;font-weight:600}
.bt:disabled{opacity:.6;cursor:default}
#cw{position:relative;padding-top:6px}#chips{display:flex;gap:6px;padding:0 10px 6px;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}#chips::-webkit-scrollbar{display:none}
#chips button{flex:none;border:0;background:var(--pri-soft);color:var(--pri-ink);border-radius:99px;min-height:26px;padding:0 11px;font-size:12px;user-select:none;-webkit-user-select:none}#chips button:active{transform:scale(.96)}
.nx{display:none;top:7px;width:24px;height:24px}#nl{left:6px}#nr{right:6px}@media(hover:hover) and (pointer:fine){#chips{cursor:grab}#chips.grab,#chips.grab button{cursor:grabbing}#cw.l #nl,#cw.r #nr{display:grid}#cw.r #chips{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 64px),transparent calc(100% - 20px));mask-image:linear-gradient(90deg,#000 calc(100% - 64px),transparent calc(100% - 20px))}#cw.l #chips{-webkit-mask-image:linear-gradient(270deg,#000 calc(100% - 64px),transparent calc(100% - 20px));mask-image:linear-gradient(270deg,#000 calc(100% - 64px),transparent calc(100% - 20px))}#cw.l.r #chips{-webkit-mask-image:linear-gradient(90deg,transparent 20px,#000 64px,#000 calc(100% - 64px),transparent calc(100% - 20px));mask-image:linear-gradient(90deg,transparent 20px,#000 64px,#000 calc(100% - 64px),transparent calc(100% - 20px))}}
@media(pointer:coarse){#chips button{min-height:30px}}#f{display:flex;margin:0 8px 7px;border:1px solid color-mix(in srgb,var(--mut) 55%,transparent);border-radius:24px;background:linear-gradient(180deg,color-mix(in srgb,var(--surface2) 80%,transparent),color-mix(in srgb,var(--surface) 80%,transparent));padding:2px 2px 2px 13px;box-shadow:inset 0 2px 4px rgba(17,23,51,.1),0 1px 0 var(--hi);transition:border-color .15s}
#f input{flex:1;border:0;background:none;outline:0;font-size:16px}@media(pointer:fine){#f input{font-size:13px}}#f:focus-within{border-color:var(--pri)}#f button{width:32px;height:32px;border:0;border-radius:50%;background:radial-gradient(circle at 50% 0,#7a73f3,#4f46e5 62%);box-shadow:inset 0 1px 1px rgba(255,255,255,.5),0 3px 8px -2px rgba(55,48,163,.6);color:#fff;display:grid;place-items:center;flex:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
@media(pointer:coarse){#f button{width:36px;height:36px}}#f svg{pointer-events:none}#f.rec{border-color:#be123c}#f.rec button{background:#be123c;transform:scale(1.2)}#hint{padding:0 14px 5px;font-size:12px;color:var(--mut)}
#voice{border-radius:16px;padding:10px 14px;z-index:calc(var(--rbz,55) + 2)}#voice>b{font-weight:600;display:flex;align-items:center;gap:8px}#voice>b::before{content:"";width:10px;height:10px;border-radius:50%;background:var(--mut);flex:none}#voice.on>b::before{background:#15b8c4}
#cap{margin:2px 0 8px;min-height:46px;max-height:140px;overflow-y:auto;white-space:pre-line;overflow-wrap:anywhere}#voice>div{display:flex;flex-wrap:wrap;gap:8px}#voice .bt{flex:1 1 auto;padding:0 10px}#off{color:var(--rd)}
#tip{background:#1e1b4b;color:#fff;border-radius:12px;padding:8px 12px;font-size:13px;width:190px;pointer-events:none}
.still #bot.live .ring{opacity:.8}
@media(prefers-reduced-motion:reduce){#bot.live .ring{opacity:.8}}`;
function beside({ w, h, t }, pos, full, bot, chat, ps) {
const x = 8 + pos.x * (w - W - 16), y = 8 + pos.y * (h - H - 16), r = x + W / 2 < w / 2, room = r ? w - x - W - 16 : x - 16, s = bot.style;
s.visibility = full ? "hidden" : ""; s.left = x + "px"; s.top = t + y + "px";
for (const p of ps) {
if (p.hidden) continue;
const c = p === chat, q = p.style; if (c) q.width = (full ? w - 16 : Math.min(352, w - 24)) + "px"; else if (p.id == "voice") q.width = Math.min(270, w - 16) + "px";
const pw = p.offsetWidth, st = room < pw || c && w < 600;
if (c) q.height = (full ? h - 16 : Math.min(490, st ? Math.max(y, h - y - H) - 16 : h - 24)) + "px";
const ph = p.offsetHeight, l = st ? x + W / 2 - pw / 2 : r ? x + W + 8 : x - pw - 8, tp = st ? (y > h - y - H ? y - ph - 8 : y + H + 8) : y + H / 2 - ph / 2;
q.left = Math.max(8, Math.min(l, w - pw - 8)) + "px"; q.top = t + Math.max(8, Math.min(tp, h - ph - 8)) + "px";
}
}
const html = ({ max = 1000, panel = "", panelIcon = "" } = {}) => `<div id="w"><div id="tip"></div>
<section id="chat" hidden><div class="hd"><button id="av" type="button">${robot("h", "0 2 100 70")}</button><b><span id="who"></span><small id="ctx"></small></b><button class="ic" id="clr" type="button">${svg(IC.clr)}</button>${panel ? `<button class="ic" id="pal" type="button" aria-expanded="false">${svg(panelIcon)}</button>` : ""}<button class="ic" id="x" type="button">${svg(IC.x)}</button></div>
${panel ? `<div id="look" hidden>${panel}</div>` : ""}<div id="mid"><div id="log" role="log" aria-live="polite" tabindex="0"></div><button id="down" type="button" hidden>${svg("M6 9l6 6 6-6")}</button></div>
<div id="ft"><div id="cw"><div id="chips"></div><button class="nx" id="nl" type="button" tabindex="-1" aria-hidden="true">${svg("M15 6l-6 6 6 6")}</button><button class="nx" id="nr" type="button" tabindex="-1" aria-hidden="true">${svg("M9 6l6 6-6 6")}</button></div>
<div id="hint" role="status" hidden></div>
<form id="f"><input id="q" autocomplete="off" maxlength="${max}" enterkeyhint="send"><button id="send">${svg(IC.up)}</button></form></div></section>
<section id="voice" hidden><b id="st" role="status"></b><p id="cap"></p><div><button class="bt" id="open" type="button"></button><button class="bt" id="vl" type="button"></button><button class="bt" id="again" type="button"></button><button class="bt" id="off" type="button"></button></div></section>
<button id="bot" type="button"><span class="ring"></span><span class="ring"></span>
${robot()}<span id="n" hidden></span></button></div>`;
const mk = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
function body(t, plain) {
const b = mk("div", "bb"), rich = s => plain ? [s] : s.split(/(৳\u00A0?\s?-?[\d,.]*\d|[\d,]*\d(?:\.\d+)?\s?টাকা(?![\u0980-\u09FF]))/).map((x, i) => i % 2 ? mk("b", "", x) : x);
String(t).split("\n").forEach((l, i, a) => { if (!plain && /^(•|\d+\.) /.test(l)) b.append(mk("i", "", ...rich(l))); else b.append(...rich(l + (i < a.length - 1 && (plain || !/^(•|\d+\.) /.test(a[i + 1])) ? "\n" : ""))); });
return b;
}
function chatLog({ log, down, bubble, key = m => m, smooth = () => !matchMedia("(prefers-reduced-motion:reduce)").matches, day, typing }) {
const seen = new Map(); let fresh = true, dotsAt = 0;
const move = (d, at) => { const ms = Date.now() - at; if (ms < 340) { d.classList.add("new"); d.style.animationDelay = -ms + "ms"; } return ms < 600; };
const below = () => log.scrollHeight - log.scrollTop - log.clientHeight;
const seeDown = () => { down.hidden = below() < 120; };
const time = d => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
function draw(msgs, busy) {
const top = log.scrollTop, near = below() < 60; let last = null, came = null; log.textContent = "";
msgs.forEach((m, i) => {
const p = msgs[i - 1], n = msgs[i + 1], far = (a, b) => !a || !b || new Date(b.at) - new Date(a.at) > 6e5, gap = far(p, m), d = bubble(m);
if (gap && m.at) { const t = new Date(m.at); log.append(mk("div", "tm", mk("b", "", day(t)), " " + time(t))); }
if (!gap && !p.me !== !m.me) d.classList.add("top"); if (!n ? !(busy && !m.me) : far(m, n) || !n.me !== !m.me) d.classList.add("end");
const k = key(m, i); if (!seen.has(k)) seen.set(k, fresh ? 0 : Date.now()); if (move(d, seen.get(k))) came = d;
log.append(d); last = m;
});
if (busy) { const d = mk("div", "m typing end" + (last?.me ? " top" : ""), mk("div", "bb", mk("div", "dot3", mk("u"), mk("u"), mk("u")))); d.setAttribute("aria-label", typing()); move(d, dotsAt ||= Date.now()); log.append(d); came = d; } else dotsAt = 0;
const end = log.scrollHeight - log.clientHeight;
if (fresh) log.scrollTop = end;
else { log.scrollTop = top; if (came || near) log.scrollTo({ top: came && !came.classList.contains("me") && !came.classList.contains("typing") ? Math.min(end, came.offsetTop - parseFloat(getComputedStyle(log).paddingTop) - 8) : end, behavior: smooth() ? "smooth" : "auto" }); }
fresh = false; seeDown();
}
log.addEventListener("scroll", seeDown, { passive: true });
down.onclick = () => log.scrollTo({ top: log.scrollHeight, behavior: smooth() ? "smooth" : "auto" });
return { draw, reset() { fresh = true; }, seeDown };
}
function chips(cs, cw, nl, nr, smooth = () => !matchMedia("(prefers-reduced-motion:reduce)").matches) {
const ends = () => { const x = cs.scrollLeft, m = cs.scrollWidth - cs.clientWidth; cw.classList.toggle("l", x > 2); cw.classList.toggle("r", x < m - 2); };
let g = null, slid = 0;
cs.addEventListener("scroll", ends, { passive: true });
cs.addEventListener("wheel", e => { if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || cs.scrollWidth <= cs.clientWidth) return; e.preventDefault(); cs.scrollLeft += e.deltaY * (e.deltaMode ? 24 : 1); }, { passive: false });
cs.addEventListener("pointerdown", e => { slid = 0; if (e.pointerType === "mouse" && !e.button) g = { x: e.clientX, s: cs.scrollLeft, id: e.pointerId }; });
cs.addEventListener("pointermove", e => { if (!g) return; const dx = e.clientX - g.x; if (!slid && Math.abs(dx) < 5) return; if (!slid) { slid = 1; cs.setPointerCapture(g.id); cs.classList.add("grab"); } cs.scrollLeft = g.s - dx; });
for (const t of ["pointerup", "pointercancel"]) cs.addEventListener(t, () => { g = null; cs.classList.remove("grab"); });
cs.addEventListener("click", e => { if (slid) { slid = 0; e.stopPropagation(); e.preventDefault(); } }, true);
for (const [b, s] of [[nl, -1], [nr, 1]]) b.onclick = () => cs.scrollBy({ left: s * 180, behavior: smooth() ? "smooth" : "auto" });
return ends;
}
return { W, H, IC, svg, FACES, robot, wear, COLORS, hex, dye, BOTCSS, PICKCSS, picker, CSS, html, mk, body, chatLog, chips, beside };
})();
  const { W, H, IC, svg, FACES, robot, wear, dye, BOTCSS, PICKCSS, mk } = LOOK;
  const host = document.createElement("div"); host.id = "rarbot"; host.hidden = true;
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${BOTCSS}
${LOOK.CSS}
</style>${LOOK.html({ max: 1000 })}`;
  const el = id => root.getElementById(id), bot = el("bot"), chat = el("chat"), voice = el("voice"), tip = el("tip"), log = el("log");
  ["keydown", "keyup", "keypress", "wheel"].forEach(t => root.addEventListener(t, e => e.stopPropagation()));

  let fx = null, fxT = 0, nap = 0, taps = [];
  const mood = () => bot.classList.contains("drag") ? "surprised" : busy ? "think" : fx || (Hold.live || (mode === "voice" && V.on && !bot.classList.contains("say")) ? "listen" : nap ? "sleepy" : "smile");
  const look = () => { const k = mood(); wear(bot, k); wear(el("av"), k); }, tintBot = c => { dye(bot, c); dye(el("av"), c); };
  function feel(k, ms = 6000) { fx = FACES[k] ? k : null; clearTimeout(fxT); if (fx) fxT = setTimeout(() => { fx = null; look(); }, ms); look(); }
  el("av").onclick = () => feel(["wink", "happy", "love", "cool", "excited"][Math.floor(Math.random() * 5)], 3000);
  let napT = 0; const awake = () => { clearTimeout(napT); napT = setTimeout(() => { nap = 1; look(); }, 180000); if (nap) { nap = 0; look(); } };
  ["pointerdown", "keydown"].forEach(e => addEventListener(e, awake, { capture: true, passive: true }));
  const lookKey = () => "nabiad_bot_look_" + uid, colour = () => LOOK.hex(store.get("localStorage", lookKey())?.c);

  function settings(box) {
    box.hidden = Keep.on !== uid || !uid; if (box.hidden || box.shadowRoot) return;
    const sh = box.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>${BOTCSS}${PICKCSS}
:host{display:block;padding:10px 0;border-bottom:1px solid var(--line2);font:400 14px/1.4 var(--font);color:var(--txt)}:host([hidden]){display:none}*{box-sizing:border-box}
#g{display:flex;gap:14px;align-items:center}b{font-weight:700}small{display:block;color:var(--mut);font-size:13px}:focus-visible{outline:2px solid var(--pri);outline-offset:2px}</style>
<div id="g" class="${PREFS.reduceMotion ? "still" : ""}"><button id="p" type="button">${robot()}<span></span></button><div><b>${bi("RAR-AI bot-এর রং", "RAR-AI bot colour")}</b><small>${bi("শুধু আপনার জন্য, এই ডিভাইসে। Bot-এ চাপলে তার মুখগুলো দেখা যাবে।", "Only for you, on this device. Press the bot to see its faces.")}</small><div id="c" role="group" aria-label="${bi("Bot-এর রং", "Bot colour")}"></div></div></div>`;
    LOOK.picker({ preview: sh.getElementById("p"), group: sh.getElementById("c"), t: bi, get: colour, set: v => { store.set("localStorage", lookKey(), { c: v }); tintBot(v); }, pressed: () => feel("happy", 2500) });
  }

  let greeted = false, tipOn = false, tipT = 0, mode = "idle", pos = { x: 1, y: .62 }, unread = 0, moved = false, msgs = [], uid = null, busy = 0;
  { const p = store.get("localStorage", "nabiad_bot_pos"); if (p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) { pos = p; moved = true; } }
  const logKey = () => "nabiad_bot_log_" + uid;

  const Keep = {
    on: null, tail: Promise.resolve(),          // on: the user whose chat is loaded
    meta: m => Object.fromEntries(["v", "src", "link", "draft", "done", "hi"].filter(k => m[k] && m[k] !== "wait").map(k => [k, m[k]])),
    async load(id) {
      if (DEMO) return store.get("localStorage", logKey()) || [];
      const { data, error } = await sb.from("bot_messages").select("id,who,body,meta,at").eq("user_id", id).order("seq", { ascending: false }).limit(100);
      if (error) throw error;
      return data.reverse().map(r => ({ ...r.meta, id: r.id, me: r.who === "me" ? 1 : 0, t: r.body, at: r.at }));
    },
    put(m) {
      if (DEMO) return; m.id = crypto.randomUUID(); m.un = 1; this.flush();
    },
    flush() {
      const who = uid, list = msgs;
      this.tail = this.tail.then(async () => {
        for (const m of list.filter(x => x.un)) {
          if (uid !== who || S.me?.id !== who) return;
          const meta = this.meta(m), { error } = await sb.from("bot_messages").upsert({ id: m.id, who: m.me ? "me" : "bot", body: m.t.slice(0, 6000), meta }, { onConflict: "id", ignoreDuplicates: true });
          if (error) throw error;
          m.un = 0; if (JSON.stringify(meta) !== JSON.stringify(this.meta(m))) this.mark(m);
        }
      }).catch(e => console.warn("rarbot chat", e.message || e)).then(() => { if (uid === who) draw(); });
    },
    clear(who) {
      if (DEMO) return Promise.resolve(true);
      return this.tail = this.tail.then(async () => { if (uid !== who) return false; const { error } = await sb.from("bot_messages").delete().eq("user_id", who); if (error) throw error; return true; }).catch(e => { console.warn("rarbot chat", e.message || e); return false; });
    },
    mark(m) {
      if (DEMO || m.un || !m.id) return; const who = uid;
      this.tail = this.tail.then(async () => { if (uid !== who) return; const { error } = await sb.from("bot_messages").update({ meta: this.meta(m) }).eq("id", m.id); if (error) throw error; }).catch(e => console.warn("rarbot chat", e.message || e));
    }
  };
  const clock = s => { const d = new Date(s); if (isNaN(d)) return s; const t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return iso(d) === today() ? t : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${t}`; };

  function area() { const v = window.visualViewport, w = document.documentElement.clientWidth; return v && v.scale === 1 && innerHeight - v.height > 120 ? { w, h: v.height, t: v.offsetTop, kb: true } : { w, h: innerHeight, t: 0, kb: false }; }
  /* parked over the sidebar it must not cover a menu row: use the nearest free gap, else stand just outside at the bottom. The saved place stays as chosen. */
  function clear(a) {
    const s = document.querySelector(".side"), r = s && s.getBoundingClientRect(), bw = a.w - W - 16, bh = a.h - H - 16, x = 8 + pos.x * bw, y = 8 + pos.y * bh; if (!r || !r.width || x >= r.right || mode !== "idle" || bot.classList.contains("drag")) return pos;
    const busyRows = [...s.querySelectorAll("a,button,.me")].map(e => { const b = e.getBoundingClientRect(), box = [".nav", ".ng-b"].map(q => e.closest(q)?.getBoundingClientRect() || b); return [Math.max(b.top, ...box.map(n => n.top)), Math.min(b.bottom, ...box.map(n => n.bottom)), b.left, b.right]; }).filter(b => b[1] > b[0] && b[3] > x && b[2] < x + W);
    for (let k = 0; k < a.h; k += 6) for (const v of [y + k, y - k]) if (v >= 8 && v <= 8 + bh && !busyRows.some(b => b[1] > v && b[0] < v + H)) return { x: pos.x, y: (v - 8) / bh };
    return { x: r.right / bw, y: 1 };
  }
  function place() { const a = area(); LOOK.beside(a, clear(a), a.kb && mode === "chat", bot, chat, [chat, voice, tip]); }

  function bubble(m) {
    const say = (b, e) => isBn(m.t) ? b : e;
    const d = mk("div", "m" + (m.me ? " me" : "")); d.lang = isBn(m.t) ? "bn" : "en"; if (m.at) d.title = clock(m.at);
    d.append(LOOK.body(m.t));
    const note = [m.v && say("Voice থেকে", "By voice"), m.src, m.un && !navigator.onLine && say("এখনো server-এ সেভ হয়নি", "not saved on the server yet")].filter(Boolean).join(" · "); if (note) d.append(mk("small", "", note));
    const ac = document.createElement("div"); ac.className = "ac";
    const btn = (label, fn, cls = "") => { const b = document.createElement("button"); b.type = "button"; b.className = "bt " + cls; b.textContent = label; if (fn) b.onclick = fn; else b.disabled = true; ac.append(b); };
    if (m.draft) {
      if (m.done === "ok") btn(say("✓ সেভ হয়েছে", "✓ Saved")); else if (m.done === "no") btn(say("বাতিল করা হয়েছে", "Discarded")); else if (m.done === "wait") btn(say("সেভ হচ্ছে…", "Saving…"));
      else { btn("Approve", () => approve(m), "pri"); btn(say("বাতিল", "Discard"), () => { m.done = "no"; Keep.mark(m); draw(); }); }
    }
    if (m.ask && m === msgs.at(-1)) btn(say("RAR-AI-কে জিজ্ঞেস করুন", "Ask RAR-AI"), () => { const q = m.ask; delete m.ask; store.set("localStorage", okKey(), 1); again(q); }, "pri");
    if (m.wipe && m === msgs.at(-1)) { btn(say("মুছে দিন", "Delete"), () => wipe(m), "pri"); btn(say("না", "No"), () => { delete m.wipe; draw(); }); }
    const to = m.draft && m.done === "ok" ? "rem" : m.link;
    if (to && ROUTES[to] && allowed().includes(to)) btn(say(`${ROUTES[to].t} খুলুন`, `Open ${eng(ROUTES[to].t)}`), () => { location.hash = "#/" + to; });
    if (ac.childNodes.length) d.append(ac);
    return d;
  }
  const smooth = () => !PREFS.reduceMotion && !matchMedia("(prefers-reduced-motion:reduce)").matches;
  const List = LOOK.chatLog({ log, down: el("down"), bubble, smooth, day: t => iso(t) === today() ? bi("আজ", "Today") : t.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), typing: () => bi("উত্তর লিখছে", "Writing an answer") });
  const drawLog = () => List.draw(msgs, busy);
  const ends = LOOK.chips(el("chips"), el("cw"), el("nl"), el("nr"), smooth);
  let drawnKey = "";
  function draw() {
    if (!S.me) return;
    el("w").classList.toggle("still", !!PREFS.reduceMotion);
    chat.hidden = mode !== "chat"; voice.hidden = mode !== "voice"; tip.hidden = !tipOn || mode !== "idle";
    bot.classList.toggle("live", mode === "voice" && V.on); look(); voice.classList.toggle("on", V.on); el("n").hidden = !unread; el("n").textContent = unread;
    bot.setAttribute("aria-expanded", mode === "chat"); bot.setAttribute("aria-label", bi("RAR-AI bot। চাপলে chat খোলে, arrow key দিয়ে সরানো যায়।", "RAR-AI bot. Press to open the chat, use the arrow keys to move it."));
    chat.setAttribute("aria-label", "RAR-AI chat"); voice.setAttribute("aria-label", "RAR-AI voice");
    const was = lg; lg = LANG; tip.textContent = `${daypart()}, ${S.me.name}! ` + (moved ? bi("কিছু লাগলে আমাকে চাপুন।", "Press me if you need anything.") : bi("আমাকে টেনে যেকোনো জায়গায় নিন। চাপলে chat খুলবে।", "Drag me anywhere. Press to chat."));
    lg = was; el("who").textContent = bi(`${S.me.name}-এর assistant`, `${S.me.name}'s assistant`);
    el("ctx").textContent = bi("দেখছে: ", "Looking at: ") + (ROUTES[CUR] ? bi(ROUTES[CUR].t, tr(ROUTES[CUR].t)) : "") + " · beta";
    for (const [id, l] of [["x", bi("বন্ধ", "Close")], ["clr", bi("Chat মুছুন", "Clear the chat")], ["down", bi("শেষ বার্তায় যান", "Go to the last message")], ["av", bi("RAR-AI-এর মুখ", "RAR-AI's face")]]) { el(id).title = l; el(id).setAttribute("aria-label", l); }
    el("q").placeholder = bi("এখানে লিখুন…", "Type here…"); el("q").setAttribute("aria-label", bi("বার্তা", "Message"));
    el("open").textContent = bi("Chat দেখুন", "Open chat"); el("off").textContent = bi("Voice বন্ধ", "End voice"); el("again").textContent = bi("আবার বলুন", "Speak again"); el("again").hidden = V.on || !V.can(); el("vl").textContent = V.lang === "bn" ? "বাংলা → EN" : "EN → বাংলা"; el("vl").hidden = !V.can();
    el("vl").setAttribute("aria-label", V.lang === "bn" ? "শুনছে বাংলায়, English-এ বদলান" : "Listening in English, switch to Bangla");
    Hold.face();
    if (mode === "chat") {
      const key = LANG + JSON.stringify(msgs) + busy;
      if (key !== drawnKey) {
        drawnKey = key; place(); drawLog();
      }
      const c = el("chips"), staff = S.me.role === "staff", qs = bi([staff ? "আমার আজকের কাজ?" : "কোন কাজ জরুরি?", "এই পেজে কী আছে?", "ব্যাংক ব্যালেন্স কত?", "আজকের কালেকশন কত?", "Pending চেক কয়টা?"], [staff ? "My work today?" : "Anything urgent?", "What's on this page?", "Bank balance?", "Today's collection?", "Pending cheques?"]);
      if (c.dataset.l !== LANG + uid) { c.dataset.l = LANG + uid; c.textContent = ""; qs.forEach(q => { const b = document.createElement("button"); b.type = "button"; b.textContent = q; b.onclick = () => send(q); c.append(b); }); c.scrollLeft = 0; }
    }
    place(); if (mode === "chat") ends(); if (DEMO && Keep.on === uid) store.set("localStorage", logKey(), msgs);
  }
  function add(m) { m = { at: new Date().toISOString(), ...m }; msgs.push(m); Keep.put(m); if (msgs.length > 100) msgs.shift(); if (mode !== "chat") unread++; draw(); return m; }

  let turn = Promise.resolve();
  const inTurn = f => { const p = turn.then(f); turn = p.catch(() => { }); return p; };
  const again = q => send(q, false, true);
  async function send(text, byVoice, asked) {
    const who = uid; if (!asked) add({ me: 1, t: text, v: byVoice ? 1 : 0 }); busy++; draw();
    let r; try { r = await inTurn(() => answer(text)); } catch (e) { console.error("rarbot", e); r = { mood: "sad", t: bi("হিসাবটা পড়া যায়নি। একটু পরে আবার চেষ্টা করুন।", "I could not read the figures. Please try again.") }; }
    busy--; if (uid !== who) return null;
    const { go: to, mood: fm, ...m } = r; feel(fm || "happy"); add({ ...m, v: byVoice ? 1 : 0 });
    if (to) { if (DIRTY) add({ t: bi("এই পেজে সেভ না করা লেখা আছে, তাই আমি পেজ বদলাইনি।", "This page has unsaved changes, so I did not leave it."), link: to }); else location.hash = "#/" + to; }
    return r;
  }

  el("clr").onclick = () => { if (!busy && uid) add(wipeQ()); };
  async function wipe(m) {
    const who = uid; delete m.wipe; busy++; draw(); const ok = await Keep.clear(who); busy--; if (uid !== who) return;
    if (ok) { msgs = []; topic = null; List.reset(); drawnKey = ""; }
    add(ok ? { t: bi("Chat মুছে দিয়েছি। বলুন, কী দেখব?", "Chat deleted. What shall I look at?"), hi: 1 } : { t: bi("Chat মোছা যায়নি। Internet দেখে আবার চেষ্টা করুন।", "The chat was not deleted. Check the internet and try again.") });
  }

  async function approve(m) {
    if (m.done || !msgs.includes(m)) return; const who = uid; m.done = "wait"; draw();
    try {
      if (new Date(m.draft.due) <= new Date()) throw new Error(bi("এই সময় পেরিয়ে গেছে, নতুন সময় দিয়ে আবার বলুন।", "That time has passed. Please ask again with a new time."));
      const row = await API.addReminder({ id: m.draft.id ||= crypto.randomUUID(), title: m.draft.title, note: "RAR-AI bot", due_at: m.draft.due, repeat: "none", for_role: "me", snooze_until: null, cheque_id: null, kind: "custom" });
      (S.reminders ||= []).push(row); S.reminders.sort((a, b) => remDue(a) - remDue(b)); saveCache(); updateBell(); refreshBadges(); m.done = "ok"; Keep.mark(m); feel("excited"); draw();
      if (CUR === "rem" && !DIRTY) route();
    } catch (e) {
      if (e?.code === "23505") { m.done = "ok"; Keep.mark(m); if (uid === who) draw(); return; }
      m.done = null; if (uid === who) feel("sad"); if (uid === who) add({ t: bi("সেভ হয়নি: ", "Not saved: ") + remErrMsg(e) }); }
  }

  const V = {
    on: false, run: 0, rec: null, lang: store.get("localStorage", "nabiad_bot_lang") === "en" ? "en" : "bn", heard: 0,
    can: () => !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    shut: () => document.featurePolicy?.allowsFeature?.("microphone") === false,
    show(st, cap) { el("st").textContent = st; el("cap").textContent = cap; el("cap").lang = isBn(cap) ? "bn" : "en"; place(); },
    start() {
      this.stop(); mode = "voice"; unread = 0;
      if (!this.can()) { this.show(bi("Voice নেই", "No voice"), bi("এই browser কথা শুনতে পারে না। Chrome বা Edge-এ চেষ্টা করুন, অথবা chat-এ লিখুন।", "This browser cannot listen. Try Chrome or Edge, or type in the chat.")); return draw(); }
      if (this.shut()) { this.show(bi("Mic বন্ধ", "Mic is off"), bi("এই site-এ mic বন্ধ আছে। Chat-এ লিখুন।", "The mic is off on this site. Type in the chat.")); return draw(); }
      this.on = true; this.heard = Date.now(); draw(); this.listen(++this.run);
    },
    stop() { Hold.drop(); this.on = false; this.run++; const r = this.rec; this.rec = null; try { r?.abort(); } catch { } try { window.speechSynthesis?.cancel(); window.RARBOT_TTS?.stop(); } catch { } bot.classList.remove("say"); look(); },
    pause(cap) { this.stop(); this.show(bi("Mic বন্ধ আছে", "Mic is off"), cap); draw(); },
    listen(id) {
      if (id !== this.run) return;
      const r = this.rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)(); let fin = "", part = "", err = "";
      r.lang = this.lang === "bn" ? "bn-BD" : "en-US"; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
      this.show(bi("শুনছি…", "Listening…"), bi("বলুন। কথা browser-এর voice service-এ যায়।", "Speak now. Your browser's voice service hears it."));
      r.onresult = e => { if (id !== this.run) return; let t = ""; for (const x of e.results) { t += x[0].transcript; if (x.isFinal) fin = t; } part = t; this.show(bi("আপনি বলছেন…", "You are saying…"), t); };
      r.onerror = e => { err = e.error; };
      r.onend = async () => {
        if (id !== this.run) return;
        fin = (fin || (err ? "" : part)).trim();
        if (fin) { this.heard = Date.now(); this.show(bi("ভাবছি…", "Thinking…"), fin); const a = await send(fin, true); if (id !== this.run || !a) return; await this.speak(a.t, id); if (id !== this.run) return; this.heard = Date.now(); return this.listen(id); }
        if (["not-allowed", "service-not-allowed"].includes(err)) return this.pause(bi("Mic-এর অনুমতি পাওয়া যায়নি। Browser-এর address bar থেকে mic চালু করুন, অথবা chat-এ লিখুন।", "The mic is not allowed. Allow it from the browser's address bar, or type in the chat."));
        if (err === "audio-capture") return this.pause(bi("কোনো mic পাওয়া যায়নি।", "No mic was found."));
        if (err === "network" || err === "language-not-supported") return this.pause(bi("Browser-এর voice service কাজ করছে না। একটু পরে চেষ্টা করুন, অথবা chat-এ লিখুন।", "The browser's voice service is not working. Try again later, or type in the chat."));
        if (Date.now() - this.heard > 40000) return this.pause(bi("অনেকক্ষণ কোনো কথা শুনিনি, তাই mic বন্ধ করেছি।", "I heard nothing for a while, so I turned the mic off."));
        setTimeout(() => this.listen(id), 300);
      };
      try { r.start(); } catch (e) { this.pause(String(e.message || e)); }
    },
    speak(text, id) {
      this.show(bi("বলছি…", "Speaking…"), text); bot.classList.add("say"); look();
      const words = text.replace(/৳\s?/g, "").replace(/•/g, "").replace(/([\d,]+\d)/g, n => n.replace(/,/g, "")).replace(/\n/g, ". ").slice(0, 400), bn = isBn(text);
      return new Promise(res => {
        let end = 0; const done = () => { clearTimeout(end); if (id === this.run) bot.classList.remove("say"); look(); res(); };
        const read = () => { end = setTimeout(done, clamp(text.length * 45, 1800, 7000)); };
        if (window.RARBOT_TTS) return void window.RARBOT_TTS.speak(words, bn ? "bn" : "en").then(done, read);
        const sy = window.speechSynthesis, vs = sy ? sy.getVoices() : [], vo = vs.find(v => v.lang.toLowerCase().startsWith(bn ? "bn" : "en"));
        if (!vo) return read();
        const u = new SpeechSynthesisUtterance(words); u.voice = vo; u.lang = vo.lang; u.onend = done; u.onerror = done; end = setTimeout(() => { sy.cancel(); done(); }, 4000 + words.length * 130); sy.speak(u);
      });
    }
  };
  try { window.speechSynthesis?.getVoices(); } catch { }

  const Hold = {
    down: false, live: false, rec: null, timer: 0, id: 0, note: 0,
    hint(t, ms) { clearTimeout(this.note); el("hint").textContent = t || ""; el("hint").hidden = !t; if (t && ms) this.note = setTimeout(() => this.hint(""), ms); },
    face() { const full = !!el("q").value.trim(), k = this.live || !full ? "mic" : "up", b = el("send"); if (b.dataset.k !== k) { b.dataset.k = k; b.innerHTML = svg(IC[k]); } const l = full ? bi("পাঠান", "Send") : bi("চাপলে voice-এ কথা, চেপে ধরলে লেখা", "Tap to talk, hold to dictate"); b.title = l; b.setAttribute("aria-label", l); el("f").classList.toggle("rec", this.live); look(); },
    press() { this.down = true; this.timer = setTimeout(() => { this.timer = 0; this.start(); }, 350); },
    start() {
      this.drop(true);
      if (!V.can()) return this.hint(bi("এই browser কথা শুনতে পারে না। Chrome-এ চেষ্টা করুন।", "This browser cannot listen. Try Chrome."), 6000);
      if (V.shut()) return this.hint(bi("এই site-এ mic বন্ধ আছে। এখানে লিখুন।", "The mic is off on this site. Type here."), 6000);
      this.live = true; this.face(); this.hint(bi("শুনছি (browser-এর service)… ছাড়লে থামবে।", "Listening (browser's service)… let go to stop.")); this.listen(this.id);
    },
    listen(id) {
      const r = this.rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)(), before = el("q").value.trim(); let err = "";
      r.lang = V.lang === "bn" ? "bn-BD" : "en-US"; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
      r.onstart = () => { if (id === this.id && !this.down) try { r.stop(); } catch { } };
      r.onresult = e => { if (id !== this.id) return; let t = ""; for (const x of e.results) t += x[0].transcript; const q = el("q"); q.value = (before + " " + t.trim()).trim().slice(0, 1000); q.scrollLeft = q.scrollWidth; this.face(); };
      r.onerror = e => { err = e.error; };
      r.onend = () => {
        if (id !== this.id) return; this.rec = null;
        if (this.down && (!err || err === "no-speech")) return void setTimeout(() => { if (id === this.id) this.down ? this.listen(id) : this.end(""); }, 150);
        this.end(err);
      };
      try { r.start(); } catch (e) { this.end("start"); }
    },
    end(err) {
      this.live = false; this.rec = null; this.id++; this.face(); const full = !!el("q").value.trim();
      this.hint(["not-allowed", "service-not-allowed"].includes(err) ? bi("Mic-এর অনুমতি নেই। Browser-এর settings থেকে এই site-এর mic চালু করে আবার চেপে ধরুন।", "The mic is not allowed. Allow it for this site in the browser, then hold again.")
        : err === "audio-capture" ? bi("কোনো mic পাওয়া যায়নি।", "No mic was found.") : err && !["no-speech", "aborted"].includes(err) ? bi("Voice service কাজ করছে না। একটু পরে চেষ্টা করুন।", "The voice service is not working. Try again later.")
        : full ? bi("লেখাটা দেখে নিন, তারপর চাপলে যাবে।", "Check the text, then tap to send.") : bi("শুনিনি। চেপে ধরে বলুন।", "Heard nothing. Hold and speak."), 6000);
    },
    release() {
      if (!this.down) return false; this.down = false; if (this.timer) { clearTimeout(this.timer); this.timer = 0; return false; }
      if (this.live) { if (this.rec) try { this.rec.stop(); } catch { } const id = this.id; setTimeout(() => { if (id === this.id && this.live) { const r = this.rec; this.end(""); try { r?.abort(); } catch { } } }, 2500); }
      return true;
    },
    drop(keep) { clearTimeout(this.timer); this.timer = 0; if (!keep) this.down = false; this.id++; const r = this.rec; this.rec = null; const was = this.live; this.live = false; try { r?.abort(); } catch { } if (was) { this.face(); this.hint(""); } }
  };

  async function greet() { if (greeted) return; greeted = true; const who = uid; store.set("sessionStorage", "nabiad_bot_hi", uid); if (msgs.some(m => m.hi && iso(new Date(m.at)) === today())) { feel("wink"); return; } busy++; draw(); const back = msgs.length > 0, t = await inTurn(() => welcome(back)); busy--; if (uid === who) { feel("wink"); add({ t, hi: 1 }); } }
  function go(m, focus) { V.stop(); mode = m; tipOn = false; if (m === "chat") greet(); if (m === "chat") { unread = 0; List.reset(); drawnKey = ""; } draw(); if (focus && m === "chat" && matchMedia("(pointer:fine)").matches) el("q").focus(); if (focus && m === "idle") bot.focus({ preventScroll: true }); }
  let d = null, tapAt = 0;
  bot.addEventListener("pointerdown", e => { if (e.button) return; const a = area(); d = { x: e.clientX, y: e.clientY, l: bot.offsetLeft, t: bot.offsetTop - a.t, a, go: false }; bot.setPointerCapture(e.pointerId); });
  bot.addEventListener("mousedown", e => e.preventDefault()); root.addEventListener("dragstart", e => e.preventDefault());
  bot.addEventListener("pointermove", e => {
    if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.go && Math.hypot(dx, dy) < 7) return;
    d.go = true; moved = true; tipOn = false; tip.hidden = true; bot.classList.add("drag"); look(); pos = { x: clamp((d.l + dx - 8) / (d.a.w - W - 16), 0, 1), y: clamp((d.t + dy - 8) / (d.a.h - H - 16), 0, 1) }; place();
  });
  const toggle = () => { moved = true; go(mode === "chat" ? "idle" : "chat", true); };
  const drop = tap => { if (!d) return; const dragged = d.go; d = null; bot.classList.remove("drag"); look(); if (dragged) store.set("localStorage", "nabiad_bot_pos", pos); if (tap) { tapAt = Date.now(); taps = [...taps, tapAt].filter(x => tapAt - x < 2500); if (taps.length > 4) feel("angry", 4000); if (!dragged) toggle(); } };
  bot.addEventListener("pointerup", () => drop(true)); bot.addEventListener("pointercancel", () => drop(false));
  bot.addEventListener("click", () => { if (Date.now() - tapAt > 700) toggle(); });
  bot.addEventListener("keydown", e => { const s = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[e.key]; if (!s) return; e.preventDefault(); moved = true; tipOn = false; tip.hidden = true; pos = { x: clamp(pos.x + s[0], 0, 1), y: clamp(pos.y + s[1], 0, 1) }; place(); store.set("localStorage", "nabiad_bot_pos", pos); });
  chat.addEventListener("keydown", e => { if (e.key === "Escape") go("idle", true); });
  el("again").onclick = () => V.start(); el("x").onclick = () => go("idle", true); el("off").onclick = () => go("idle", true); el("open").onclick = () => go("chat", true);
  el("vl").onclick = () => { V.lang = V.lang === "bn" ? "en" : "bn"; store.set("localStorage", "nabiad_bot_lang", V.lang); V.on ? V.start() : draw(); };
  el("f").addEventListener("submit", e => { e.preventDefault(); const v = el("q").value.trim(); Hold.drop(); if (v) { el("q").value = ""; Hold.hint(""); Hold.face(); send(v); } else Hold.hint(bi("চেপে ধরে রেখে কথা বলুন, অথবা এখানে লিখুন।", "Hold the button and speak, or type here."), 5000); });
  { const b = el("send"); let held = 0;
    b.addEventListener("mousedown", e => e.preventDefault());     
    b.addEventListener("contextmenu", e => e.preventDefault());
    b.addEventListener("pointerdown", e => { if (e.button) return; held = 0; try { b.setPointerCapture(e.pointerId); } catch { } Hold.press(); });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, () => { if (Hold.release()) held = Date.now(); });
    b.addEventListener("click", e => { if (Date.now() - held < 700) { e.preventDefault(); held = 0; } else if (!el("q").value.trim() && (e.detail || root.activeElement === b)) { e.preventDefault(); V.start(); } }); }
  el("q").addEventListener("input", () => { if (Hold.live) Hold.drop(); Hold.face(); });
  document.addEventListener("click", e => { if (e.target.closest?.(".side")) setTimeout(place, 320); });
  addEventListener("resize", place); window.visualViewport?.addEventListener("resize", place); window.visualViewport?.addEventListener("scroll", place);
  document.addEventListener("visibilitychange", () => { if (document.hidden && V.on) V.pause(bi("App থেকে বের হওয়ায় mic বন্ধ করেছি।", "You left the app, so I turned the mic off.")); });
  addEventListener("hashchange", () => setTimeout(draw, 0)); addEventListener("nabiad:motion-change", draw);

  function sync() {
    const show = !!(S.me && document.getElementById("view") && !isSales() && !S.viewAs), lock = !!document.getElementById("lockroot"), id = show ? S.me.id : null;
    if (lock && V.on) V.pause(bi("App লক হওয়ায় mic বন্ধ করেছি।", "The app locked, so I turned the mic off."));
    if (id !== uid) { V.stop(); uid = id; mode = "idle"; unread = 0; topic = null; drawnKey = ""; List.reset(); feel(null); tintBot(id && colour()); msgs = []; Keep.on = null; if (!id) store.set("sessionStorage", "nabiad_bot_hi", null); else openChat(id);
      greeted = store.get("sessionStorage", "nabiad_bot_hi") === id; tipOn = !!id && !greeted; clearTimeout(tipT); if (tipOn) tipT = setTimeout(() => { tipOn = false; draw(); }, 12000); }
    host.hidden = !show || lock || Keep.on !== id; if (!host.hidden) draw();
    const b = document.getElementById("st-bot"); if (b) settings(b);
  }
  let off = false;
  async function openChat(id) {
    if (off) return;
    try {
      const l = await Keep.load(id); if (uid !== id) return;
      msgs = l; msgs.forEach(m => { if (m.done === "wait") m.done = null; }); Keep.on = id; sync();
    } catch (e) {
      if (/42P01|42501|PGRST205/.test(e?.code || "")) off = true;
      console.warn("rarbot chat", e?.message || e);
    }
  }
  addEventListener("online", () => { if (!uid) return; if (Keep.on === uid) Keep.flush(); else openChat(uid); });
  document.body.append(host);
  new MutationObserver(sync).observe(document.getElementById("app"), { childList: true });
  new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => n.id === "lockroot"))) sync(); }).observe(document.body, { childList: true });
  window.RarBot = { answer, tongue: q => tongue(clean(q)), parseReminder, settings, FACES };
  sync(); awake();
})();
