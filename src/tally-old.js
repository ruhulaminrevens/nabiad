/* NABIAD: Admin → Setup & Backup → "পুরনো Tally" (v6.311). Which older Tally years are in the archive, per company and year, and whether
   they close like Tally. Read-only: tally_arc_status, tally_arc_check and tally_arc_year (schema_tally_archive.sql). The years are loaded by
   the Bridge (tools/tally-bridge/archive.py). Uses app.js and tally.js helpers. */
"use strict";
const OT_FREE_MB = 500;   // Supabase Free, all databases of the organisation together

/* status answer -> the table. A cell: { s: ok | go | no | live | "", n vouchers, pct } */
function otModel(st) {
  const live = st?.live || {}, src = st?.sources || [], names = tallyShown([...new Set([...src.map(s => s.company), ...Object.keys(live)])].map(company => ({ company }))).map(x => x.company);
  const ys = [...src.flatMap(s => s.years.map(y => +y.year)), ...Object.values(live).flatMap(o => Object.keys(o).map(Number))], years = [];
  if (ys.length) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) years.push(y);
  let now = null;
  const rows = names.map(company => {
    const mine = src.filter(s => s.company === company);
    const cells = years.map(y => {
      const p = mine.flatMap(s => s.years.filter(x => +x.year === y)), sum = k => p.reduce((t, x) => t + (+x[k] || 0), 0);
      if (!p.length) return live[company]?.[y] ? { s: "live", n: +live[company][y] } : { s: "", n: 0 };
      const days = sum("days"), got = sum("days_read"), n = sum("vouchers");
      if (got >= days) return { s: "ok", n };
      if (!got) return { s: "no", n: 0 };
      const at = p.map(x => x.loaded_at || "").sort().pop(), c = { s: "go", n, pct: Math.min(99, Math.floor(got * 100 / days)) };
      if (!now || at > now.at) now = { company, year: y, pct: c.pct, at };
      return c;
    });
    const arc = cells.filter(c => ["ok", "go", "no"].includes(c.s));
    return { company, files: mine.map(s => s.source), cells, n: arc.reduce((t, c) => t + c.n, 0), done: arc.length > 0 && arc.every(c => c.s === "ok"), left: arc.filter(c => c.s !== "ok").length };
  }).sort((a, b) => (b.files.length > 0) - (a.files.length > 0) || b.cells.reduce((t, c) => t + c.n, 0) - a.cells.reduce((t, c) => t + c.n, 0) || a.company.localeCompare(b.company));
  const got = years.filter((y, i) => rows.some(r => ["ok", "go"].includes(r.cells[i].s)));
  return { years, rows, now, total: rows.reduce((t, r) => t + r.n, 0), from: got[0], to: got[got.length - 1], left: rows.reduce((t, r) => t + r.left, 0) };
}
/* check answer of one company -> { s: ok | bad | wait, rows, n } ; wait = Tally's own closings were not read */
function otCheck(list) {
  const seen = (list || []).filter(s => s.complete && s.checked), n = seen.reduce((t, s) => t + (+s.different || 0), 0);
  if (!seen.length || seen.length < (list || []).length) return n ? { s: "bad", n, parts: seen.filter(s => +s.different) } : { s: "wait", n: 0, parts: [] };
  return { s: n ? "bad" : "ok", n, parts: seen.filter(s => +s.different) };
}

/* v6.311: years before the live start date are in the Tally archive (schema_tally_archive.sql). A period that reaches back there lists
   the live vouchers first, then the archived ones, as one list with one total. Without the archive nothing changes. */
let tdArcOff = 0;
async function tdArcStatus() {
  if (DEMO) return { data: tdDemoArc() };
  if (Date.now() - tdArcOff < 600000) return { data: null };   // not in this database: ask again after ten minutes, not with every search
  const r = await tdRpc("tally_arc_status"); if (r.missing) { tdArcOff = Date.now(); return { data: null }; } return r;
}
const tdArcReach = (st, f) => (st?.sources || []).some(s => (!f.company || s.company === f.company) && (!f.from || f.from <= s.to) && (!f.to || f.to >= s.from) && s.years.some(y => +y.vouchers));
async function tdArcSearch(f, offset, limit, xl) {
  if (DEMO) {
    const q = (f.q || "").toLowerCase(), all = tdDemoArcRows().filter(x => (!f.company || x.company === f.company) && (!f.vtype || x.vtype === f.vtype) && (!f.from || x.vdate >= f.from) && (!f.to || x.vdate <= f.to) && (f.cancelled || !x.cancelled)
      && (!q || (x.vno + " " + (x.narration || "") + " " + JSON.stringify(x.entries)).toLowerCase().includes(q)));
    return { data: { total: all.length, rows: all.slice(offset, offset + limit) } };
  }
  const { data, error } = await sb.rpc("tally_arc_search", { p_q: f.q || null, p_company: f.company || null, p_vtype: f.vtype || null, p_from: f.from || null, p_to: f.to || null, p_include_cancelled: !!f.cancelled, p_limit: limit, p_offset: offset }).abortSignal(xl ? new AbortController().signal : tdSignal("asearch"));
  return { data, error };
}
async function tdVFilters() {
  const [r, st] = await Promise.all([tdVFiltersLive(), tdArcStatus()]), old = (st.data?.types || []).filter(t => !(r.data?.types || []).some(x => x.vtype === t));
  return r.data && old.length ? { data: { ...r.data, types: [...r.data.types, ...old.map(vtype => ({ vtype, n: 0 }))] } } : r;
}
const tdArcSeen = {};   // live total of the search on screen: pages past it need no live read
async function tdVSearch(f, offset, limit = tdSize(), live = tdVLive, arc = tdArcSearch, status = tdArcStatus) {
  const st = await status(); if (st.error) return st;
  if (!tdArcReach(st.data, f)) return live(f, offset, limit);
  const key = JSON.stringify([S.me?.id, f]);
  let n = tdArcSeen.key === key && offset >= tdArcSeen.n ? tdArcSeen.n : null, rows = [];
  if (n === null) { const r = await live(f, offset, limit); if (r.error) return r; n = +r.data.total || 0; rows = r.data.rows || []; Object.assign(tdArcSeen, { key, n }); }
  const a = await arc(f, Math.max(0, offset - n), Math.max(1, limit - rows.length), limit > 100); if (a.error) return a;
  const old = rows.length < limit ? (a.data.rows || []).map(x => ({ ...x, arc: true })) : [];
  return { data: { total: n + (+a.data.total || 0), rows: [...rows, ...old], limit, offset, arc: +a.data.total || 0 } };
}

async function vOldTally(out) {
  out.innerHTML = `<div class="card"><div class="skel" style="width:40%"></div></div>`;
  let gone = false, open = null; const checks = new Map();
  const r = await tdArcStatus(); if (gone || !out.isConnected) return () => { };
  if (r.error) { out.innerHTML = `<div class="alert rd" role="alert"><span>${bi("তালিকা পড়া যায়নি", "The list could not load")}: ${esc(r.error.message || r.error)}</span></div>`; return () => { }; }
  if (!r.data) { out.innerHTML = `<div class="alert am"><span><b>${bi("পুরনো Tally-র archive এখনো চালু হয়নি।", "The archive for older Tally years is not switched on yet.")}</b> ${bi("Database-এ চালু হলে কোন কোম্পানির কোন বছর এসেছে তা এখানে দেখা যাবে।", "Once it is on in the database, this page shows which years of which company have come in.")}</span></div>`; return () => { }; }
  const st = r.data, m = otModel(st), pctOf = mb => Math.min(100, (+mb || 0) * 100 / OT_FREE_MB), bn = n => LANG === "bn" ? String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[d]) : String(n);
  const tile = (icon, tone, label, value, hint, id = "") => `<div class="card adm-kpi t-${tone}"${id && ` id="${id}"`}><span class="adm-k-l">${label}</span><strong class="num">${value}</strong><small>${hint}</small><i class="adm-k-i">${ico(icon)}</i></div>`;
  const cell = (c, company, y, phone) => {
    const yr = phone ? `<span class="ah-y">${y}</span>` : "", go = c.s === "ok" || c.s === "go";
    if (!c.s) return phone ? "" : `<div class="ah-c nil">—</div>`;
    const inner = yr + (c.s === "no" ? bi("বাকি", "To do") : money0(c.n)) + (c.s === "ok" ? `<small>${ico("check")}${phone ? "" : " " + bi("এসেছে", "In")}</small>` : c.s === "go" ? `<small>${bi("আসছে", "Loading")} ${c.pct}%</small>` : c.s === "live" ? `<small class="mut">Live</small>` : "");
    return go ? `<button type="button" class="ah-c ${c.s}"${c.s === "go" ? ` style="--p:${c.pct}%"` : ""} data-co="${esc(company)}" data-y="${y}" title="${bi("ধরন অনুযায়ী দেখুন", "Show by voucher type")}">${inner}</button>` : `<div class="ah-c ${c.s}">${inner}</div>`;
  };
  const tag = row => {
    const c = checks.get(row.company);
    if (!row.done) return "";
    if (!c) return `<span class="ah-k mut">${bi("মেলানো হচ্ছে…", "Checking…")}</span>`;
    if (c.s === "err") return `<span class="ah-k mut">${bi("মেলানো যায়নি", "Could not check")}</span>`;
    if (c.s === "wait") return `<span class="ah-k mut">${bi("Closing মেলানো বাকি", "Closing not checked yet")}</span>`;
    return c.s === "ok" ? `<span class="ah-k gr">${ico("check")} ${bi("Closing মিলেছে", "Closing matches")}</span>` : `<button type="button" class="ah-k am" data-bad="${esc(row.company)}">${ico("pulse")} ${bi(`${bn(c.n)}টি ledger অমিল`, `${c.n} ledgers differ`)}</button>`;
  };
  const who = row => { const f = row.files.filter(x => x !== row.company && x !== tco(row.company)); return `<span class="ah-n" title="${esc(tco(row.company))}">${esc(tco(row.company))}</span>${row.files.length ? `<span class="ah-s" title="${esc(row.files.join(", "))}">Tally file: ${f.length ? esc(f.join(", ")) : bi("একই file", "same file")}</span>` : ""}<span data-tag="${esc(row.company)}">${tag(row)}</span>`; };
  const okTile = () => { const all = m.rows.filter(x => x.files.length), ok = all.filter(x => checks.get(x.company)?.s === "ok").length; return tile("check", "bl", bi("Closing মিলেছে", "Closing matches"), all.length ? `${ok} / ${all.length}` : "—", bi("কোম্পানি · archive = Tally-র closing", "Companies · archive = Tally's closing"), "ah-ok"); };
  const arcMb = +st.archive_mb || 0, dbMb = +st.db_mb || 0;
  out.innerHTML = `${DEMO ? `<div class="alert am" style="margin-bottom:12px"><span><b>${bi("DEMO মোড", "DEMO mode")}</b>: ${bi("কাল্পনিক ডেটা।", "fictional data.")}</span></div>` : ""}
    <div class="adm-metrics">${tile("save", "gr", bi("Archive-এ voucher", "Vouchers in the archive"), money0(m.total), m.from ? (m.from === m.to ? bn(m.from) : bi(`${bn(m.from)} থেকে ${bn(m.to)}`, `${m.from} to ${m.to}`)) : bi("এখনো কিছু আসেনি", "Nothing yet"))}${okTile()}
      ${m.now ? tile("pulse", "am", bi("এখন আসছে", "Loading now"), m.now.year, `${esc(tco(m.now.company))} · ${m.now.pct}%`) : tile("pulse", "am", bi("বাকি আছে", "Still to load"), m.left ? bi(`${m.left} বছর`, `${m.left} years`) : m.total ? bi("কিছু নেই", "None") : "—", m.left ? bi("সব কোম্পানি মিলে", "all companies together") : m.total ? bi("সব পুরনো বছর এসেছে", "every older year is in") : bi("কোনো পুরনো বছর যোগ হয়নি", "no older years added yet"))}
      ${tile("grid", "vi", bi("Database-এর জায়গা", "Database size"), `${money0(dbMb)} MB`, `${bi("সীমা", "Limit")} ${OT_FREE_MB} MB<span class="ah-bar"><b style="width:${pctOf(dbMb - arcMb)}%"></b><em style="width:${pctOf(arcMb)}%"></em></span>`)}</div>
    <div class="card flush"><div class="ch"><h3>${bi("কোম্পানি ও বছর", "Companies and years")}</h3></div>
      <div class="ah-w"><table class="ah-t"><thead><tr><th>${bi("কোম্পানি", "Company")}</th>${m.years.map(y => `<th>${y}</th>`).join("")}</tr></thead><tbody>${m.rows.map(x => `<tr><td>${who(x)}</td>${m.years.map((y, i) => `<td>${cell(x.cells[i], x.company, y)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="ah-m">${m.rows.map(x => `<div>${who(x)}<div class="ah-g">${m.years.map((y, i) => cell(x.cells[i], x.company, y, true)).join("")}</div></div>`).join("")}</div>
      <div id="ah-d" aria-live="polite"></div>
      <div class="ah-lg"><span><i class="ah-c ok"></i>${bi("পুরো বছর এসেছে, voucher সংখ্যা ও টাকা Tally থেকে পড়া data-র সমান", "Whole year in; voucher count and amount equal what was read from Tally")}</span><span><i class="ah-c go" style="--p:60%"></i>${bi("আসছে", "Loading")}</span><span><i class="ah-c no"></i>${bi("এখনো আনা হয়নি", "Not loaded yet")}</span><span><i class="ah-c live"></i>${bi("এখনকার live data", "Today's live data")}</span></div></div>`;
  const box = $("#ah-d", out), bal = n => { n = +n || 0; return n === 0 ? "0" : n < 0 ? drH(money(-n) + " Dr") : crH(money(n) + " Cr"); };
  const panel = (tone, title, headRow, body, sheet) => {
    box.innerHTML = `<div class="ah-d ${tone}"><header><span>${title}</span><button type="button" class="btn sm" data-xl>${ico("dl")} Excel</button></header><div class="tw"><table><thead><tr>${headRow.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div></div>`;
    $("[data-xl]", box).onclick = () => exportXlsx(sheet.data, sheet.name);
  };
  function showBad(company) {
    const c = checks.get(company); if (!c?.parts.length) return;
    const rows = c.parts.flatMap(p => p.rows.map(x => ({ ...x, to: p.to }))), last = c.parts[c.parts.length - 1].to;
    open = company;
    panel("am", `${esc(tco(company))} · ${bi(`${dmy(last)}-এর closing · ${bn(c.n)}টি ledger মেলেনি`, `closing on ${dmy(last)} · ${c.n} ledgers differ`)}`, ["Ledger", "Archive closing", "Tally closing", bi("তফাত", "Difference")],
      rows.slice(0, 20).map(x => `<tr><td>${esc(x.ledger)}</td><td>${bal(x.closing)}</td><td>${bal(x.tally)}</td><td><b class="rd">${money(Math.abs(x.closing - x.tally))}</b></td></tr>`).join("") + (c.n > 20 ? `<tr><td colspan="4" class="mut">${bi(`আরও ${bn(c.n - 20)}টি Excel-এ`, `${c.n - 20} more in Excel`)}</td></tr>` : ""),
      { name: `tally_archive_check_${company.replace(/[^\w]+/g, "_")}.xlsx`, data: { Differences: [["Ledger", "Date", "Archive closing (- = Dr)", "Tally closing (- = Dr)", "Difference"], ...rows.map(x => [x.ledger, x.to, +x.closing, +x.tally, Math.round((x.closing - x.tally) * 100) / 100])] } });
  }
  async function showYear(company, y) {
    open = company + y; box.innerHTML = `<div class="ah-d"><div class="skel" style="margin:14px"></div></div>`;
    let a; try { a = DEMO ? { data: tdDemoArcYear(company, y) } : await tdRpc("tally_arc_year", { p_company: company, p_year: y }); } catch (e) { a = { error: e }; }
    if (gone || open !== company + y) return;
    if (a.error) { box.innerHTML = `<div class="ah-d"><div class="alert rd" role="alert"><span>${esc(a.error.message || a.error)}</span></div></div>`; return; }
    const rows = a.data || [], sum = k => rows.reduce((t, x) => t + (+x[k] || 0), 0);
    panel("bl", `${esc(tco(company))} · ${y} · ${bi("voucher-এর ধরন অনুযায়ী", "by voucher type")}`, [bi("ধরন", "Type"), bi("সংখ্যা", "Count"), bi("বাতিল", "Cancelled"), bi("টাকা", "Amount")],
      rows.map(x => `<tr><td>${esc(x.vtype || "—")}</td><td>${money0(x.n)}</td><td>${+x.cancelled ? money0(x.cancelled) : ""}</td><td>${money(x.debit)}</td></tr>`).join("") + `<tr class="ah-tot"><td>${bi("মোট", "Total")}</td><td>${money0(sum("n"))}</td><td>${sum("cancelled") ? money0(sum("cancelled")) : ""}</td><td>${money(sum("debit"))}</td></tr>`,
      { name: `tally_archive_${company.replace(/[^\w]+/g, "_")}_${y}.xlsx`, data: { Types: [["Type", "Count", "Cancelled", "Amount"], ...rows.map(x => [x.vtype, +x.n, +x.cancelled, +x.debit])] } });
  }
  out.onclick = e => { const b = e.target.closest("[data-bad],[data-y]"); if (!b) return; const go = b.dataset.bad ? showBad(b.dataset.bad) : showYear(b.dataset.co, +b.dataset.y); Promise.resolve(go).then(() => { if (!gone) box.scrollIntoView({ block: "nearest" }); }); };
  /* one company after the other: each check adds up every archived line of that company */
  (async () => {
    for (const row of m.rows.filter(x => x.done)) {
      let c; try { const a = DEMO ? { data: tdDemoArcCheck(row.company) } : await tdRpc("tally_arc_check", { p_company: row.company }); c = a.error ? { s: "err", parts: [], n: 0 } : otCheck(a.data); } catch { c = { s: "err", parts: [], n: 0 }; }
      if (gone || !out.isConnected) return;
      checks.set(row.company, c);
      out.querySelectorAll("[data-tag]").forEach(t => { if (t.dataset.tag === row.company) t.innerHTML = tag(row); });
      $("#ah-ok", out).outerHTML = okTile();
      if (c.s === "bad" && !open) showBad(row.company);
    }
  })();
  return () => { gone = true; out.onclick = null; };
}

/* demo mode: fictional years, so the page can be tried without any real data */
function tdDemoArc() {
  const y0 = +tdDhaka().slice(0, 4), yr = (company, source, a, z, f) => ({ company, source, from: `${a}-01-01`, to: `${z}-12-31`, years: Array.from({ length: z - a + 1 }, (_, i) => { const year = a + i, got = f(year); return { year, days: 365, days_read: Math.round(365 * got), vouchers: Math.round((9000 + year % 7 * 1310) * got), debit: 0, loaded_at: got ? `${y0}-01-01T0${i}:00:00Z` : null }; }) });
  const live = (n, from) => Object.fromEntries(Array.from({ length: y0 - from + 1 }, (_, i) => [from + i, n + i * 731]));
  const s = [yr("Alpha Trading Co", "Alpha Trading 2016-22", y0 - 10, y0 - 4, () => 1), yr("Beta Distribution Ltd.", "Beta Distribution Ltd.", y0 - 8, y0 - 4, () => 1), yr("Gamma Factory", "Gamma Factory", y0 - 7, y0 - 4, y => y === y0 - 6 ? 0.62 : y > y0 - 6 ? 1 : 0)];
  return { db_mb: 341, limit_mb: 430, archive_mb: 45, types: ["Sales", "Receipt", "Payment", "Journal", "Purchase"], live: { "Alpha Trading Co": live(26382, y0 - 3), "Beta Distribution Ltd.": live(8846, y0 - 3), "Gamma Factory": live(359, y0 - 3), "Delta Traders": live(1875, y0) }, sources: s };
}
const tdDemoArcRows = () => tdDemoArcRows.c || (tdDemoArcRows.c = tdDemoVouchers().map(x => ({ ...x, guid: x.guid + "-old", vdate: +x.vdate.slice(0, 4) - 5 + (x.vdate.endsWith("02-29") ? "-02-28" : x.vdate.slice(4)) })).sort((a, b) => b.vdate.localeCompare(a.vdate)));
const tdDemoArcYear = (company, y) => ["Sales", "Receipt", "Payment", "Journal", "Purchase"].map((vtype, i) => ({ vtype, n: 4200 - i * 730 + y % 5 * 11, cancelled: i ? 0 : 12, debit: 91250000 - i * 1250000.5 }));
const tdDemoArcCheck = company => { const to = (+tdDhaka().slice(0, 4) - 4) + "-12-31", bad = /^Beta/.test(company); return [{ source: company, to, complete: true, checked: true, ledgers: 640, different: bad ? 2 : 0, rows: bad ? [{ ledger: "Rahim Traders", closing: -125000, tally: -120000 }, { ledger: "Karim Store", closing: 40500, tally: 40000 }] : [] }]; };
