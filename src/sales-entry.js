/* NABIAD Sales Team phase 3 (v6.249, schema_sales_entry.sql; v6.252 form fixes): a sales login enters Distribution orders and collections.
   Orders land in staff's Distribution Orders as Pending; collections (with a deposit slip photo and note) land in
   Distribution Collection as Pending. The database fixes party, rate, date and status and locks a row once the office
   acts (order: Today / Delivered / Cancel; collection: approved / hold / cancelled). Each can be shared as an image with
   a text summary (WhatsApp). Loaded after sales.js (slScope, slNorm) and parties.js (ptShareSheet); uses inv.js IV_ST,
   collection.js repSheet / repBox / repKpi / dcRow, app.js entHead / entN / suggest / head / modal. */

Object.assign(ROUTES, {
  sorder: { t: "অর্ডার", ic: "ivcart", roles: "r", sec: "sales", f: () => vSalesOrder },
  scol: { t: "কালেকশন এন্ট্রি", ic: "coins", roles: "r", sec: "sales", f: () => vSalesCol }
});
const SE_FROM = "2026-01-01";
/* v6.260 period navigator: [‹ Prev] [period ▾] [Next ›] (coloured like Cheque Posting). Prev / Next move by the
   period (month, year, day, or the custom span); tapping the period opens Prev month / This month / Next month /
   This year / Today and any From → To range. Uses app.js pbRange / pbShift. */
const seRange = p => `<div class="dnav se-nav"><button class="btn" type="button" id="${p}-p">‹ ${bi("আগের", "Prev")}</button><button class="btn se-cur" type="button" id="${p}-c" aria-haspopup="dialog"></button><button class="btn" type="button" id="${p}-n">${bi("পরের", "Next")} ›</button></div>`;
const seLbl = P => { const [a, b] = pbRange(P);
  return P.m === "month" ? new Date(a + "T00:00:00").toLocaleDateString(LANG === "en" ? "en-GB" : "bn-BD", { month: "long", year: "numeric" }) : P.m === "year" ? a.slice(0, 4) : P.m === "day" ? dmy(a) : `${dmy(a)} → ${dmy(b)}`; };
function seRangeWire(v, p, F, P, load) {
  const cur = $(`#${p}-c`, v), nx = $(`#${p}-n`, v);
  const set = (go = true) => { [F.f, F.t] = pbRange(P); cur.innerHTML = `${ico("cal")} <span>${esc(seLbl(P))}</span> <i aria-hidden="true">▾</i>`; nx.disabled = F.t >= today(); if (go) load(); };
  const step = n => { if (P.m === "custom") { const k = Math.round((new Date(P.t) - new Date(P.f)) / 864e5) + 1; P.f = addDays(P.f, n * k); P.t = addDays(P.t, n * k); } else pbShift(P, n); set(); };
  $(`#${p}-p`, v).onclick = () => step(-1); nx.onclick = () => step(1);
  cur.onclick = () => modal(`<h2>${ico("cal")} ${bi("সময় বাছুন", "Choose the period")}</h2><div class="chips se-qr">${[["pm", bi("আগের মাস", "Prev month")], ["m", bi("এই মাস", "This month")], ["nm", bi("পরের মাস", "Next month")], ["y", bi("এই বছর", "This year")], ["d", bi("আজ", "Today")]].map(([k, l]) => `<button type="button" class="chip" data-qr="${k}">${l}</button>`).join("")}</div>
    <div class="se-rng"><label><span>${bi("থেকে", "From")}</span><input class="in" type="date" id="sq-f" value="${F.f}"></label><label><span>${bi("পর্যন্ত", "To")}</span><input class="in" type="date" id="sq-t" value="${F.t > today() ? today() : F.t}"></label></div>
    <div class="modal-actions row"><button class="btn" type="button" id="sq-x">${bi("বন্ধ", "Close")}</button><button class="btn pri" type="button" id="sq-ok">${ico("check")} ${bi("এই তারিখগুলো দেখান", "Show these dates")}</button></div>`, (root, close) => {
    const m0 = (n = 0) => { const x = new Date(today().slice(0, 7) + "-01T00:00:00"); x.setMonth(x.getMonth() + n); return iso(x); };
    $$("[data-qr]", root).forEach(b => b.onclick = () => { const k = b.dataset.qr;
      Object.assign(P, k === "y" ? { m: "year", d: today() } : k === "d" ? { m: "day", d: today() } : { m: "month", d: m0(k === "pm" ? -1 : k === "nm" ? 1 : 0) }); close(); set(); });
    $("#sq-x", root).onclick = close;
    $("#sq-ok", root).onclick = () => { const f = $("#sq-f", root).value, t = $("#sq-t", root).value; if (!f || !t || f > t) return toast(bi("From তারিখ To-এর আগে দিন", "From must be on or before To"), "err"); Object.assign(P, { m: "custom", f, t }); close(); set(); };
  });
  set(false);
}
const seErr = e => { const m = e?.message || String(e || "");
  return /sales_order_locked|sales_collection_locked|policy/.test(m) ? bi("অফিস কাজ শুরু করেছে, এখন আর বদলানো বা মোছা যাবে না", "The office has acted on it; it can no longer be changed or deleted")
    : /sales_party_not_allowed/.test(m) ? bi("এই পার্টি আপনার গ্রুপে নেই", "This party is not in your groups")
    : /sales_item_not_allowed/.test(m) ? bi("এই আইটেম Distribution এ নেই বা বন্ধ", "This item is not active for Distribution")
    : /month_locked/.test(m) ? bi("এই মাস লক করা", "This month is locked")
    : /sales_collection_date/.test(m) ? bi("তারিখ আজ বা গত ৭ দিনের মধ্যে হতে হবে", "The date must be today or within the last 7 days")
    : /sales_collection_account/.test(m) ? bi("অ্যাকাউন্ট তালিকা থেকে বাছুন", "Pick the account from the list")
    : /sales_verify_needed/.test(m) ? bi("আগে login verify করুন (app আবার খুলুন)", "Verify your login first (reopen the app)")
    : /does not exist|schema cache|PGRST20/.test(m) ? bi("Admin: আগে schema_sales_entry.sql চালাতে হবে", "Admin: run schema_sales_entry.sql first") : m; };

/* ---------- API ---------- */
/* v6.258 save-once: a new order / collection gets its id when the form opens (newId), not at send time. A retry after
   a lost answer or a failed slip upload sends the same id: the insert then hits the primary key (23505) and the row the
   first try made is updated instead, so one entry is never saved twice. Existing rows (id) are updated as before.
   A slip photo keeps one file name per picked photo (key), so a retry finds its file already there and goes on. */
const seExists = e => e?.code === "23505" || String(e?.statusCode || e?.status || "") === "409" || /already exists|duplicate/i.test(e?.message || "");
async function seSaveOnce(table, id, newId, row) {
  if (!id) { const { data, error } = await sb.from(table).insert({ id: newId || crypto.randomUUID(), ...row }).select();
    if (!error) { if (!data.length) throw new Error("policy"); return data[0]; }
    if (!newId || error.code !== "23505") throw error; id = newId; }
  const { data, error } = await sb.from(table).update(row).eq("id", id).select(); if (error) throw error; if (!data.length) throw new Error("policy"); return data[0];
}
const seKey = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);
/* v6.259 send-draft: what Save is sending stays on this phone (localStorage, per login) until the server confirms it,
   with the same id. After a reload, a closed app or a dead battery the form comes back with that id, so the retry
   updates the row the first try may have made instead of adding a second one. Removed on success or Clear. */
const seDraft = (k, v) => { const key = `nabiad_se_${k}_${S.me?.id || ""}`;
  try { if (v === undefined) { const d = JSON.parse(localStorage.getItem(key) || "null"); return d && Date.now() - d.at < 8 * 864e5 ? d : null; }
    if (v === null || S.viewAs) return localStorage.removeItem(key);
    try { localStorage.setItem(key, JSON.stringify({ ...v, at: Date.now() })); } catch { localStorage.setItem(key, JSON.stringify({ ...v, img: null, at: Date.now() })); } } catch { return null; } };
Object.assign(SbAPI, {
  async seItems() { const { data, error } = await sb.from("inv_items").select("id, name, unit, rate_dist, sort").eq("in_dist", true).eq("active", true).order("sort"); if (error) throw error; return data || []; },
  async seOrders(f, t) { return (await fetchPaged(c => sb.from("inv_orders").select("*", c ? { count: "exact" } : undefined).eq("ch", "dist").gte("date", f).lte("date", t).order("date", { ascending: false }).order("created_at", { ascending: false }).order("id"))).map(ivRow); },
  async seOrderSave(o) { const row = { ch: "dist", party: o.party, party_id: o.party_id, transport: o.transport || null, remarks: o.remarks || null, lines: o.lines, status: "pending", date: today() };
    return ivRow(await seSaveOnce("inv_orders", o.id, o.newId, row)); },
  async seOrderDelete(id) { const { data, error } = await sb.from("inv_orders").delete().eq("id", id).select("id"); if (error) throw error; if (!data.length) throw new Error("policy"); },
  async seAccounts() { const { data, error } = await sb.rpc("sales_deposit_accounts"); if (error) throw error; return data || []; },
  async seColSave(c) { const row = { date: c.date, party_id: c.party_id, party: c.party, account: c.account, amount: c.amount, remarks: c.remarks || null, status: "pending" };
    return dcRow(await seSaveOnce("dist_collections", c.id, c.newId, row)); },
  async seColGet(id) { const { data, error } = await sb.from("dist_collections").select("*").eq("id", id).maybeSingle(); if (error) throw error; return data && dcRow(data); },
  async seColDelete(id) { const { data, error } = await sb.from("dist_collections").delete().eq("id", id).select("id"); if (error) throw error; if (!data.length) throw new Error("policy"); },
  /* v6.254: the photo goes to Storage (cheque-photos/slips/<collection>/…), the row keeps only its path and the note;
     an https img is the signed link of the photo already saved (edit without a new photo) and is kept as it is */
  async seSlipSave(id, img, note, key) { const keep = typeof img === "string" && /^https:/.test(img), row = { collection_id: id, note: note || null, updated_at: new Date().toISOString() };
    if (!keep) { let path = null; if (img) { const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(img); if (!m) throw new Error("slip_image_bad"); const bin = atob(m[2]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        path = `slips/${id}/${/^[A-Za-z0-9_-]{6,40}$/.test(key || "") ? key : Date.now()}.${m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg"}`; const { error: ue } = await sb.storage.from("cheque-photos").upload(path, new Blob([u8], { type: m[1] }), { contentType: m[1], upsert: false });
        if (ue && !seExists(ue)) throw ue; }
      row.img = null; row.path = path; }
    const { error } = await sb.from("dist_collection_slips").upsert(row); if (error) throw error; },
  async seSlip(id) { const { data, error } = await sb.from("dist_collection_slips").select("img, path, note").eq("collection_id", id).maybeSingle(); if (error) throw error; if (!data) return data;
    if (data.path) { const { data: u, error: ue } = await sb.storage.from("cheque-photos").createSignedUrl(data.path, 3600); if (ue) throw ue; data.img = u.signedUrl; } return data; },
  async seSlipIds(ids) { if (!ids.length) return []; const { data, error } = await sb.from("dist_collection_slips").select("collection_id, note").in("collection_id", ids.slice(0, 300)); if (error) throw error; return data || []; }
});
/* demo: the same rules as the database (own scope, Pending only, rate from Items) */
const seDemoScope = async () => new Set((await slScope()).parties.map(p => p.id));
Object.assign(DemoAPI, {
  async seItems() { return (await this.ivStore()).items.filter(i => i.in_dist && i.active !== false && i.rate_dist != null).map(i => ({ ...i })); },
  async seOrders(f, t) { const s = await this.ivStore(), ids = S.me.role === "sales" ? await seDemoScope() : null; return s.orders.filter(o => o.ch === "dist" && o.date >= f && o.date <= t && (!ids || ids.has(o.party_id))).map(o => ivRow({ ...o })).sort((a, b) => b.date.localeCompare(a.date)); },
  async seOrderSave(o) { const s = await this.ivStore(), old = s.orders.find(x => x.id === (o.id || o.newId)) || null;
    if (S.viewAs || (old && (old.status !== "pending" || old.user_id !== S.me.id))) throw new Error("sales_order_locked");
    if (!(await seDemoScope()).has(o.party_id)) throw new Error("sales_party_not_allowed");
    const lines = {}; for (const [k, l] of Object.entries(o.lines)) { const it = s.items.find(i => String(i.id) === k); if (!it?.in_dist || it.rate_dist == null) throw new Error("sales_item_not_allowed"); if (+l.q > 0) lines[k] = { q: +l.q, r: +it.rate_dist }; }
    const row = ivCalc({ ch: "dist", date: old?.date || today(), party: o.party, party_id: o.party_id, transport: o.transport || null, remarks: o.remarks || null, lines, status: "pending" });
    if (old) { Object.assign(old, row); this.save(); return ivRow({ ...old }); }
    const n = { id: o.newId || crypto.randomUUID(), ...row, user_id: S.me.id, entered_by: S.me.name + " (Sales)", created_at: new Date().toISOString() }; s.orders.push(n); this.aud("inv_orders", "insert", `Order ${n.date} · ${n.party}`, null, n); this.save(); return ivRow({ ...n }); },
  async seOrderDelete(id) { const s = await this.ivStore(), o = s.orders.find(x => x.id === id); if (S.viewAs || !o || o.status !== "pending" || o.user_id !== S.me.id) throw new Error("sales_order_locked"); s.orders = s.orders.filter(x => x.id !== id); this.save(); },
  async seAccounts() { return [{ code: "DBBL-17", holder: "Nabiad Distribution", bank: "Dutch-Bangla Bank" }, { code: "BBL-1001", holder: "Nabiad Distribution", bank: "BRAC Bank" }, { code: "Cash", holder: null, bank: null }]; },
  async seColSave(c) { await this.dparties(); const old = demoStore.dcols.find(x => x.id === (c.id || c.newId)) || null;
    if (S.viewAs || (old && (old.status !== "pending" || old.user_id !== S.me.id))) throw new Error("sales_collection_locked");
    if (!(await seDemoScope()).has(c.party_id)) throw new Error("sales_party_not_allowed");
    const row = { date: c.date, party_id: c.party_id, party: c.party, account: c.account, amount: c.amount, remarks: c.remarks || "", status: "pending" };
    if (old) { Object.assign(old, row); this.save(); return dcRow(old); }
    const n = { id: c.newId || crypto.randomUUID(), ...row, asm: (DPARTY || []).find(p => p.id === c.party_id)?.asm || "", user_id: S.me.id, entered_by: S.me.name + " (Sales)", created_at: new Date().toISOString() }; demoStore.dcols.push(n); this.save(); return dcRow(n); },
  async seColGet(id) { const o = demoStore.dcols.find(x => x.id === id); return o ? dcRow({ ...o }) : null; },
  async seColDelete(id) { const o = demoStore.dcols.find(x => x.id === id); if (S.viewAs || !o || o.status !== "pending" || o.user_id !== S.me.id) throw new Error("sales_collection_locked"); demoStore.dcols = demoStore.dcols.filter(x => x.id !== id); this.save(); },
  async seSlipSave(id, img, note) { (demoStore.slips ||= {})[id] = { img, note }; this.save(); },
  async seSlip(id) { return (demoStore.slips || {})[id] || null; },
  async seSlipIds(ids) { return ids.filter(id => (demoStore.slips || {})[id]).map(id => ({ collection_id: id, note: demoStore.slips[id].note })); }
});

/* ---------- shared bits ---------- */
const seStTag = s => { const x = IV_ST[s] || [s, s, ""]; return `<span class="tag ${x[2]}">${bi(x[0], x[1])}</span>`; };
const seColTag = s => `<span class="tag ${{ approved: "gr", pending: "am", hold: "cy", cancelled: "rd" }[s] || ""}">${{ approved: "Approved", pending: "Pending", hold: "Hold", cancelled: "Cancelled" }[s] || esc(s)}</span>`;
const seMine = r => r.user_id === S.me.id || (DEMO && r.entered_by === S.me.name + " (Sales)");
/* party picker over the login's own parties */
function sePartyPick(input, parties, onPick) {
  return suggest(input, () => parties.filter(p => p.active !== false).map(p => ({ value: p.name, label: p.asm || "", sub: "", html: `<span class="sgn"><b>${esc(p.name)}</b><em>${esc([p.asm, p.district].filter(Boolean).join(" · "))}</em></span>` })),
    it => onPick(it ? parties.find(p => p.name === it.value) || null : null), { normalize: ivSearch });
}
/* shrink a photo to a JPEG data URL under ~700 KB */
async function seShrink(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, 1400 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(img.src);
  for (let q = 0.8; q > 0.3; q -= 0.1) { const d = cv.toDataURL("image/jpeg", q); if (d.length < 700000) return d; }
  cv.width = Math.round(w / 2); cv.height = Math.round(h / 2); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); return cv.toDataURL("image/jpeg", 0.6);
}

/* ---------- order: share sheet + text ---------- */
const seOrderText = (o, items) => [`🛒 ${bi("অর্ডার", "Order")} · ${dmy(o.date)} · ${IV_ST[o.status]?.[1] || o.status}`, `${bi("পার্টি", "Party")}: ${o.party}${o.asm ? " (" + o.asm + ")" : ""}`,
  ...Object.entries(o.lines).map(([k, l]) => `• ${items.get(k)?.name || "#" + k}: ${ivQ(l.q)} ctn × ${money0(l.r)} = ৳ ${money0(l.q * l.r)}`),
  `${bi("মোট", "Total")}: ${ivQ(o.total_qty)} ctn · ৳ ${money0(o.value)}`, o.transport ? `${bi("ট্রান্সপোর্ট", "Transport")}: ${o.transport}` : "", o.remarks ? `${bi("মন্তব্য", "Remarks")}: ${o.remarks}` : "", `${bi("দিয়েছেন", "By")}: ${o.entered_by || S.me.name}`].filter(Boolean).join("\n");
const seOrderSheet = (o, items) => repSheet("se-osheet", bi("অর্ডার", "Order") + " · " + esc(o.party), o.date, o.date,
  repKpi([[bi("পার্টি", "Party"), esc(o.party)], ["ASM", esc(o.asm || "—")], [bi("মোট ctn", "Total ctn"), ivQ(o.total_qty)], [bi("মোট টাকা", "Total ৳"), money0(o.value), "k1"]]),
  repBox(bi("আইটেম", "Items") + " · " + (IV_ST[o.status]?.[1] || o.status), ["~" + bi("আইটেম", "Item"), "ctn", bi("রেট", "Rate"), bi("টাকা", "Amount")],
    Object.entries(o.lines).map(([k, l]) => `<tr><td>${esc(items.get(k)?.name || "#" + k)}</td><td class="r">${ivQ(l.q)}</td><td class="r">${money0(l.r)}</td><td class="r">${money0(l.q * l.r)}</td></tr>`).join(""),
    `<tr class="tot"><td><b>${bi("মোট", "Total")}</b></td><td class="r"><b>${ivQ(o.total_qty)}</b></td><td></td><td class="r"><b>${money0(o.value)}</b></td></tr>`),
  [o.transport && `${bi("ট্রান্সপোর্ট", "Transport")}: ${esc(o.transport)}`, o.remarks && `${bi("মন্তব্য", "Remarks")}: ${esc(o.remarks)}`, `${bi("দিয়েছেন", "By")}: ${esc(o.entered_by || S.me.name)}`].filter(Boolean).join(" · "));
const seShareOrder = (o, items) => ptShareSheet(seOrderSheet(o, items), `Order_${norm(o.party).slice(0, 24)}_${o.date}`, seOrderText(o, items));

/* ---------- Order page: entry + my orders ---------- */
async function vSalesOrder(v) {
  v.innerHTML = head(bi("অর্ডার", "Order"), `<button class="btn" id="so-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  let sc, items;
  try { [sc, items] = await Promise.all([slScope(), API.seItems()]); } catch (e) { v.innerHTML += `<div class="alert rd">${esc(seErr(e))}</div>`; return; }
  if (!sc.parties.length) return slNoGroups(v);
  const byItem = new Map(items.map(i => [String(i.id), i]));
  const F = { f: SE_FROM, t: today(), st: "", q: "" };
  let cart = [], party = null, editId = null, newId = crypto.randomUUID(), orders = [], busy = false;
  v.innerHTML += `<div class="dcx-split iv-split">
    <div class="card dcx-entry iv-ent ent">${entHead("ivcart", bi("নতুন অর্ডার", "New order"), bi("পার্টি → আইটেম ও পরিমাণ → সেভ → শেয়ার", "Party → items and qty → save → share"), [], "so-h")}
     <div class="ent-g"><div class="ent-gl">${entN(1)}${bi("পার্টি", "Party")}</div><div class="iv-eg dist">
      <div class="g-pt"><label class="f" for="so-pt">${bi("পার্টি", "Party")} *</label><div><input class="in big" id="so-pt" autocomplete="off" placeholder="${bi("পার্টির নাম লিখুন…", "Type the party name…")}"></div><div class="dcx-h" id="so-ph"></div></div>
      <div class="g-tr"><label class="f" for="so-tr">${bi("ট্রান্সপোর্ট", "Transport")}</label><input class="in" id="so-tr" autocomplete="off" placeholder="${bi("ঐচ্ছিক", "Optional")}"></div></div></div>
     <div class="ent-g"><div class="ent-gl">${entN(2)}${bi("আইটেম", "Items")}<span class="ent-gm" id="so-cn"></span></div><div class="iv-eg iv-items">
      <div class="g-it"><label class="f" for="so-it">${bi("আইটেম", "Item")}</label><div><input class="in big" id="so-it" autocomplete="off" placeholder="${bi("যেমন jambo 30…", "e.g. jambo 30…")}"></div></div>
      <div class="g-qt"><label class="f" for="so-qt">${bi("পরিমাণ (ctn)", "Qty (ctn)")}</label><input class="in big num" id="so-qt" inputmode="decimal" autocomplete="off" placeholder="0"></div>
      <div class="g-ad"><label class="f">&nbsp;</label><button class="btn big pri" type="button" id="so-ad" aria-label="${bi("লাইনে যোগ", "Add line")}">${ico("plus")}</button></div></div>
      <div class="iv-cart" id="so-cart"></div></div>
     <div class="ent-g"><div class="ent-gl">${entN(3)}${bi("মন্তব্য", "Remarks")}</div><input class="in" id="so-rm" autocomplete="off" placeholder="${bi("মন্তব্য / ফ্রি অফার (ঐচ্ছিক)", "Remarks / free offer (optional)")}"></div>
     <div class="hint rd entry-error" id="so-er" role="status"></div>
     <div class="iv-b entry-actions ent-f"><button class="btn big" type="button" id="so-cl">${ico("x")} ${bi("পরিষ্কার", "Clear")}</button><button class="btn pri big" type="button" id="so-sv">${ico("check")} ${bi("সেভ করুন", "Save")}</button></div></div>
    <div class="card flush dcx-list"><div class="ch"><h3>${bi("আমার অর্ডার", "My orders")}</h3><span class="tag" id="so-cnt">0</span></div>
     <div class="noprint dcx-tools se-tools">${seRange("so")}
      <div class="chips" id="so-st"></div>${searchBox("so-q", bi("খুঁজুন — পার্টি, আইটেম…", "Search — party, item…"))}</div>
     <div class="dcx-stats s3" id="so-kpi" style="padding:0 12px"></div><div id="so-ls"></div></div></div>`;
  const $o = id => $("#so-" + id, v), err = m => { $o("er").textContent = m || ""; };
  $o("rf").onclick = () => load();
  const pIn = $o("pt"), iIn = $o("it"), qIn = $o("qt");
  const pPick = sePartyPick(pIn, sc.parties, p => { party = p; $o("ph").innerHTML = p ? `<div class="dcx-info"><span class="tg v">${ico("users")} ${esc(p.asm || "—")}</span>${p.district ? `<span class="tg">${esc(p.district)}</span>` : ""}</div>` : ""; if (p) iIn.focus(); });
  const iPick = suggest(iIn, () => items.map(it => ({ value: it.name, label: "", sub: "", html: `<span class="sgn"><b>${esc(it.name)}</b><em>৳ ${money(it.rate_dist)} · ${esc(it.unit || "ctn")}</em></span>` })), it => { if (it) { iIn.value = it.value; qIn.focus(); } }, { normalize: ivSearch });
  const drawCart = () => { const tq = ivSum(cart, l => l.q), tv = ivSum(cart, l => l.q * l.r);
    $o("cart").innerHTML = cart.length ? `<div class="iv-cl">${cart.map((l, i) => `<div class="iv-cr"><span class="nm">${esc(byItem.get(l.id)?.name || l.id)}</span><input class="in num" data-cq="${i}" value="${l.q}" inputmode="decimal" aria-label="qty"><span class="rt">× ${money0(l.r)}</span><b class="am num">${money0(l.q * l.r)}</b><button class="btn sm ghost" type="button" data-cx="${i}" aria-label="${bi("মুছুন", "Remove")}">${ico("x")}</button></div>`).join("")}</div>`
      : `<div class="iv-ce">${ico("ivbox")}<span>${bi("আইটেম ও পরিমাণ লিখে Enter চাপুন", "Type an item and qty, press Enter")}</span></div>`;
    $o("cn").textContent = cart.length ? `${cart.length} · ${ivQ(tq)} ctn · ৳ ${money0(tv)}` : "";
    $$("[data-cq]", v).forEach(x => x.onchange = () => { const n = evalAmt(x.value); if (isNaN(n) || n <= 0) cart.splice(+x.dataset.cq, 1); else cart[+x.dataset.cq].q = n; drawCart(); });
    $$("[data-cx]", v).forEach(x => x.onclick = () => { cart.splice(+x.dataset.cx, 1); drawCart(); }); };
  const addLine = () => { err(""); const it = items.find(x => ivSearch(x.name) === ivSearch(iIn.value.trim())); if (!it) { err(bi("আইটেম তালিকা থেকে বাছুন", "Pick an item from the list")); iIn.focus(); return false; }
    const n = evalAmt(qIn.value); if (isNaN(n) || n <= 0) { err(bi("পরিমাণ দিন", "Enter the quantity")); qIn.focus(); return false; }
    const ex = cart.find(l => l.id === String(it.id)); if (ex) ex.q += n; else cart.push({ id: String(it.id), q: n, r: +it.rate_dist });
    iPick.set(null); iIn.value = ""; qIn.value = ""; drawCart(); iIn.focus(); return true; };
  const clear = () => { seDraft("order", null); cart = []; party = null; editId = null; newId = crypto.randomUUID(); pPick.set(null); pIn.value = ""; $o("ph").innerHTML = ""; $o("tr").value = ""; $o("rm").value = ""; err(""); $o("h").textContent = bi("নতুন অর্ডার", "New order"); drawCart(); };
  qIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addLine(); } });
  $o("ad").onclick = addLine; $o("cl").onclick = clear;
  $o("sv").onclick = async () => {
    if (busy) return; err(""); if ((iIn.value.trim() || qIn.value.trim()) && !addLine()) return;
    if (!party) { err(bi("পার্টি তালিকা থেকে বাছুন", "Pick a party from the list")); return pIn.focus(); }
    if (!cart.length) { err(bi("অন্তত একটি আইটেম যোগ করুন", "Add at least one item")); return iIn.focus(); }
    busy = true; $o("sv").disabled = true;
    if (!editId) seDraft("order", { id: newId, party_id: party.id, transport: $o("tr").value.trim(), remarks: $o("rm").value.trim(), cart });
    try { const r = await API.seOrderSave({ id: editId, newId, party: party.name, party_id: party.id, transport: $o("tr").value.trim(), remarks: $o("rm").value.trim(), lines: Object.fromEntries(cart.map(l => [l.id, { q: l.q, r: l.r }])) });
      toast(bi(`✔ অর্ডার সেভ হয়েছে — ${r.party} · ${ivQ(r.total_qty)} ctn · ৳ ${money0(r.value)}`, `✔ Order saved — ${r.party} · ${ivQ(r.total_qty)} ctn · ৳ ${money0(r.value)}`));
      clear(); await load(); seAfterSave(bi("অর্ডার সেভ হয়েছে। WhatsApp গ্রুপে শেয়ার করবেন?", "Order saved. Share it to the WhatsApp group?"), () => seShareOrder(r, byItem)); }
    catch (e) { err(seErr(e)); } finally { busy = false; $o("sv").disabled = false; }
  };
  const vis = () => { const q = ivSearch(F.q); return orders.filter(o => (!F.st || o.status === F.st) && (!q || ivSearch([o.party, o.asm, ...Object.keys(o.lines).map(k => byItem.get(k)?.name)].join(" ")).includes(q))); };
  function draw() {
    const cnt = s => orders.filter(o => !s || o.status === s).length;
    $o("st").innerHTML = [["", bi("সব", "All")], ["pending", "Pending"], ["today", bi("আজ যাবে", "Today")], ["ok", "Delivered"], ["cancel", "Cancelled"]].map(([k, l]) => `<button type="button" class="chip ${F.st === k ? "on" : ""}" data-st="${k}">${l} <b>${cnt(k)}</b></button>`).join("");
    $$("[data-st]", v).forEach(b => b.onclick = () => { F.st = b.dataset.st; draw(); });
    const rs = vis(), open = orders.filter(o => ["pending", "today"].includes(o.status)), del = orders.filter(o => o.status === "ok");
    $o("cnt").textContent = rs.length;
    $o("kpi").innerHTML = slTile("t", "ivcart", bi("মোট অর্ডার", "Orders"), money0(ivSum(orders.filter(o => o.status !== "cancel"), o => o.value)), `${orders.filter(o => o.status !== "cancel").length} · ${ivQ(ivSum(orders.filter(o => o.status !== "cancel"), o => o.total_qty))} ctn`)
      + slTile("p", "clock", bi("খোলা (Pending / আজ)", "Open (Pending / Today)"), money0(ivSum(open, o => o.value)), `${open.length} · ${ivQ(ivSum(open, o => o.total_qty))} ctn`)
      + slTile("a", "check", "Delivered", money0(ivSum(del, o => o.value)), `${del.length} · ${ivQ(ivSum(del, o => o.total_qty))} ctn`);
    $o("ls").innerHTML = rs.length ? `<div class="tw cards"><table><thead><tr><th>${bi("তারিখ", "Date")}</th><th>${bi("পার্টি", "Party")}</th><th class="r">ctn</th><th class="r">৳</th><th>${bi("অবস্থা", "Status")}</th><th></th></tr></thead><tbody>${rs.slice(0, 300).map(o => `<tr>
      <td>${dmy(o.date)}${o.delivery_date ? `<div class="mut xs">${bi("ডেলিভারি", "Delivered")} ${dmy(o.delivery_date)}</div>` : ""}</td><td>${esc(o.party)}<div class="mut xs">${esc(Object.keys(o.lines).map(k => byItem.get(k)?.name || "#" + k).join(", "))}</div></td>
      <td class="r num">${ivQ(o.total_qty)}</td><td class="r num">${money0(o.value)}</td><td>${seStTag(o.status)}${o.entered_by && !seMine(o) ? `<div class="mut xs">${esc(o.entered_by)}</div>` : ""}</td>
      <td class="nowrap"><button class="btn sm" type="button" data-osh="${o.id}" aria-label="${bi("শেয়ার", "Share")}">${ico("share")}</button>${o.status === "pending" && seMine(o) ? `<button class="btn sm" type="button" data-oed="${o.id}" aria-label="${bi("এডিট", "Edit")}">${ico("edit")}</button><button class="btn sm bad" type="button" data-odl="${o.id}" aria-label="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty" style="padding:18px">${bi("এই সময়ে কোনো অর্ডার নেই", "No orders in this period")}</div>`;
    labelTables($o("ls"));
  }
  $o("ls").onclick = async e => {
    const b = e.target.closest("[data-osh],[data-oed],[data-odl]"); if (!b) return; const o = orders.find(x => x.id === (b.dataset.osh || b.dataset.oed || b.dataset.odl)); if (!o) return;
    if (b.dataset.osh) { b.disabled = true; try { await seShareOrder(o, byItem); } finally { b.disabled = false; } return; }
    if (b.dataset.oed) { editId = o.id; party = sc.parties.find(p => p.id === o.party_id) || null; pIn.value = o.party; pPick.set && pPick.set(party ? { value: party.name } : null); $o("tr").value = o.transport || ""; $o("rm").value = o.remarks || "";
      cart = Object.entries(o.lines).map(([k, l]) => ({ id: k, q: +l.q, r: +(byItem.get(k)?.rate_dist ?? l.r) })); drawCart(); $o("h").textContent = bi("অর্ডার এডিট", "Edit order") + " · " + dmy(o.date); pIn.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (!ask(bi(`${o.party} এর ${dmy(o.date)} তারিখের অর্ডার মুছবেন?`, `Delete the ${dmy(o.date)} order of ${o.party}?`))) return;
    try { await API.seOrderDelete(o.id); toast(bi("✔ মোছা হয়েছে", "✔ Deleted")); await load(); } catch (x) { toast(seErr(x), "err"); }
  };
  seRangeWire(v, "so", F, { m: "year", d: today() }, () => load());
  $("#so-q", v).oninput = e => { F.q = e.target.value; draw(); };
  async function load() { try { orders = await API.seOrders(F.f, F.t); } catch (e) { $o("ls").innerHTML = `<div class="alert rd" style="margin:12px">${esc(seErr(e))}</div>`; return; } draw(); }
  drawCart(); await load();
  /* a Save that never got its answer before the page closed: done already, or put back on the form with the same id */
  const dr = seDraft("order");
  if (dr && orders.some(o => o.id === dr.id)) { seDraft("order", null); toast(bi("আগের অর্ডারটি সেভ হয়েছিল, তালিকায় আছে", "Your last order was saved; it is in the list")); }
  else if (dr && (party = sc.parties.find(p => p.id === dr.party_id) || null)) { newId = dr.id; pIn.value = party.name; pPick.set && pPick.set({ value: party.name }); $o("tr").value = dr.transport || ""; $o("rm").value = dr.remarks || "";
    cart = (dr.cart || []).filter(l => byItem.has(l.id)); drawCart(); err(bi("আগের Save শেষ হয়নি: অর্ডারটি ফর্মে ফিরিয়ে আনা হয়েছে। দেখে আবার Save চাপুন, দুবার হবে না।", "The last Save did not finish: the order is back on the form. Check it and tap Save again; it will not be saved twice.")); }
}
/* after a save: one tap to share */
function seAfterSave(msg, share) {
  modal(`<h2>${ico("check")} ${bi("সেভ হয়েছে", "Saved")}</h2><p class="mut">${msg}</p><div class="modal-actions row"><button class="btn pri" id="sa-sh" type="button">${ico("share")} ${bi("শেয়ার", "Share")}</button><button class="btn" id="sa-x" type="button">${bi("পরে", "Later")}</button></div>`, (root, close) => {
    $("#sa-x", root).onclick = close; $("#sa-sh", root).onclick = async e => { e.currentTarget.disabled = true; try { await share(); } finally { close(); } };
  });
}

/* ---------- collection: share sheet + text ---------- */
/* deposit accounts of the login (sales_deposit_accounts), kept for the share text: "Account: BBL-1001 (HOLDER)" + bank on the next line */
let SE_ACCS = [];
const seAccOf = code => SE_ACCS.find(a => a.code === code) || (S.accounts || []).find(a => a.code === code) || { code: code || "—" };
const seAccLabel = a => (a?.code || "—") + (a?.holder ? ` (${a.holder})` : "");
const seColText = (c, slip) => [`💰 ${bi("কালেকশন", "Collection")} · ${dmy(c.date)} · ${c.status}`, `${bi("পার্টি", "Party")}: ${c.party}${c.asm ? " (" + c.asm + ")" : ""}`, `${bi("টাকা", "Amount")}: ৳ ${money0(c.amount)}`, `${bi("অ্যাকাউন্ট", "Account")}: ${seAccLabel(seAccOf(c.account))}${seAccOf(c.account).bank ? "\n" + seAccOf(c.account).bank : ""}`,
  c.remarks ? `${bi("মন্তব্য", "Remarks")}: ${c.remarks}` : "", slip?.note ? `${bi("স্লিপ নোট", "Slip note")}: ${slip.note}` : "", `${bi("দিয়েছেন", "By")}: ${c.entered_by || S.me.name}`].filter(Boolean).join("\n");
const seColSheet = (c, slip) => repSheet("se-csheet", bi("কালেকশন", "Collection") + " · " + esc(c.party), c.date, c.date,
  repKpi([[bi("পার্টি", "Party"), esc(c.party)], [bi("অ্যাকাউন্ট", "Account"), esc(seAccLabel(seAccOf(c.account))) + (seAccOf(c.account).bank ? `<div class="mut xs">${esc(seAccOf(c.account).bank)}</div>` : "")], [bi("অবস্থা", "Status"), esc(c.status)], [bi("টাকা", "Amount"), money0(c.amount), "k1"]]),
  (slip?.img ? `<div class="dcs-box"><div class="dcs-t">${bi("ডিপোজিট স্লিপ", "Deposit slip")}</div><div style="text-align:center;padding:8px"><img src="${esc(slip.img)}" alt="" style="max-width:100%;max-height:520px;border-radius:8px"></div></div>` : ""),
  [c.remarks && `${bi("মন্তব্য", "Remarks")}: ${esc(c.remarks)}`, slip?.note && `${bi("স্লিপ নোট", "Slip note")}: ${esc(slip.note)}`, `${bi("দিয়েছেন", "By")}: ${esc(c.entered_by || S.me.name)}`].filter(Boolean).join(" · "));
const seShareCol = (c, slip) => ptShareSheet(seColSheet(c, slip), `Collection_${norm(c.party).slice(0, 24)}_${c.date}`, seColText(c, slip));

/* ---------- Collection page: entry with deposit slip + my collections ---------- */
async function vSalesCol(v) {
  v.innerHTML = head(bi("কালেকশন এন্ট্রি", "Collection entry"), `<button class="btn" id="sc-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  let sc, accs;
  try { [sc, accs] = await Promise.all([slScope(), API.seAccounts()]); } catch (e) { v.innerHTML += `<div class="alert rd">${esc(seErr(e))}</div>`; return; }
  if (!sc.parties.length) return slNoGroups(v);
  SE_ACCS = accs;
  const pids = new Set(sc.parties.map(p => p.id)), F = { f: slMonth0(), t: today(), st: "" };
  /* newId: id of the next new collection, fixed until it is saved (save-once); imgKey: file name of the picked photo */
  let party = null, editId = null, newId = crypto.randomUUID(), img = null, imgKey = null, saved = null, cols = [], slips = new Map(), busy = false;
  v.innerHTML += `<div class="dcx-split">
    <div class="card dcx-entry ent">${entHead("coins", bi("নতুন কালেকশন", "New collection"), bi("পার্টি → টাকা ও অ্যাকাউন্ট → স্লিপের ছবি → সেভ", "Party → amount and account → slip photo → save"), [], "sc-h")}
     <div class="ent-g"><div class="ent-gl">${entN(1)}${bi("তারিখ ও পার্টি", "Date & party")}</div>
      <label class="f" for="sc-d">${bi("তারিখ", "Date")} *</label><input class="in" type="date" id="sc-d" value="${today()}" max="${today()}" min="${addDays(today(), -7)}">
      <label class="f" for="sc-pt" style="margin-top:8px">${bi("পার্টি", "Party")} *</label><div><input class="in big" id="sc-pt" autocomplete="off" placeholder="${bi("পার্টির নাম লিখুন…", "Type the party name…")}"></div><div class="dcx-h" id="sc-ph"></div></div>
     <div class="ent-g"><div class="ent-gl">${entN(2)}${bi("টাকা ও অ্যাকাউন্ট", "Amount & account")}</div>
      <label class="f" for="sc-am">${bi("টাকা", "Amount")} *</label><input class="in big num" id="sc-am" inputmode="decimal" autocomplete="off" placeholder="0">
      <label class="f" for="sc-ac" style="margin-top:8px">${bi("কোন অ্যাকাউন্টে জমা", "Deposited into")} *</label><div class="se-acc"><input class="in big" id="sc-ac" autocomplete="off" placeholder="${bi("অ্যাকাউন্ট লিখুন বা বাছুন…", "Type or pick the account…")}"></div><div class="dcx-h" id="sc-ah"></div>
      <input class="in" id="sc-rm" autocomplete="off" placeholder="${bi("মন্তব্য (ঐচ্ছিক)", "Remarks (optional)")}" style="margin-top:8px"></div>
     <div class="ent-g"><div class="ent-gl">${entN(3)}${bi("ডিপোজিট স্লিপ", "Deposit slip")}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn" for="sc-cam">${ico("cam")} ${bi("ক্যামেরা", "Camera")}</label><input type="file" id="sc-cam" accept="image/*" capture="environment" hidden>
       <label class="btn" for="sc-file">${ico("img")} ${bi("ছবি বাছুন", "Pick image")}</label><input type="file" id="sc-file" accept="image/*" hidden><button class="btn ghost hide" type="button" id="sc-imx">${ico("x")} ${bi("ছবি সরান", "Remove image")}</button></div>
      <div id="sc-prev" style="margin-top:8px"></div>
      <textarea class="in" id="sc-note" rows="2" maxlength="500" placeholder="${bi("স্লিপের নোট: ব্যাংক, শাখা, স্লিপ নং…", "Slip note: bank, branch, slip no…")}" style="margin-top:8px"></textarea></div>
     <div class="hint rd entry-error" id="sc-er" role="status"></div><div class="row hide" id="sc-rw" style="gap:8px;margin:0 0 8px"><button class="btn pri" type="button" id="sc-rs">${ico("refresh")} ${bi("স্লিপ আবার পাঠান", "Retry slip upload")}</button></div>
     <div class="entry-actions ent-f"><button class="btn big" type="button" id="sc-cl">${ico("x")} ${bi("পরিষ্কার", "Clear")}</button><button class="btn pri big" type="button" id="sc-sv">${ico("check")} ${bi("সেভ করুন", "Save")}</button></div></div>
    <div class="card flush dcx-list"><div class="ch"><h3>${bi("আমার কালেকশন", "My collections")}</h3><span class="tag" id="sc-cnt">0</span></div>
     <div class="noprint dcx-tools se-tools">${seRange("sc")}<div class="chips" id="sc-st"></div></div>
     <div class="dcx-stats s3" id="sc-kpi" style="padding:0 12px"></div><div id="sc-ls"></div></div></div>`;
  const $c = id => $("#sc-" + id, v), err = m => { $c("er").textContent = m || ""; };
  $c("rf").onclick = () => load();
  const pPick = sePartyPick($c("pt"), sc.parties, p => { party = p; $c("ph").innerHTML = p ? `<div class="dcx-info"><span class="tg v">${ico("users")} ${esc(p.asm || "—")}</span></div>` : ""; if (p) $c("am").focus(); });
  /* account picker like the office Collection entry: coloured bank dot, code, holder; the box shows "CODE (HOLDER)", the saved value is the plain code */
  const aIn = $c("ac"); let acc = null;
  const aPick = suggest(aIn, () => accs.map(a => ({ value: a.code, label: a.holder || "", sub: a.bank || "", html: `<span class="sgn"><b><i class="bdot" style="background:${dcBrand(a.code)}"></i> ${esc(a.code)}</b><em>${esc([a.holder, a.bank].filter(Boolean).join(" · ") || bi("নগদ", "Cash in hand"))}</em></span>` })),
    it => { acc = it ? accs.find(a => a.code === it.value) || null : null; if (acc) aIn.value = seAccLabel(acc); $c("ah").innerHTML = acc?.bank ? `<div class="dcx-info"><span class="tg">${ico("bank")} ${esc(acc.bank)}</span></div>` : ""; });
  aIn.addEventListener("picked", () => $c("rm").focus());
  const setAcc = code => { const a = accs.find(x => x.code === code); if (a) aPick.set({ value: a.code, label: a.holder || "", sub: a.bank || "" }); else { aPick.set(null); acc = null; $c("ah").innerHTML = ""; } };
  const prev = () => { $c("prev").innerHTML = img ? `<img src="${esc(img)}" alt="${bi("স্লিপ", "Slip")}" style="max-width:100%;max-height:220px;border-radius:10px;border:1px solid var(--line)">` : ""; $c("imx").classList.toggle("hide", !img); };
  const pick = async e => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { img = await seShrink(f); imgKey = seKey(); prev(); } catch { toast(bi("ছবি পড়া যায়নি", "Could not read the image"), "err"); } };
  $c("cam").onchange = pick; $c("file").onchange = pick; $c("imx").onclick = () => { img = null; imgKey = null; prev(); };
  const clear = () => { seDraft("col", null); party = null; editId = null; newId = crypto.randomUUID(); img = null; imgKey = null; saved = null; $c("rw").classList.add("hide"); pPick.set(null); $c("pt").value = ""; $c("ph").innerHTML = ""; $c("am").value = ""; setAcc(null); $c("rm").value = ""; $c("note").value = ""; $c("d").value = today(); err(""); prev(); $c("h").textContent = bi("নতুন কালেকশন", "New collection"); };
  $c("cl").onclick = clear;
  $c("sv").onclick = async () => {
    if (busy) return; err("");
    if (!party) { err(bi("পার্টি তালিকা থেকে বাছুন", "Pick a party from the list")); return $c("pt").focus(); }
    const amount = evalAmt($c("am").value); if (!(amount > 0)) { err(bi("টাকার পরিমাণ দিন", "Enter the amount")); return $c("am").focus(); }
    const account = acc?.code || accs.find(a => norm(a.code) === norm($c("ac").value.trim()))?.code || ""; if (!account) { err(bi("কোন অ্যাকাউন্টে জমা হয়েছে বাছুন", "Choose the account it was deposited into")); return $c("ac").focus(); }
    const note = $c("note").value.trim(); if (account !== "Cash" && !img && !note && !ask(bi("স্লিপের ছবি বা নোট নেই। তবুও সেভ করবেন?", "No slip photo or note. Save anyway?"))) return;
    busy = true; $c("sv").disabled = true;
    if (!editId) seDraft("col", { id: newId, date: $c("d").value || today(), party_id: party.id, account, amount, remarks: $c("rm").value.trim(), note, img, imgKey });
    try { const r = await API.seColSave({ id: editId, newId, date: $c("d").value || today(), party_id: party.id, party: party.name, account, amount, remarks: $c("rm").value.trim() });
      /* the collection exists from here on: any retry (Save again or Retry slip) works on this same id, never a new one */
      editId = r.id; saved = r;
      await sendSlip(r); }
    catch (e) { err(seErr(e)); } finally { busy = false; $c("sv").disabled = false; }
  };
  /* slip after the collection: on failure keep the form on the saved collection and offer Retry slip */
  async function sendSlip(r) {
    const note = $c("note").value.trim(), slip = img || note ? { img, note } : null;
    if (slip) try { await API.seSlipSave(r.id, img, note, imgKey); }
      catch (e) { $c("h").textContent = bi("কালেকশন এডিট", "Edit collection") + " · " + dmy(r.date); $c("rw").classList.remove("hide");
        err(bi(`কালেকশন সেভ হয়েছে (Pending), কিন্তু স্লিপ আপলোড হয়নি: ${seErr(e)}। নতুন করে দেবেন না, শুধু "স্লিপ আবার পাঠান" চাপুন।`, `The collection is saved (Pending) but the slip did not upload: ${seErr(e)}. Do not enter it again; just tap "Retry slip upload".`));
        await load(); return false; }
    toast(bi(`✔ কালেকশন সেভ হয়েছে — ${r.party} · ৳ ${money0(r.amount)}`, `✔ Collection saved — ${r.party} · ৳ ${money0(r.amount)}`));
    clear(); await load(); seAfterSave(bi("কালেকশন সেভ হয়েছে, অফিস যাচাই করবে। WhatsApp গ্রুপে শেয়ার করবেন?", "Collection saved; the office will verify it. Share it to the WhatsApp group?"), () => seShareCol(r, slip)); return true;
  }
  $c("rs").onclick = async () => { if (busy || !saved) return; busy = true; err(""); $c("rs").disabled = $c("sv").disabled = true;
    try { await sendSlip(saved); } finally { busy = false; $c("rs").disabled = $c("sv").disabled = false; } };
  function draw() {
    const cnt = s => cols.filter(c => !s || c.status === s).length;
    $c("st").innerHTML = [["", bi("সব", "All")], ["pending", "Pending"], ["approved", "Approved"], ["hold", "Hold"], ["cancelled", "Cancelled"]].map(([k, l]) => `<button type="button" class="chip ${F.st === k ? "on" : ""}" data-st="${k}">${l} <b>${cnt(k)}</b></button>`).join("");
    $$("[data-st]", v).forEach(b => b.onclick = () => { F.st = b.dataset.st; draw(); });
    const rs = cols.filter(c => !F.st || c.status === F.st), sum = a => a.reduce((s, c) => s + c.amount, 0), ok = cols.filter(c => c.status === "approved"), pend = cols.filter(c => c.status === "pending" || c.status === "hold");
    $c("cnt").textContent = rs.length;
    $c("kpi").innerHTML = slTile("a", "check", "Approved", money0(sum(ok)), bi(`${ok.length} এন্ট্রি`, `${ok.length} entries`)) + slTile("p", "clock", bi("যাচাই বাকি", "Awaiting check"), money0(sum(pend)), bi(`${pend.length} এন্ট্রি`, `${pend.length} entries`))
      + slTile("t", "coins", bi("মোট", "Total"), money0(sum(cols.filter(c => c.status !== "cancelled"))), bi(`${cols.filter(c => c.status !== "cancelled").length} এন্ট্রি`, `${cols.filter(c => c.status !== "cancelled").length} entries`));
    $c("ls").innerHTML = rs.length ? `<div class="tw cards"><table><thead><tr><th>${bi("তারিখ", "Date")}</th><th>${bi("পার্টি", "Party")}</th><th>${bi("অ্যাকাউন্ট", "Account")}</th><th class="r">৳</th><th>${bi("অবস্থা", "Status")}</th><th></th></tr></thead><tbody>${rs.slice(0, 400).map(c => `<tr>
      <td>${dmy(c.date)}</td><td>${esc(c.party)}${slips.has(c.id) ? ` <span class="tag" title="${bi("স্লিপ আছে", "Has a slip")}">${ico("img")}</span>` : c.status === "pending" && c.account !== "Cash" && seMine(c) ? ` <span class="tag au-update" title="${bi("স্লিপ নেই: Edit থেকে এই এন্ট্রিতেই যোগ করুন", "No slip: add it to this entry from Edit")}">${bi("স্লিপ নেই", "No slip")}</span>` : ""}</td><td>${esc(c.account || "—")}</td><td class="r num">${money0(c.amount)}</td><td>${seColTag(c.status)}</td>
      <td class="nowrap"><button class="btn sm" type="button" data-csh="${c.id}" aria-label="${bi("শেয়ার", "Share")}">${ico("share")}</button>${c.status === "pending" && seMine(c) ? `<button class="btn sm" type="button" data-ced="${c.id}" aria-label="${bi("এডিট", "Edit")}">${ico("edit")}</button><button class="btn sm bad" type="button" data-cdl="${c.id}" aria-label="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty" style="padding:18px">${bi("এই সময়ে কোনো কালেকশন নেই", "No collections in this period")}</div>`;
    labelTables($c("ls"));
  }
  $c("ls").onclick = async e => {
    const b = e.target.closest("[data-csh],[data-ced],[data-cdl]"); if (!b) return; const c = cols.find(x => x.id === (b.dataset.csh || b.dataset.ced || b.dataset.cdl)); if (!c) return;
    if (b.dataset.csh) { b.disabled = true; try { const s = slips.has(c.id) ? await API.seSlip(c.id).catch(() => null) : null; await seShareCol(c, s); } finally { b.disabled = false; } return; }
    if (b.dataset.ced) { editId = c.id; saved = null; imgKey = null; err(""); $c("rw").classList.add("hide"); party = sc.parties.find(p => p.id === c.party_id) || null; $c("pt").value = c.party; $c("am").value = c.amount; setAcc(c.account); $c("rm").value = c.remarks || ""; $c("d").value = c.date;
      const s = slips.has(c.id) ? await API.seSlip(c.id).catch(() => null) : null; img = s?.img || null; $c("note").value = s?.note || ""; prev(); $c("h").textContent = bi("কালেকশন এডিট", "Edit collection") + " · " + dmy(c.date); $c("pt").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (!ask(bi(`${c.party} এর ৳ ${money0(c.amount)} কালেকশন মুছবেন?`, `Delete the ৳ ${money0(c.amount)} collection of ${c.party}?`))) return;
    try { await API.seColDelete(c.id); toast(bi("✔ মোছা হয়েছে", "✔ Deleted")); await load(); } catch (x) { toast(seErr(x), "err"); }
  };
  seRangeWire(v, "sc", F, { m: "month", d: today() }, () => load());
  async function load() {
    try { cols = (await API.dcolRange(F.f, F.t)).filter(c => pids.has(c.party_id)).sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || "").localeCompare(String(a.created_at || ""))); } catch (e) { $c("ls").innerHTML = `<div class="alert rd" style="margin:12px">${esc(seErr(e))}</div>`; return; }
    try { slips = new Map((await API.seSlipIds(cols.map(c => c.id))).map(s => [s.collection_id, s])); } catch { slips = new Map(); }
    draw();
  }
  await load();
  /* a Save that never got its answer before the page closed (see seDraft) */
  const dr = seDraft("col");
  if (dr) { let row = null; try { row = await API.seColGet(dr.id); } catch { }
    const p = sc.parties.find(x => x.id === dr.party_id);
    if (row && (row.status !== "pending" || (!dr.img && !dr.note) || slips.has(row.id))) { seDraft("col", null); if (row.status === "pending") toast(bi("আগের কালেকশনটি সেভ হয়েছিল, তালিকায় আছে", "Your last collection was saved; it is in the list")); }
    else if (p) { party = p; pPick.set({ value: p.name }); $c("pt").value = p.name; $c("d").value = dr.date; $c("am").value = dr.amount; setAcc(dr.account); $c("rm").value = dr.remarks || ""; $c("note").value = dr.note || ""; img = dr.img || null; imgKey = dr.imgKey || null; newId = dr.id; prev();
      if (row) { saved = row; editId = row.id; $c("h").textContent = bi("কালেকশন এডিট", "Edit collection") + " · " + dmy(row.date); $c("rw").classList.remove("hide");
        err(bi(`আগের কালেকশনটি সেভ হয়েছিল, স্লিপ যায়নি${dr.img ? "" : " (ছবি এই ফোনে রাখা যায়নি, আবার বাছুন)"}। নতুন করে দেবেন না, "স্লিপ আবার পাঠান" চাপুন।`, `Your last collection was saved but its slip was not${dr.img ? "" : " (the photo could not be kept on this phone; pick it again)"}. Do not enter it again; tap "Retry slip upload".`)); }
      else err(bi("আগের Save শেষ হয়নি: কালেকশনটি ফর্মে ফিরিয়ে আনা হয়েছে। দেখে আবার Save চাপুন, দুবার হবে না।", "The last Save did not finish: the collection is back on the form. Check it and tap Save again; it will not be saved twice.")); }
    else seDraft("col", null); }
}

// Staff side: deposit slip a salesperson attached to a collection (Distribution Collection list).
async function dcSlipMarks(rows) {
  if (!["admin", "staff", "boss"].includes(S.me?.role) || !API.seSlipIds || !rows.length) return false;
  let got; try { got = await API.seSlipIds(rows.map(r => r.id)); } catch { return false; }
  const by = new Map(got.map(s => [s.collection_id, s])); let ch = false;
  rows.forEach(r => { const s = by.get(r.id); const nv = s ? { note: s.note || "" } : null; if (!!nv !== !!r.slip) ch = true; r.slip = nv; });
  return ch;
}
function seSalesTag(r) { return / \(Sales\)$/.test(r?.entered_by || "") ? `<span class="tag se-by" title="${esc(r.entered_by)}">${ico("users")} Sales</span>` : ""; }
/* one tidy line under the party name: Sales tag + Slip button, never split across lines */
function dcSlipTag(r) { const t = seSalesTag(r) + (r.slip ? `<button type="button" class="chip dc-slip" data-slip="${esc(r.id)}" title="${esc(r.slip.note || bi("ডিপোজিট স্লিপ", "Deposit slip"))}">${ico("cam")} ${bi("স্লিপ", "Slip")}</button>` : ""); return t ? `<div class="dc-tags">${t}</div>` : ""; }
async function dcSlipModal(r) {
  let s; try { s = await API.seSlip(r.id); } catch (e) { return toast(seErr(e), "err"); }
  if (!s) return toast(bi("স্লিপ পাওয়া যায়নি", "No slip found"), "err");
  const img = /^data:image\/(jpeg|png|webp);base64,/.test(s.img || "") || /^https:\/\/[a-z0-9-]+\.supabase\.co\//.test(s.img || "") ? s.img : "";
  modal(`<h2>${ico("cam")} ${bi("ডিপোজিট স্লিপ", "Deposit slip")}</h2><p class="mut xs">${esc(r.party)} · ৳ ${money0(r.amount)} · ${esc(seAccLabel(seAccOf(r.account)))} · ${dmy(r.date)}</p>${img ? `<img style="display:block;max-width:100%;max-height:70vh;margin:8px auto;border-radius:8px" src="${esc(img)}" alt="${bi("ডিপোজিট স্লিপ", "Deposit slip")}">` : `<div class="empty">${bi("ছবি নেই", "No image")}</div>`}${s.note ? `<p style="white-space:pre-wrap">${esc(s.note)}</p>` : ""}<div class="modal-actions row">${img ? `<a class="btn" download="slip-${esc(r.date)}.jpg" href="${esc(img)}" target="_blank" rel="noopener">${ico("dl")} ${bi("ডাউনলোড", "Download")}</a>` : ""}<button class="btn pri" type="button" id="dsl-x">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => { $("#dsl-x", root).onclick = close; });
}

// Sales home: orders summary, delivery status and month-wise order movement (01.01.2026 → today).
async function seHomeOrders(pids) {
  let os; try { os = (await API.seOrders("2026-01-01", today())).filter(o => !pids || pids.has(o.party_id)); } catch (e) { return `<div class="card"><div class="alert rd">${esc(seErr(e))}</div></div>`; }
  const m0 = today().slice(0, 8) + "01", mo = os.filter(o => o.date >= m0 && o.status !== "cancel"), st = s => os.filter(o => o.status === s);
  const val = a => money0(a.reduce((s, o) => s + o.value, 0)), qty = a => ivQ(a.reduce((s, o) => s + o.total_qty, 0));
  const days = d => Math.max(0, Math.round((new Date(today()) - new Date(d)) / 864e5));
  const open = [...st("pending"), ...st("today")].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10);
  const done = st("ok").sort((a, b) => (b.updated_at || b.date).localeCompare(a.updated_at || a.date)).slice(0, 5);
  const byM = new Map(); os.forEach(o => { const k = o.date.slice(0, 7); if (!byM.has(k)) byM.set(k, []); byM.get(k).push(o); });
  const mName = k => new Date(k + "-01T00:00:00").toLocaleDateString(LANG === "en" ? "en-GB" : "bn-BD", { month: "short", year: "numeric" });
  const row = o => `<tr><td>${dmy(o.date)}</td><td>${esc(o.party || "—")}</td><td class="r num">${ivQ(o.total_qty)}</td><td class="r num">${money0(o.value)}</td><td>${seStTag(o.status)}${o.status === "pending" || o.status === "today" ? ` <span class="mut xs">${bi(`${days(o.date)} দিন`, `${days(o.date)} d`)}</span>` : ""}</td></tr>`;
  const th = `<thead><tr><th>${bi("তারিখ", "Date")}</th><th>${bi("পার্টি", "Party")}</th><th class="r">Ctn</th><th class="r">${bi("টাকা", "Value")}</th><th>${bi("অবস্থা", "Status")}</th></tr></thead>`;
  return `<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h3 style="margin:0">${slIco("ivcart")} ${bi("অর্ডার সারাংশ (এই মাস)", "Orders summary (this month)")}</h3>
    <div class="row" style="gap:6px"><a class="btn pri" href="#/sorder">${ico("ivcart")} ${bi("নতুন অর্ডার", "New order")}</a><a class="btn" href="#/scol">${ico("coins")} ${bi("নতুন কালেকশন", "New collection")}</a></div></div>
    <div class="dcx-stats s4" style="margin-top:10px">${slTile("t", "ivcart", bi("এই মাসের অর্ডার", "Orders this month"), val(mo), bi(`${mo.length}টি · ${qty(mo)} ctn`, `${mo.length} · ${qty(mo)} ctn`))}
    ${slTile("p", "clock", "Pending", st("pending").length, val(st("pending")))}
    ${slTile("h", "ivtruck", bi("আজ যাবে", "Today (going out)"), st("today").length, val(st("today")))}
    ${slTile("a", "check", bi("ডেলিভারি (এই মাস)", "Delivered (this month)"), mo.filter(o => o.status === "ok").length, val(mo.filter(o => o.status === "ok")))}</div></div>
    <div class="card"><h3>${slIco("ivtruck")} ${bi("ডেলিভারি অবস্থা: যা এখনো যায়নি", "Delivery status: not yet delivered")}</h3>${open.length ? `<div class="tw cards"><table>${th}<tbody>${open.map(row).join("")}</tbody></table></div>` : `<div class="mut sm">${bi("সব অর্ডার ডেলিভারি হয়েছে", "Every order is delivered")}</div>`}
    ${done.length ? `<h4 style="margin:12px 0 6px">${bi("সর্বশেষ ডেলিভারি", "Latest delivered")}</h4><div class="tw cards"><table>${th}<tbody>${done.map(row).join("")}</tbody></table></div>` : ""}</div>
    <div class="card"><h3>${slIco("pulse")} ${bi("অর্ডার মুভমেন্ট (মাস অনুযায়ী, ০১.০১.২০২৬ থেকে)", "Order movement (by month, since 01.01.2026)")}</h3>${byM.size ? `<div class="tw cards"><table><thead><tr><th>${bi("মাস", "Month")}</th><th class="r">${bi("অর্ডার", "Orders")}</th><th class="r">Ctn</th><th class="r">${bi("টাকা", "Value")}</th><th class="r">${bi("ডেলিভারি", "Delivered")}</th><th class="r">${bi("বাকি", "Open")}</th><th class="r">Cancel</th></tr></thead>
    <tbody>${[...byM].sort((a, b) => b[0].localeCompare(a[0])).map(([k, a]) => { const live = a.filter(o => o.status !== "cancel"); return `<tr><td>${mName(k)}</td><td class="r num">${live.length}</td><td class="r num">${qty(live)}</td><td class="r num">${val(live)}</td><td class="r num">${val(a.filter(o => o.status === "ok"))}</td><td class="r num">${a.filter(o => o.status === "pending" || o.status === "today").length}</td><td class="r num">${a.filter(o => o.status === "cancel").length}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="mut sm">${bi("এখনো কোনো অর্ডার নেই", "No orders yet")}</div>`}</div>`;
}
