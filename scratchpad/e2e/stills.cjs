const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'stills'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const b = await chromium.launch(), errs = [];
  for (const [name, vp, dsf] of [['phone', { width: 390, height: 844 }, 2], ['desk', { width: 1440, height: 900 }, 1]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dsf, colorScheme: 'dark' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text()); });
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.clock.install({ time: new Date('2026-12-09T20:00:00Z') });
    await p.clock.pauseAt(new Date('2026-12-09T20:00:01Z'));
    await p.goto('http://127.0.0.1:8777/index.html');
    await p.waitForTimeout(2500);
    let t = 0;
    for (const at of [0.4, 1.3, 2.15, 2.6]) { await p.clock.runFor(Math.round((at - t) * 1000)); t = at; await p.screenshot({ path: path.join(dir, `${name}-${at}.png`) }); }
    await ctx.close();
  }
  console.log(errs.join('\n') || 'no errors');
  await b.close();
})();
