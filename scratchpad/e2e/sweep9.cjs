// Screens before the analysis, at a phone and a desktop size: home, import (empty and filled), the mark
// screen for each camera, and the first seconds of the analysis. Shots go to e2e/sw9/.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'sw9');
fs.mkdirSync(out, { recursive: true });
const clip = path.join(__dirname, '../testdata/golfdb_test.mp4');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [tag, vp] of [['m', { width: 390, height: 844 }], ['d', { width: 1440, height: 960 }]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    const errs = [];
    p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
    p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
    const shot = (n, full) => p.screenshot({ path: path.join(out, `${tag}-${n}.png`), fullPage: !!full });
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
    await p.waitForTimeout(1200);
    await shot('home');
    await p.getByRole('button', { name: 'Analyse a swing' }).click();
    await p.waitForTimeout(900);
    await shot('import', true);
    await p.setInputFiles('#file-dtl', clip);
    await p.setInputFiles('#file-fo', clip);
    await p.selectOption('#cap', 'real');
    await p.selectOption('#club', 'driver');
    await p.waitForTimeout(800);
    await shot('import-filled', true);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForSelector('.stage canvas', { timeout: 240000 });
    await p.waitForTimeout(1500);
    await shot('mark1', true);
    await p.getByRole('button', { name: /^Next: / }).click();
    await p.waitForSelector('.stage canvas', { timeout: 240000 });
    await p.waitForTimeout(1500);
    await shot('mark2', true);
    await p.getByRole('button', { name: 'Analyse' }).click();
    for (const ms of [1500, 6000]) { await p.waitForTimeout(ms); await shot('proc-' + ms); }
    console.log(tag, 'errors', JSON.stringify(errs));
    await p.close();
  }
  await b.close();
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
