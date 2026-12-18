// A long-lived session on the sample swing: analyse once, film the unlock, then take commands from
// cmd.json (one JSON object per write): { eval, shot, full, vw, vh, css, wait }. Answers go to ans.json.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, process.env.OUT || 'r9');
fs.mkdirSync(out, { recursive: true });
const cmdF = path.join(__dirname, 'cmd.json'), ansF = path.join(__dirname, 'ans.json');
try { fs.unlinkSync(cmdF); } catch {}
try { fs.unlinkSync(ansF); } catch {}
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
  const shot = (n, full) => p.screenshot({ path: path.join(out, n + '.png'), fullPage: !!full });
  await p.addInitScript(() => { globalThis.__lpKeepSolve = true; try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  console.log('step 16', Date.now());
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 8777) + '/index.html?debug&nosplash');
  console.log('step 17', Date.now());
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  console.log('step 18', Date.now());
  await p.setInputFiles('#file-' + (process.env.VIEW || 'dtl'), process.env.CLIP || path.join(__dirname, '../testdata/golfdb_test.mp4'));
  console.log('step 19', Date.now());
  if (process.env.TWO) await p.setInputFiles('#file-fo', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  console.log('step 21', Date.now());
  if (process.env.CLUB) await p.selectOption('#club', process.env.CLUB);
  await p.getByRole('button', { name: 'Continue' }).click();
  console.log('step 23', Date.now());
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  console.log('step 24', Date.now());
  await p.waitForTimeout(600);
  console.log('step 25', Date.now());
  if (process.env.TWO) { await p.getByRole('button', { name: /^Next: / }).click(); await p.waitForSelector('.stage canvas', { timeout: 240000 }); await p.waitForTimeout(600); }
  await p.getByRole('button', { name: 'Analyse' }).click();
  console.log('step 27', Date.now());
  const t0 = Date.now();
  if (process.env.STAGES) {
    let n = 0;
    for (let i = 0; i < 700; i++) {
      await p.waitForTimeout(1500); if (await p.$('.unlock')) break;
  console.log('step 32', Date.now());
      const building = !!(await p.$('.build-steps'));
      if (building || i % 20 === 0) await shot((building ? 'build-' : 'proc-') + String(n++).padStart(3, '0'));
    }
  }
  await p.waitForSelector('.unlock', { timeout: 900000 });
  console.log('step 37', Date.now());
  console.log('processing ms', Date.now() - t0);
  let prev = 0;
  for (const ms of [400, 1300, 2200, 2800, 3100, 4300, 4600, 5600]) { await p.waitForTimeout(ms - prev); prev = ms; await shot('u-' + String(ms).padStart(4, '0')); }
  await p.waitForTimeout(2500);
  console.log('step 41', Date.now());
  await shot('ws-desktop', true);
  // the same lesson on a phone
  await p.setViewportSize({ width: 390, height: 844 });
  console.log('step 44', Date.now());
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(900);
  await shot('m-top');
  await shot('m-lesson', true);
  await p.setViewportSize({ width: 1440, height: 960 });
  await p.waitForTimeout(600);
  console.log('errors so far', errs);
  fs.writeFileSync(ansF, JSON.stringify({ ready: true, errs }));
  let last = '';
  for (;;) {
    await p.waitForTimeout(400);
    let txt = '';
    try { txt = fs.readFileSync(cmdF, 'utf8'); } catch { continue; }
    if (!txt || txt === last) continue;
    last = txt;
    let c; try { c = JSON.parse(txt); } catch { continue; }
    const ans = { id: c.id };
    try {
      if (c.vw) await p.setViewportSize({ width: c.vw, height: c.vh || 900 });
      if (c.css) await p.addStyleTag({ content: fs.readFileSync('/home/user/tourline/dist/app.css', 'utf8') });
      if (c.eval) ans.val = await p.evaluate(c.eval);
      if (c.wait) await p.waitForTimeout(c.wait);
      if (c.shots) for (const [n, ms] of c.shots) { await p.waitForTimeout(ms); await shot(n, c.full); }
      if (c.shot) await shot(c.shot, c.full);
      if (c.quit) { fs.writeFileSync(ansF, JSON.stringify({ ...ans, errs })); await b.close(); return; }
    } catch (e) { ans.err = String(e.message || e).slice(0, 500); }
    ans.errs = errs.splice(0);
    fs.writeFileSync(ansF, JSON.stringify(ans));
  }
})();
