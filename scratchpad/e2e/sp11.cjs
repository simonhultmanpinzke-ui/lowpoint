const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = path.join(__dirname, 'sp11');
  const b = await chromium.launch();
  for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desk', { width: 1440, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: 'dark' });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.goto('http://127.0.0.1:8777/index.html');
    const t0 = Date.now();
    for (const ms of [250, 900, 1350, 1700, 2400, 3300]) {
      await p.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
      await p.screenshot({ path: path.join(out, `${name}-${String(ms).padStart(4, '0')}.png`) });
    }
    await p.waitForTimeout(1800);
    await p.screenshot({ path: path.join(out, `${name}-home.png`) });
    console.log(name, errs.join(' | ') || 'no errors');
    await ctx.close();
  }
  await b.close();
})();
