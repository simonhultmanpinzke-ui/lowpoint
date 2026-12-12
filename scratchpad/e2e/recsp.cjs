const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const dir = path.join(__dirname, 'recsp'); require('fs').rmSync(dir, { recursive: true, force: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', recordVideo: { dir, size: { width: 390, height: 844 } } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForTimeout(6500);
  await ctx.close(); await b.close();
  console.log(require('fs').readdirSync(dir));
})();
