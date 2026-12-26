#!/usr/bin/env node
/* Edge Function rar-ai-ask with a fake Supabase and a fake RAR-AI: no network, made-up names and keys.
 * Checks: who may ask; a private question never reaches RAR-AI; nothing about the user is sent on; every failure is a quiet "off";
 * the chat's last lines and the app's facts go on only without amounts, numbers, addresses or party names (T165). */
import { handler, namesParty } from "../../supabase/functions/rar-ai-ask/handler.js";
import { hasPrivateData } from "../../supabase/functions/rar-ai-ask/private-data.js";
let bad = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${c ? "" : " " + JSON.stringify(x)}`); if (!c) bad++; };
const jwt = aal => "Bearer h." + Buffer.from(JSON.stringify({ sub: "u1", email: "demo@example.test", aal })).toString("base64url") + ".s";
const json = (b, status = 200) => new Response(JSON.stringify(b), { status });

function world({ role = "admin", roles = "admin", user = { id: "u1", email: "demo@example.test" }, userStatus = 200, names = ["Alpha Traders", "Golden Star Store & Co"], namesStatus = 200, rar = () => json({ data: { answer: "Folder A.", notes: ["Demo rules"], model: "m" } }), secrets = true } = {}) {
  const env = { SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon", RAR_AI_ROLES: roles, ...(secrets && { RAR_AI_URL: "https://rar.test/api/v1/children/ask", RAR_AI_CLIENT_ID: "id", RAR_AI_CLIENT_SECRET: "secret" }) };
  const out = [], waits = [];
  const h = handler({ env: k => env[k], wait: async ms => void waits.push(ms), fetch: async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(user, userStatus);
    if (url.endsWith("/rpc/my_role")) return json(role);
    if (url.includes("/dist_parties")) { const from = +new URL(url).searchParams.get("offset"); return json(names.slice(from, from + 1000).map(name => ({ name })), namesStatus); }
    if (url.startsWith("https://rar.test/")) { out.push({ url, headers: init.headers, body: init.body, redirect: init.redirect }); return rar(out.length); }
    throw new Error("unexpected " + url);
  } });
  const ask = async (question, over = {}) => { const r = await h(new Request("https://fn.test/", { method: "POST", headers: { authorization: jwt(over.aal || "aal1"), apikey: "pub" }, body: over.raw ?? JSON.stringify({ question, lang: over.lang || "bn", ...over.more }) })); return { code: r.status, ...(await r.json()) }; };
  return { ask, out, waits, h };
}
const Q = "Lab report কোথায় রাখি?";

{ const w = world(), r = await w.ask(Q);
  ok(r.status === "answer" && r.answer === "Folder A." && r.note === "Demo rules", "an allowed user gets the answer and its note", r);
  ok(w.out.length === 1 && w.out[0].body === JSON.stringify({ question: Q, lang: "bn", role: "admin" }) && w.out[0].redirect === "manual", "only the question, the language and the role are sent on", w.out);
  ok(!/demo@|u1|Bearer|pub/.test(JSON.stringify(w.out)), "no user, session or app key is sent on"); }
{ const w = world({ role: "staff", roles: "admin,boss,staff" }), turns = [{ who: "user", text: "Lab report কোথায় রাখি?" }, { who: "bot", text: "আজকের কালেকশন ৳ 12,500" }, { who: "user", text: "Alpha Traders কোথায়?" }, { who: "bot", text: "Report পেজে" }, { who: "x", text: "hi" }, { who: "user", text: 5 }];
  const facts = [{ text: "App: Finance Suite" }, { text: "Call 01712-345678" }, { text: "golden star store & co is a party" }, { text: "y".repeat(450) }, { id: 3, text: "Pages: Cash Book" }];
  const r = await w.ask("ওটা কোন folder-এ?", { more: { turns, facts, role: "admin", user: "u1" } }), b = JSON.parse(w.out[0]?.body || "{}");
  ok(r.status === "answer" && b.role === "staff" && !("user" in b), "the role comes from the database, not from the page", b);
  ok(JSON.stringify(b.turns) === JSON.stringify([{ who: "user", text: "Lab report কোথায় রাখি?" }, { who: "bot", text: "Report পেজে" }]), "only the chat lines with no amount, number or party name go on", b.turns);
  ok(b.facts.length === 3 && b.facts[1].text.length === 400 && b.facts.every(f => !("id" in f)) && !/01712|golden/i.test(JSON.stringify(b.facts)), "facts: private ones dropped, each cut to 400, nothing else of them sent", b.facts); }
{ const w = world({ role: "boss", roles: "boss" }), many = Array.from({ length: 30 }, (_, i) => ({ who: "user", text: "line " + "abcdefghijklmnopqrstuvwxyz"[i % 26] })), big = Array.from({ length: 30 }, () => ({ text: "z".repeat(400) }));
  await w.ask(Q, { more: { turns: many, facts: big } }); const b = JSON.parse(w.out[0].body);
  ok(b.role === "admin" && b.turns.length === 6 && b.turns[5].text === "line d" && b.facts.length === 15, "boss asks as admin; the last 6 lines; facts stop at 6000 characters", [b.role, b.turns.length, b.facts.length]); }
{ const w = world(); await w.ask(Q, { more: { turns: "x", facts: { text: "y" } } }); ok(w.out[0].body === JSON.stringify({ question: Q, lang: "bn", role: "admin" }), "turns or facts of the wrong shape are left out", w.out[0].body); }
{ const w = world({ userStatus: 401 }); ok((await w.ask(Q)).code === 401 && !w.out.length, "no valid session: refused"); }
for (const [role, roles] of [["staff", "admin"], ["sales", "admin,boss,staff"], [null, "admin"], ["admin", ""]]) { const w = world({ role, roles }); ok((await w.ask(Q)).status === "off" && !w.out.length, `role ${role} with RAR_AI_ROLES "${roles}": off`); }
{ const user = { id: "u1", factors: [{ status: "verified" }] }, w = world({ user }); ok((await w.ask(Q)).code === 403 && (await w.ask(Q, { aal: "aal2" })).status === "answer" && w.out.length === 1, "2FA user: the session must have passed 2FA"); }
{ const w = world({ names: [...Array(1000).fill("x"), "Alpha Traders", "Golden Star Store & Co"] });
  for (const q of ["Alpha Traders-এর নিয়ম কী?", "alpha  traders er rule ki", "Golden Star কে?", "৫০০ টাকা কে দেবে?", "01712-345678 কার?", "a@b.co কার?", "২ লাখ কোথায়?"]) ok((await w.ask(q)).status === "private", `stays here: ${q}`);
  ok(!w.out.length, "none of them reached RAR-AI", w.out); }
ok(!namesParty("alphabet traders list", ["Alpha Traders"]) && !namesParty("new rule?", ["New"]) && !hasPrivateData("office 11:00 টায়?"), "ordinary words are not a party or a number");
{ const w = world({ namesStatus: 500 }); ok((await w.ask(Q)).status === "off" && !w.out.length, "the party list cannot be read: the question stays here"); }
{ const w = world({ secrets: false }); ok((await w.ask(Q)).status === "off" && !w.out.length, "no key set: off"); }
{ const w = world(); ok((await w.ask("")).code === 400 && (await w.ask("x".repeat(501))).code === 400 && (await w.ask("", { raw: "{" })).code === 400 && !w.out.length, "empty, too long and broken requests are refused"); }
{ const w = world({ rar: n => n < 3 ? json({ error: { code: "BUSY" } }, 409) : json({ data: { answer: null, notes: [], model: null } }) }); ok((await w.ask(Q)).status === "unknown" && w.waits.length === 2, "busy: tried again, then the notes do not know", w.waits); }
{ const w = world({ rar: () => json({ error: { code: "BUSY" } }, 409) }); ok((await w.ask(Q)).status === "busy" && w.out.length === 3, "still busy after three tries"); }
console.error = () => {};
for (const [code, http, want] of [["PROVIDER_EMPTY", 502, "unknown"], ["LOCAL_QUOTA", 429, "limit"], ["PROVIDER_RATE_LIMIT", 429, "busy"], ["P3_BLOCKED", 422, "private"], ["FORBIDDEN", 403, "off"], ["PROVIDER_ERROR", 502, "off"]]) { const w = world({ rar: () => json({ error: { code } }, http) }); ok((await w.ask(Q)).status === want && w.out.length === 1, `${code}: ${want}, one try`); }
{ const w = world({ rar: () => new Response("<html>login</html>", { status: 302 }) }); ok((await w.ask(Q)).status === "off", "Access sends a login page: off"); }
{ const w = world({ rar: () => { throw new Error("down"); } }); ok((await w.ask(Q)).status === "off", "RAR-AI is away: off"); }
{ const r = await world().h(new Request("https://fn.test/", { method: "OPTIONS" })); ok(r.status === 204 && r.headers.get("access-control-allow-origin") === "https://app.nabiad.com", "only the app's own address may read the answer"); }
console.log(bad ? `\n${bad} FAILED` : "\nrar-ai-ask test OK"); process.exit(bad ? 1 : 0);
