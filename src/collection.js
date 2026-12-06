/* NABIAD Distribution Collection: daily record, approval, summary, report, parties, and the shared A4 report-sheet helpers
   (repSheet, repKpi, repBox, dcHead …) that inv.js and cashbook.js also use. Moved out of app.js unchanged in v6.199 (R6).
   Loaded right after app.js; uses its globals (S, API, SbAPI, DemoAPI, ICON, head, bi, esc, ico, money0, pbBar …). */
"use strict";
/* =================== v6.15: Distribution Collection (daily record · approval · summary · report · parties) =================== */
Object.assign(ICON, {
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14.5a6 6 0 0 1 3 5.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  map: '<path d="M9 4L3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zM9 4v13M15 7v13"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  xmark: '<path d="M6 6l12 12M18 6L6 18"/>'
});
const DC_ST = { pending: "Pending", approved: "Approved", cancelled: "Cancelled" };
const DC_EXTRA = ["Cash", "Priyo Agro", "Unknown"];
const DP_KEY = "nabiad_dparty_v1";
const dcErr = e => /relation|does not exist|schema cache|not find|dist_/i.test(e.message || "") && !/permission|policy/i.test(e.message || "") ? "কালেকশন টেবিল নেই — Supabase-এ schema_v6.sql চালাতে হবে" : isNetErr(e) ? "ইন্টারনেট নেই" : (e.message || String(e));
const dcRow = r => ({ id: r.id, date: r.date, party_id: r.party_id || null, party: r.party, asm: r.asm || "", account: r.account || "", amount: Number(r.amount), status: r.status || "pending", remarks: r.remarks || "", decided_by: r.decided_by || null, decided_at: r.decided_at || null, decision_note: r.decision_note || "", entered_by: r.entered_by || "", created_at: r.created_at || "" });
const BD_DIV = {"Bagerhat":"Khulna","Bandarban":"Chattogram","Barguna":"Barishal","Barishal":"Barishal","Bhola":"Barishal","Bogura":"Rajshahi","Brahmanbaria":"Chattogram","Chandpur":"Chattogram","Chapai Nawabganj":"Rajshahi","Chattogram":"Chattogram","Chuadanga":"Khulna","Cox's Bazar":"Chattogram","Cumilla":"Chattogram","Dhaka":"Dhaka","Dinajpur":"Rangpur","Faridpur":"Dhaka","Feni":"Chattogram","Gaibandha":"Rangpur","Gazipur":"Dhaka","Gopalganj":"Dhaka","Habiganj":"Sylhet","Jamalpur":"Mymensingh","Jashore":"Khulna","Jhalokati":"Barishal","Jhenaidah":"Khulna","Joypurhat":"Rajshahi","Khagrachhari":"Chattogram","Khulna":"Khulna","Kishoreganj":"Dhaka","Kurigram":"Rangpur","Kushtia":"Khulna","Lakshmipur":"Chattogram","Lalmonirhat":"Rangpur","Madaripur":"Dhaka","Magura":"Khulna","Manikganj":"Dhaka","Meherpur":"Khulna","Moulvibazar":"Sylhet","Munshiganj":"Dhaka","Mymensingh":"Mymensingh","Naogaon":"Rajshahi","Narail":"Khulna","Narayanganj":"Dhaka","Narsingdi":"Dhaka","Natore":"Rajshahi","Netrakona":"Mymensingh","Nilphamari":"Rangpur","Noakhali":"Chattogram","Pabna":"Rajshahi","Panchagarh":"Rangpur","Patuakhali":"Barishal","Pirojpur":"Barishal","Rajbari":"Dhaka","Rajshahi":"Rajshahi","Rangamati":"Chattogram","Rangpur":"Rangpur","Satkhira":"Khulna","Shariatpur":"Dhaka","Sherpur":"Mymensingh","Sirajganj":"Rajshahi","Sunamganj":"Sylhet","Sylhet":"Sylhet","Tangail":"Dhaka","Thakurgaon":"Rangpur"};
const BD_AL = {"bogra":"Bogura","comilla":"Cumilla","chittagong":"Chattogram","ctg":"Chattogram","chattagram":"Chattogram","barisal":"Barishal","jessore":"Jashore","narayangonj":"Narayanganj","ngonj":"Narayanganj","bbaria":"Brahmanbaria","coxbazar":"Cox's Bazar","nawabganj":"Chapai Nawabganj","jaipurhat":"Joypurhat","jhalokathi":"Jhalokati","maulvibazar":"Moulvibazar","netrokona":"Netrakona","panchogor":"Panchagarh","thakurgoan":"Thakurgaon","munshigonj":"Munshiganj","manikgonj":"Manikganj","narshingdi":"Narsingdi","gopalgonj":"Gopalganj","kishorgonj":"Kishoreganj","hobiganj":"Habiganj","sunamgonj":"Sunamganj","khagrachari":"Khagrachhari","laxmipur":"Lakshmipur","jenaidah":"Jhenaidah","sirajgonj":"Sirajganj"};
const BD_DIST = Object.keys(BD_DIV).sort(), BD_DIVS = [...new Set(Object.values(BD_DIV))].sort();
const bdKey = {}; BD_DIST.forEach(d => bdKey[d.toLowerCase().replace(/[^a-z]/g, "")] = d); Object.assign(bdKey, BD_AL);
function bdGuess(name) {   // "Name-Upazila, District" → district (exact/alias match on the location part, last words first)
  const parts = String(name || "").split(/\s*[-,\/()&]\s*/).slice(1).reverse();
  for (const s of parts) { const k = s.toLowerCase().replace(/[^a-z]/g, ""); if (bdKey[k]) return bdKey[k]; }
  for (const s of parts) for (const w of s.split(/\s+/).reverse()) { const k = w.toLowerCase().replace(/[^a-z]/g, ""); if (k.length > 2 && bdKey[k]) return bdKey[k]; }
  return "";
}
const dpGeoMap = () => { const m = new Map(); (DPARTY || []).forEach(p => { m.set(p.id, p); m.set("n:" + norm(p.name), p); }); return m; };
const dpGeoOf = (m, r) => { const p = m.get(r.party_id) || m.get("n:" + norm(r.party)); return { district: p?.district || "", division: p?.division || "" }; };
const dpRow = p => ({ id: p.id, name: p.name, asm: p.asm || "", account: p.account || "", phone: p.phone || "", contact_person: p.contact_person || "", address: p.address || "", district: p.district || "", division: p.district ? (BD_DIV[p.district] || p.division || "") : "", note: p.note || "", active: p.active !== false });
const DC_INUSE = "আগের রেকর্ড আছে — মুছা যাবে না। এর বদলে নিষ্ক্রিয় করুন";
const dcDup = e => e && e.code === "23505" ? new Error("এই নামে পার্টি আগেই আছে") : e;
const dcShort = d => d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(2, 4)}` : "";

Object.assign(SbAPI, {
  async dparties() { return (await fetchAll("dist_parties", "name")).map(dpRow); },
  async dpartySave(p) {
    const row = { name: p.name, asm: p.asm || null, account: p.account || null, phone: p.phone || null, contact_person: p.contact_person || null, address: p.address || null, district: p.district || null, division: p.district ? (BD_DIV[p.district] || null) : null, note: p.note || null, active: p.active !== false };
    if (p.id) { const { data, error } = await sb.from("dist_parties").update(row).eq("id", p.id).select().single(); if (error) throw dcDup(error); return dpRow(data); }
    row.entered_by = S.me.name; const { data, error } = await sb.from("dist_parties").insert(row).select().single(); if (error) throw dcDup(error); return dpRow(data);
  },
  async dpartyDelete(id) { const { error } = await sb.from("dist_parties").delete().eq("id", id); if (error) throw error.code === "23503" ? new Error(DC_INUSE) : error; },
  async dpartyUsage(id) { const { count, error } = await sb.from("dist_collections").select("id", { count: "exact", head: true }).eq("party_id", id); if (error) throw error; return count || 0; },
  async asmUsage(name) { const { count, error } = await sb.from("dist_collections").select("id", { count: "exact", head: true }).eq("asm", name); if (error) throw error; return count || 0; },
  async asms() { try { const raw = await fetchAll("dist_asms", "name"); SALES_LEVELS = raw.some(a => Object.hasOwn(a, "level")); return raw.map(a => ({ id: a.id, name: a.name, active: a.active !== false, level: a.level || "", manager_id: a.manager_id || null })); } catch (e) { if (/dist_asms|relation|schema cache/i.test(e.message || "")) return []; throw e; } },
  async purposes() { try { const r = (await fetchAll("cheque_purposes", "created_at")).sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100) || String(a.created_at).localeCompare(String(b.created_at))); return r.map(a => a.name); } catch (e) { if (/cheque_purposes|relation|schema cache/i.test(e.message || "")) return PURP_X; throw e; } },
  async purposeDelete(name) { const { data, error } = await sb.from("cheque_purposes").delete().eq("name", name).select(); if (error) throw error; if (!data.length) throw new Error("admin_only"); },
  async purposeRename(o, n) { const { data, error } = await sb.rpc("purpose_rename", { p_old: o, p_new: n }); if (error) throw error; return data; },
  async purposeAdd(name) { const { error } = await sb.from("cheque_purposes").insert({ name, entered_by: S.me.name }); if (error) throw error.code === "23505" ? new Error("এই খাত আগেই আছে") : /cheque_purposes|relation|schema cache/i.test(error.message || "") ? new Error(bi("Supabase-এ schema_v6.sql-এর v6.24 অংশ চালানো হয়নি", "The v6.24 part of schema_v6.sql has not been run in Supabase")) : error; },
  async asmAdd(name) { const { data, error } = await sb.from("dist_asms").insert({ name, entered_by: S.me.name }).select().single(); if (error) throw error.code === "23505" ? new Error("এই নামে ASM আগেই আছে") : error; return { id: data.id, name: data.name, active: true }; },
  async asmRename(a, to) { if (a.id) { const { error } = await sb.from("dist_asms").update({ name: to }).eq("id", a.id); if (error) throw error.code === "23505" ? new Error("এই নামে ASM আগেই আছে") : error; } await this.dpartyRenameAsm(a.name, to); },
  async asmActive(id, on) { const { error } = await sb.from("dist_asms").update({ active: on }).eq("id", id); if (error) throw error; },
  async asmSetLevel(id, level, manager_id) { const { error } = await sb.from("dist_asms").update({ level: level || null, manager_id: manager_id || null }).eq("id", id); if (error) throw /sales_manager_(self|loop)/.test(error.message || "") ? new Error(bi("এই ম্যানেজার দেওয়া যাবে না: কেউ নিজের বা নিজের নিচের কারো অধীনে থাকতে পারে না।", "This manager is not allowed: nobody can report to themself or to someone below them.")) : error; },
  async asmDelete(id) { const { error } = await sb.from("dist_asms").delete().eq("id", id); if (error) throw error.code === "23503" ? new Error(DC_INUSE) : error; },
  async dpartyRenameAsm(from, to) { const { error } = await sb.from("dist_parties").update({ asm: to || null }).eq("asm", from); if (error) throw error; },
  async dcolParty(id, from, to) { return (await fetchPaged(count => sb.from("dist_collections").select("*", count ? { count: "exact" } : undefined).eq("party_id", id).gte("date", from).lte("date", to).order("date").order("created_at").order("id"))).map(dcRow); },
  async dcolRange(from, to) { return (await fetchPaged(count => sb.from("dist_collections").select("*", count ? { count: "exact" } : undefined).gte("date", from).lte("date", to).order("date").order("created_at").order("id"))).map(dcRow); },
  async dcolAdd(c) {
    const owner = S.me?.id;
    const row = { id: c.id || crypto.randomUUID(), date: c.date, party_id: c.party_id || null, party: c.party, asm: c.asm || null, account: c.account || null, amount: c.amount, remarks: c.remarks || null, status: "pending", entered_by: S.me.name };
    const local = () => ({ ...dcRow({ ...row, created_at: new Date().toISOString() }), pending_sync: true });
    if (!navigator.onLine) { await Outbox.add("dcol", row, owner); return local(); }
    const { data, error } = await sb.from("dist_collections").insert(row).select().single();
    if (error && isNetErr(error)) { await Outbox.add("dcol", row, owner); return local(); }
    if (error) throw error; return dcRow(data);
  },
  async dcolUpdate(id, p) {
    const row = {}; for (const k of ["date", "party_id", "party", "asm", "account", "amount", "remarks"]) if (k in p) row[k] = p[k] === "" ? null : p[k];
    const { error } = await sb.from("dist_collections").update(row).eq("id", id).select("id").single(); if (error) throw error;
  },
  async dcolDelete(id) { const { error } = await sb.from("dist_collections").delete().eq("id", id); if (error) throw error; },
  async dcolCompleteTallyCancel(id) {
    const { data, error } = await sb.rpc("complete_distribution_manual_cancel", { p_collection_id: id });
    if (error) throw error;
    if (data !== true) throw new Error(bi("সম্পন্ন হিসেবে রাখা যায়নি", "Could not mark the Tally action complete"));
  },
  async dcolCorrectionPreview(id) {
    const { data, error } = await sb.rpc("preview_distribution_posting_correction", { p_collection_id: id });
    if (error) throw error;
    return data;
  },
  async dcolApproveCorrection(id, preview) {
    const { data, error } = await sb.rpc("approve_distribution_posting_correction", {
      p_collection_id: id, p_expected_snapshot: preview.after, p_expected_alter_id: preview.alter_id,
    });
    if (error) throw error;
    if (!data) throw new Error(bi("তথ্য বদলেছে। আবার যাচাই করুন।", "The values changed. Review the correction again."));
  },
  async dcolPostingStatus(ids) {
    const { data, error } = await sb.rpc("distribution_collection_posting_status", { p_collection_ids: ids });
    if (error?.code === "PGRST202") return [];
    if (error) throw error;
    return data || [];
  },
  /* Cash & Bank mirror voucher (schema_cashbank_collection_posting.sql). Not installed yet: no state. */
  async dcolCashbankStatus(ids) {
    const { data, error } = await sb.rpc("cashbank_collection_posting_status", { p_collection_ids: ids });
    if (error?.code === "PGRST202") return [];
    if (error) throw error;
    return data || [];
  },
  async dcolCompleteCashbank(id) {
    const { data, error } = await sb.rpc("complete_cashbank_manual", { p_collection_id: id });
    if (error) throw error;
    if (data !== true) throw new Error(bi("সম্পন্ন হিসেবে রাখা যায়নি", "Could not mark the Cash & Bank action complete"));
  },
  async dcolStatus(ids, st, note) { const { data, error } = await sb.rpc("dist_set_status", { ids, st, note: note || null }); if (error) throw error; return data; }
});
Object.assign(DemoAPI, {
  async dparties() {
    if (!demoStore.dparties) { demoStore.dparties = []; try { demoStore.dparties = await (await fetch("dev/dist_parties.json")).json(); } catch { } this.save(); }
    demoStore.dcols ||= []; return demoStore.dparties.map(dpRow);
  },
  async dpartySave(p) {
    await this.dparties(); const list = demoStore.dparties, nm = norm(p.name);
    if (list.some(x => x.id !== p.id && norm(x.name) === nm)) throw new Error("এই নামে পার্টি আগেই আছে");
    const row = { name: p.name, asm: p.asm || "", account: p.account || "", phone: p.phone || "", contact_person: p.contact_person || "", address: p.address || "", district: p.district || "", division: p.district ? (BD_DIV[p.district] || "") : "", note: p.note || "", active: p.active !== false };
    if (p.id) { const o = list.find(x => x.id === p.id); this.aud("dist_parties", "update", "Party " + o.name, { ...o }, { ...o, ...row }); Object.assign(o, row); this.save(); return dpRow(o); }
    const n = { id: crypto.randomUUID(), ...row }; list.push(n); this.aud("dist_parties", "insert", "Party " + n.name, null, n); this.save(); return dpRow(n);
  },
  async dpartyUsage(id) { await this.dparties(); return demoStore.dcols.filter(r => r.party_id === id).length; },
  async asmUsage(name) { await this.dparties(); return demoStore.dcols.filter(r => r.asm === name).length; },
  async asms() { await this.dparties(); if (!demoStore.dasms) { demoStore.dasms = [...new Set(demoStore.dparties.map(p => p.asm).filter(Boolean))].map(n => ({ id: crypto.randomUUID(), name: n, active: true })); this.save(); } return demoStore.dasms.map(a => ({ ...a })); },
  async purposes() { if (!demoStore.purposes || !demoStore.purposes.length) demoStore.purposes = [...PURPOSES]; return [...demoStore.purposes]; },
  async purposeAdd(name) { await this.purposes(); demoStore.purposes = [...demoStore.purposes, name]; this.save(); },
  async purposeDelete(name) { await this.purposes(); demoStore.purposes = demoStore.purposes.filter(x => x !== name); this.save(); },
  async purposeRename(o, n) { await this.purposes(); demoStore.purposes = demoStore.purposes.map(x => x === o ? n : x); let k = 0; demoStore.cheques.forEach(c => { if (c.purpose === o) { c.purpose = n; k++; } }); this.save(); return k; },
  async asmAdd(name) { await this.asms(); if (demoStore.dasms.some(a => norm(a.name) === norm(name))) throw new Error("এই নামে ASM আগেই আছে"); const a = { id: crypto.randomUUID(), name, active: true }; demoStore.dasms.push(a); this.save(); return { ...a }; },
  async asmRename(a, to) { await this.asms(); if (demoStore.dasms.some(x => x.id !== a.id && norm(x.name) === norm(to))) throw new Error("এই নামে ASM আগেই আছে"); const o = demoStore.dasms.find(x => x.id === a.id); if (o) o.name = to; await this.dpartyRenameAsm(a.name, to); },
  async asmActive(id, on) { await this.asms(); const o = demoStore.dasms.find(x => x.id === id); if (o) o.active = on; this.save(); },
  async asmSetLevel(id, level, manager_id) { await this.asms(); const o = demoStore.dasms.find(x => x.id === id); if (!o) return; if (salesBelow(demoStore.dasms, id).includes(manager_id) || manager_id === id) throw new Error(bi("এই ম্যানেজার দেওয়া যাবে না: কেউ নিজের বা নিজের নিচের কারো অধীনে থাকতে পারে না।", "This manager is not allowed: nobody can report to themself or to someone below them.")); this.aud("dist_asms", "update", o.name, { level: o.level || null, manager_id: o.manager_id || null }, { level: level || null, manager_id: manager_id || null }); o.level = level || ""; o.manager_id = manager_id || null; this.save(); },
  async asmDelete(id) { await this.asms(); const o = demoStore.dasms.find(x => x.id === id); if (!o) return; if (demoStore.dparties.some(p => p.asm === o.name) || demoStore.dcols.some(r => r.asm === o.name)) throw new Error(DC_INUSE); demoStore.dasms = demoStore.dasms.filter(x => x.id !== id); this.save(); },
  async dpartyDelete(id) { await this.dparties(); if (demoStore.dcols.some(r => r.party_id === id)) throw new Error(DC_INUSE); const o = demoStore.dparties.find(x => x.id === id); o && this.aud("dist_parties", "delete", "Party " + o.name, o, null); demoStore.dparties = demoStore.dparties.filter(x => x.id !== id); this.save(); },
  async dpartyRenameAsm(from, to) { await this.dparties(); demoStore.dparties.forEach(p => { if (p.asm === from) p.asm = to; }); this.save(); },
  async dcolParty(id, from, to) { await this.dparties(); return demoStore.dcols.filter(r => r.party_id === id && r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date)).map(dcRow); },
  async dcolRange(from, to) { await this.dparties(); return demoStore.dcols.filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || "")).map(dcRow); },
  async dcolAdd(c) { if (!moduleCan("collection", "entry")) throw writeDenied(); await this.dparties(); const row = { id: crypto.randomUUID(), date: c.date, party_id: c.party_id || null, party: c.party, asm: c.asm || "", account: c.account || "", amount: c.amount, remarks: c.remarks || "", status: "pending", entered_by: S.me.name, created_at: new Date().toISOString() }; demoStore.dcols.push(row); this.aud("dist_collections", "insert", `Collection ${row.date} · ${row.party} · ${row.amount}`, null, row); this.save(); return dcRow(row); },
  async dcolUpdate(id, p) { await this.dparties(); const o = demoStore.dcols.find(x => x.id === id); if (!o || !dcCanEdit(o)) throw writeDenied(); this.aud("dist_collections", "update", `Collection ${o.date} · ${o.party} · ${o.amount}`, { ...o }, { ...o, ...p }); Object.assign(o, p); this.save(); },
  async dcolDelete(id) { await this.dparties(); const o = demoStore.dcols.find(x => x.id === id); o && this.aud("dist_collections", "delete", `Collection ${o.date} · ${o.party} · ${o.amount}`, o, null); demoStore.dcols = demoStore.dcols.filter(x => x.id !== id); this.save(); },
  async dcolStatus(ids, st, note) {
    if (!moduleCan("collection", "edit")) throw writeDenied();
    await this.dparties(); let n = 0; const role = S.me.role;
    demoStore.dcols.forEach(r => { if (!ids.includes(r.id)) return; if (role !== "admin" && !["pending"].includes(r.status)) return; if (role !== "admin" && st === "pending") return; const o = { ...r }; r.status = st; r.decided_by = st === "pending" ? null : S.me.name; r.decided_at = st === "pending" ? null : new Date().toISOString(); r.decision_note = st === "pending" ? "" : (note || ""); this.aud("dist_collections", "update", `Collection ${r.date} · ${r.party} · ${r.amount}`, o, { ...r }); n++; });
    this.save(); return n;
  }
});
Object.assign(AU_T, { dist_collections: "কালেকশন", dist_parties: "ডিস্ট্রিবিউশন পার্টি" });
Object.assign(AU_F, { date: "তারিখ", asm: "ASM", account: "Account", decided_by: "কে সিদ্ধান্ত দিল", decision_note: "কারণ", phone: "ফোন", note: "নোট" });
["party_id", "decided_at"].forEach(k => AU_SKIP.add(k));

/* ---------- shared state + helpers ---------- */
let DPARTY = null, DPARTY_T = 0, DASM = [], SALES_LEVELS = DEMO;   /* SALES_LEVELS: database has dist_asms.level / manager_id (schema_sales_scope.sql) */
/* v6.212: sales team (SM / ASM / RSM). Everyone below a sales person, following manager_id (depth-limited like the database). */
const SALES_LV = ["SM", "ASM", "RSM"];
function salesBelow(asms, id) { const out = [], seen = new Set([id]); let q = [id]; for (let d = 0; d < 50 && q.length; d++) { const next = asms.filter(a => a.manager_id && q.includes(a.manager_id) && !seen.has(a.id)).map(a => a.id); next.forEach(x => { seen.add(x); out.push(x); }); q = next; } return out; }
async function dpLoad(force) {
  if (DPARTY && !force && Date.now() - DPARTY_T < 300000) return DPARTY;
  try { const [pp, aa] = await Promise.all([API.dparties(), API.asms().catch(() => DASM)]); DPARTY = pp; DASM = aa; DPARTY_T = Date.now(); if (!DEMO) try { if (!S.viewAs) localStorage.setItem(DP_KEY, JSON.stringify({ u: S.me?.id, p: DPARTY })); } catch { } }
  catch (e) {
    if (DPARTY) return DPARTY;
    try { const c = JSON.parse(localStorage.getItem(DP_KEY) || "null"); if (c && c.u === S.me?.id) { DPARTY = c.p; return DPARTY; } } catch { }
    throw e;
  }
  return DPARTY;
}
const dcAccounts = () => [...new Set([...(S.accounts || []).map(a => a.code), ...DC_EXTRA, ...(DPARTY || []).map(p => p.account)].filter(Boolean))].sort((a, b) => a.localeCompare(b));
const dcAsms = () => [...new Set([...DASM.filter(a => a.active).map(a => a.name), ...(DPARTY || []).map(p => p.asm)].filter(Boolean))].sort((a, b) => a.localeCompare(b));
function askText(title, ph, def, cb) {
  modal(`<h2>${title}</h2><input class="in big" id="at-i" autocomplete="off" placeholder="${ph}" value="${esc(def || "")}"><div class="hint rd" id="at-e"></div><div class="modal-actions"><button class="btn pri" id="at-ok">${ico("save")} সেভ</button><button class="btn" id="at-x">বন্ধ</button></div>`, (root, close) => {
    const i = $("#at-i", root); i.focus(); i.select(); $("#at-x", root).onclick = close;
    const go = async () => { const v = i.value.replace(/\s+/g, " ").trim(); if (v.length < 2) return $("#at-e", root).textContent = "নাম লিখুন"; try { await cb(v); close(); } catch (e) { $("#at-e", root).textContent = dcErr(e); } };
    $("#at-ok", root).onclick = go; i.onkeydown = e => { if (e.key === "Enter") go(); };
  });
}
const dcCan = (r, to) => {
  if (r.pending_sync || r.status === to) return false;
  if (S.me.role === "admin") return true;
  return moduleCan("collection", "edit") && to !== "pending" && r.status === "pending";
};
const dcCanEdit = r => !r.pending_sync && (S.me.role === "admin" || (moduleCan("collection", "edit") && r.status === "pending"));
const dcBrand = code => { try { return brandOf({ code, bank: "" }).c1; } catch { return "#94a3b8"; } };
/* compact status mark for the collection table: coloured icon dot (label shown on phones, tooltip + screen-reader text everywhere) */
const dcStDot = r => { const k = r.status, lab = DC_ST[k] || k; return `<span class="dsi ${esc(k)}" title="${esc(lab)}" role="img" aria-label="${esc(lab)}">${ico(k === "approved" ? "check" : k === "cancelled" ? "xmark" : "clock")}<span class="dsi-t">${esc(lab)}</span></span>${r.pending_sync ? ` <span class="dsi pending" title="ইন্টারনেট এলে সেভ হবে">${ico("clock")}<span class="dsi-t">সিঙ্ক বাকি</span></span>` : ""}`; };
const dcStTag = r => `<span class="dst ${r.status}">${DC_ST[r.status]}</span>${r.pending_sync ? ` <span class="dst pending" title="ইন্টারনেট এলে সেভ হবে">⏳ সিঙ্ক বাকি</span>` : ""}`;
const dcGroup = (rows, kf) => { const m = new Map(); rows.forEach(r => { const k = kf(r) || "—"; const o = m.get(k) || { k, n: 0, amt: 0 }; o.n++; o.amt += r.amount; m.set(k, o); }); return [...m.values()].sort((a, b) => b.amt - a.amt); };
const dcSum = rows => rows.reduce((s, r) => s + r.amount, 0);
function dcPending() { return Outbox.list().filter(x => x.k === "dcol" && x.u === S.me?.id).map(x => ({ ...dcRow({ ...x.p, created_at: new Date(x.at).toISOString() }), pending_sync: true })); }

/* status change with optional reason */
function dcDecide(ids, st, after) {
  const run = async note => {
    try {
      const n = await API.dcolStatus(ids, st, note);
      if (n < ids.length) toast(bi(`${ids.length - n}টি রো বদলানো যায়নি (অনুমতি নেই)`, `${ids.length - n} row(s) could not be changed (no permission)`), "err");
      if (n) toast(bi(`✔ ${n}টি ${DC_ST[st]} করা হয়েছে`, `✔ ${n} marked ${DC_ST[st]}`));
      dropCache("dcol"); after && after(n);
    } catch (e) { toast(dcErr(e), "err"); }
  };
  if (st === "approved" || st === "pending") return run("");
  const L = "Cancel — বাতিল";
  modal(`<h2>${L} · ${ids.length}টি</h2><label class="f">কারণ / মন্তব্য <span class="mut">(ঐচ্ছিক)</span></label><input class="in" id="dd-n" autocomplete="off" placeholder="যেমন: স্টেটমেন্টে নেই / স্লিপ আসেনি"><div class="modal-actions"><button class="btn pri" id="dd-ok">নিশ্চিত করুন</button><button class="btn" id="dd-x">বাতিল</button></div>`, (root, close) => {
    const inp = $("#dd-n", root); inp.focus();
    const go = () => { close(); run(inp.value.trim()); };
    $("#dd-ok", root).onclick = go; $("#dd-x", root).onclick = close; inp.onkeydown = e => { if (e.key === "Enter") go(); };
  });
}

/* ---------- party add / edit ---------- */
function dpartyModal(p, after) {
  const isNew = !p.id, admin = S.me.role === "admin";
  const asmOpts = [...new Set([...DASM.filter(a => a.active).map(a => a.name), p.asm].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  modal(`<h2>${isNew ? "নতুন পার্টি" : "পার্টি এডিট"}</h2><div class="modal-body"><div class="fgrid">
   <div class="s4"><label class="f" for="dp-n">পার্টির নাম * <span class="mut">(নাম-এলাকা)</span></label><input class="in" id="dp-n" autocomplete="off" value="${esc(p.name || "")}" placeholder="${bi("যেমন: Rahim Store-Bogura", "e.g. Rahim Store-Bogura")}"><div class="dpx-dup" id="dp-dup" aria-live="polite"></div></div>
   <div class="s2"><label class="f" for="dp-a">ASM / Salesman</label><select class="in" id="dp-a"><option value="">— বাছুন —</option>${asmOpts.map(a => `<option ${a === p.asm ? "selected" : ""}>${esc(a)}</option>`).join("")}<option value="__new">＋ নতুন ASM যোগ করুন…</option></select><input class="in hide" id="dp-an" autocomplete="off" placeholder="নতুন ASM-এর নাম" style="margin-top:6px"></div>
   <div class="s2 dpx-h"><label class="f" for="dp-cp">Contact Person</label><input class="in" id="dp-cp" autocomplete="off" value="${esc(p.contact_person || "")}"></div>
   <div class="s1 dpx-h"><label class="f" for="dp-p">Contact No.</label><input class="in" id="dp-p" inputmode="tel" autocomplete="off" value="${esc(p.phone || "")}"></div>
   <div class="s3"><label class="f" for="dp-ad">Full Address</label><input class="in" id="dp-ad" autocomplete="off" value="${esc(p.address || "")}"></div>
   <div class="s2 dpx-h"><label class="f" for="dp-d">জেলা</label><input class="in" id="dp-d" list="dp-dl-d" autocomplete="off" value="${esc(p.district || "")}"></div>
   <div class="s2 dpx-h"><label class="f" for="dp-v">বিভাগ <span class="mut">(${bi("জেলা থেকে নিজে বসে", "filled from district")})</span></label><input class="in" id="dp-v" readonly tabindex="-1" value="${esc(p.district ? BD_DIV[p.district] || "" : "")}"></div>
   ${isNew ? "" : `<div class="s4"><label class="keep"><input type="checkbox" id="dp-act" ${p.active !== false ? "checked" : ""}> সক্রিয় পার্টি <span class="mut">(বন্ধ করলে নতুন এন্ট্রির সাজেশনে আসবে না; আগের রেকর্ড যেমন আছে থাকবে)</span></label></div>`}
  </div>${datalist("dp-dl-d", BD_DIST)}</div>
  <div class="modal-actions"><div class="hint rd" id="dp-err" role="status"></div><button class="btn pri" id="dp-ok">${ico("save")} সেভ</button><button class="btn" id="dp-x">বন্ধ</button>${!isNew && admin ? `<button class="btn dg" id="dp-del">${ico("trash")} মুছুন</button>` : ""}</div>`, (root, close) => {
    const err = m => $("#dp-err", root).textContent = m || ""; if (matchMedia("(pointer: fine)").matches) $("#dp-n", root).focus();
    $("#dp-x", root).onclick = close;
    const dI = $("#dp-d", root), vI = $("#dp-v", root), aS = $("#dp-a", root), aN = $("#dp-an", root);
    const syncV = () => { const d = BD_DIST.find(x => x.toLowerCase() === dI.value.trim().toLowerCase()); if (d) dI.value = d; vI.value = BD_DIV[dI.value] || ""; };
    dI.oninput = syncV; dI.onchange = syncV;
    { const nI = $("#dp-n", root), box = $("#dp-dup", root), words = t => norm(t).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
      let tt = 0; nI.addEventListener("input", () => { clearTimeout(tt); tt = setTimeout(() => { const ws = words(nI.value); if (!ws.length) { box.innerHTML = ""; return; } const hits = (DPARTY || []).filter(x => x.id !== p.id).map(x => { const xw = words(x.name); return { x, sc: ws.filter(w => xw.some(y => y.startsWith(w) || w.startsWith(y))).length / ws.length }; }).filter(h => h.sc >= .6).sort((a, b) => b.sc - a.sc).slice(0, 3); box.innerHTML = hits.length ? `<span>${bi("একই রকম নামের পার্টি আছে", "Similar parties already exist")}:</span> ${hits.map(h => `<b>${esc(h.x.name)}</b>${h.x.asm ? ` <small>· ${esc(h.x.asm)}</small>` : ""}`).join(", ")}` : ""; }, 160); }); }
    $("#dp-n", root).onblur = () => { if (!dI.value.trim()) { dI.value = bdGuess($("#dp-n", root).value); syncV(); } };
    aS.onchange = () => { aN.classList.toggle("hide", aS.value !== "__new"); if (aS.value === "__new") aN.focus(); };
    $("#dp-ok", root).onclick = async () => {
      const name = $("#dp-n", root).value.replace(/\s+/g, " ").trim(); if (name.length < 2) return err("পার্টির নাম লিখুন");
      syncV(); const dist = dI.value.trim(); if (dist && !BD_DIV[dist]) return err("জেলার নাম লিস্ট থেকে বাছুন");
      try {
        let asm = aS.value;
        if (asm === "__new") {
          asm = aN.value.replace(/\s+/g, " ").trim(); if (asm.length < 2) return err("নতুন ASM-এর নাম লিখুন");
          const ex = DASM.find(a => norm(a.name) === norm(asm)); if (ex) asm = ex.name; else DASM.push(await API.asmAdd(asm));
        }
        const saved = await API.dpartySave({ id: p.id, name, asm, contact_person: $("#dp-cp", root).value.trim(), phone: $("#dp-p", root).value.trim(), address: $("#dp-ad", root).value.trim(), district: dist, account: p.account || "", note: p.note || "", active: isNew ? true : $("#dp-act", root).checked });
        await dpLoad(true); close(); toast("✔ পার্টি সেভ হয়েছে"); after && after(saved);
      } catch (e) { err(dcErr(e)); }
    };
    const del = $("#dp-del", root);
    if (del) del.onclick = async () => {
      err("");
      try {
        const n = await API.dpartyUsage(p.id);
        if (n > 0) return err(bi(`এই পার্টির ${n}টি কালেকশন রেকর্ড আছে — মুছা যাবে না। এর বদলে উপরের "সক্রিয় পার্টি" টিক তুলে সেভ করুন (আগের রেকর্ড অক্ষত থাকবে)।`, `This party has ${n} collection record(s) — it cannot be deleted. Untick "Active party" above and save instead (old records stay intact).`));
        if (!ask(bi(`"${p.name}" মুছে ফেলবেন? (কোনো কালেকশন রেকর্ড নেই, তাই নিরাপদ)`, `Delete "${p.name}"? (No collection records, so it is safe)`))) return;
        await API.dpartyDelete(p.id); await dpLoad(true); close(); toast("✔ মুছে ফেলা হয়েছে"); after && after(null);
      } catch (e) { err(dcErr(e)); }
    };
  });
}

/* =================== Daily Collection =================== */
async function vDcol(v) {
  let date = sessionStorage.getItem("nabiad_dc_date") || today(); sessionStorage.removeItem("nabiad_dc_date");
  const F = { st: "", ac: "", q: "" }; let rows = [], sel = new Set(), busy = false;
  v.innerHTML = head("কালেকশন এন্ট্রি", `<a class="btn" href="#/dparty" title="${bi("পার্টি তালিকা", "Party list")}">${ico("users")} ${bi("পার্টি", "Parties")}</a><a class="btn" href="#/dsum">${ico("clock")} সামারি</a><a class="btn" href="#/drep">${ico("chart")} রিপোর্ট</a>`, "dc-ph") + `
   <div class="card tbar dcx-bar"><div class="dcx-date">${dateNav("dc", date)}</div><div class="dcx-stats" id="dc-kpi"></div><div class="dcx-week noprint" id="dc-wk"></div></div>
   <p class="iv-desc noprint">${ico("info")}<span>${bi("পার্টি লিখে বাছুন → Account → টাকা → Enter চাপলেই যোগ হবে। নতুন এন্ট্রি Pending থাকে, Approve করলে হিসাবে ধরা হয়। <kbd>/</kbd> চাপলে সার্চ।", "Pick a party → account → amount → press Enter to add. New entries stay Pending until approved. Press <kbd>/</kbd> to search.")}</span></p>
   <div class="dcx-split">
   <div class="card dcx-entry" ${moduleCan("collection", "entry") ? "" : "hidden"}><div class="dcx-et"><h3>${ico("plus")} নতুন এন্ট্রি</h3></div>
    <div class="dcx-grid">
     <div class="dcx-p"><label class="f">পার্টি *</label><div><input class="in big" id="dc-pty" autocomplete="off" placeholder="পার্টির নাম লিখুন…"></div><div class="dcx-h" id="dc-ph"></div></div>
     <div class="dcx-a"><label class="f">ASM / Salesman</label><input class="in" id="dc-a" list="dc-dl-a" autocomplete="off" placeholder="অটো বসবে"></div>
     <div class="dcx-c"><label class="f">Account *</label><div><input class="in" id="dc-c" autocomplete="off" placeholder="Account খুঁজুন — DBBL-17"></div></div>
     <div class="dcx-m"><label class="f">টাকা *</label><input class="in big num" id="dc-m" inputmode="decimal" autocomplete="off" placeholder="0"><div class="dcx-h num" id="dc-mh"></div></div>
     <div class="dcx-b entry-actions"><button class="btn big" type="button" id="dc-clear">${ico("x")} ${bi("পরিষ্কার", "Clear")}</button><button class="btn pri big" id="dc-add">${ico("plus")} যোগ করুন</button></div>
    </div><div class="hint rd" id="dc-err" style="min-height:0;margin-top:8px"></div><datalist id="dc-dl-a"></datalist></div>
   <div class="card flush dcx-list"><div class="ch"><h3>এই তারিখের কালেকশন</h3><span class="tag" id="dc-cnt">0</span></div>
    <div class="noprint dcx-tools"><div class="chips dcx-tabs" id="dc-sc"></div>${searchBox("dc-q", bi("খুঁজুন…", "Search…"))}<button type="button" id="dc-register" class="btn pri">${ico("table")}<span>${bi("দেখুন / Export", "View / Export")}</span></button></div>
    <div class="chips dcx-acc noprint" id="dc-ac"></div>
    <div id="dc-list"></div></div></div><div id="dc-selbar" class="selbar hide"></div>`;
  const list = $("#dc-list", v), err = m => $("#dc-err", v).textContent = m || "";
  let parties = [];
  try { parties = await dpLoad(); } catch (e) { $("#dc-list", v).innerHTML = `<div class="alert rd" style="margin:12px">${esc(dcErr(e))}</div>`; }
  $("#dc-dl-a", v).innerHTML = dcAsms().map(a => `<option value="${esc(a)}">`).join("");
  const pIn = $("#dc-pty", v), aIn = $("#dc-a", v), cIn = $("#dc-c", v), mIn = $("#dc-m", v);
  const byName = n => parties.find(p => norm(p.name) === norm(n));
  const geoTxt = p => [p?.district, p?.division && p.division !== p.district ? p.division : ""].filter(Boolean).join(", ");
  const info = p => {
    if (!p) return ""; const td = rows.filter(r => r.party_id === p.id && r.status !== "cancelled");
    return `<div class="dcx-info"><span class="tg v">${ico("users")} ${esc(p.asm || "ASM নেই")}</span>${geoTxt(p) ? `<span class="tg">${ico("map")} ${esc(geoTxt(p))}</span>` : ""}${td.length ? `<span class="tg w">এই তারিখে আগেই ${td.length}টি · ৳ ${money0(dcSum(td))}</span>` : ""}${p.note ? `<span class="mut xs">${esc(p.note)}</span>` : ""}</div>`;
  };
  const qa = () => {};
  cIn.addEventListener("input", () => qa());
  const fill = p => { aIn.value = p?.asm || ""; $("#dc-ph", v).innerHTML = info(p); };
  const picker = suggest(pIn, () => parties.filter(p => p.active).map(p => ({ value: p.name, label: p.asm || "", sub: "", html: `<span class="sgn"><b>${esc(p.name)}</b><em>${esc([p.asm, p.district].filter(Boolean).join(" · "))}</em></span>` })), it => { if (it) { fill(byName(it.value)); } else { $("#dc-ph", v).innerHTML = ""; } });
  pIn.addEventListener("picked", () => cIn.focus());
  const accItems = () => dcAccounts().map(c => { const a = (S.accounts || []).find(x => x.code === c); return { value: c, label: a?.holder || "", sub: a?.bank || "", html: `<span class="sgn"><b><i class="bdot" style="background:${dcBrand(c)}"></i> ${esc(c)}</b><em>${esc([a?.holder, a?.bank].filter(Boolean).join(" · "))}</em></span>` }; });
  /* the box shows "CODE (HOLDER)" after a pick; the saved account is always the plain code */
  const accCode = () => { const t = cIn.value.trim(); return cIn.dataset.label && t === cIn.dataset.label ? cIn.dataset.code : t; };
  const setAcc = it => { const code = it?.value || "", full = code && it.label ? `${code} (${it.label})` : code; cIn.value = full; cIn.dataset.code = code; cIn.dataset.label = full; };
  const cPick = suggest(cIn, accItems, it => { if (it) setAcc(it); qa(); });
  cIn.addEventListener("picked", () => mIn.focus());
  cIn.addEventListener("keydown", e => { if (e.key === "Enter" && !e.defaultPrevented) { e.preventDefault(); if (accCode()) mIn.focus(); else err("Account লিখুন বা বাছুন"); } });
  aIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); cIn.focus(); } });
  const newBtn = () => { const t = pIn.value.trim(); $("#dc-ph", v).innerHTML = t && !picker.get() && !byName(t) ? `<a href="#" id="dc-new" class="rd">+ "${esc(t.slice(0, 30))}" নতুন পার্টি তৈরি করুন</a>` : ($("#dc-ph", v).innerHTML && picker.get() ? $("#dc-ph", v).innerHTML : ""); const a = $("#dc-new", v); if (a) a.onclick = e => { e.preventDefault(); createParty(t); }; };
  pIn.addEventListener("input", newBtn);
  mIn.addEventListener("input", () => { const n = evalAmt(mIn.value); $("#dc-mh", v).textContent = mIn.value && !isNaN(n) && /[+-]/.test(mIn.value.replace(/^[-+]/, "")) ? "= " + money0(n) : isNaN(n) ? "অঙ্ক ঠিক নেই" : ""; });
  mIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  $("#dc-add", v).onclick = add;
  const clearForm = () => { err(""); picker.set(null); cPick.set(null); pIn.value = ""; aIn.value = ""; cIn.value = ""; mIn.value = ""; $("#dc-mh", v).textContent = ""; $("#dc-ph", v).innerHTML = ""; pIn.focus(); };
  $("#dc-clear", v).onclick = clearForm;
  function createParty(name) { dpartyModal({ name, asm: aIn.value, account: accCode() }, saved => { if (!saved) return; parties = DPARTY; picker.set({ value: saved.name, label: saved.asm || "", sub: saved.account || "" }); fill(saved); mIn.focus(); }); }
  async function add() {
    if (!moduleCan("collection", "entry")) return err(writeDenied().message);
    if (busy) return; err("");
    const typed = pIn.value.trim(); let party = picker.get() ? byName(picker.get().value) : byName(typed);
    if (!typed) return err("পার্টি বাছুন"), pIn.focus();
    if (!party) { if (ask(bi(`"${typed}" পার্টি তালিকায় নেই। নতুন পার্টি তৈরি করবেন?`, `"${typed}" is not in the party list. Create a new party?`))) createParty(typed); return; }
    const amount = evalAmt(mIn.value), account = accCode(), d = $("#dc-d", v).value;
    if (!d) return err("তারিখ দিন");
    if (!account) return err("Account লিখুন (যেমন DBBL-17)"), cIn.focus();
    if (isNaN(amount) || amount <= 0) return err("টাকার অঙ্ক ঠিক নেই"), mIn.focus();
    if (rows.some(r => r.party_id === party.id && r.amount === amount && r.status !== "cancelled") && !ask("এই তারিখে একই পার্টি, একই টাকা আগেই আছে। আবার যোগ করবেন?")) return;
    busy = true;
    try {
      const r = await API.dcolAdd({ date: d, party_id: party.id, party: party.name, asm: aIn.value.trim(), account, amount });
      rows.push(r); toast(bi(`✔ ${party.name} — ৳ ${money0(amount)} যোগ হয়েছে`, `✔ ${party.name} — ৳ ${money0(amount)} added`)); picker.set(null); cPick.set(null); pIn.value = ""; aIn.value = ""; cIn.value = ""; mIn.value = ""; $("#dc-mh", v).textContent = ""; $("#dc-ph", v).innerHTML = ""; qa();
      dropCache("dcol"); draw(); pIn.focus();
    } catch (e) { err(dcErr(e)); } finally { busy = false; }
  }
  let loadSeq = 0;
  async function load() {
    const seq = ++loadSeq;
    date = $("#dc-d", v).value; if (!date) return; sel.clear(); list.innerHTML = `<div class="empty">লোড হচ্ছে…</div>`;
    let fetched = [];
    try { fetched = await API.dcolRange(date, date); } catch (e) { if (seq !== loadSeq || !list.isConnected) return; rows = []; list.innerHTML = `<div class="alert rd" style="margin:12px">${esc(dcErr(e))}</div>`; if (!isNetErr(e)) return; }
    if (seq !== loadSeq || !list.isConnected) return;
    rows = fetched;
    const ids = new Set(rows.map(r => r.id)); dcPending().filter(r => r.date === date && !ids.has(r.id)).forEach(r => rows.push(r));
    draw();
    if (S.me.role === "admin" && API.dcolPostingStatus && ids.size) {
      const loadedRows = rows, idArr = [...ids];
      const [tallyRes, cbRes] = await Promise.all([
        API.dcolPostingStatus(idArr).catch(e => { console.warn("Collection Tally status unavailable", e.code); return null; }),
        API.dcolCashbankStatus ? API.dcolCashbankStatus(idArr).catch(e => { console.warn("Collection Cash & Bank status unavailable", e.code); return null; }) : Promise.resolve(null)
      ]);
      if (seq !== loadSeq || rows !== loadedRows || !list.isConnected) return;
      let changed = false;
      if (tallyRes?.length) {
        const byId = new Map(tallyRes.map(item => [item.collection_id, item]));
        rows.forEach(row => { row.tallyPosting = byId.get(row.id); });
        changed = true;
      }
      if (cbRes?.length) {
        const byId = new Map(cbRes.map(item => [item.collection_id, item]));
        rows.forEach(row => { row.cashbankPosting = byId.get(row.id); });
        changed = true;
      }
      if (changed) draw();
    }
  }
  let wkKey = "", wkRows = [];
  async function week() {
    const box = $("#dc-wk", v); if (!box) return; const f = addDays(date, -6), key = f + date;
    if (key !== wkKey) { try { wkRows = await API.dcolRange(f, date); wkKey = key; } catch { box.innerHTML = ""; return; } }
    const ds = Array.from({ length: 7 }, (_, i) => addDays(f, i)), live = r => r.status !== "cancelled";
    const byDay = ds.map(d => { const rs = (d === date ? rows : wkRows.filter(r => r.date === d)).filter(live); return { d, amt: dcSum(rs), n: rs.length }; }), mx = Math.max(1, ...byDay.map(x => x.amt)), wt = byDay.reduce((s2, x) => s2 + x.amt, 0);
    box.innerHTML = `<div class="dcx-wkh" title="${bi("Cancelled বাদে, সব Status", "All statuses except Cancelled")}"><span>${bi("শেষ ৭ দিন", "Last 7 days")} · ${bi("বারে চাপলে সেই দিন", "tap a bar to open")}</span><b class="num">৳ ${money0(wt)}</b></div><div class="dcx-wkb">${byDay.map(x => `<button type="button" data-wd="${x.d}" class="${x.d === date ? "on" : ""}${x.amt ? "" : " z"}" title="${dmy(x.d)} · ${x.n} · ৳ ${money0(x.amt)}"><span class="wb"><em class="num">${x.amt ? dcShortAmt(x.amt) : ""}</em><i style="--h:${Math.max(4, x.amt / mx * 100).toFixed(1)}%"></i></span><small>${new Date(x.d + "T00:00:00").toLocaleDateString(LANG === "en" ? "en-GB" : "bn-BD", { weekday: "short" })}</small></button>`).join("")}</div>`;
  }
  // Compact Tally posting chip (one line, wraps cleanly on phones). The correction review lives in the action column.
  function tallyStatus(r) {
    const status = r.tallyPosting;
    if (!status) return "";
    const kinds = {
      queued: ["wait", bi("Tally-তে পাঠানো বাকি", "Tally posting queued"), bi("পাঠানো বাকি", "Queued")],
      stalled: ["wait", bi("অনেকক্ষণ ধরে পাঠানো হয়নি — Bridge বন্ধ থাকতে পারে", "Not sent for a while — the Bridge may be off"), bi("দেরি হচ্ছে", "Delayed")],
      review: ["bad", bi("Tally-তে পাঠানো যায়নি — যাচাই দরকার", "Could not be sent to Tally — needs review"), bi("যাচাই দরকার", "Review needed")],
      verification_pending: ["wait", bi("Tally যাচাই বাকি", "Tally verification pending"), bi("যাচাই বাকি", "Verifying")],
      posted: ["ok", bi("Tally-তে পোস্ট হয়েছে", "Posted to Tally"), ""],
      manual_pending: ["bad", bi("Tally-তে হাতে ব্যবস্থা বাকি", "Manual Tally action pending"), bi("হাতে ব্যবস্থা", "Action needed")],
      manual_complete: ["done", bi("Tally-তে হাতে ব্যবস্থা সম্পন্ন", "Manual Tally action complete"), bi("সম্পন্ন", "Done")],
      cancel_queued: ["wait", bi("Bridge Tally voucher বাতিল করবে (Cancel করার ১০ সেকেন্ড পর)", "The Bridge will cancel the Tally voucher (10 seconds after Cancel)"), bi("বাতিল বাকি", "Cancel queued")],
      cancel_pending: ["wait", bi("Tally-তে বাতিল পাঠানো হয়েছে, যাচাই বাকি", "Cancel sent to Tally, verification pending"), bi("বাতিল যাচাই", "Verifying cancel")],
      cancel_review: ["bad", bi("Tally voucher বাতিল করা যায়নি — Tally-তে দেখে হাতে ব্যবস্থা নিন", "Could not cancel the Tally voucher — check Tally and act by hand"), bi("হাতে ব্যবস্থা", "Action needed")],
      tally_cancelled: ["done", bi("Tally-তে voucher বাতিল হয়েছে", "Voucher cancelled in Tally"), bi("বাতিল হয়েছে", "Cancelled")],
      correction_needed: ["bad", bi("এডিট হয়েছে — Tally update-এর অনুমতি দিন", "Edited — authorize the Tally update"), bi("Update অনুমতি বাকি", "Update needs approval")],
      correction_queued: ["wait", bi("অনুমতি দেওয়া হয়েছে — Bridge একই Tally voucher update করবে", "Approved — the Bridge will update the same Tally voucher"), bi("Update বাকি", "Update queued")],
      correction_pending: ["wait", bi("Tally-তে update পাঠানো হয়েছে, যাচাই বাকি", "Update sent to Tally, verification pending"), bi("Update যাচাই", "Verifying update")],
      correction_review: ["bad", bi("Tally voucher update করা যায়নি — Tally-তে দেখে নিন", "Could not update the Tally voucher — check Tally"), bi("হাতে ব্যবস্থা", "Action needed")],
    };
    const queuedFor = status.posting_status === "queued" && status.queued_at ? Date.now() - Date.parse(status.queued_at) : 0;
    const kind = kinds[queuedFor > 3 * 60e3 ? "stalled" : status.posting_status];
    if (!kind) return "";
    const [tone, title0, label] = kind, number = status.tally_voucher_number, why = ["review", "cancel_review", "correction_review"].includes(status.posting_status) ? String(status.review_reason || "") : "";
    const title = why ? title0 + " — " + why : title0;
    const mark = tone === "ok" ? ico("check") : tone === "wait" ? ico("clock") : tone === "bad" ? ico("info") : ico("check");
    /* posted: just the voucher number (green); the word "Tally" stays for screen readers and the tooltip */
    const ok = tone === "ok", chip = `<span class="tps ${tone}" title="${esc(title + (number ? " · " + number : ""))}">${ok ? "" : mark}<span${ok && !label ? ' class="sr-only"' : ""}>Tally${label ? " · " + esc(label) : ""}</span>${number ? `<b>#${esc(number)}</b>` : ""}</span>`;
    const action = ["manual_pending", "cancel_queued", "cancel_review"].includes(status.posting_status)
      ? `<button type="button" class="btn sm" data-tally-complete="${esc(r.id)}">${bi("Tally-তে সম্পন্ন", "Mark Tally action complete")}</button>`
      : "";
    // The row shows the short reason; Tally's full answer (counts, error text) stays in the tooltip.
    const short = why.replace(/\s*\(reply=[\s\S]*$/, "");
    return chip + (why ? `<span class="tpr" title="${esc(why)}">${esc(short)}</span>` : "") + action + cashbankStatus(r);
  }
  // Second chip: the mirror Journal in Nabiad-Cash & Bank (Dr bank, Cr Nabiad Distribution Ltd.).
  function cashbankStatus(r) {
    const status = r.cashbankPosting;
    if (!status) return "";
    const kinds = {
      queued: ["wait", bi("Distribution voucher-এর পর Cash & Bank-এ যাবে", "Goes to Cash & Bank after the Distribution voucher"), bi("বাকি", "Queued")],
      review: ["bad", bi("Cash & Bank-এ পাঠানো যায়নি — কারণ ঠিক করুন বা হাতে entry দিন", "Not sent to Cash & Bank — fix the reason or enter it by hand"), bi("যাচাই দরকার", "Review needed")],
      verification_pending: ["wait", bi("Cash & Bank যাচাই বাকি", "Cash & Bank verification pending"), bi("যাচাই বাকি", "Verifying")],
      posted: ["ok", bi("Cash & Bank-এ পোস্ট হয়েছে", "Posted to Cash & Bank"), ""],
      manual_entry: ["ok", bi("Cash & Bank-এ staff আগেই হাতে দিয়েছে (Bridge মিলিয়ে নিয়েছে)", "Already entered by hand in Cash & Bank (linked by the Bridge)"), bi("হাতে এন্ট্রি", "Hand entry")],
      manual_changed: ["bad", bi("Collection বদলেছে, কিন্তু Cash & Bank-এর হাতে দেওয়া entry Bridge বদলায় না — Tally-তে ঠিক করুন", "The collection changed, but the Bridge does not change a hand entry in Cash & Bank — fix it in Tally"), bi("Tally-তে ঠিক করুন", "Fix in Tally")],
      correction_queued: ["wait", bi("Bridge Cash & Bank voucher update করবে", "The Bridge will update the Cash & Bank voucher"), bi("Update বাকি", "Update queued")],
      correction_pending: ["wait", bi("Cash & Bank-এ update পাঠানো হয়েছে, যাচাই বাকি", "Update sent to Cash & Bank, verification pending"), bi("Update যাচাই", "Verifying update")],
      correction_review: ["bad", bi("Cash & Bank voucher update করা যায়নি — Tally-তে দেখে নিন", "Could not update the Cash & Bank voucher — check Tally"), bi("হাতে ব্যবস্থা", "Action needed")],
      cancel_queued: ["wait", bi("Bridge Cash & Bank voucher বাতিল করবে", "The Bridge will cancel the Cash & Bank voucher"), bi("বাতিল বাকি", "Cancel queued")],
      cancel_pending: ["wait", bi("Cash & Bank-এ বাতিল পাঠানো হয়েছে, যাচাই বাকি", "Cancel sent to Cash & Bank, verification pending"), bi("বাতিল যাচাই", "Verifying cancel")],
      cancel_review: ["bad", bi("Cash & Bank voucher বাতিল করা যায়নি — Tally-তে দেখে হাতে ব্যবস্থা নিন", "Could not cancel the Cash & Bank voucher — check Tally and act by hand"), bi("হাতে ব্যবস্থা", "Action needed")],
      manual_pending: ["bad", bi("Cash & Bank-এ হাতে ব্যবস্থা বাকি", "Manual Cash & Bank action pending"), bi("হাতে ব্যবস্থা", "Action needed")],
      manual_complete: ["done", bi("Cash & Bank-এ হাতে ব্যবস্থা সম্পন্ন", "Manual Cash & Bank action complete"), bi("সম্পন্ন", "Done")],
      tally_cancelled: ["done", bi("Cash & Bank voucher বাতিল হয়েছে", "Cash & Bank voucher cancelled"), bi("বাতিল হয়েছে", "Cancelled")],
    };
    const kind = kinds[status.posting_status];
    if (!kind) return "";
    const [tone, title0, label] = kind, number = status.tally_voucher_number, why = tone === "bad" ? String(status.review_reason || "") : "";
    const title = why ? title0 + " — " + why : title0;
    const mark = tone === "wait" ? ico("clock") : tone === "bad" ? ico("info") : ico("check");
    /* posted: just the voucher number, violet so it is told apart from the green Tally number */
    const ok = tone === "ok", chip = `<span class="tps ${tone}${ok ? " cb" : ""}" title="${esc(title + (number ? " · " + number : ""))}">${ok ? "" : mark}<span${ok && !label ? ' class="sr-only"' : ""}>C&amp;B${label ? " · " + esc(label) : ""}</span>${number ? `<b>#${esc(number)}</b>` : ""}</span>`;
    const action = r.status === "cancelled" && ["manual_pending", "cancel_review"].includes(status.posting_status)
      ? `<button type="button" class="btn sm" data-cb-complete="${esc(r.id)}">${bi("Cash & Bank-এ সম্পন্ন", "Mark Cash & Bank action complete")}</button>`
      : "";
    const short = why.replace(/\s*\(reply=[\s\S]*$/, "");
    return chip + (why ? `<span class="tpr" title="${esc(why)}">${esc(short)}</span>` : "") + action;
  }
  const tallyCorrectionBtn = r => r.tallyPosting?.posting_status === "correction_needed" && r.status === "approved"
    ? `<button type="button" class="iconbtn sm cpi vi" data-tally-correction="${esc(r.id)}" title="${bi("Tally update যাচাই ও অনুমতি", "Review and authorize the Tally update")}" aria-label="${bi("Tally update যাচাই ও অনুমতি", "Review and authorize the Tally update")}">${ico("link")}</button>`
    : "";
  function visible() { const q = norm(F.q); return rows.filter(r => (!F.st || r.status === F.st) && (!F.ac || r.account === F.ac) && (!q || norm([r.party, r.asm, r.account, r.amount].join(" ")).includes(q))); }
  function selbar() {
    const el = $("#dc-selbar", v); sel = new Set([...sel].filter(id => rows.some(r => r.id === id))); if (!sel.size) return el.classList.add("hide");
    const rs = rows.filter(r => sel.has(r.id)), can = st => rs.some(r => dcCan(r, st));
    el.classList.remove("hide"); el.innerHTML = `<b>${sel.size}</b> <span>টি · ৳ ${money0(dcSum(rs))}</span>${can("approved") ? `<button class="btn sm pri" data-b="approved">${ico("check")} Approve</button>` : ""}${can("cancelled") ? `<button class="btn sm" data-b="cancelled">${ico("xmark")} Cancel</button>` : ""}${can("pending") ? `<button class="btn sm" data-b="pending">Pending</button>` : ""}<button class="btn sm ghost" data-b="x">✕</button>`;
    $$("[data-b]", el).forEach(b => b.onclick = () => { if (b.dataset.b === "x") { sel.clear(); return draw(); } const ids = rs.filter(r => dcCan(r, b.dataset.b)).map(r => r.id); sel.clear(); dcDecide(ids, b.dataset.b, load); });
  }
  function draw() {
    const live = rows.filter(r => r.status !== "cancelled"), by = s => rows.filter(r => r.status === s);
    const stat = (k, cls, ic, lab, arr) => `<button type="button" class="dcx-stat ${cls} ${F.st === k && k ? "on" : ""}" data-k="${k}"><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">৳ ${money0(dcSum(arr))}</b><i>${arr.length}টি</i></span></button>`;
    $("#dc-kpi", v).innerHTML = stat("", "t", "wallet", bi("মোট", "Total") + (by("cancelled").length ? bi(` · ${by("cancelled").length} Cancelled বাদে`, ` · excl. ${by("cancelled").length} Cancelled`) : ""), live) + stat("approved", "a", "check", "Approved", by("approved")) + stat("pending", "p", "clock", "Pending", by("pending"));
    $$("#dc-kpi [data-k]", v).forEach(b => b.onclick = () => { F.st = F.st === b.dataset.k ? "" : b.dataset.k; draw(); });
    $("#dc-sc", v).innerHTML = [["", "সব"], ...Object.entries(DC_ST)].map(([k, l]) => `<span class="chip ${F.st === k ? "on" : ""}" data-s="${k}">${k ? `<i class="sdot ${k}"></i>` : ""}${l} <span class="cnt">${k ? by(k).length : rows.length}</span></span>`).join("");
    const acs = dcGroup(live, r => r.account); $("#dc-ac", v).innerHTML = acs.length ? `<span class="mut xs lbl">Account:</span>` + acs.map(a => `<span class="chip ${F.ac === a.k ? "on" : ""}" data-a="${esc(a.k)}"><i class="bdot" style="background:${dcBrand(a.k)}"></i>${esc(a.k)} · ${money0(a.amt)} <span class="mut">(${a.n})</span></span>`).join("") : "";
    $$("#dc-sc [data-s]", v).forEach(c => c.onclick = () => { F.st = c.dataset.s; draw(); }); $$("#dc-ac [data-a]", v).forEach(c => c.onclick = () => { F.ac = F.ac === c.dataset.a ? "" : c.dataset.a; draw(); });
    const vis = visible(); $("#dc-cnt", v).textContent = vis.length;
    const actionable = vis.filter(r => ["approved", "cancelled"].some(s => dcCan(r, s))), gm = dpGeoMap();
    list.innerHTML = vis.length ? `<div class="tw cards"><table><thead><tr><th style="width:34px">${actionable.length ? `<input type="checkbox" id="dc-all" title="সব বাছুন">` : ""}</th><th class="r">#</th><th>পার্টি</th><th>Account</th><th class="r">টাকা</th><th>অবস্থা</th><th class="r noprint">কাজ</th></tr></thead><tbody>${vis.map((r, i) => {
      const acts = [["approved", "check", "gr", "Approve (ঠিক আছে)"], ["cancelled", "xmark", "rd", "Cancel"]].filter(([s]) => dcCan(r, s)).map(([s, ic, c, t]) => `<button class="iconbtn sm cpi ${c}" data-st="${s}" data-id="${r.id}" title="${t}">${ico(ic)}</button>`).join("") + (r.status !== "pending" && dcCan(r, "pending") ? `<button class="iconbtn sm cpi vi" data-st="pending" data-id="${r.id}" title="Pending-এ ফেরত" aria-label="Pending-এ ফেরত">${ico("refresh")}</button>` : "");
      return `<tr class="dcr ${r.status}"><td>${dcCan(r, "approved") || dcCan(r, "cancelled") ? `<input type="checkbox" data-sel="${r.id}" ${sel.has(r.id) ? "checked" : ""}>` : ""}</td><td class="r mut">${i + 1}</td><td><b>${esc(r.party)}</b><div class="mut xs">${esc([r.asm || "—", dpGeoOf(gm, r).district].filter(Boolean).join(" · "))}</div></td><td class="b"><i class="bdot" style="background:${dcBrand(r.account)}"></i>${esc(r.account || "—")}</td><td class="r num b">${money0(r.amount)}</td><td><div class="dcst">${dcStDot(r)}${tallyStatus(r)}${r.decided_by ? `<div class="dcdec mut xs" title="${esc(r.decided_by + (r.decision_note ? " · " + r.decision_note : ""))}">${esc(r.decided_by)}${r.decision_note ? " · " + esc(r.decision_note) : ""}</div>` : ""}</div></td><td class="r noprint"><div class="dcacts">${acts}${tallyCorrectionBtn(r)}${dcCanEdit(r) && (!r.tallyPosting || dcEditablePosting(r, r.tallyPosting)) ? `<button class="iconbtn sm cpi am" data-ed="${r.id}" title="এডিট" aria-label="এডিট">${ico("edit")}</button>` : ""}${S.me.role === "admin" && !r.pending_sync && (!r.tallyPosting || dcTallySettled(r, r.tallyPosting)) && dcCashbankSettled(r, r.cashbankPosting) ? `<button class="iconbtn sm cpi rd" data-dl="${r.id}" title="মুছুন" aria-label="মুছুন">${ico("trash")}</button>` : ""}</div></td></tr>`;
    }).join("")}<tr class="tot"><td></td><td></td><td colspan="2">${bi("মোট (" + vis.filter(r => r.status !== "cancelled").length + "টি, Cancelled বাদে)", "Total (" + vis.filter(r => r.status !== "cancelled").length + " entries, excl. Cancelled)")}</td><td class="r num">${money0(dcSum(vis.filter(r => r.status !== "cancelled")))}</td><td colspan="2"></td></tr></tbody></table></div>` : `<div class="dcx-empty"><span class="ei">${ico("wallet")}</span><b>${rows.length ? "খোঁজার সাথে কিছু মেলেনি" : "এই তারিখে এখনো কোনো এন্ট্রি নেই"}</b><span class="mut">${rows.length ? "ফিল্টার বা সার্চ বদলে দেখুন" : "উপরের ফর্ম থেকে প্রথম কালেকশনটি যোগ করুন"}</span>${rows.length ? `<button class="btn sm" id="dc-clr">ফিল্টার মুছুন</button>` : ""}</div>`;
    labelTables(list); const cl = $("#dc-clr", list); if (cl) cl.onclick = () => { F.st = ""; F.ac = ""; F.q = ""; $("#dc-q", v).value = ""; draw(); };
    $$("[data-sel]", list).forEach(x => x.onchange = () => { x.checked ? sel.add(x.dataset.sel) : sel.delete(x.dataset.sel); selbar(); });
    const all = $("#dc-all", list); if (all) all.onchange = () => { actionable.forEach(r => all.checked ? sel.add(r.id) : sel.delete(r.id)); $$("[data-sel]", list).forEach(x => x.checked = all.checked); selbar(); };
    $$("[data-st]", list).forEach(b => b.onclick = () => dcDecide([b.dataset.id], b.dataset.st, load));
    $$("[data-tally-correction]", list).forEach(button => {
      button.onclick = async () => {
        button.disabled = true;
        try { await dcCorrectionModal(button.dataset.tallyCorrection, load); } finally { button.disabled = false; }
      };
    });
    $$("[data-tally-complete]", list).forEach(button => {
      button.onclick = async () => {
        if (!ask(bi("আপনি কি Tally-তে এই voucher-এর ব্যবস্থা সম্পন্ন করেছেন?", "Have you completed the manual action for this voucher in Tally?"))) return;
        button.disabled = true;
        try {
          await API.dcolCompleteTallyCancel(button.dataset.tallyComplete);
          await load();
        } catch (e) {
          toast(dcErr(e));
        } finally {
          button.disabled = false;
        }
      };
    });
    $$("[data-cb-complete]", list).forEach(button => {
      button.onclick = async () => {
        if (!ask(bi("আপনি কি Tally-র Nabiad-Cash & Bank-এ এই voucher-এর ব্যবস্থা সম্পন্ন করেছেন?", "Have you completed the manual action for this voucher in Nabiad-Cash & Bank in Tally?"))) return;
        button.disabled = true;
        try {
          await API.dcolCompleteCashbank(button.dataset.cbComplete);
          await load();
        } catch (e) {
          toast(dcErr(e));
        } finally {
          button.disabled = false;
        }
      };
    });
    $$("[data-ed]", list).forEach(b => b.onclick = async () => { const r = rows.find(x => x.id === b.dataset.ed);
      // A posted collection may be edited; the Admin then authorizes the Tally update. Fail closed if the check fails.
      const blocked = await dcPostingBlocks(r); if (blocked) { if (blocked !== true) { r.tallyPosting = blocked; draw(); } return; }
      dcEditModal(r, load); });
    $$("[data-dl]", list).forEach(b => b.onclick = async () => { const r = rows.find(x => x.id === b.dataset.dl);
      // A collection sent to Tally must stay in Nabiad: cancel it instead, so the manual Tally step stays visible. Fail closed if the check fails.
      if (!r.pending_sync && API.dcolPostingStatus) { let st; try { st = await API.dcolPostingStatus([r.id]); } catch (e) { return toast(bi("Tally posting অবস্থা যাচাই করা যায়নি, তাই মুছে ফেলা বন্ধ। পরে আবার চেষ্টা করুন।", "Could not check the Tally posting status, so delete is blocked. Try again later."), "err"); }
        if (st.length && !dcTallySettled(r, st[0])) { r.tallyPosting = st[0]; draw(); return toast(bi("এই collection-এর Tally voucher এখনও চালু আছে, তাই মুছে ফেলা যাবে না। আগে বাতিল (Cancel) করুন। Tally-তে voucher বাতিল হলে বা হাতে ব্যবস্থা সম্পন্ন হলে মুছতে পারবেন।", "This collection still has an active Tally voucher, so it cannot be deleted. Cancel it first. You can delete it once the Tally voucher is cancelled or the manual action is complete."), "err"); }
        if (API.dcolCashbankStatus) { let cb; try { cb = await API.dcolCashbankStatus([r.id]); } catch (e) { return toast(bi("Cash & Bank posting অবস্থা যাচাই করা যায়নি, তাই মুছে ফেলা বন্ধ। পরে আবার চেষ্টা করুন।", "Could not check the Cash & Bank posting status, so delete is blocked. Try again later."), "err"); }
          if (cb.length && !dcCashbankSettled(r, cb[0])) { r.cashbankPosting = cb[0]; draw(); return toast(bi("এই collection-এর Cash & Bank voucher এখনও চালু আছে, তাই মুছে ফেলা যাবে না। আগে Cancel করুন।", "This collection still has an active Cash & Bank voucher, so it cannot be deleted. Cancel it first."), "err"); } } }
      if (!ask(bi(`"${r.party}" — ৳ ${money0(r.amount)} মুছে ফেলবেন?`, `Delete "${r.party}" — ৳ ${money0(r.amount)}?`))) return; try { await API.dcolDelete(r.id); dropCache("dcol"); toast("✔ মুছে ফেলা হয়েছে"); load(); } catch (e) { toast(dcErr(e), "err"); } });
    selbar(); qa(); week();
  }
  $("#dc-q", v).oninput = e => { F.q = e.target.value; draw(); };
  $("#dc-wk", v).onclick = e => { const b = e.target.closest("[data-wd]"); if (!b || b.dataset.wd === date) return; $("#dc-d", v).value = b.dataset.wd; load(); };
  const onSlash = e => { if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.querySelector(".mback")) { e.preventDefault(); $("#dc-q", v)?.focus(); } };
  document.addEventListener("keydown", onSlash);
  $("#dc-register", v).onclick = () => dcRegisterModal(rows, date);
  bindDateNav(v, "dc", load);
  window.__dcolRefresh = () => { if (CUR === "dcol" && !busy) load(); };
  await load(); if (innerWidth > 800 && moduleCan("collection", "entry")) pIn.focus();
  return () => { window.__dcolRefresh = null; document.removeEventListener("keydown", onSlash); };
}

/* ---------- Collection register: View / Export (Excel · PDF · Image · Print) ---------- */
const dcRegName = date => `Collection_Register_${dmy(date)}`;
/* Deposited accounts grouped by bank: [{bank, n, amt, accs:[{k, label, n, amt}]}] — label is "CODE (ACCOUNT HOLDER)" */
function dcBankGroups(rows, extra = []) {
  const am = accMap(), banks = new Map(), seen = new Set(rows.map(r => r.account));
  for (const r of [...rows, ...extra.filter(c => c && !seen.has(c)).map(c => ({ account: c, amount: 0, _z: 1 }))]) {
    const code = r.account || "", a = am[code] || {};
    const bank = String(a.bank || BANKS.find(b => b.split("|")[1] === code.split("-")[0].toUpperCase())?.split("|")[0] || code.split("-")[0] || "—").replace(/-/g, " ").replace(/\s+PLC$/i, "").toUpperCase();
    const g = banks.get(bank) || { bank, n: 0, amt: 0, accs: new Map() };
    const holder = String(a.holder || "").trim().toUpperCase(), label = code ? (holder ? `${code} (${holder})` : code) : "—";
    const x = g.accs.get(label) || { k: label, label, n: 0, amt: 0 };
    if (!r._z) { x.n++; g.n++; } x.amt += r.amount; g.amt += r.amount; g.accs.set(label, x); banks.set(bank, g);
  }
  return [...banks.values()].map(g => ({ ...g, accs: [...g.accs.values()].sort((a, b) => b.amt - a.amt) })).sort((a, b) => b.amt - a.amt);
}
function dcRegisterSheet(rows, date) {
  const gm = dpGeoMap(), live = rows.filter(r => r.status !== "cancelled"), by = k => rows.filter(r => r.status === k);
  const kpi = repKpi([[bi("মোট", "Total"), "৳ " + money0(dcSum(live)) + ` · ${live.length}`, "t"], ["Approved", "৳ " + money0(dcSum(by("approved"))) + ` · ${by("approved").length}`, "a"], ["Pending", "৳ " + money0(dcSum(by("pending"))) + ` · ${by("pending").length}`, "p"]]);
  const body = rows.length ? rows.map((r, i) => `<tr class="${r.status}"><td class="n">${i + 1}</td><td><b>${esc(r.party)}</b><div class="mut xs">${esc([r.asm || "—", dpGeoOf(gm, r).district].filter(Boolean).join(" · "))}</div></td><td class="cd"><i class="bdot" style="background:${dcBrand(r.account)}"></i>${esc(r.account || "—")}</td><td class="r num"><b>${money0(r.amount)}</b></td><td>${DC_ST[r.status] || esc(r.status)}</td></tr>`).join("") : `<tr><td colspan="5" class="z" style="text-align:center">${bi("এই তারিখে কোনো এন্ট্রি নেই", "No entries on this date")}</td></tr>`;
  const tot = `<tr class="tot"><td></td><td colspan="2">${bi(`মোট (${live.length}টি, Cancelled বাদে)`, `Total (${live.length} entries, excl. Cancelled)`)}</td><td class="r num">${money0(dcSum(live))}</td><td></td></tr>`;
  const bankRows = dcBankGroups(live), asmRows = dcGroup(live, r => r.asm || "(No ASM)");
  const aside = live.length ? `<aside class="dc-reg-aside">
    <div class="dcs-box"><div class="dcs-t">${bi("জমার Account (ব্যাংক অনুযায়ী)", "Deposited Account")}</div><table class="rep-t dc-reg-bank"><thead><tr><th>Bank</th><th class="r">Amount</th></tr></thead><tbody>${bankRows.map(g => `<tr class="bk"><td>${esc(g.bank)}</td><td class="r num">${money0(g.amt)}</td></tr>${g.accs.map(a => `<tr class="ac"><td><i class="bdot" style="background:${dcBrand(a.k.split(" (")[0])}"></i>${esc(a.label)}${a.n > 1 ? ` <span class="mut xs">× ${a.n}</span>` : ""}</td><td class="r num">${money0(a.amt)}</td></tr>`).join("")}`).join("")}<tr class="tot"><td>TOTAL</td><td class="r num">${money0(dcSum(live))}</td></tr></tbody></table></div>
    <div class="dcs-box"><div class="dcs-t">Per Salesman / ASM</div><table class="rep-t dc-reg-asm"><thead><tr><th>Salesman / ASM</th><th class="r">Entry</th><th class="r">Amount</th></tr></thead><tbody>${asmRows.map(x => `<tr><td class="ho">${esc(x.k)}</td><td class="r num">${x.n}</td><td class="r num">${money0(x.amt)}</td></tr>`).join("")}<tr class="tot"><td>TOTAL</td><td class="r num">${live.length}</td><td class="r num">${money0(dcSum(live))}</td></tr></tbody></table></div>
  </aside>` : "";
  return `<div class="rep dc-register">${dcHead(LANG === "en" ? "Daily Collection Register" : "Daily Collection Register · দৈনিক কালেকশন রেজিস্টার", date, date, "NABIAD DISTRIBUTION LTD")}${kpi}
   <div class="dcs-one dc-reg-grid"><div class="dcs-box dc-reg-main"><table class="rep-t dc-reg-table"><thead><tr><th class="r">#</th><th>${bi("পার্টি", "Party")}</th><th>Account</th><th class="r">${bi("টাকা", "Amount")}</th><th>${bi("অবস্থা", "Status")}</th></tr></thead><tbody>${body}${rows.length ? tot : ""}</tbody></table></div>${aside}</div>
   <div class="rep-ft cb-reg-foot"><span>${bi("কালেকশন", "Collection")}</span><span>${bi("তারিখ", "Date")}: <b>${dmy(date)}</b> | ${bi("পৃষ্ঠা নং", "Page No.")}: <b class="cb-pg">1</b></span><span>NABIAD Smart Finance Suite</span></div></div>`;
}
async function dcRegisterExcel(rows, date) {
  await loadScript("vendor/xlsx.min.js"); const gm = dpGeoMap(), live = rows.filter(r => r.status !== "cancelled");
  const cells = [["Daily Collection Register", date], [], ["#", "Party", "ASM", "District", "Account", "Amount", "Status"],
    ...rows.map((r, i) => [i + 1, r.party, r.asm || "", dpGeoOf(gm, r).district || "", r.account || "", Number(r.amount) || 0, DC_ST[r.status] || r.status]),
    [], ["", "Total (excl. Cancelled)", "", "", "", dcSum(live), `${live.length} entries`],
    [], ["Deposited Account"], ["Bank / Account", "", "", "", "", "Amount"],
    ...dcBankGroups(live).flatMap(g => [[g.bank, "", "", "", "", g.amt], ...g.accs.map(a => ["   • " + a.label, "", "", "", "", a.amt])]),
    [], ["Per Salesman / ASM"], ["Salesman / ASM", "", "", "", "", "Amount", "Entry"],
    ...dcGroup(live, r => r.asm || "(No ASM)").map(x => [x.k, "", "", "", "", x.amt, x.n])];
  const ws = XLSX.utils.aoa_to_sheet(cells);
  for (let r = 3; r < rows.length + 3; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 5 })]; if (c?.t === "n") c.z = "#,##0"; }
  const tc = ws[XLSX.utils.encode_cell({ r: rows.length + 4, c: 5 })]; if (tc) tc.z = "#,##0";
  ws["!cols"] = [6, 38, 24, 16, 16, 14, 12, 34].map(wch => ({ wch }));
  for (let r = rows.length + 5; r < cells.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 5 })]; if (c?.t === "n") c.z = "#,##0"; }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Collection");
  return new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function dcRegisterVisual(el, format) {
  await document.fonts?.ready;
  const stage = document.createElement("div"), paper = el.cloneNode(true);
  stage.className = "cb-export-stage"; stage.setAttribute("aria-hidden", "true"); stage.append(paper); document.body.append(stage);
  try {
    const blobOf = (cv, type) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error("render failed")), type, 0.92));
    if (format === "png") return blobOf(await dcCanvas(paper), "image/png");
    const pages = []; let pageNo = 0;
    const capture = async () => { const pg = $(".cb-pg", paper); if (pg) pg.textContent = String(++pageNo); const cv = await dcCanvas(paper); pages.push({ bytes: new Uint8Array(await (await blobOf(cv, "image/jpeg")).arrayBuffer()), width: cv.width, height: cv.height }); };
    const fits = () => { const { width, height } = paper.getBoundingClientRect(); return height <= width * 802 / (555 * 0.90); };
    const body = $(".dc-reg-table", paper).tBodies[0], all = [...body.rows], tot = all.find(r => r.classList.contains("tot")), rows = all.filter(r => r !== tot);
    if (fits()) { await capture(); return cbRegisterPdf(pages); }
    body.replaceChildren(); let n = 0;
    for (const row of rows) { body.append(row); if (n && !fits()) { row.remove(); await capture(); body.replaceChildren(row); n = 1; } else n++; }
    if (tot) { body.append(tot); if (n && !fits()) { tot.remove(); await capture(); body.replaceChildren(tot); } }
    await capture();
    return cbRegisterPdf(pages);
  } finally { stage.remove(); }
}
/* An approved collection that is posted in Tally may be edited: the Admin then reviews the before/after and
   authorizes the Bridge to update the same voucher. Anything else in Tally posting (queued, being verified,
   an update in progress or stopped, cancelled) stays locked. */
const DC_EDITABLE_POSTING = ["posted", "correction_needed", "correction_queued"];
const dcEditablePosting = (r, st) => r.status === "approved" && !!st && DC_EDITABLE_POSTING.includes(st.posting_status);

/* Returns { st } when the edit may go ahead (st = the posting row, or null when not in Tally posting), or
   { blocked } with the posting row when it is locked, or true when the status cannot be checked (after telling the user). */
async function dcPostingCheck(r) {
  if (!r || r.pending_sync || !API.dcolPostingStatus) return { st: null };
  let st;
  try { st = await API.dcolPostingStatus([r.id]); } catch (e) { toast(bi("Tally posting অবস্থা যাচাই করা যায়নি, তাই এডিট বন্ধ। পরে আবার চেষ্টা করুন।", "Could not check the Tally posting status, so editing is blocked. Try again later."), "err"); return { blocked: true }; }
  if (!st || !st.length) return { st: null };
  if (dcEditablePosting(r, st[0])) return { st: st[0] };
  toast(["correction_pending", "correction_review"].includes(st[0].posting_status)
    ? bi("এই collection-এর Tally update চলছে বা থেমে আছে। আগে Tally-তে voucher দেখে নিন, তারপর এডিট করুন।", "A Tally update for this collection is in progress or stopped. Check the voucher in Tally before editing.")
    : bi("এই collection এখন Tally posting-এ আছে (পাঠানো, যাচাই বা বাতিলের অপেক্ষায়), তাই এখন এডিট করা যাবে না।", "This collection is in Tally posting right now (queued, verifying or cancelled), so it cannot be edited."), "err");
  return { blocked: st[0] };
}
async function dcPostingBlocks(r) { const c = await dcPostingCheck(r); return c.blocked || null; }

/* Before/after review of an edited posted collection; the Admin authorizes the Bridge to update Tally. */
async function dcCorrectionModal(id, after) {
  let preview;
  try { preview = await API.dcolCorrectionPreview(id); } catch (e) { return toast(dcErr(e), "err"); }
  if (!preview) { toast(bi("Tally-তে update করার মতো কোনো পরিবর্তন নেই।", "There is no change to update in Tally.")); return after && after(); }
  const money = v => v == null ? "—" : "৳ " + money0(v);
  const fields = [
    [bi("তারিখ", "Date"), preview.before.date, preview.after.date],
    [bi("পার্টি", "Party"), preview.before_party || preview.before.party_id, preview.after_party || preview.after.party_id],
    [bi("অ্যাকাউন্ট", "Account"), preview.before.account, preview.after.account],
    [bi("টাকা", "Amount"), money(preview.before.amount), money(preview.after.amount)],
  ];
  modal(`<h2>${bi("Tally update যাচাই", "Review Tally update")} · #${esc(preview.voucher_number)}</h2>
    <p class="mut xs">${bi("অনুমতি দিলে Bridge Tally-র একই Journal-এ এই পরিবর্তন করবে এবং Tally থেকে আবার পড়ে মিলিয়ে নেবে।", "If you authorize it, the Bridge changes the same Journal in Tally and reads it back to confirm.")}</p>
    <table class="dccor"><thead><tr><th></th><th>${bi("Tally-তে এখন", "In Tally now")}</th><th>${bi("নতুন", "New")}</th></tr></thead>
    <tbody>${fields.map(([label, before, now]) => `<tr class="${String(before ?? "") === String(now ?? "") ? "" : "chg"}"><th>${esc(label)}</th><td>${esc(before ?? "—")}</td><td>${esc(now ?? "—")}</td></tr>`).join("")}</tbody></table>
    <div class="hint rd" data-approval-error></div>
    <div class="row" style="margin-top:14px"><button type="button" class="btn pri" data-approve-correction>${bi("Tally update-এর অনুমতি দিন", "Authorize Tally update")}</button><button type="button" class="btn" data-later>${bi("পরে", "Later")}</button></div>`,
  (root, close) => {
    const approve = $("[data-approve-correction]", root);
    $("[data-later]", root).onclick = () => { close(); after && after(); };
    approve.onclick = async () => {
      if (approve.disabled) return; approve.disabled = true;
      try {
        await API.dcolApproveCorrection(id, preview);
        close();
        toast(bi("অনুমতি সংরক্ষিত। Bridge Tally voucher update করবে।", "Approved. The Bridge will update the Tally voucher."));
        after && after();
      } catch (e) {
        $("[data-approval-error]", root).textContent = dcErr(e);
      } finally {
        approve.disabled = false;
      }
    };
  });
}

/* A cancelled collection whose Tally voucher is no longer active (cancelled in Tally, or the manual Tally
   action marked complete) may be deleted by the Admin; the posting record stays as the audit trail. */
const dcTallySettled = (r, st) => r.status === "cancelled" && !!st && (st.posting_status === "tally_cancelled" || st.posting_status === "manual_complete");
/* No Cash & Bank voucher, or it is no longer active. */
const dcCashbankSettled = (r, st) => !st || (r.status === "cancelled" && ["tally_cancelled", "manual_complete"].includes(st.posting_status));

function dcEditModal(r, after) {
  modal(`<h2>কালেকশন এডিট</h2><div class="fgrid">
   <div class="s2"><label class="f">তারিখ</label><input class="in" type="date" id="de-d" value="${r.date}"></div>
   <div class="s2"><label class="f">টাকা</label><input class="in num" id="de-m" inputmode="decimal" value="${r.amount}"></div>
   <div class="s4"><label class="f">পার্টি</label><input class="in" id="de-p" list="de-dl-p" autocomplete="off" value="${esc(r.party)}"></div>
   <div class="s2"><label class="f">ASM</label><input class="in" id="de-a" list="de-dl-a" autocomplete="off" value="${esc(r.asm)}"></div>
   <div class="s2"><label class="f">Account</label><input class="in" id="de-c" list="de-dl-c" autocomplete="off" value="${esc(r.account)}"></div>
  </div>${datalist("de-dl-p", (DPARTY || []).map(p => p.name))}${datalist("de-dl-a", dcAsms())}${datalist("de-dl-c", dcAccounts())}<div class="hint rd" id="de-err"></div>
  <div class="row" style="margin-top:14px"><button class="btn pri" id="de-ok">${ico("save")} সেভ</button><button class="btn" id="de-x">বন্ধ</button></div>`, (root, close) => {
    const err = m => $("#de-err", root).textContent = m || "";
    $("#de-x", root).onclick = close;
    $("#de-ok", root).onclick = async () => {
      const amount = evalAmt($("#de-m", root).value), party = $("#de-p", root).value.trim(), date = $("#de-d", root).value;
      const account = $("#de-c", root).value.trim(); if (!account) return err(bi("অ্যাকাউন্ট দিন", "Enter an account")); if (!date) return err(bi("তারিখ দিন", "Enter a date")); if (!party) return err("পার্টির নাম দিন"); if (!Number.isFinite(amount) || amount <= 0) return err("টাকার অংক ঠিক নেই");
      const m = (DPARTY || []).find(p => norm(p.name) === norm(party));
      const patch = { date, party: m ? m.name : party, party_id: m ? m.id : (party === r.party ? r.party_id : null), asm: $("#de-a", root).value.trim(), account, amount };
      const save = $("#de-ok", root); if (save.disabled) return; save.disabled = true;
      err("");
      try {
        const check = await dcPostingCheck(r); if (check.blocked) { close(); after && after(r); return; }
        // Tally needs a party with a ledger: a posted collection must keep a party from the list.
        if (check.st && !patch.party_id) return err(bi("Tally-তে পোস্ট হওয়া collection-এ তালিকা থেকে পার্টি বেছে নিন।", "For a collection posted in Tally, choose a party from the list."));
        await API.dcolUpdate(r.id, patch); dropCache("dcol"); close(); toast("✔ সেভ হয়েছে");
        // A posted collection: show the before/after so the Admin can authorize the Tally update now.
        if (check.st && S.me.role === "admin") await dcCorrectionModal(r.id, () => after && after({ ...r, ...patch }));
        else after && after({ ...r, ...patch });
      } catch (e) { err(dcErr(e)); } finally { save.disabled = false; }
    };
  });
}

function dcRegisterModal(rows, date) {
  const name = dcRegName(date), closeLabel = bi("বন্ধ", "Close"), title = bi("কালেকশন রেজিস্টার", "Collection Register");
  const formats = [["xlsx", "table", "Excel"], ["pdf", "list", "PDF"], ["png", "img", bi("ছবি", "Image")]];
  modal(`<h2 aria-label="${title}"><span>${title}</span><button type="button" class="cb-register-close" data-register-close aria-label="${closeLabel}" title="${closeLabel}">${ico("x")}</button></h2>
    <div class="modal-body cb-register-preview">${dcRegisterSheet(rows, date)}</div>
    <div class="modal-actions cb-register-actions">
      ${formats.map(([f, ic, l]) => `<button type="button" class="btn cb-action" data-register-format="${f}">${ico(ic)}<span>${l}</span></button>`).join("")}
      <button type="button" class="btn cb-action" data-register-print>${ico("print")}<span>${bi("প্রিন্ট", "Print")}</span></button>
      <button type="button" class="btn cb-action" data-register-share hidden>${ico("share")}<span>${bi("ফাইল শেয়ার", "Share file")}</span></button>
      <span class="mut sm" data-register-status role="status"></span>
    </div>`, (root, close) => {
    root.querySelector(".modal").classList.add("cb-register-dialog");
    let file = null, loading = false;
    const exports = $$("[data-register-format], [data-register-print]", root), share = $("[data-register-share]", root), status = $("[data-register-status]", root);
    $("[data-register-close]", root).onclick = close;
    $("[data-register-print]", root).onclick = () => printSheet(dcRegisterSheet(rows, date), name, { left: bi("কালেকশন", "Collection"), center: `${bi("তারিখ", "Date")}: ${dmy(date)}  |  ${bi("পৃষ্ঠা নং", "Page No.")}: `, right: "NABIAD Smart Finance Suite" });
    share.onclick = async () => { try { if (file) await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== "AbortError") toast(e.message, "err"); } };
    $$("[data-register-format]", root).forEach(btn => btn.onclick = async () => {
      if (loading) return; loading = true; exports.forEach(c => { c.disabled = true; }); share.hidden = true; file = null;
      status.textContent = bi("ফাইল তৈরি হচ্ছে…", "Preparing file…");
      try {
        const f = btn.dataset.registerFormat, blob = await (f === "xlsx" ? dcRegisterExcel(rows, date) : dcRegisterVisual($(".dc-register", root), f));
        if (!btn.isConnected) return;
        file = new File([blob], name + "." + f, { type: blob.type }); dlBlob(file, file.name);
        share.hidden = !navigator.canShare?.({ files: [file] }); status.textContent = file.name;
      } catch (e) { status.textContent = e.message; }
      finally { loading = false; exports.forEach(c => { c.disabled = false; }); }
    });
  });
}


/* ---------- Collection insights (v6.159): previous period + clickable insight strip (screen only) ---------- */
const dcPrevRange = (f, t) => {
  const mEnd = d => { const x = new Date(d.slice(0, 7) + "-01T00:00:00"); x.setMonth(x.getMonth() + 1); x.setDate(0); return iso(x); };
  if (f.endsWith("-01") && t === mEnd(f)) { const x = new Date(f + "T00:00:00"); x.setMonth(x.getMonth() - 1); const pf = iso(x); return [pf, mEnd(pf)]; }
  const n = Math.round((new Date(t + "T00:00:00") - new Date(f + "T00:00:00")) / 864e5) + 1, pt = addDays(f, -1); return [addDays(pt, -(n - 1)), pt];
};
/* bar labels in the 7-day strip: 3.7L, 55K, 1.2Cr */
const dcShortAmt = n => n >= 1e7 ? +(n / 1e7).toFixed(1) + "Cr" : n >= 1e5 ? +(n / 1e5).toFixed(1) + "L" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(Math.round(n));
const dcLakh = n => n >= 1e7 ? (n / 1e7).toFixed(2) + bi(" কোটি", " Cr") : n >= 1e5 ? (n / 1e5).toFixed(2) + bi(" লাখ", " L") : money0(n);
const dcVcard = (title, sub, body) => `<section class="ir-vc card"><div class="iv-section-head"><div><h3>${title}</h3>${sub ? `<p class="mut sm">${sub}</p>` : ""}</div></div>${body}</section>`;
const dcHbars = (arr, attr, cur, color) => { const mx = Math.max(1, ...arr.map(x => x.amt)); return `<ul class="ir-hb">${arr.map(x => `<li><button type="button" ${attr && x.k !== "—" ? `${attr}="${esc(x.k)}"` : "data-none"} class="${cur === x.k ? "on" : ""}" title="${esc(x.k)} · ${x.n} · ৳ ${money0(x.amt)}"><span class="ir-hl">${color ? `<i class="bdot" style="background:${color(x.k)}"></i>` : ""}${esc(x.k)}</span><i><s style="width:${(x.amt / mx * 100).toFixed(1)}%"></s></i><b class="num">${dcLakh(x.amt)}</b></button></li>`).join("")}</ul>`; };
function dcViz(rows, prev, f, t, o = {}) {
  if (!rows.length) return "";
  const tot = dcSum(rows), pt = dcSum(prev || []), d = pt ? (tot - pt) / pt * 100 : null, big = rows.reduce((a, r) => r.amount > a.amount ? r : a, rows[0]);
  const [pf, pe] = dcPrevRange(f, t), days = f !== t ? dcGroup(rows, r => r.date).sort((a, b) => a.k.localeCompare(b.k)) : [], mxD = Math.max(1, ...days.map(x => x.amt));
  const cmp = dcVcard(bi("এই সময়ের মোট", "Total this period"), prev ? `${bi("আগের সময়", "Previous")}: ${dcRangeLabel(pf, pe)}` : "", `<div class="dcv-big"><b class="num">৳ ${money0(tot)}</b>${d === null ? (prev ? `<span class="dcv-d mut">${bi("আগের সময়ে কিছু নেই", "Nothing in the previous period")}</span>` : "") : `<span class="dcv-d ${d >= 0 ? "up" : "dn"}">${d >= 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1)}%</span>`}</div>${prev ? `<p class="mut sm">${bi("আগের সময়ে", "Previous period")} ৳ ${money0(pt)} · ${prev.length} ${bi("টি", "entries")}</p>` : ""}<div class="ir-mini"><span><small class="mut">${bi("এন্ট্রি", "Entries")}</small><b class="num">${rows.length}</b></span><span><small class="mut">${bi("গড়/এন্ট্রি", "Avg / entry")}</small><b class="num">${dcLakh(tot / rows.length)}</b></span><span title="${esc(big.party)}"><small class="mut">${bi("সবচেয়ে বড়", "Largest")}</small><b class="num">${dcLakh(big.amount)}</b></span></div><p class="mut xs dcv-big-p">${bi("সবচেয়ে বড় এন্ট্রি", "Largest entry")}: ${esc(big.party)} · ${dcShort(big.date)}</p>`);
  const trend = days.length > 1 ? dcVcard(bi("দিন অনুযায়ী কালেকশন", "Collection per day"), o.click ? bi("কলামে ক্লিক করলে সেই দিনটা আলাদা দেখাবে", "Click a column to show only that day") : `${days.length} ${bi("দিন", "days")}`, `<div class="ir-cols dcv-cols" style="--n:${days.length}">${days.map(x => `<button type="button" ${o.click ? `data-day="${x.k}"` : ""} class="${o.day === x.k ? "on" : ""}" title="${dmy(x.k)} · ${x.n} · ৳ ${money0(x.amt)}" style="--h:${(x.amt / mxD * 100).toFixed(1)}%"></button>`).join("")}</div><div class="iv-bx"><span>${dcShort(days[0].k)}</span><span>${bi("সেরা দিন", "Best day")}: ${dcShort(days.reduce((a, x) => x.amt > a.amt ? x : a).k)}</span><span>${dcShort(days.at(-1).k)}</span></div>`) : "";
  const acc = dcVcard(bi("শীর্ষ Account", "Top accounts"), o.click ? bi("ক্লিক করলে সেই Account বাছাই হবে", "Click to filter by account") : "", dcHbars(dcGroup(rows, r => r.account || "—").slice(0, 6), o.click ? "data-ac" : "", o.ac, dcBrand));
  const asm = dcVcard(bi("শীর্ষ ASM", "Top ASM"), o.click ? bi("ক্লিক করলে সেই ASM বাছাই হবে", "Click to filter by ASM") : "", dcHbars(dcGroup(rows, r => r.asm || "—").slice(0, 6), o.click ? "data-asm" : "", o.asm));
  const pty = dcVcard(bi("শীর্ষ পার্টি", "Top parties"), o.click ? bi("ক্লিক করলে সেই পার্টি খুঁজবে", "Click to search that party") : "", dcHbars(dcGroup(rows, r => r.party).slice(0, 6), o.click ? "data-pq" : "", o.q));
  return cmp + trend + acc + asm + pty;
}

/* ---------- period bar shared by Summary and Report ---------- */
const dcPeriodBar = pbBar;
const dcEmptyPeriod = msg => `<div class="dcx-empty big"><span class="ei">${ico("chart")}</span><b>${msg}</b><span class="mut">${LANG === "en" ? "Try another period" : "অন্য সময় বেছে দেখুন"}</span><div class="chips" style="justify-content:center">${PB_M().filter(x => x[0] !== "day" && x[0] !== "week").map(([k, l]) => `<span class="chip" data-qp="${k}">${l}</span>`).join("")}</div></div>`;
const dcRange = pbRange, dcBindPeriod = pbBind;
const dcRangeLabel = (f, t) => f === t ? new Date(f + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : `${dmy(f)} → ${dmy(t)}`;
const dcStatLabel = s => ({ approved: "Approved", pending: "Pending", cancelled: "Cancelled", live: bi("All (Cancelled বাদে)", "All (excl. Cancelled)") }[s]);
const dcStatPass = (r, s) => s === "live" ? r.status !== "cancelled" : r.status === s;
const dcStatOpts = cur => ["approved", "pending", "live", "cancelled"].map(s => `<option value="${s}" ${s === cur ? "selected" : ""}>${dcStatLabel(s)}</option>`).join("");
async function dcCanvas(el) { await loadScript("vendor/html2canvas.min.js"); const z = el.style.zoom; el.style.zoom = ""; try { return await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", width: el.offsetWidth, windowWidth: 1200 }); } finally { el.style.zoom = z; } }
async function dcPng(el, name) { if (!el) return toast("ডাটা নেই", "err"); const cv = await dcCanvas(el); const a = document.createElement("a"); a.download = name + ".png"; a.href = cv.toDataURL("image/png"); a.click(); }
async function dcShare(el, name, text) {
  if (!el) return toast("ডাটা নেই", "err"); const cv = await dcCanvas(el), blob = await new Promise(r => cv.toBlob(r, "image/png")), file = new File([blob], name + ".png", { type: "image/png" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name, text }); else await navigator.share({ title: name, text }); } catch (e) { if (e.name !== "AbortError") toast("শেয়ার করা যায়নি: " + e.message, "err"); }
}
function dcPdf(el, name) { if (!el) return toast("ডাটা নেই", "err"); document.body.classList.add("print-rep"); const t = document.title; document.title = name; window.print(); document.title = t; setTimeout(() => document.body.classList.remove("print-rep"), 500); }
function dcFit(v, id) { const el = $("#" + id, v); if (!el) return; el.style.zoom = ""; const w = el.parentElement.clientWidth - 8; if (w < 794) el.style.zoom = (w / 794).toFixed(3); }
const dcHead = (title, f, t, org = "NABIAD GROUP") => { if (LANG === "en" && title.includes(" · ")) title = title.split(" · ").filter((p, i) => i === 0 || !/[\u0980-\u09FF]/.test(p)).join(" · "); const one = f === t, d = new Date(f + "T00:00:00"); return `<div class="rep-hd"><div class="lg"><img src="assets/icons/icon-192.png" alt=""></div><div class="tt"><b>${org}</b><span>${title}</span></div><div class="dt"><b>${esc(dcRangeLabel(f, t))}</b><span>${one ? d.toLocaleDateString("en-GB", { weekday: "long" }) : ""}</span></div></div>`; };
const dcFoot = (extra = "") => `<div class="rep-ft"><span>Generated ${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}${extra} · by ${esc(S.me.name)}</span><span>NABIAD Smart Finance Suite</span></div>`;

/* ---------- A4 standard sheet helpers (shared by every report) ---------- */
/* print any A4 sheet html directly (used where the page itself is not a sheet) */
function printSheet(html, name, foot) {
  const w = document.createElement("div"); w.className = "rep-wrap printonly"; w.innerHTML = `<div class="rep-scroll">${html}</div>`;
  document.body.appendChild(w); document.body.classList.add("print-sheet"); const t = document.title; document.title = name;
  let st = null;
  if (foot) { /* per-page footer via @page margin boxes: Cash Book | Date + Page No. | brand */
    const q = s => `"${String(s).replace(/[\\"]/g, "").replace(/\s+/g, " ")}"`;
    st = document.createElement("style");
    st.textContent = `@page{margin:8mm 8mm 16mm;@bottom-left{content:${q(foot.left)};font:600 9px sans-serif;color:#6b7280}@bottom-center{content:${q(foot.center)} counter(page) " / " counter(pages);font:600 9px sans-serif;color:#374151}@bottom-right{content:${q(foot.right)};font:600 9px sans-serif;color:#6b7280}}.print-sheet .cb-reg-foot{display:none!important}`;
    document.head.appendChild(st);
  }
  const done = () => { window.removeEventListener("afterprint", done); w.remove(); st?.remove(); document.body.classList.remove("print-sheet"); document.title = t; };
  window.addEventListener("afterprint", done); window.print();
}
const repKpi = a => `<div class="rep-kpi" style="grid-template-columns:repeat(${a.length},1fr)">${a.map(([l, v, c]) => `<div class="${c || ""}"><span>${l}</span><b>${v}</b></div>`).join("")}</div>`;
const repTwo = (...b) => `<div class="dcs-two">${b.join("")}</div>`;
const repOne = b => `<div class="dcs-one">${b}</div>`;
const repBox = (title, cols, body, foot) => `<div class="dcs-box"><div class="dcs-t">${title}</div><table class="rep-t"><thead><tr>${cols.map((c, i) => `<th class="${i && !c.startsWith("~") ? "r" : ""}">${c.replace(/^~/, "")}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="z" style="text-align:center">কিছু নেই</td></tr>`}${foot || ""}</tbody></table></div>`;
const repSheet = (id, title, f, t, kpi, body, note) => `<div class="rep" id="${id}">${dcHead(title, f, t)}${kpi}${note ? `<div class="dcs-note">${note}</div>` : ""}${body}${dcFoot()}</div>`;
function repLine(series, h = 84) {
  const W = 720, all = series.flatMap(x => x.v); if (!all.length) return `<div class="mut sm">—</div>`;
  const mx = Math.max(...all), mn0 = Math.min(...all), mn = mn0 - (mx - mn0) * 0.08, rg = (mx - mn) || 1, n = Math.max(...series.map(x => x.v.length));
  const pts = vals => vals.map((x, i) => `${(i / Math.max(1, n - 1) * W).toFixed(1)},${(h - 6 - (x - mn) / rg * (h - 14)).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" style="width:100%;height:${h}px;display:block;background:#fafbff;border:1px solid #eef0f4;border-radius:6px"><line x1="0" x2="${W}" y1="${h - 6}" y2="${h - 6}" stroke="#e5e7eb"/>${series.map(x => `<polyline fill="none" stroke="${x.c}" stroke-width="2" vector-effect="non-scaling-stroke" points="${pts(x.v)}"/>`).join("")}</svg>
   <div class="rep-lg">${series.map(x => `<span><i style="background:${x.c}"></i>${x.n}</span>`).join("")}<span class="mut">max ${money0(mx)} · ${n} days</span></div>`;
}
/* one binder for Screenshot / PDF / Share on a report page: ids are <p>-png, <p>-pdf, <p>-sh */
function repBind(v, p, sheetId, name, text) {
  const el = () => $("#" + sheetId, v);
  $("#" + p + "-png", v) && ($("#" + p + "-png", v).onclick = () => dcPng(el(), name()));
  $("#" + p + "-pdf", v) && ($("#" + p + "-pdf", v).onclick = () => dcPdf(el(), name()));
  $("#" + p + "-sh", v) && ($("#" + p + "-sh", v).onclick = () => dcShare(el(), name(), text ? text() : ""));
  const onRs = () => dcFit(v, sheetId); window.addEventListener("resize", onRs); return () => window.removeEventListener("resize", onRs);
}
const repBtns = p => `<button class="btn" id="${p}-png">${ico("img")} স্ক্রিনশট</button><button class="btn" id="${p}-pdf">${ico("print")} PDF</button>${navigator.share ? `<button class="btn" id="${p}-sh">${ico("share")} শেয়ার</button>` : ""}`;

/* =================== Collection Summary (screenshot) =================== */
async function vDsum(v) {
  const SHK = "nb_dsum_show", SHD = { led: 1, bank: 1, asm: 1, div: 1, dist: 1, day: 1 };
  let show = { ...SHD }; try { show = { ...SHD, ...JSON.parse(localStorage.getItem(SHK) || "{}") }; } catch (e) { }
  const F = { ...pbInit("day"), s: "approved", all: false, lm: "entry" }; let cur = null, all = [];
  const SH = [["led", "Party ledger", "পার্টি লেজার"], ["bank", "Bank", "ব্যাংক"], ["asm", "ASM", "ASM"], ["div", "Division", "বিভাগ"], ["dist", "District", "জেলা"], ["day", "Per day", "দিন অনুযায়ী"]];
  v.innerHTML = head("কালেকশন সামারি", `<button class="btn" id="ds-png">${ico("img")} স্ক্রিনশট</button><button class="btn" id="ds-pdf">${ico("print")} PDF</button>${navigator.share ? `<button class="btn" id="ds-sh">${ico("share")} শেয়ার</button>` : ""}`, "dc-ph") + `
   <div class="card tbar noprint dcx-filt fx2">
    <div class="fx2-r">${dcPeriodBar("ds", F)}<div class="fx2-g"><span class="dcx-per" id="ds-per"></span>
     <label class="fx-fld"><span class="fx-k">Status</span><select class="in" id="ds-s" title="${bi("কোন Status ধরব", "Status to include")}">${dcStatOpts(F.s)}</select></label>
     <label class="fx-fld dcx-lm" id="ds-lmw"><span class="fx-k">${bi("লেজার", "Ledger")}</span><select class="in" id="ds-lm"><option value="entry">${bi("এন্ট্রি অনুযায়ী", "Entry-wise")}</option><option value="party">${bi("পার্টি অনুযায়ী মোট", "Party-wise total")}</option></select></label></div></div>
    <div class="fx2-r dcx-tg" id="ds-tg"><span class="fx-lb">${ico("grid")}<span>${bi("সামারিতে দেখাও", "Show in Summary")}</span><em class="fx-n" id="ds-shn"></em></span>${SH.map(([k, en, bn]) => `<label class="keep"><input type="checkbox" data-sh="${k}" ${show[k] ? "checked" : ""}> ${bi(bn, en)}</label>`).join("")}<span class="fx-qa"><button type="button" class="fx-lnk" data-shall="1">${bi("সব", "All")}</button><button type="button" class="fx-lnk" data-shall="0">${bi("কোনোটি না", "None")}</button></span>
     <label class="fx-sw fx-end"><input type="checkbox" id="ds-z"><i class="swt"></i><span>${bi("০ টাকার Account/ASM-ও দেখাও", "Also show accounts/ASM with 0")}</span></label></div></div>
   <p class="iv-desc noprint">${ico("info")}<span>${bi("নিচের শীটটাই Screenshot / PDF / Share হয়। উপরের কার্ডগুলো শুধু স্ক্রিনে — আগের সময়ের সাথে তুলনা, দিনভিত্তিক গতি আর শীর্ষ Account / ASM / পার্টি দেখায়।", "The sheet below is what Screenshot / PDF / Share export. The cards above it are screen-only: comparison with the previous period, the daily trend and the top accounts, ASM and parties.")}</span></p>
   <div class="ir-viz noprint" id="ds-viz"></div>
   <div class="card rep-wrap"><div class="rep-scroll"><div id="ds-out"></div></div></div>`;
  const out = $("#ds-out", v); let prevAll = null;
  async function load() {
    const [f, t] = dcRange(F); out.innerHTML = `<div class="skel" style="height:160px"></div>`;
    const [pf, pt] = dcPrevRange(f, t); prevAll = null;
    try { await dpLoad().catch(() => { }); const pp = API.dcolRange(pf, pt).catch(() => null); all = await API.dcolRange(f, t); prevAll = await pp; } catch (e) { out.innerHTML = `<div class="alert rd">${esc(dcErr(e))}</div>`; cur = null; all = []; $("#ds-viz", v).innerHTML = ""; return; }
    draw();
  }
  function draw() {
    const [f, t] = dcRange(F), rows = all.filter(r => dcStatPass(r, F.s)), tot = dcSum(rows);
    { const vz = $("#ds-viz", v); vz.innerHTML = dcViz(rows, prevAll && prevAll.filter(r => dcStatPass(r, F.s)), f, t); vz.classList.remove("go"); void vz.offsetWidth; vz.classList.add("go"); }
    let banks = dcGroup(rows, r => r.account || "(No account)"), asms = dcGroup(rows, r => r.asm || "(No ASM)");
    if (F.all) { dcAccounts().forEach(a => { if (!banks.some(x => x.k === a)) banks.push({ k: a, n: 0, amt: 0 }); }); dcAsms().forEach(a => { if (!asms.some(x => x.k === a)) asms.push({ k: a, n: 0, amt: 0 }); }); }
    const days = t > f ? dcGroup(rows, r => r.date).sort((a, b) => a.k.localeCompare(b.k)) : [];
    const mx = a => Math.max(1, ...a.map(x => x.amt)), others = all.filter(r => !dcStatPass(r, F.s) && r.status !== "cancelled");
    const gm = dpGeoMap(), divs = dcGroup(rows, r => dpGeoOf(gm, r).division || "(No Division)"), dists = dcGroup(rows, r => dpGeoOf(gm, r).district || "(No District)").slice(0, 25);
    const nothing = `<tr><td colspan="3" class="z" style="text-align:center">${bi("কিছু নেই", "Nothing")}</td></tr>`;
    /* side tables: ledger ~60% of the sheet, these ~40% */
    const zero = `<tr><td colspan="3" class="z" style="text-align:center">${bi("কিছু নেই", "Nothing")}</td></tr>`;
    const sideTot = (n, amt) => `<tr class="tot"><td>TOTAL</td><td class="r num">${n}</td><td class="r num">${money0(amt)}</td></tr>`;
    const cnt = n => `<td class="r num ${n ? "" : "z"}">${n || "—"}</td>`, amtc = a => `<td class="r num ${a ? "us" : "z"}">${a ? money0(a) : "0"}</td>`;
    const tbl = (title, arr, nm) => `<div class="dcs-box dcs-side"><div class="dcs-t">${title}</div><table class="rep-t dcs-st"><thead><tr><th>${nm}</th><th class="r">Entry</th><th class="r">Amount</th></tr></thead><tbody>${arr.map(x => `<tr><td class="ho">${esc(x.k)}</td>${cnt(x.n)}${amtc(x.amt)}</tr>`).join("") || zero}${sideTot(arr.reduce((s, x) => s + x.n, 0), arr.reduce((s, x) => s + x.amt, 0))}</tbody></table></div>`;
    const bankTbl = () => { const bg = dcBankGroups(rows, F.all ? dcAccounts() : []); return `<div class="dcs-box dcs-side"><div class="dcs-t">Per Bank</div><table class="rep-t dcs-st dcs-bk"><thead><tr><th>Bank / Account</th><th class="r">Entry</th><th class="r">Amount</th></tr></thead><tbody>${bg.map(g => `<tr class="bk"><td>${esc(g.bank)}</td>${cnt(g.n)}<td class="r num">${money0(g.amt)}</td></tr>${g.accs.map(a => `<tr class="ac"><td><i class="bdot" style="background:${dcBrand(a.k.split(" (")[0])}"></i>${esc(a.label)}</td>${cnt(a.n)}${amtc(a.amt)}</tr>`).join("")}`).join("") || zero}${sideTot(bg.reduce((s, g) => s + g.n, 0), bg.reduce((s, g) => s + g.amt, 0))}</tbody></table></div>`; };
    /* party ledger */
    let led = "", ledN = 0;
    if (show.led && rows.length) {
      const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
      if (F.lm === "party") {
        const pg = dcGroup(rows, r => r.party), asmOf = new Map(); rows.forEach(r => { if (!asmOf.has(r.party)) asmOf.set(r.party, r.asm || ""); }); ledN = pg.length;
        led = `<div class="dcs-box dcs-led"><div class="dcs-t">Party Ledger · ${bi("পার্টি অনুযায়ী", "Party-wise")} <span class="dcs-c">${pg.length}</span></div><table class="rep-t lg-pty"><thead><tr><th class="r">#</th><th>Party · ASM</th><th class="r">Entry</th><th class="r">Amount</th></tr></thead><tbody>${pg.map((x, i) => `<tr><td class="n">${i + 1}</td><td class="ho">${esc(x.k)}${asmOf.get(x.k) ? `<div class="lsub"><span>${esc(asmOf.get(x.k))}</span></div>` : ""}</td><td class="r num">${x.n}</td><td class="r num us">${money0(x.amt)}</td></tr>`).join("")}<tr class="tot"><td></td><td>GRAND TOTAL</td><td class="r num">${rows.length}</td><td class="r num">${money0(tot)}</td></tr></tbody></table></div>`;
      } else {
        const multi = t > f; let n = 0, day = null, ds = 0, dn = 0, body = ""; ledN = sorted.length;
        const flush = () => { if (multi && day) body += `<tr class="dsub"><td></td><td colspan="3">${dcShort(day)} — ${dn}</td><td class="r num">${money0(ds)}</td></tr>`; ds = 0; dn = 0; };
        sorted.forEach(r => { if (multi && r.date !== day) { flush(); day = r.date; } n++; ds += r.amount; dn++; body += `<tr><td class="n">${n}</td><td class="cd">${dcShort(r.date)}</td><td class="ho">${esc(r.party)}</td><td class="cd"><i class="bdot" style="background:${dcBrand(r.account)}"></i>${esc(r.account || "—")}</td><td class="r num us">${money0(r.amount)}</td></tr>`; });
        flush();
        led = `<div class="dcs-box dcs-led"><div class="dcs-t">Party Ledger · ${bi("এন্ট্রি অনুযায়ী", "Entry-wise")} <span class="dcs-c">${sorted.length}</span></div><table class="rep-t lg-ent"><thead><tr><th class="r">#</th><th>TxnDate</th><th>Party</th><th>Bank</th><th class="r">Amount</th></tr></thead><tbody>${body}<tr class="tot"><td></td><td colspan="3">GRAND TOTAL</td><td class="r num">${money0(tot)}</td></tr></tbody></table></div>`;
      }
    }
    const tabs = [show.bank && bankTbl(), show.asm && tbl("Per Salesman / ASM", asms, "Salesman / ASM"), show.div && tbl("Per Division", divs, "Division"), show.dist && tbl(`Per District${dists.length >= 25 ? " (Top 25)" : ""}`, dists, "District")].filter(Boolean);
    const perDay = show.day && days.length ? `<div class="dcs-box dcs-day"><div class="dcs-t">Per Day</div><table class="rep-t"><thead><tr><th>Date</th><th class="r">Entry</th><th class="r">Amount</th><th style="width:50%"></th></tr></thead><tbody>${days.map(x => `<tr><td class="cd">${dcShort(x.k)}</td><td class="r num">${x.n}</td><td class="r num us">${money0(x.amt)}</td><td><div class="dcbar"><i style="width:${(x.amt / mx(days) * 100).toFixed(1)}%"></i></div></td></tr>`).join("")}</tbody></table></div>` : "";
    /* layout: small ledger sits beside the tables, a long one goes below them */
    const side = led && tabs.length, grid = tabs.length ? `<div class="dcs-two">${tabs.join("")}</div>` : "";
    const main = side ? `<div class="dcs-main sbs">${led}<div class="dcs-stk">${tabs.join("")}</div></div>` : `${grid}${led ? `<div class="dcs-one">${led}</div>` : ""}`;
    const none = !led && !tabs.length && !perDay ? `<div class="dcs-note">${bi("কিছু দেখানোর জন্য বাছা নেই — উপরে \"সামারিতে দেখাও\" থেকে বাছুন।", "Nothing selected — tick items under \"Show in Summary\" above.")}</div>` : "";
    cur = { f, t, rows, tot, banks, asms };
    $("#ds-lmw", v).style.display = show.led ? "" : "none";
    { const n = $("#ds-shn", v); if (n) n.textContent = SH.filter(([k]) => show[k]).length + "/" + SH.length; }
    out.innerHTML = rows.length || F.all ? `<div class="rep" id="ds-in">${dcHead(bi("কালেকশন সামারি", "Collection Summary"), f, t, "NABIAD DISTRIBUTION LTD")}
      <div class="rep-kpi" style="grid-template-columns:1.5fr repeat(4,1fr)"><div class="k1"><span>Total ${esc(dcStatLabel(F.s).split(" ")[0])}</span><b>৳ ${money0(tot)}</b></div><div><span>Entries</span><b>${rows.length}</b></div><div><span>Parties</span><b>${new Set(rows.map(r => r.party)).size}</b></div><div class="k3"><span>Accounts</span><b>${banks.filter(b => b.amt).length}</b></div><div class="k3"><span>ASM</span><b>${asms.filter(b => b.amt).length}</b></div></div>
      ${main}${perDay ? `<div class="dcs-one">${perDay}</div>` : ""}${none}
      ${others.length ? `<div class="dcs-note">${bi(`Note: এই সময়ে আরও ${others.length}টি এন্ট্রি (৳ ${money0(dcSum(others))}) অন্য Status-এ আছে — এখানে ধরা হয়নি।`, `Note: ${others.length} more entries (৳ ${money0(dcSum(others))}) in this period have another status and are not counted here.`)}</div>` : ""}${dcFoot()}</div>` : dcEmptyPeriod(bi(`এই সময়ে ${dcStatLabel(F.s)} কোনো কালেকশন নেই`, `No ${dcStatLabel(F.s)} collection in this period`));
    $$("[data-qp]", out).forEach(b => b.onclick = () => $(`#ds [data-m="${b.dataset.qp}"]`, v).click());
    const pe = $("#ds-per", v); if (pe) pe.textContent = f === t ? "" : dcRangeLabel(f, t);
    dcFit(v, "ds-in");
  }
  dcBindPeriod(v, "ds", F, load);
  $("#ds-s", v).onchange = e => { F.s = e.target.value; draw(); }; $("#ds-z", v).onchange = e => { F.all = e.target.checked; draw(); }; $("#ds-lm", v).onchange = e => { F.lm = e.target.value; draw(); };
  $$("[data-shall]", v).forEach(b => b.onclick = () => { const on = b.dataset.shall === "1" ? 1 : 0; SH.forEach(([k]) => { show[k] = on; }); $$("[data-sh]", v).forEach(c => { c.checked = !!on; }); try { localStorage.setItem(SHK, JSON.stringify(show)); } catch (e) { } draw(); });
  $$("[data-sh]", v).forEach(c => c.onchange = () => { show[c.dataset.sh] = c.checked ? 1 : 0; try { localStorage.setItem(SHK, JSON.stringify(show)); } catch (e) { } draw(); });
  const nm = () => `Collection_Summary_${cur ? cur.f + (cur.t !== cur.f ? "_" + cur.t : "") : today()}`;
  $("#ds-png", v).onclick = () => dcPng($("#ds-in", v), nm()); $("#ds-pdf", v).onclick = () => dcPdf($("#ds-in", v), nm());
  $("#ds-sh", v) && ($("#ds-sh", v).onclick = () => dcShare($("#ds-in", v), nm(), cur ? `Collection ${dcRangeLabel(cur.f, cur.t)} — Total ৳ ${money0(cur.tot)}` : ""));
  const onRs = () => dcFit(v, "ds-in"); window.addEventListener("resize", onRs);
  await load(); return () => window.removeEventListener("resize", onRs);
}

/* =================== Collection Report (screenshot / Excel) =================== */
async function vDrep(v) {
  const F = { ...pbInit("day"), s: "approved", asm: "", ac: "", dv: "", ds: "", q: "", ca: false, cd: false, cs: false, sub: true }; let cur = null, all = [];
  v.innerHTML = head("কালেকশন রিপোর্ট", `<button class="btn" id="dr-png">${ico("img")} স্ক্রিনশট</button><button class="btn" id="dr-pdf">${ico("print")} PDF</button><button class="btn" id="dr-xl">${ico("dl")} Excel</button>${navigator.share ? `<button class="btn" id="dr-sh">${ico("share")} শেয়ার</button>` : ""}`, "dc-ph") + `
   <div class="card tbar noprint dcx-filt fx2">
    <div class="fx2-r">${dcPeriodBar("dr", F)}<div class="fx2-g"><div class="fx2-q"><input class="in" id="dr-q" type="search" autocomplete="off" aria-label="${bi("পার্টি খুঁজুন", "Search party")}" placeholder="${bi("পার্টি, টাকা, মন্তব্য খুঁজুন…", "Search party, amount…")}"></div></div></div>
    <div class="fx2-r fx2-sels"><label class="fx-fld"><span class="fx-k">Status</span><select class="in" id="dr-s">${dcStatOpts(F.s)}</select></label><div class="fx2-g"><select class="in" id="dr-asm" aria-label="ASM"><option value="">${bi("সব ASM", "All ASM")}</option></select><select class="in" id="dr-ac" aria-label="Account"><option value="">${bi("সব Account", "All accounts")}</option></select><select class="in" id="dr-dv" aria-label="${bi("বিভাগ", "Division")}"><option value="">${bi("সব বিভাগ", "All divisions")}</option></select><select class="in" id="dr-ds" aria-label="${bi("জেলা", "District")}"><option value="">${bi("সব জেলা", "All districts")}</option></select></div>
     <span class="fx-sepv"></span><span class="fx-lb">${bi("কলাম", "Columns")}</span><label class="keep"><input type="checkbox" id="dr-ca"> ASM</label><label class="keep"><input type="checkbox" id="dr-cd"> ${bi("জেলা", "District")}</label><label class="keep"><input type="checkbox" id="dr-cs"> Status</label><label class="keep"><input type="checkbox" id="dr-sub" checked> ${bi("দিনের সাবটোটাল", "Daily subtotal")}</label></div></div>
   <div class="dr-act noprint" id="dr-act"></div>
   <div class="ir-viz noprint" id="dr-viz"></div>
   <div class="card rep-wrap"><div class="rep-scroll"><div id="dr-out"></div></div></div>`;
  let prevAll = null;
  async function load() {
    const [f, t] = dcRange(F), out = $("#dr-out", v); out.innerHTML = `<div class="skel" style="height:160px"></div>`;
    const [pf, pt] = dcPrevRange(f, t); prevAll = null; F.day = "";
    try { await dpLoad().catch(() => { }); const pp = API.dcolRange(pf, pt).catch(() => null); all = await API.dcolRange(f, t); prevAll = await pp; } catch (e) { out.innerHTML = `<div class="alert rd">${esc(dcErr(e))}</div>`; cur = null; $("#dr-viz", v).innerHTML = ""; return; }
    const asmSel = $("#dr-asm", v), acSel = $("#dr-ac", v), a0 = asmSel.value, c0 = acSel.value;
    asmSel.innerHTML = `<option value="">${bi("সব ASM", "All ASM")}</option>` + [...new Set(all.map(r => r.asm).filter(Boolean))].sort().map(a => `<option ${a === a0 ? "selected" : ""}>${esc(a)}</option>`).join("");
    acSel.innerHTML = `<option value="">${bi("সব Account", "All accounts")}</option>` + [...new Set(all.map(r => r.account).filter(Boolean))].sort().map(a => `<option ${a === c0 ? "selected" : ""}>${esc(a)}</option>`).join("");
    F.asm = asmSel.value; F.ac = acSel.value; geoSel(); draw();
  }
  function geoSel() {
    const gm = dpGeoMap(), dvS = $("#dr-dv", v), dsS = $("#dr-ds", v), g = all.map(r => dpGeoOf(gm, r));
    dvS.innerHTML = `<option value="">${bi("সব বিভাগ", "All divisions")}</option>` + [...new Set(g.map(x => x.division).filter(Boolean))].sort().map(a => `<option ${a === F.dv ? "selected" : ""}>${esc(a)}</option>`).join("");
    const ds = [...new Set(g.filter(x => x.district && (!dvS.value || x.division === dvS.value)).map(x => x.district))].sort();
    dsS.innerHTML = `<option value="">${bi("সব জেলা", "All districts")}</option>` + ds.map(a => `<option ${a === F.ds ? "selected" : ""}>${esc(a)}</option>`).join("");
    F.dv = dvS.value; F.ds = dsS.value;
  }
  function draw() {
    const [f, t] = dcRange(F), out = $("#dr-out", v), q = norm(F.q);
    const gm = dpGeoMap(), gOf = r => dpGeoOf(gm, r);
    const base = all.filter(r => dcStatPass(r, F.s)), rows = all.filter(r => dcStatPass(r, F.s) && (!F.day || r.date === F.day) && (!F.asm || r.asm === F.asm) && (!F.ac || r.account === F.ac) && (!F.dv || gOf(r).division === F.dv) && (!F.ds || gOf(r).district === F.ds) && (!q || norm([r.party, r.amount, r.remarks, r.account].join(" ")).includes(q)));
    { const vz = $("#dr-viz", v), sc = vz.scrollLeft; vz.innerHTML = dcViz(rows.length ? rows : base, prevAll && prevAll.filter(r => dcStatPass(r, F.s)), f, t, { click: true, ac: F.ac, asm: F.asm, q: F.q, day: F.day }); vz.scrollLeft = sc; actBar(rows, base); }
    cur = { f, t, rows }; if (!rows.length) { out.innerHTML = dcEmptyPeriod(all.length ? "ফিল্টারের সাথে কোনো এন্ট্রি মেলেনি" : "এই সময়ে কোনো এন্ট্রি নেই"); $$("[data-qp]", out).forEach(b => b.onclick = () => $(`#dr [data-m="${b.dataset.qp}"]`, v).click()); return; }
    const multi = f !== t && F.sub, cols = 4 + (F.ca ? 1 : 0) + (F.cd ? 1 : 0) + (F.cs ? 1 : 0); let n = 0, html = "", day = null, dsum = 0, dn = 0;
    const flush = () => { if (multi && day) html += `<tr class="dsub"><td></td><td colspan="${cols - 2}">${dcShort(day)} — ${dn}টি</td><td class="r num">${money0(dsum)}</td>${F.cs ? "<td></td>" : ""}</tr>`; dsum = 0; dn = 0; };
    rows.forEach(r => { if (multi && r.date !== day) { flush(); day = r.date; } n++; dsum += r.amount; dn++; html += `<tr><td class="n">${n}</td><td class="cd">${dcShort(r.date)}</td><td class="ho">${esc(r.party)}</td>${F.ca ? `<td class="rm">${esc(r.asm)}</td>` : ""}${F.cd ? `<td class="rm">${esc(gOf(r).district)}</td>` : ""}<td class="cd"><i class="bdot" style="background:${dcBrand(r.account)}"></i>${esc(r.account)}</td><td class="r num">${money0(r.amount)}</td>${F.cs ? `<td><span class="dst ${r.status}">${DC_ST[r.status]}</span></td>` : ""}</tr>`; });
    flush(); const tot = dcSum(rows);
    out.innerHTML = `<div class="rep" id="dr-in">${dcHead(`Collection Report · ${esc(dcStatLabel(F.s))}${F.asm ? " · " + esc(F.asm) : ""}${F.ac ? " · " + esc(F.ac) : ""}${F.ds ? " · " + esc(F.ds) : F.dv ? " · " + esc(F.dv) : ""}`, f, t, "NABIAD DISTRIBUTION LTD")}
     <div class="rep-kpi" style="grid-template-columns:repeat(3,1fr)"><div class="k1"><span>Total</span><b>৳ ${money0(tot)}</b></div><div><span>Entries</span><b>${rows.length}</b></div><div class="k3"><span>Parties</span><b>${new Set(rows.map(r => r.party)).size}</b></div></div>
     <table class="rep-t"><thead><tr><th class="r">#</th><th>TxnDate</th><th>Party</th>${F.ca ? "<th>ASM</th>" : ""}${F.cd ? "<th>District</th>" : ""}<th>Bank</th><th class="r">Amount</th>${F.cs ? "<th>Status</th>" : ""}</tr></thead><tbody>${html}<tr class="tot"><td></td><td colspan="${cols - 2}">GRAND TOTAL</td><td class="r num">${money0(tot)}</td>${F.cs ? "<td></td>" : ""}</tr></tbody></table>${dcFoot()}</div>`;
    dcFit(v, "dr-in");
  }
  function actBar(rows, base) {
    const gm = dpGeoMap(), chips = [F.day && ["day", bi("দিন", "Day") + ": " + dmy(F.day)], F.q && ["q", bi("খোঁজ", "Search") + ": “" + F.q + "”"], F.asm && ["asm", "ASM: " + F.asm], F.ac && ["ac", "Account: " + F.ac], F.dv && ["dv", bi("বিভাগ", "Division") + ": " + F.dv], F.ds && ["ds", bi("জেলা", "District") + ": " + F.ds]].filter(Boolean);
    $("#dr-act", v).innerHTML = `<span class="mut sm">${bi(`${base.length}টির মধ্যে ${rows.length}টি এন্ট্রি · ৳ ${money0(dcSum(rows))}`, `Showing ${rows.length} of ${base.length} entries · ৳ ${money0(dcSum(rows))}`)}</span>${chips.map(([k, l]) => `<button type="button" class="chip sm on dr-x" data-x="${k}" title="${bi("সরান", "Remove")}">${esc(l)} ✕</button>`).join("")}${chips.length > 1 ? `<button type="button" class="btn sm" data-x="all">${bi("সব মুছুন", "Clear all")}</button>` : ""}`;
    void gm;
  }
  const setSel = (id, val) => { const el = $("#" + id, v); if (el) el.value = val; };
  $("#dr-act", v).onclick = e => { const b = e.target.closest("[data-x]"); if (!b) return; const k = b.dataset.x; if (k === "all" || k === "day") F.day = ""; if (k === "all" || k === "q") { F.q = ""; setSel("dr-q", ""); } if (k === "all" || k === "asm") { F.asm = ""; setSel("dr-asm", ""); } if (k === "all" || k === "ac") { F.ac = ""; setSel("dr-ac", ""); } if (k === "all" || k === "dv") { F.dv = ""; F.ds = ""; geoSel(); } if (k === "ds") { F.ds = ""; geoSel(); } draw(); };
  $("#dr-viz", v).onclick = e => { let b;
    if ((b = e.target.closest("[data-day]"))) F.day = F.day === b.dataset.day ? "" : b.dataset.day;
    else if ((b = e.target.closest("[data-ac]"))) { F.ac = F.ac === b.dataset.ac ? "" : b.dataset.ac; setSel("dr-ac", F.ac); }
    else if ((b = e.target.closest("[data-asm]"))) { F.asm = F.asm === b.dataset.asm ? "" : b.dataset.asm; setSel("dr-asm", F.asm); }
    else if ((b = e.target.closest("[data-pq]"))) { F.q = F.q === b.dataset.pq ? "" : b.dataset.pq; setSel("dr-q", F.q); }
    else return; draw(); };
  dcBindPeriod(v, "dr", F, load);
  $("#dr-s", v).onchange = e => { F.s = e.target.value; draw(); }; $("#dr-asm", v).onchange = e => { F.asm = e.target.value; draw(); }; $("#dr-ac", v).onchange = e => { F.ac = e.target.value; draw(); };
  $("#dr-dv", v).onchange = e => { F.dv = e.target.value; F.ds = ""; geoSel(); draw(); }; $("#dr-ds", v).onchange = e => { F.ds = e.target.value; draw(); };
  $("#dr-q", v).oninput = e => { F.q = e.target.value; draw(); };
  [["ca", "dr-ca"], ["cd", "dr-cd"], ["cs", "dr-cs"], ["sub", "dr-sub"]].forEach(([k, id]) => $("#" + id, v).onchange = e => { F[k] = e.target.checked; draw(); });
  const nm = () => `Collection_Report_${cur ? cur.f + (cur.t !== cur.f ? "_" + cur.t : "") : today()}`;
  $("#dr-png", v).onclick = () => dcPng($("#dr-in", v), nm()); $("#dr-pdf", v).onclick = () => dcPdf($("#dr-in", v), nm());
  $("#dr-sh", v) && ($("#dr-sh", v).onclick = () => dcShare($("#dr-in", v), nm(), cur?.rows.length ? `Collection ${dcRangeLabel(cur.f, cur.t)} — ${cur.rows.length} entries · ৳ ${money0(dcSum(cur.rows))}` : ""));
  $("#dr-xl", v).onclick = () => cur?.rows.length ? exportXlsx({ Collection: [["TxnDate", "Party", "ASM", "District", "Division", "Bank", "Amount", "Status", "Entered By", "Decided By"], ...cur.rows.map(r => [dmy(r.date), r.party, r.asm, dpGeoOf(dpGeoMap(), r).district, dpGeoOf(dpGeoMap(), r).division, r.account, r.amount, DC_ST[r.status], r.entered_by, r.decided_by || ""])], "By Bank": [["Bank", "Entries", "Amount"], ...dcGroup(cur.rows, r => r.account || "(No account)").map(x => [x.k, x.n, x.amt])], "By ASM": [["ASM", "Entries", "Amount"], ...dcGroup(cur.rows, r => r.asm || "(No ASM)").map(x => [x.k, x.n, x.amt])], "By Division": [["Division", "Entries", "Amount"], ...dcGroup(cur.rows, r => dpGeoOf(dpGeoMap(), r).division || "(No Division)").map(x => [x.k, x.n, x.amt])], "By District": [["District", "Entries", "Amount"], ...dcGroup(cur.rows, r => dpGeoOf(dpGeoMap(), r).district || "(No District)").map(x => [x.k, x.n, x.amt])] }, nm() + ".xlsx") : toast("ডাটা নেই", "err");
  const onRs = () => dcFit(v, "dr-in"); window.addEventListener("resize", onRs);
  await load(); return () => window.removeEventListener("resize", onRs);
}

/* =================== Distribution Party (master list) =================== */
async function vDparty(v) {
  const admin = S.me.role === "admin", canAdd = S.me.role !== "boss"; const F = { q: "", asm: "", dv: "", ds: "", act: "1", lim: 200 }; let list = [];
  v.innerHTML = head("পার্টি তালিকা", `<button class="btn" id="dp-asm">${ico("users")} ASM তালিকা</button><button class="btn" id="dp-geo">${ico("map")} এলাকা অনুযায়ী</button><button class="btn" id="dp-xl">${ico("dl")} Excel</button>${canAdd ? `<button class="btn pri" id="dp-new">${ico("plus")} নতুন পার্টি</button>` : ""}`) + `<div class="card tbar tb-stack noprint"><div class="dcx-stats s4" id="dp-kpi"></div><div class="row pflt"><div class="pq"><label class="f">খুঁজুন</label><input class="in" id="dp-q" type="search" autocomplete="off" placeholder="পার্টি, ASM, জেলা, ফোন, ঠিকানা…"></div><div><label class="f">ASM</label><select class="in" id="dp-fa"></select></div><div><label class="f">বিভাগ</label><select class="in" id="dp-fv"></select></div><div><label class="f">জেলা</label><select class="in" id="dp-fd"></select></div><div><label class="f">অবস্থা</label><select class="in" id="dp-fs"><option value="1">সক্রিয়</option><option value="0">নিষ্ক্রিয়</option><option value="">সব</option></select></div></div></div>
   <p class="iv-desc noprint">${ico("info")}<span>${bi("উপরের কার্ডে চাপলে যেসব পার্টির ASM বা জেলা বসানো নেই শুধু সেগুলো দেখাবে। “ASM তালিকা” বা “এলাকা অনুযায়ী” থেকে কোনো নাম বা জেলায় চাপলে তালিকা সেটা দিয়ে ফিল্টার হবে।", "Tap a card above to see parties with no ASM or district. In “ASM list” or “By area”, tap a name or district to filter this list by it.")}</span></p>
   <div class="card flush"><div class="ch"><h3>পার্টি তালিকা</h3><span class="tag" id="dp-cnt">0</span><div class="sp"></div><button class="btn sm hide" id="dp-rs">${ico("x")} ${bi("ফিল্টার মুছুন", "Clear filters")}</button></div><div id="dp-out"></div></div>`;
  const out = $("#dp-out", v);
  try { list = await dpLoad(true); } catch (e) { out.innerHTML = `<div class="alert rd" style="margin:12px">${esc(dcErr(e))}</div>`; return; }
  function filters() {
    const fa = $("#dp-fa", v), fv = $("#dp-fv", v), fd = $("#dp-fd", v), a0 = F.asm;
    fa.innerHTML = `<option value="">সব ASM</option><option value="__none" ${a0 === "__none" ? "selected" : ""}>ASM নেই</option>` + dcAsms().map(a => `<option ${a === a0 ? "selected" : ""}>${esc(a)}</option>`).join("");
    fv.innerHTML = `<option value="">সব বিভাগ</option><option value="__none" ${F.dv === "__none" ? "selected" : ""}>বিভাগ নেই</option>` + BD_DIVS.map(a => `<option ${a === F.dv ? "selected" : ""}>${esc(a)}</option>`).join("");
    const ds = [...new Set(list.filter(p => p.district && (!F.dv || F.dv === "__none" || p.division === F.dv)).map(p => p.district))].sort(); if (F.ds && !ds.includes(F.ds) && F.ds !== "__none") F.ds = "";
    fd.innerHTML = `<option value="">সব জেলা</option><option value="__none" ${F.ds === "__none" ? "selected" : ""}>জেলা নেই</option>` + ds.map(a => `<option ${a === F.ds ? "selected" : ""}>${esc(a)}</option>`).join("");
  }
  function draw() {
    list = DPARTY || list; const q = norm(F.q);
    const vis = list.filter(p => (F.act === "" || (F.act === "1") === p.active) && (!F.asm || (F.asm === "__none" ? !p.asm : p.asm === F.asm)) && (!F.dv || (F.dv === "__none" ? !p.division : p.division === F.dv)) && (!F.ds || (F.ds === "__none" ? !p.district : p.district === F.ds)) && (!q || norm([p.name, p.asm, p.district, p.division, p.phone, p.contact_person, p.address, p.note].join(" ")).includes(q)));
    $("#dp-kpi", v).innerHTML = (() => { const tip = bi("ট্যাপ করলে শুধু এগুলো দেখাবে", "Tap to filter"), tile = (cls, ic, lab, val, sub, kf) => `<${kf ? "button type=\"button\"" : "div"} class="dcx-stat ${cls}${kf ? " kclick" : ""}"${kf ? ` data-kf="${kf}" title="${tip}"` : ""}><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></${kf ? "button" : "div"}>`; return tile("t", "users", bi("মোট পার্টি", "Total parties"), list.length, bi(`সক্রিয় ${list.filter(p => p.active).length}`, `Active ${list.filter(p => p.active).length}`)) + tile("a", "users", "ASM / Salesman", dcAsms().length, bi("জন", "people")) + tile("p", "flag", bi("ASM ঠিক করা নেই", "ASM not set"), list.filter(p => !p.asm).length, bi("পার্টি", "Party"), "asm") + tile("h", "flag", bi("জেলা ঠিক করা নেই", "District not set"), list.filter(p => !p.district).length, bi(`পার্টি · ${new Set(list.map(p => p.district).filter(Boolean)).size}টি জেলায় বাকিরা`, `Party · ${new Set(list.map(p => p.district).filter(Boolean)).size} districts among the rest`), "ds"); })();
    $("#dp-cnt", v).textContent = vis.length;
    $$(".kclick", v).forEach(k => k.onclick = () => { if (k.dataset.kf === "asm") F.asm = "__none"; else { F.ds = "__none"; F.dv = ""; } F.act = ""; $("#dp-fs", v).value = ""; F.lim = 200; filters(); draw(); window.scrollTo({ top: $("#dp-out", v).getBoundingClientRect().top + scrollY - 120, behavior: "smooth" }); });
    $("#dp-rs", v).classList.toggle("hide", !(F.q || F.asm || F.dv || F.ds || F.act !== "1"));
    out.innerHTML = vis.length ? `<div class="tw cards"><table class="ptab"><thead><tr><th class="r">#</th><th>পার্টি</th><th>ASM / Salesman</th><th>জেলা</th><th>বিভাগ</th><th>অবস্থা</th><th class="r noprint"></th></tr></thead><tbody>${vis.slice(0, F.lim).map((p, i) => `<tr class="${p.active ? "" : "dim"}"><td class="r mut">${i + 1}</td><td><b>${typeof ivHl === "function" ? ivHl(p.name, F.q) : esc(p.name)}</b>${[p.contact_person, p.phone].filter(Boolean).length ? `<div class="mut xs">${esc([p.contact_person, p.phone].filter(Boolean).join(" · "))}</div>` : ""}${p.address ? `<div class="mut xs">${esc(p.address)}</div>` : ""}</td><td>${esc(p.asm) || '<span class="am">—</span>'}</td><td>${p.district ? esc(p.district) : '<span class="am">—</span>'}</td><td>${p.division ? esc(p.division) : '<span class="am">—</span>'}</td><td>${p.active ? '<span class="dst approved">সক্রিয়</span>' : '<span class="dst cancelled">নিষ্ক্রিয়</span>'}</td><td class="r noprint pact"><div class="pa"><button class="iconbtn sm" data-lg="${p.id}" title="${bi("খাতা", "Ledger")}" aria-label="${bi("খাতা", "Ledger")}">${ico("ledger")}</button>${admin ? `<button class="iconbtn sm" data-ed="${p.id}" title="${bi("এডিট", "Edit")}" aria-label="${bi("এডিট", "Edit")}">${ico("edit")}</button>` : ""}</div></td></tr>`).join("")}</tbody></table></div>${vis.length > F.lim ? `<div style="padding:12px;text-align:center"><button class="btn" id="dp-more">আরও ${Math.min(200, vis.length - F.lim)}টি দেখান (মোট ${vis.length})</button></div>` : ""}` : `<div class="empty">কোনো পার্টি পাওয়া যায়নি</div>`;
    labelTables(out);
    $$("[data-ed]", out).forEach(b => b.onclick = () => dpartyModal(list.find(p => p.id === b.dataset.ed), () => { filters(); draw(); }));
    $$("[data-lg]", out).forEach(b => b.onclick = () => partyLedgerModal(list.find(p => p.id === b.dataset.lg)));
    const mb = $("#dp-more", out); if (mb) mb.onclick = () => { F.lim += 200; draw(); };
  }
  filters(); draw();
  $("#dp-rs", v).onclick = () => { Object.assign(F, { q: "", asm: "", dv: "", ds: "", act: "1", lim: 200 }); $("#dp-q", v).value = ""; $("#dp-fs", v).value = "1"; filters(); draw(); };
  $("#dp-q", v).oninput = e => { F.q = e.target.value; F.lim = 200; draw(); };
  $("#dp-fa", v).onchange = e => { F.asm = e.target.value; F.lim = 200; draw(); }; $("#dp-fv", v).onchange = e => { F.dv = e.target.value; F.ds = ""; F.lim = 200; filters(); draw(); }; $("#dp-fd", v).onchange = e => { F.ds = e.target.value; F.lim = 200; draw(); }; $("#dp-fs", v).onchange = e => { F.act = e.target.value; F.lim = 200; draw(); };
  const nw = $("#dp-new", v); if (nw) nw.onclick = () => dpartyModal({}, () => { filters(); draw(); });
  $("#dp-xl", v).onclick = () => exportXlsx({ Parties: [["Party", "ASM / Salesman", "Contact Person", "Contact No.", "Full Address", "District", "Division", "Active"], ...list.map(p => [p.name, p.asm, p.contact_person, p.phone, p.address, p.district, p.division, p.active ? "Yes" : "No"])] }, `Distribution_Parties_${today()}.xlsx`);
  $("#dp-geo", v).onclick = () => {
    const NO = bi("(বিভাগ নেই)", "(No division)"), dv = dcGroup(list, p => p.division || NO).map(x => ({ ...x, ds: dcGroup(list.filter(p => (p.division || NO) === x.k), p => p.district || "—") })), mx = Math.max(1, ...dv.map(x => x.n)), tot = list.length || 1;
    modal(`<h2>${bi("এলাকা অনুযায়ী পার্টি", "Parties by area")} <span class="tag">${list.length}</span></h2><p class="mut sm iv-mdesc">${bi("বিভাগে চাপলে খুলবে/বন্ধ হবে। জেলার নামে চাপলে শুধু সেই জেলার পার্টি দেখাবে।", "Tap a division to expand it. Tap a district to show only its parties.")}</p>
      <div class="ivd-find"><span class="ivd-find-i" aria-hidden="true">${ico("search")}</span><input class="in" id="gx-q" type="search" autocomplete="off" placeholder="${bi("বিভাগ বা জেলা খুঁজুন…", "Find division or district…")}"></div>
      <div class="gx-list">${dv.map(x => `<details class="gx-dv" ${dv.length <= 3 ? "open" : ""}><summary><span class="gx-n">${esc(x.k)}</span><i class="gx-bar"><s style="width:${(x.n / mx * 100).toFixed(1)}%"></s></i><b class="num">${x.n}</b><em>${Math.round(x.n / tot * 100)}%</em></summary><div class="gx-ds">${x.ds.map(d => `<button type="button" class="gx-d" data-gdv="${esc(x.k === NO ? "__none" : x.k)}" data-gds="${esc(d.k === "—" ? "__none" : d.k)}"><span>${esc(d.k)}</span><i class="gx-bar sm"><s style="width:${(d.n / x.n * 100).toFixed(1)}%"></s></i><b class="num">${d.n}</b></button>`).join("")}</div></details>`).join("")}</div>
      <div class="modal-actions"><button class="btn" id="gx-x">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
      $(".modal", root).classList.add("iv-modal");
      $("#gx-x", root).onclick = close;
      $("#gx-q", root).oninput = e => { const q = norm(e.target.value); $$(".gx-dv", root).forEach(d => { const dm = norm($(".gx-n", d).textContent).includes(q); let any = false; $$(".gx-d", d).forEach(b => { const ok = !q || dm || norm(b.textContent).includes(q); b.hidden = !ok; any ||= ok; }); d.hidden = !!q && !any; if (q && any) d.open = true; }); };
      $(".gx-list", root).onclick = e => { const b = e.target.closest(".gx-d"); if (!b) return; F.dv = b.dataset.gdv; F.ds = b.dataset.gds; F.act = ""; $("#dp-fs", v).value = ""; F.lim = 200; close(); filters(); draw(); window.scrollTo({ top: $("#dp-out", v).getBoundingClientRect().top + scrollY - 120, behavior: "smooth" }); };
    });
  };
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

/* v6.212: Admin sets a sales person's level (SM / ASM / RSM) and manager. Used for the territory scope of "view as user" now,
   and for the Sales Person logins later. The database refuses a manager loop. */
function salesLevelModal(r, after) {
  const below = new Set(salesBelow(DASM, r.id)), managers = DASM.filter(a => a.id !== r.id && !below.has(a.id) && (a.active || a.id === r.manager_id)).sort((a, b) => a.name.localeCompare(b.name));
  modal(`<h2>${ico("sliders")} ${esc(r.name)}</h2>
    <label class="f" for="sl-lv">${bi("লেভেল", "Level")}</label><select class="in" id="sl-lv"><option value="">—</option>${SALES_LV.map(l => `<option ${r.level === l ? "selected" : ""}>${l}</option>`).join("")}</select>
    <label class="f" for="sl-mg" style="margin-top:12px">${bi("যার অধীনে (ম্যানেজার)", "Reports to (manager)")}</label><select class="in" id="sl-mg"><option value="">${bi("কেউ না", "Nobody")}</option>${managers.map(a => `<option value="${esc(a.id)}" ${a.id === r.manager_id ? "selected" : ""}>${esc(a.name)}${a.level ? " · " + esc(a.level) : ""}</option>`).join("")}</select>
    <p class="mut xs" style="margin-top:10px">${bi("একজন সেলস পার্সন নিজের পার্টি ও তার নিচের সবার পার্টি দেখবেন (যেমন RSM → ASM → SM)।", "A sales person sees their own parties and the parties of everyone below them (for example RSM → ASM → SM).")}</p>
    <div class="hint rd" id="sl-e" role="alert"></div>
    <div class="modal-actions row"><button class="btn pri" id="sl-ok" type="button">${ico("save")} ${bi("সেভ", "Save")}</button><button class="btn s-close" id="sl-x" type="button">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    $("#sl-x", root).onclick = close;
    $("#sl-ok", root).onclick = async () => {
      const b = $("#sl-ok", root); b.disabled = true;
      try { await API.asmSetLevel(r.id, $("#sl-lv", root).value, $("#sl-mg", root).value || null); close(); toast(bi("✔ সেভ হয়েছে", "✔ Saved")); after && after(); }
      catch (e) { b.disabled = false; $("#sl-e", root).textContent = dcErr(e); }
    };
  });
}
