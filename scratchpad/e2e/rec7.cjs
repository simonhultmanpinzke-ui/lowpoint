// Phone-size, dark-mode screen recording of the swing analysis flow (round 7 build). Logs times for the cut.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'rec7'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const W = 390, H = 844;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: 'dark', hasTouch: true, isMobile: true,
    recordVideo: { dir, size: { width: W * 2, height: H * 2 } } });
  const p = await ctx.newPage();
  const t0 = Date.now(), marks = {};
  const mark = (k) => { marks[k] = +((Date.now() - t0) / 1000).toFixed(2); };
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const wait = (ms) => p.waitForTimeout(ms);
  const glide = async (to, ms = 1400) => {
    await p.evaluate(([y, ms]) => new Promise((res) => {
      const y0 = scrollY, t0 = performance.now(), e = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const f = (now) => { const k = Math.min(1, (now - t0) / ms); scrollTo(0, y0 + (y - y0) * e(k)); k < 1 ? requestAnimationFrame(f) : res(); };
      requestAnimationFrame(f);
    }), [to, ms]);
  };
  const yOf = (sel, off = 70) => p.evaluate(([s, o]) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + scrollY - o : scrollY; }, [sel, off]);
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await wait(4000);
  mark('home');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await wait(1800);
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await wait(1500);
  await p.getByRole('button', { name: 'Continue' }).click();
  mark('continue');
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  mark('mark-ready');
  await wait(2200);
  await p.getByRole('button', { name: 'Analyse' }).click();
  mark('analyse');
  await p.waitForSelector('.build-steps', { timeout: 900000 });
  mark('build');
  await p.waitForSelector('.unlock', { timeout: 120000 });
  mark('unlock');
  await p.waitForSelector('.lesson-page .media', { timeout: 30000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  mark('landed');
  await wait(3200);
  // read the score column, then the two fixes
  await glide(await yOf('.focus'), 1600); await wait(2600);
  await glide(await yOf('.fix-card:nth-child(1) .fix-gauge', 300), 1300); await wait(3000);
  await glide(await yOf('.fix-card:nth-child(2)'), 1500); await wait(3200);
  await glide(await yOf('.fix-card:nth-child(2) .fix-drill', 250), 1200); await wait(2600);
  // Watch on the first fix jumps to that position in the player
  await glide(await yOf('.fix-card:nth-child(1)'), 1300); await wait(900);
  mark('watch');
  await p.locator('.fix-card').first().locator('.still-go').click();
  await wait(2600);
  await p.selectOption('select[aria-label="Playback speed"]', String(1 / 4)).catch(() => {});
  const rail = (P) => p.locator(`.prail button:has(b:text-is("${P}"))`).first();
  await rail('P1').click().catch(() => {});
  await wait(900);
  await p.getByRole('button', { name: 'Play' }).click().catch(() => {});
  mark('play');
  await wait(12500);
  await p.getByRole('button', { name: 'Pause' }).click().catch(() => {});
  for (const P of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']) { await rail(P).click().catch(() => {}); await wait(1100); }
  await glide(0, 1200); await wait(700);
  for (const tab of ['Positions', 'Motion', 'Briefing']) {
    await p.getByRole('tab', { name: new RegExp('^' + tab) }).click().catch(() => {});
    await wait(1800);
    await glide(500, 1600); await wait(1400);
    await glide(0, 900); await wait(500);
  }
  mark('end');
  const video = p.video();
  await ctx.close();
  console.log(JSON.stringify({ marks, video: await video.path(), errs }));
  await b.close();
})();
