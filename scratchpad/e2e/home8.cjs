// Home and tab bar at phone and desktop, light and dark, with a name in the greeting.
const { chromium } = require('playwright');
const path = require('path');
const out = path.join(__dirname, 'r8');
const name = process.argv[2] || 'Alex';
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  for (const [w, hgt, dpr] of [[390, 844, 2], [1440, 900, 1]]) {
    for (const scheme of ['dark', 'light']) {
      const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: dpr, colorScheme: scheme });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errs.push(`${w}${scheme} pageerror: ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error') errs.push(`${w}${scheme} console: ${m.text().slice(0, 200)}`); });
      await p.addInitScript((n) => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:prefs', JSON.stringify({ name: n, hand: 'right' })); } catch {} }, name);
      await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
      await p.waitForTimeout(4200);
      await p.screenshot({ path: path.join(out, `home-${w}-${scheme}.png`) });
      if (w === 390 && scheme === 'dark') {
        await p.getByRole('button', { name: 'Lessons' }).click();
        await p.waitForTimeout(160);
        await p.screenshot({ path: path.join(out, `tab-mid-${scheme}.png`) });
        await p.waitForTimeout(900);
        await p.screenshot({ path: path.join(out, `lessons-${w}-${scheme}.png`) });
        await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await p.waitForTimeout(500);
        await p.screenshot({ path: path.join(out, `lessons-end-${w}-${scheme}.png`) });
      }
      await ctx.close();
    }
  }
  console.log(errs.join('\n') || 'no errors');
  await b.close();
})();
