const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = require('path').resolve(__dirname, '../..');
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };
const CFG = 'window.NABIAD_CONFIG={SUPABASE_URL:"",SUPABASE_ANON_KEY:"",START_DATE:"2026-11-14"};';
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; if (p === '/config.js') { r.writeHead(200, {'content-type':'application/javascript'}); return r.end(CFG); } const f = p.startsWith('/dev/') ? path.join(ROOT, 'tests/fixtures/demo-' + path.basename(p)) : path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
/* v6.255 speed: kept Tally answers (tallyCached / dropCache / tdBust) and collection writes renewing the Dashboard cache; no page errors on any route. */
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForSelector('[data-demo]'); await pg.click('[data-demo^=admin]'); await pg.waitForSelector('#view');
  const r = await pg.evaluate(async () => {
    const out = []; let n = 0; const call = () => { n++; return Promise.resolve({ data: { n } }); };
    const a = await tallyCached('gbi:x', call), b = await tallyCached('gbi:x', call); out.push(['kept', n === 1 && a === b]);
    dropCache('gbi:'); await tallyCached('gbi:x', call); out.push(['dropped renews', n === 2]);
    let m = 0; const bad = () => { m++; return Promise.resolve({ error: { code: 'X', message: 'boom' } }); };
    let e1; try { await tallyCached('gpl:y', bad); } catch (e) { e1 = e; } try { await tallyCached('gpl:y', bad); } catch { }
    out.push(['error thrown with code', e1?.code === 'X'], ['error not kept', m === 2]);
    let k = 0; const slow = () => new Promise(r => setTimeout(() => r({ data: ++k }), 50)); await Promise.all([tallyCached('rc:z', slow), tallyCached('rc:z', slow)]); out.push(['in-flight shared', k === 1]);
    tdBust(); out.push(['tdBust clears', !Object.keys(DCACHE).some(x => /^(gbi|gpl|rc):/.test(x))]);
    let w = 0; const orig = API.dcolStatus; DCACHE['dcol7'] = { t: Date.now(), v: [] }; try { await API.dcolStatus([], 'approved', ''); } catch { } out.push(['dcol write drops dash cache', !DCACHE['dcol7']]);
    return out;
  });
  r.forEach(([k, ok]) => console.log(ok ? 'PASS' : 'FAIL', k));
  for (const k of await pg.evaluate(() => allowed())) { await pg.evaluate(k => location.hash = '#/' + k, k); await pg.waitForTimeout(250); }
  console.log('page errors over all routes:', errs.length, errs.slice(0, 3));
  await br.close(); srv.close();
  if (errs.length || r.some(([, ok]) => !ok)) process.exit(1);
  console.log('nav-cache-test PASS');
})();
