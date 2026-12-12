// Short phone clip of the round-8 motion: home entrance, tab pill, Me sheet, door launch, a picked clip.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const dir = path.join(__dirname, 'motion8'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, recordVideo: { dir, size: { width: 390, height: 844 } } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const w = (ms) => p.waitForTimeout(ms);
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:prefs', JSON.stringify({ name: 'Alex', hand: 'right' })); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await w(4200);
  await p.getByRole('button', { name: 'Lessons', exact: true }).click(); await w(1800);
  await p.getByRole('button', { name: 'Home', exact: true }).click(); await w(2600);
  await p.getByRole('button', { name: 'Me', exact: true }).click(); await w(1800);
  await p.keyboard.press('Escape'); await w(1000);
  await p.getByRole('button', { name: 'Analyse a swing' }).click(); await w(1800);
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4')); await w(2200);
  const video = p.video(); await ctx.close();
  console.log(JSON.stringify({ video: await video.path(), errs }));
  await b.close();
})();
