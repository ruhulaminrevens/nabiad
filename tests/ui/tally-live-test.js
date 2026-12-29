const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '../..');
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };
const CFG = 'window.NABIAD_CONFIG={SUPABASE_URL:"",SUPABASE_ANON_KEY:"",START_DATE:"2026-11-14"};';
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; if (p === '/config.js') { r.writeHead(200, {'content-type':'application/javascript'}); return r.end(CFG); } const f = p.startsWith('/dev/') ? path.join(ROOT, 'tests/fixtures/demo-' + path.basename(p)) : path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
/* v6.305: an open Tally page renews itself when tally_live_mark() moves, waits while somebody types, and shows a company's new name. */
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1366, height: 800 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForSelector('[data-demo]'); await pg.click('[data-demo^=admin]'); await pg.waitForSelector('#view');
  await pg.evaluate(() => { location.hash = '#/pl'; }); await pg.waitForSelector('.pl-card'); await pg.waitForTimeout(400);
  const r = await pg.evaluate(async () => {
    const out = [], calls = []; let at = 't1', names = {}, amt = 5, fail = false;
    sb = { rpc: async (n, a) => { calls.push(n); return n === 'tally_live_mark' ? fail ? { error: { code: 'PGRST202' } } : { data: { at, names } } : { data: { amt, a } }; } };
    TL.test = true; const again = () => { TL.asked = 1; TL.done = 0; TL.touch = 0; document.activeElement?.blur(); return tlTick(); };
    let draws = 0, seen = null; const load = async () => { draws++; seen = (await tallyCached('gpl:t', () => sb.rpc('group_pl', { x: 1 }))).data.amt; };
    tlPage(load); await load(); await again(); calls.length = 0;
    out.push(['first mark is only remembered', draws === 1]);
    await again(); out.push(['nothing new: one tiny read, no redraw', calls.join() === 'tally_live_mark' && draws === 1]);
    at = 't2'; amt = 9; calls.length = 0; await again(); out.push(['a change is read once and shown', calls.join() === 'tally_live_mark,group_pl' && draws === 2 && seen === 9]);
    at = 't3'; await again(); out.push(['same figures: no redraw', draws === 2]);
    const y = document.createElement('input'); $('#view').append(y); at = 't4'; amt = 12; TL.asked = 1; TL.done = 0; TL.touch = 0; y.focus(); await tlTick(); out.push(['waits while a field is in use', draws === 2 && TL.due]);
    await again(); out.push(['and catches up afterwards', draws === 3 && seen === 12]);
    DCACHE['roi:old'] = { t: 1, u: 1, v: { data: 1 }, fn: () => { throw 1; } }; at = 't5'; await again(); out.push(['figures of other pages are forgotten, not read', !DCACHE['roi:old']]);
    const key = 'Nabiad Savar Coil Factory'; names = { [key]: 'Savar New Name', 'Nabiad-Cash & Bank': 'NABIAD-CASH & BANK' }; await again();
    const row = GRP_CO.find(x => x[0].test(key)); out.push(['new company name in the lists', tco(key) === 'Savar New Name' && row[1] === 'Savar New Name' && row[0].test(key)]);
    out.push(['capital letters only: the short label stays', GRP_CO[0][1] === 'NABIAD CASH & BANK' && tallyLbl('Nabiad-Cash & Bank') === 'NABIAD-CASH & BANK']);
    names = {}; await again(); out.push(['named back', tco(key) === key && row[1] === 'Savar Coil Factory']);
    const real = sb.rpc; let bad = true; amt = 20; at = 't6'; DCACHE['gpl:two'] = { t: Date.now(), u: Date.now(), v: { data: { amt: 1 } }, fn: async () => { if (bad) throw new Error('timeout'); return { data: { amt: 1 } }; } };
    const n0 = draws; await again(); out.push(['one read fails: the other is still shown, and it is tried again', draws === n0 + 1 && seen === 20 && TL.due]);
    bad = false; await again(); out.push(['the second try settles it', !TL.due]);
    const sel = document.createElement('select'); sel.innerHTML = grpOpts(0); $('#view').append(sel); const val = [...sel.options].map(o => o.value).join();
    sel.focus(); TL.touch = 0; out.push(['a chosen dropdown does not stop it', document.activeElement === sel && !tlBusyUser()]);
    names = { [key]: 'Savar 2' }; await again(); out.push(['open pickers get the new name, same values', [...sel.options].some(o => o.text === 'Savar 2') && val === [...sel.options].map(o => o.value).join()]); names = {}; await again();
    sb = { rpc: async () => ({ error: { message: 'Failed to fetch', code: '' } }) }; await again(); out.push(['a short network break does not stop it', TL.wait === 20000]); sb = { rpc: real };
    tlPage(() => 0, false, -1); out.push(['a page already left cannot register', TL.page.load === load]);
    fail = true; calls.length = 0; await again(); await tlTick(); out.push(['not set up in the database: asks again only after ten minutes', TL.wait === 600000]);
    TL.test = false; return out;
  });
  // the real page, redrawn in place: same scroll, no placeholder, no page errors
  await pg.evaluate(() => { location.hash = '#/dash'; }); await pg.waitForTimeout(500);
  for (const k of ['pl', 'boss', 'roi', 'ratios', 'bflow', 'tbal', 'bsheet', 'tallydash', 'dparty']) {
    if (!await pg.evaluate(k => allowed().includes(k), k)) continue;
    await pg.evaluate(k => { location.hash = '#/' + k; }, k); await pg.waitForTimeout(700);
    const o = await pg.evaluate(async k => {
      const has = !!TL.page; if (!has) return { has };
      window.scrollTo({ top: 300, behavior: 'instant' }); const y = scrollY, n = $('#view').innerText.length;
      let skel = 0; const m = new MutationObserver(() => { if ($('#view .skel')) skel++; }); m.observe($('#view'), { childList: true, subtree: true });
      tlRedraw(); await new Promise(r => setTimeout(r, 900)); m.disconnect(); return { has, same: Math.abs(scrollY - y) < 3 && Math.abs($('#view').innerText.length - n) < n * .05, skel };
    }, k);
    r.push([`${k}: renewed in place`, o.has && o.same && !o.skel]); if (!(o.has && o.same && !o.skel)) console.log(k, o);
  }
  r.forEach(([k, ok]) => console.log(ok ? 'PASS' : 'FAIL', k));
  console.log('page errors:', errs.length, errs.slice(0, 3));
  await br.close(); srv.close();
  if (errs.length || r.some(([, ok]) => !ok)) process.exit(1);
  console.log('tally-live-test PASS');
})();
