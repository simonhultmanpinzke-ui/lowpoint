const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'recsp2'); fs.rmSync(dir, { recursive: true, force: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', recordVideo: { dir, size: { width: 780, height: 1688 } } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForFunction(() => !document.querySelector('.splash'), null, { timeout: 20000 });
  await p.waitForTimeout(1200);
  await ctx.close(); await b.close();
  console.log(fs.readdirSync(dir), errs.join(' | ') || 'no errors');
})();
