const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [w, hh] = (process.env.VP || '390x844').split('x').map(Number);
  const p = await b.newPage({ viewport: { width: w, height: hh }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8777/index.html');
  const t0 = Date.now(); const out = process.env.OUT || 'sp';
  for (let i = 0; i < (+process.env.N || 24); i++) {
    await p.waitForTimeout(+process.env.STEP || 500);
    await p.screenshot({ path: path.join(__dirname, out, String(i).padStart(2, '0') + '.png') });
  }
  console.log('done', Date.now() - t0, JSON.stringify(errs));
  await b.close();
})();
