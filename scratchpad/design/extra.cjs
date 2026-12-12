// Splash, first-run story and dark-mode home at phone size.
const { chromium, devices } = require('playwright');
const path = require('path');
const out = path.join(__dirname, process.env.OUT || 'c2');
require('fs').mkdirSync(out, { recursive: true });
const URL = `http://127.0.0.1:${process.env.PORT || 8777}/index.html`;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const phone = { ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } };
  const errs = [];
  // splash and story (first run)
  {
    const ctx = await b.newContext(phone);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('intro: ' + e.message));
    await p.goto(URL);
    for (const t of [600, 1400, 2600]) { await p.waitForTimeout(t === 600 ? 600 : t - 600); await p.screenshot({ path: path.join(out, `splash-${t}.png`) }); }
    await p.waitForTimeout(2500);
    for (let i = 0; i < 7; i++) {
      await p.screenshot({ path: path.join(out, `story-${i}.png`) });
      const next = p.getByRole('button', { name: /next|continue|start|let|go/i });
      if (await next.count()) await next.first().click().catch(() => {}); else await p.mouse.click(300, 420);
      await p.waitForTimeout(1600);
    }
    await ctx.close();
  }
  // dark home, lessons, plans
  for (const [tag, opts] of [['m', phone], ['d', { viewport: { width: 1440, height: 900 } }]]) {
    const ctx = await b.newContext({ ...opts, colorScheme: 'dark' });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('dark: ' + e.message));
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:name', 'Simon'); } catch {} });
    await p.goto(URL + '?nosplash'); await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(out, `${tag}-dark-home.png`) });
    await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(1200);
    await p.screenshot({ path: path.join(out, `${tag}-dark-import.png`) });
    await p.goto(URL + '?nosplash'); await p.waitForTimeout(1500);
    const lt = p.locator('nav').getByText('Lessons');
    if (await lt.count()) { await lt.first().click(); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, `${tag}-dark-lessons.png`) }); }
    const plans = p.getByRole('button', { name: 'Plans' });
    if (await plans.count()) { await plans.first().click(); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, `${tag}-dark-plans.png`) }); }
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
