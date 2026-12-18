// Quick phone shots of the plain screens for the Forge restyle. Usage: node screens.cjs <tag>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const tag = process.argv[2] || 'a', OUT = path.join(__dirname, 'scr');
  const URL0 = 'http://127.0.0.1:8777/index.html?debug&nosplash';
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const shot = (n, full) => p.screenshot({ path: path.join(OUT, `${tag}-${n}.png`), fullPage: !!full });
  await p.goto(URL0); await p.waitForTimeout(1500); await shot('01-home');
  await p.getByRole('button', { name: 'Library', exact: true }).click(); await p.waitForTimeout(900); await shot('02-library');
  await p.getByRole('button', { name: 'Lessons', exact: true }).click(); await p.waitForTimeout(900); await shot('03-lessons', true);
  await p.getByRole('button', { name: 'Me', exact: true }).click(); await p.waitForTimeout(800); await shot('04-me');
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.locator('.pill.plans, .tier-chip').first().click(); await p.waitForTimeout(800); await shot('05-plans');
  await p.evaluate(() => { const s = document.querySelector('.sheet'); if (s) s.scrollTop = 520; }); await p.waitForTimeout(300); await shot('06-plans-2');
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.goto(URL0); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(900); await shot('07-import', true);
  await p.getByRole('button', { name: 'Back' }).click(); await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Analyse a putt' }).click(); await p.waitForTimeout(900); await shot('08-putt', true);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
