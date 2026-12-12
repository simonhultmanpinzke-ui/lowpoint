// Process the GolfDB sample (DTL only) and capture video + 3D at key positions.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2] || path.join(__dirname, 'club');
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Analyse' }).click();
  const t0 = Date.now();
  await p.waitForSelector('.reveal', { timeout: 900000 });
  console.log('processing ms', Date.now() - t0);
  await p.waitForTimeout(5000);
  await p.getByRole('button', { name: /Open your in-depth lesson/ }).click();
  await p.waitForSelector('.media', { timeout: 30000 });
  await p.waitForTimeout(3000);
  await p.waitForTimeout(2000);
  const dump = await p.evaluate(() => {
    const R = window.__tl?.result; if (!R) return null;
    const V = R.views.dtl;
    return { t: V.t, fs: V.fs, addrK: V.addrK, view: 'dtl', P: Object.fromEntries(Object.entries(V.events.P).map(([k, x]) => [k, x.k])),
      club: V.club.map((c) => (c ? { grip: c.grip, head: c.head, conf: c.conf } : null)),
      club3d: (R.club3d || []).map((c) => (c ? { axis: c.axis, conf: c.conf, approx: c.approx } : null)), fusedP: Object.fromEntries(Object.entries(R.P).map(([k, x]) => [k, x.k])), methods: Object.fromEntries(Object.entries(V.events.P).map(([k, x]) => [k, x.method])) };
  });
  require('fs').writeFileSync(path.join(out, 'dump.json'), JSON.stringify(dump));
  console.log('P', JSON.stringify(dump.P), JSON.stringify(dump.methods));
  const sp = await p.evaluate(() => { const tr = window.__tl?.result?.views?.dtl?.tr; return tr && tr.spot ? { spot: tr.spot.map((a) => (a ? Array.from(a, (v) => Math.round(v)) : null)), seedK: tr.seedK, seed: window.__tl.views?.dtl?.seed || null, W: tr.W, H: tr.H } : null; });
  require('fs').writeFileSync(path.join(out, 'spot.json'), JSON.stringify(sp));
  console.log('spot', sp ? sp.spot.filter(Boolean).length : 'none');
  if (process.env.SPOT_ONLY) { await b.close(); return; }
  for (const P of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']) {
    await p.getByRole('button', { name: new RegExp('^' + P + ' ') }).click();
    await p.waitForTimeout(700);
    await p.locator('.media').screenshot({ path: path.join(out, P + '.png') });
  }
  console.log(errs.join('\n'));
  await b.close();
})();
