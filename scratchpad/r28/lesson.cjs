// Runs a down-the-line analysis on the GolfDB test clip at phone size and photographs the mark screen,
// the reveal and the lesson (top to bottom), for checking the look. Usage: node lesson.cjs <tag>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const tag = process.argv[2] || 'a', D = __dirname;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.resolve(D, '../testdata/golfdb_test.mp4'));
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${D}/ls-${tag}-0-import.png`, fullPage: true });
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${D}/ls-${tag}-1-mark.png` });
  await p.getByRole('button', { name: 'Analyse', exact: true }).click();
  await p.waitForTimeout(4000);
  await p.screenshot({ path: `${D}/ls-${tag}-2-reading.png` });
  await p.waitForFunction(() => window.__tl && window.__tl.result && window.__tl.result.views, null, { timeout: 900000 });
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(1500); await p.screenshot({ path: `${D}/ls-${tag}-3-reveal${i}.png` }); }
  // through to the lesson, if the reveal waits for a tap
  for (const name of ['See your lesson', 'Open the lesson', 'Continue', 'See the lesson']) {
    const bt = p.getByRole('button', { name }); if (await bt.count()) { await bt.first().click().catch(() => {}); await p.waitForTimeout(1500); }
  }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${D}/ls-${tag}-4-lesson.png` });
  await p.screenshot({ path: `${D}/ls-${tag}-5-lesson-full.png`, fullPage: true });
  for (const t of ['Numbers', 'Briefing', 'Plan']) {
    const bt = p.getByRole('tab', { name: t }).or(p.getByRole('button', { name: t, exact: true }));
    if (await bt.count()) { await bt.first().click().catch((e) => console.log('tab', t, e.message)); await p.waitForTimeout(1500); await p.screenshot({ path: `${D}/ls-${tag}-6-${t.toLowerCase()}.png`, fullPage: true }); }
    else console.log('no tab', t);
  }
  console.log('screen', await p.evaluate(() => document.getElementById('app').dataset.screen));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
