// Mark the club at the top on the mark screen; with GRIP/HEAD (source px "x,y") place the dots and analyse.
const { chromium } = require('playwright');
const fs = require('fs');
const CLIP = process.argv[2], OUT = __dirname, GRIP = process.env.GRIP, HEAD = process.env.HEAD;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem('tourline:intro', '1'); globalThis.__lpKeepSolve = true; });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  const ok = (c, m) => console.log((c ? 'ok   ' : 'FAIL ') + m);
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash'); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(600);
  await p.setInputFiles('#file-dtl', CLIP);
  await p.selectOption('#cap', 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 }); await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/t0-address.png' });
  await p.getByRole('button', { name: /^Top of swing/ }).click(); await p.waitForTimeout(1200);
  const info = await p.evaluate(() => { const vs = window.__tl.views.dtl; return { top: vs.scan.top, addr: vs.addressFrame, W: vs.src.width, H: vs.src.height, frame: vs.seed.top?.frame }; });
  console.log(JSON.stringify(info));
  ok(Number.isFinite(info.frame), 'top frame chosen: ' + info.frame);
  await p.screenshot({ path: OUT + '/t1-top.png' });
  // the frame itself at full size, to read the club's ends from
  const url = await p.evaluate(() => document.querySelector('.stage canvas').toDataURL('image/png'));
  fs.writeFileSync(OUT + '/t1-frame.png', Buffer.from(url.split(',')[1], 'base64'));
  if (GRIP && HEAD) {
    const cv = await p.locator('.stage canvas').first().boundingBox();
    const toScr = (xy) => { const [x, y] = xy.split(',').map(Number); return [cv.x + (x / info.W) * cv.width, cv.y + (y / info.H) * cv.height]; };
    await p.mouse.click(...toScr(GRIP)); await p.waitForTimeout(150);
    await p.mouse.click(...toScr(HEAD)); await p.waitForTimeout(250);
    const top = await p.evaluate(() => window.__tl.views.dtl.seed.top);
    ok(top && top.grip && top.head, 'both ends marked ' + JSON.stringify(top));
    ok(/✓/.test(await p.getByRole('button', { name: /^Top of swing/ }).innerText()), 'switch shows the top is marked');
    await p.screenshot({ path: OUT + '/t2-marked.png' });
    await p.getByRole('button', { name: 'Address', exact: true }).click(); await p.waitForTimeout(500);
    ok(await p.evaluate(() => +document.querySelector('.scrub input').value === window.__tl.views.dtl.addressFrame), 'back on address, the slider is at address');
    await p.getByRole('button', { name: 'Analyse' }).click();
    await p.waitForSelector('.unlock', { timeout: 900000 });
    const r = await p.evaluate(() => { const tr = window.__tl.result.views.dtl.tr; const pin = tr.pin; const c = pin && tr.club[pin.k]; return { pin: pin && { k: pin.k, theta: +pin.theta.toFixed(1), len: +pin.len.toFixed(2) }, club: c && { theta: +((c.theta % 360 + 360) % 360).toFixed(1), len: +c.len.toFixed(2) } }; });
    console.log(JSON.stringify(r));
    ok(r.pin && r.club && Math.abs(((r.club.theta - ((r.pin.theta % 360) + 360) % 360) + 540) % 360 - 180) < 3 && Math.abs(r.club.len - r.pin.len) < 0.05, 'the analysed club at the top follows the mark');
    fs.writeFileSync(OUT + '/solve_in_top.json', await p.evaluate(() => globalThis.__lpSolveIn || ''));
  }
  console.log('ERRORS', errs);
  await b.close();
})();
