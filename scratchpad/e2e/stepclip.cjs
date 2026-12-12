// Render the opening frame by frame with a controlled clock, so the clip has the real timing.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'stepclip'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.clock.install({ time: new Date('2026-12-09T20:00:00Z') });
  await p.clock.pauseAt(new Date('2026-12-09T20:00:01Z'));
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForTimeout(2500); // real time: the swing data and fonts load
  const FPS = 30, N = Math.round(FPS * 9.4);
  for (let i = 0; i < N; i++) {
    await p.clock.runFor(1000 / FPS);
    await p.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.png') });
  }
  console.log('frames', N, errs.join(' | ') || 'no errors');
  await b.close();
})();
