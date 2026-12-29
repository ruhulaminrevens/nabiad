/* NABIAD Sales Team (v6.247, phase 1): pages for the 'sales' login (Nabiad Distribution SM / ASM / RSM).
   Scope = the Tally groups (group-wise parties) the Admin assigns to each sales login (Admin → Users → Party groups).
   The database enforces it (schema_sales_role.sql: a sales login reads only parties whose name is a Tally ledger under
   its groups, and their collections and orders). For "view as user" the same party ids come from admin_view_as_scope.
   Loaded last (uses dpLoad from collection.js; head, modal, money0, ico, fetchAll from app.js; VA_READ_RPC from audit.js). */

Object.assign(ROUTES, {
  shome: { t: "সেলস হোম", ic: "home", roles: "r", sec: "sales", f: () => vSalesHome },
  sparty: { t: "আমার পার্টি", ic: "users", roles: "r", sec: "sales", f: () => vSalesParties },
  sledger: { t: "আমার লেজার", ic: "ledger", roles: "r", sec: "sales", f: () => vSalesLedger }
});
["sales_party_scope", "sales_ledger_balances", "sales_ledger_book"].forEach(n => VA_READ_RPC.add(n));

const slNorm = s => String(s || "").trim().toLowerCase();
const slMonth0 = () => today().slice(0, 8) + "01";

/* ---------- API ---------- */
Object.assign(SbAPI, {
  async salesScope(uid) { const { data, error } = await sb.rpc("sales_party_scope", { p_user: uid }); if (error) throw error; return data || { groups: [], party_ids: [] }; },
  async salesGroupsOf(uid) { const { data, error } = await sb.from("sales_group_access").select("company, grp").eq("user_id", uid); if (error) throw error; return data || []; },
  async tallyGroupList() { return (await fetchAll("tally_groups", ["company", "name"], "company, name, parent")) || []; },
  async setSalesGroups(uid, company, groups) { const { data, error } = await sb.rpc("admin_set_sales_groups", { p_user: uid, p_company: company, p_groups: groups }); if (error) throw error; return data; }
});
/* demo: the made-up Distribution company's groups are "<district> Parties" under Sundry Debtors */
const SL_DEMO_CO = "Nabiad Distribution Ltd.";
const slDemoIds = uid => { const gs = new Set((demoStore.sales_groups || []).filter(g => g.user_id === uid).map(g => g.grp)); return (demoStore.dparties || []).filter(p => p.district && gs.has(p.district + " Parties")).map(p => p.id); };
Object.assign(DemoAPI, {
  async salesScope(uid) { return { groups: (demoStore.sales_groups || []).filter(g => g.user_id === uid).map(({ company, grp }) => ({ company, grp })), party_ids: slDemoIds(uid) }; },
  async salesGroupsOf(uid) { return (demoStore.sales_groups || []).filter(g => g.user_id === uid).map(({ company, grp }) => ({ company, grp })); },
  async tallyGroupList() { await this.dparties(); return [{ company: SL_DEMO_CO, name: "Sundry Debtors", parent: "Primary" }, ...[...new Set((demoStore.dparties || []).map(p => p.district).filter(Boolean))].sort().map(d => ({ company: SL_DEMO_CO, name: d + " Parties", parent: "Sundry Debtors" }))]; },
  async setSalesGroups(uid, company, groups) { if (S.me.role !== "admin" || S.viewAs) throw writeDenied(); demoStore.sales_groups = (demoStore.sales_groups || []).filter(g => !(g.user_id === uid && g.company === company)).concat([...new Set(groups)].map(grp => ({ user_id: uid, company, grp }))); this.aud("users", "update", uid, null, { event: "sales_groups_changed", company, sales_groups: groups }); this.save(); return groups.length; }
});
{ /* demo only: a sales login's party list follows its groups, as the database does live */
  const dp = DemoAPI.dparties, vs = DemoAPI.viewAsScope;
  DemoAPI.dparties = async function (...a) { const list = await dp.apply(this, a); if (S.me?.role !== "sales" || S.viewAs) return list; const ids = new Set(slDemoIds(S.me.id)); return list.filter(p => ids.has(p.id)); };
  DemoAPI.viewAsScope = async function (id) { const u = (demoStore.users || []).find(x => x.id === id); if (u?.role !== "sales") return vs.call(this, id); await dp.call(this); return { scoped: true, groups: true, person: null, team: [], party_ids: slDemoIds(id) }; };
}

/* ---------- Admin → Users → Party groups ---------- */
async function salesGroupsModal(u) {
  if (!u || u.role !== "sales") return;
  let all, mine;
  try { [all, mine] = await Promise.all([API.tallyGroupList(), API.salesGroupsOf(u.id)]); }
  catch (e) { toast(/sales_group_access|schema cache|does not exist|PGRST/i.test(e?.message || "") ? bi("আগে schema_sales_role.sql চালাতে হবে", "Run schema_sales_role.sql first") : (e.message || String(e)), "err"); return; }
  const cos = [...new Set(tallyShown(all).map(g => g.company))].sort(), pick = new Set(mine.map(g => g.company + "\u0001" + g.grp));
  if (!cos.length) return toast(bi("Tally group পাওয়া যায়নি (Bridge sync দেখুন)", "No Tally groups found (check the Bridge sync)"), "err");
  let co = mine[0]?.company || cos.find(c => /distribution/i.test(c)) || cos[0];
  /* groups under Sundry Debtors come first: party ledgers live there */
  const under = (company, root) => {
    const kids = new Map(); all.filter(g => g.company === company).forEach(g => { const p = slNorm(g.parent); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(g.name); });
    const out = new Set(); let q = [slNorm(root)];
    for (let d = 0; d < 20 && q.length; d++) { const nx = []; q.forEach(n => (kids.get(n) || []).forEach(c => { if (!out.has(c)) { out.add(c); nx.push(slNorm(c)); } })); q = nx; }
    return out;
  };
  const inCo = () => [...pick].filter(k => k.startsWith(co + "\u0001"));
  modal(`<h2>${ico("net")} ${bi("পার্টি গ্রুপ", "Party groups")} · ${esc(u.name || u.email || "")}</h2>
    <p class="mut xs">${bi("এই login শুধু বাছাই করা Tally group (ও তার sub-group) এর পার্টি দেখবে ও কাজ করবে।", "This login sees and works only with the parties in the chosen Tally groups (and their sub-groups).")}</p>
    <label class="f" for="sg-co">Tally company</label><select class="in" id="sg-co">${cos.map(c => `<option value="${esc(c)}" ${c === co ? "selected" : ""}>${esc(tco(c))}</option>`).join("")}</select>
    <input class="in" id="sg-q" type="search" placeholder="${bi("গ্রুপ খুঁজুন…", "Search groups…")}" aria-label="${bi("গ্রুপ খুঁজুন", "Search groups")}" autocomplete="off" style="margin-top:10px">
    <div id="sg-l" style="max-height:46vh;overflow:auto;margin-top:8px"></div>
    <div class="mut xs" id="sg-n" style="margin-top:6px"></div><div class="hint rd" id="sg-e" role="alert"></div>
    <div class="modal-actions row"><button class="btn pri" id="sg-ok" type="button">${ico("save")} ${bi("সেভ", "Save")}</button><button class="btn s-close" id="sg-x" type="button">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    const draw = () => {
      const q = slNorm($("#sg-q", root).value), deb = under(co, "Sundry Debtors");
      const gs = all.filter(g => g.company === co && slNorm(g.name) !== "primary" && (!q || slNorm(g.name).includes(q))).sort((a, b) => (deb.has(b.name) - deb.has(a.name)) || a.name.localeCompare(b.name));
      $("#sg-l", root).innerHTML = gs.map(g => `<label class="euac" style="cursor:pointer"><input type="checkbox" data-g="${esc(g.name)}" ${pick.has(co + "\u0001" + g.name) ? "checked" : ""}><span style="flex:1"><b>${esc(g.name)}</b><span class="mut xs"> · ${esc(g.parent || "")}</span></span></label>`).join("") || `<div class="mut sm">${bi("কিছু মেলেনি", "Nothing matches")}</div>`;
      $("#sg-n", root).textContent = bi(`বাছাই: ${inCo().length} গ্রুপ`, `Chosen: ${inCo().length} groups`);
    };
    $("#sg-l", root).addEventListener("change", e => { const c = e.target.closest("[data-g]"); if (!c) return; const k = co + "\u0001" + c.dataset.g; if (c.checked) pick.add(k); else pick.delete(k); $("#sg-n", root).textContent = bi(`বাছাই: ${inCo().length} গ্রুপ`, `Chosen: ${inCo().length} groups`); });
    $("#sg-co", root).onchange = e => { co = e.target.value; draw(); };
    $("#sg-q", root).oninput = draw; $("#sg-x", root).onclick = close; draw();
    $("#sg-ok", root).onclick = async () => {
      const b = $("#sg-ok", root); b.disabled = true;
      try { await API.setSalesGroups(u.id, co, inCo().map(k => k.split("\u0001")[1])); close(); toast(bi("✔ সেভ হয়েছে", "✔ Saved")); }
      catch (e) { b.disabled = false; $("#sg-e", root).textContent = e.message || String(e); }
    };
  });
}

/* ---------- Sales pages ---------- */
/* parties arrive already narrowed: by the database live, by the scope in "view as user", by the group filter in demo */
async function slScope() {
  const [parties, sc] = await Promise.all([dpLoad(true), API.salesScope(S.me.id).catch(e => { console.warn("sales scope", e); return null; })]);
  return { parties, groups: sc?.groups || [] };
}
function slNoGroups(v) {
  v.innerHTML += `<div class="card empty"><b>${bi("আপনাকে এখনো কোনো পার্টি গ্রুপ দেওয়া হয়নি।", "No party group has been given to you yet.")}</b>
    <div class="mut sm" style="margin-top:6px">${bi("Admin → Users → \"পার্টি গ্রুপ\" থেকে Tally group দিলে এখানে আপনার পার্টি দেখাবে।", "Ask the Admin to give you Tally groups in Admin → Users → \"Party groups\"; your parties then show here.")}</div></div>`;
}
const slTile = (cls, ic, lab, val, sub) => `<div class="dcx-stat ${cls}"><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></div>`;
/* the group list can be long (20+ groups): show the count and open the names on tap */
const slGroupsLine = gs => gs.length ? `<details class="sl-gl"><summary>${bi(`${gs.length}টি পার্টি গ্রুপ`, `${gs.length} party groups`)}</summary><span>${gs.map(g => esc(g.grp)).join(", ")}</span></details>` : bi("কোনো গ্রুপ নেই", "No groups");

/* v6.262 Sales home sections: every section folds (Hide / Show, remembered on this device); capped lists get "Show all" */
let SL_FOLD = {}; try { SL_FOLD = JSON.parse(localStorage.getItem("nabiad_sl_fold") || "{}") || {}; } catch { }
const slSec = (id, title, body, extra = "") => `<section class="card sl-sec${SL_FOLD[id] ? " fold" : ""}" data-sec="${id}"><div class="sl-sh"><h3>${title}</h3>${extra ? `<div class="sl-sx">${extra}</div>` : ""}<button type="button" class="btn sm sl-fb" aria-expanded="${!SL_FOLD[id]}" title="${bi("লুকান / দেখান", "Hide / show")}">${ico("chev")}<span>${SL_FOLD[id] ? bi("দেখান", "Show") : bi("লুকান", "Hide")}</span></button></div><div class="sl-sb">${body}</div></section>`;
const slMoreTxt = (all, n) => all ? bi("কম দেখুন", "Show less") : bi(`সব দেখুন (${n})`, `Show all (${n})`);
const slMore = (n, cap) => n > cap ? `<button type="button" class="btn sm sl-more" data-n="${n}">${slMoreTxt(false, n)}</button>` : "";
const slX = (i, cap) => i >= cap ? ` class="sl-x"` : "";
document.addEventListener("click", e => {
  const f = e.target.closest?.(".sl-fb"), m = e.target.closest?.(".sl-more"), s = (f || m)?.closest(".sl-sec"); if (!s) return;
  if (m) { m.textContent = slMoreTxt(s.classList.toggle("all"), m.dataset.n); return; }
  const on = s.classList.toggle("fold"); f.setAttribute("aria-expanded", String(!on)); f.querySelector("span").textContent = on ? bi("দেখান", "Show") : bi("লুকান", "Hide");
  if (on) SL_FOLD[s.dataset.sec] = 1; else delete SL_FOLD[s.dataset.sec];
  try { localStorage.setItem("nabiad_sl_fold", JSON.stringify(SL_FOLD)); } catch { }
});

async function vSalesHome(v) {
  v.innerHTML = head(bi("সেলস হোম", "Sales home"), `<button class="btn" id="sl-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  const sc = await slScope(), rf = () => { const b = $("#sl-rf", v); if (b) b.onclick = () => route(); };   /* set after every innerHTML += (it drops handlers) */
  if (!sc.parties.length) { slNoGroups(v); return rf(); }
  const from = slMonth0(), to = today(), pids = new Set(sc.parties.map(p => p.id));
  let cols = [];
  try { cols = (await API.dcolRange(from, to)).filter(c => pids.has(c.party_id)); } catch (e) { console.warn("sales collections", e); }
  const ordHtml = typeof seHomeOrders === "function" ? await seHomeOrders(pids) : "";
  const ok = cols.filter(c => c.status === "approved"), pend = cols.filter(c => c.status === "pending" || c.status === "hold");
  const sum = a => a.reduce((s, c) => s + c.amount, 0), byId = new Map(sc.parties.map(p => [p.id, p])), byAsm = new Map();
  sc.parties.forEach(p => { const k = p.asm || "—"; if (!byAsm.has(k)) byAsm.set(k, { k, parties: 0, amt: 0 }); byAsm.get(k).parties++; });
  ok.forEach(c => { const r = byAsm.get(byId.get(c.party_id)?.asm || "—"); if (r) r.amt += c.amount; });
  const top = sc.parties.map(p => ({ p, amt: sum(ok.filter(c => c.party_id === p.id)) })).filter(x => x.amt > 0).sort((a, b) => b.amt - a.amt);
  const asmRows = [...byAsm.values()].sort((a, b) => b.amt - a.amt);
  v.innerHTML += slSec("sum", `${slIco("home")} ${bi("এই মাস", "This month")}`, `<div class="mut sm">${esc(S.me.name || "")} · ${dmy(from)} → ${dmy(to)}</div><div class="mut xs" style="margin-top:4px">${slGroupsLine(sc.groups)}</div>
    <div class="dcx-stats s4" style="margin-top:10px">${slTile("t", "users", bi("আমার পার্টি", "My parties"), sc.parties.length, bi(`সক্রিয় ${sc.parties.filter(p => p.active).length}`, `${sc.parties.filter(p => p.active).length} active`))}
    ${slTile("a", "check", bi("অনুমোদিত কালেকশন", "Approved collection"), money0(sum(ok)), bi(`${ok.length} এন্ট্রি`, `${ok.length} entries`))}
    ${slTile("p", "clock", bi("অপেক্ষমাণ কালেকশন", "Pending collection"), money0(sum(pend)), bi(`${pend.length} এন্ট্রি`, `${pend.length} entries`))}
    ${slTile("h", "ledger", bi("পার্টি গ্রুপ", "Party groups"), sc.groups.length, bi("Admin দিয়েছেন", "given by the Admin"))}</div>`)
    + ordHtml
    + slSec("asm", `${slIco("users")} ${bi("ASM অনুযায়ী (এই মাস)", "By ASM (this month)")}`, `<div class="tw cards"><table><thead><tr><th>ASM</th><th class="r">${bi("পার্টি", "Parties")}</th><th class="r">${bi("অনুমোদিত", "Approved")}</th></tr></thead>
    <tbody>${asmRows.map((r, i) => `<tr${slX(i, 8)}><td>${esc(r.k)}</td><td class="r num">${r.parties}</td><td class="r num">${money0(r.amt)}</td></tr>`).join("")}</tbody></table></div>${slMore(asmRows.length, 8)}`)
    + slSec("top", `${slIco("check")} ${bi("সেরা পার্টি (এই মাসের কালেকশন)", "Top parties (this month's collection)")}`, top.length ? `<div class="tw cards"><table><thead><tr><th>${bi("পার্টি", "Party")}</th><th>ASM</th><th class="r">${bi("অনুমোদিত", "Approved")}</th></tr></thead>
    <tbody>${top.map((x, i) => `<tr${slX(i, 8)}><td>${esc(x.p.name)}</td><td>${esc(x.p.asm || "—")}</td><td class="r num">${money0(x.amt)}</td></tr>`).join("")}</tbody></table></div>${slMore(top.length, 8)}` : `<div class="mut sm">${bi("এই মাসে এখনো কোনো অনুমোদিত কালেকশন নেই।", "No approved collection this month yet.")}</div>`);
  rf();
}

/* v6.262 My parties: KPI cards (tap = filter), ASM / district / status filters, sort, search */
/* v6.263 My parties opens on the Tally group view (Group → sub-group → party ledger, like Tally's Group Summary); the list is the 2nd tab */
const slPvSeg = m => `<div class="pt-seg" role="tablist" aria-label="${bi("দেখার ধরন", "View")}">${[["tree", "ledger", bi("Tally গ্রুপ", "Tally groups")], ["list", "users", bi("পার্টি তালিকা", "Party list")], ["new", "plus", bi("নতুন পার্টি", "New party")]].map(([k, ic, l]) => `<button type="button" role="tab" data-slpv="${k}" aria-selected="${m === k}">${ico(ic)} ${l}</button>`).join("")}</div>`;
let SL_PV_NEW = false;   /* the New party tab is opened on purpose each time; Tally groups / Party list is remembered */
const slPvWire = () => { };
document.addEventListener("click", e => { const b = e.target.closest?.("[data-slpv]"); if (!b) return;
  if (b.dataset.slpv === "new") SL_PV_NEW = true; else { SL_PV_NEW = false; try { localStorage.setItem("nabiad_sl_pv", b.dataset.slpv); } catch { } }
  if (location.hash === "#/sparty") route(); else location.hash = "#/sparty"; });
async function vSalesParties(v) {
  if (SL_PV_NEW && typeof vPartyReqSales === "function") { SL_PV_NEW = false; return vPartyReqSales(v, head(bi("আমার পার্টি", "My parties"), `${slPvSeg("new")}<button class="btn" id="pq-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`)); }
  let m = "tree"; try { m = localStorage.getItem("nabiad_sl_pv") || "tree"; } catch { }
  return m === "list" ? slListView(v) : slTreeView(v);
}

async function slTreeView(v) {
  const L = "Nabiad Distribution Ltd.", F = { f: ptMonth0(today()), t: today(), q: "", zero: false };
  let open = null; try { open = JSON.parse(localStorage.getItem("nabiad_sl_tree") || "null"); } catch { }
  v.innerHTML = head(bi("আমার পার্টি", "My parties"), `${slPvSeg("tree")}<button class="btn" id="pg-pr" type="button">${ico("print")} PDF</button><button class="btn" id="pg-xl" type="button">${ico("dl")} Excel</button>`)
    + `<div class="card tbar"><div class="sl-gt">${seRange("pg")}<input class="in" id="pg-q" type="search" autocomplete="off" placeholder="${bi("গ্রুপ বা পার্টি খুঁজুন…", "Find a group or party…")}" aria-label="${bi("খুঁজুন", "Find")}">
      <button class="btn" id="pg-ea" type="button">${ico("plus")} ${bi("সব খুলুন", "Expand all")}</button><button class="btn" id="pg-ca" type="button">${ico("list")} ${bi("সব বন্ধ", "Collapse all")}</button>
      <label class="pt-tg"><input type="checkbox" id="pg-z"> ${bi("শূন্য লেজারও", "Zero ledgers")}</label></div><div class="mut xs" id="pg-cnt" style="margin-top:6px"></div></div>
    <div class="card flush"><div id="pg-out"><div style="padding:14px"><div class="skel"></div><div class="skel" style="width:70%"></div></div></div></div>`;
  slPvWire(v);
  const out = $("#pg-out", v), K = s => String(s || "").trim().toLowerCase();
  let co = L, groups = [], D = null, roots = [], flat = [];
  const c = await ptCompanies().catch(e => ({ error: e }));
  const cs = c?.data?.companies || []; if (cs.length && !cs.some(x => x.company === L)) co = cs[0].company;
  try { groups = await API.prGroups(); } catch (e) { console.warn("groups", e); }
  /* tree: assigned groups (depth 0) → sub-groups → ledgers; totals roll up; groups without a shown ledger drop out */
  function build() {
    const nodes = new Map(), node = (name, parent) => { const k = K(name); if (!nodes.has(k)) nodes.set(k, { name, parent, k, kids: [], leds: [] }); return nodes.get(k); };
    groups.forEach(g => node(g.grp, g.depth ? g.parent : null));
    nodes.forEach(n => { const p = n.parent && nodes.get(K(n.parent)); if (p && p !== n) p.kids.push(n); else n.top = true; });
    const other = { name: bi("অন্যান্য", "Other"), k: "\u0001other", kids: [], leds: [], top: true };
    D.rows.filter(r => F.zero || Math.abs(r.opening) > 0.004 || r.dr || r.cr).forEach(r => { const n = nodes.get(K(r.parent)) || (DEMO ? null : other); if (n) n.leds.push(r); });   /* live rows are already scoped; demo rows are not */
    const roll = n => { n.kids.forEach(roll); n.kids = n.kids.filter(x => x.n); n.kids.sort((a, b) => a.name.localeCompare(b.name)); n.leds.sort((a, b) => a.ledger.localeCompare(b.ledger));
      ["opening", "dr", "cr", "closing"].forEach(f => n[f] = n.leds.reduce((s, r) => s + r[f], 0) + n.kids.reduce((s, x) => s + x[f], 0)); n.n = n.leds.length + n.kids.reduce((s, x) => s + x.n, 0); };
    let top = [...nodes.values(), other].filter(n => n.top); top.forEach(roll); top = top.filter(n => n.n);
    roots = top.length === 1 && !top[0].leds.length ? top[0].kids : top;   /* one assigned group: start at its sub-groups, like Tally */
    if (!open) open = Object.fromEntries(roots.map(n => [n.k, 1]));
  }
  const save = () => { try { localStorage.setItem("nabiad_sl_tree", JSON.stringify(open)); } catch { } };
  const amt = n => n ? ptAmt(n) : "";
  function draw() {
    const q = K(F.q), hit = r => !q || K(r.ledger).includes(q), keep = n => !q || K(n.name).includes(q) || n.leds.some(hit) || n.kids.some(keep);
    flat = []; let h = "";
    const walk = (n, lv) => {
      if (!keep(n)) return; const on = q ? true : !!open[n.k], all = q && K(n.name).includes(q);
      flat.push({ lv, g: 1, name: n.name, r: n });
      h += `<tr class="sg-g sg-l${Math.min(lv, 4)}" data-gk="${esc(n.k)}"><td><button type="button" class="sg-tg" aria-expanded="${on}">${ico("chev")}</button><b>${typeof ivHl === "function" ? ivHl(n.name, F.q) : esc(n.name)}</b> <span class="mut xs">${n.n}</span></td><td class="r num">${ptBalH(n.opening)}</td><td class="r num">${drH(amt(n.dr))}</td><td class="r num">${crH(amt(n.cr))}</td><td class="r num">${ptBalH(n.closing)}</td></tr>`;
      if (!on) return;
      n.kids.forEach(x => walk(x, lv + 1));
      n.leds.filter(r => all || hit(r)).forEach(r => { flat.push({ lv: lv + 1, g: 0, name: r.ledger, r });
        h += `<tr class="sg-p sg-l${Math.min(lv + 1, 4)}" data-li="${flat.length - 1}"><td><span class="sg-lk">${typeof ivHl === "function" ? ivHl(r.ledger, F.q) : esc(r.ledger)}</span></td><td class="r num">${ptBalH(r.opening)}</td><td class="r num">${drH(amt(r.dr))}</td><td class="r num">${crH(amt(r.cr))}</td><td class="r num">${ptBalH(r.closing)}</td></tr>`; });
    };
    roots.forEach(n => walk(n, 0));
    const tot = f => roots.reduce((s, n) => s + n[f], 0), nL = roots.reduce((s, n) => s + n.n, 0);
    $("#pg-cnt", v).textContent = `${co} · ${dmy(F.f)} → ${dmy(F.t)} · ${bi(`${nL}টি লেজার`, `${nL} ledgers`)}`;
    out.innerHTML = roots.length ? `<div class="tw sg-tw"><table class="sg-t"><thead><tr><th>${bi("বিবরণ (গ্রুপ / পার্টি)", "Particulars (group / party)")}</th><th class="r">${bi("ওপেনিং", "Opening")}</th><th class="r">${drH(bi("ডেবিট", "Debit"))}</th><th class="r">${crH(bi("ক্রেডিট", "Credit"))}</th><th class="r">${bi("ক্লোজিং", "Closing")}</th></tr></thead>
      <tbody>${h}</tbody><tfoot><tr><td><b>${bi("মোট", "Grand total")}</b></td><td class="r num"><b>${ptBalH(tot("opening"))}</b></td><td class="r num"><b>${drH(amt(tot("dr")))}</b></td><td class="r num"><b>${crH(amt(tot("cr")))}</b></td><td class="r num"><b>${ptBalH(tot("closing"))}</b></td></tr></tfoot></table></div>`
      : `<div class="empty">${q ? bi("কিছু মেলেনি", "Nothing matches") : bi("এই সময়ে কোনো লেজার নেই", "No ledger in this period")}</div>`;
  }
  async function load() {
    F.t = F.t > today() ? today() : F.t;
    out.innerHTML = `<div style="padding:14px"><div class="skel"></div><div class="skel" style="width:70%"></div></div>`;
    const r = await ptBalances(co, F.f, F.t).catch(e => ({ error: e }));
    if (r.error) { out.innerHTML = `<div class="alert rd" style="margin:12px">${ptMissing(r.error) ? bi(`ফাংশন বসানো নেই: <code>${ptFile()}</code>`, `Function not installed: <code>${ptFile()}</code>`) : ptErr(r.error)}</div>`; return; }
    D = r.data; D.rows = (D.rows || []).map(x => ({ ...x, opening: +x.opening || 0, dr: +x.dr || 0, cr: +x.cr || 0, closing: +x.closing || 0 }));
    build(); draw();
  }
  const every = (on) => { const s = n => { open[n.k] = on ? 1 : 0; n.kids.forEach(s); }; open = {}; if (on) roots.forEach(s); save(); draw(); };
  out.onclick = e => {
    const g = e.target.closest("tr[data-gk]"); if (g && !F.q) { const k = g.dataset.gk; open[k] = open[k] ? 0 : 1; save(); draw(); return; }
    const p = e.target.closest("tr[data-li]"); if (p) { const x = flat[+p.dataset.li]; if (x) ptLedgerModal(co, x.r, F.f, F.t); }
  };
  let deb = 0; $("#pg-q", v).oninput = e => { clearTimeout(deb); deb = setTimeout(() => { F.q = e.target.value; if (D) draw(); }, 150); };
  $("#pg-z", v).onchange = e => { F.zero = e.target.checked; if (D) { build(); draw(); } };
  $("#pg-ea", v).onclick = () => every(true); $("#pg-ca", v).onclick = () => every(false);
  const fname = () => `My_parties_groups_${F.f}_${F.t}`, sum = f => roots.reduce((s, n) => s + n[f], 0);
  const pad = lv => "    ".repeat(lv);
  $("#pg-pr", v).onclick = () => { if (!flat.length) return toast(bi("ডাটা নেই", "No data"), "err");
    const body = repBox(esc(co), ["~" + bi("বিবরণ", "Particulars"), bi("ওপেনিং", "Opening"), drH(bi("ডেবিট", "Debit")), crH(bi("ক্রেডিট", "Credit")), bi("ক্লোজিং", "Closing")],
      flat.map(x => `<tr${x.g ? ' style="font-weight:700"' : ""}><td>${pad(x.lv)}${x.g ? "" : "<i>"}${esc(x.name)}${x.g ? "" : "</i>"}</td><td class="r">${ptBalH(x.r.opening)}</td><td class="r">${drH(amt(x.r.dr))}</td><td class="r">${crH(amt(x.r.cr))}</td><td class="r">${ptBalH(x.r.closing)}</td></tr>`).join(""),
      `<tr class="tot"><td><b>${bi("মোট", "Grand total")}</b></td><td class="r"><b>${ptBalH(sum("opening"))}</b></td><td class="r"><b>${drH(amt(sum("dr")))}</b></td><td class="r"><b>${crH(amt(sum("cr")))}</b></td><td class="r"><b>${ptBalH(sum("closing"))}</b></td></tr>`);
    printSheet(repSheet("sg-sheet", bi("গ্রুপ সারাংশ (আমার পার্টি)", "Group summary (my parties)"), F.f, F.t, repKpi([[bi("ওপেনিং", "Opening"), ptBalH(sum("opening"))], [bi("ডেবিট", "Debit"), drH(ptAmt(sum("dr")))], [bi("ক্রেডিট", "Credit"), crH(ptAmt(sum("cr")))], [bi("ক্লোজিং", "Closing"), ptBalH(sum("closing"))]]), body), fname()); };
  $("#pg-xl", v).onclick = () => { if (!flat.length) return toast(bi("ডাটা নেই", "No data"), "err");
    exportXlsx({ Groups: [["Particulars", "Type", "Level", "Opening (Dr-/Cr+)", "Debit", "Credit", "Closing (Dr-/Cr+)", "Side"], ...flat.map(x => [pad(x.lv) + x.name, x.g ? "Group" : "Party ledger", x.lv, x.r.opening, x.r.dr, x.r.cr, x.r.closing, ptSide(x.r.closing) || "Nil"]), ["Grand total", "", "", sum("opening"), sum("dr"), sum("cr"), sum("closing"), ptSide(sum("closing")) || "Nil"]] }, fname() + ".xlsx"); };
  seRangeWire(v, "pg", F, { m: "month", d: today() }, load); load();
}

async function slListView(v) {
  v.innerHTML = head(bi("আমার পার্টি", "My parties"), slPvSeg("list"));
  slPvWire(v);
  const sc = await slScope();
  if (!sc.parties.length) return slNoGroups(v);
  const pids = new Set(sc.parties.map(p => p.id)), amt = new Map();
  try { (await API.dcolRange(slMonth0(), today())).forEach(c => { if (c.status === "approved" && pids.has(c.party_id)) amt.set(c.party_id, (amt.get(c.party_id) || 0) + c.amount); }); } catch (e) { console.warn("sales collections", e); }
  const phone = p => { const d = String(p.phone || "").replace(/\D/g, ""); if (!d) return `<span class="mut">—</span>`; const wa = d.length === 11 && d.startsWith("01") ? "88" + d : d;
    return `<a href="tel:${esc(d)}">${esc(p.phone)}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`; };
  const P = sc.parties, A = p => amt.get(p.id) || 0, uniq = f => [...new Set(P.map(f))].sort((x, y) => x.localeCompare(y));
  const opts = (l, all) => `<option value="">${all}</option>` + l.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("");
  const nCol = P.filter(p => A(p) > 0).length, tile = (st, cls, ic, lab, val, sub) => `<button type="button" class="dcx-stat ${cls}" data-st="${st}" aria-pressed="false"><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></button>`;
  v.innerHTML += `<div class="card tbar sl-pf"><div class="dcx-stats s4">${tile("", "t", "users", bi("সব পার্টি", "All parties"), P.length, bi(`${sc.groups.length}টি গ্রুপ`, `${sc.groups.length} groups`))}
    ${tile("on", "h", "check", bi("সক্রিয়", "Active"), P.filter(p => p.active).length, bi(`বন্ধ ${P.filter(p => !p.active).length}`, `${P.filter(p => !p.active).length} inactive`))}
    ${tile("col", "a", "coins", bi("এই মাসে কালেকশন", "Collected this month"), nCol, "৳ " + money0(P.reduce((s, p) => s + A(p), 0)))}
    ${tile("nocol", "p", "clock", bi("এই মাসে কালেকশন নেই", "No collection this month"), P.length - nCol, bi("ফলো-আপ দরকার", "need a follow-up"))}</div>
    <div class="sl-flt"><input class="in" id="sl-q" type="search" placeholder="${bi("পার্টি, ASM, জেলা বা ফোন খুঁজুন…", "Search party, ASM, district or phone…")}" aria-label="${bi("পার্টি খুঁজুন", "Search parties")}" autocomplete="off">
    <select class="in" id="sl-asm" aria-label="ASM">${opts(uniq(p => p.asm || "—"), bi("সব ASM", "All ASMs"))}</select>
    <select class="in" id="sl-ds" aria-label="${bi("জেলা", "District")}">${opts(uniq(p => p.district || "—"), bi("সব জেলা", "All districts"))}</select>
    <select class="in" id="sl-st" aria-label="${bi("অবস্থা", "Status")}"><option value="">${bi("সব অবস্থা", "Any status")}</option><option value="on">${bi("সক্রিয়", "Active")}</option><option value="off">${bi("বন্ধ", "Inactive")}</option><option value="col">${bi("কালেকশন হয়েছে", "Collected")}</option><option value="nocol">${bi("কালেকশন নেই", "No collection")}</option><option value="ph">${bi("ফোন আছে", "Has phone")}</option></select>
    <select class="in" id="sl-so" aria-label="${bi("সাজান", "Sort")}"><option value="name">${bi("নাম A → Z", "Name A → Z")}</option><option value="-name">${bi("নাম Z → A", "Name Z → A")}</option><option value="-amt">${bi("কালেকশন বেশি → কম", "Collection high → low")}</option><option value="amt">${bi("কালেকশন কম → বেশি", "Collection low → high")}</option><option value="asm">ASM</option><option value="district">${bi("জেলা", "District")}</option></select>
    <button class="btn" id="sl-rs" type="button">${ico("refresh")} ${bi("রিসেট", "Reset")}</button></div><div class="mut xs" id="sl-n" style="margin-top:6px"></div></div>
    <div class="card"><div class="tw cards"><table><thead><tr><th>${bi("পার্টি", "Party")}</th><th>ASM</th><th>${bi("জেলা", "District")}</th><th>${bi("ফোন", "Phone")}</th><th class="r">${bi("এই মাসে অনুমোদিত", "Approved this month")}</th></tr></thead><tbody id="sl-b"></tbody></table></div></div>`;
  const g = id => $("#" + id, v), stOk = { on: p => p.active, off: p => !p.active, col: p => A(p) > 0, nocol: p => !A(p), ph: p => !!String(p.phone || "").trim() };
  const cmp = { name: (x, y) => x.name.localeCompare(y.name), amt: (x, y) => A(x) - A(y) || x.name.localeCompare(y.name), asm: (x, y) => (x.asm || "").localeCompare(y.asm || "") || x.name.localeCompare(y.name), district: (x, y) => (x.district || "").localeCompare(y.district || "") || x.name.localeCompare(y.name) };
  const draw = () => {
    const q = slNorm(g("sl-q").value), asm = g("sl-asm").value, ds = g("sl-ds").value, st = g("sl-st").value, so = g("sl-so").value, k = so.replace("-", "");
    const rows = P.filter(p => (!q || [p.name, p.asm, p.district, p.phone].some(x => slNorm(x).includes(q))) && (!asm || (p.asm || "—") === asm) && (!ds || (p.district || "—") === ds) && (!st || stOk[st](p)))
      .sort((x, y) => (so[0] === "-" ? -1 : 1) * cmp[k](x, y));
    $$(".sl-pf [data-st]", v).forEach(b => { const on = b.dataset.st === st; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    g("sl-n").textContent = bi(`${rows.length} / ${P.length} পার্টি`, `${rows.length} / ${P.length} parties`) + (rows.length ? " · ৳ " + money0(rows.reduce((s, p) => s + A(p), 0)) : "");
    g("sl-b").innerHTML = rows.length ? rows.map(p => `<tr class="${p.active ? "" : "off"}"><td>${esc(p.name)}</td><td>${esc(p.asm || "—")}</td><td>${esc(p.district || "—")}</td><td>${phone(p)}</td><td class="r num">${money0(A(p))}</td></tr>`).join("")
      : `<tr><td colspan="5" class="mut">${bi("কোনো পার্টি মেলেনি", "No party matches")}</td></tr>`;
  };
  g("sl-q").oninput = draw; ["sl-asm", "sl-ds", "sl-st", "sl-so"].forEach(id => g(id).onchange = draw);
  $$(".sl-pf [data-st]", v).forEach(b => b.onclick = () => { g("sl-st").value = b.dataset.st === g("sl-st").value ? "" : b.dataset.st; draw(); });
  g("sl-rs").onclick = () => { g("sl-q").value = ""; ["sl-asm", "sl-ds", "sl-st"].forEach(id => g(id).value = ""); g("sl-so").value = "name"; draw(); };
  draw();
}

/* My ledgers: the Parties page's Tally ledger view, limited by the database to the ledgers under this login's Party groups */
async function vSalesLedger(v) { return ptTallyView(v, ""); }
