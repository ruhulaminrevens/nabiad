/* NABIAD Sales Team (v6.247, phase 1): pages for the 'sales' login (Distribution SM / ASM / RSM).
   The database decides what a sales login can read (schema_sales_role.sql: own team's parties, their collections and
   orders). These pages narrow again on the client so the Admin "view as user" preview shows the same thing.
   Loaded last (uses dpLoad, DASM, DPARTY, salesBelow, dcRow from collection.js and head, money0, ico from app.js). */

Object.assign(ROUTES, {
  shome: { t: "সেলস হোম", ic: "home", roles: "r", sec: "sales", f: () => vSalesHome },
  sparty: { t: "আমার পার্টি", ic: "users", roles: "r", sec: "sales", f: () => vSalesParties }
});

const slNorm = s => String(s || "").trim().toLowerCase();
const slMonth0 = () => today().slice(0, 8) + "01";
const SL_LEVEL = { RSM: "RSM", ASM: "ASM", SM: "SM" };

/* the signed-in person, their team (self + everyone below) and the parties of that team */
async function slScope() {
  const [parties] = await Promise.all([dpLoad(true)]);
  const asms = DASM || [];
  let pid = S.me.sales_person_id || null;
  if (!pid && DEMO) pid = (asms.find(a => a.level === "RSM") || asms.find(a => a.active) || {}).id || null;   /* demo: first RSM stands in */
  const person = asms.find(a => a.id === pid) || null;
  if (!person) return { person: null, team: [], parties: [] };
  const ids = new Set([person.id, ...salesBelow(asms, person.id)]);
  const team = asms.filter(a => ids.has(a.id));
  const names = new Set(team.map(a => slNorm(a.name)));
  return { person, team, parties: parties.filter(p => names.has(slNorm(p.asm))) };
}

function slNotLinked(v) {
  v.innerHTML += `<div class="card empty"><b>${bi("আপনার login এখনো কোনো সেলস পার্সনের সাথে লিংক করা হয়নি।", "Your login is not linked to a sales person yet.")}</b>
    <div class="mut sm" style="margin-top:6px">${bi("Admin → Users → \"সেলস পার্সন\" থেকে লিংক করলে এখানে আপনার পার্টি দেখাবে।", "Ask the Admin to link it in Admin → Users → \"Sales person\"; your parties then show here.")}</div></div>`;
}

const slTile = (cls, ic, lab, val, sub) => `<div class="dcx-stat ${cls}"><span class="si">${ico(ic)}</span><span class="tx"><small>${lab}</small><b class="num">${val}</b><i>${sub}</i></span></div>`;

async function vSalesHome(v) {
  v.innerHTML = head(bi("সেলস হোম", "Sales home"), `<button class="btn" id="sl-rf" type="button">${ico("refresh")} ${bi("রিফ্রেশ", "Refresh")}</button>`);
  const sc = await slScope();
  $("#sl-rf", v).onclick = () => route();
  if (!sc.person) return slNotLinked(v);
  const from = slMonth0(), to = today(), pids = new Set(sc.parties.map(p => p.id));
  let cols = [];
  try { cols = (await API.dcolRange(from, to)).filter(c => pids.has(c.party_id)); } catch (e) { console.warn("sales collections", e); }
  const ok = cols.filter(c => c.status === "approved"), pend = cols.filter(c => c.status === "pending" || c.status === "hold");
  const sum = a => a.reduce((s, c) => s + c.amount, 0);
  const byAsm = new Map(sc.team.map(a => [slNorm(a.name), { a, parties: 0, amt: 0 }]));
  sc.parties.forEach(p => { const r = byAsm.get(slNorm(p.asm)); if (r) r.parties++; });
  ok.forEach(c => { const p = sc.parties.find(x => x.id === c.party_id), r = p && byAsm.get(slNorm(p.asm)); if (r) r.amt += c.amount; });
  const top = [...sc.parties.map(p => ({ p, amt: sum(ok.filter(c => c.party_id === p.id)) }))].filter(x => x.amt > 0).sort((a, b) => b.amt - a.amt).slice(0, 8);
  v.innerHTML += `<div class="card tbar"><div class="mut sm">${esc(sc.person.name)}${sc.person.level ? ` · ${SL_LEVEL[sc.person.level] || esc(sc.person.level)}` : ""} · ${bi("এই মাস", "This month")} ${dmy(from)} → ${dmy(to)}</div>
    <div class="dcx-stats s4" style="margin-top:10px">${slTile("t", "users", bi("আমার পার্টি", "My parties"), sc.parties.length, bi(`সক্রিয় ${sc.parties.filter(p => p.active).length}`, `${sc.parties.filter(p => p.active).length} active`))}
    ${slTile("a", "check", bi("অনুমোদিত কালেকশন", "Approved collection"), money0(sum(ok)), bi(`${ok.length} এন্ট্রি`, `${ok.length} entries`))}
    ${slTile("p", "clock", bi("অপেক্ষমাণ কালেকশন", "Pending collection"), money0(sum(pend)), bi(`${pend.length} এন্ট্রি`, `${pend.length} entries`))}
    ${slTile("h", "net", bi("টিম", "Team"), sc.team.length, bi("আপনিসহ", "incl. you"))}</div></div>
    <div class="card"><h3>${bi("টিম অনুযায়ী (এই মাস)", "By team member (this month)")}</h3><div class="tw cards"><table><thead><tr><th>${bi("নাম", "Name")}</th><th>${bi("লেভেল", "Level")}</th><th class="r">${bi("পার্টি", "Parties")}</th><th class="r">${bi("অনুমোদিত", "Approved")}</th></tr></thead>
    <tbody>${[...byAsm.values()].sort((a, b) => b.amt - a.amt).map(r => `<tr><td>${esc(r.a.name)}</td><td>${esc(r.a.level || "—")}</td><td class="r num">${r.parties}</td><td class="r num">${money0(r.amt)}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><h3>${bi("সেরা পার্টি (এই মাসের কালেকশন)", "Top parties (this month's collection)")}</h3>${top.length ? `<div class="tw cards"><table><thead><tr><th>${bi("পার্টি", "Party")}</th><th>ASM</th><th class="r">${bi("অনুমোদিত", "Approved")}</th></tr></thead>
    <tbody>${top.map(x => `<tr><td>${esc(x.p.name)}</td><td>${esc(x.p.asm)}</td><td class="r num">${money0(x.amt)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="mut sm">${bi("এই মাসে এখনো কোনো অনুমোদিত কালেকশন নেই।", "No approved collection this month yet.")}</div>`}</div>`;
}

async function vSalesParties(v) {
  v.innerHTML = head(bi("আমার পার্টি", "My parties"));
  const sc = await slScope();
  if (!sc.person) return slNotLinked(v);
  const from = slMonth0(), pids = new Set(sc.parties.map(p => p.id)), amt = new Map();
  try { (await API.dcolRange(from, today())).forEach(c => { if (c.status === "approved" && pids.has(c.party_id)) amt.set(c.party_id, (amt.get(c.party_id) || 0) + c.amount); }); } catch (e) { console.warn("sales collections", e); }
  const phone = p => { const d = String(p.phone || "").replace(/\D/g, ""); if (!d) return `<span class="mut">—</span>`; const wa = d.length === 11 && d.startsWith("01") ? "88" + d : d;
    return `<a href="tel:${esc(d)}">${esc(p.phone)}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`; };
  v.innerHTML += `<div class="card tbar"><input class="in" id="sl-q" type="search" placeholder="${bi("পার্টি, ASM বা জেলা খুঁজুন…", "Search party, ASM or district…")}" autocomplete="off"><div class="mut xs" id="sl-n" style="margin-top:6px"></div></div>
    <div class="card"><div class="tw cards"><table><thead><tr><th>${bi("পার্টি", "Party")}</th><th>ASM</th><th>${bi("জেলা", "District")}</th><th>${bi("ফোন", "Phone")}</th><th class="r">${bi("এই মাসে অনুমোদিত", "Approved this month")}</th></tr></thead><tbody id="sl-b"></tbody></table></div></div>`;
  const draw = () => {
    const q = slNorm($("#sl-q", v).value), rows = sc.parties.filter(p => !q || [p.name, p.asm, p.district].some(x => slNorm(x).includes(q)));
    $("#sl-n", v).textContent = bi(`${rows.length} / ${sc.parties.length} পার্টি`, `${rows.length} / ${sc.parties.length} parties`);
    $("#sl-b", v).innerHTML = rows.length ? rows.map(p => `<tr class="${p.active ? "" : "off"}"><td>${esc(p.name)}</td><td>${esc(p.asm)}</td><td>${esc(p.district || "—")}</td><td>${phone(p)}</td><td class="r num">${money0(amt.get(p.id) || 0)}</td></tr>`).join("")
      : `<tr><td colspan="5" class="mut">${bi("কোনো পার্টি মেলেনি", "No party matches")}</td></tr>`;
  };
  $("#sl-q", v).oninput = draw; draw();
}
