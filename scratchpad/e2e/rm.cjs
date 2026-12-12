const { chromium } = require('playwright');
const out = '/tmp/claude-0/s/895735921151/scratchpad/e2e/r5';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8777/');
  await p.waitForTimeout(600); await p.screenshot({ path: `${out}/rm-splash.png` });
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/rm-scene1.png` });
  await p.waitForTimeout(7000); await p.screenshot({ path: `${out}/rm-scene1-later.png` });
  // tap right two-thirds to advance
  await p.mouse.click(330, 420); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/rm-scene2.png` });
  await p.getByRole('button', { name: 'Skip' }).click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Tee it up/ }).click(); await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/rm-home.png` });
  await p.getByRole('button', { name: 'Lessons', exact: true }).click(); await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/rm-lessons.png` });
  await p.getByRole('button', { name: 'Me', exact: true }).click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Replay the intro' }).click(); await p.waitForTimeout(600);
  console.log(JSON.stringify({ errs, story: await p.locator('.story').count(), prefs: await p.evaluate(() => localStorage.getItem('tourline:prefs')) }));
  await b.close();
})();
