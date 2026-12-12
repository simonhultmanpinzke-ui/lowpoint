// Screen recording of the swing analysis flow; logs the times to cut the long analysis wait out.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'rec'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const W = 1366, H = 900;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir, size: { width: W, height: H } } });
  const p = await ctx.newPage();
  const t0 = Date.now(), marks = {};
  const mark = (k) => { marks[k] = (Date.now() - t0) / 1000; };
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.waitForTimeout(3500);
  mark('home');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.waitForTimeout(1500);
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(2000);
  await p.getByRole('button', { name: 'Analyse' }).click();
  mark('analyse');
  await p.waitForSelector('.unlock', { timeout: 900000 });
  mark('unlock');
  // the score unlock flies into the lesson by itself
  await p.waitForSelector('.lesson-page .media', { timeout: 30000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => { const m = document.querySelector('.media'); window.scrollTo({ top: m.getBoundingClientRect().top + scrollY - 90, behavior: 'smooth' }); });
  await p.waitForTimeout(1500);
  const rail = (P) => p.locator(`.prail button:has(b:text-is("${P}"))`).first();
  await p.selectOption('select[aria-label="Playback speed"]', String(1 / 4));
  await rail('P1').click();
  await p.waitForTimeout(800);
  mark('play1');
  await p.getByRole('button', { name: 'Play' }).click();
  await p.waitForTimeout(13000);
  await p.getByRole('button', { name: 'Pause' }).click().catch(() => {});
  for (const P of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']) { await rail(P).click(); await p.waitForTimeout(1300); }
  await p.getByRole('button', { name: 'Face on' }).click();
  await rail('P1').click();
  await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Play' }).click();
  await p.waitForTimeout(13000);
  await p.getByRole('button', { name: 'Pause' }).click().catch(() => {});
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await p.waitForTimeout(1200);
  for (const tab of ['Positions', 'Motion', 'Briefing']) {
    await p.getByRole('tab', { name: tab }).click().catch(async () => { await p.getByRole('button', { name: tab, exact: true }).click(); });
    await p.waitForTimeout(3500);
  }
  mark('end');
  const video = p.video();
  await ctx.close();
  const vp = await video.path();
  console.log(JSON.stringify({ marks, video: vp, errs }));
  await b.close();
})();
