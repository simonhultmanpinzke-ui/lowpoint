const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [n, w, hh, cs] of [['h-390', 390, 844, 'light'], ['h-390-dark', 390, 844, 'dark'], ['h-664', 390, 664, 'light'], ['h-1440', 1440, 900, 'light']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 1, colorScheme: cs });
    const p = await ctx.newPage(); await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(4200);
    await p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') }); await ctx.close();
  }
  await b.close();
})();
