/* NABIAD Cash: daily cash record, summary board, category reports, and the Cash Register with Tally cash vouchers,
   plus the shared amount parser evalAmt that collection.js, inv.js and cashbook.js also use. Moved out of app.js unchanged in v6.200 (R6).
   Loaded after app.js and before cashbook.js (which reads CASH while loading); uses app.js globals (S, API, SbAPI, DemoAPI, head, bi, esc …). */
"use strict";
/* =================== v6: CASH — daily record =================== */
const CASH = {
  receipt: [{ g: "Chawkbazar", items: [["cz_cos", "Cosmetics Parties"], ["cz_food", "Food Parties"], ["cz_oth", "Others"]] }, { g: "", items: [["cz_chem", "Chemicals"], ["niramoy", "Niramoy"], ["dist", "Distribution"], ["suspense", "Suspense"], ["bank_in", "Bank"]] }],
  payment: [{ g: "", items: [["bank_out", "Bank"], ["lc", "LC/CC/OD"], ["loans", "Loans/Bills/Etc."], ["supp", "Suppliers"], ["p_oth", "Others"]] }]
};
const cashCategory = k => k === "cz_cash" ? "cz_oth" : k;
// Fold legacy daily totals on read without changing archived records.
function cashItems(items = {}) {
  if (!items?.cz_cash) return items || {};
  const { cz_cash: counter, cz_oth: others, ...rest } = items;
  const a = Math.round((+counter.a || 0) * 100) + Math.round((+others?.a || 0) * 100);
  const notes = [...new Set([counter.n, others?.n].filter(Boolean))];
  return { ...rest, cz_oth: { a: a / 100, ...(notes.length ? { n: notes.join(", ") } : {}) } };
}
const CASH_KEYS = t => CASH[t].flatMap(g => g.items.map(i => i[0]));
/* Bank lines (Receipt › Bank = cash withdrawn, Payment › Bank = cash deposited) are transfers between cash and bank: kept per A/C for Bank Closing / Cheque Posting, but NOT part of Total Receipt / Total Payment / Closing */
const CASH_MEMO = ["bank_in", "bank_out"];
const CASH_SUM_KEYS = t => CASH_KEYS(t).filter(k => !CASH_MEMO.includes(k));
const cashGroupNames = new Map();
const cashHead = (key, fallback) => cashGroupNames.get(cashCategory(key)) || fallback;
const cashLabel = k => { for (const t of ["receipt", "payment"]) for (const g of CASH[t]) for (const [kk, l] of g.items) if (kk === cashCategory(k)) return (g.g ? g.g + " · " : "") + cashHead(kk, l); return k; };
const cashType = k => CASH_KEYS("receipt").includes(cashCategory(k)) ? "receipt" : "payment";
function evalAmt(s) { s = String(s ?? "").replace(/[,৳\s]/g, ""); if (!s) return 0; if (!/^[-+]?\d*\.?\d+([+-]\d*\.?\d+)*$/.test(s)) return NaN; return s.match(/[+-]?\d*\.?\d+/g).reduce((a, b) => a + parseFloat(b), 0); }
function cashTotals(items) { items = cashItems(items); const sum = t => CASH_SUM_KEYS(t).reduce((s, k) => s + (+items?.[k]?.a || 0), 0); return { r: sum("receipt"), p: sum("payment") }; }
function cashFromBook(book, openingBank) {
  const { items } = cbGroup(book);
  const totals = cashTotals(items);
  const openingCash = Number(book.opening_cash) || 0;
  return {
    ...book, items, remarks: cbNotesText(book.remarks), opening_cash: openingCash, opening_bank: openingBank,
    total_receipt: totals.r, total_payment: totals.p,
    closing: openingBank == null ? null : openingCash + openingBank + totals.r - totals.p
  };
}

const cashUseBook = (book, legacy) => book && (book.status === "final" || legacy?.status !== "final");
const cashBankTotal = accounts => {
  const totals = Object.values(accounts).filter(row => row.total != null);
  return totals.length ? totals.reduce((sum, row) => sum + Number(row.total), 0) : null;
};

async function cashEff(date) {
  const [legacy, book] = await Promise.allSettled([API.cashOn(date), API.cbOn(date)]);
  let src = legacy.value || null;
  if (cashUseBook(book.value, src)) src = cashFromBook(book.value, null);
  return { src, ok: legacy.status === "fulfilled" && book.status === "fulfilled", state: src?.status || "none" };
}

async function cashGroupedRange(from, to) {
  if (from === "0000-01-01") from = "0001-01-01";
  const [legacy, books] = await Promise.all([API.cashRange(from, to), API.cbRange(from, to)]);
  const byDate = new Map(legacy.map(row => [row.date, row]));
  const relevant = books.filter(book => cashUseBook(book, byDate.get(book.date)));
  if (!relevant.length) return legacy;
  const historicalStart = from === "0001-01-01";
  const [previous, balances] = await Promise.all([
    historicalStart ? { map: {} } : API.prevBalances(from),
    API.balancesRange(from, to, { preserveMissing: true })
  ]);
  const dailyBank = new Map();
  for (const row of balances) {
    if (row.total != null) dailyBank.set(row.date, (dailyBank.get(row.date) || 0) + Number(row.total));
  }
  const dates = [...dailyBank.keys()].sort();
  let openingBank = cashBankTotal(previous.map), next = 0;
  for (const book of relevant.sort((a, b) => a.date.localeCompare(b.date))) {
    while (dates[next] && dates[next] < book.date) openingBank = dailyBank.get(dates[next++]);
    byDate.set(book.date, cashFromBook(book, openingBank));
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
const cashAccSum = (src, k) => { const m = {}; (src?.items?.[k]?.accs || []).forEach(z => { if (z.c) m[z.c] = (m[z.c] || 0) + (+z.a || 0); }); return m; };

async function vCash(v) {
  const todayDhaka = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Dhaka" });
  const last = [S.lastCash, S.lastBook].filter(Boolean).sort().pop();
  const date = sessionStorage.getItem("nabiad_cash_date") || (last && last < todayDhaka ? stepDay(last, 1) : todayDhaka);
  sessionStorage.removeItem("nabiad_cash_date");
  v.innerHTML = head(ROUTES[CUR].t, `<a class="btn" id="cs-register" href="#/register">${ico("list")}<span class="lb">${bi("রেজিস্টার", "Register")}</span></a>${allowed().includes("cash") ? `<a class="btn" id="cs-book" href="#/cash">${ico("book")}<span class="lb">${bi("ক্যাশ খাতা", "Cash Book")}</span></a>` : ""}<a class="btn" href="#/cashsum">${ico("chart")}<span class="lb">${bi("সামারি", "Summary")}</span></a>`)
    + `<div class="card tbar navcard cs-controls">${dateNav("cs", date > todayDhaka ? todayDhaka : date)}
      <button class="btn" id="cs-refresh" type="button">${bi("রিফ্রেশ", "Refresh")}</button></div><div id="cs-body" class="cs-workspace"></div>`;
  const body = $("#cs-body", v), dateInput = $("#cs-d", v), refresh = $("#cs-refresh", v);
  dateInput.max = todayDhaka;
  dateInput.setAttribute("aria-label", bi("ক্যাশ যাচাইের তারিখ", "Cash Review date"));
  $("#cs-register", v).onclick = () => sessionStorage.setItem("nabiad_register_date", dateInput.value);
  $("#cs-book", v)?.addEventListener("click", () => sessionStorage.setItem("nabiad_cash_date", dateInput.value));
  const amount = n => n == null ? "—" : "৳ " + money(n);
  const value = n => n == null ? null : Number(n);
  const round = n => Math.round(n * 100) / 100;
  const sum = (a, b) => a == null || b == null ? null : round(a + b);
  const line = (label, n, detail = "") => `<div class="cs-value"><dt>${esc(label)}${detail ? `<small>${esc(detail)}</small>` : ""}</dt><dd class="num">${amount(n)}</dd></div>`;
  const bankRows = map => Object.fromEntries(S.accounts.filter(a => a.daily && map?.[a.code]?.total != null).map(a => [a.code, map[a.code]]));
  const next = $("#cs-n", v);
  let revision = 0;

  async function draw() {
    const day = dateInput.value, request = ++revision;
    const current = () => request === revision && body.isConnected;
    refresh.disabled = false;
    next.disabled = !day || stepDay(day, 1) > todayDhaka;
    body.setAttribute("aria-busy", "false");
    if (!day || day > todayDhaka) {
      body.innerHTML = `<div class="alert am">${bi("আজ অথবা আগের একটি তারিখ বাছুন।", "Choose today or an earlier date.")}</div>`;
      return;
    }
    refresh.disabled = true;
    body.setAttribute("aria-busy", "true");
    body.innerHTML = `<div class="card empty" role="status">${bi("লোড হচ্ছে…", "Loading…")}</div>`;
    const [bookRead, legacyRead, prevBookRead, prevLegacyRead, prevBankRead, bankRead] = await Promise.allSettled([
      API.cbOn(day), API.cashOn(day), API.cbPrev(day), API.cashPrev(day), API.prevBalances(day), API.balancesOn(day), cashGroupLoad()
    ]);
    if (!current()) return;
    refresh.disabled = false;
    body.setAttribute("aria-busy", "false");
    const book = bookRead.value, legacy = legacyRead.value, record = book || legacy;
    const previousBook = prevBookRead.value, previousLegacy = prevLegacyRead.value;
    const previous = previousBook && (!previousLegacy || previousBook.date >= previousLegacy.date) ? previousBook : previousLegacy;
    const previousCounted = value(previous?.cash_in_hand);
    const openingCash = record ? value(record.opening_cash) : previousCounted;
    const previousBank = bankRows(prevBankRead.value?.map), savedBank = bankRows(bankRead.value);
    const openingBank = !book && legacy?.opening_bank != null ? value(legacy.opening_bank) : cashBankTotal(previousBank);
    const closingBank = cashBankTotal(savedBank);
    const partialBank = closingBank != null && Object.keys(previousBank).some(code => !savedBank[code] && S.accounts.some(a => a.code === code && a.status === "Active"));
    const grouped = book ? cbGroup(book) : null;
    const items = grouped?.items ?? cashItems(legacy?.items);
    const totals = cashTotals(items);
    const transfers = Object.fromEntries(CASH_MEMO.map(key => [key, value(items[key]?.a) ?? 0]));
    const cashMovement = round(totals.r - totals.p + transfers.bank_in - transfers.bank_out);
    const expectedCash = record && openingCash != null ? round(openingCash + cashMovement) : null;
    const countedCash = value(record?.cash_in_hand);
    const cashDiff = countedCash == null || expectedCash == null ? null : round(countedCash - expectedCash);
    const openingTotal = sum(openingCash, openingBank);
    const expectedTotal = record && openingTotal != null ? round(openingTotal + totals.r - totals.p) : null;
    const recordedTotal = partialBank ? null : sum(countedCash, closingBank);
    const combinedDiff = recordedTotal == null || expectedTotal == null ? null : round(recordedTotal - expectedTotal);
    const status = book ? (book.status === "final" ? bi("দিন বন্ধ", "Day closed") : bi("দিন খোলা", "Day open"))
      : record ? (record.status === "final" ? bi("ফাইনাল", "Final") : bi("ড্রাফট", "Draft"))
        : bookRead.status === "rejected" || legacyRead.status === "rejected" ? bi("যাচাই বাকি", "Data unavailable") : bi("এন্ট্রি নেই", "No entries");
    const source = book ? bi("ক্যাশ খাতা", "Cash Book") : legacy ? bi("পুরোনো ক্যাশ রেকর্ড", "Historical cash record") : bi("ক্যাশ ডাটা", "Cash data");
    const notices = [];
    const add = (lv, t) => notices.push({lv, t});
    if (bookRead.status === "rejected") add("err", bi("ক্যাশ খাতা লোড হয়নি। রিফ্রেশ করে আবার চেষ্টা করুন।", "Cash Book could not load. Refresh to try again."));
    else if (!book && legacyRead.status === "rejected") add("err", bi("পুরোনো রেকর্ড লোড হয়নি।", "Historical cash records could not load."));
    if (prevBookRead.status === "rejected" || prevLegacyRead.status === "rejected") add("warn", bi("আগের দিনের নগদ পুরোপুরি যাচাই করা যায়নি।", "Previous counted cash could not be fully verified."));
    if (prevBankRead.status === "rejected" || bankRead.status === "rejected") add("warn", bi("ব্যাংক ক্লোজিং ডাটা পুরোপুরি লোড হয়নি।", "Bank Closing data could not be fully loaded."));
    else if (partialBank) add("warn", bi("আগের ক্লোজিংয়ের কিছু সক্রিয় A/C এই তারিখে সেভ হয়নি।", "Some active accounts from the previous closing have no saved balance for this date."));
    else if (record && closingBank == null) add("info", bi("এই তারিখের ব্যাংক ক্লোজিং সেভ হলে বাস্তব ব্যাংক মোট দেখাবে।", "Actual bank balance appears after Bank Closing is saved for this date."));
    if (record && countedCash == null) add("info", bi("ক্যাশ খাতায় গুনে পাওয়া নগদ দিলে পার্থক্য দেখাবে।", "Enter counted cash in the Cash Book to calculate the difference."));
    if (cashDiff != null && cashDiff !== 0) add("err", bi("গুনে পাওয়া নগদ হিসাবের নগদের সঙ্গে মিলছে না।", "Counted cash differs from expected cash."));
    if (combinedDiff != null && combinedDiff !== 0) add("warn", bi("ক্যাশ ও ব্যাংকের মোট ক্লোজিং হিসাবের সঙ্গে মিলছে না।", "Recorded cash and bank closing differs from the expected total."));
    if (book && prevBookRead.status === "fulfilled" && prevLegacyRead.status === "fulfilled" && previousCounted != null && openingCash != null && round(openingCash - previousCounted) !== 0) {
      add("warn", bi(
        `Opening Cash ${amount(openingCash)} · ${dmy(previous.date)}-এর গুনে পাওয়া নগদ ${amount(previousCounted)}`,
        `Opening cash ${amount(openingCash)} · counted cash on ${dmy(previous.date)}: ${amount(previousCounted)}`
      ));
    }
    if (grouped?.warn.un) add("warn", bi(`${grouped.warn.un}টি লাইন Others-এ ধরা হয়েছে।`, `${grouped.warn.un} unmapped line(s) are counted under Others.`));
    if (grouped?.warn.noAc) add("err", bi(`${grouped.warn.noAc}টি Bank লাইনে A/C নেই।`, `${grouped.warn.noAc} bank line(s) have no account.`));
    // Compare available cash-book withdrawals with cheque postings by account.
    if (record && bookRead.status === "fulfilled") {
      const withdrawals = new Map(), posted = new Map();
      for (const entry of items.bank_in?.accs || []) {
        withdrawals.set(entry.c, (withdrawals.get(entry.c) || 0) + Number(entry.a || 0));
      }
      for (const cheque of S.cheques || []) {
        if (cheque.date === day && purposeKey(cheque.purpose) === "cash" && isLive(cheque) && cheque.amount > 0) {
          posted.set(cheque.code, (posted.get(cheque.code) || 0) + Number(cheque.amount));
        }
      }
      for (const code of new Set([...withdrawals.keys(), ...posted.keys()])) {
        const a = posted.get(code) || 0, b = withdrawals.get(code) || 0;
        if (round(a - b) !== 0) add("warn", bi(
          `${code || "—"} · চেক পোস্টিং ${amount(a)} ≠ ক্যাশ উত্তোলন ${amount(b)}`,
          `${code || "—"} · Cheque posting ${amount(a)} ≠ cash withdrawal ${amount(b)}`
        ));
      }
    }
    const diffLabel = n => n == null ? "—" : n === 0 ? bi("মিলেছে", "Matches") : amount(Math.abs(n)) + " · "
      + (n > 0 ? bi("বেশি", "Over") : bi("কম", "Short"));
    const receiptLabel = bi("মোট প্রাপ্তি", "Total Receipt"), paymentLabel = bi("মোট পরিশোধ", "Total Payment");
    const side = (type, title, cls, total) => `<section class="card csec ${cls}"><div class="csh"><h3>${title}</h3><b class="num">${amount(total)}</b></div>
      <dl>${CASH[type].map(group => {
        const heads = group.items.filter(([key]) => !CASH_MEMO.includes(key));
        const subtotal = heads.reduce((sum, [key]) => sum + (Number(items[key]?.a) || 0), 0);
        return (group.g ? `<div class="cs-value cs-group"><dt>${esc(group.g)}</dt><dd>${amount(subtotal)}</dd></div>` : "")
          + heads.map(([key, label]) => line(cashHead(key, label), Number(items[key]?.a) || 0)).join("");
      }).join("")}</dl></section>`;
    const transferPanel = record && (CASH_MEMO.some(key => transfers[key] || items[key]?.accs?.length)) ? `
      <section class="card csec cs-transfers"><div class="csh"><h3>${bi("ব্যাংক ট্রান্সফার", "Bank transfers")}</h3></div>
      <p class="mut sm">${bi("হাতে নগদের হিসাবে অন্তর্ভুক্ত। মোট প্রাপ্তি ও পরিশোধে ধরা হয় না।", "Included in expected cash. Excluded from receipt and payment totals.")}</p>
      <div class="cs-two">${CASH_MEMO.map((key, index) => `<dl>${line(index ? bi("ব্যাংকে জমা", "Bank deposits") : bi("ব্যাংক থেকে উত্তোলন", "Bank withdrawals"), transfers[key])}
        ${(items[key]?.accs || []).map(a => line(a.c || bi("A/C নেই", "Account missing"), value(a.a))).join("")}</dl>`).join("")}</div></section>` : "";
    const noRecord = !record && bookRead.status === "fulfilled" && legacyRead.status === "fulfilled";
    const counted = bi("গুনে পাওয়া নগদ", "Counted cash"), expected = bi("হিসাবের নগদ", "Expected cash");
    body.innerHTML = `
      <div class="card cs-source"><div role="status"><strong>${source}</strong><span class="tag ${record?.status === "final" ? "ok" : ""}">${status}</span><time datetime="${day}">${dmy(day)}</time></div>
      ${book?.updated_at ? `<small class="mut">${bi("সর্বশেষ আপডেট", "Last updated")} · ${esc(cbRegisterDate(book.updated_at))}</small>` : ""}</div>
      ${noRecord ? `<section class="card empty cs-empty"><strong>${bi("এই তারিখে কোনো ক্যাশ এন্ট্রি নেই", "No cash entries for this date")}</strong>
        ${$("#cs-book", v) ? `<a id="cs-open-book" href="#/cash" class="btn">${ico("book")} ${bi("ক্যাশ খাতা", "Cash Book")}</a>` : ""}</section>` : ""}
      <div class="cs-metrics">${[[expected, amount(expectedCash), ""], [counted, amount(countedCash), ""],
        [bi("নগদে পার্থক্য", "Cash difference"), diffLabel(cashDiff), cashDiff == null ? "" : cashDiff === 0 ? "gr" : cashDiff < 0 ? "rd" : "am"],
        [bi("সেভ করা ব্যাংক ক্লোজিং", "Saved bank closing"), amount(closingBank), "",
          closingBank == null ? "" : Object.keys(savedBank).length + " " + bi("A/C", "accounts")]].map(([label, n, tone, detail]) =>
        `<div class="card"><span>${label}</span><strong class="num ${tone}">${n}</strong>${detail ? `<span>${detail}</span>` : ""}</div>`).join("")}</div>
      ${notices.length ? `<section class="card cbchk ${notices.some(x => x.lv === "err") ? "err" : notices.some(x => x.lv === "warn") ? "warn" : ""}">${cbChecksHtml(notices)}</section>` : ""}
      <div class="cs-two"><section class="card csec c-open"><div class="csh"><h3>${bi("শুরুর ব্যালেন্স", "Opening Balance")}</h3><b class="num">${amount(openingTotal)}</b></div>
        <dl>${line(bi("শুরুর নগদ", "Opening cash"), openingCash)}
        ${line(bi("শুরুর ব্যাংক", "Opening bank"), openingBank, openingBank != null && (book || legacy?.opening_bank == null) && prevBankRead.value?.date ? dmy(prevBankRead.value.date) : "")}</dl></section>
        <section class="card csec c-close"><div class="csh"><h3>${bi("ক্লোজিং ব্যালেন্স", "Closing Balance")}</h3><b class="num">${amount(recordedTotal)}</b></div>
        <dl>${line(bi("হিসাবের মোট ক্লোজিং", "Expected combined closing"), expectedTotal)}
        ${line(bi("গুনে পাওয়া নগদ + সেভ করা ব্যাংক", "Counted cash + saved bank"), recordedTotal)}
        ${line(bi("মোট ক্লোজিংয়ের পার্থক্য", "Combined difference"), combinedDiff)}
        ${!book && legacy?.closing != null ? line(bi("পুরোনো রেকর্ডের ক্লোজিং", "Historical closing"), value(legacy.closing)) : ""}</dl>
        ${record?.remarks ? `<p class="mut sm cs-remarks">${esc(record.remarks)}</p>` : ""}</section></div>
      ${record ? `<div class="cs-two">${side("receipt", receiptLabel, "c-rec", totals.r)}${side("payment", paymentLabel, "c-pay", totals.p)}</div>` : ""}
      ${transferPanel}`;
    $("#cs-open-book", body)?.addEventListener("click", () => sessionStorage.setItem("nabiad_cash_date", day));
  }
  refresh.onclick = draw;
  bindDateNav(v, "cs", draw);
  await draw();
  return () => { ++revision; };
}
/* =================== v6: CASH — summary board / history =================== */
const cashPeriod = F => pbRange(F);
const cashErr = e => /relation|does not exist|schema cache|not find/i.test(e.message || "") ? "ক্যাশ টেবিল নেই — Supabase-এ schema_v3.sql চালাতে হবে" : isNetErr(e) ? "ইন্টারনেট নেই" : (e.message || String(e));
async function vCashSum(v) {
  const F = pbInit("month");
  v.innerHTML = head("ক্যাশ সামারি", `${repBtns("cm")}<button class="btn" id="cm-x">${ico("dl")} Excel</button>${S.me.role !== "boss" ? `<a class="btn pri" href="#/cash">${ico("plus")} আজকের রেকর্ড</a>` : ""}`) + `<div class="card tbar noprint">${pbBar("cm", F)}</div><div class="card rep-wrap"><div class="rep-scroll"><div id="cm-out"></div></div></div>`;
  let rows = [], drawSeq = 0;
  async function draw() {
    const seq = ++drawSeq, [f, t] = cashPeriod(F), out = $("#cm-out", v); out.innerHTML = `<div class="card"><div class="skel" style="height:120px"></div></div>`;
    try { rows = await cashGroupedRange(f, t); } catch (e) { if (seq !== drawSeq || !out.isConnected) return; out.innerHTML = `<div class="alert rd">${esc(cashErr(e))}</div>`; return; }
    if (seq !== drawSeq || !out.isConnected) return;
    const fin = rows.filter(r => r.status === "final"), R = fin.reduce((s, r) => s + (+r.total_receipt || 0), 0), P = fin.reduce((s, r) => s + (+r.total_payment || 0), 0), last = fin[fin.length - 1], first = fin[0];
    let miss = 0; for (let d = f; d <= (t > today() ? today() : t); d = addDays(d, 1)) if (!isFri(d) && !rows.some(r => r.date === d)) miss++;
    const drafts = rows.filter(r => r.status !== "final");
    const note = [drafts.length ? `${drafts.length} Draft record` : "", miss ? `${miss} working day(s) without a record` : ""].filter(Boolean).join(" · ");
    out.innerHTML = repSheet("cm-in", "Cash Summary · ক্যাশ সামারি", f, t,
      repKpi([[`Total Receipt · avg ${money0(fin.length ? R / fin.length : 0)}/day`, "৳ " + money0(R), "k3"], [`Total Payment · avg ${money0(fin.length ? P / fin.length : 0)}/day`, "৳ " + money0(P), "k2"], [`Net · ${fin.length} final days`, (R - P >= 0 ? "+" : "−") + money0(Math.abs(R - P)), "k1"], [last ? `Last Closing · ${dmy(last.date)}` : "Last Closing", "৳ " + money0(last?.closing), ""]]),
      repTwo(`<div class="dcs-box"><div class="dcs-t">Daily Receipt vs Payment</div>${repLine([{ v: fin.map(r => +r.total_receipt || 0), c: "#10b981", n: "Receipt" }, { v: fin.map(r => +r.total_payment || 0), c: "#f43f5e", n: "Payment" }], 80)}</div>`, `<div class="dcs-box"><div class="dcs-t">Closing &amp; Cash in Hand</div>${repLine([{ v: fin.map(r => +r.closing || 0), c: "#2e6f95", n: "Closing" }, { v: fin.map(r => +r.cash_in_hand || 0), c: "#f59e0b", n: "Cash in hand" }], 80)}</div>`) +
      repOne(repBox(`Daily History (${rows.length})`, ["Date", "Opening", "Receipt", "Payment", "Closing", "Cash in hand", "Bank", "Status"], [...rows].reverse().map(r => `<tr><td class="cd">${dmy(r.date)} <span class="mut">${new Date(r.date + "T00:00").toLocaleDateString("en-GB", { weekday: "short" })}</span></td><td class="r num">${r.opening_bank == null ? "—" : money0(+r.opening_cash + +r.opening_bank)}</td><td class="r num gr">${money0(r.total_receipt)}</td><td class="r num rd">${money0(r.total_payment)}</td><td class="r num b">${r.closing == null ? "—" : money0(r.closing)}</td><td class="r num">${r.cash_in_hand == null ? "—" : money0(r.cash_in_hand)}</td><td class="r num">${r.cash_in_hand == null || r.closing == null ? "—" : money0(r.closing - r.cash_in_hand)}</td><td class="r">${r.status === "final" ? "Final" : "Draft"}</td></tr>`).join(""))), note);
    dcFit(v, "cm-in");
  }
  pbBind(v, "cm", F, draw); const unb = repBind(v, "cm", "cm-in", () => `Cash_Summary_${cashPeriod(F).join("_")}`, () => { const [a, b] = cashPeriod(F); return `Cash summary ${dmy(a)} → ${dmy(b)}`; });
  $("#cm-x", v).onclick = () => rows.length ? exportXlsx({ Daily: [["Date", "Opening Cash", "Opening Bank", "Receipt", "Payment", "Closing", "Cash in hand", "Bank", "Status", "By", "Remarks"], ...rows.map(r => [dmy(r.date), +r.opening_cash, r.opening_bank ?? "", +r.total_receipt, +r.total_payment, r.closing ?? "", r.cash_in_hand == null ? "" : +r.cash_in_hand, r.cash_in_hand == null || r.closing == null ? "" : r.closing - r.cash_in_hand, r.status, r.entered_by || "", r.remarks || ""])] }, `Cash_Summary_${today()}.xlsx`) : toast("ডাটা নেই", "err");
  await draw(); return unb;
}
/* read-only view of one day (used by Boss, who cannot open the entry page) */

/* =================== v6: CASH — reports (category breakdown) =================== */
async function vCashRep(v) {
  const routeToken = ROUTE_TOK;
  await cashGroupLoad();
  if (routeToken !== ROUTE_TOK) return;
  const F = pbInit("month");
  v.innerHTML = head("ক্যাশ রিপোর্ট", `${repBtns("cr")}<button class="btn" id="cr-x">${ico("dl")} Excel</button>`) + `<div class="card tbar noprint">${pbBar("cr", F)}</div><div class="card rep-wrap"><div class="rep-scroll"><div id="cr-out"></div></div></div>`;
  let cur = null, drawSeq = 0;
  async function draw() {
    const seq = ++drawSeq, [f, t] = cashPeriod(F), out = $("#cr-out", v); out.innerHTML = `<div class="card"><div class="skel" style="height:120px"></div></div>`;
    let rows; try { rows = (await cashGroupedRange(f, t)).filter(r => r.status === "final").map(r => ({ ...r, items: cashItems(r.items) })); } catch (e) { if (seq !== drawSeq || !out.isConnected) return; out.innerHTML = `<div class="alert rd">${esc(cashErr(e))}</div>`; return; }
    if (seq !== drawSeq || !out.isConnected) return;
    if (!rows.length) { out.innerHTML = `<div class="card empty">এই সময়ে কোনো ফাইনাল ক্যাশ রেকর্ড নেই</div>`; cur = null; return; }
    const cat = k => rows.reduce((s, r) => s + (+r.items?.[k]?.a || 0), 0), days = k => rows.filter(r => +r.items?.[k]?.a).length;
    const R = rows.reduce((s, r) => s + +r.total_receipt, 0), P = rows.reduce((s, r) => s + +r.total_payment, 0);
    const block = (t, title, tot) => repBox(title, ["Category", "Days", "Amount", "%"], CASH_SUM_KEYS(t).map(k => { const a = cat(k); return `<tr><td>${esc(cashLabel(k))}</td><td class="r num">${days(k) || "—"}</td><td class="r num ${a ? "b" : "z"}">${money0(a)}</td><td class="r num">${tot ? (a / tot * 100).toFixed(2) : "0.00"}</td></tr>`; }).join("") + CASH_MEMO.filter(k => CASH_KEYS(t).includes(k)).map(k => `<tr class="mut"><td>${esc(cashLabel(k))} <span class="xs">(${bi("ট্রান্সফার — মোটে নেই", "transfer — not in total")})</span></td><td class="r num">${days(k) || "—"}</td><td class="r num">${money0(cat(k))}</td><td class="r num">—</td></tr>`).join(""), `<tr class="tot"><td>TOTAL</td><td></td><td class="r num">${money0(tot)}</td><td class="r num">100.00</td></tr>`);
    const months = [...new Set(rows.map(r => r.date.slice(0, 7)))].sort(), mName = m => (LANG === "en" ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] : BN_M)[+m.slice(5) - 1] + " " + m.slice(2, 4);
    const mcat = (m, k) => rows.filter(r => r.date.startsWith(m)).reduce((s, r) => s + (+r.items?.[k]?.a || 0), 0);
    cur = { f, t, rows, cat, months, mcat };
    out.innerHTML = repSheet("cr-in", "Cash Report · ক্যাশ রিপোর্ট", f, t,
      repKpi([["Total Receipt", "৳ " + money0(R), "k3"], ["Total Payment", "৳ " + money0(P), "k2"], ["Net (Receipt − Payment)", (R - P >= 0 ? "+" : "−") + money0(Math.abs(R - P)), "k1"], ["Final Days", rows.length, ""]]),
      repTwo(block("receipt", "Receipt — by Category", R), block("payment", "Payment — by Category", P)) +
      (months.length > 1 ? repOne(repBox("By Month", ["Category", ...months.map(mName), "Total"], ["receipt", "payment"].map(t => CASH_SUM_KEYS(t).map(k => `<tr><td>${esc(cashLabel(k))}</td>${months.map(m => `<td class="r num">${money0(mcat(m, k)) || "—"}</td>`).join("")}<td class="r num b">${money0(cat(k))}</td></tr>`).join("") + `<tr class="tot"><td>Total ${t === "receipt" ? "Receipt" : "Payment"}</td>${months.map(m => `<td class="r num">${money0(CASH_SUM_KEYS(t).reduce((q, k) => q + mcat(m, k), 0))}</td>`).join("")}<td class="r num">${money0(t === "receipt" ? R : P)}</td></tr>`).join(""))) : ""));
    dcFit(v, "cr-in");
  }
  pbBind(v, "cr", F, draw); const unb = repBind(v, "cr", "cr-in", () => `Cash_Report_${cur ? cur.f + "_" + cur.t : today()}`, () => cur ? `Cash report ${dmy(cur.f)} → ${dmy(cur.t)}` : "");
  $("#cr-x", v).onclick = () => { if (!cur) return toast("ডাটা নেই", "err"); const all = [...CASH_KEYS("receipt"), ...CASH_KEYS("payment")]; exportXlsx({ Categories: [["Type", "Category", "Amount"], ...all.map(k => [cashType(k), cashLabel(k), cur.cat(k)])], Monthly: [["Category", ...cur.months, "Total"], ...all.map(k => [cashLabel(k), ...cur.months.map(m => cur.mcat(m, k)), cur.cat(k)])] }, `Cash_Report_${cur.f}_${cur.t}.xlsx`); };
  await draw(); return unb;
}

/* =================== Cash Register and Tally vouchers =================== */
Object.assign(SbAPI, {
  async cashTallyRange(from, to) {
    const data = await fetchPaged(count => sb.from("cash_tally_vouchers").select("date,type,ref,ledger,amount", count ? { count: "exact" } : undefined)
      .gte("date", from).lte("date", to).order("date", { ascending: false }).order("type").order("ref"));
    return data.map(({ date, type, ref, ledger, amount }) => ({ date, type, ref, led: ledger, a: Number(amount), source: "tally" }));
  },
  async importCashTally(records) {
    const vouchers = records.map(({date,type,ref,led,a}) => ({date,type,ref,led,a}));
    const { data, error } = await sb.rpc("import_cash_tally", {vouchers});
    if (error) throw error;
    return data;
  }
});
Object.assign(DemoAPI, {
  async cashTallyRange(from, to) { return (demoStore.tally || []).filter(row => row.date >= from && row.date <= to); }
});
const tallyLedgerKey = name => String(name ?? "").trim().toLowerCase();
function tallyPurpose(row, ledgers) {
  const match = ledgers.get(tallyLedgerKey(row.led));
  if (!match || match.active === false) return "";
  const category = cashCategory(row.type === "receipt" ? match.cat_r : match.cat_p);
  return CASH_KEYS(row.type).includes(category) ? category : "";
}
function cashCheckerLedgerLabels(ledgers) {
  const byGroup = new Map();
  for (const row of ledgers.values()) {
    const led = row.name?.trim();
    if (!led) continue;
    for (const type of ["receipt", "payment"]) {
      const group = tallyPurpose({led, type}, ledgers);
      if (!group || CASH_MEMO.includes(group)) continue;
      byGroup.set(group, byGroup.has(group) ? "" : led);
    }
  }
  return byGroup;
}
const tallySchemaMissing = error => ["42P01", "42883", "PGRST202", "PGRST205"].includes(error?.code);
async function cashTallyImport(file) {
  const records = await cashTallyRows(file);
  const dates = records.map(r => r.date).sort();
  if (!ask(bi(`${money0(records.length)}টি voucher import করবেন? ${dmy(dates[0])} থেকে ${dmy(dates.at(-1))}।`,
    `Import ${money0(records.length)} vouchers from ${dmy(dates[0])} to ${dmy(dates.at(-1))}?`))) return null;
  const count = await API.importCashTally(records);
  await cbLedLoad(true);
  return count;
}
async function cashTallyRows(file) {
  if (file.size > 32 * 1024 * 1024) throw new Error(bi("ফাইলের সর্বোচ্চ আকার ৩২ MB।", "Choose a file up to 32 MB."));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
  let records;
  try { records = JSON.parse(new TextDecoder(encoding, {fatal: true}).decode(bytes))?.lvbody?.dspvchdetail; } catch { }
  if (!Array.isArray(records) || !records.length) throw new Error(bi("Tally Cash Book JSON-এ voucher পাওয়া যায়নি।", "No voucher rows found in the Tally Cash Book JSON."));
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const keys = new Set();
  return records.map((row, i) => {
    const type = row?.dspvchtype === "Rcpt" ? "receipt" : row?.dspvchtype === "Pymt" ? "payment" : "";
    const parts = /^(\d{1,2})-([a-z]{3})-(\d{2}|\d{4})$/i.exec(String(row?.dspvchdate ?? "").trim());
    const month = parts ? months.indexOf(parts[2].toLowerCase()) + 1 : 0;
    const date = month ? `${parts[3].length === 2 ? "20" + parts[3] : parts[3]}-${pad(month)}-${pad(Number(parts[1]))}` : "";
    const amount = type === "receipt" ? -row?.dspvchdramt : row?.dspvchcramt;
    const raw = type === "receipt" ? row?.dspvchdramt : row?.dspvchcramt;
    const led = typeof row?.dspvchledaccount === "string" ? row.dspvchledaccount.trim() : "";
    if (!type || !validChequeDate(date) || typeof raw !== "number" || !Number.isSafeInteger(Math.round(amount * 100)) || amount < 0 || !led) {
      throw new Error(bi(`${i + 1} নম্বর voucher লাইনে অসমর্থিত তথ্য আছে।`, `Unsupported data in voucher row ${i + 1}.`));
    }
    // An expanded voucher still has one top-level total. Its child entries are not separate cash movements.
    const ref = String(row.dspvchnumber?.dspvchnumber?.dspexplvchnumber ?? "").trim();
    const key = JSON.stringify([date,type,ref]);
    if (!ref || ref.length > 160 || led.length > 300 || keys.has(key)) {
      throw new Error(bi(`${i + 1} নম্বর লাইনে voucher no অনুপস্থিত, পুনরাবৃত্ত বা তথ্য বেশি দীর্ঘ।`,
        `Voucher row ${i + 1} has a missing or repeated voucher number or an overlong field.`));
    }
    keys.add(key);
    return {date, type, a: Math.round(amount * 100) / 100, led, ref, source: "tally"};
  });
}
/* v6.231 Cash Ledger: day reconcile and by-ledger views. App side = the day's Cash Book (or Cash Review totals
   when a day has no Cash Book); Tally side = Cash-ledger Receipt/Payment vouchers of Nabiad-Cash & Bank
   (cash_tally_vouchers, filled from the Bridge mirror). v6.232: bank deposit/withdrawal lines (memo) are compared too,
   because Tally posts them as cash Receipt/Payment vouchers against the bank ledger; closing = counted cash in hand. */
const CL_VIEW_KEY = "nabiad_cl_view";
const clRef = r => { const s = String(r ?? "").trim(), m = s.match(/no\.?\s*:?\s*([\w\/-]+)/i); return (m ? m[1] : s).toLowerCase(); };
const clAppLines = b => [["r", "receipt"], ["p", "payment"]].flatMap(([side, type]) => (b?.lines?.[side] || []).filter(l => +l.a && !l.x)
  .map(l => ({ date: b.date, type, a: +l.a, led: l.n || "", ref: l.ref || "", k: cashCategory(l.k), n: l.note || "", accounts: l.c || "", side })));
/* pair one day's app lines with its Tally vouchers: voucher no + amount, ledger + amount, voucher no (amount differs), amount only */
function clMatch(app, tally) {
  const A = app.map(x => ({ x, used: false })), T = tally.map(x => ({ x, used: false })), out = [];
  const same = (p, q) => Math.abs(p.a - q.a) < 0.5, ref = (p, q) => !!p.ref && clRef(p.ref) !== "" && clRef(p.ref) === clRef(q.ref), led = (p, q) => tallyLedgerKey(p.led) === tallyLedgerKey(q.led);
  const pass = (fit, st) => { for (const a of A) { if (a.used) continue; const t = T.find(t => !t.used && t.x.type === a.x.type && fit(a.x, t.x)); if (t) { a.used = t.used = true; out.push({ st, a: a.x, t: t.x }); } } };
  pass((p, q) => ref(p, q) && same(p, q), "ok");
  pass((p, q) => led(p, q) && same(p, q), "ok");
  pass(ref, "amt");
  pass(same, "name");
  A.filter(a => !a.used).forEach(a => out.push({ st: "app", a: a.x }));
  T.filter(t => !t.used).forEach(t => out.push({ st: "tally", t: t.x }));
  out.forEach(m => { if (m.a) m.a.tm = m.st; });
  const ord = { amt: 0, name: 1, app: 2, tally: 3, ok: 4 };
  return out.sort((p, q) => ord[p.st] - ord[q.st] || (p.a || p.t).type.localeCompare((q.a || q.t).type) || (q.a || q.t).a - (p.a || p.t).a);
}
function clDays(records, books, tally) {
  const rec = new Map(records.map(r => [r.date, r])), bk = new Map(books.map(b => [b.date, b])), tl = new Map();
  tally.forEach(t => { if (!tl.has(t.date)) tl.set(t.date, []); tl.get(t.date).push(t); });
  const sum = (L, type) => L.filter(l => l.type === type).reduce((s, l) => s + l.a, 0);
  return [...new Set([...rec.keys(), ...bk.keys(), ...tl.keys()])].sort().map(date => {
    const r = rec.get(date), b = bk.get(date), useBook = cashUseBook(b, r) && clAppLines(b).length > 0, src = useBook ? b : r || null;
    const all = useBook ? clAppLines(b) : [], memo = all.filter(l => CASH_MEMO.includes(l.k));
    memo.forEach(l => l.memo = true);
    const T = tl.get(date) || [], items = t => CASH_KEYS(t).reduce((s, k) => s + (+r?.items?.[k]?.a || 0), 0);
    const ar = useBook ? sum(all, "receipt") : r ? items("receipt") : 0, ap = useBook ? sum(all, "payment") : r ? items("payment") : 0;
    const memoIn = useBook ? sum(memo, "receipt") : r ? +r.items?.bank_in?.a || 0 : 0, memoOut = useBook ? sum(memo, "payment") : r ? +r.items?.bank_out?.a || 0 : 0;
    const open = src && src.opening_cash != null ? +src.opening_cash : null, calc = open == null ? null : open + ar - ap;
    const hand = src?.cash_in_hand != null ? +src.cash_in_hand : null;
    const tr = sum(T, "receipt"), tp = sum(T, "payment");
    const state = !src ? "noApp" : !T.length ? "noTally" : Math.abs(ar - tr) < 0.5 && Math.abs(ap - tp) < 0.5 ? "ok" : "diff";
    return { date, src: useBook ? "book" : r ? "checker" : "", st: src?.status || "", by: src?.entered_by || "", open, ar, ap, memoIn, memoOut, totR: ar, totP: ap,
      close: hand ?? calc, calc, hand, tr, tp, tn: T.length, app: all, memo, tally: T, state };
  });
}
async function vRegister(v) {
  const routeToken = ROUTE_TOK;
  const date = sessionStorage.getItem("nabiad_register_date");
  sessionStorage.removeItem("nabiad_register_date");
  await cashGroupLoad();
  if (routeToken !== ROUTE_TOK) return;
  const F = { ...pbInit("month"), ...(date ? { m: "day", d: date } : {}), q: "", type: "", k: "", diff: false };
  const canMap = ["admin","staff"].includes(S.me.role) && moduleOpen("cash");
  const canToggleLedger = S.me.role === "admin";   /* v6.229: only the Admin switches ledgers on/off */
  const ledgerTypes = { r: ["receipt", bi("প্রাপ্তি", "Receipt")], p: ["payment", bi("পরিশোধ", "Payment")], both: ["both", bi("উভয়", "Both")] };
  const ledgerHeadings = [bi("আইডি", "ID"), bi("ধরন", "Type"), bi("লেজার", "Ledger"), bi("খাত", "Purpose / Group"), bi("তারিখ", "Date"), bi("অবস্থা", "Status")];
  const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "2-digit", year: "numeric" });
  const ledgerDate = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)).replaceAll("/", "-") : "";
  const ungrouped = bi("খাত নির্ধারিত নয়","Unmapped");
  const categoryTotal = bi("খাতের মোট", "Category total");
  const mappedCategoryTotal = bi("ম্যাপ করা লেজার · খাতের মোট", "Mapped ledger · category total");
  const sources = { checker: bi("ক্যাশ যাচাই", "Cash Review"), book: bi("ক্যাশ খাতা", "Cash Book"), tally: "Tally" };
  const all = bi("সব", "All");
  v.innerHTML = head("ক্যাশ লেজার", `${S.me.role === "admin" ? `<button type="button" class="btn pri" id="rg-list">${ico("list")} ${bi("লেজার তালিকা", "Ledger list")}</button>` : ""}${canMap ? `<button type="button" class="btn" id="rg-map">${ico("sliders")} ${bi("লেজার ম্যাপ", "Map Ledgers")}</button>` : ""}<button type="button" class="btn" id="rg-x">${ico("dl")} Excel</button>`) +
    `<div class="card tbar rg-tools noprint">
       <div class="rg-source chips cl-views" id="rg-source" role="group" aria-label="${bi("দেখার ধরন", "View")}">
         ${[["days", "cal", bi("দিনের হিসাব", "Day by day")], ["byled", "ledger", bi("লেজার অনুযায়ী", "By ledger")], ["app", "list", bi("সব লাইন", "All lines")], ["tally", "book", bi("Tally ভাউচার", "Tally vouchers")], ["ledgers", "sliders", bi("লেজার তালিকা", "Ledger list")], ["icmap", "link", bi("ইন্টার-কোম্পানি ম্যাপ", "Inter-company map")]].map(([k, ic, l]) => `<button type="button" class="chip" data-rg-view="${k}" aria-pressed="false">${ico(ic)} ${l}</button>`).join("")}
       </div>
       <div id="rg-period">${pbBar("rg", F)}</div>
       <div class="rg-filters">
         <div><label class="f" for="rg-q" id="rg-query-label">${bi("লেজার, voucher, নোট বা অঙ্ক", "Ledger, voucher, note or amount")}</label><input class="in" id="rg-q" type="search" autocomplete="off"></div>
         <div><label class="f" for="rg-t">${bi("ধরন", "Type")}</label><select class="in" id="rg-t"><option value="">${all}</option><option value="receipt">Receipt</option><option value="payment">Payment</option></select></div>
         <div id="rg-purpose"><label class="f" for="rg-k">${bi("খাত", "Purpose")}</label><select class="in" id="rg-k"><option value="">${all}</option>${[...CASH_KEYS("receipt"), ...CASH_KEYS("payment")].map(k => `<option value="${k}">${esc(cashLabel(k))}</option>`).join("")}</select></div>
       </div>
     </div>
     <p class="iv-desc noprint" id="rg-desc"></p>
     <div id="rg-sum" class="rg-summary" role="status"></div>
     <div class="ir-viz noprint" id="rg-viz"></div>
     <div id="rg-notice"></div>
     <div class="card flush" id="rg-out"></div>
     <div class="cq-pager rg-pager" id="rg-pager" hidden><button type="button" class="btn" id="rg-prev">${bi("আগের", "Previous")}</button><span class="mut sm" id="rg-page"></span><button type="button" class="btn" id="rg-next">${bi("পরের", "Next")}</button></div>`;
  const g = id => $("#" + id, v), out = g("rg-out"), excel = g("rg-x");
  let source = "days", page = 0, version = 0, ready = false, lines = [], shown = [];
  let dayRows = [], bookLines = [], tallyLines = [], reviewDays = 0, bookDays = new Set();
  let ledgerMap = new Map(), checkerLabels = new Map(), ledgerRows = [], shownLedgers = [];
  const toggling = new Set();
  function setLedgers(list) {
    ledgerRows = list;
    ledgerMap = new Map(list.map(row => [tallyLedgerKey(row.name), row]));
    checkerLabels = cashCheckerLedgerLabels(ledgerMap);
  }
  const pageSize = 75;
  function showNotice(message) {
    g("rg-notice").innerHTML = message ? `<div class="alert am">${esc(message)}</div>` : "";
  }
  async function load() {
    const versionAtStart = ++version, [f, t] = cashPeriod(F);
    const current = () => out.isConnected && versionAtStart === version;
    page = 0; ready = false; shown = []; shownLedgers = []; excel.disabled = true;
    g("rg-sum").textContent = ""; g("rg-pager").hidden = true; showNotice("");
    out.innerHTML = `<div class="empty">${bi("লোড হচ্ছে…", "Loading…")}</div>`;
    if (source === "ledgers" || source === "icmap") {
      const result = await cbLedLoad(true);
      if (!current()) return;
      if (result.err) {
        out.innerHTML = `<div class="alert rd">${esc(bi("লেজার তালিকা লোড হয়নি। আবার চেষ্টা করুন।", "Ledger list could not load. Try again."))}</div>`;
        return;
      }
      setLedgers(result.list);
      ready = true;
      draw();
      return;
    }
    if (source === "tally") {
      try {
        const [rows, ledgers] = await Promise.all([API.cashTallyRange(f,t), cbLedLoad()]);
        if (!current()) return;
        setLedgers(ledgers.list);
        lines = rows;
        if (ledgers.err) showNotice(bi("লেজারের খাত লোড হয়নি। আবার চেষ্টা করুন।","Ledger mappings could not load. Try again."));
        else if (!rows.length) showNotice(bi("এই সময়ে Tally voucher নেই। Admin → Setup থেকে ইতিহাস import করা যায়।","No Tally vouchers for this period. Import history from Admin → Setup."));
      } catch (error) {
        if (current()) out.innerHTML = `<div class="alert rd">${esc(tallySchemaMissing(error) ? bi("Tally history এখনো চালু হয়নি।","Tally history is not configured yet.") : cashErr(error))}</div>`;
        return;
      }
    } else {
      try {
        const [rows, allBooks, ledgers, tallyRows] = await Promise.all([
          API.cashRange(f, t).then(rows => rows.map(r => ({ ...r, items: cashItems(r.items) }))),
          API.cbRange(f, t).catch(() => null),
          cbLedLoad(),
          API.cashTallyRange(f, t).catch(() => null)
        ]);
        if (!current()) return;
        setLedgers(ledgers.list);
        /* v6.231: day reconcile, by-ledger comparison and each Cash Book line's Tally match */
        dayRows = clDays(rows, allBooks || [], tallyRows || []);
        dayRows.forEach(d => { if (d.src === "book") clMatch(d.app, d.tally); });
        bookDays = new Set(dayRows.filter(d => d.src === "book").map(d => d.date));
        bookLines = dayRows.flatMap(d => d.app); tallyLines = tallyRows || []; reviewDays = dayRows.filter(d => d.src === "checker").length;
        const checkerDays = new Map(rows.map(r => [r.date, r]));
        const books = (allBooks || []).filter(b => ["r", "p"].some(tt => (b.lines?.[tt] || []).some(l => +l.a && !l.x)) && !(checkerDays.get(b.date)?.status === "final" && b.status !== "final"));
        const diffs = books.filter(b => {
          const c = checkerDays.get(b.date);
          if (c?.status !== "final" || b.status !== "final") return false;
          return [["r", "receipt"], ["p", "payment"]].some(([side, type]) => {
            const bookTotal = (b.lines?.[side] || []).filter(l => !l.x && !CASH_MEMO.includes(l.k)).reduce((sum, l) => sum + (+l.a || 0), 0);
            const checkerTotal = CASH_SUM_KEYS(type).reduce((sum, k) => sum + (+c.items?.[k]?.a || 0), 0);
            return Math.abs(bookTotal - checkerTotal) > 0.5;
          });
        });
        if (tallyRows === null) showNotice(bi("Tally ভাউচার লোড হয়নি; শুধু অ্যাপের হিসাব দেখানো হচ্ছে।", "Tally vouchers could not load; showing app records only."));
        else if (allBooks === null) showNotice(bi("Cash Book লোড হয়নি। আপাতত Cash Review-এর খাতভিত্তিক মোট দেখানো হচ্ছে।", "Cash Book could not load. Showing Cash Review category totals."));
        else if (diffs.length) showNotice(bi("Cash Book ও Cash Review-এর মোটে অমিল · ", "Cash Book and Cash Review totals differ · ") + diffs.map(b => dmy(b.date)).join(", "));
        const fromChecker = rows.filter(r => !bookDays.has(r.date)).flatMap(r => Object.entries(r.items || {}).filter(([, it]) => +it?.a).map(([k, it]) => ({
          date: r.date, k, type: cashType(k), a: +it.a, led: "", n: it.n, x: it.x,
          accounts: Array.isArray(it.accs) ? [...new Set(it.accs.filter(z => z?.c && +z.a).map(z => z.c))].join(", ") : "",
          st: r.status, by: r.entered_by, source: "checker"
        })));
        const fromBook = dayRows.filter(d => d.src === "book").flatMap(d => d.app.map(l => ({ ...l,
          k: CASH_KEYS(l.type).includes(l.k) ? l.k : l.type === "receipt" ? "cz_oth" : "p_oth", x: "", st: d.st, by: d.by, source: "book", tm: l.tm })));
        lines = [...fromChecker, ...fromBook];
      } catch (e) {
        if (current()) out.innerHTML = `<div class="alert rd">${esc(cashErr(e))}</div>`;
        return;
      }
    }
    lines.sort((a, b) => b.date.localeCompare(a.date));
    ready = true; draw();
  }
  const resetPage = () => { page = 0; draw(); };
  function paginate(count) {
    const pages = Math.max(1, Math.ceil(count / pageSize));
    page = Math.min(page, pages - 1);
    g("rg-pager").hidden = pages === 1;
    g("rg-page").textContent = `${page + 1} / ${pages}`;
    g("rg-prev").disabled = page === 0;
    g("rg-next").disabled = page + 1 === pages;
    excel.disabled = !count;
    return page * pageSize;
  }
  function ledgerFields(row) {
    const [type, typeLabel] = ledgerTypes[row.kind] || ledgerTypes.both;
    const groupFields = [["receipt", cbLedCat(row, "r")], ["payment", cbLedCat(row, "p")]]
      .filter(([side, key]) => CASH_KEYS(side).includes(key));
    const groups = groupFields.map(([side, key]) => `${side === "receipt" ? ledgerTypes.r[1] : ledgerTypes.p[1]}: ${cbCatName(key)}`);
    const dates = [[bi("তৈরি", "Created"), ledgerDate(row.created_at)], [bi("আপডেট", "Updated"), ledgerDate(row.updated_at)]]
      .filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
    return { type, typeLabel, groupFields, groups, dates, id: String(row.id).padStart(2, "0") };
  }
  const rgHl = txt => typeof ivHl === "function" ? ivHl(txt, F.q) : esc(txt);
  const rgDesc = () => { const d = g("rg-desc"); if (!d) return; d.innerHTML = ico("info") + "<span>" + (source === "days" ? bi("প্রতিদিন: শুরুর নগদ → প্রাপ্তি → পরিশোধ → শেষ নগদ, আর অ্যাপের প্রাপ্তি/পরিশোধ (ব্যাংক জমা/উত্তোলনসহ) বনাম Tally-র Cash ভাউচার। শেষ নগদ = হাতে গোনা নগদ। দিনের উপর চাপলে ভাউচার ধরে মিল দেখা যায়।", "Each day: opening cash → receipts → payments → closing cash, and the app's receipts/payments (bank deposits/withdrawals included) against the Tally cash vouchers. Closing = counted cash in hand. Tap a day to see the vouchers paired.") : source === "byled" ? bi("প্রতিটি লেজারের মোট: অ্যাপের Cash Book বনাম Tally। অমিল লেজার আগে; চাপলে তারিখ ধরে লাইন দেখা যায়।", "Each ledger's totals: app Cash Book against Tally. Differences come first; tap a ledger to see its lines by date.") : source === "icmap" ? bi("Nabiad-Cash & Bank-এর যে লেজারগুলো অন্য কোম্পানির সাথে লেনদেনের, সেগুলো এক তালিকায়। ম্যাপ প্রতি মাসে করতে হয় না: একবার করলে সব মাসে কাজ করে। শুধু Admin ম্যাপ করতে, বদলাতে বা মুছতে পারে; প্রতিটি বদল Audit log-এ থাকে।", "The Nabiad-Cash & Bank ledgers that trade with another group company, in one list. A map is not monthly: set once, it is used for every month. Only the Admin maps, changes or removes one; every change is in the Audit log.") : source === "ledgers" ? bi("Tally-র সব লেজার আর প্রতিটি লেজার কোন খাতে (Purpose / Group) যায়। “খাত নির্ধারিত নয়” লেজারগুলোর voucher রিপোর্টে আলাদা থাকে — উপরের “লেজার খাত নির্ধারণ” থেকে ঠিক করুন।", "Every Tally ledger and the purpose / group it maps to. Vouchers of “Unmapped” ledgers stay separate in reports — fix them with “Ledger → Purpose/Group” above.") : source === "tally" ? bi("Tally থেকে import করা Cash Book voucher — লেজারের খাত অনুযায়ী সাজানো।", "Cash Book vouchers imported from Tally, grouped by each ledger's purpose.") : bi("অ্যাপে লেখা ক্যাশের হিসাব: যেদিন Cash Book আছে সেদিনের লেজারভিত্তিক লাইন, না থাকলে Cash Review-এর খাতভিত্তিক মোট।", "Cash recorded in the app: ledger lines from the Cash Book where a day has one, otherwise the Cash Review category totals.")) + ` <kbd>/</kbd> ${bi("চাপলে সার্চ", "to search")}</span>`; };
  const tile = (label, value, cls, attr = "") => `<${attr ? `button type="button" ${attr}` : "div"} class="card${attr ? " rg-click" : ""}"><span class="mut sm">${label}</span><strong class="${cls}">${value}</strong></${attr ? "button" : "div"}>`;
  function rgViz(rows) {
    const box = g("rg-viz"); if (!box) return;
    if (source === "ledgers" || !rows.length) { box.innerHTML = ""; return; }
    const grp = type => { const m = new Map(); rows.filter(l => l.type === type).forEach(l => { const k = l.k || "unmapped", o = m.get(k) || { k, n: 0, amt: 0 }; o.n++; o.amt += l.a; m.set(k, o); }); return [...m.values()].sort((a, b) => b.amt - a.amt).slice(0, 7); };
    const bars = (arr, color) => { const mx = Math.max(1, ...arr.map(x => x.amt)); return arr.length ? `<ul class="ir-hb">${arr.map(x => `<li><button type="button" data-rgk="${esc(x.k)}" class="${F.k === x.k ? "on" : ""}" title="${esc(x.k === "unmapped" ? ungrouped : cashLabel(x.k))} · ${x.n} · ৳ ${money0(x.amt)}"><span class="ir-hl">${esc(x.k === "unmapped" ? ungrouped : cashLabel(x.k))}</span><i><s style="width:${(x.amt / mx * 100).toFixed(1)}%;background:${color}"></s></i><b class="num">${dcLakh(x.amt)}</b></button></li>`).join("")}</ul>` : `<div class="empty iv-empty">${bi("কিছু নেই", "Nothing")}</div>`; };
    const days = [...rows.reduce((m, l) => { const o = m.get(l.date) || { r: 0, p: 0 }; o[l.type === "receipt" ? "r" : "p"] += l.a; return m.set(l.date, o); }, new Map())].sort((a, b) => a[0].localeCompare(b[0])), mx = Math.max(1, ...days.flatMap(([, o]) => [o.r, o.p]));
    box.innerHTML = dcVcard(bi("প্রাপ্তি — খাত অনুযায়ী", "Receipts by purpose"), bi("ক্লিক করলে সেই খাত বাছাই হবে", "Click to filter by purpose"), bars(grp("receipt"), "linear-gradient(90deg,#10b981,#34d399)"))
      + dcVcard(bi("পরিশোধ — খাত অনুযায়ী", "Payments by purpose"), bi("ক্লিক করলে সেই খাত বাছাই হবে", "Click to filter by purpose"), bars(grp("payment"), "linear-gradient(90deg,#ef4444,#f97316)"))
      + (days.length > 1 ? dcVcard(bi("দিন অনুযায়ী প্রাপ্তি বনাম পরিশোধ", "Receipts vs payments per day"), `${days.length} ${bi("দিন", "days")}`, `<div class="rg-days">${days.map(([d, o]) => `<span title="${dmy(d)} · Receipt ৳ ${money0(o.r)} · Payment ৳ ${money0(o.p)}"><i class="r" style="--h:${(o.r / mx * 100).toFixed(1)}%"></i><i class="p" style="--h:${(o.p / mx * 100).toFixed(1)}%"></i></span>`).join("")}</div><div class="iv-bx"><span>${dmy(days[0][0])}</span><span>${dmy(days.at(-1)[0])}</span></div>`) : "");
  }
  const ledgerStatus = active => active ? bi("চালু", "Active") : bi("নিষ্ক্রিয়", "Inactive");
  const ledgerCmp = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
  function drawLedgers() {
    const query = chequeSearchKey(F.q);
    shownLedgers = ledgerRows.map(row => ({ row, ...ledgerFields(row) })).filter(ledger => {
      const matchesGroup = !F.k || (F.k === "unmapped" ? !ledger.groupFields.length : ledger.groupFields.some(([, key]) => key === F.k));
      return matchesGroup && (!F.type || F.type === ledger.type) &&
        (!query || chequeSearchKey([ledger.id, ledger.row.name, ...ledger.groups].join(" ")).includes(query));
    });
    shownLedgers.sort((x, y) => ledgerCmp(x.row.name || "", y.row.name || ""));
    const first = paginate(shownLedgers.length);
    const activeCount = shownLedgers.filter(l => l.row.active !== false).length;
    const unm = shownLedgers.filter(l => !l.groupFields.length).length;
    g("rg-sum").innerHTML = tile(bi("লেজার", "Ledgers"), shownLedgers.length, "") + tile(bi("চালু", "Active"), activeCount, "gr") + tile(bi("নিষ্ক্রিয়", "Inactive"), shownLedgers.length - activeCount, "rd") + tile(bi("খাত নির্ধারিত নয়", "Unmapped"), unm, unm ? "am" : "", `data-rgk="unmapped" title="${bi("ক্লিক করলে শুধু এগুলো", "Click to show only these")}"`);
    rgViz([]); rgDesc();
    const details = values => values.length ? values.map(value => `<div>${esc(value)}</div>`).join("") : "—";
    out.innerHTML = `<div class="tw cards"><table class="rg-table rg-ledgers"><colgroup><col class="c-id"><col class="c-type"><col class="c-name"><col class="c-grp"><col class="c-date"><col class="c-st"></colgroup><thead><tr>${ledgerHeadings.map(label => `<th scope="col">${esc(label)}</th>`).join("")}</tr></thead><tbody>
      ${shownLedgers.slice(first, first + pageSize).map(({ row, id, typeLabel, groups, dates }) => {
        const active = row.active !== false, status = ledgerStatus(active);
        const tag = active ? "au-insert" : "au-delete";
        const act = active ? bi("নিষ্ক্রিয় করুন", "Disable") : bi("সক্রিয় করুন", "Activate");
        const control = canToggleLedger
          ? `<button type="button" class="tgl ${active ? "on" : "off"}" data-rg-ledger="${esc(row.id)}" aria-pressed="${active}" title="${esc(active ? bi("নিষ্ক্রিয় করতে ক্লিক করুন", "Click to disable") : bi("সক্রিয় করতে ক্লিক করুন", "Click to activate"))}" aria-label="${esc(`${act} · ${row.name}`)}"${toggling.has(String(row.id)) ? " disabled" : ""}>${esc(status)}</button>`
          : `<span class="tag ${tag}">${esc(status)}</span>`;
        return `<tr><td class="num">${esc(id)}</td><td><span class="tag ty-${esc(row.kind || "both")}">${esc(typeLabel)}</span></td><td><b>${rgHl(row.name)}</b>${cbLedMeta(row)}</td><td>${groups.length ? details(groups) : `<span class="rg-unm">${esc(ungrouped)}</span>`}</td><td class="num sm">${details(dates)}</td><td>${control}</td></tr>`;
      }).join("")}
      </tbody></table></div>${shownLedgers.length ? "" : `<div class="empty">${bi("কোনো লেজার মেলেনি", "No ledgers match these filters")}</div>`}`;
  }
  /* v6.233 inter-company map: every Nabiad-Cash & Bank ledger that pairs with a unit company, in one list.
     A map is per ledger (not per month): set once, it is used for every month. Only the Admin maps, changes or removes. */
  let icRows = [];
  function drawIcMap() {
    const q = chequeSearchKey(F.q);
    icRows = ledgerRows.filter(r => r.ic_hint || r.ic_company).filter(r => !q || chequeSearchKey([r.name, r.ic_hint, r.ic_company, r.ic_ledger].join(" ")).includes(q))
      .sort((a, b) => (!!a.ic_company - !!b.ic_company) || ledgerCmp(a.name || "", b.name || ""));
    const done = icRows.filter(r => r.ic_company).length, left = icRows.length - done;
    excel.disabled = !icRows.length; g("rg-pager").hidden = true;
    g("rg-sum").innerHTML = tile(bi("ইন্টার-কোম্পানি লেজার", "Inter-company ledgers"), icRows.length, "") + tile(bi("ম্যাপ হয়েছে", "Mapped"), done, done ? "gr" : "") + tile(bi("বাকি", "Left to map"), left, left ? "am" : "");
    rgViz([]); rgDesc();
    const admin = S.me.role === "admin", act = bi("ম্যাপ", "Map");
    out.innerHTML = icRows.length ? `<div class="tw cards"><table class="rg-table cl-ic"><thead><tr><th scope="col">${bi("Nabiad-Cash & Bank লেজার", "Nabiad-Cash & Bank ledger")}</th><th scope="col">${bi("Unit কোম্পানি · লেজার", "Unit company · ledger")}</th><th scope="col">${bi("কে · কখন", "By · when")}</th><th scope="col">${bi("অবস্থা", "Status")}</th></tr></thead><tbody>
      ${icRows.map(r => `<tr><td data-l=""><b>${rgHl(r.name)}</b>${r.ic_hint ? `<div class="mut xs">Bridge: ↔ ${esc(tco(r.ic_hint))}</div>` : ""}</td>
        <td data-l="${esc(bi("Unit", "Unit"))}">${r.ic_company ? `<b>${esc(tco(r.ic_company))}</b><div class="mut xs">${esc(r.ic_ledger)}</div>` : `<span class="mut">—</span>`}${r.ic_company && r.ic_hint && r.ic_company !== r.ic_hint ? `<div class="xs cl-bad">${bi("Bridge-এর কোম্পানির সাথে মেলে না", "Differs from the Bridge's company")}</div>` : ""}</td>
        <td class="sm" data-l="${esc(bi("কে · কখন", "By · when"))}">${r.ic_by ? `${esc(r.ic_by)}<div class="mut xs">${esc(ledgerDate(r.ic_at))}</div>` : "—"}</td>
        <td data-l="${esc(bi("অবস্থা", "Status"))}"><span class="cl-tag ${r.ic_company ? "ok" : "warn"}">${r.ic_company ? bi("ম্যাপ হয়েছে", "Mapped") : bi("ম্যাপ হয়নি", "Not mapped")}</span>${admin ? ` <button type="button" class="btn sm" data-cb-icmap="${r.id}" aria-label="${esc(act + " · " + r.name)}">${ico("link")} ${r.ic_company ? bi("বদলান", "Change") : act}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty">${bi("কোনো ইন্টার-কোম্পানি লেজার নেই", "No inter-company ledgers")}</div>`;
  }
  out.addEventListener("click", async event => {
    const icBtn = event.target.closest("[data-cb-icmap]");
    if (icBtn) { const row = ledgerRows.find(item => item.id === Number(icBtn.dataset.cbIcmap)); if (row) cbIcMapModal(row, () => out.isConnected && draw()); return; }
    const button = event.target.closest("[data-rg-ledger]");
    if (!button || !canToggleLedger || source !== "ledgers") return;
    const id = button.dataset.rgLedger;
    const row = ledgerRows.find(item => String(item.id) === id);
    if (!row || toggling.has(id)) return;
    toggling.add(id);
    button.disabled = true;
    try {
      const saved = await API.cbLedgerGroupSave(row.id, { active: row.active === false });
      const latest = CBLED?.list.find(item => String(item.id) === id);
      if (latest) Object.assign(latest, saved);
      Object.assign(row, saved);
      setLedgers(ledgerRows);
    } catch (error) {
      toast(esc(error.message || String(error)), "err");
    } finally {
      toggling.delete(id);
      if (source === "ledgers" && ready && out.isConnected) {
        draw();
        $$("[data-rg-ledger]", out).find(item => item.dataset.rgLedger === id)?.focus({ preventScroll: true });
      }
    }
  });
  /* ---------- v6.231 day reconcile ---------- */
  const tk = n => n == null ? "—" : (n < 0 ? "−" : "") + "৳ " + money(Math.abs(n));
  const dif = n => Math.abs(n) < 0.5 ? `<span class="cl-ok">${ico("check")}</span>` : `<span class="cl-bad">${n > 0 ? "+" : "−"}${money(Math.abs(n))}</span>`;
  const clSrc = d => d.src ? `${d.src === "book" ? sources.book : sources.checker}${d.st ? ` · ${d.st === "final" ? bi("ফাইনাল", "Final") : bi("ড্রাফট", "Draft")}` : ""}` : bi("অ্যাপে নেই", "Not in app");
  const clState = { ok: [bi("মিলেছে", "Matches"), "ok"], diff: [bi("অমিল", "Differs"), "bad"], noTally: [bi("Tally-তে নেই", "No Tally"), "warn"], noApp: [bi("অ্যাপে নেই", "Not in app"), "warn"] };
  const clMt = { ok: [bi("মিলেছে", "Matched"), "ok"], amt: [bi("টাকা আলাদা", "Amount differs"), "bad"], name: [bi("নাম আলাদা", "Name differs"), "warn"], app: [bi("শুধু অ্যাপে", "Only in app"), "bad"], tally: [bi("শুধু Tally-তে", "Only in Tally"), "bad"], memo: [bi("ব্যাংক", "Bank"), "mut"] };
  const clTag = ([label, cls]) => `<span class="cl-tag ${cls}">${esc(label)}</span>`;
  const clDayDetail = d => {
    if (d.src !== "book") return `<div class="cl-dd-in"><p class="mut sm">${d.src === "checker" ? bi("এই দিনে Cash Book নেই; শুধু Cash Review-এর খাতের মোট আছে, তাই ভাউচার ধরে মেলানো যায় না।", "No Cash Book on this day, only Cash Review category totals, so vouchers cannot be paired.") : bi("অ্যাপে এই দিনের হিসাব নেই। Tally ভাউচার:", "No app record for this day. Tally vouchers:")}</p>${d.src ? "" : d.tally.map(t => `<div class="cl-m"><span class="cl-tag ${t.type === "receipt" ? "ok" : "bad"}">${t.type === "receipt" ? "R" : "P"}</span><span>${esc(t.led)} <span class="mut xs">${esc(t.ref)}</span></span><b class="num">${money(t.a)}</b></div>`).join("")}</div>`;
    const M = clMatch(d.app, d.tally), cnt = {}; M.forEach(m => cnt[m.st] = (cnt[m.st] || 0) + 1);
    const side = x => x ? `<span class="cl-ms"><b>${esc(x.led || "—")}</b>${x.memo ? ` <span class="cl-tag mut">${esc(clMt.memo[0])}</span>` : ""}${x.ref ? ` <span class="mut xs">${esc(x.ref)}</span>` : ""}<b class="num">${money(x.a)}</b></span>` : `<span class="cl-ms mut">—</span>`;
    return `<div class="cl-dd-in"><div class="cl-chips">${Object.keys(clMt).filter(k => cnt[k]).map(k => `${clTag(clMt[k])} ${cnt[k]}`).join(" ")}${d.memo.length ? ` · ${clTag(clMt.memo)} ${d.memo.length}` : ""}</div>
      <div class="cl-mh"><span></span><span>${bi("অ্যাপ (Cash Book)", "App (Cash Book)")}</span><span>Tally</span><span></span></div>
      ${M.map(m => `<div class="cl-m ${m.st}"><span class="cl-tag ${(m.a || m.t).type === "receipt" ? "ok" : "bad"}" title="${(m.a || m.t).type}">${(m.a || m.t).type === "receipt" ? "R" : "P"}</span>${side(m.a)}${side(m.t)}${clTag(clMt[m.st])}</div>`).join("")}</div>`;
  };
  function drawDays() {
    const rows = [...dayRows].reverse().filter(d => !F.diff || d.state !== "ok");
    const both = dayRows.filter(d => d.src && d.tn), ok = both.filter(d => d.state === "ok").length, bad = dayRows.filter(d => d.state !== "ok").length;
    const withApp = dayRows.filter(d => d.src), first = withApp[0], last = withApp.at(-1);
    const sr = withApp.reduce((s, d) => s + d.totR, 0), sp = withApp.reduce((s, d) => s + d.totP, 0);
    g("rg-sum").innerHTML = tile(bi("শুরুর নগদ", "Opening cash") + (first ? " · " + dmy(first.date) : ""), tk(first?.open), "") + tile(bi("মোট প্রাপ্তি", "Total receipt"), tk(sr), "gr") + tile(bi("মোট পরিশোধ", "Total payment"), tk(sp), "rd")
      + tile(bi("শেষ নগদ", "Closing cash") + (last ? " · " + dmy(last.date) : ""), tk(last?.close), "")
      + tile(bi("Tally-র সাথে মিলেছে", "Matches Tally"), `${ok} / ${both.length} ${bi("দিন", "days")}`, !both.length ? "" : ok === both.length ? "gr" : "am")
      + tile(bi("অমিল / বাকি দিন", "Days to check"), bad, bad ? "rd" : "", `data-rgdiff="1" title="${bi("ক্লিক করলে শুধু এগুলো", "Click to show only these")}"`);
    rgViz([]); rgDesc();
    const first0 = paginate(rows.length);
    out.innerHTML = rows.length ? `<div class="tw cards"><table class="rg-table cl-days"><thead><tr><th scope="col">${bi("তারিখ", "Date")}</th><th scope="col" class="r">${bi("শুরু", "Opening")}</th><th scope="col" class="r">${bi("প্রাপ্তি · অ্যাপ / Tally", "Receipt · app / Tally")}</th><th scope="col" class="r">${bi("পরিশোধ · অ্যাপ / Tally", "Payment · app / Tally")}</th><th scope="col" class="r">${bi("শেষ", "Closing")}</th><th scope="col">${bi("অবস্থা", "Status")}</th></tr></thead><tbody>
      ${rows.slice(first0, first0 + pageSize).map(d => `<tr class="cl-day ${d.state}" data-cl-day="${d.date}" tabindex="0" aria-expanded="false"><td data-l=""><b>${dmy(d.date)}</b><div class="mut xs">${esc(clSrc(d))}</div></td>
        <td class="r num" data-l="${esc(bi("শুরু", "Opening"))}">${tk(d.open)}</td>
        <td class="r" data-l="${esc(bi("প্রাপ্তি", "Receipt"))}"><b class="num gr">${money(d.ar)}</b><div class="xs mut">Tally ${money(d.tr)} ${d.src && d.tn ? dif(d.ar - d.tr) : ""}</div>${d.memoIn ? `<div class="xs mut">${bi("এর মধ্যে ব্যাংক", "of which bank")} ${money(d.memoIn)}</div>` : ""}</td>
        <td class="r" data-l="${esc(bi("পরিশোধ", "Payment"))}"><b class="num rd">${money(d.ap)}</b><div class="xs mut">Tally ${money(d.tp)} ${d.src && d.tn ? dif(d.ap - d.tp) : ""}</div>${d.memoOut ? `<div class="xs mut">${bi("এর মধ্যে ব্যাংক", "of which bank")} ${money(d.memoOut)}</div>` : ""}</td>
        <td class="r num" data-l="${esc(bi("শেষ", "Closing"))}">${tk(d.close)}${d.hand != null && d.calc != null && Math.abs(d.hand - d.calc) >= 0.5 ? `<div class="xs cl-bad" title="${esc(bi("শুরু + প্রাপ্তি − পরিশোধ", "Opening + receipts − payments"))}">${bi("হিসাবে", "Computed")} ${tk(d.calc)}</div>` : ""}</td>
        <td data-l="${esc(bi("অবস্থা", "Status"))}">${clTag(clState[d.state])} <span class="cl-chev" aria-hidden="true">${ico("chev")}</span></td></tr>
        <tr class="cl-dd" hidden><td colspan="6" data-l=""></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${F.diff ? bi("সব দিন Tally-র সাথে মিলেছে 🎉", "Every day matches Tally 🎉") : bi("এই সময়ে কোনো হিসাব নেই", "No records in this period")}</div>`;
  }
  /* ---------- v6.231 by ledger: app Cash Book lines vs Tally vouchers per ledger ---------- */
  let ledAgg = [];
  function drawByLed() {
    const m = new Map(), q = chequeSearchKey(F.q);
    const add = (l, s) => { const key = tallyLedgerKey(l.led) || "—"; if (!m.has(key)) m.set(key, { name: l.led || "—", ar: 0, ap: 0, tr: 0, tp: 0, an: 0, tn: 0, A: [], T: [] }); const o = m.get(key); o[s + (l.type === "receipt" ? "r" : "p")] += l.a; o[s + "n"]++; o[s === "a" ? "A" : "T"].push(l); };
    bookLines.forEach(l => add(l, "a")); tallyLines.filter(t => bookDays.has(t.date)).forEach(l => add(l, "t"));
    ledAgg = [...m.values()].map(o => { const row = ledgerMap.get(tallyLedgerKey(o.name)), dr = o.ar - o.tr, dp = o.ap - o.tp; const keys = row ? [cbLedCat(row, "r"), cbLedCat(row, "p")].filter(Boolean) : [];
      return { ...o, row, dr, dp, off: Math.abs(dr) + Math.abs(dp), keys, st: !o.an ? "tally" : !o.tn ? "app" : Math.abs(dr) + Math.abs(dp) < 0.5 ? "ok" : "amt" }; });
    const rows = ledAgg.filter(o => (!F.diff || o.st !== "ok") && (!F.type || (F.type === "receipt" ? o.ar + o.tr : o.ap + o.tp) > 0)
      && (!F.k || (F.k === "unmapped" ? !o.keys.length : o.keys.includes(F.k))) && (!q || chequeSearchKey([o.name, ...o.keys.map(cashLabel)].join(" ")).includes(q)))
      .sort((x, y) => y.off - x.off || (y.ar + y.ap + y.tr + y.tp) - (x.ar + x.ap + x.tr + x.tp));
    const cnt = st => ledAgg.filter(o => o.st === st).length, bad = ledAgg.length - cnt("ok");
    g("rg-sum").innerHTML = tile(bi("লেজার", "Ledgers"), ledAgg.length, "") + tile(bi("মিলেছে", "Match"), cnt("ok"), "gr") + tile(bi("অমিল", "Differ"), bad, bad ? "rd" : "", `data-rgdiff="1" title="${bi("ক্লিক করলে শুধু অমিল", "Click to show only differences")}"`)
      + tile(bi("শুধু অ্যাপে / শুধু Tally-তে", "Only app / only Tally"), `${cnt("app")} / ${cnt("tally")}`, cnt("app") + cnt("tally") ? "am" : "");
    rgViz([]); rgDesc();
    if (reviewDays) showNotice(bi(`${reviewDays} দিনে Cash Book নেই (শুধু Cash Review-এর মোট) — সেই দিনগুলো লেজার তুলনায় ধরা হয়নি।`, `${reviewDays} days have no Cash Book (Cash Review totals only) and are left out of the ledger comparison.`));
    const first = paginate(rows.length);
    out.innerHTML = rows.length ? `<div class="tw cards"><table class="rg-table cl-led"><thead><tr><th scope="col">${bi("লেজার", "Ledger")}</th><th scope="col" class="r">${bi("প্রাপ্তি · অ্যাপ / Tally", "Receipt · app / Tally")}</th><th scope="col" class="r">${bi("পরিশোধ · অ্যাপ / Tally", "Payment · app / Tally")}</th><th scope="col">${bi("অবস্থা", "Status")}</th></tr></thead><tbody>
      ${rows.slice(first, first + pageSize).map((o, i) => `<tr class="cl-day ${o.st === "ok" ? "ok" : "diff"}" data-cl-led="${first + i}" tabindex="0" aria-expanded="false"><td data-l=""><b>${rgHl(o.name)}</b><div class="mut xs">${o.keys.length ? o.keys.map(k => esc(cashLabel(k))).join(" · ") : `<span class="rg-unm">${esc(ungrouped)}</span>`} · ${o.an}/${o.tn} ${bi("লাইন", "lines")}</div>${o.row ? cbLedMeta(o.row) : ""}</td>
        <td class="r" data-l="${esc(bi("প্রাপ্তি", "Receipt"))}">${o.ar || o.tr ? `<b class="num gr">${money(o.ar)}</b><div class="xs mut">Tally ${money(o.tr)} ${dif(o.dr)}</div>` : "—"}</td>
        <td class="r" data-l="${esc(bi("পরিশোধ", "Payment"))}">${o.ap || o.tp ? `<b class="num rd">${money(o.ap)}</b><div class="xs mut">Tally ${money(o.tp)} ${dif(o.dp)}</div>` : "—"}</td>
        <td data-l="${esc(bi("অবস্থা", "Status"))}">${clTag(clMt[o.st])} <span class="cl-chev" aria-hidden="true">${ico("chev")}</span></td></tr><tr class="cl-dd" hidden><td colspan="4" data-l=""></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">${F.diff ? bi("সব লেজার Tally-র সাথে মিলেছে 🎉", "Every ledger matches Tally 🎉") : bi("কোনো লেজার মেলেনি", "No ledgers match these filters")}</div>`;
    out._rows = rows;
  }
  const clLedDetail = o => {
    const L = [...o.A.map(x => ({ x, s: "app" })), ...o.T.map(x => ({ x, s: "tally" }))].sort((p, q) => q.x.date.localeCompare(p.x.date) || p.s.localeCompare(q.s)).slice(0, 300);
    return `<div class="cl-dd-in">${L.map(({ x, s }) => `<div class="cl-m"><span class="cl-tag ${x.type === "receipt" ? "ok" : "bad"}">${x.type === "receipt" ? "R" : "P"}</span><span class="cl-ms">${dmy(x.date)} <span class="mut xs">${esc(x.ref || "")}</span></span><span class="cl-ms"><b class="num">${money(x.a)}</b></span>${clTag(s === "app" ? [bi("অ্যাপ", "App") + (x.tm && x.tm !== "ok" ? " · " + clMt[x.tm][0] : ""), x.tm && x.tm !== "ok" ? "bad" : "ok"] : ["Tally", "mut"])}</div>`).join("")}${o.A.length + o.T.length > 300 ? `<p class="mut xs">${bi("প্রথম ৩০০ লাইন", "First 300 lines")}</p>` : ""}</div>`;
  };
  const clToggle = tr => {
    const dd = tr.nextElementSibling; if (!dd?.classList.contains("cl-dd")) return;
    const open = dd.hidden;
    if (open && !dd.dataset.done) { const td = dd.firstElementChild;
      if (tr.dataset.clDay) { const d = dayRows.find(x => x.date === tr.dataset.clDay); if (d) td.innerHTML = clDayDetail(d); }
      else { const o = out._rows?.[+tr.dataset.clLed]; if (o) td.innerHTML = clLedDetail(o); }
      dd.dataset.done = "1"; }
    dd.hidden = !open; tr.setAttribute("aria-expanded", open); tr.classList.toggle("open", open);
  };
  function draw() {
    if (!ready || !out.isConnected) return;
    if (source === "ledgers") { drawLedgers(); return; }
    if (source === "icmap") { drawIcMap(); return; }
    if (source === "days") { drawDays(); return; }
    if (source === "byled") { drawByLed(); return; }
    const q = chequeSearchKey(F.q), isTally = source === "tally";
    const rows = lines.map(row => {
      if (isTally) return {...row, k: tallyPurpose(row, ledgerMap)};
      const led = row.source === "checker" && checkerLabels.get(row.k);
      return led ? {...row, led} : row;
    });
    shown = rows.filter(l => (!F.type || l.type === F.type) && (!F.k || F.k === (l.k || "unmapped")) &&
      (!q || chequeSearchKey([l.led, l.k && cashLabel(l.k), l.n, l.accounts, l.ref, l.a, l.x].join(" ")).includes(q)));
    const sums = {receipt: 0, payment: 0};
    for (const l of shown) sums[l.type] += Math.round(l.a * 100);
    const net = (sums.receipt - sums.payment) / 100;
    g("rg-sum").innerHTML = tile(bi("লাইন", "Lines"), shown.length, "") + tile("Receipt", "৳ " + money(sums.receipt / 100), "gr", `data-rgt="receipt" title="${bi("ক্লিক করলে শুধু Receipt", "Click for receipts only")}"`) + tile("Payment", "৳ " + money(sums.payment / 100), "rd", `data-rgt="payment" title="${bi("ক্লিক করলে শুধু Payment", "Click for payments only")}"`) + tile(bi("নিট (প্রাপ্তি − পরিশোধ)", "Net (receipt − payment)"), (net < 0 ? "−" : "") + "৳ " + money(Math.abs(net)), net < 0 ? "rd" : "gr");
    rgViz(rows.filter(l => (!F.type || l.type === F.type) && (!q || chequeSearchKey([l.led, l.k && cashLabel(l.k), l.n, l.accounts, l.ref, l.a, l.x].join(" ")).includes(q)))); rgDesc();
    const first = paginate(shown.length);
    const ledger = bi("লেজার", "Ledger"), detail = bi("ভাউচার / নোট", "Voucher / note"), recordSource = bi("উৎস", "Source");
    out.innerHTML = shown.length ? `<div class="tw cards"><table class="rg-table"><thead><tr><th>তারিখ</th><th>ধরন</th><th>${ledger}</th><th>${bi("খাত","Purpose / Group")}</th><th class="r">টাকা</th><th>${detail}</th><th>${recordSource}</th></tr></thead><tbody>
      ${shown.slice(first, first + pageSize).map(l => `<tr><td>${dmy(l.date)}</td><td><span class="tag ${l.type === "receipt" ? "au-insert" : "au-delete"}">${l.type === "receipt" ? "Receipt" : "Payment"}</span></td>
      <td>${l.led ? `<b>${rgHl(l.led)}</b>${l.source === "checker" ? `<div class="mut xs">${mappedCategoryTotal}</div>` : ""}` : `<span class="mut" title="${esc(l.source === "checker" ? categoryTotal : bi("নাম দেওয়া হয়নি", "Unnamed entry"))}">—</span>`}</td>
      <td>${l.k ? esc(cashLabel(l.k)) : `<span class="rg-unm">${esc(ungrouped)}</span>`}</td><td class="r num b ${l.type === "receipt" ? "gr" : "rd"}">${money(l.a)}${l.x ? `<div class="mut xs">${esc(l.x)}</div>` : ""}</td>
      <td class="sm">${[l.ref, l.accounts && "A/C " + l.accounts, l.n].filter(Boolean).map(x => `<div>${esc(x)}</div>`).join("") || "—"}</td>
      <td class="mut sm cl-srccell">${sources[l.source]}${l.st ? ` · ${l.st === "final" ? bi("ফাইনাল", "Final") : bi("ড্রাফট", "Draft")}` : ""}${l.by ? " · " + esc(l.by) : ""}${l.tm ? `<div>${clTag(l.tm === "ok" ? [bi("Tally-তে আছে", "In Tally"), "ok"] : clMt[l.tm])}</div>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty">${bi("এই ফিল্টারে কোনো লাইন নেই", "No lines match these filters")}</div>`;
  }
  function setSource(next) {
    const prev = source; source = next;
    try { localStorage.setItem(CL_VIEW_KEY, next); } catch { }
    const isLedger = source === "ledgers", isTally = ["tally", "ledgers", "byled"].includes(source);
    g("rg-period").hidden = isLedger || source === "icmap";
    v.querySelector(".rg-filters").hidden = source === "days" || source === "icmap";
    g("rg-query-label").textContent = isLedger ? bi("আইডি, লেজার বা খাত", "ID, ledger or group") : source === "byled" ? bi("লেজার বা খাত", "Ledger or group") : bi("লেজার, voucher, নোট বা অঙ্ক", "Ledger, voucher, note or amount");
    const purpose = g("rg-k"), option = purpose.querySelector('option[value="unmapped"]');
    if (isTally && !option) purpose.add(new Option(ungrouped, "unmapped"));
    if (!isTally && option) {
      option.remove();
      if (F.k === "unmapped") { F.k = ""; purpose.value = ""; }
    }
    const type = g("rg-t"), both = type.querySelector('option[value="both"]');
    if (isLedger && !both) type.add(new Option(ledgerTypes.both[1], "both"));
    if (!isLedger && both) {
      both.remove();
      if (F.type === "both") { F.type = ""; type.value = ""; }
    }
    for (const btn of $$("[data-rg-view]", v)) { const on = btn.dataset.rgView === source; btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on); }
    F.diff = false;
    /* the three app views share one load: switching between them only redraws */
    const appViews = ["days", "byled", "app"];
    if (ready && appViews.includes(prev) && appViews.includes(next)) { showNotice(""); page = 0; draw(); return Promise.resolve(); }
    return load();
  }
  /* v6.229: the Admin adds, renames, switches on/off ledgers and maps inter-company ledgers here */
  if (S.me.role === "admin") g("rg-list").onclick = () => cbLedgerModal(() => { if (out.isConnected) { setLedgers(CBLED?.list || []); resetPage(); } });
  if (canMap) g("rg-map").onclick = () => cbLedgerModal(() => {
    if (!out.isConnected) return;
    setLedgers(CBLED?.list || []);
    [...g("rg-k").options].forEach(option => {
      if (CASH_KEYS("receipt").includes(option.value) || CASH_KEYS("payment").includes(option.value)) option.textContent = cashLabel(option.value);
    });
    resetPage();
  }, {mappingOnly:true});
  for (const btn of $$("[data-rg-view]", v)) btn.onclick = () => { if (source !== btn.dataset.rgView) setSource(btn.dataset.rgView); };
  out.addEventListener("click", e => { if (e.target.closest("button, a, input")) return; const tr = e.target.closest("[data-cl-day],[data-cl-led]"); if (tr) clToggle(tr); });
  out.addEventListener("keydown", e => { const tr = e.target.closest?.("[data-cl-day],[data-cl-led]"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); clToggle(tr); } });
  let rgT = 0; g("rg-q").oninput = e => { clearTimeout(rgT); rgT = setTimeout(() => { F.q = e.target.value; resetPage(); }, 90); };
  const rgPick = e => { const b = e.target.closest("[data-rgk],[data-rgt],[data-rgdiff]"); if (!b) return; if (b.dataset.rgdiff) { F.diff = !F.diff; return resetPage(); } if (b.dataset.rgt) { F.type = F.type === b.dataset.rgt ? "" : b.dataset.rgt; g("rg-t").value = F.type; } else { const k = b.dataset.rgk; if (k === "unmapped" && !g("rg-k").querySelector('option[value="unmapped"]')) g("rg-k").add(new Option(ungrouped, "unmapped")); F.k = F.k === k ? "" : k; g("rg-k").value = F.k; } resetPage(); };
  g("rg-sum").onclick = rgPick; g("rg-viz").onclick = rgPick;
  const rgSlash = e => { if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.querySelector(".mback")) { e.preventDefault(); g("rg-q")?.focus(); } };
  document.addEventListener("keydown", rgSlash);
  g("rg-t").onchange = e => { F.type = e.target.value; resetPage(); };
  g("rg-k").onchange = e => { F.k = e.target.value; resetPage(); };
  const changePage = delta => { page += delta; draw(); out.scrollIntoView({block: "start"}); };
  g("rg-prev").onclick = () => changePage(-1); g("rg-next").onclick = () => changePage(1);
  excel.onclick = () => {
    if (source === "icmap") {
      if (icRows.length) exportXlsx({ "Inter-company": [["Nabiad-Cash & Bank ledger", "Bridge hint", "Unit company", "Unit ledger", "Status", "Mapped by", "Mapped at"],
        ...icRows.map(r => [r.name, tco(r.ic_hint) || "", tco(r.ic_company) || "", r.ic_ledger || "", r.ic_company ? "Mapped" : "Not mapped", r.ic_by || "", r.ic_at ? ledgerDate(r.ic_at) : ""])] }, "Cash_Ledger_Inter_Company_Map.xlsx");
      return;
    }
    if (source === "ledgers") {
      if (shownLedgers.length) exportXlsx({ Ledgers: [ledgerHeadings, ...shownLedgers.map(({ row, id, typeLabel, groups, dates }) => [
        id, typeLabel, row.name, groups.join(" · ") || ungrouped, dates.join(" · "), ledgerStatus(row.active !== false)
      ])] }, "Cash_Register_Tally_Ledgers.xlsx");
      return;
    }
    const [from, to] = cashPeriod(F);
    if (source === "days") {
      if (dayRows.length) exportXlsx({ Days: [["Date", "App source", "Status", "Opening", "Receipt (app)", "Receipt (Tally)", "Receipt diff", "Payment (app)", "Payment (Tally)", "Payment diff", "of which bank in", "of which bank out", "Closing (cash in hand)", "Computed closing", "Check"],
        ...dayRows.map(d => [dmy(d.date), d.src, d.st, d.open, d.ar, d.tr, d.ar - d.tr, d.ap, d.tp, d.ap - d.tp, d.memoIn, d.memoOut, d.close, d.calc, clState[d.state][0]])],
        Vouchers: [["Date", "Type", "Check", "App ledger", "App voucher", "App amount", "Tally ledger", "Tally voucher", "Tally amount"],
          ...dayRows.filter(d => d.src === "book").flatMap(d => clMatch(d.app, d.tally).map(m => [dmy(d.date), (m.a || m.t).type, clMt[m.st][0], m.a?.led || "", m.a?.ref || "", m.a?.a ?? "", m.t?.led || "", m.t?.ref || "", m.t?.a ?? ""]))] }, `Cash_Ledger_Days_${from}_to_${to}.xlsx`);
      return;
    }
    if (source === "byled") {
      if (ledAgg.length) exportXlsx({ Ledgers: [["Ledger", "Purpose", "App lines", "Tally lines", "Receipt (app)", "Receipt (Tally)", "Receipt diff", "Payment (app)", "Payment (Tally)", "Payment diff", "Check"],
        ...ledAgg.map(o => [o.name, o.keys.map(cashLabel).join(" · ") || ungrouped, o.an, o.tn, o.ar, o.tr, o.dr, o.ap, o.tp, o.dp, clMt[o.st][0]])] }, `Cash_Ledger_By_Ledger_${from}_to_${to}.xlsx`);
      return;
    }
    if (shown.length) exportXlsx({ Register: [["Date", "Type", "Ledger", "Category", "Amount", "Expression", "Note", "Status", "By", "Voucher", "A/C", "Source"],
      ...shown.map(l => [dmy(l.date), l.type, l.led || "", l.k ? cashLabel(l.k) : l.source === "tally" ? ungrouped : "", l.a, l.x || "", l.n || "", l.st || "", l.by || "", l.ref || "", l.accounts || "", l.source === "checker" ? sources.checker + " · " + (l.led ? mappedCategoryTotal : categoryTotal) : sources[l.source]])] },
      `Cash_Register_${source}_${from}_to_${to}.xlsx`);
  };
  pbBind(v, "rg", F, load);
  let startView = "days"; try { startView = localStorage.getItem(CL_VIEW_KEY) || "days"; } catch { }
  await setSource(["days", "byled", "app", "tally", "ledgers", "icmap"].includes(startView) ? startView : "days");
  return () => document.removeEventListener("keydown", rgSlash);
}

