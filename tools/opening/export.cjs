const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join('work/site', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/json' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 200)));
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForFunction(() => window.__open, null, { timeout: 20000 });
  const mode = process.argv[2];
  if (mode === 'look') { for (const [v, over] of [['fo', {}], ['dtl', { view: 'dtl', aimZ: 1.0 }]]) { const m = await p.evaluate((o) => window.__open('hero.json', o), { W: 300, H: 420, ...over }); if (v === 'fo') console.log(JSON.stringify({ P: m.P, T: m.T, h: m.height, L: m.L, ball: m.ball, miss: m.miss }));
      const ks = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']; for (const k of ks) { const u = await p.evaluate((t) => window.__pic(t), m.P[k]); fs.writeFileSync('work/lk_' + v + '_' + k + '.jpg', Buffer.from(u.split(',')[1], 'base64')); } } }
  else { const m = await p.evaluate(() => window.__open('hero.json')); const fps = 240, N = Math.floor(m.T * fps), F = []; for (let i = 0; i <= N; i++) F.push(await p.evaluate((t) => window.__pose(t), i / fps)); m.club = await p.evaluate(() => window.__club()); fs.writeFileSync('work/swing.json', JSON.stringify({ ...m, fps, F })); console.log(N, JSON.stringify(m.P), m.L); }
  await b.close(); srv.close();
})();
