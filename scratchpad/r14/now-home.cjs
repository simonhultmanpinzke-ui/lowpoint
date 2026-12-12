const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForSelector('.door-swing.has3d', { timeout: 60000 }); await p.waitForTimeout(2500);
  await p.screenshot({ path: path.join(__dirname, 'mock', 'out', 'home-now.png') }); await b.close();
})();
