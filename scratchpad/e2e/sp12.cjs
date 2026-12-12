// record the opening at phone and desktop size, then pull stills from the video
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'sp12'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const b = await chromium.launch();
  for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desk', { width: 1440, height: 900 }]]) {
    const vdir = path.join(dir, name);
    const ctx = await b.newContext({ viewport: vp, colorScheme: 'dark', recordVideo: { dir: vdir, size: vp } });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.goto('http://127.0.0.1:8777/index.html');
    await p.waitForTimeout(9500);
    const gone = await p.evaluate(() => !document.querySelector('.splash'));
    console.log(name, 'splash removed:', gone, errs.join(' | ') || 'no errors');
    await ctx.close();
  }
  await b.close();
})();
