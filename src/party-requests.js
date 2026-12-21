/* NABIAD Sales Team phase 3D (v6.250, schema_party_requests.sql): New Party request.
   A sales login asks for a new Distribution party (ledger name, Tally group, contact, mobile, address); Admin / Staff
   edit and approve it (the app party is created at once) or reject it with a reason; the Tally Bridge then creates the
   ledger under that group and maps it for posting. Tally writing stays off until the Admin switches it on here.
   Routes: snparty (sales: request + my requests), preq (Admin / Staff / Boss: review list).
   v6.266 (Ruhul): the office adds, edits and deletes parties right on Party requests: New party (Save as Pending, or
   Save & approve), Edit / Delete on Pending, Edit (sends it again as a new Pending) / Delete on Rejected. Approving still
   makes the app party at once and queues the ledger for the Bridge; the page then follows the Tally state by itself.
   Loaded after sales.js (slScope, slTile, slNorm) and sales-entry.js; uses app.js head / entHead / entN / modal. */

Object.assign(ROUTES, {
  snparty: { t: "নতুন পার্টি", ic: "users", roles: "r", sec: "sales", hid: 1, f: () => () => { SL_PV_NEW = true; location.replace("#/sparty"); } },   /* v6.263: a tab of My parties */
  preq: { t: "পার্টি রিকোয়েস্ট", ic: "users", roles: "asb", sec: "dist", f: () => vPartyReqOffice }
});
const PR_CO = "Nabiad Distribution Ltd.";
const prErr = e => { const m = e?.message || String(e || "");
  return /party_exists|duplicate key|23505/.test(m) ? bi("এই নামে পার্টি / Tally ledger বা আরেকটি রিকোয়েস্ট আগে থেকেই আছে", "A party, Tally ledger or open request with this name already exists")
    : /party_group_not_allowed/.test(m) ? bi("এই গ্রুপ আপনার জন্য খোলা নেই", "This group is not open to you")
    : /party_request_locked|policy/.test(m) ? bi("এই রিকোয়েস্টে অফিস সিদ্ধান্ত দিয়েছে, এখন আর বদলানো যাবে না", "The office has decided on this request; it can no longer be changed")
    : /party_name_bad/.test(m) ? bi("নামে < > & \" ব্যবহার করা যাবে না", "The name may not contain < > & \"")
    : /reason_required/.test(m) ? bi("বাতিলের কারণ লিখুন", "Write the reason for rejecting")
    : /name_check|length/.test(m) ? bi("নাম ৩ থেকে ৯৯ অক্ষরের হতে হবে", "The name must be 3 to 99 characters")
    : /not_allowed|42501/.test(m) ? bi("এই কাজের অনুমতি নেই", "Not allowed")
    : /does not exist|schema cache|PGRST20/.test(m) ? bi("Admin: আগে schema_party_requests.sql চালাতে হবে", "Admin: run schema_party_requests.sql first") : m; };

/* ---------- API ---------- */
Object.assign(SbAPI, {
  async prList() { const { data, error } = await sb.from("party_requests").select("*").order("created_at", { ascending: false }).limit(500); if (error) throw error; return data || []; },
  async prGroups() { const { data, error } = await sb.rpc("party_request_groups"); if (error) throw error; return data || []; },
  async prSave(r) { const row = { name: r.name, grp: r.grp, asm: r.asm || null, district: r.district || null, address: r.address || null, contact_person: r.contact_person || null, phone: r.phone || null, note: r.note || null };
    const q = r.id ? sb.from("party_requests").update(row).eq("id", r.id) : sb.from("party_requests").insert(row); const { data, error } = await q.select(); if (error) throw error; if (!data.length) throw new Error("policy"); return data[0]; },
  async prDelete(id) { const { data, error } = await sb.from("party_requests").delete().eq("id", id).select("id"); if (error) throw error; if (!data.length) throw new Error("policy"); },
  async prDecide(id, action, note) { const { data, error } = await sb.rpc("party_request_decide", { p_id: id, p_action: action, p_note: note || null }); if (error) throw error; return data; },
  async prRetry(id) { const { data, error } = await sb.rpc("party_request_retry", { p_id: id }); if (error) throw error; return data; },
  async prSettings() { const { data, error } = await sb.from("party_ledger_settings").select("create_enabled, updated_by, updated_at").maybeSingle(); if (error) throw error; return data || { create_enabled: false }; },
  async prSetCreate(on) { const { data, error } = await sb.rpc("admin_set_party_ledger_create", { p_on: !!on }); if (error) throw error; return data; }
});
/* demo: the database rules in short (own Pending only, unique names, approve creates the app party) */
const prDemoNorm = s => String(s || "").trim().replace(/\s+/g, " ");
Object.assign(DemoAPI, {
  async prList() { const all = demoStore.party_requests ||= []; return (S.me.role === "sales" ? all.filter(r => r.user_id === S.me.id) : all).map(r => ({ ...r })).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
  async prGroups() { if (S.me.role !== "sales") return [["Sundry Debtors", "Primary"], ["Dhaka Parties", "Sundry Debtors"], ["North Bengal", "Sundry Debtors"], ["Bogra ASM", "North Bengal"], ["Bank Accounts", "Current Assets"]].map(([grp, parent]) => ({ grp, parent, depth: 0 })); const g = (demoStore.sales_groups || []).filter(x => x.user_id === S.me.id).map(x => x.grp); return [...g.map(grp => ({ grp, depth: 0 })), ...g.map(x => ({ grp: x + " · Sub", parent: x, depth: 1 }))]; },
  async prSave(r) { await this.dparties(); const all = demoStore.party_requests ||= [], old = r.id ? all.find(x => x.id === r.id) : null, name = prDemoNorm(r.name);
    if (S.viewAs || (old && (old.status !== "pending" || (S.me.role === "sales" && old.user_id !== S.me.id)))) throw new Error("party_request_locked");
    if (/[<>&"]/.test(name)) throw new Error("party_name_bad");
    if ((DPARTY || []).some(p => p.name.toLowerCase() === name.toLowerCase()) || all.some(x => x.id !== r.id && x.status !== "rejected" && x.name.toLowerCase() === name.toLowerCase())) throw new Error("party_exists");
    const row = { name, grp: r.grp, asm: r.asm || r.grp, district: r.district || null, address: r.address || null, contact_person: r.contact_person || null, phone: r.phone || null, note: r.note || null, status: "pending", updated_at: new Date().toISOString() };
    if (old) { Object.assign(old, row); this.save(); return { ...old }; }
    const n = { id: crypto.randomUUID(), company: PR_CO, ...row, user_id: S.me.id, requested_by: S.me.name + (S.me.role === "sales" ? " (Sales)" : ""), created_at: new Date().toISOString(), tally_status: null, tally_attempts: 0 };
    all.push(n); this.aud("party_requests", "insert", n.name, null, n); this.save(); return { ...n }; },
  async prDelete(id) { const all = demoStore.party_requests ||= [], o = all.find(x => x.id === id); if (S.viewAs || !o || o.status === "approved" || (S.me.role === "sales" && (o.user_id !== S.me.id || o.status !== "pending"))) throw new Error("party_request_locked"); demoStore.party_requests = all.filter(x => x.id !== id); this.save(); },
  async prDecide(id, action, note) { if (!["admin", "staff"].includes(S.me.role) || S.viewAs) throw new Error("not_allowed"); await this.dparties(); const o = (demoStore.party_requests || []).find(x => x.id === id);
    if (!o || o.status !== "pending") throw new Error("party_request_locked");
    if (action === "reject") { if (String(note || "").trim().length < 3) throw new Error("reason_required"); Object.assign(o, { status: "rejected", decision_note: note.trim() }); }
    else { const p = { id: crypto.randomUUID(), name: o.name, asm: o.asm, district: o.district, address: o.address, contact_person: o.contact_person, phone: o.phone || "", active: true }; demoStore.dparties.push(p); DPARTY = null;
      Object.assign(o, { status: "approved", party_id: p.id, decision_note: note || null, tally_status: "queued" }); }
    Object.assign(o, { decided_by: S.me.name, decided_at: new Date().toISOString() }); this.save(); return { ...o }; },
  async prRetry(id) { const o = (demoStore.party_requests || []).find(x => x.id === id); if (S.me.role !== "admin" || !o || !["failed", "sending"].includes(o.tally_status)) throw new Error("party_request_locked"); Object.assign(o, { tally_status: "queued", tally_error: null }); this.save(); return { ...o }; },
  async prSettings() { return { create_enabled: !!demoStore.pr_create }; },
  async prSetCreate(on) { if (S.me.role !== "admin") throw new Error("not_allowed"); demoStore.pr_create = !!on; this.save(); return !!on; }
});

/* ---------- shared bits ---------- */
const PR_ST = { pending: ["Pending", "am"], approved: ["Approved", "gr"], rejected: ["Rejected", "rd"] };
const PR_TALLY = { queued: [bi("Tally তে যাবে", "Waiting for Tally"), "am"], sending: [bi("Tally তে যাচ্ছে", "Sending to Tally"), "cy"], created: [bi("Tally তে তৈরি", "Created in Tally"), "gr"], exists: [bi("Tally তে আগেই ছিল", "Already in Tally"), "gr"], failed: [bi("Tally তে হয়নি", "Tally failed"), "rd"] };
const prTag = r => { const s = PR_ST[r.status] || [r.status, ""]; return `<span class="tag ${s[1]}">${s[0]}</span>${r.tally_status ? ` <span class="tag ${PR_TALLY[r.tally_status]?.[1] || ""}" title="${esc(r.tally_error || "")}">${PR_TALLY[r.tally_status]?.[0] || esc(r.tally_status)}</span>` : ""}`; };
const prCanEdit = r => r.status === "pending" && (S.me.role !== "sales" || r.user_id === S.me.id) && !S.viewAs && (S.me.role !== "boss");
/* v6.251 smart form (Ruhul): Business name, Address, Proprietor, Phone → Ledger "Name-Zone, Thana" filled by itself; Under group picked from the login's groups */
const PR_OPS = { 13: "Grameenphone", 17: "Grameenphone", 14: "Banglalink", 19: "Banglalink", 15: "Teletalk", 16: "Airtel", 18: "Robi" };
const prPhone = s => { let d = String(s || "").replace(/[\s\-().]/g, "").replace(/^\+?880/, "0").replace(/^88(?=01)/, ""); return /^01[3-9]\d{8}$/.test(d) ? d : null; };
const prParts = a => String(a || "").split(/[,\n]/).map(x => x.replace(/^\s*(?:(?:house|holding|road|plot|shop|h|r|#|no\.?)\s*[-:#.]?\s*)?[\w/#.\-]*\d[\w/#.\-]*\s*/i, "").replace(/\s+/g, " ").trim()).filter(x => x && /\p{L}/u.test(x));
const prTidy = s => String(s || "").replace(/&/g, " and ").replace(/[<>"\\]/g, "").replace(/\s+/g, " ").trim();
function prLedgerIdeas(bn, addr) {
  const n = prTidy(bn), p = prParts(addr).map(prTidy); if (!n) return [];
  const zone = p.length >= 3 ? p.slice(0, 2).join(", ") : p.join(", ");
  return [...new Set([zone && `${n}-${zone}`, p[0] && `${n}-${p[0]}`, p.length > 1 && `${n}-${p[0]}, ${p[p.length - 1]}`, p.length > 1 && `${n}-${p[p.length - 1]}`, n].filter(Boolean).map(x => x.slice(0, 99)))];
}
const PR_LAST = "nabiad_pr_grp";
function prPickGroup(groups) {
  if (S.me.role !== "sales") return "";
  const has = g => groups.some(x => x.grp === g), own = groups.filter(g => !g.depth);
  try { const last = localStorage.getItem(PR_LAST); if (last && has(last)) return last; } catch { }
  return (own[0] || groups[0])?.grp || "";
}
function prFormHtml(k, groups, r = {}) {
  const f = (id, lab, val, ph, extra = "") => `<label class="f" for="${k}-${id}">${lab}</label><input class="in" id="${k}-${id}" autocomplete="off" value="${esc(val || "")}" placeholder="${esc(ph || "")}" ${extra}>`;
  const bn = r.name ? r.name.split("-")[0].trim() : "", sel = r.grp || prPickGroup(groups);
  const ord = groups.tree ? groups : groups.slice().sort((a, b) => (a.depth || 0) - (b.depth || 0) || a.grp.localeCompare(b.grp));
  const opts = ord.map(g => `<option value="${esc(g.grp)}" ${g.grp === sel ? "selected" : ""}>${g.depth ? (groups.tree ? "\u00a0\u00a0".repeat(g.depth - 1) : "") + "↳ " : ""}${esc(g.grp)}</option>`).join("");
  return `<div class="ent-g"><div class="ent-gl">${entN(1)}${bi("ব্যবসা", "Business")}</div>
      ${f("bn", bi("ব্যবসার নাম", "Business name") + " *", bn, bi("যেমন: Exclusive Store", "e.g. Exclusive Store"), 'maxlength="60"')}
      <label class="f" for="${k}-ad" style="margin-top:8px">${bi("ঠিকানা", "Address")} *</label><textarea class="in" id="${k}-ad" rows="2" maxlength="300" placeholder="${bi("বাসা/দোকান, এলাকা, থানা, জেলা", "House/shop, area, thana, district")}">${esc(r.address || "")}</textarea>
      <div style="margin-top:8px">${f("cp", bi("প্রোপ্রাইটর", "Proprietor"), r.contact_person, bi("মালিকের নাম", "Owner's name"), 'maxlength="100"')}</div>
      <div style="margin-top:8px">${f("ph", bi("ফোন", "Phone") + " *", r.phone, "01XXXXXXXXX", 'inputmode="tel" maxlength="16"')}<div class="mut xs pr-op" id="${k}-op" style="margin-top:4px"></div></div></div>
    <div class="ent-g"><div class="ent-gl">${entN(2)}${bi("Tally লেজার", "Tally ledger")}</div>
      <label class="f" for="${k}-nm">${bi("লেজার", "Ledger")} *</label><input class="in big" id="${k}-nm" maxlength="99" autocomplete="off" value="${esc(r.name || "")}" placeholder="${bi("নাম আর ঠিকানা দিলে নিজেই আসবে", "Fills itself from the name and address")}">
      <div class="chips pr-ideas" id="${k}-ix" style="margin-top:6px"></div>
      <div class="mut xs" style="margin-top:4px">${bi("ধরন: ব্যবসার নাম-এলাকা, থানা/জেলা। Tally তে এই নামেই ledger হবে।", "Format: business name-zone, thana/district. The Tally ledger gets exactly this name.")}</div>
      <label class="f" for="${k}-gp" style="margin-top:8px">${bi("কোন গ্রুপের নিচে (Under)", "Under group")} *</label><select class="in" id="${k}-gp"><option value="">${bi("বাছুন…", "Choose…")}</option>${opts}</select></div>`;
}
/* live behaviour: ledger follows the name + address until typed by hand, idea chips, phone operator check */
function prBind(root, k) {
  const el = id => $("#" + k + "-" + id, root), nm = el("nm");
  let auto = !nm.value;
  const ideas = () => { const xs = prLedgerIdeas(el("bn").value, el("ad").value); if (auto) nm.value = xs[0] || "";
    el("ix").innerHTML = xs.slice(0, 4).map(x => `<button type="button" class="chip${x === nm.value ? " on" : ""}" data-ix="${esc(x)}">${esc(x)}</button>`).join(""); };
  const op = () => { const v = el("ph").value.trim(), d = prPhone(v); el("op").textContent = !v ? "" : d ? `✔ ${PR_OPS[d.slice(1, 3)] || ""} · ${d}` : bi("১১ অঙ্কের বাংলাদেশি মোবাইল নম্বর দিন (013-019)", "Enter an 11-digit Bangladeshi mobile number (013-019)"); el("op").style.color = !v ? "" : d ? "var(--gr)" : "var(--rd)"; };
  el("bn").addEventListener("input", ideas); el("ad").addEventListener("input", ideas);
  nm.addEventListener("input", () => { auto = !nm.value.trim(); ideas(); });
  el("ix").onclick = e => { const b = e.target.closest("[data-ix]"); if (!b) return; nm.value = b.dataset.ix; auto = false; ideas(); };
  el("ph").addEventListener("input", op); el("ph").addEventListener("blur", () => { const d = prPhone(el("ph").value); if (d) el("ph").value = d; op(); });
  ideas(); op();
}
function prFormRead(root, k) {
  const g = id => ($("#" + k + "-" + id, root)?.value || "").trim(), ps = prParts(g("ad"));
  const r = { name: g("nm").replace(/\s+/g, " "), grp: g("gp"), contact_person: g("cp"), phone: prPhone(g("ph")) || g("ph"), address: g("ad"), district: ps.length > 1 ? ps[ps.length - 1].slice(0, 60) : "" };
  if (g("bn").length < 2) return [null, bi("ব্যবসার নাম লিখুন", "Write the business name"), "bn"];
  if (!r.address) return [null, bi("ঠিকানা লিখুন", "Write the address"), "ad"];
  if (!prPhone(g("ph"))) return [null, bi("১১ অঙ্কের সঠিক বাংলাদেশি মোবাইল নম্বর দিন (013-019)", "Enter a valid 11-digit Bangladeshi mobile number (013-019)"), "ph"];
  if (r.name.length < 3) return [null, bi("লেজারের নাম লিখুন (কমপক্ষে ৩ অক্ষর)", "Write the ledger name (at least 3 characters)"), "nm"];
  if (/[<>&"\\]/.test(r.name)) return [null, bi("লেজারের নামে < > & \" ব্যবহার করা যাবে না", "The ledger name may not contain < > & \""), "nm"];
  if ((typeof DPARTY !== "undefined" && DPARTY || []).some(p => p.name.toLowerCase() === r.name.toLowerCase())) return [null, bi("এই নামে পার্টি আগে থেকেই আছে", "A party with this name already exists"), "nm"];
  if (!r.grp) return [null, bi("কোন গ্রুপের নিচে যাবে বাছুন", "Choose the group it goes under"), "gp"];
  try { if (S.me.role === "sales") localStorage.setItem(PR_LAST, r.grp); } catch { }
  return [r, "", ""];
}
/* popup: the same form from the Sales Order and Collection forms (button at the top of the form) */
async function prNewModal(done) {
  let groups; try { groups = await API.prGroups(); } catch (e) { return toast(prErr(e), "err"); }
  if (!groups.length) return toast(bi("Admin আপনাকে এখনো কোনো পার্টি গ্রুপ দেননি", "The Admin has not given you any party group yet"), "err");
  modal(`<h2>${ico("users")} ${bi("নতুন পার্টি", "New party")}</h2><div class="mut xs">${bi("অফিস approve করলে পার্টি লিস্টে আসবে আর Tally তে ledger হবে।", "Once the office approves, the party joins your list and the ledger is made in Tally.")}</div><div class="ent pr-modal" style="box-shadow:none;padding:0;border:0">${prFormHtml("pn", groups)}</div><div class="hint rd" id="pn-er" role="status"></div>
    <div class="modal-actions row"><button class="btn" type="button" id="pn-x">${ico("x")} ${bi("বন্ধ", "Close")}</button><button class="btn pri" type="button" id="pn-sv">${ico("check")} ${bi("সেভ করুন", "Save")}</button></div>`, (root, close) => {
    prBind(root, "pn"); $("#pn-bn", root)?.focus();
    let busy = false;
    $("#pn-x", root).onclick = close;
    $("#pn-sv", root).onclick = async () => { if (busy) return; const [x, m, at] = prFormRead(root, "pn"); $("#pn-er", root).textContent = m; if (!x) return $("#pn-" + at, root)?.focus();
      busy = true; $("#pn-sv", root).disabled = true;
      try { const s = await API.prSave(x); toast(bi(`✔ নতুন পার্টির রিকোয়েস্ট জমা হয়েছে — ${s.name}`, `✔ New party request sent — ${s.name}`)); close(); done && done(s); }
      catch (e) { $("#pn-er", root).textContent = prErr(e); } finally { busy = false; const b = $("#pn-sv", root); if (b) b.disabled = false; } };
  });
}
/* add the "New party" button to the top of the Sales Order and Collection entry forms (their pages stay in sales-entry.js) */
const prNewBtn = () => `<button class="btn sm pri pr-newbtn" type="button" data-prnew="1" style="margin-left:auto;flex-shrink:0;white-space:nowrap">${ico("plus")} ${bi("নতুন পার্টি", "New party")}</button>`;
["sorder", "scol"].forEach(key => { const r = ROUTES[key]; if (!r) return; const inner = r.f;
  r.f = () => async v => { const c = await inner()(v); const h = $(".ent .ent-h", v); if (h && !$(".pr-newbtn", h)) { h.insertAdjacentHTML("beforeend", prNewBtn()); $(".pr-newbtn", h).onclick = () => prNewModal(); } return c; };
});

const prRow = (r, acts) => `<tr><td>${dmy(String(r.created_at).slice(0, 10))}</td><td><b>${esc(r.name)}</b><div class="mut xs">${esc([r.grp, r.district, r.phone].filter(Boolean).join(" · "))}</div>${r.decision_note ? `<div class="mut xs">${bi("অফিস", "Office")}: ${esc(r.decision_note)}</div>` : ""}${r.tally_status === "failed" && r.tally_error ? `<div class="xs" style="color:var(--rd)">${esc(r.tally_error)}</div>` : ""}</td>
  <td>${esc(r.requested_by || "—")}</td><td>${prTag(r)}</td><td class="r">${acts ? `<div class="pr-act">${acts}</div>` : ""}</td></tr>`;
const prHead = () => `<thead><tr><th>${bi("তারিখ", "Date")}</th><th>${bi("পার্টি", "Party")}</th><th>${bi("যিনি চেয়েছেন", "Requested by")}</th><th>${bi("অবস্থা", "Status")}</th><th class="r">${bi("কাজ", "Action")}</th></tr></thead>`;

/* ---------- Sales: request + my requests ---------- */
async function vPartyReqSales(v, hd) {
  v.innerHTML = hd || head(bi("নতুন পার্টি", "New party"), `<button class="btn" id="pq-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  let groups, list = [], editId = null, busy = false;
  try { groups = await API.prGroups(); } catch (e) { v.innerHTML += `<div class="alert rd">${esc(prErr(e))}</div>`; return; }
  if (!groups.length) return slNoGroups(v);
  v.innerHTML += `<div class="dcx-split">
    <div class="card dcx-entry ent" id="pq-form">${entHead("users", bi("নতুন পার্টির রিকোয়েস্ট", "New party request"), bi("নাম ও গ্রুপ → যোগাযোগ → জমা দিন। অফিস approve করলে Tally তে ledger হবে।", "Name and group → contact → submit. Once the office approves, the ledger is made in Tally."), [], "pq-h")}
     <div id="pq-f">${prFormHtml("pq", groups)}</div>
     <div class="hint rd entry-error" id="pq-er" role="status"></div>
     <div class="entry-actions ent-f"><button class="btn big" type="button" id="pq-cl">${ico("x")} ${bi("পরিষ্কার", "Clear")}</button><button class="btn pri big" type="button" id="pq-sv">${ico("check")} ${bi("জমা দিন", "Submit")}</button></div></div>
    <div class="card flush dcx-list"><div class="ch"><h3>${bi("আমার রিকোয়েস্ট", "My requests")}</h3><span class="tag" id="pq-cnt">0</span></div>
     <div class="dcx-stats s3" id="pq-kpi" style="padding:12px"></div><div id="pq-ls"></div></div></div>`;
  const $q = id => $("#pq-" + id, v), err = m => { $q("er").textContent = m || ""; };
  $q("rf").onclick = () => load();
  prBind(v, "pq");
  const clear = () => { editId = null; $q("f").innerHTML = prFormHtml("pq", groups); prBind(v, "pq"); err(""); $q("h").textContent = bi("নতুন পার্টির রিকোয়েস্ট", "New party request"); $q("sv").innerHTML = `${ico("check")} ${bi("জমা দিন", "Submit")}`; };
  $q("cl").onclick = clear;
  $q("sv").onclick = async () => {
    if (busy) return; const [r, m, at] = prFormRead(v, "pq"); err(m); if (!r) return $q(at)?.focus();
    busy = true; $q("sv").disabled = true;
    try { const s = await API.prSave({ ...r, id: editId }); toast(bi(`✔ রিকোয়েস্ট জমা হয়েছে — ${s.name}`, `✔ Request submitted — ${s.name}`)); clear(); await load(); }
    catch (e) { err(prErr(e)); } finally { busy = false; $q("sv").disabled = false; }
  };
  function draw() {
    const n = s => list.filter(r => r.status === s).length;
    $q("cnt").textContent = list.length;
    $q("kpi").innerHTML = slTile("p", "clock", "Pending", n("pending"), bi("অফিস দেখবে", "office to review")) + slTile("a", "check", "Approved", n("approved"), bi(`${list.filter(r => ["created", "exists"].includes(r.tally_status)).length}টি Tally তে`, `${list.filter(r => ["created", "exists"].includes(r.tally_status)).length} in Tally`)) + slTile("h", "x", "Rejected", n("rejected"), bi("কারণ দেখুন", "see the reason"));
    $q("ls").innerHTML = list.length ? `<div class="tw cards"><table>${prHead()}<tbody>${list.map(r => prRow(r, prCanEdit(r) ? `<button class="btn sm" type="button" data-ed="${r.id}" aria-label="${bi("এডিট", "Edit")}">${ico("edit")}</button><button class="btn sm bad" type="button" data-dl="${r.id}" aria-label="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : "")).join("")}</tbody></table></div>`
      : `<div class="empty" style="padding:18px">${bi("এখনো কোনো রিকোয়েস্ট নেই", "No requests yet")}</div>`;
    labelTables($q("ls"));
  }
  $q("ls").onclick = async e => {
    const b = e.target.closest("[data-ed],[data-dl]"); if (!b) return; const r = list.find(x => x.id === (b.dataset.ed || b.dataset.dl)); if (!r) return;
    if (b.dataset.ed) { editId = r.id; $q("f").innerHTML = prFormHtml("pq", groups, r); prBind(v, "pq"); $q("h").textContent = bi("রিকোয়েস্ট এডিট", "Edit request"); $q("sv").innerHTML = `${ico("check")} ${bi("সেভ করুন", "Save")}`; $q("nm").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (!ask(bi(`"${r.name}" রিকোয়েস্ট মুছবেন?`, `Delete the request "${r.name}"?`))) return;
    try { await API.prDelete(r.id); toast(bi("✔ মোছা হয়েছে", "✔ Deleted")); await load(); } catch (x) { toast(prErr(x), "err"); }
  };
  async function load() { try { list = await API.prList(); } catch (e) { $q("ls").innerHTML = `<div class="alert rd" style="margin:12px">${esc(prErr(e))}</div>`; return; } draw(); }
  await load();
}

/* ---------- Admin / Staff / Boss: review ---------- */
async function vPartyReqOffice(v) {
  const isAdm = S.me.role === "admin" && !S.viewAs, canAct = ["admin", "staff"].includes(S.me.role) && !S.viewAs;
  v.innerHTML = head(bi("পার্টি রিকোয়েস্ট", "Party requests"), `${canAct ? `<button class="btn pri" id="po-new" type="button">${ico("plus")} ${bi("নতুন পার্টি", "New party")}</button>` : ""}<button class="btn" id="po-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  let list = [], groups = [], set = { create_enabled: false };
  const F = { st: "pending", q: "" };
  v.innerHTML += `<div class="pr-stack"><div id="po-sw"></div><div class="card"><div class="dcx-stats s4" id="po-kpi"></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px"><div class="chips" id="po-st"></div><input class="in" id="po-q" type="search" style="flex:1;min-width:180px" placeholder="${bi("পার্টি, গ্রুপ বা যিনি চেয়েছেন…", "Party, group or requester…")}" aria-label="${bi("খুঁজুন", "Search")}"></div></div>
    <div class="card flush"><div id="po-ls"></div></div></div>`;
  const $o = id => $("#po-" + id, v);
  $o("rf").onclick = () => load();
  if ($o("new")) $o("new").onclick = async () => { try { if (!groups.length) groups = await API.prGroups(); } catch (e) { return toast(prErr(e), "err"); } prOfficeModal(null, groups, load); };
  $o("q").oninput = e => { F.q = slNorm(e.target.value); draw(); };
  /* v6.262: the on/off card is gone (Ruhul: not needed; the Bridge config party_ledger_create_enabled also gates it).
     Only when the switch is off does a one-line warning show, so approvals never silently skip Tally. */
  function sw() { $o("sw").innerHTML = set.create_enabled ? "" : `<div class="alert am">${bi("Tally তে ledger তৈরি এখন বন্ধ: approve করা পার্টি app এ তৈরি হবে, Tally তে যাবে না।", "Creating ledgers in Tally is off: approved parties are made in the app only, not in Tally.")}</div>`; }
  function draw() {
    const n = s => list.filter(r => r.status === s).length, tf = list.filter(r => r.tally_status === "failed").length;
    $o("kpi").innerHTML = slTile("p", "clock", "Pending", n("pending"), bi("সিদ্ধান্ত বাকি", "to decide")) + slTile("a", "check", "Approved", n("approved"), bi(`${list.filter(r => r.tally_status === "queued" || r.tally_status === "sending").length}টি Tally তে যাবে`, `${list.filter(r => r.tally_status === "queued" || r.tally_status === "sending").length} waiting for Tally`))
      + slTile("h", "x", "Rejected", n("rejected"), bi("কারণসহ", "with a reason")) + slTile("t", "ledger", bi("Tally তে সমস্যা", "Tally problems"), tf, tf ? bi("আবার পাঠান", "send again") : bi("নেই", "none"));
    $o("st").innerHTML = [["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"], ["", bi("সব", "All")]].map(([k, l]) => `<button type="button" class="chip ${F.st === k ? "on" : ""}" data-st="${k}">${l} <b>${k ? n(k) : list.length}</b></button>`).join("");
    $$("[data-st]", $o("st")).forEach(b => b.onclick = () => { F.st = b.dataset.st; draw(); });
    const rs = list.filter(r => (!F.st || r.status === F.st) && (!F.q || slNorm([r.name, r.grp, r.requested_by, r.district].join(" ")).includes(F.q)));
    $o("ls").innerHTML = rs.length ? `<div class="tw cards"><table>${prHead()}<tbody>${rs.map(r => prRow(r, [
      canAct && r.status === "pending" ? `<button class="btn sm" type="button" data-ed="${r.id}" aria-label="${bi("এডিট", "Edit")}" title="${bi("এডিট", "Edit")}">${ico("edit")}</button><button class="btn sm ok" type="button" data-ap="${r.id}">${ico("check")} ${bi("Approve", "Approve")}</button><button class="btn sm" type="button" data-rj="${r.id}">${ico("x")} ${bi("বাতিল", "Reject")}</button><button class="btn sm bad" type="button" data-dl="${r.id}" aria-label="${bi("মুছুন", "Delete")}" title="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : "",
      isAdm && r.status === "approved" && ["failed", "sending"].includes(r.tally_status) ? `<button class="btn sm" type="button" data-rt="${r.id}">${ico("refresh")} ${bi("আবার পাঠান", "Send again")}</button>` : "",
      canAct && r.status === "rejected" ? `<button class="btn sm" type="button" data-ed="${r.id}" aria-label="${bi("এডিট করে আবার পাঠান", "Edit and send again")}" title="${bi("এডিট করে আবার পাঠান", "Edit and send again")}">${ico("edit")}</button><button class="btn sm bad" type="button" data-dl="${r.id}" aria-label="${bi("মুছুন", "Delete")}" title="${bi("মুছুন", "Delete")}">${ico("trash")}</button>` : ""].join(""))).join("")}</tbody></table></div>`
      : `<div class="empty" style="padding:18px">${F.st === "pending" ? bi("কোনো রিকোয়েস্ট অপেক্ষায় নেই", "No request is waiting") : bi("কিছু মেলেনি", "Nothing matches")}</div>`;
    labelTables($o("ls"));
  }
  $o("ls").onclick = async e => {
    const b = e.target.closest("[data-ed],[data-ap],[data-rj],[data-rt],[data-dl]"); if (!b) return;
    const r = list.find(x => x.id === (b.dataset.ed || b.dataset.ap || b.dataset.rj || b.dataset.rt || b.dataset.dl)); if (!r) return;
    if (b.dataset.ed) return prOfficeModal(r, groups, load);
    if (b.dataset.ap) { if (!ask(bi(`"${r.name}" approve করবেন? App এ পার্টি তৈরি হবে, তারপর "${r.grp}" গ্রুপের নিচে Tally তে ledger যাবে।`, `Approve "${r.name}"? The app party is made now; the Tally ledger then goes under "${r.grp}".`))) return;
      b.disabled = true; try { const x = await API.prDecide(r.id, "approve"); dropCache?.("dparty"); if (typeof PT_CACHE !== "undefined") PT_CACHE.clear(); toast(prApprovedMsg(x, set)); await load(); } catch (x) { toast(prErr(x), "err"); b.disabled = false; } return; }
    if (b.dataset.rj) { const why = prompt(bi("বাতিলের কারণ (Sales দেখতে পাবেন)", "Reason for rejecting (the salesperson sees it)"), ""); if (why === null) return;
      try { await API.prDecide(r.id, "reject", why); toast(bi("✔ বাতিল হয়েছে", "✔ Rejected")); await load(); } catch (x) { toast(prErr(x), "err"); } return; }
    if (b.dataset.rt) { try { await API.prRetry(r.id); toast(bi("✔ আবার Tally তে পাঠানো হবে", "✔ Will be sent to Tally again")); await load(); } catch (x) { toast(prErr(x), "err"); } return; }
    if (!ask(r.status === "pending" ? bi(`Pending রিকোয়েস্ট "${r.name}" মুছবেন? App বা Tally তে এখনো কিছু তৈরি হয়নি।`, `Delete the Pending request "${r.name}"? Nothing was made in the app or Tally yet.`)
      : bi(`বাতিল রিকোয়েস্ট "${r.name}" মুছবেন?`, `Delete the rejected request "${r.name}"?`))) return;
    try { await API.prDelete(r.id); toast(bi("✔ মোছা হয়েছে", "✔ Deleted")); await load(); } catch (x) { toast(prErr(x), "err"); }
  };
  async function load() {
    try { [list, set, groups] = await Promise.all([API.prList(), API.prSettings().catch(() => set), groups.length || !canAct ? Promise.resolve(groups) : API.prGroups()]); }
    catch (e) { $o("ls").innerHTML = `<div class="alert rd" style="margin:12px">${esc(prErr(e))}</div>`; return; }
    sw(); draw(); follow();
  }
  /* v6.266: while a ledger waits for the Bridge, look again every 8 s (only on this page, only while the tab is visible) */
  let tm = 0;
  function follow() {
    clearTimeout(tm);
    if (!set.create_enabled || !list.some(r => r.status === "approved" && ["queued", "sending"].includes(r.tally_status))) return;
    tm = setTimeout(async () => { if (!v.isConnected || CUR !== "preq") return; if (document.hidden || $(".modal")) return follow();
      const before = new Map(list.map(r => [r.id, r.tally_status]));
      try { list = await API.prList(); } catch { return follow(); }
      list.forEach(r => { const was = before.get(r.id); if (was && was !== r.tally_status && ["created", "exists", "failed"].includes(r.tally_status))
        toast(r.tally_status === "failed" ? bi(`Tally তে হয়নি — ${r.name}`, `Tally failed — ${r.name}`) : bi(`✔ Tally তে ledger তৈরি — ${r.name}`, `✔ Ledger ready in Tally — ${r.name}`), r.tally_status === "failed" ? "err" : undefined); });
      draw(); follow(); }, 8000);
  }
  await load();
}
const prApprovedMsg = (x, set) => x.tally_status === "exists"
  ? bi(`✔ Approve হয়েছে — ${x.name} (Tally তে এই ledger আগেই আছে, যুক্ত করা হয়েছে)`, `✔ Approved — ${x.name} (this ledger is already in Tally; linked)`)
  : set?.create_enabled ? bi(`✔ Approve হয়েছে — ${x.name}। Bridge এক মিনিটের মধ্যে Tally তে ledger তৈরি করবে।`, `✔ Approved — ${x.name}. The Bridge makes the Tally ledger within a minute.`)
  : bi(`✔ Approve হয়েছে — ${x.name}`, `✔ Approved — ${x.name}`);
/* v6.266: party ledgers live under Sundry Debtors, so the office picks from that branch (all groups if Tally has no such branch yet) */
function prDebtorGroups(groups) {
  const kids = new Map(); groups.forEach(g => { const p = String(g.parent || "").trim().toLowerCase(); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(g); });
  const out = [], seen = new Set();
  const walk = (name, d) => (kids.get(name.trim().toLowerCase()) || []).slice().sort((a, b) => a.grp.localeCompare(b.grp)).forEach(g => { if (d > 20 || seen.has(g.grp)) return; seen.add(g.grp); out.push({ ...g, depth: d }); walk(g.grp, d + 1); });
  const root = groups.find(g => /^sundry debtors$/i.test(String(g.grp).trim()));
  if (!root) return groups;
  seen.add(root.grp); out.push({ ...root, depth: 0 }); walk(root.grp, 1);
  if (out.length < 2) return groups;
  out.tree = true; return out;
}
/* v6.266 office form: new party (r = null), edit a Pending request, or edit a Rejected one and send it again as a new Pending.
   Save keeps it Pending; Save & approve makes the app party now and queues the Tally ledger for the Bridge. */
function prOfficeModal(r, groups, done) {
  const isNew = !r, wasRej = r?.status === "rejected", gs = prDebtorGroups(groups);
  const title = isNew ? bi("নতুন পার্টি", "New party") : wasRej ? bi("এডিট করে আবার পাঠান", "Edit and send again") : bi("রিকোয়েস্ট এডিট", "Edit request");
  const sub = isNew ? bi("“সেভ ও Approve” দিলে পার্টি app এ তৈরি হবে আর Bridge Tally তে ledger বানাবে।", "Save & approve makes the party in the app, and the Bridge makes the ledger in Tally.")
    : `${esc(r.requested_by || "")} · ${dmy(String(r.created_at).slice(0, 10))}${wasRej && r.decision_note ? ` · ${bi("বাতিলের কারণ", "Rejected because")}: ${esc(r.decision_note)}` : ""}`;
  modal(`<h2>${ico(isNew ? "users" : "edit")} ${title}</h2><div class="mut xs">${sub}</div><div class="ent pr-modal" style="box-shadow:none;padding:0;border:0">${prFormHtml("pe", gs, r || {})}</div><div class="hint rd" id="pe-er" role="status"></div>
    <div class="modal-actions row"><button class="btn" type="button" id="pe-x">${ico("x")} ${bi("বন্ধ", "Close")}</button><button class="btn" type="button" id="pe-sv">${ico("check")} ${isNew || wasRej ? bi("Pending রাখুন", "Save as Pending") : bi("সেভ করুন", "Save")}</button><button class="btn ok" type="button" id="pe-ap">${ico("check")} ${bi("সেভ ও Approve", "Save & approve")}</button></div>`, (root, close) => {
    $("#pe-x", root).onclick = close; prBind(root, "pe"); if (isNew) $("#pe-bn", root)?.focus();
    let busy = false, saved = null;
    const go = async approve => {
      if (busy) return; const [x, m, at] = prFormRead(root, "pe"); $("#pe-er", root).textContent = m; if (!x) return $("#pe-" + at, root)?.focus();
      if (approve && !ask(bi(`"${x.name}" approve করবেন? App এ পার্টি তৈরি হবে, তারপর "${x.grp}" গ্রুপের নিচে Tally তে ledger যাবে।`, `Approve "${x.name}"? The app party is made now; the Tally ledger then goes under "${x.grp}".`))) return;
      busy = true; $$("#pe-sv,#pe-ap", root).forEach(b => b.disabled = true);
      try {
        /* a Rejected row stays locked in the database: it goes again as a new request (same id once saved), then the rejected one is removed */
        const id = saved ? saved.id : isNew || wasRej ? null : r.id;
        saved = await API.prSave({ ...x, asm: r?.asm, note: r?.note, id });
        if (wasRej && r.status === "rejected") { await API.prDelete(r.id).catch(() => { }); r = { ...r, status: "gone" }; }
        if (approve) { const d = await API.prDecide(saved.id, "approve"); dropCache?.("dparty"); if (typeof PT_CACHE !== "undefined") PT_CACHE.clear(); const set = await API.prSettings().catch(() => null); toast(prApprovedMsg(d, set)); }
        else toast(bi(`✔ সেভ হয়েছে (Pending) — ${saved.name}`, `✔ Saved as Pending — ${saved.name}`));
        close(); done();
      } catch (e) {
        $("#pe-er", root).textContent = prErr(e) + (saved && approve ? " · " + bi("রিকোয়েস্ট Pending হিসেবে সেভ আছে", "the request is saved as Pending") : "");
        if (saved) done();
      } finally { busy = false; $$("#pe-sv,#pe-ap", root).forEach(b => { b.disabled = false; }); }
    };
    $("#pe-sv", root).onclick = () => go(false); $("#pe-ap", root).onclick = () => go(true);
  });
}
