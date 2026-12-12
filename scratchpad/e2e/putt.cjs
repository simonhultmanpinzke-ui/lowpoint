const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const dir = path.join(__dirname, 'putt'); require('fs').mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push('error: ' + m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 800)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  // the overhead view is part of Pro: start as a Pro member (test subscription)
  await p.evaluate(() => localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: Date.now(), freeLessonUsed: true, credits: { lesson: 0, indepth: 0, upgrade: 0 },
    sub: { tier: 'pro', period: 'month', productId: 'tourline.pro.monthly', expires: Date.now() + 30 * 864e5, trial: false, test: true },
    allowance: { month: '', used: 0 }, lessons: [], xp: 0, streak: { count: 0, last: '', best: 0 }, badges: {}, drills: {}, purchases: [] })));
  await p.reload();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Analyse a putt' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.setInputFiles('#file-oh', path.join(__dirname, 'oh_synth.mp4'));
  await p.selectOption('#cap', 'real');
  await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(dir, '1-import.png') });
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(dir, '2-mark-dtl.png') });
  await p.getByRole('button', { name: /Next/ }).click();
  await p.waitForSelector('.handle', { timeout: 240000 });
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(dir, '3-mark-oh.png') });
  await p.getByRole('button', { name: 'Analyse' }).click();
  await p.waitForSelector('.reveal, main .error', { timeout: 900000 });
  if (await p.$('.reveal')) {
    await p.waitForTimeout(5000);
    await p.screenshot({ path: path.join(dir, '3b-reveal.png'), fullPage: true });
    await p.getByRole('button', { name: /Open your/ }).click();
    await p.waitForSelector('.media', { timeout: 30000 });
  }
  if (!(await p.$('.media'))) { console.log('no workspace:', await p.evaluate(() => document.body.innerText.slice(0, 1500))); console.log(errs.join('\n')); await b.close(); return; }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: path.join(dir, '4-ws.png'), fullPage: true });
  await p.getByRole('tab', { name: 'Positions' }).click();
  await p.waitForTimeout(500);
  console.log(await p.evaluate(() => [...document.querySelectorAll('.ptable tr')].map((r) => [...r.children].map((c) => c.innerText.replace(/\n/g, ' ')).join(' | ')).join('\n')));
  await p.screenshot({ path: path.join(dir, '5-pos.png'), fullPage: true });
  await p.getByRole('tab', { name: 'Motion' }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(dir, '6-motion.png'), fullPage: true });
  console.log(errs.join('\n'));
  await b.close();
})();
