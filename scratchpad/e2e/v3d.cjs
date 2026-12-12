// Analyse the sample swing once, then shoot the 3D viewer at P1, P4, P7, P10 with body and skeleton, and variants.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2] || path.join(__dirname, 'v3d');
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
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
  // the score unlock flies into the lesson by itself
  await p.waitForSelector('.lesson-page .media', { timeout: 30000 });
  await p.waitForSelector('.unlock', { state: 'detached', timeout: 20000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(out, 'ws.png') });
  const v = await p.$('.v3d');
  for (const P of ['P1', 'P4', 'P6', 'P7', 'P10']) {
    const btn = p.locator(`.prail button:has(b:text-is("${P}"))`).first();
    if (await btn.count()) await btn.click(); else console.log('no rail button', P);
    await p.waitForTimeout(900);
    await v.screenshot({ path: path.join(out, `v-${P}.png`) });
    const vid = await p.$('.stage');
    if (vid) await vid.screenshot({ path: path.join(out, `vid-${P}.png`) });
  }
  await p.getByRole('button', { name: 'Face on' }).click();
  await p.waitForTimeout(700);
  await v.screenshot({ path: path.join(out, 'v-fo-P10.png') });
  await p.locator('.toggle', { hasText: '3D body' }).click();
  await p.waitForTimeout(700);
  await v.screenshot({ path: path.join(out, 'v-fo-nobody.png') });
  console.log(JSON.stringify({ errs }));
  await b.close();
})();
