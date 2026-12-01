/* Start-up profile of the demo build (synthetic data, no network, no service worker, no HTTP cache).
 * Measures a returning user's reload: navigation -> first view without skeleton, the worst long task, and how much
 * of each script actually ran before that view (Chrome JS coverage). Not run in CI.
 *   NODE_PATH=/opt/node-tools/node_modules node tools/perf-startup.js [cpuThrottle=4] [runs=5]
 * Demo data measures JavaScript and rendering only; real network and database time come from tools/perf-capture.js. */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), CPU = +(process.argv[2] || 4), RUNS = +(process.argv[3] || 5);
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; if (p === '/config.js') { r.writeHead(200, {'content-type':'application/javascript'}); return r.end(CFG); } const f = p.startsWith('/dev/') ? path.join(ROOT, 'tests/fixtures/demo-' + path.basename(p)) : path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
const CFG = 'window.NABIAD_CONFIG={SUPABASE_URL:"",SUPABASE_ANON_KEY:"",START_DATE:"2026-11-14"};';
const port = () => srv.address().port;
const q = (v, x) => { const s = [...v].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(x * s.length))]); };
(async () => {
  const br = await chromium.launch();
  const res = { usable: [], lt: [] };
  let cov;
  for (let run = 0; run < RUNS; run++) {
    const ctx = await br.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
    const pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await pg.route('**/fonts.g*', r => r.abort());
    // demo login: log in once, then measure a reload (= returning user start-up)
    await pg.goto(`http://localhost:${port()}/`); await pg.waitForSelector('[data-demo]'); await pg.click('[data-demo^=admin]'); await pg.waitForSelector('#view');
    await pg.waitForTimeout(800);
    if (run === 0) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: false, detailed: true }); }
    await pg.addInitScript(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => __lt.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); });
    const t0 = Date.now();
    await pg.reload({ waitUntil: 'commit' });
    await pg.waitForFunction(() => { const v = document.querySelector('#view'); return v && v.children.length && !v.querySelector('.skel'); }, null, { timeout: 60000 });
    const usable = await pg.evaluate(() => Math.round(performance.now()));
    await pg.waitForTimeout(300);
    if (run === 0) { const c = await cdp.send('Profiler.takePreciseCoverage'); cov = c.result; }
    res.usable.push(usable); const lt = await pg.evaluate(() => __lt); res.lt.push(Math.max(0, ...lt));
    await ctx.close();
  }
  console.log(`CPU x${CPU}, ${RUNS} reloads, no HTTP cache, no service worker (demo admin)`);
  console.log(`usable (navigation -> view without skeleton) ms: p50 ${q(res.usable, .5)} max ${Math.max(...res.usable)}  [${res.usable}]`);
  console.log(`worst long task ms: p50 ${q(res.lt, .5)} [${res.lt}]`);
  console.log('JS coverage at first usable view (bytes used / total):');
  for (const s of cov) { const u = s.url.replace(/^.*localhost:\d+\//, '').split('?')[0]; if (!u.endsWith('.js')) continue; const src = fs.readFileSync(path.join(ROOT, u), 'utf8'); const total = src.length; // used = ranges with count>0 at function granularity
    const fns = s.functions; const marks = new Uint8Array(total); for (const f of fns) for (const r of f.ranges) marks.fill(r.count > 0 ? 1 : 0, r.startOffset, Math.min(r.endOffset, total)); let used = 0; for (const m of marks) used += m;
    console.log(`  ${u.padEnd(34)} ${(used / 1024).toFixed(0).padStart(5)} KB / ${(total / 1024).toFixed(0).padStart(5)} KB  (${(100 * used / total).toFixed(0)}%)`); }
  await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
