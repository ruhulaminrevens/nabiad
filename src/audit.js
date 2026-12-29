/* NABIAD Audit & Security: audit log, the Audit and Security page with its Backup and Security tabs, sessions and backup restore,
   plus the audit table names (AU_T / AU_F) and the audit, backup and session API calls. Moved out of app.js unchanged in v6.202 (R6).
   Loaded right after app.js and before collection.js and inv.js, so the audit label order stays as before (inv.js still overrides inv_* labels).
   Uses app.js globals (S, API, SbAPI, DemoAPI, AU_T, AU_F, AU_SKIP, head, bi, esc …). Permission checks are unchanged and still enforced by the database. */
"use strict";
/* =================== v6: audit & security (tabs) =================== */

/* =================== v6.2: audit log =================== */
AU_F.event = "ঘটনা"; AU_T.cash_records = "ক্যাশ"; AU_T.audit_log = "Audit log";
const AU_IC = { insert: "plus", update: "edit", delete: "trash" };
const AUDIT_ZONE = "Asia/Dhaka";
const auditDate = value => new Intl.DateTimeFormat("en-CA", {timeZone:AUDIT_ZONE, year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const auditStamp = (value, options = {dateStyle:"medium", timeStyle:"short"}) => value && Number.isFinite(new Date(value).getTime())
  ? new Date(value).toLocaleString(LANG === "en" ? "en-GB" : "bn-BD", {...options,timeZone:AUDIT_ZONE}) : "—";
/* readable names for tables that only the server writes */
const AU_NAMES = { cashbook_days:["ক্যাশ খাতা","Cash Book"], cashbook_ledgers:["ক্যাশ লেজার","Cash ledger"], leaf_marks:["চেকের পাতা","Cheque leaf"], cheque_statement_verifications:["স্টেটমেন্ট যাচাই","Statement check"],
  balance_drafts:["ব্যাংক ক্লোজিং ড্রাফট","Bank closing draft"], cash_tally_vouchers:["Tally ভাউচার লিংক","Tally voucher link"], bank_tally_map:["ব্যাংক ও Tally লেজার","Bank to Tally ledger"],
  ic_links:["কোম্পানির মধ্যে লেনদেন","Inter-company link"], app_brand:["ব্র্যান্ড","Brand"], party_ledger_settings:["পার্টি লেজার সেটিং","Party ledger setting"], party_requests:["নতুন পার্টি","Party request"], account_requests:["নিবন্ধনের অনুরোধ","Registration request"],
  distribution_party_ledger_map:["পার্টি ও Tally লেজার","Party to Tally ledger"], dist_asms:["সেলস টিম","Sales team"], cash_group_names:["ক্যাশ গ্রুপ","Cash group"], tally_roi_rules:["ROI নিয়ম","ROI rule"], backups:["ব্যাকআপ","Backup"] };
const auditTable = tbl => Object.hasOwn(AU_NAMES,tbl) ? bi(...AU_NAMES[tbl]) : Object.hasOwn(AU_T,tbl) ? tr(AU_T[tbl]) : String(tbl || "—");
Object.assign(AU_T, {inv_orders:"Inventory order", inv_items:"Inventory item", inv_demand:"Inventory demand", rm_daily:"RM daily stock",
  rm_products:"RM product", cashbook_days:"Cash Book", cashbook_ledgers:"Cash ledgers", leaf_marks:"Cheque leaf", cheque_statement_verifications:"Statement verification"});
/* what was touched, without the repeated table word, with dd-mm-yyyy dates; raw ids say nothing to a reader */
const AU_PREFIX = /^(Collection|Party|Cash Book|Cash|Leaf|Item|Demand|RM product|RM ledger|RM|Lock|Order|Niramoy) (?=\S)/;
const auditKey = r => { const key = String(r.row_key || ""); return /^[0-9a-f-]{36}$/i.test(key) ? "" : key.replace(AU_PREFIX,"").replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g,"$3-$2-$1").replace(" .. ", bi(" থেকে "," to "))
  .replace(/ · (\d+(?:\.\d+)?)(?= \(|$)/, (m, n) => ["dist_collections","inv_orders"].includes(r.tbl) ? " · ৳" + money(+n) : m); };
const auditAct = action => ({ insert:bi("যোগ","Added"), delete:bi("মুছেছেন","Deleted") })[action] || bi("বদল","Changed");
const AU_EVENTS = { user_created:["নতুন ব্যবহারকারী","User created"], user_deleted:["ব্যবহারকারী মুছেছেন","User deleted"], password_reset:["পাসওয়ার্ড রিসেট","Password reset"], photo_changed:["ছবি বদল","Photo changed"],
  force_logout:["সব ডিভাইস থেকে লগআউট","Signed out everywhere"], "2fa_reset":["2FA রিসেট","2FA reset"], email_changed:["ইমেইল বদল","Email changed"], login_verification_reset:["লগইন যাচাই রিসেট","Sign-in check reset"],
  login_policy_changed:["লগইন নিয়ম বদল","Sign-in rule changed"], email_verified:["ইমেইল যাচাই","Email verified"] };
/* the first two changed fields of an edit, as one short line */
const auditChange = r => r.action !== "update" ? "" : auditFields(r,new Map()).filter(f => !/^[[{]/.test(f.before.text + f.after.text) && f.before.text !== f.after.text).slice(0,2).map(f => f.before.text === "—" ? `${f.label}: ${f.after.text}` : `${f.label}: ${f.before.text} → ${f.after.text}`).join(" · ");
const auditActor = r => r.user_name || bi("সিস্টেম", "System");
const auditOrderLabels = {
  ch: ["চ্যানেল", "Channel"], rent: ["ভাড়া", "Rent"], lines: ["অর্ডার আইটেম", "Order items"],
  value: ["অর্ডারের মূল্য", "Order value"], total_qty: ["মোট পরিমাণ", "Total quantity"],
  vehicle: ["গাড়ি নম্বর", "Vehicle no."], transport: ["পরিবহন", "Transport"],
  delivery_date: ["ডেলিভারির তারিখ", "Delivery date"], free: ["ফ্রি অফার", "Free offer"]
};
function auditOrderItems(value, catalog) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  const isNumber = v => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v));
  if (!entries.every(([id,line]) => /^\d+$/.test(id) && line && isNumber(line.q) && isNumber(line.r))) return null;
  return entries.map(([id,line]) => {
    const item = catalog.get(id);
    return {id, name:item?.name || bi("আইটেম #" + id, "Item #" + id), unit:item?.unit || "", qty:Number(line.q), rate:Number(line.r)};
  });
}
function auditOrderText(items) {
  return items.length ? items.map(i => `${i.name} · ${bi("পরিমাণ","Qty")} ${money(i.qty)} ${i.unit} × ৳${money(i.rate)} = ৳${money(i.qty * i.rate)}`).join(" | ") : bi("কোনো আইটেম নেই","No items");
}
function auditOrderDetail(items) {
  if (!items.length) return `<b>${bi("কোনো আইটেম নেই","No items")}</b>`;
  return `<ul class="as-order-items">${items.map(i => `<li><strong>${esc(i.name)}</strong> ${i.name.endsWith("#" + i.id) ? "" : `<small class="mut">#${esc(i.id)}</small>`}
    <dl><div><dt>${bi("পরিমাণ","Quantity")}</dt><dd>${money(i.qty)} ${esc(i.unit)}</dd></div>
    <div><dt>${bi("দর","Unit rate")}</dt><dd>৳${money(i.rate)}</dd></div>
    <div><dt>${bi("মোট","Line amount")}</dt><dd>৳${money(i.qty * i.rate)}</dd></div></dl></li>`).join("")}</ul>`;
}
function auditValue(r, key, value) {
  if (key === "event" && Object.hasOwn(AU_EVENTS,value)) return bi(...AU_EVENTS[value]);
  if (r.tbl === "inv_orders") {
    if (key === "ch" && Object.hasOwn(IV_CH, value)) return bi(...IV_CH[value]);
    if (key === "status" && Object.hasOwn(IV_ST, value)) return bi(IV_ST[value][0], IV_ST[value][1]);
  }
  return auV(value,key);
}
function auditFields(r, catalog) {
  const old = r.old || {}, next = r.new || {}, changed = r.action === "update";
  const entry = r.action === "delete" ? old : next;
  return Object.keys(changed ? {...old,...next} : entry)
    .filter(k => !AU_SKIP.has(k) && (changed ? JSON.stringify(old[k]) !== JSON.stringify(next[k]) : entry[k] != null && entry[k] !== ""))
    .map(key => {
      const order = r.tbl === "inv_orders", label = order && Object.hasOwn(auditOrderLabels,key)
        ? bi(...auditOrderLabels[key]) : Object.hasOwn(AU_F,key) ? tr(AU_F[key]) : key;
      const format = value => {
        const items = order && key === "lines" ? auditOrderItems(value,catalog) : null;
        const text = items ? auditOrderText(items) : auditValue(r,key,value);
        return {text, items};
      };
      return {label, before:format(old[key]), after:format(next[key])};
    });
}
const auText = (r, catalog) => auditFields(r,catalog).map(f => `${f.label}: ${r.action === "update" ? f.before.text + " → " + f.after.text : r.action === "delete" ? f.before.text : f.after.text}`).join("; ");
function auChips(r, catalog) {
  const fields = auditFields(r,catalog);
  const short = ({text,items}) => items ? bi(`${items.length}টি আইটেম`, `${items.length} ${items.length === 1 ? "item" : "items"}`) : text.length > 72 ? text.slice(0, 69) + "…" : text;
  return fields.slice(0, 4).map(f => `<span class="auc"><span class="au-k">${esc(f.label)}</span>${r.action === "update" ? `<s>${esc(short(f.before))}</s><i>→</i>` : ""}<b>${esc(short(r.action === "delete" ? f.before : f.after))}</b></span>`).join("") +
    (fields.length > 4 ? `<span class="mut sm">+${fields.length - 4}</span>` : "");
}
function auditDetails(r, catalog) {
  const fields = auditFields(r,catalog);
  const detail = (label, value) => `<div><span class="mut xs">${label}</span>${value.items ? auditOrderDetail(value.items) : `<b>${esc(value.text)}</b>`}</div>`;
  modal(`<h2>${bi("পরিবর্তনের বিস্তারিত", "Change details")}</h2><div class="aim">${esc(auditTable(r.tbl))} · ${esc(auditActor(r))} · ${esc(auditStamp(r.at))}</div><p class="as-break">${esc(r.row_key || "—")}</p>
    ${fields.length ? `<dl class="as-field-diff">${fields.map(f => `<div><dt>${esc(f.label)}</dt><dd>${r.action !== "insert" ? detail(bi("আগে", "Before"),f.before) : ""}${r.action !== "delete" ? detail(bi("পরে", "After"),f.after) : ""}</dd></div>`).join("")}</dl>` : `<div class="empty">${bi("ফিল্ড পরিবর্তন নেই", "No field changes recorded")}</div>`}
    <div class="modal-actions"><button type="button" class="btn" id="au-detail-copy">${ico("copy")} ${bi("রেফারেন্স কপি", "Copy reference")}</button><button type="button" class="btn pri" id="au-detail-close">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
    $("#au-detail-close", root).onclick = close;
    const copy = $("#au-detail-copy", root); copy.disabled = !r.row_key;
    copy.onclick = () => copyText(String(r.row_key),bi("রেফারেন্স কপি হয়েছে","Reference copied"));
  });
}
async function vAudit(v, options) {
  const admin = S.me.role === "admin", F = { ...pbInit("month"), tbl: "", act: "", who: "", q: "" };
  F.d = auditDate(Date.now());
  if (options?.deletions) { F.m = "custom"; F.t = auditDate(Date.now()); F.f = addDays(F.t,-6); F.act = "delete"; }
  v.innerHTML = head("Audit log", `<div class="dd"><button class="btn" id="au-dl">${ico("dl")} ডাউনলোড ▾</button><div class="ddm hide" id="au-menu"><button data-dl="xlsx">${ico("dl")} Excel (.xlsx)</button><button data-dl="csv">${ico("list")} CSV</button><button data-dl="print">${ico("print")} প্রিন্ট / PDF</button></div></div>${admin ? `<button class="btn rdo" id="au-clr">${ico("trash")} লগ পরিষ্কার</button>` : ""}`) + `
   <div class="card tbar noprint">${pbBar("au", F)}
    <div class="srch"><label class="si">${ico("search")}<input class="in" id="au-q" placeholder="${bi("রেফারেন্স, ব্যবহারকারী বা ফিল্ডের মান", "Reference, user or field value")}" aria-label="${bi("লগ খুঁজুন", "Search audit log")}" autocomplete="off" type="search"></label></div>
    <div class="aufl"><select class="in" id="au-t" aria-label="${bi("মডিউল", "Module")}"><option value="">সব জায়গা</option>${Object.keys({ ...AU_T, ...AU_NAMES }).map(k => `<option value="${k}">${esc(auditTable(k))}</option>`).join("")}</select><select class="in" id="au-a" aria-label="${bi("কাজ", "Action")}"><option value="">সব কাজ</option>${Object.entries(AU_A).map(([k, l]) => `<option value="${k}">${l[0]}</option>`).join("")}</select><select class="in" id="au-w" aria-label="${bi("ব্যবহারকারী", "Actor")}"><option value="">সবাই</option></select></div></div>
   <div class="as-metrics au-k4" id="au-kpi"></div><div class="as-result"><p class="mut sm" id="au-total" role="status"></p><button class="btn sm" type="button" id="au-reset">${bi("ফিল্টার রিসেট", "Reset filters")}</button></div><div id="au-out" style="margin-top:12px"><div class="card empty">লোড হচ্ছে…</div></div>`;
  let rows = [], shown = [], more = false, busy = false, failed = false, revision = 0, cutoff;
  const batch = 100, out = $("#au-out", v), range = () => pbRange(F);
  let catalog = new Map(), catalogRequest;
  function loadCatalog() {
    if (catalogRequest) return;
    catalogRequest = API.auditItemCatalog().then(items => {
      catalog = new Map(items.map(item => [String(item.id),item]));
      if (out.isConnected) draw();
    }).catch(() => {});
  }
  async function load(append = false) {
    if (append && busy) return;
    const seq = ++revision, [from, to] = range();
    if (!append) { rows = []; shown = []; more = false; cutoff = new Date().toISOString(); }
    failed = false; busy = true; draw();
    try {
      const result = await API.audit({tbl:F.tbl, act:F.act, from, to, before:cutoff, offset:rows.length, limit:batch});
      if (!out.isConnected || seq !== revision) return;
      rows = rows.concat(result);
      if (result.some(r => r.tbl === "inv_orders")) loadCatalog();
      more = result.length === batch;
      const users = [...new Set(rows.map(auditActor))].sort();
      const ws = $("#au-w", v);
      ws.innerHTML = `<option value="">${bi("সবাই", "Everyone")}</option>` + users.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join("");
      if (!users.includes(F.who)) F.who = "";
      ws.value = F.who;
    } catch { if (out.isConnected && seq === revision) failed = true; }
    finally { if (out.isConnected && seq === revision) { busy = false; draw(); } }
  }
  function draw() {
    const q = chequeSearchKey(F.q);
    shown = rows.filter(r => (!F.who || auditActor(r) === F.who) && (!q ||
      chequeSearchKey([auditActor(r), r.row_key, r.tbl, auditTable(r.tbl), JSON.stringify(r.old), JSON.stringify(r.new), r.tbl === "inv_orders" ? auText(r,catalog) : ""].join(" ")).includes(q)));
    const counts = {insert:0, update:0, delete:0};
    shown.forEach(r => { if (Object.hasOwn(counts,r.action)) counts[r.action]++; });
    const cards = [["",bi("মিলেছে", "Matching entries"),shown.length], ...Object.entries(AU_A).map(([key,[,cls]]) => [key,auditAct(key),counts[key],cls])];
    $("#au-kpi", v).innerHTML = cards.map(([key,label,count,cls]) => `<button type="button" class="card as-kpi ${cls || ""}" data-au-action="${key}" aria-pressed="${key === F.act}"><span>${esc(label)}</span><strong class="num">${count}</strong></button>`).join("");
    $("#au-total", v).textContent = bi(`${rows.length}টি লোড হয়েছে · ${shown.length}টি মিলেছে · ঢাকা সময়`, `${rows.length} loaded · ${shown.length} match · Dhaka time`);
    $("#au-dl", v).disabled = busy || !shown.length;
    let last = "", html = "";
    shown.forEach((r, i) => {
      const d = auditDate(r.at), action = Object.hasOwn(AU_A,r.action) ? r.action : "update";
      if (d !== last) { last = d; html += `<div class="au-day">${auditStamp(r.at,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div>`; }
      html += `<article class="aui a-${action}"><div class="aic">${ico(AU_IC[action])}</div><div class="aib"><div class="ait"><span class="tag au-${action}">${auditAct(action)}</span><b>${esc(auditTable(r.tbl))}</b><span class="aik">${esc(auditKey(r))}</span></div>
        <div class="aim">${esc(auditStamp(r.at,{hour:"2-digit",minute:"2-digit"}))} · <b>${esc(auditActor(r))}</b></div><div class="aud">${auChips(r,catalog)}</div>
        <button class="btn sm" type="button" data-au-detail="${i}">${bi("বিস্তারিত", "Details")}</button></div></article>`;
    });
    const status = busy ? bi("লোড হচ্ছে…","Loading…") : failed ? bi("লগ লোড হয়নি","Audit entries could not be loaded") : bi("এই ফিল্টারে কোনো রেকর্ড মেলেনি","No entries match these filters");
    out.innerHTML = html ? `<div class="card au-list">${html}</div>` : `<div class="card empty">${status}</div>`;
    if (more || failed) out.insertAdjacentHTML("beforeend", `<div class="as-result"><span class="mut sm">${more ? bi("এই সময়ের আরও রেকর্ড আছে। এক্সপোর্টে লোড হওয়া রেকর্ড থাকবে।","More entries are available. Exports include loaded matches.") : status}</span><button class="btn" type="button" id="au-more" ${busy ? "disabled" : ""}>${failed ? bi("আবার চেষ্টা করুন","Retry") : bi("আরও লোড করুন","Load more")}</button></div>`);
    $("#au-more", v)?.addEventListener("click", () => load(rows.length > 0));
  }
  out.onclick = e => { const btn = e.target.closest("[data-au-detail]"); if (btn) auditDetails(shown[Number(btn.dataset.auDetail)],catalog); };
  $("#au-kpi", v).onclick = e => {
    const btn = e.target.closest("[data-au-action]"); if (!btn) return;
    F.act = btn.dataset.auAction; $("#au-a", v).value = F.act; load();
  };
  $("#au-reset", v).onclick = () => {
    F.q = F.tbl = F.act = F.who = "";
    for (const id of ["au-q","au-t","au-a","au-w"]) $("#" + id,v).value = "";
    load();
  };
  const fname = ext => `Audit_${range()[0]}_${range()[1]}.${ext}`;
  async function download(kind) {
    $("#au-menu", v).classList.add("hide"); if (!shown.length) return toast("ডাটা নেই", "err");
    const H = ["Time", "User", "Where", "Action", "Item", "Changes", "Old (JSON)", "New (JSON)"], R = shown.map(r => [auditStamp(r.at), r.user_name || "", AU_T[r.tbl] ? tr(AU_T[r.tbl]) : r.tbl, r.action, r.row_key || "", auText(r,catalog), r.old ? JSON.stringify(r.old) : "", r.new ? JSON.stringify(r.new) : ""]);
    if (kind === "xlsx") return exportXlsx({ Audit: [H, ...R] }, fname("xlsx"));
    if (kind === "csv") { const csv = "﻿" + [H, ...R].map(r => r.map(x => `"${String(x).replace(/^(?=[\s\uFEFF]*[=+@-])/, "\u0027").replace(/"/g, '""')}"`).join(",")).join("\r\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = fname("csv"); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return; }
    const [f0, t0] = range(), cnt = a => shown.filter(r => r.action === a).length;
    const body = shown.map(r => `<tr><td>${esc(auditStamp(r.at,{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}))}</td><td>${esc(r.user_name || "")}</td><td>${esc(AU_T[r.tbl] ? tr(AU_T[r.tbl]) : (r.tbl === "cash_records" ? tr("ক্যাশ") : r.tbl))}</td><td>${esc((AU_A[r.action] || [r.action])[0])}</td><td>${esc(r.row_key || "")}</td><td>${esc(auText(r,catalog))}</td></tr>`).join("");
    printSheet(repSheet("au-sheet", "Audit Log · পরিবর্তনের লগ", f0, t0, repKpi([["Changes", shown.length], ["Added", cnt("insert")], ["Edited", cnt("update")], ["Deleted", cnt("delete")]]), repOne(repBox("Change history", ["~Time", "~User", "~Where", "~Action", "~Item", "~Changes"], body)), more ? "Note: only the loaded records are included." : ""), fname("pdf").replace(/\.pdf$/, ""));
  }
  $("#au-dl", v).onclick = e => { e.stopPropagation(); $("#au-menu", v).classList.toggle("hide"); };
  $$("#au-menu [data-dl]", v).forEach(b => b.onclick = () => download(b.dataset.dl).catch(e => toast(e.message || String(e), "err")));
  const hideMenu = () => $("#au-menu", v)?.classList.add("hide"); document.addEventListener("click", hideMenu);
  $("#au-clr", v) && ($("#au-clr", v).onclick = () => clearAuditModal(() => load()));
  pbBind(v, "au", F, () => load());
  $("#au-t", v).onchange = e => { F.tbl = e.target.value; load(); }; $("#au-a", v).onchange = e => { F.act = e.target.value; load(); }; $("#au-w", v).onchange = e => { F.who = e.target.value; draw(); };
  $("#au-q", v).oninput = e => { F.q = e.target.value; draw(); };
  $("#au-a", v).value = F.act;
  load();
  return () => { ++revision; document.removeEventListener("click", hideMenu); };
}
function clearAuditModal(after) {
  modal(`<h2>🧹 Audit log পরিষ্কার</h2><p class="mut sm" style="margin-top:-6px">পুরনো লগ মুছে জায়গা খালি করুন। মোছার পরেও "কে কখন পরিষ্কার করেছে" তার একটা রেকর্ড থেকে যাবে।</p>
   <div class="grid" style="gap:8px">${[["90", bi("৯০ দিনের বেশি পুরনো", "Older than 90 days")], ["30", bi("৩০ দিনের বেশি পুরনো", "Older than 30 days")], ["7", bi("৭ দিনের বেশি পুরনো", "Older than 7 days")], ["all", bi("সব লগ", "All logs")]].map(([k, l], i) => `<label class="rad"><input type="radio" name="clr" value="${k}" ${i === 0 ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
   <label class="rad" style="margin-top:12px"><input type="checkbox" id="clr-dl" checked><span>মোছার আগে সম্পূর্ণ JSON আর্কাইভ ডাউনলোড করুন</span></label>
   <div id="clr-all" class="hide" style="margin-top:10px"><label class="f">নিশ্চিত করতে <b>CLEAR</b> লিখুন</label><input class="in" id="clr-t" autocomplete="off"></div>
   <div class="modal-actions"><button class="btn bad fix" id="clr-ok">${ico("trash")} পরিষ্কার করুন</button><button class="btn fix" id="clr-x">বাতিল</button></div>`, (root, close) => {
    $$("[name=clr]", root).forEach(r => r.onchange = () => $("#clr-all", root).classList.toggle("hide", $("[name=clr]:checked", root).value !== "all"));
    $("#clr-x", root).onclick = close;
    $("#clr-ok", root).onclick = async () => {
      const k = $("[name=clr]:checked", root).value; if (k === "all" && $("#clr-t", root).value.trim().toUpperCase() !== "CLEAR") return toast("CLEAR লিখুন", "err");
      const before = k === "all" ? new Date().toISOString() : new Date(addDays(auditDate(Date.now()), -+k) + "T00:00:00+06:00").toISOString();
      const b = $("#clr-ok", root); b.disabled = true;
      try {
        if ($("#clr-dl", root).checked) {
          const archive = [], batch = 500;
          for (let offset = 0; ; offset += batch) {
            const page = await API.audit({before, offset, limit:batch});
            archive.push(...page);
            if (page.length < batch) break;
          }
          if (archive.length) dlBlob(new Blob([JSON.stringify({before,entries:archive})], {type:"application/json"}), `Audit_archive_${today()}.json`);
        }
        const n = await API.clearAudit(before); close(); toast(bi(`✔ ${n}টি পুরনো লগ মুছে ফেলা হয়েছে`, `✔ ${n} old log(s) deleted`)); after && after();
      } catch (e) { toast(/function|does not exist/i.test(e.message || "") ? "schema_v4.sql চালানো বাকি" : e.message, "err"); b.disabled = false; }
    };
  });
}

/* =================== v6.2: audit & security shell =================== */
async function vSecurity(v) {
  const tabs = [["audit","list",bi("অডিট লগ","Audit log"),vAudit],
    ...(S.me.role === "admin" ? [["backup","save","Backup",vBackup],["sec","shield","Security",vSec]] : [])];
  const requested = sessionStorage.getItem("nabiad_sec_tab");
  let tab = tabs.some(([key]) => key === requested) ? requested : "audit";
  let childCleanup, epoch = 0;
  v.innerHTML = `<div class="tabs ntabs adm-tabs as-tabs" role="group" aria-label="${bi("অডিট ও সিকিউরিটি বিভাগ","Audit and security sections")}">${tabs.map(([key, icon, label]) =>
    `<button type="button" class="chip" data-security-tab="${key}" aria-controls="sec-out" aria-pressed="false">${ico(icon)} ${label}</button>`).join("")}</div><div id="sec-out"></div>`;
  const panels = $("#sec-out", v), buttons = $$("[data-security-tab]", v);
  const open = (key, options) => {
    const visit = ++epoch;
    childCleanup?.(); childCleanup = null;
    tab = key;
    sessionStorage.setItem("nabiad_sec_tab", tab);
    buttons.forEach(btn => {
      const active = btn.dataset.securityTab === tab;
      btn.classList.toggle("on", active); btn.setAttribute("aria-pressed", active);
    });
    const panel = document.createElement("div");
    panels.replaceChildren(panel);
    Promise.resolve(tabs.find(([id]) => id === tab)[3](panel, options, open)).then(dispose => {
      if (visit !== epoch || !panel.isConnected) { dispose?.(); return; }
      childCleanup = dispose;
    }).catch(() => {
      if (panel.isConnected && visit === epoch) panel.innerHTML = `<div class="alert rd">${bi("এই বিভাগ লোড হয়নি","This section could not load")}</div>`;
    });
  };
  buttons.forEach(btn => btn.onclick = () => { if (btn.dataset.securityTab !== tab) open(btn.dataset.securityTab); });
  open(tab);
  return () => { ++epoch; childCleanup?.(); };
}
function securityMetrics(cards) {
  return `<div class="as-metrics">${cards.map(([label,value,sub]) => `<div class="card as-kpi"><span>${label}</span><strong>${esc(value)}</strong>${sub ? `<small class="mut">${esc(sub)}</small>` : ""}</div>`).join("")}</div>`;
}
const asUnavailable = () => bi("পাওয়া যায়নি","Unavailable");
function backupSheets(data) {
  const sheets = {};
  for (const [name, rows] of Object.entries(data || {})) {
    if (!Array.isArray(rows) || !rows.length) continue;
    const keys = [...new Set(rows.flatMap(row => Object.keys(row)))];
    sheets[name] = [keys, ...rows.map(row => keys.map(key => row[key] != null && typeof row[key] === "object" ? JSON.stringify(row[key]) : row[key]))];
  }
  if (!Object.keys(sheets).length) throw new Error(bi("এক্সপোর্টের রেকর্ড নেই","No records to export"));
  return sheets;
}
function backupDetails(r, data) {
  const entries = Object.entries(data || {}).filter(([,rows]) => Array.isArray(rows));
  const counts = entries.map(([name,rows]) => `<div class="kv"><span>${esc(auditTable(name))}</span><b class="num">${money0(rows.length)}</b></div>`).join("");
  modal(`<h2>${bi("ব্যাকআপের বিস্তারিত","Snapshot details")}</h2><p class="mut sm">${esc(auditStamp(r.at))} · ${bi("ঢাকা সময়","Dhaka time")}</p>
    ${counts || `<div class="empty">${bi("এই snapshot-এ টেবিল পাওয়া যায়নি","No tables found in this snapshot")}</div>`}
    <div class="modal-actions"><button class="btn pri" type="button" id="backup-detail-close">${bi("বন্ধ","Close")}</button></div>`,
    (root, close) => $("#backup-detail-close",root).onclick = close);
}
function backupRestoreModal(snapshot, preview, refresh, applyRestore = tables => API.restoreSnapshot(snapshot.id, true, tables)) {
  const exclusions = preview.excluded.map(auditTable).join(", ");
  const name = row => esc(auditTable(row.table));
  const candidate = row => !row.unavailable && row.missing > 0;
  const eligible = preview.tables.filter(candidate);
  modal(`<h2>${bi("রিস্টোর প্রিভিউ", "Restore preview")}</h2>
    <p class="mut sm">${esc(auditStamp(snapshot.at))}${snapshot.filename ? " · " + esc(snapshot.filename) : " · #" + esc(snapshot.id)}</p>
    <p>${bi("হারানো রেকর্ড যোগ হবে। বর্তমান রেকর্ড অক্ষত থাকবে। রিস্টোরের আগে বর্তমান ডাটার একটি snapshot নেওয়া হবে।",
      "Restore adds missing records and keeps existing records. A snapshot of current data is taken before applying changes.")}</p>
    <div class="tw cards"><table class="adm-restore-table"><thead><tr><th>${bi("বিভাগ", "Table")}</th><th>${bi("ব্যাকআপে", "In backup")}</th><th>${bi("অনুপস্থিত", "Missing")}</th></tr></thead><tbody>
    ${preview.tables.map(row => `<tr><td>${candidate(row) ? `<label><input type="checkbox" value="${esc(row.table)}" data-restore-table checked> ${name(row)}</label>` : name(row)}</td>
    <td>${row.unavailable ? "—" : money0(row.snapshot)}</td><td>${row.unavailable ? bi("টেবিল নেই", "Table unavailable") : money0(row.missing)}</td></tr>`).join("")}
    </tbody></table></div>
    ${exclusions ? `<p class="mut sm">${bi("আলাদা রিকভারি প্রয়োজন", "Requires separate recovery")} · ${esc(exclusions)}</p>` : ""}
    <p class="mut sm">${bi("প্রিভিউতে primary key ধরে গণনা হয়। অন্য unique key-এর অমিলে কিছু রেকর্ড বাদ যেতে পারে। লগইন ও ফাইল স্টোরেজ আলাদাভাবে রিকভার করতে হয়।",
      "Preview counts missing primary keys. Other unique conflicts can reduce the restored count. Sign-in credentials and stored files require separate recovery.")}</p>
    ${eligible.length ? `<label class="f">${bi("নিশ্চিত করতে RESTORE লিখুন", "Type RESTORE to confirm")}<input class="in" id="bk-restore-confirm" autocomplete="off" spellcheck="false"></label>`
      : `<p>${bi("রিস্টোর করার মতো অনুপস্থিত রেকর্ড নেই।", "There are no missing records to restore.")}</p>`}
    <div class="hint" id="bk-restore-result" role="status" aria-live="polite"></div>
    <div id="bk-restore-breakdown"></div>
    <div class="modal-actions"><button class="btn" type="button" id="bk-restore-close">${bi("বন্ধ", "Close")}</button>
    ${eligible.length ? `<button class="btn pri" type="button" id="bk-restore-apply" disabled>${bi("নির্বাচিত রিস্টোর", "Restore Selected")}</button>` : ""}</div>`, (root, close) => {
    const panel = $("#bk-restore-result", root), apply = $("#bk-restore-apply", root), closeButton = $("#bk-restore-close", root);
    const input = $("#bk-restore-confirm", root), tables = $$("[data-restore-table]", root);
    let busy = false, completed = false;
    closeButton.onclick = close;
    if (!apply) return;
    const update = () => { apply.disabled = busy || completed || input.value.trim() !== "RESTORE" || !tables.some(box => box.checked); };
    input.oninput = update;
    tables.forEach(box => box.onchange = update);
    apply.onclick = async () => {
      if (apply.disabled) return;
      busy = true; update();
      input.disabled = closeButton.disabled = true;
      tables.forEach(box => box.disabled = true);
      panel.textContent = bi("রিস্টোর চলছে…", "Restoring…");
      try {
        const result = await applyRestore(tables.filter(box => box.checked).map(box => box.value));
        completed = true;
        panel.textContent = bi(`${money0(result.inserted)}টি রেকর্ড রিস্টোর হয়েছে।`, `${money0(result.inserted)} records restored.`)
          + (result.restore_point ? " · " + bi("রিস্টোরের আগের snapshot", "Pre-restore snapshot") + " #" + result.restore_point : "");
        const actual = (result.tables || []).filter(row => !row.unavailable && row.missing > 0);
        if ($("#bk-restore-breakdown", root) && actual.length) {
          $("#bk-restore-breakdown", root).innerHTML = `<h3>${bi("রিস্টোরের ফলাফল", "Restore results")}</h3>${actual.map(row =>
            `<div class="kv"><span>${name(row)}</span><b class="num">${money0(row.inserted)} / ${money0(row.missing)}</b></div>`).join("")}`;
        }
        if (result.inserted) {
          balCache.clear(); CBLED = null; CBL = null;
          ["cash", "bal", "br", "inv", "dist"].forEach(key => dropCache(key));
          reload().then(refreshBadges).catch(() => {});
        }
        await refresh();
      } catch (error) {
        const message = error.message || String(error);
        panel.textContent = /restore_blocked_by_open_leaf_mark/.test(message)
          ? bi("একটি চেকের জন্য খোলা leaf mark আছে। চেক বাদ দিয়ে অন্য টেবিল রিস্টোর করতে পারেন।", "An open cheque leaf mark needs reconciliation. You can deselect Cheques and restore the other tables if they have no missing cheque dependencies.")
          : bi("রিস্টোর সম্পন্ন হয়নি। ", "Restore did not complete. ") + message;
      } finally {
        busy = false;
        closeButton.disabled = false;
        input.disabled = completed;
        tables.forEach(box => box.disabled = completed);
        update();
      }
    };
  });
}
/* Off-site backup status for the Backup page. runs: array (newest first) | null (log table not installed) | undefined (could not load) */
const OFFSITE_STALE_H = { db: 36, storage: 9 * 24 };
function offsiteStatus(runs, kind) {
  const label = kind === "db" ? bi("শেষ off-site (ডাটাবেস)", "Last off-site (database)") : bi("শেষ off-site (ছবি)", "Last off-site (photos)");
  if (runs === undefined) return { card: [label, asUnavailable(), ""], warn: "" };
  if (runs === null) return { card: [label, bi("সেটআপ হয়নি", "Not set up"), bi("schema_offsite_backup_runs.sql প্রয়োগ ও workflow চালু করুন", "Apply schema_offsite_backup_runs.sql and enable the workflow")], warn: kind === "db" ? bi("Off-site backup এখনো চালু নেই — ডাটাবেস নষ্ট হলে এই Backup-ও হারাবে।", "Off-site backup is not set up yet. If the database is lost, these backups are lost with it.") : "" };
  const mine = runs.filter(r => r.kind === kind), ok = mine.find(r => r.ok), last = mine[0];
  const failedLast = !!last && !last.ok;
  if (!ok) return { card: [label, "—", failedLast ? bi("শেষ run ব্যর্থ", "Last run failed") : bi("এখনো সফল run নেই", "No successful run yet")], warn: failedLast ? bi("শেষ off-site run ব্যর্থ হয়েছে।", "The last off-site run failed.") : "" };
  const hours = (Date.now() - Date.parse(ok.at)) / 36e5, stale = hours > OFFSITE_STALE_H[kind];
  const sub = [relTime(ok.at), stale ? "⚠ " + bi("পুরনো", "stale") : "", failedLast ? bi("শেষ run ব্যর্থ", "last run failed") : ""].filter(Boolean).join(" · ");
  return { card: [label, auditStamp(ok.at), sub], warn: stale || failedLast ? bi(`${kind === "db" ? "ডাটাবেস" : "ছবি"} off-site backup ${stale ? "সময়মতো হয়নি" : "শেষবার ব্যর্থ হয়েছে"} — GitHub Actions দেখুন।`, `${kind === "db" ? "Database" : "Photo"} off-site backup ${stale ? "is overdue" : "failed on its last run"}. Check GitHub Actions.`) : "" };
}
async function vBackup(out) {
  out.innerHTML = head(bi("ব্যাকআপ ও রিস্টোর", "Backup & Restore"), `${!DEMO ? `<button class="btn" type="button" id="bk-upload">${ico("plus")} ${bi("আপলোড ও রিস্টোর", "Upload & Restore")}</button>` : ""}<button class="btn pri" type="button" id="bk-now">${ico("save")} ${bi("এখনই Backup","Backup now")}</button><button class="btn" type="button" id="bk-dl">${ico("dl")} ${bi("বর্তমান ডাটা (Excel)","Current data (Excel)")}</button>`) +
    `${!DEMO ? `<input type="file" hidden id="bk-upload-file" accept=".json,application/json">
      <p class="mut sm" id="bk-upload-status" role="status"></p>` : ""}
      <div id="bk-kpi"></div><div class="card flush" id="bk-archive">
      <div class="ch"><h3>${bi("ব্যাকআপ তালিকা","Backup history")}</h3><span class="tag" id="bk-count" role="status"></span></div>
      <div class="as-result as-toolbar"><div class="chips" role="group" aria-label="${bi("ব্যাকআপের ধরন","Backup type")}">${[["",bi("সব","All")],["auto",bi("স্বয়ংক্রিয়","Automatic")],["manual",bi("ম্যানুয়াল","Manual")],["other",bi("অন্যান্য","Other")]].map(([key,label]) => `<button type="button" class="chip" data-bk-kind="${key}" aria-pressed="false">${label}</button>`).join("")}</div>
      <button type="button" class="btn sm" id="bk-refresh">${bi("রিফ্রেশ","Refresh")}</button></div>
      <div id="bk-list"></div></div>`;
  const g = id => $("#" + id,out), list = g("bk-list");
  const kind = value => ({auto:bi("স্বয়ংক্রিয়","Automatic"),manual:bi("ম্যানুয়াল","Manual"),restore_point:bi("রিস্টোরের আগের ব্যাকআপ","Pre-restore snapshot"),other:bi("অন্যান্য","Other")})[value] || bi("অন্যান্য","Other");
  let rows = [], selected = "", busy = false, offsite;
  const timestamp = row => row ? auditStamp(row.at) : "—";
  function draw() {
    const auto = rows.filter(r => r.kind === "auto"), manual = rows.filter(r => r.kind === "manual");
    const fresh = auto[0] && Date.now() - Date.parse(auto[0].at) < 36 * 3600000;
    const offDb = offsiteStatus(offsite, "db"), offSt = offsiteStatus(offsite, "storage"), warns = [offDb.warn, offSt.warn].filter(Boolean);
    g("bk-kpi").innerHTML = warns.map(w => `<div class="alert rd" role="alert">${esc(w)}</div>`).join("") + securityMetrics([
      [bi("শেষ স্বয়ংক্রিয়","Latest automatic"),timestamp(auto[0]),auto[0] ? (fresh ? relTime(auto[0].at) : bi("৩৬ ঘণ্টা পেরিয়েছে","Older than 36 hours")) : bi("স্বয়ংক্রিয় snapshot পাওয়া যায়নি","No automatic snapshot found")],
      [bi("শেষ ম্যানুয়াল","Latest manual"),timestamp(manual[0]),manual[0] ? bi("রেকর্ড ","Records ") + money0(manual[0].size_rows) : ""],
      [bi("সংরক্ষিত snapshot","Stored snapshots"),String(rows.length),bi("স্বয়ংক্রিয় ","Automatic ") + auto.length + " · " + bi("ম্যানুয়াল ","Manual ") + manual.length + " · " + bi("অন্যান্য ","Other ") + (rows.length-auto.length-manual.length)],
      [bi("নির্ধারিত সময়","Configured schedule"),bi("প্রতিদিন ০০:০০","Daily at 00:00"),bi("ঢাকা সময়","Dhaka time")],
      offDb.card, offSt.card
    ]);
    const visible = rows.filter(r => !selected || (["auto","manual"].includes(r.kind) ? r.kind : "other") === selected);
    g("bk-count").textContent = String(visible.length);
    $$("[data-bk-kind]",out).forEach(btn => {
      btn.classList.toggle("on",btn.dataset.bkKind === selected); btn.setAttribute("aria-pressed",btn.dataset.bkKind === selected);
    });
    list.innerHTML = visible.length ? visible.map(r => `<article class="bkr"><span class="bki ${r.kind === "auto" ? "auto" : "manual"}">${ico(r.kind === "auto" ? "clock" : "save")}</span>
      <div class="bkb"><b>${esc(auditStamp(r.at))}</b><div class="mut sm">${kind(r.kind)} · ${bi("রেকর্ড","Records")} ${money0(r.size_rows)}</div></div>
      <div class="bka"><button type="button" class="btn sm" data-backup="details" data-id="${esc(r.id)}">${bi("বিস্তারিত","Details")}</button><button type="button" class="btn sm" data-backup="json" data-id="${esc(r.id)}">JSON</button>
      ${!DEMO ? `<button type="button" class="btn sm" data-backup="restore" data-id="${esc(r.id)}">${bi("প্রিভিউ","Preview")}</button>` : ""}
      <button type="button" class="btn sm" data-backup="xlsx" data-id="${esc(r.id)}">Excel</button>
      ${r.kind === "manual" ? `<button class="btn sm rdo" type="button" data-backup="remove" data-id="${esc(r.id)}" aria-label="${bi("ম্যানুয়াল ব্যাকআপ মুছুন","Delete manual backup")}">${ico("trash")}</button>` : ""}</div></article>`).join("") :
      `<div class="empty">${bi("এই ধরনের কোনো snapshot নেই","No snapshots match this type")}</div>`;
  }
  async function refresh() {
    if (busy) return;
    busy = true; g("bk-refresh").disabled = true;
    list.innerHTML = `<div class="empty">${bi("লোড হচ্ছে…","Loading…")}</div>`;
    try {
      const [data, runs] = await Promise.all([API.backups(), API.offsiteRuns().catch(() => undefined)]);
      if (!out.isConnected) return;
      offsite = runs;
      rows = [...data].sort((a,b) => Date.parse(b.at)-Date.parse(a.at)); draw();
    } catch {
      if (out.isConnected) {
        g("bk-kpi").textContent = ""; g("bk-count").textContent = "";
        list.innerHTML = `<div class="empty">${bi("ব্যাকআপ তালিকা লোড হয়নি। রিফ্রেশ করে আবার চেষ্টা করুন।","Backup history could not load. Refresh to retry.")}</div>`;
      }
    } finally { busy = false; g("bk-refresh").disabled = false; }
  }
  let backupAction = false;
  async function runBackupAction(button, task) {
    if (backupAction) return;
    backupAction = true; button.disabled = true;
    try { await task(); }
    catch (e) { if (out.isConnected) toast(e.message || String(e),"err"); }
    finally { backupAction = false; button.disabled = false; }
  }
  $$("[data-bk-kind]",out).forEach(btn => btn.onclick = () => { selected = btn.dataset.bkKind; if (!busy && g("bk-count").textContent) draw(); });
  list.onclick = e => {
    const btn = e.target.closest("[data-backup]"); if (!btn) return;
    const r = rows.find(item => String(item.id) === btn.dataset.id), action = btn.dataset.backup;
    if (!r) return;
    runBackupAction(btn,async () => {
      if (action === "remove") {
        if (r.kind !== "manual" || !ask(bi("এই ম্যানুয়াল snapshot মুছবেন?","Delete this manual snapshot?"))) return;
        await API.deleteBackup(r.id); if (out.isConnected) await refresh(); return;
      }
      if (action === "restore") {
        const preview = await API.restoreSnapshot(r.id).catch(error => {
          if (tallySchemaMissing(error)) throw new Error(bi("আগে schema_admin_restore.sql প্রয়োগ করুন।", "Apply schema_admin_restore.sql to enable restore."));
          throw error;
        });
        if (out.isConnected) backupRestoreModal(r, preview, refresh);
        return;
      }
      const data = await API.backupData(r.id);
      if (!out.isConnected) return;
      if (!data || typeof data !== "object") throw new Error(bi("Snapshot পড়া যায়নি","Snapshot could not be read"));
      const filename = `nabiad_backup_${r.at.slice(0,19).replace(/[:T]/g,"-")}_${r.id}`;
      if (action === "details") backupDetails(r,data);
      else if (action === "json") dlBlob(new Blob([JSON.stringify(data)],{type:"application/json"}),filename+".json");
      else await exportXlsx(backupSheets(data),filename+".xlsx");
    });
  };
  const upload = g("bk-upload"), uploadFile = g("bk-upload-file"), uploadStatus = g("bk-upload-status");
  if (upload) {
    upload.onclick = () => uploadFile.click();
    uploadFile.onchange = () => {
      const file = uploadFile.files[0];
      uploadFile.value = "";
      if (!file) return;
      return runBackupAction(upload, async () => {
        uploadStatus.textContent = bi("ব্যাকআপ ফাইল যাচাই হচ্ছে…", "Checking backup file…");
        try {
          if (!file.name.toLowerCase().endsWith(".json") || file.size > 25 * 1024 * 1024) {
            throw new Error(bi("২৫ MB-এর মধ্যে NABIAD JSON ব্যাকআপ বাছুন।", "Choose a NABIAD JSON backup of 25 MB or less."));
          }
          let data;
          try { data = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); }
          catch { throw new Error(bi("JSON ফাইলটি পড়া যায়নি।", "This JSON file could not be read.")); }
          if (!data || Array.isArray(data) || typeof data.taken_at !== "string" || !Number.isFinite(Date.parse(data.taken_at))) {
            throw new Error(bi("Backup history থেকে export করা NABIAD JSON ফাইল বাছুন।", "Choose a NABIAD JSON file exported from Backup history."));
          }
          const preview = await API.restoreUploadedBackup(data);
          if (out.isConnected) backupRestoreModal({at: data.taken_at, filename: file.name}, preview, refresh,
            tables => API.restoreUploadedBackup(data, true, tables));
        } catch (error) {
          uploadStatus.textContent = tallySchemaMissing(error) ? bi("আগে schema_admin_restore.sql-এর নতুন সংস্করণ প্রয়োগ করুন।", "Apply the updated schema_admin_restore.sql to enable uploads.")
            : /invalid_backup_file/.test(error.message || "") ? bi("ব্যাকআপ ফরম্যাটটি গ্রহণযোগ্য নয়।", "This backup format is unsupported.") : error.message || String(error);
          return;
        }
        uploadStatus.textContent = "";
      });
    };
  }
  g("bk-refresh").onclick = refresh;
  g("bk-now").onclick = () => runBackupAction(g("bk-now"),async () => {
    await API.backupNow();
    if (out.isConnected) { toast(bi("ব্যাকআপ নেওয়া হয়েছে","Backup created")); await refresh(); }
  });
  g("bk-dl").onclick = () => runBackupAction(g("bk-dl"),async () => {
    const data = await API.dumpAll();
    if (!out.isConnected) return;
    const failed = Object.keys(data).filter(key => data[key]?.error);
    const sheets = backupSheets(data);
    if (failed.length) sheets["Export status"] = [["Table","Status"], ...failed.map(key => [key,"Unavailable"])];
    await exportXlsx(sheets,`Nabiad_${failed.length ? "Partial" : "Full"}_Data_${today()}.xlsx`);
    if (failed.length) toast(bi("আংশিক এক্সপোর্ট হয়েছে। বাদ পড়া টেবিল Export status-এ আছে।","Partial export. See the Export status sheet for unavailable tables."),"err");
  });
  await refresh();
}
async function vSec(out, _options, open) {
  const F = {q:"", mode:""};
  out.innerHTML = head("Security", `<button class="btn" type="button" id="sc-refresh">${bi("রিফ্রেশ","Refresh")}</button>`) +
    `<div id="sc-overview"></div><div id="sc-lp"></div><div class="grid g2 as-panels"><div class="card" id="sc-devices"></div><div class="card" id="sc-recent"></div></div>
      <section class="card flush" id="sc-directory"><div class="ch"><h3>${bi("ব্যবহারকারী ও সাইন-ইন","Users and sign-ins")}</h3><span id="sc-count" class="tag" role="status"></span></div>
      <div class="as-result as-toolbar">${searchBox("sc-query",bi("নাম বা ইমেইল","Name or email"))}<select id="sc-mode" class="in" aria-label="${bi("ব্যবহারকারী ফিল্টার","User filter")}">
      <option value="">${bi("সব ব্যবহারকারী","All users")}</option><option value="disabled">${bi("নিষ্ক্রিয়","Inactive")}</option><option value="mfa">${bi("সক্রিয় · 2FA বন্ধ","Active · 2FA off")}</option></select></div><div id="sc-users"></div></section>`;
  const g = id => $("#" + id,out), unknown = asUnavailable();
  if (typeof salesLoginPolicyCard === "function") salesLoginPolicyCard(g("sc-lp"));
  let users = [], byId = new Map(), sessions = null, refreshing = false;
  g("sc-query").setAttribute("aria-label",bi("ব্যবহারকারী খুঁজুন","Search users"));
  function drawUsers() {
    const q = chequeSearchKey(F.q);
    const visible = users.filter(u => (!q || chequeSearchKey([u.name,u.email].join(" ")).includes(q)) &&
      (F.mode === "disabled" ? !u.active : F.mode === "mfa" ? u.active && byId.get(u.id)?.has_2fa === false : true));
    g("sc-count").textContent = String(visible.length);
    g("sc-users").innerHTML = visible.length ? visible.map(u => {
      const sec = byId.get(u.id);
      return `<article class="ur"><div class="as-user-ref">${avaEl(u.id,u.name,u.email)}<div class="ub"><b>${esc(u.name || "—")}</b> <span class="pill">${esc(u.role)}</span><div class="mut xs">${esc(u.email || "")}</div></div></div>
      <div class="as-user-state"><span class="tag">${u.active ? bi("সক্রিয়","Active") : bi("নিষ্ক্রিয়","Inactive")}</span><span class="tag">2FA · ${sec ? sec.has_2fa ? bi("চালু","On") : bi("বন্ধ","Off") : unknown}</span><span class="mut sm">${sec ? bi(`${sec.sessions} সেশন`,`${sec.sessions} sessions`) : ""}</span></div>
      <div class="ut"><span class="mut xs">${bi("শেষ সাইন-ইন","Last sign-in")}</span><b class="sm">${esc(auditStamp(u.last_sign_in_at || sec?.last_sign_in_at))}</b></div>
      ${u.id ? `<button type="button" class="btn sm" data-user-security="${esc(u.id)}">${bi("নিরাপত্তা","Manage security")}</button>` : ""}</article>`;
    }).join("") : `<div class="empty">${bi("কোনো ব্যবহারকারী মেলেনি","No users match")}</div>`;
  }
  async function refresh() {
    if (refreshing) return;
    refreshing = true; const button = g("sc-refresh"); button.disabled = true;
    const settled = await Promise.allSettled([API.userLogins(),API.userSec(),API.userSessions(S.me.id),API.backups(),API.audit({act:"delete",from:addDays(auditDate(Date.now()),-6),to:auditDate(Date.now()),limit:6})]);
    refreshing = false; button.disabled = false;
    if (!out.isConnected) return;
    const [logins, sec, own, backups, recent] = settled.map(r => r.status === "fulfilled" ? r.value : null);
    users = logins ?? [];
    byId = new Map((sec || []).map(u => [u.user_id,u]));
    sessions = own;
    const enrolled = users.filter(u => u.active && byId.get(u.id)?.has_2fa).length;
    const eligible = users.filter(u => u.active).length, known = users.filter(u => u.active && byId.has(u.id)).length;
    const auto = backups?.find(r => r.kind === "auto");
    g("sc-overview").innerHTML = securityMetrics([
      [bi("সংযোগ","Connection"),location.protocol === "https:" ? "HTTPS" : (DEMO ? "Demo" : "HTTP"),location.host],
      [bi("সক্রিয় অ্যাকাউন্টে 2FA","2FA on active accounts"),sec && logins && known===eligible ? `${enrolled} / ${eligible}` : unknown,""],
      [bi("আপনার সেশন","Your sessions"),own ? String(own.length) : unknown,""],
      [bi("শেষ স্বয়ংক্রিয় ব্যাকআপ","Latest automatic backup"),auto ? auditStamp(auto.at) : backups ? "—" : unknown,auto ? relTime(auto.at) : ""]
    ]);
    g("sc-devices").innerHTML = `<h3>${bi("আপনার সাইন-ইন সেশন","Your signed-in sessions")}</h3><p class="mut sm as-break">${esc(S.me.email || "")}</p>${own ? own.length ? own.map(row => `<div class="scrow">${sessionDevice(row)}
      ${!row.mine ? `<button type="button" class="btn sm" data-sc-device="${esc(row.id)}">${bi("লগআউট","Sign out")}</button>` : ""}</div>`).join("") : `<p class="mut sm">${bi("কোনো সক্রিয় সেশন নেই","No active sessions")}</p>` : `<p class="mut sm">${bi("সেশনের তথ্য লোড হয়নি","Session information could not load")}</p>`}
      <div class="adm-actions st-btns"><button type="button" class="btn" id="sc-oth" ${own && !own.some(row => !row.mine) ? "disabled" : ""}>${bi("অন্য ডিভাইস লগআউট","Sign Out Others")}</button><a class="btn" href="#/settings">${bi("পাসওয়ার্ড ও 2FA","Password and 2FA")}</a></div>`;
    g("sc-recent").innerHTML = `<h3>${bi("গত ৭ দিনের সাম্প্রতিক ডিলিট","Recent deletions · 7 days")}</h3>${recent ? recent.length ? recent.map(r => `<div class="scrow"><div class="as-break"><b>${esc(auditTable(r.tbl))} · ${esc(auditKey(r) || "—")}</b><div class="mut sm">${esc(auditActor(r))} · ${esc(auditStamp(r.at))}</div></div></div>`).join("") : `<p class="mut sm">${bi("এই সময়ে ডিলিট নেই","No deletions in this period")}</p>` : `<p class="mut sm">${bi("ডিলিটের রেকর্ড লোড হয়নি","Deletion activity could not load")}</p>`}
      <button type="button" class="btn sm" id="sc-audit-link">${bi("অডিট লগে দেখুন","View in Audit Log")}</button>`;
    g("sc-audit-link").onclick = () => open("audit",{deletions:true});
    if (logins) drawUsers();
    else { g("sc-count").textContent = ""; g("sc-users").innerHTML = `<div class="empty">${bi("ব্যবহারকারীর তালিকা লোড হয়নি","User sign-ins could not load")}</div>`; }
  }
  let revoking = false;
  g("sc-devices").onclick = async e => {
    const btn = e.target.closest("#sc-oth,[data-sc-device]");
    if (!btn || revoking || !ask(btn.id === "sc-oth" ? bi("অন্য ডিভাইসগুলো লগআউট করবেন?","Sign out other devices?") : bi("এই সেশনটি বন্ধ করবেন?","Sign out this session?"))) return;
    revoking = true; btn.disabled = true;
    try {
      if (btn.id === "sc-oth") await API.signOutOthers();
      else if (sessions?.some(r => !r.mine && String(r.id) === btn.dataset.scDevice)) await API.revokeSessions(S.me.id,btn.dataset.scDevice);
      if (out.isConnected) await refresh();
    } catch (err) { toast(err.message || String(err),"err"); }
    finally { revoking = false; btn.disabled = false; }
  };
  g("sc-users").onclick = e => {
    const btn = e.target.closest("[data-user-security]"), user = btn && users.find(u => String(u.id) === btn.dataset.userSecurity);
    if (user) userSecModal(user, () => { if (out.isConnected) refresh(); });
  };
  g("sc-query").oninput = e => { F.q = e.target.value; if (g("sc-count").textContent) drawUsers(); };
  g("sc-mode").onchange = e => { F.mode = e.target.value; if (g("sc-count").textContent) drawUsers(); };
  g("sc-refresh").onclick = refresh;
  await refresh();
}
Object.assign(SbAPI, {
  async auditItemCatalog() { return fetchAll("inv_items", "id", "id,name,unit"); },
  async audit(f) {
    const lim = f.limit || 500, off = f.offset || 0;
    let q = sb.from("audit_log").select("*").order("at",{ascending:false}).order("id",{ascending:false}).range(off, off + lim - 1);
    if (f.tbl) q = q.eq("tbl",f.tbl);
    if (f.act) q = q.eq("action",f.act);
    if (f.from) q = q.gte("at", f.from + "T00:00:00+06:00");
    if (f.to) q = q.lt("at", addDays(f.to,1) + "T00:00:00+06:00");
    if (f.before) q = q.lt("at", f.before);
    const {data,error} = await q; if (error) throw error; return data;
  },
  async clearAudit(before) { const { data, error } = await sb.rpc("clear_audit", { before }); if (error) throw error; return data; },
  async deleteBackup(id) { const { error } = await sb.rpc("delete_backup", { bid: id }); if (error) throw error; },
  async userLogins() { const { data, error } = await sb.rpc("user_logins"); if (error) throw error; return data; },
  async verifyPassword(p) { const { data, error } = await sb.rpc("verify_my_password", { p }); if (error) throw error; return !!data; },
  async userSec() { const { data, error } = await sb.rpc("admin_user_security"); if (error) throw error; return data || []; },
  async userSessions(id) { const { data, error } = await sb.rpc("admin_sessions", { p_user: id }); if (error) throw error; return data || []; },
  async revokeSessions(id, sid) { const { data, error } = await sb.rpc("admin_revoke_sessions", { p_user: id, p_session: sid || null }); if (error) throw error; return data; },
  async reset2fa(id) { const { error } = await sb.rpc("admin_reset_2fa", { p_user: id }); if (error) throw error; },
  async setUserEmail(id, e) { const { error } = await sb.rpc("admin_set_email", { p_user: id, p_email: e }); if (error) throw error; },
  async deleteUser(id) { const { error } = await sb.rpc("admin_delete_user", { p_user: id }); if (error) throw error; },
  async userActivity(id) { const { data, error } = await sb.from("audit_log").select("*").eq("user_id", id).order("at", { ascending: false }).limit(25); if (error) throw error; return data || []; },
  async pushMine() { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (!sub) return null; const { data } = await sb.from("push_subs").select("summary").eq("endpoint", sub.endpoint).maybeSingle(); return { sub, row: data }; },
  async pushOn(sub) { const j = sub.toJSON(), { data: { user } } = await sb.auth.getUser(); const { error } = await sb.from("push_subs").upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 160), summary: true }, { onConflict: "endpoint" }); if (error) throw error; },
  async pushOff(endpoint) { await sb.from("push_subs").delete().eq("endpoint", endpoint); },
  async pushSummary(endpoint, on) { const { error } = await sb.from("push_subs").update({ summary: on }).eq("endpoint", endpoint); if (error) throw error; },
  async pushTest() { const { data, error } = await sb.functions.invoke("notify", { body: {} }); if (error) throw error; return data; },
  // 2FA checks fail closed: an error is thrown, never read as "2FA not needed".
  async mfaLevel() {
    if (navigator.onLine) {
      try { const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); if (error) throw error; if (data?.currentLevel) return data; }
      catch (e) { if (!isNetErr(e)) throw e; }
    }
    const l = mfaStoredLevel(); if (!l) throw new Error("mfa_level_unavailable"); return l;   // offline: the session saved on this device, without a token refresh
  },
  async mfaNeeded() { const l = await this.mfaLevel(); return l.nextLevel === "aal2" && l.currentLevel !== "aal2"; },
  async mfaFactor() { const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error; return (data?.totp || []).find(f => f.status === "verified") || null; },
});
Object.assign(DemoAPI, {
  async audit(f) {
    const from = f.from ? Date.parse(f.from + "T00:00:00+06:00") : -Infinity;
    const to = f.to ? Date.parse(addDays(f.to,1) + "T00:00:00+06:00") : Infinity;
    const before = f.before ? Date.parse(f.before) : Infinity, off = f.offset || 0;
    return demoStore.audit.filter(r => {
      const at = Date.parse(r.at);
      return (!f.tbl || r.tbl === f.tbl) && (!f.act || r.action === f.act) && at >= from && at < to && at < before;
    }).sort((a,b) => Date.parse(b.at) - Date.parse(a.at) || Number(b.id) - Number(a.id)).slice(off, off + (f.limit || 500));
  },
  async clearAudit(before) { const n = demoStore.audit.filter(r => r.at < before).length; demoStore.audit = demoStore.audit.filter(r => r.at >= before); this.aud("audit_log", "delete", `${n} rows cleared`, null, null); this.save(); return n; },
  async deleteBackup(id) { demoStore.backups = (demoStore.backups || []).filter(b => b.id !== id); this.save(); },
  async userLogins() { return [{ email: "admin@demo", name: S.me.name, role: "admin", active: true, last_sign_in_at: new Date().toISOString() }]; },
  async verifyPassword() { return true; }, async userSec() { return []; },
  async auditItemCatalog() { return (await this.ivStore()).items; },
  async userSessions() { return [{ id: "d1", created_at: new Date().toISOString(), last_seen: new Date().toISOString(), user_agent: navigator.userAgent, ip: "demo", aal: "aal1", mine: true }]; },
  async revokeSessions() { return 0; }, async reset2fa() { }, async setUserEmail(id, e) { const u = (demoStore.users || []).find(x => x.id === id); if (u) { u.email = e; this.save(); } }, async deleteUser(id) { demoStore.users = (demoStore.users || []).filter(x => x.id !== id); this.save(); },
  async userActivity() { return []; }, async pushMine() { return null; }, async pushOn() {}, async pushOff() {}, async pushSummary() {}, async pushTest() { return { ok: 0 }; }, async mfaLevel() { return { currentLevel: "aal1", nextLevel: "aal1" }; }, async mfaNeeded() { return false; }, async mfaFactor() { return null; },
});


/* =================== v6.210: Admin "view as user" (read-only preview) ===================
   An Admin can see the app the way a chosen Staff or Boss user sees it: that user's role, module access, menus, pages and buttons.
   It is NOT impersonation. The Admin's own session stays signed in, so the server still treats every request as the Admin, and:
   - every write is refused in the browser while the preview is on (Supabase client wrapper below + Outbox + demo save);
   - anything that got past the browser would still be recorded under the Admin's name by the database;
   - a preview only starts after the database has written "view_as_start" to the audit log (admin_log_view_as, schema_view_as_audit.sql),
     and "view_as_end" is written when it ends. Nothing is kept on the device: reloading the page ends the preview.
   Any non-Admin role can be previewed (nothing here is tied to staff/boss). For a login linked to a sales person (v6.212), the database
   function admin_view_as_scope returns that person's team and parties, and viewAsApplyScope narrows the distribution reads to them. */
const VA_READ_RPC = new Set(["tally_balance_check", "tally_dashboard_summary", "tally_ledger_list", "tally_ledger_statement", "tally_voucher_search",
  "tally_overview", "tally_recon_cash", "tally_recon_changes", "tally_recon_coverage", "tally_recon_shared", "tally_sync_health", "tally_sync_runs_list",
  "tally_voucher_filters", "distribution_collection_posting_status", "cashbank_collection_posting_status", "user_logins", "admin_sessions", "admin_user_security"]);   /* read-only RPCs; every other RPC is refused */
const viewAsDenied = () => Object.assign(new Error(bi("এটা শুধু-দেখার প্রিভিউ: কিছু সেভ বা বদলানো যাবে না। নিজের হিসেবে কাজ করতে প্রিভিউ বন্ধ করুন।",
  "This is a read-only preview: nothing can be saved or changed. Exit the preview to work as yourself.")), { code: "view_as_read_only" });
let VA = null;   /* { me, sb, target } while a preview is on */
function vaWrap(obj, blocked, sub = {}) {
  return new Proxy(obj, { get(o, k) {
    if (blocked.includes(k)) return () => { throw viewAsDenied(); };
    if (Object.hasOwn(sub, k)) return sub[k];
    const v = Reflect.get(o, k, o); return typeof v === "function" ? v.bind(o) : v;
  } });
}
/* the Supabase client used while a preview is on: reads pass through, every write path throws */
function viewAsClient(real) {
  const auth = vaWrap(real.auth, ["updateUser", "signUp", "resetPasswordForEmail", "linkIdentity", "unlinkIdentity"],
    real.auth.mfa ? { mfa: vaWrap(real.auth.mfa, ["enroll", "unenroll", "challenge", "verify", "challengeAndVerify"]) } : {});
  const storage = vaWrap(real.storage, ["createBucket", "updateBucket", "deleteBucket", "emptyBucket"],
    { from: b => vaWrap(real.storage.from(b), ["upload", "update", "remove", "move", "copy", "uploadToSignedUrl", "createSignedUploadUrl"]) });
  return vaWrap(real, ["schema", "rest"], {
    from: t => vaWrap(real.from(t), ["insert", "upsert", "update", "delete"]),
    rpc: (name, args, opts) => { if (!VA_READ_RPC.has(name)) throw viewAsDenied(); return real.rpc(name, args, opts); },
    auth, storage, functions: vaWrap(real.functions, ["invoke"])
  });
}
const vaRole = r => ({ staff: "Staff", boss: "Boss", admin: "Admin", sales: "Sales" }[r] || String(r || ""));
function viewAsBar() {
  const t = VA?.target || S.me;
  return `<div class="va-bar" role="status"><span class="va-ic">${ico("eye")}</span><div class="va-t"><b>${bi("ইউজার হিসেবে দেখছেন", "Viewing as")} ${esc(t.name || t.email || "")} · ${esc(vaRole(t.role))}</b>
    <span>${bi("শুধু দেখা: কিছু সেভ হবে না। মেনু, পেজ ও বাটন এই ইউজারের মতো; ডাটা আপনার Admin অ্যাকাউন্ট দিয়ে লোড হয়েছে।", "Read-only: nothing is saved. Menus, pages and buttons match this user; data is loaded with your Admin account.")}</span>
    ${VA?.scope?.scoped ? `<span class="va-scope">${ico("users")} ${bi("সেলস টিম", "Sales team")}${VA.scope.person?.name ? `: <b>${esc(VA.scope.person.name)}</b>` : ""}${VA.scope.person?.level ? " · " + esc(VA.scope.person.level) : ""} · ${bi(`${(VA.scope.party_ids || []).length}টি পার্টি`, `${(VA.scope.party_ids || []).length} parties`)}${(VA.scope.team || []).length > 1 ? " · " + bi(`টিমে ${VA.scope.team.length} জন`, `${VA.scope.team.length} people in team`) : ""}</span>` : ""}</div>
    <button type="button" class="btn sm va-exit" id="va-exit">${bi("প্রিভিউ বন্ধ", "Exit preview")}</button></div>`;
}
const viewAsLogErr = e => /admin_log_view_as|PGRST202|schema cache|does not exist/i.test(`${e?.code || ""} ${e?.message || ""}`)
  ? bi("প্রিভিউ চালু করা যায়নি: আগে ডাটাবেসে schema_view_as_audit.sql প্রয়োগ করুন (প্রতিটি প্রিভিউ অডিট লগে লেখা থাকে)।", "Preview not started: apply schema_view_as_audit.sql to the database first (every preview is written to the audit log).")
  : bi("প্রিভিউ চালু করা যায়নি, কারণ অডিট লগে লেখা যায়নি: ", "Preview not started because it could not be written to the audit log: ") + (e?.message || e);
function viewAsStart(u) {
  if (!u || VA || S.me?.role !== "admin" || u.role === "admin" || u.id === S.me.id) return;
  if (!DEMO && !navigator.onLine) return toast(bi("প্রিভিউর জন্য ইন্টারনেট লাগবে", "Connect to the internet to start a preview"), "err");
  if (Outbox.count()) return toast(bi("আগে না-সিঙ্ক হওয়া এন্ট্রিগুলো সিঙ্ক করুন, তারপর প্রিভিউ চালু করুন।", "Sync the unsynced entries first, then start the preview."), "err");
  const access = u.module_access == null ? bi("রোলের ডিফল্ট", "Role defaults") : MODULE_ACCESS.filter(([k]) => u.module_access[k]?.entry || u.module_access[k]?.edit)
    .map(([k, bn, en]) => bi(bn, en) + " · " + [u.module_access[k].entry && bi("এন্ট্রি", "Entry"), u.module_access[k].edit && bi("এডিট", "Edit")].filter(Boolean).join(" + ")).join(", ") || bi("এন্ট্রি ও এডিট বন্ধ", "Entry and edit disabled");
  modal(`<h2>${ico("eye")} ${bi("ইউজার হিসেবে দেখুন", "View as user")}</h2>
    <div class="uh" style="margin:4px 0 12px">${avaEl(u.id, u.name, u.email)}<div class="ue"><b>${esc(u.name || "—")}</b><div class="mut xs">${esc(u.email || "")} · ${esc(vaRole(u.role))}${u.active ? "" : " · " + bi("নিষ্ক্রিয়", "Inactive")}</div></div></div>
    <p class="mut sm">${bi("মডিউল অ্যাক্সেস", "Module access")}: ${esc(access)}</p>
    <ul class="va-list sm">
      <li>${bi("অ্যাপ এই ইউজারের রোল ও মডিউল অ্যাক্সেস দিয়ে দেখাবে: একই মেনু, পেজ ও বাটন।", "The app shows this user's role and module access: the same menus, pages and buttons.")}</li>
      <li>${bi("শুধু দেখা। প্রিভিউতে কোনো সেভ, এডিট, ডিলিট বা অনুমোদন হবে না।", "Read-only. Nothing can be saved, edited, deleted or approved during the preview.")}</li>
      <li>${u.sales_person_id ? bi("এই ইউজার একজন সেলস পার্সনের সাথে যুক্ত: পার্টি, কালেকশন, লেজার ও ডিস্ট্রিবিউশন অর্ডার শুধু তার টিমের দেখাবে।", "This user is linked to a sales person: parties, collections, ledger and distribution orders show only their team's.") : bi("ডাটা আপনার Admin অ্যাকাউন্ট দিয়ে লোড হয়, তাই কিছু তালিকায় (যেমন রিমাইন্ডার) ইউজারের চেয়ে বেশি দেখা যেতে পারে।", "Data is loaded with your Admin account, so some lists (such as reminders) can show more than this user sees.")}</li>
      <li>${bi("শুরু ও শেষ দুটোই আপনার নামে অডিট লগে লেখা হবে। পেজ রিলোড করলে প্রিভিউ বন্ধ হয়।", "The start and end are written to the audit log under your name. Reloading the page ends the preview.")}</li>
    </ul><div class="hint rd" id="va-e" role="alert"></div>
    <div class="modal-actions row"><button class="btn pri" id="va-go" type="button">${ico("eye")} ${bi("প্রিভিউ শুরু", "Start preview")}</button><button class="btn s-close" id="va-x" type="button">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    $("#va-x", root).onclick = close;
    $("#va-go", root).onclick = async () => {
      const b = $("#va-go", root); b.disabled = true; $("#va-e", root).textContent = "";
      let scope;
      try { scope = await API.viewAsScope(u.id); } catch (e) { b.disabled = false; $("#va-e", root).textContent = bi("প্রিভিউ চালু করা যায়নি (সেলস টিম পড়া যায়নি): ", "Preview not started (could not read the sales team): ") + (e?.message || e); return; }
      try { await API.viewAsLog(u.id, "view_as_start"); } catch (e) { b.disabled = false; $("#va-e", root).textContent = viewAsLogErr(e); return; }
      clearTimeout(saveT); saveT = 0;
      VA = { me: S.me, sb, target: u, scope };
      S.viewAs = true;
      if (sb) sb = viewAsClient(sb);
      S.me = { id: u.id, email: u.email, name: u.name, role: u.role, edit_days: u.edit_days || 0, module_access: u.module_access ?? null, sales_person_id: scope?.person?.id ?? u.sales_person_id ?? null };
      viewAsApplyScope(scope);
      close(); DIRTY = false;
      shell(); if (location.hash === "#/dash") route(); else location.hash = "#/dash";
      toast(bi(`${u.name || u.email} হিসেবে দেখছেন (শুধু দেখা)`, `Viewing as ${u.name || u.email} (read-only)`));
    };
  });
}
/* end the preview: write "view_as_end" with the Admin's own client, then reload so nothing from the preview stays in memory */
async function viewAsEnd(reason) {
  if (!VA) return;
  const { me, target } = VA, real = VA.sb;
  $$("#va-exit").forEach(b => b.disabled = true);
  S.viewAs = false; S.me = me; if (real) sb = real;
  try { await Promise.race([API.viewAsLog(target.id, "view_as_end"), new Promise(r => setTimeout(r, 4000))]); } catch (e) { console.warn("view_as_end not logged", e); }
  VA = null;
  if (reason !== "lock") location.hash = "#/admin?tab=usr";
  location.reload();
}
Object.assign(SbAPI, {
  async viewAsLog(id, event) { const { error } = await (VA?.sb || sb).rpc("admin_log_view_as", { p_target: id, p_event: event }); if (error) throw error; }
});
Object.assign(DemoAPI, {
  async viewAsLog(id, event) {   /* re-read from storage so nothing changed during the preview is saved with the log line */
    try { const s = JSON.parse(localStorage.getItem(DEMO_KEY) || "null"); if (s) { demoStore = s; demoStore.audit ||= []; } } catch { }
    const u = (demoStore.users || []).find(x => x.id === id); if (!u || u.role === "admin") throw new Error("user_not_previewable");
    this.aud("users", "update", u.email, null, { event, role: u.role }); this.save();
  }
});

/* =================== v6.212: sales team scope (SM / ASM / RSM), phase 1 ===================
   The Admin links a login to a sales person (profiles.sales_person_id). The database (schema_sales_scope.sql) decides which
   parties that person may see: their own parties plus the parties of everyone below them. "View as user" for a linked user
   then shows only those parties and their collections, opening / sales ledger and distribution orders. No Sales login role
   exists yet (phase 2), so nobody's own access changes. */
function salesPersonModal(u, team, after) {
  if (!u || u.role === "admin") return;
  const opts = [...team].filter(a => a.active || a.id === u.sales_person_id).sort((a, b) => a.name.localeCompare(b.name));
  modal(`<h2>${ico("users")} ${bi("সেলস পার্সন", "Sales person")} · ${esc(u.name || u.email || "")}</h2>
    <label class="f" for="sp-sel">${bi("এই লগইন কোন সেলস পার্সনের", "This login belongs to")}</label>
    <select class="in" id="sp-sel"><option value="">${bi("কেউ না", "Nobody")}</option>${opts.map(a => `<option value="${esc(a.id)}" ${a.id === u.sales_person_id ? "selected" : ""}>${esc(a.name)}${a.level ? " · " + esc(a.level) : ""}</option>`).join("")}</select>
    <p class="mut xs" style="margin-top:10px">${bi("\"ইউজার হিসেবে দেখুন\" তখন শুধু এই সেলস পার্সন ও তার টিমের পার্টি দেখাবে। লেভেল ও ম্যানেজার: পার্টি তালিকা → ASM তালিকা।", "\"View as user\" then shows only this sales person's and their team's parties. Level and manager: Party list → ASM list.")}</p>
    <div class="hint rd" id="sp-e" role="alert"></div>
    <div class="modal-actions row"><button class="btn pri" id="sp-ok" type="button">${ico("save")} ${bi("সেভ", "Save")}</button><button class="btn s-close" id="sp-x" type="button">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    $("#sp-x", root).onclick = close;
    $("#sp-ok", root).onclick = async () => {
      const b = $("#sp-ok", root); b.disabled = true;
      try { await API.setSalesPerson(u.id, $("#sp-sel", root).value || null); close(); toast(bi("✔ সেভ হয়েছে", "✔ Saved")); after && after(); }
      catch (e) { b.disabled = false; $("#sp-e", root).textContent = e.message || String(e); }
    };
  });
}
/* scope = { scoped, person: {id, name, level}, team: [names], party_ids: [ids] } — applied to the read calls while a preview is on */
function viewAsApplyScope(scope) {
  if (!scope?.scoped) return;
  const ids = new Set(scope.party_ids || []), team = new Set((scope.team || []).map(norm));
  const names = new Set(), byId = new Map();
  const inParty = (id, name) => (id && ids.has(id)) || (!id && name && names.has(norm(name)));
  const wrap = (k, f) => { const orig = API[k]; if (typeof orig !== "function") return; API[k] = async function (...a) { return f(await orig.apply(this, a)); }; };
  wrap("dparties", list => { const out = (list || []).filter(p => ids.has(p.id)); out.forEach(p => { names.add(norm(p.name)); byId.set(p.id, p); }); return out; });
  wrap("asms", list => (list || []).filter(a => team.has(norm(a.name))));
  wrap("dcolRange", rows => (rows || []).filter(r => inParty(r.party_id, r.party)));
  wrap("dcolParty", rows => (rows || []).filter(r => inParty(r.party_id, r.party)));
  wrap("ovdAll", d => d && ({ ...d, opening: (d.opening || []).filter(o => inParty(o.party_id, o.party_name)), sales: (d.sales || []).filter(x => inParty(x.party_id, x.party_name)) }));
  wrap("invAll", d => d && ({ ...d, orders: (d.orders || []).filter(o => o.ch !== "dist" || inParty(o.party_id, o.party)) }));
  /* forget data loaded before the preview, so every page reloads through the scope */
  try { DPARTY = null; DPARTY_T = 0; DASM = []; } catch { }
  try { INV = null; INV_T = 0; OVD = null; Object.keys(IV_COL).forEach(k => delete IV_COL[k]); } catch { }
  try { Object.keys(DCACHE).forEach(k => delete DCACHE[k]); } catch { }
  /* names first, so rows that carry only a party name match too */
  API.dparties().catch(() => { });
}
const scopeMissing = e => /admin_view_as_scope|PGRST202|schema cache|does not exist/i.test(`${e?.code || ""} ${e?.message || ""}`);
Object.assign(SbAPI, {
  async viewAsScope(id) { const { data, error } = await (VA?.sb || sb).rpc("admin_view_as_scope", { p_target: id }); if (error) { if (scopeMissing(error)) return { scoped: false }; throw error; } return data || { scoped: false }; },
  async setSalesPerson(id, personId) { const { data, error } = await sb.from("profiles").update({ sales_person_id: personId }).eq("id", id).select("id"); if (error) throw error; if (!data?.length) throw writeDenied(); }
});
Object.assign(DemoAPI, {
  async viewAsScope(id) {
    const u = (demoStore.users || []).find(x => x.id === id); if (!u?.sales_person_id) return { scoped: false };
    const asms = await this.asms(), parties = await this.dparties(), person = asms.find(a => a.id === u.sales_person_id); if (!person) return { scoped: false };
    const teamIds = [person.id, ...salesBelow(asms, person.id)], team = asms.filter(a => teamIds.includes(a.id)).map(a => a.name), tn = new Set(team.map(n => norm(n)));
    return { scoped: true, person: { id: person.id, name: person.name, level: person.level || null }, team, party_ids: parties.filter(p => p.asm && tn.has(norm(p.asm))).map(p => p.id) };
  },
  async setSalesPerson(id, personId) { const u = (demoStore.users || []).find(x => x.id === id); if (S.me.role !== "admin" || !u || u.role === "admin") throw writeDenied(); this.aud("users", "update", u.email, { sales_person_id: u.sales_person_id || null }, { sales_person_id: personId }); u.sales_person_id = personId; this.save(); }
});
