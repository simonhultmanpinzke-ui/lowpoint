// Full paid flow on the sample swing: analyse, score unlock, free first lesson, plan; then a snapshot, buy a lesson, upgrade.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2] || path.join(__dirname, 'flow');
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
  const shot = (n, full) => p.screenshot({ path: path.join(out, n + '.png'), fullPage: !!full });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Analyse' }).click();
  await p.waitForTimeout(25000);
  await shot('1-analysing');
  const t0 = Date.now();
  await p.waitForSelector('.unlock', { timeout: 900000 });
  console.log('processing ms', Date.now() - t0);
  await p.waitForTimeout(2600);
  await shot('2-unlock-locked');
  // the reveal flies into the lesson on its own; the first lesson opens in-depth for free
  await p.waitForSelector('.lesson-page .media', { timeout: 20000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  await p.waitForTimeout(3500);
  await shot('5-ws-indepth');
  await shot('5b-ws-indepth-full', true);
  await p.getByRole('button', { name: 'Your 2-week plan' }).click();
  await p.waitForTimeout(600);
  await p.locator('.tick').first().click();
  await p.waitForTimeout(900);
  await shot('6-plan-tick');
  // second lesson as a paid snapshot
  await p.evaluate(() => { const s = window.__tlw(); s.lessons[0].tier = 'snapshot'; s.freeLessonUsed = true; s.credits = { lesson: 0, indepth: 0, upgrade: 0 }; s.lessons[0].recheckUntil = null; window.__tlgo('reveal'); });
  await p.waitForSelector('.lesson-page .media', { timeout: 20000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  await p.waitForTimeout(1500);
  await shot('8-ws-snapshot', true);
  await p.getByRole('tab', { name: /Positions/ }).click();
  await p.waitForTimeout(500);
  await shot('9-locked-positions');
  await p.getByRole('tab', { name: /Lesson/ }).click();
  await p.locator('.price-btn').first().click();
  await p.waitForTimeout(700);
  await shot('9b-buy-sheet');
  await p.getByRole('button', { name: 'Confirm test purchase' }).click();
  await p.waitForTimeout(3000);
  await shot('10-ws-lesson', true);
  await p.locator('.side-actions .btn.gold').click();
  await p.waitForTimeout(600);
  await shot('11-upgrade-confirm');
  await p.getByRole('button', { name: 'Confirm test purchase' }).click();
  await p.waitForTimeout(3000);
  await shot('12-ws-upgraded', true);
  // the crash case: a two-camera swing whose biggest address fault is posture (spineDTL) or arm hang
  for (const [id, v] of [['spineDTL', 22], ['armHang', 9]]) {
    const r = await p.evaluate(([id, v]) => {
      const st = window.__tl;
      for (const k of ['ballPos', 'stanceRatio', 'spineDTL', 'armHang']) if (st.result.metrics[k]) delete st.result.metrics[k].values.P1;
      st.result.metrics[id] = { id, label: id, unit: '', values: { P1: { v, conf: 0.8 } } };
      st.diag = null; st.lessonId = null; st.briefing = null; st.ws = null; st.stills = null;
      window.__tlgo('reveal');
      return 'ok';
    }, [id, v]);
    await p.waitForSelector('.lesson-page .media', { timeout: 20000 });
    await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
    await p.waitForTimeout(2500);
    await shot('14-setup-' + id, true);
    console.log(id, r, await p.evaluate(() => (window.__tl.diag?.focus || []).map((f) => f.title + ' :: ' + f.fix).join(' | ')));
  }
  await p.evaluate(() => window.__tlgo('home'));
  await p.waitForTimeout(1500);
  await shot('13-home-returning', true);
  console.log('wallet', await p.evaluate(() => JSON.stringify({ ...window.__tlw(), lessons: window.__tlw().lessons.map((l) => ({ tier: l.tier, score: l.score, unlockedBy: l.unlockedBy })) })));
  console.log(errs.join('\n'));
  await b.close();
})();
