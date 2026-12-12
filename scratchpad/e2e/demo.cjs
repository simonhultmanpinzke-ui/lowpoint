const { chromium } = require('playwright');
const [,, W = '1280', H = '820', out = '/tmp/claude-0/s/895735921151/scratchpad/e2e/demo', shots = '6', gap = '450'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, hasTouch: +W < 600 });
  await ctx.addInitScript(() => { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:prefs', JSON.stringify({ name: 'Simon', hand: 'right' })); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()); });
  await p.goto('http://localhost:8777/?nosplash', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  const tag = `${W}x${H}`;
  const el = await p.$('.door-swing');
  for (let i = 0; i < +shots; i++) {
    await (el ? el.screenshot({ path: `${out}/${tag}-door-${i}.png` }) : p.screenshot({ path: `${out}/${tag}-door-${i}.png` }));
    await p.waitForTimeout(+gap);
  }
  await p.screenshot({ path: `${out}/${tag}-home.png` });
  console.log(JSON.stringify({ errs: errs.slice(0, 12), has3d: await p.evaluate(() => !!document.querySelector('.door.has3d')), canvas: await p.evaluate(() => { const c = document.querySelector('.demo3d'); return c ? [c.width, c.height] : null; }) }));
  await b.close();
})();
