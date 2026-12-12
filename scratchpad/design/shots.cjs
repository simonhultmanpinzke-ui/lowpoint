// Screens without analysis: home, import, plans sheet, Lessons, at phone and desktop.
const { chromium, devices } = require('playwright');
const path = require('path');
const out = path.join(__dirname, process.env.OUT || 'before');
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [tag, opts] of [['m', { ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } }], ['d', { viewport: { width: 1440, height: 900 } }]]) {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:name', 'Simon'); } catch {} });
    await p.goto(`http://127.0.0.1:${process.env.PORT || 8777}/index.html?nosplash`);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(out, tag + '-home.png'), fullPage: true });
    await p.getByRole('button', { name: 'Analyse a swing' }).click();
    await p.waitForTimeout(1200);
    await p.screenshot({ path: path.join(out, tag + '-import.png'), fullPage: true });
    await p.goto(`http://127.0.0.1:${process.env.PORT || 8777}/index.html?nosplash`);
    await p.waitForTimeout(1500);
    const lt = p.locator('nav').getByText('Lessons');
    if (await lt.count()) { await lt.first().click(); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, tag + '-lessons.png'), fullPage: true }); }
    const plans = p.getByRole('button', { name: 'Plans' });
    if (await plans.count()) { await plans.first().click(); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, tag + '-plans.png') }); }
    console.log(tag, 'errors', errs);
    await ctx.close();
  }
  await b.close();
})();
