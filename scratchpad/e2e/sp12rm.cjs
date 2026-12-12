const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForTimeout(1200);
  await p.screenshot({ path: __dirname + '/sp12/reduced.png' });
  await p.waitForFunction(() => !document.querySelector('.splash'), null, { timeout: 15000 });
  console.log('reduced: splash gone after', Date.now() - t0, 'ms;', errs.join(' | ') || 'no errors');
  // tap to skip, full motion
  const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const q = await c2.newPage(); const e2 = [];
  q.on('pageerror', (e) => e2.push(e.message));
  await q.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await q.goto('http://127.0.0.1:8777/index.html');
  await q.waitForTimeout(1500);
  const t1 = Date.now(); await q.mouse.click(200, 400);
  await q.waitForFunction(() => !document.querySelector('.splash'), null, { timeout: 15000 });
  console.log('tap to skip: gone after', Date.now() - t1, 'ms;', e2.join(' | ') || 'no errors');
  await b.close();
})();
