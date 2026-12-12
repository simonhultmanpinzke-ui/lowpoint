// Analyse the sample once; dump what the 3D viewer needs (for the offline harness); shoot the video and the 3D at each P.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const out = path.join(__dirname, 'v3d2');
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Analyse' }).click();
  await p.waitForSelector('.unlock', { timeout: 900000 });
  const d = await p.evaluate(() => {
    const R = window.__tl.result;
    return { kind: R.kind, club: R.club, hand: R.hand, heightM: R.heightM, P: R.P, phases: R.phases || null,
      fused: { mode: R.fused.mode, t: R.fused.t, base: R.fused.base, frames: R.fused.frames }, club3d: R.club3d,
      dtl: { W: R.views.dtl.tr.W, H: R.views.dtl.tr.H, club: R.views.dtl.tr.club, lm: R.views.dtl.tr.lm, t: R.views.dtl.t } };
  });
  fs.writeFileSync('/tmp/claude-0/s/895735921151/scratchpad/sync/r.json', JSON.stringify(d));
  // the score unlock flies into the lesson by itself
  await p.waitForSelector('.lesson-page .media', { timeout: 30000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  await p.waitForTimeout(1500);
  const v = await p.$('.v3d'), vid = await p.$('.vbox');
  for (const P of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']) {
    const btn = p.locator(`.prail button:has(b:text-is("${P}"))`).first();
    if (await btn.count()) await btn.click(); else console.log('no rail button', P);
    await p.waitForTimeout(900);
    await v.screenshot({ path: path.join(out, `v-${P}.png`) });
    await vid.screenshot({ path: path.join(out, `vid-${P}.png`) });
  }
  console.log(JSON.stringify({ errs }));
  await b.close();
})();
