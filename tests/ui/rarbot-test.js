#!/usr/bin/env node
/* RAR-AI floating bot test. Demo mode (the live mode is in rarbot-live-test.js): no network, no real data, SpeechRecognition is a fake.
 * Checks: not loaded on the live login page; drag, placement and keyboard; answers match figures computed separately from the
 * demo rows; the bot saves nothing before Approve and exactly one reminder after it; voice lines are written into the chat;
 * the mic stops when the chat opens, the app locks or permission is refused; other roles.
 */
"use strict";
const { chromium } = require("playwright");
const { serve } = require("./ui-smoke-test.js");
const fails = [];
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${c ? "" : " " + JSON.stringify(x)}`); if (!c) fails.push(m); };

const SEED = () => {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const at = new Date().toISOString(), cq = (id, code, no, amount, date) => ({ id, code, no, amount, date, purpose: "Supplier/Party Payment", party: "Sample Party", by: "Demo", at });
  const co = (id, party, amount, date, status) => ({ id, date, party, asm: "", account: "DBBL-10", amount, status, remarks: "", created_at: at });
  if (localStorage.getItem("nabiad_demo_v1")) return;
  localStorage.setItem("nabiad_lang", "bn");
  localStorage.setItem("nabiad_demo_v1", JSON.stringify({ events: [], balances: {}, books: [], accounts: null,
    cheques: [cq("c1", "DBBL-10", 100101, 50000, d(-10)), cq("c2", "IBBL-11", 100202, 25000, d(-1))],
    dparties: [], dcols: [co("d1", "Alpha Traders", 120000, d(0), "approved"), co("d2", "Beta Store", 67000, d(0), "approved"), co("d3", "Alpha Traders", 40000, d(0), "pending"), co("d4", "Beta Store", 99000, d(-1), "approved"), co("d5", "Beta Store", 7000, d(0), "cancelled")] }));
};
const FAKE_SR = () => {
  window.__sr = [];
  window.webkitSpeechRecognition = window.SpeechRecognition = class {
    start() { this.live = true; window.__sr.push(this); }
    abort() { if (this.live) { this.live = false; setTimeout(() => this.onend && this.onend(), 0); } }
    hear(t) { const r = [{ transcript: t }]; r.isFinal = true; this.onresult({ results: [r] }); this.live = false; this.onend(); }
    stop() { this.stopped = true; if (this.live) { this.live = false; setTimeout(() => this.onend && this.onend(), 0); } }
    part(t) { const r = [{ transcript: t }]; r.isFinal = false; this.onresult({ results: [r] }); }
    fail(e) { this.onerror({ error: e }); this.live = false; this.onend(); }
  };
  window.RARBOT_TTS = { speak: async t => { (window.__said ||= []).push(t); }, stop() { } };
};

async function open(browser, base, viewport, role = "admin", extra = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block", ...extra });
  await ctx.addInitScript(SEED); await ctx.addInitScript(FAKE_SR); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(e.message));
  await page.goto(base); await page.waitForSelector("[data-demo]"); await page.waitForTimeout(150); await page.evaluate(() => localStorage.setItem(WN_KEY, RELEASE_NOTES[0].v));
  page.beforeLogin = await page.evaluate(() => !document.getElementById("rarbot"));
  await page.click(`[data-demo^='${role}']`); await page.waitForSelector(".shell"); await page.waitForTimeout(300);
  return page;
}
const inside = (r, vp) => r.x >= 0 && r.y >= 0 && r.x + r.width <= vp.width + .5 && r.y + r.height <= vp.height + .5;
const apart = (a, b) => a.x + a.width <= b.x + .5 || b.x + b.width <= a.x + .5 || a.y + a.height <= b.y + .5 || b.y + b.height <= a.y + .5;

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
  try {
    /* 1. live login page: the file is not requested */
    {
      const ctx = await browser.newContext({ serviceWorkers: "block" }), page = await ctx.newPage(), hit = [];
      page.on("request", r => { if (/rarbot/.test(r.url())) hit.push(r.url()); });
      await ctx.route(/supabase\.co|fonts\./, r => r.abort());
      await ctx.route(/config\.js/, r => r.fulfill({ contentType: "application/javascript", body: 'window.NABIAD_CONFIG={SUPABASE_URL:"https://example.supabase.co",SUPABASE_ANON_KEY:"x",START_DATE:"2026-11-14"};' }));
      await page.goto(base); await page.waitForTimeout(1500);
      ok(!hit.length && !await page.$("#rarbot"), "live login page: the bot file is not loaded", hit); await ctx.close();
    }
    for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 780 }]) {
      const tag = vp.width + "px", page = await open(browser, base, vp), bot = page.locator("#bot"), chat = page.locator("#chat"), voice = page.locator("#voice");
      ok(page.beforeLogin === true, `${tag}: not loaded before sign-in`); ok(await bot.isVisible(), `${tag}: shown after sign-in`);
      const ask = async q => { const n = await page.locator("#log .m").count(); await page.fill("#q", q); await page.keyboard.press("Enter"); await page.waitForFunction(k => { const m = document.getElementById("rarbot").shadowRoot.querySelectorAll("#log .m"); return m.length >= k && !m[m.length - 1].textContent.startsWith("…"); }, n + 2); return (await page.locator("#log .m").last().innerText()).replace(/\u00A0/g, " "); };
      /* 2. drag to six places; the chat opens beside the bot each time */
      const bad = [];
      for (const [x, y] of [[60, 90], [vp.width - 60, 90], [60, vp.height - 70], [vp.width - 60, vp.height - 70], [vp.width / 2, vp.height / 2], [vp.width - 60, vp.height / 2]]) {
        const b = await bot.boundingBox(); await page.mouse.move(b.x + 38, b.y + 42); await page.mouse.down(); await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up();
        if (await chat.isVisible()) bad.push("drag opened the chat");
        const a = await bot.boundingBox(); if (Math.hypot(a.x + 38 - x, a.y + 42 - y) > 14 || !inside(a, vp)) bad.push(["bot", x, y, a]);
        await bot.click(); const c = await chat.boundingBox(); if (!c || !inside(c, vp) || !apart(a, c) || c.height < 240) bad.push(["chat", x, y, a, c]);
        await bot.click();
      }
      ok(!bad.length, `${tag}: drags anywhere; chat stays inside the screen and off the bot`, bad);
      /* 3. answers against figures worked out here from the fixtures */
      await bot.click();
      const h = require("../fixtures/demo-history.json"), last = h.map(r => r[0]).sort().pop(), rows = h.filter(r => r[0] === last), fmt = n => n.toLocaleString("en-IN"), sum = a => a.reduce((s, r) => s + r[2], 0);
      let hi = await page.locator("#log .m").first().innerText(); ok(hi.includes("Ruhul!") && hi.includes("নিজের assistant") && hi.replace(/\u00A0/g, " ").includes("৳ 1,87,000") && await page.locator("#log .m").count() === 1, `${tag}: greets the signed-in user by name, once`, hi);
      /* the greeting names what needs a look, and a question about "those two" gets the same items, also in Banglish */
      const need = hi.split("\n").filter(x => x.startsWith("• ")).map(x => x.slice(2)); ok(need.length > 0 && need.length <= 3 && /টা বিষয় দেখা দরকার:/.test(hi.normalize("NFC")), `${tag}: the greeting names the items`, hi);
      for (const q of ["kon dui taa bisoy?", "কোন ২টা বিষয়?", "kon gulo", "which two things?", "কী কী দেখা দরকার?"]) { const r = await ask(q); ok(need.every(x => r.includes(x)) && !r.includes("জানি না"), `${tag}: "${q}" names them again`, r); }
      { const r = await ask("ekon bolen"); ok(need.every(x => r.includes(x)), `${tag}: "ekon bolen" repeats the last question`, r); }
      { const r = await page.evaluate(async () => { const o = []; for (const q of ["এই মাসে কত চেক clear হয়েছে?", "ব্যাংকের balance বলুন", "how much is in the bank?"]) { const a = await RarBot.answer(q); o.push(!!a.wipe || /মুছে/.test(a.t)); } return o; }); ok(!r.includes(true), `${tag}: "clear" about cheques is not about the chat`, r); }
      { const r = await ask("অফিসের ছুটির বিষয়টা কী?"); ok(!r.includes("এগুলো দেখা দরকার"), `${tag}: another "বিষয়" is not taken for them`, r); }
      let t = await ask("ব্যাংক ব্যালেন্স কত?"); ok(t.includes("৳ " + fmt(sum(rows))), `${tag}: bank total`, t);
      t = await ask("ডাচ বাংলা ব্যাংকে কত আছে?"); ok(t.includes("৳ " + fmt(sum(rows.filter(r => r[1].startsWith("DBBL"))))), `${tag}: one bank by its Bangla name`, t);
      t = await ask("সোনালী ব্যাংকে কত?"); ok(!t.includes("৳") && t.includes("পাইনি"), `${tag}: unknown bank gives no figure`, t);
      t = await ask("আজকের কালেকশন কত?"); ok(t.includes("৳ 1,87,000 (2টা)") && t.includes("৳ 40,000"), `${tag}: today's collection, pending apart, cancelled left out`, t);
      t = await ask("আর গতকাল?"); ok(t.includes("৳ 99,000"), `${tag}: follow-up keeps the subject`, t);
      t = await ask("Pending চেক কয়টা?"); ok(t.includes("2টা") && t.includes("৳ 75,000") && t.includes("1টা পুরনো"), `${tag}: pending cheques`, t);
      t = await ask("চেক ১০০২০২"); ok(t.includes("৳ 25,000"), `${tag}: cheque by number in Bangla digits`, t);
      t = await ask("how much collection yesterday?"); ok(t.includes("৳ 99,000") && /গতকাল/.test(t), `${tag}: an English question is answered in Bangla`, t);
      t = await ask("English-এ বলো"); ok(/^All right/.test(t), `${tag}: English when asked for in words`, t); t = await ask("আজকের কালেকশন কত?"); ok(t.includes("৳ 1,87,000") && !/[\u0980-\u09E5]/.test(t), `${tag}: then every answer is in English`, t);
      t = await ask("বাংলায় বলো আজকের কালেকশন কত?"); ok(t.includes("৳ 1,87,000 (2টা)"), `${tag}: and Bangla again when asked for, with the answer to the question beside it`, t);
      { const w = await page.evaluate(() => ["english e bolo", "banglay bolo", "English please", "English-এ উত্তর দিও না", "English আর বাংলা mix করে বলো", "English book-এর দাম কত?", "মনে করিয়ে দিও কাল বসের সাথে English-এ কথা বলতে"].map(q => RarBot.tongue(q))); ok(w.join() === "en,bn,en,bn,bn,,", `${tag}: which words ask for a language`, w); }
      t = await ask("কোন ব্যাংক এ কত টাকা deposit hoyesilo আজ?"); ok(t.includes("৳ 2,27,000 (3টা)") && t.includes("DBBL-10: ৳ 2,27,000") && t.includes("Approve বাকি ৳ 40,000"), `${tag}: deposits by account, not balances`, t);
      { const y = await page.evaluate(() => dmy(addDays(today(), -1)).replace(/-/g, ".")); t = await ask(`শুধু ${y} এর টা বলুন`); ok(t.includes("DBBL-10: ৳ 99,000") && !t.includes("জানি না"), `${tag}: "only that date" keeps the subject`, t); }
      t = await ask("ব্যাংক ব্যালেন্স কত?"); ok(t.includes(last.split("-").reverse().join("-") + " তারিখের ক্লোজিং") && t.includes("আজকের ব্যালেন্স নয়"), `${tag}: an old closing is not passed off as today's balance`, t);
      await page.evaluate(() => { LANG = "en"; }); t = await ask("ব্যাংক ব্যালেন্স কত?"); ok(!/That is|closing before|less than|more than/.test(t), `${tag}: one answer, one language`, t);
      t = await ask("Hi 👋 আজকের কাজের একটা todo লিস্ট বানান"); ok(t.startsWith("আজকের todo list:\n1. ") && !/closing pending|Missing cheque|pending for/.test(t) && await page.evaluate(() => LANG) === "en", `${tag}: a Bangla to-do list on the English interface is all Bangla`, t);
      await page.evaluate(() => { LANG = "bn"; });
      t = await ask("<img src=x onerror=window.__x=1>"); ok(!await page.evaluate(() => window.__x), `${tag}: typed markup stays text`);
      /* 4. reminder: draft first, saved only by Approve, once */
      const rem = () => page.evaluate(() => (JSON.parse(localStorage.getItem("nabiad_demo_v1")).reminders || []).map(r => ({ t: r.title, due: r.due_at, f: r.for_role })));
      t = await ask("কাল বিকেল চারটায় পার্টির চেক জমা দেওয়ার কথা মনে করিয়ে দিও"); ok(t.normalize("NFC").includes("পার্টির চেক জমা দেওয়া\n".normalize("NFC")), `${tag}: reminder draft`, t);
      ok((await rem()).length === 0, `${tag}: nothing saved before Approve`);
      t = await ask("approve করো"); ok((await rem()).length === 0, `${tag}: typing approve saves nothing`, t);
      await page.locator("#log .bt.pri").dblclick(); await page.waitForTimeout(200);
      const r = await rem(), due = new Date(r[0]?.due), tm = new Date(); tm.setDate(tm.getDate() + 1);
      ok(r.length === 1 && r[0].f === "me" && due.getHours() === 16 && due.getDate() === tm.getDate(), `${tag}: one reminder saved, tomorrow 4 pm`, r);
      /* 4a. cash book, month names, plans */
      {
        await page.evaluate(() => { window.__old = [demoStore.cash, demoStore.cb, S.lastCash, S.lastBook]; const y = +today().slice(0, 4) - (today().slice(5, 7) < "11" ? 1 : 0) , d = n => `${y}-11-${String(n).padStart(2, "0")}`, r = (n, x) => ({ date: d(n), opening_cash: 1000, items: { cz_oth: { a: 500 }, supp: { a: 200 }, bank_in: { a: 100 }, bank_out: { a: 50 } }, cash_in_hand: 1350, status: "final", ...x });
          demoStore.cash = Object.fromEntries([r(2), r(3, { cash_in_hand: 1250 }), r(4, { cash_in_hand: 1400 }), r(5, { status: "draft" })].map(x => [x.date, x]));
          demoStore.cb = Object.fromEntries([{ date: d(9), opening_cash: 1000, lines: { r: [{ n: "A", a: 300, k: "cz_oth" }], p: [] }, cash_in_hand: 1200, status: "final" }, { date: d(10), opening_cash: 1200, lines: { r: [], p: [] }, cash_in_hand: 900, status: "final" }].map(x => [x.date, x]));
          S.lastCash = d(4); S.lastBook = d(10); window.__y = y; });
        const y = await page.evaluate(() => __y);
        t = await ask("Cash কি কি pending আছে? কোনো কি ভুল নভেম্বর মাসে কোন তারিখে কত টাকা diff. আছে?");
        ok(t.includes("মেলেনি 3 দিন") && t.includes(`03-11-${y}: ৳ 100 কম`) && t.includes(`04-11-${y}: ৳ 50`) && t.includes(`09-11-${y}: ৳ 100 কম`) && !t.includes(`• 10-11-${y}`) && !t.includes(`• 02-11-${y}`), `${tag}: cash differences by date, as on Cash Review`, t);
        ok(/লাইন নেই[^\n]*10-11/.test(t) && /ফাইনাল করা বাকি: 05-11/.test(t) && t.includes(`শেষ Cash খাতা 10-11-${y}`) && !t.includes("-12-"), `${tag}: empty, draft and missing cash days are told apart, November only`, t);
        t = await ask("হাতে cash কত?"); ok(t.includes("৳ 900") && t.includes("আজকের নগদ নয়"), `${tag}: cash in hand says how old it is`, t);
        await ask("english e bolo"); t = await ask("cash difference in november"); await ask("bangla te bolo"); ok(t.includes("differs on 3 days") && t.includes("short") && !/[\u0980-\u09ff]/.test(t.replace(/৳/g, "")), `${tag}: the same in English`, t);
        await page.evaluate(() => { [demoStore.cash, demoStore.cb, S.lastCash, S.lastBook] = __old; });
        const rem = await page.evaluate(() => S.reminders.length);
        t = await ask("এখোন তো 10:30 টার মতো বাজে 11 টা থেকে অফিস শুরু... আমি collection টা বিকেলে update করবো"); ok(t.includes("ঠিক আছে") && t.includes("collection টা update করা") && t.includes("4:00") && t.includes("Approve") && !t.includes("অফিস") && await page.evaluate(() => S.reminders.length) === rem, `${tag}: a plan gets a reminder draft, nothing saved`, t);
        t = await ask("আমি পরে দেখবো"); ok(t.includes("ঠিক আছে") && !t.includes("খসড়া"), `${tag}: a plan without a time`, t);
        t = await ask("আজকের collection কত হবে, কীভাবে দেখবো"); ok(!t.includes("ঠিক আছে"), `${tag}: a question is not a plan`, t);
      }
      /* 4b. hold the send button to talk */
      {
        const b = page.locator("#send"), n = await page.locator("#log .m").count(), box = await b.boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2], val = () => page.locator("#q").inputValue(), runs = () => page.evaluate(() => __sr.length);
        const r0 = await runs(); await page.locator("#q").press("Enter"); ok(await runs() === r0 && await page.locator("#hint").isVisible() && await page.locator("#log .m").count() === n, `${tag}: Enter in an empty box only explains itself`);
        await page.mouse.move(...at); await page.mouse.down(); await page.waitForTimeout(450); ok(await runs() === r0 + 1 && await page.evaluate(() => __sr.at(-1).live && __sr.at(-1).lang === "bn-BD"), `${tag}: holding starts the mic in Bangla`);
        await page.evaluate(() => __sr.at(-1).part("আজকের")); ok(await val() === "আজকের", `${tag}: words appear while speaking`);
        await page.evaluate(() => __sr.at(-1).hear("আজকের কালেকশন")); await page.waitForTimeout(250); ok(await runs() === r0 + 2, `${tag}: a pause does not end it while held`);
        await page.evaluate(() => __sr.at(-1).part("কত")); await page.mouse.up(); await page.waitForTimeout(200);
        ok(await val() === "আজকের কালেকশন কত" && await page.evaluate(() => !__sr.some(x => x.live)) && await page.locator("#log .m").count() === n, `${tag}: letting go stops the mic, keeps the text, sends nothing`, await val());
        await b.click(); await page.waitForTimeout(400); ok(await val() === "" && await page.locator("#log .m").count() === n + 2 && (await page.locator("#log .m").nth(n).innerText()).startsWith("আজকের কালেকশন কত"), `${tag}: the next tap sends it`);
        await page.mouse.move(...at); await page.mouse.down(); await page.waitForTimeout(450); await page.evaluate(() => __sr.at(-1).fail("not-allowed")); await page.mouse.up(); await page.waitForTimeout(200); const h = await page.locator("#hint").innerText(); ok(h.includes("Mic") && !await page.evaluate(() => __sr.some(x => x.live)), `${tag}: refused mic is explained`, h);
        await page.evaluate(() => { __sr = []; document.featurePolicy.allowsFeature = () => false; });
        await page.mouse.move(...at); await page.mouse.down(); await page.waitForTimeout(450); await page.mouse.up(); const off = await page.locator("#hint").innerText(); ok(off.includes("mic বন্ধ") && await runs() === 0, `${tag}: a site that turns the mic off says so instead of listening`, off);
        await page.evaluate(() => { delete document.featurePolicy.allowsFeature; });
      }
      /* 5. opens a page */
      await ask("রিমাইন্ডার পেজ খোলো"); await page.waitForTimeout(300); ok(await page.evaluate(() => location.hash) === "#/rem" && await chat.isVisible(), `${tag}: opens a page and stays open`);
      /* 6. voice: tap the mic, speak, everything is in the chat */
      const n0 = await page.locator("#log .m").count(); await page.click("#send"); await page.waitForTimeout(100);
      ok(await voice.isVisible() && !await chat.isVisible() && await page.evaluate(() => __sr.length === 1 && __sr[0].lang === "bn-BD"), `${tag}: a tap on the mic starts voice in Bangla`);
      { const a = await bot.boundingBox(), v = await voice.boundingBox(); ok(inside(v, vp) && apart(a, v), `${tag}: voice panel inside the screen and off the bot`, [a, v]); }
      { /* the bot in the middle of a phone's bottom edge (or anywhere else) never sits on the voice panel's buttons */
        const home = await bot.boundingBox(), drag = async (x, y) => { const b = await bot.boundingBox(); await page.mouse.move(b.x + 38, b.y + 42); await page.mouse.down(); await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); }, over = [];
        for (const [x, y] of [[vp.width / 2, vp.height - 70], [vp.width / 2, 90], [vp.width / 2, vp.height / 2], [60, vp.height - 70], [vp.width - 60, 90]]) { await drag(x, y); const a = await bot.boundingBox(), v = await voice.boundingBox(); if (!await voice.isVisible() || !inside(v, vp) || !apart(a, v)) over.push([x, y, a, v]); }
        await drag(home.x + 38, home.y + 42); ok(!over.length, `${tag}: wherever the bot is dragged, the voice panel stays whole and off the bot`, over); }
      await page.evaluate(() => __sr.at(-1).hear("আজকের কালেকশন কত")); await page.waitForTimeout(700);
      ok(await page.evaluate(() => __said[0].includes("187000") && __sr.length === 2 && __sr[1].live), `${tag}: answer is spoken, then it listens again`); ok(await page.locator("#n").innerText() === "2", `${tag}: unread count`);
      await page.evaluate(() => __sr.at(-1).hear("কাল সকাল দশটায় ব্যাংকে যাওয়ার কথা মনে করিয়ে দিও")); await page.waitForTimeout(700); await page.evaluate(() => __sr.at(-1).hear("approve করো")); await page.waitForTimeout(700);
      ok((await rem()).length === 1, `${tag}: voice cannot approve`);
      await page.click("#open"); await page.waitForTimeout(150); ok(await page.locator("#log .m").count() === n0 + 6 && (await page.locator("#log").innerText()).includes("Voice থেকে"), `${tag}: all voice lines are written in the chat`);
      ok(await page.evaluate(() => !__sr.some(x => x.live)), `${tag}: mic is off once the chat is open`);
      await page.click("#send"); await page.evaluate(() => __sr.at(-1).fail("not-allowed")); await page.waitForTimeout(500); ok((await voice.innerText()).includes("অনুমতি") && await page.evaluate(() => !__sr.some(x => x.live)), `${tag}: refused mic is explained, no retry loop`);
      await page.click("#again"); await page.evaluate(() => { const e = document.createElement("div"); e.id = "lockroot"; document.body.append(e); }); await page.waitForTimeout(150);
      ok(await page.evaluate(() => !__sr.some(x => x.live) && document.getElementById("rarbot").hidden), `${tag}: lock screen hides the bot and stops the mic`); await page.evaluate(() => document.getElementById("lockroot").remove());
      /* 7. shortcuts and keyboard, reload */
      await page.waitForTimeout(100); await page.click("#open"); await page.click("#q"); await page.keyboard.type("?N"); await page.waitForTimeout(150); ok(!await page.$(".modal"), `${tag}: typing does not trigger page shortcuts`);
      await page.keyboard.press("Escape"); ok(!await chat.isVisible(), `${tag}: Escape closes the chat`);
      const p1 = await bot.boundingBox(); await page.waitForTimeout(800); await bot.focus(); await page.keyboard.press("Enter"); ok(await chat.isVisible(), `${tag}: Enter opens the chat`); await page.keyboard.press("Escape"); await bot.focus(); await page.keyboard.press("ArrowUp"); const p2 = await bot.boundingBox(); ok(p2.y < p1.y, `${tag}: arrow keys move the bot`);
      await page.reload(); await page.waitForSelector(".shell"); await page.waitForTimeout(400); const p3 = await bot.boundingBox(); await bot.click();
      ok(Math.abs(p3.y - p2.y) < 1 && await page.locator("#log .m").count() > 20, `${tag}: place and chat survive a reload`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}: no sideways scroll`); ok(!page.errs.length, `${tag}: no page errors`, page.errs);
      await page.context().close();
    }
    /* 7b. each user has a personal chat that goes on at the next sign-in */
    {
      const page = await open(browser, base, { width: 1280, height: 800 }, "staff"), L = page.locator("#log"), say = async q => { await page.fill("#q", q); await page.keyboard.press("Enter"); await page.waitForTimeout(400); return page.locator("#log .m").last().innerText(); };
      const relogin = async role => { await page.evaluate(() => { sessionStorage.clear(); location.hash = ""; location.reload(); }); await page.waitForSelector("[data-demo]"); await page.click(`[data-demo^='${role}']`); await page.waitForSelector(".shell"); await page.waitForTimeout(300); await page.click("#bot"); await page.waitForTimeout(400); return L.innerText(); };
      ok((await page.locator("#tip").innerText()).includes("Foysal!"), "staff: greeted by name next to the bot at sign-in"); await page.click("#bot"); await page.waitForTimeout(400);
      let t = await L.innerText(); ok(t.includes("Foysal!") && t.includes("আজ আপনার নামে") && !t.includes("1,87,000"), "staff: the brief is about their own work", t);
      await page.evaluate(async () => { await API.dcolAdd({ date: today(), party: "Gamma", amount: 5500 }); });
      t = await say("আমার আজকের কাজ কী?"); ok(/5,500/.test(t) && !/1,87/.test(t), "staff: my work counts only their own entries", t); t = await say("আমার আজকের কালেকশন কত?"); ok(/5,500/.test(t) && !/1,87|40,000/.test(t), "staff: my collections", t);
      t = await say("আমি কে?"); ok(t.includes("Foysal"), "staff: knows who is signed in", t); await say("গোপন কথা 777");
      t = await relogin("admin"); ok(t.includes("Ruhul!") && !t.includes("777") && !t.includes("Foysal"), "another user does not see that chat", t);
      t = await relogin("staff"); ok(t.includes("777") && t.split("Foysal!").length === 2, "the user's own chat goes on at the next sign-in, without a second welcome that day", t);
      await page.evaluate(() => { const k = "nabiad_bot_log_" + S.me.id; localStorage.setItem(k, JSON.stringify(JSON.parse(localStorage.getItem(k)).map(m => ({ ...m, at: new Date(Date.now() - 864e5).toISOString() })))); });
      t = await relogin("staff"); ok(t.includes("আবার স্বাগতম") && t.split("Foysal!").length === 3, "a new day brings one new welcome", t);
      /* the user changes while an answer is still on its way: it must not land in the next user's chat */
      await page.evaluate(() => { const f = API.dcolRange.bind(API); API.dcolRange = async (a, b) => { const x = await f(a, b); await new Promise(z => setTimeout(z, 500)); return x; }; });
      await page.fill("#q", "আজকের কালেকশন কত?"); await page.keyboard.press("Enter"); await page.waitForTimeout(80);
      const keys = await page.evaluate(async () => { S.me = { ...S.me, id: "demo-other", name: "Karim" }; shell(); await new Promise(z => setTimeout(z, 1200)); return Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith("nabiad_bot_log_")).map(k => [k, localStorage.getItem(k)])); });
      ok(keys["nabiad_bot_log_demo-other"] === "[]" && !keys["nabiad_bot_log_demo-admin"].includes("777") && !await page.locator("#chat").isVisible(), "a late answer never lands in the next user's chat", keys["nabiad_bot_log_demo-other"]);
      await page.context().close();
    }
    /* 8. touch drag, English interface, boss role */
    {
      const page = await open(browser, base, { width: 390, height: 780 }, "boss", { hasTouch: true, isMobile: true }), bot = page.locator("#bot"), b = await bot.boundingBox(), cdp = await page.context().newCDPSession(page);
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await touch("touchStart", b.x + 38, b.y + 42); for (let i = 1; i <= 8; i++) await touch("touchMove", b.x + 38 - i * 25, b.y + 42 - i * 20); await touch("touchEnd");
      const a = await bot.boundingBox(); ok(Math.abs(b.x - a.x - 200) < 12 && Math.abs(b.y - a.y - 160) < 12, "touch: finger drag moves the bot", [b, a]);
      await page.waitForTimeout(150); await bot.tap(); await page.waitForTimeout(200); ok(await page.locator("#chat").isVisible(), "touch: tap opens the chat");
      const r = await page.evaluate(async () => [await RarBot.answer("কালেকশন এন্ট্রি পেজ খোলো"), await RarBot.answer("ব্যাংক ব্যালেন্স কত?")]); ok(!r[0].go && /অনুমতি/.test(r[0].t), "boss: no way into an entry page", r[0]);
      const p = await page.evaluate(() => ["কাল সকাল ১০টায় চেক জমা দিতে মনে করিয়ে দিও", "remind me tomorrow at 5 pm to call the bank", "২ ঘণ্টা পরে ফোন করার কথা মনে করিয়ে দিও", "একটা রিমাইন্ডার দাও পরশু রাত ৮টায় হিসাব মিলানো", "আজ রাত ১১:৩০টায় backup দেখার কথা মনে করিয়ে দাও"].map(q => { const x = RarBot.parseReminder(q), d = new Date(x.due); return [x.title.normalize("NFC"), d.getHours(), d.getMinutes(), Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)]; }));
      const N = s => s.normalize("NFC"), hr = new Date(Date.now() + 72e5).getHours();
      ok(p[0][0] === N("চেক জমা দিতে") && p[0][1] === 10 && p[0][3] === 1, "reminder: Bangla digits, tomorrow morning", p[0]); ok(p[1][0] === "call the bank" && p[1][1] === 17 && p[1][3] === 1, "reminder: English", p[1]);
      ok(p[2][0] === N("ফোন করা") && p[2][1] === hr, "reminder: in two hours", p[2]); ok(p[3][0] === N("হিসাব মিলানো") && p[3][1] === 20 && p[3][3] === 2, "reminder: day after tomorrow", p[3]); ok(p[4][0] === N("backup দেখার") && p[4][1] === 23 && p[4][2] === 30 && p[4][3] === 0, "reminder: tonight 11:30", p[4]);
      await page.evaluate(() => setLang("en")); await page.waitForTimeout(200); ok(!/[\u0980-\u09F1]/.test(await page.locator("#chips").innerText()), "English interface: bot labels follow"); ok(!page.errs.length, "boss: no page errors", page.errs);
    }
    /* 8b. romanized Bangla, sums, follow-ups and work advice (rarbot-talk.js) */
    {
      const page = await open(browser, base, { width: 1280, height: 800 }, "admin");
      const got = await page.evaluate(async () => { const o = []; for (const q of ["ajker collection koto", "3 lakh 50 hajar er 5% koto", "ei mase collection ki gotomaser cheye beshi", "cheque bounce hole ki korbo", "kon party sobcheye beshi taka dise", "assalamu alaikum vai, bank balance koto", "sdkjfh qwpoe zxmcn"]) o.push((await RarBot.answer(q)).t.normalize("NFC")); return o; }), N = s => s.normalize("NFC");
      const want = ["Approved কালেকশন", "17,500", "গত মাসের", "Bounced", "Beta Store", "ব্যালেন্স", "এটা এখনো জানি না"];
      want.forEach((w, i) => ok(got[i].includes(N(w)), `talk: ${w}`, got[i])); ok(!page.errs.length, "talk: no page errors", page.errs);
      await page.context().close();
    }
    /* 9. faces, and each user's own colour in Settings */
    for (const role of ["admin", "boss", "staff"]) {
      const page = await open(browser, base, { width: 390, height: 780 }, role, role === "staff" ? { reducedMotion: "reduce" } : {}), bot = page.locator("#bot"), chat = page.locator("#chat");
      const face = () => page.evaluate(() => document.getElementById("rarbot").shadowRoot.querySelector("#bot .face").dataset.k), until = k => page.waitForFunction(x => document.getElementById("rarbot").shadowRoot.querySelector("#bot .face").dataset.k === x, k, { timeout: 5000 }).then(() => true, () => false);
      const tint = () => bot.evaluate(b => b.style.getPropertyValue("--b3"));
      if (role === "admin") {
        ok(await face() === "smile", "face: smiles at rest", await face());
        const said = await page.evaluate(async () => { const o = {}; for (const q of ["ধন্যবাদ", "রাগ দেখাও", "show a confused face", "হাহা", "খুব সুন্দর হয়েছে", "আমার মন খারাপ", "আকাশের রং কী", "জরুরি কাজ কী", "লাভ কত", "আজকের কালেকশন কত?", "ক্যাশ পেজ খোলো"]) o[q] = (await RarBot.answer(q)).mood || ""; return Object.values(o); });
        ok(said.join() === "love,angry,confused,laugh,love,sad,confused,worried,,,", "face: follows the answer; figures and pages are untouched", said);
        const all = await page.evaluate(() => Object.entries(RarBot.FACES).filter(([, f]) => !f[0] || !f[1] || !f[3] || !f[4]).length + ":" + Object.keys(RarBot.FACES).length); ok(all === "0:16", "face: 16 complete faces", all);
        await bot.click(); ok(await until("wink"), "face: winks with the greeting", await face());
        await page.fill("#q", "রাগ দেখাও"); await page.keyboard.press("Enter"); ok(await until("angry"), "face: the bot wears the face it was asked for", await face());
        ok(!await page.evaluate(() => /"mood"/.test(localStorage.getItem("nabiad_bot_log_demo-admin"))), "face: nothing about it is kept in the chat");
        const b = await bot.boundingBox(); await page.mouse.move(b.x + 38, b.y + 42); await page.mouse.down(); await page.mouse.move(b.x - 60, b.y - 60, { steps: 4 }); ok(await face() === "surprised", "face: surprised while dragged", await face()); await page.mouse.up();
        if (await chat.isVisible()) await page.locator("#x").click();
      }
      ok(await page.evaluate(async () => { location.hash = "#/settings"; await new Promise(z => setTimeout(z, 600)); return !!document.getElementById("st-bot").shadowRoot && !document.getElementById("st-bot").hidden; }), `${role}: Settings has the bot's colour`);
      const pick = page.locator("#st-bot #c button"); ok(await pick.count() === 9 && await tint() === "", `${role}: nine colours, original first`);
      await pick.nth(5).click(); const red = await tint(); ok(/^#c/.test(red) && await pick.nth(5).getAttribute("aria-pressed") === "true", `${role}: a colour changes the bot at once`, red);
      await page.locator("#st-bot #c input").evaluate(i => { i.value = "#ffff00"; i.dispatchEvent(new Event("input")); });
      const c = await bot.evaluate(b => [btCon(b.style.getPropertyValue("--b2"), "#e9fdff"), b.style.getPropertyValue("--b3")]); ok(c[0] >= 4 && c[1] !== red, `${role}: own colour works and the eyes stay readable on yellow`, c);
      if (role === "staff") ok(await bot.evaluate(b => getComputedStyle(b.querySelector(".ey")).animationName) === "none", "reduced motion: the face does not move");
      if (role === "admin") {
        const other = await page.evaluate(async () => { const mine = S.me; S.me = { ...mine, id: "demo-other", name: "Karim" }; shell(); route(); await new Promise(z => setTimeout(z, 500)); const b = document.getElementById("rarbot").shadowRoot.getElementById("bot"), o = b.style.getPropertyValue("--b3"); S.me = mine; shell(); route(); await new Promise(z => setTimeout(z, 500)); return [o, b.style.getPropertyValue("--b3")]; });
        ok(other[0] === "" && other[1] === c[1], "colour belongs to the signed-in user, not to the device", other);
      }
      await page.locator("#st-bot #c button").first().click(); ok(await tint() === "", `${role}: back to the original colour`); ok(!page.errs.length, `${role}: no page errors in Settings`, page.errs); await page.context().close();
    }
    /* 10. the chat reads like phone messages; suggestions move with a mouse */
    {
      const page = await open(browser, base, { width: 1280, height: 800 }), log = page.locator("#log"), left = () => page.locator("#chips").evaluate(c => c.scrollLeft), lines = () => page.locator("#log .m").count();
      await page.locator("#bot").click(); await page.locator("#log .m .bb").first().waitFor(); await page.locator("#log .dot3").waitFor({ state: "detached" }); await page.waitForTimeout(500);
      const n = await lines(), c = await page.locator("#chips").boundingBox(), y = c.y + 16;
      await page.mouse.move(c.x + 200, y); await page.mouse.down(); await page.mouse.move(c.x + 60, y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(100);
      const d = await left(); ok(d > 120 && await lines() === n, "suggestions: a mouse drag moves them and sends nothing", [d, await lines(), n]);
      await page.mouse.wheel(0, 90); await page.waitForTimeout(150); const w = await left(); ok(w > d, "suggestions: the wheel moves them", [d, w]);
      await page.locator("#nl").click(); await page.waitForTimeout(600); ok(await left() < w, "suggestions: the arrow moves them back", [w, await left()]);
      await page.locator("#chips").evaluate(x => { x.scrollLeft = 0; }); await page.waitForTimeout(100); ok(!await page.locator("#nl").isVisible() && await page.locator("#nr").isVisible(), "suggestions: an arrow shows only where there is more");
      await page.evaluate(() => { const f = API.dcolRange.bind(API); API.dcolRange = async (a, b) => { await new Promise(z => setTimeout(z, 500)); return f(a, b); }; });
      await page.locator("#chips button").nth(3).click(); await page.waitForTimeout(150); ok(await page.locator("#log .dot3").count() === 1 && await page.locator("#log .m.me.new").count() === 1, "messages: a press on a suggestion sends it; dots show while the answer is worked out");
      await page.locator("#log .dot3").waitFor({ state: "detached" }); await page.waitForTimeout(600);
      ok(await page.locator("#log .m").last().locator(".bb b").first().innerText().then(x => /^৳/.test(x)), "messages: amounts are bold"); ok(await page.locator("#log .tm").count() === 1, "messages: one time line for messages of the same minutes", await page.locator("#log .tm").count());
      for (const q of ["ব্যাংক ব্যালেন্স কত?", "জরুরি কাজ কী?", "কী পারো?"]) { await page.fill("#q", q); await page.keyboard.press("Enter"); await page.waitForTimeout(900); }
      const at = () => log.evaluate(l => [l.scrollTop, l.scrollHeight - l.clientHeight - l.scrollTop]); await log.evaluate(l => { l.scrollTop = 0; }); await page.waitForTimeout(150); ok(await page.locator("#down").isVisible(), "messages: an arrow to the last message shows after scrolling up");
      await page.evaluate(() => setLang("en")); await page.waitForTimeout(400); ok((await at())[0] === 0, "messages: a redraw keeps the reading place", await at());
      await page.locator("#down").click(); await page.waitForTimeout(900); ok((await at())[1] < 3 && !await page.locator("#down").isVisible(), "messages: the arrow goes to the last message", await at());
      await page.focus("#q"); const gl = await page.evaluate(() => { const r = document.getElementById("rarbot").shadowRoot, f = getComputedStyle(r.getElementById("f")), log = r.getElementById("log"), box = e => e.getBoundingClientRect(), end = box(log.lastElementChild).bottom <= box(r.getElementById("ft")).top; log.scrollTop = 0; return { outline: f.outlineStyle, border: f.borderTopWidth, glass: getComputedStyle(r.querySelector(".hd")).backdropFilter, end, start: box(log.firstElementChild).top >= box(r.querySelector(".hd")).bottom }; });
      ok(gl.outline === "none" && gl.border === "1px" && /blur/.test(gl.glass) && gl.end && gl.start, "chat look: glass header and text box, a thin border, first and last message in full view", gl);
      const fit = await page.evaluate(() => { const r = document.getElementById("rarbot").shadowRoot, w = e => Math.round(e.getBoundingClientRect().width), c = r.getElementById("chat"); return { hd: c.clientWidth - w(r.querySelector(".hd")), ft: c.clientWidth - w(r.getElementById("ft")), room: r.querySelector(".hd").offsetHeight + r.getElementById("ft").offsetHeight, min: !!r.getElementById("min") }; });
      ok(fit.hd === 0 && fit.ft === 0 && fit.room <= 135 && !fit.min, "chat look: header and text box as wide as the window, low, and no minimise button", fit);
      await page.keyboard.press("Escape"); ok(await page.locator("#bot").evaluate(b => b.matches(":focus-visible") && getComputedStyle(b).outlineStyle) === "none", "no ring round the robot, also with keyboard focus");
      ok(!page.errs.length, "chat look: no page errors", page.errs); await page.context().close();
    }
  } finally { await browser.close(); srv.close(); }
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nRAR-AI bot test OK"); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
