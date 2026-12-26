#!/usr/bin/env node
/* RAR-AI bot in the live configuration — mocked Supabase client, no network, no real data.
 * The fake server keeps bot_messages outside the browser and, like the real policy, returns only the caller's rows
 * (the policy itself is tested in tests/db/bot-chat-test.sql).
 * Checks: the bot stays away without the table and for a sales login; each user gets only their own chat; nothing of a chat
 * is left on the device; a line that could not be saved is saved later, once and in order; a reminder is saved once.
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", "..");
const CONFIG = 'window.NABIAD_CONFIG = { SUPABASE_URL: "https://mock.invalid", SUPABASE_ANON_KEY: "mock", START_DATE: "2026-11-14" };';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const fails = [], ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${c ? "" : " " + JSON.stringify(x)}`); if (!c) fails.push(m); };

const MOCK = `window.supabase = { createClient() {
  const ME = window.__ME;
  const chain = table => { const o = {}, q = { table, op: "select" };
    for (const m of ["select","neq","order","range","limit","in","gte","lte","lt","gt","is","not","or","filter","match","ilike","like","contains"]) o[m] = () => o;
    for (const m of ["insert","update","upsert","delete"]) o[m] = (row, opt) => { q.op = m; q.row = row; q.opt = opt; return o; };
    o.eq = (k, v) => { (q.eq ||= {})[k] = v; return o; };
    const run = one => table === "profiles" ? Promise.resolve(one ? { data: ME, error: null } : { data: [], error: null })
      : table === "bot_messages" || table === "reminders" ? window.__db(JSON.parse(JSON.stringify(q)), ME.id).then(r => one && Array.isArray(r.data) ? { ...r, data: r.data[0] ?? null } : r)
      : Promise.resolve(one ? { data: null, error: null } : { data: [], error: null, count: 0 });
    o.maybeSingle = o.single = () => run(true); o.then = (a, b) => run(false).then(a, b);
    return o; };
  return { from: chain, rpc: async () => ({ data: null, error: null }), functions: { invoke: async (name, o) => window.__ask ? window.__ask(name, o.body) : ({ data: null, error: null }) },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null }), upload: async () => ({}) }) },
    auth: { getSession: async () => ({ data: { session: { user: { id: ME.id }, access_token: "x" } }, error: null }), getUser: async () => ({ data: { user: { id: ME.id } }, error: null }),
      signOut: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2", nextLevel: "aal2", currentAuthenticationMethods: [] }, error: null }), listFactors: async () => ({ data: { totp: [{ id: "f1", status: "verified" }], all: [] }, error: null }) } } };
} };`;
function serve() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]), js = s => { res.writeHead(200, { "content-type": TYPES[".js"] }); res.end(s); };
    if (u.endsWith("/config.js")) return js(CONFIG); if (u.endsWith("/vendor/supabase.js")) return js(MOCK);
    const f = path.join(ROOT, u === "/" ? "index.html" : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}
const USER = (id, name, role) => ({ id, email: id + "@example.test", name, role, active: true, edit_days: 0, module_access: null, sales_person_id: null });

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
  const DB = { chat: [], rem: [], table: true, down: false };
  const db = (q, me) => {
    const no = (code, message) => ({ data: null, error: { code, message } });
    if (DB.down) return no("", "Failed to fetch");
    if (q.table === "reminders") { if (q.op !== "insert") return { data: DB.rem.filter(r => r.user === me), error: null }; if (DB.rem.some(r => r.id === q.row.id)) return no("23505", "duplicate key"); DB.rem.push({ ...q.row, user: me, done: false }); return { data: [q.row], error: null }; }
    if (!DB.table) return no("PGRST205", "Could not find the table 'public.bot_messages' in the schema cache");
    const mine = DB.chat.filter(r => r.user_id === me);
    if (q.op === "select") return { data: [...mine].reverse().slice(0, 100), error: null };
    if (q.op === "upsert") { if (q.row.user_id || !q.opt?.ignoreDuplicates) return no("42501", "permission denied"); if (!DB.chat.some(r => r.id === q.row.id)) DB.chat.push({ ...q.row, user_id: me, at: new Date().toISOString() }); return { data: null, error: null }; }
    if (q.op === "update") { if (Object.keys(q.row).join() !== "meta") return no("42501", "permission denied"); mine.filter(r => r.id === q.eq.id).forEach(r => { r.meta = q.row.meta; }); return { data: null, error: null }; }
    if (q.op === "delete") { if (q.eq?.user_id !== me) return no("42501", "permission denied"); DB.chat = DB.chat.filter(r => r.user_id !== me); return { data: null, error: null }; }
    return no("42501", "permission denied");
  };
  /* one browser profile, like a shared office PC: only the signed-in user changes */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await ctx.exposeFunction("__db", db); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const signIn = async user => {
    const page = await ctx.newPage(); page.errs = []; page.bot = 0; page.on("pageerror", e => page.errs.push(e.message)); page.on("request", r => { if (/rarbot\.js/.test(r.url())) page.bot++; });
    await page.addInitScript(u => { window.__ME = u; localStorage.setItem("nabiad_lang", "bn"); }, user); await page.goto(base); await page.waitForSelector(".shell"); await page.evaluate(() => localStorage.setItem(WN_KEY, RELEASE_NOTES[0].v)); return page;
  };
  const bot = page => page.locator("#bot").waitFor({ state: "visible", timeout: 8000 });
  const settle = page => page.waitForFunction(() => { const m = document.getElementById("rarbot").shadowRoot.querySelectorAll("#log .m"); return m.length && !m[m.length - 1].textContent.startsWith("…"); });
  const say = async (page, q) => { const n = await page.locator("#log .m").count(); await page.fill("#q", q); await page.keyboard.press("Enter"); await page.waitForFunction(k => document.getElementById("rarbot").shadowRoot.querySelectorAll("#log .m").length >= k, n + 2); await settle(page); await page.waitForTimeout(150); return page.locator("#log .m").last().innerText(); };
  const A = USER("u-ruhul", "Ruhul", "admin"), F = USER("u-foysal", "Foysal", "staff"), bodies = u => DB.chat.filter(r => r.user_id === u.id).map(r => r.body);
  try {
    DB.table = false; let page = await signIn(A); await page.waitForTimeout(2300); ok(page.bot === 1 && !await page.locator("#bot").isVisible() && !page.errs.length, "table not applied yet: no bot, no errors", [page.bot, page.errs]); await page.close(); DB.table = true;
    page = await signIn(USER("u-sales", "Seller", "sales")).catch(() => null);
    if (page) { await page.waitForTimeout(2300); ok(page.bot === 0, "sales login: the bot file is not requested"); await page.close(); } else ok(true, "sales login: stopped at its own gate, no bot");

    page = await signIn(F); await bot(page); await page.click("#bot"); await settle(page); await page.waitForTimeout(150);
    ok(bodies(F).length === 1 && bodies(F)[0].includes("Foysal!"), "Foysal is greeted by name and the greeting is kept on the server", bodies(F));
    await say(page, "গোপন কথা 777"); ok(bodies(F).length === 3 && bodies(F)[1] === "গোপন কথা 777", "each line is saved in order", bodies(F));
    DB.down = true; await say(page, "লাইন 888"); ok(bodies(F).length === 3, "server away: nothing saved yet"); DB.down = false;
    await say(page, "লাইন 999"); const b = bodies(F); ok(b.length === 7 && b[3] === "লাইন 888" && b[5] === "লাইন 999" && new Set(DB.chat.map(r => r.id)).size === 7, "the missed lines follow later, once and in order", b);
    let t = await say(page, "কাল সকাল ১০টায় চেক জমা দেওয়ার কথা মনে করিয়ে দিও"); ok(DB.rem.length === 0 && t.includes("Approve"), "a reminder is only a draft before Approve", t);
    await page.locator("#log .bt.pri").dblclick(); await page.waitForTimeout(400); ok(DB.rem.length === 1 && DB.rem[0].user === F.id && DB.rem[0].for_role === "me" && DB.chat.at(-1).meta.done === "ok", "Approve saves one reminder and the chat remembers it", [DB.rem, DB.chat.at(-1)]);
    const left = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })); ok(!/গোপন|লাইন 888|লাইন 999/.test(left) && !left.includes("nabiad_bot_log_"), "nothing of the chat is kept on the device"); ok(!page.errs.length, "no page errors", page.errs); await page.close();

    page = await signIn(A); await bot(page); await page.click("#bot"); await settle(page); t = await page.locator("#log").innerText();
    ok(t.includes("Ruhul!") && !/777|888|999|Foysal/.test(t), "Ruhul on the same PC does not see that chat", t); await page.close();
    page = await signIn(F); await bot(page); await page.click("#bot"); await settle(page); t = await page.locator("#log").innerText();
    ok(/777[^]*888[^]*999/.test(t) && t.includes("সেভ হয়েছে") && !t.includes("Ruhul"), "Foysal's own chat goes on at the next sign-in", t);
    ok(!t.includes("আবার স্বাগতম") && bodies(F).filter(x => x.includes("Foysal!")).length === 1, "the same day again, as on another device: no second welcome", bodies(F)); await page.close();
    DB.chat.forEach(r => { r.at = new Date(Date.now() - 864e5).toISOString(); });
    page = await signIn(F); await bot(page); await page.click("#bot"); await page.waitForTimeout(600); await settle(page);
    ok(bodies(F).filter(x => x.includes("Foysal!")).length === 2 && bodies(F).at(-1).includes("আবার স্বাগতম"), "the next day: one new welcome with a fresh brief", bodies(F)); await page.close();

    /* a question the rules cannot answer: asked only after one press, then by itself; the page sends the question, the language, chat lines
       with no figure and what the app is (T165), never a figure */
    const asked = []; let reply = null; await ctx.exposeFunction("__ask", (name, body) => { asked.push([name, body]); if (reply === "down") throw new Error("down"); return { data: reply, error: null }; });
    page = await signIn(A); await bot(page); await page.click("#bot"); await settle(page);
    t = await say(page, "Lab report কোন folder-এ?"); ok(!asked.length && t.includes("এখন থেকে") && t.includes("বাইরের AI-এর কাছে"), "the first time the bot asks before anything goes to an AI", [asked, t]);
    reply = { status: "answer", answer: "Lab Test Reports folder-এ <b>রাখুন</b>।", note: "Demo rules" }; let n = await page.locator("#log .m").count();
    await page.locator("#log .bt.pri").last().click(); await page.waitForTimeout(500); t = await page.locator("#log .m").last().innerText();
    const sent = asked[0]?.[1] || {}, said = JSON.stringify([sent.turns, sent.facts]);
    ok(asked.length === 1 && asked[0][0] === "rar-ai-ask" && JSON.stringify(Object.keys(sent)) === JSON.stringify(["question", "lang", "turns", "facts"]) && sent.question === "Lab report কোন folder-এ?" && sent.lang === "bn", "after the press the question goes once, with the language, the chat's last lines and the app's facts", asked);
    ok(!/[0-9০-৯৳@]/.test(said) && !said.includes("Lab report") && sent.turns.length <= 6 && !said.includes("জিজ্ঞেস করব") && sent.facts.some(f => f.text.startsWith("App: NABIAD")) && sent.facts.some(f => f.text.includes("signed in as Admin")), "no line with a figure goes, the question is not repeated in the lines, and the facts say what the app is", sent);
    ok(await page.locator("#log .m").count() === n + 1 && t.includes("<b>রাখুন</b>") && t.includes("RAR-AI · note: Demo rules") && !await page.locator("#log .m b", { hasText: "রাখুন" }).count(), "the answer is plain text with its note, and the question is not repeated", t);
    t = await say(page, "অফিসের ছুটির নিয়ম কী?"); ok(asked.length === 2 && t.includes("Lab Test Reports"), "from then on it asks by itself", t);
    for (const [r, part] of [[{ status: "private" }, "AI-এর কাছে পাঠাইনি"], [{ status: "unknown" }, "note-এও নেই"], [{ status: "busy" }, "ব্যস্ত"], [{ status: "limit" }, "সীমা এখন শেষ"], [{ status: "off" }, "এখনো চালু হয়নি"], [null, "এখনো জানি না"], ["down", "এখনো জানি না"]]) { reply = r; t = await say(page, "ছুটির নিয়ম বলো"); ok(t.includes(part), `status ${JSON.stringify(r)}: ${part}`, t); }
    const k = asked.length; t = await say(page, "আজকের কালেকশন কত?"); ok(asked.length === k && !t.includes("RAR-AI ·"), "what the app itself knows is never sent", t);
    /* "say it now" repeats the last real question; clearing the chat asks first and touches only the user's own rows */
    reply = { status: "unknown" }; await say(page, "আজকের কালেকশন কত?"); const j = asked.length;
    t = await say(page, "ekon bolen"); ok(asked.length === j && t.includes("কালেকশন"), "'ekon bolen' answers the last question again, inside the app", t);
    const own = () => DB.chat.filter(r => r.user_id === A.id).length, others = () => DB.chat.filter(r => r.user_id !== A.id).length, o0 = others(), c0 = own();
    t = await say(page, "chat clear koren"); ok(asked.length === j && t.includes("আর ফেরত আনা যাবে না") && own() >= c0 && o0 > 0, "'chat clear koren' asks first and deletes nothing yet", [t, own(), o0]);
    await page.locator("#log .bt", { hasText: "না" }).last().click(); await settle(page); ok(own() >= c0 && !await page.locator("#log .bt.pri").count(), "'no' keeps the chat");
    await say(page, "chat clear koren"); DB.down = true; await page.locator("#log .bt.pri").last().click(); await page.waitForTimeout(400); t = await page.locator("#log .m").last().innerText(); ok(t.includes("মোছা যায়নি") && own() >= c0 && await page.locator("#log .m").count() > 5, "without the server nothing is lost, and the bot says so", t); DB.down = false;
    await page.locator("#clr").click(); await settle(page); t = await page.locator("#log .m").last().innerText(); ok(t.includes("আর ফেরত আনা যাবে না") && own() >= c0 && await page.locator("#log .bt.pri").count() === 1, "the header's clear button asks first and deletes nothing yet", t);
    await page.locator("#log .bt", { hasText: "না" }).last().click(); await settle(page); ok(own() >= c0, "'no' after the header button keeps the chat");
    await say(page, "চ্যাট মুছে দাও"); await page.locator("#log .bt.pri").last().click(); await page.waitForTimeout(600);
    ok(await page.locator("#log .m").count() === 1 && own() === 1 && others() === o0, "after the press only the user's own chat is gone", [own(), others(), o0]);
    ok(!page.errs.length, "no page errors", page.errs); await page.close();

  } finally { await browser.close(); srv.close(); }
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nRAR-AI bot live mode test OK"); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
