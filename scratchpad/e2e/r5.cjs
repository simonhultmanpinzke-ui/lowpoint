const { chromium } = require('playwright');
const [,, W = '390', H = '844', out = '/tmp/claude-0/s/895735921151/scratchpad/e2e/r5'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, hasTouch: +W < 600 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const tag = `${W}x${H}`;
  await p.goto('http://localhost:8777/?debug', { waitUntil: 'load' });
  await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${tag}-00-splash-a.png` });
  await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${tag}-01-splash-b.png` });
  await p.waitForTimeout(1500);
  for (let i = 1; i <= 7; i++) {
    await p.waitForTimeout(2300);
    await p.screenshot({ path: `${out}/${tag}-1${i}-scene.png` });
    if (i < 7) await p.keyboard.press('ArrowRight');
  }
  await p.fill('.name-in', 'Simon');
  await p.click('.tee-btn');
  await p.waitForTimeout(1800);
  await p.screenshot({ path: `${out}/${tag}-20-home.png` });
  console.log(await p.evaluate(() => JSON.stringify(['.home','.doors','.door','.home-top','.greet'].map((q) => { const e = document.querySelector(q); const b = e.getBoundingClientRect(); return [q, Math.round(b.top), Math.round(b.bottom), getComputedStyle(e).transform]; })) + ' scrollY=' + scrollY));
  await p.click('.avatar');
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/${tag}-21-me.png` });
  console.log(JSON.stringify({ errs, seen: await p.evaluate(() => localStorage.getItem('tourline:intro')), prefs: await p.evaluate(() => localStorage.getItem('tourline:prefs')) }));
  await b.close();
})();
