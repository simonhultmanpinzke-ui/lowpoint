// The app as the Claude preview shows it: inside a frame with no camera allowed, on a phone. The plus must
// still lead to filming: the panel offers the phone's camera (a file input with capture), and a clip from it
// lands in the tray and opens with Analyse.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
(async () => {
  const host = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe src="http://127.0.0.1:8777/index.html?nosplash"></iframe>'); }).listen(8790);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8790/');
  await p.waitForTimeout(2500);
  const f = p.frames().find((x) => x.url().includes('8777'));
  await f.getByRole('button', { name: 'Film a swing' }).click();
  await p.waitForTimeout(1500);
  const panel = await f.evaluate(() => document.querySelector('.rec-nocam')?.innerText);
  console.log('panel', JSON.stringify(panel));
  await p.screenshot({ path: `${__dirname}/shots/preview-plus.png` });
  const cap = await f.evaluate(() => { const i = document.querySelector('.rec-nocam input[type=file]'); return i && { accept: i.accept, capture: i.getAttribute('capture') }; });
  console.log('input', JSON.stringify(cap));
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), f.getByRole('button', { name: 'Film a swing', exact: true }).click()]);
  await chooser.setFiles(`${__dirname}/range.mp4`);
  await p.waitForTimeout(1500);
  const after = await f.evaluate(() => ({ tray: document.querySelector('.rec-tray-n')?.textContent, sheet: document.querySelector('.sheet h2, .sheet .sheet-title')?.textContent, analyse: !![...document.querySelectorAll('.sheet button')].find((x) => /Analyse this swing/.test(x.textContent)) }));
  console.log('after', JSON.stringify(after));
  await p.screenshot({ path: `${__dirname}/shots/preview-clip.png` });
  await f.evaluate(() => document.querySelector('.sheet .sheet-x, .sheet [aria-label=Close]')?.click());
  await p.keyboard.press('Escape');
  await p.waitForTimeout(800);
  const big = await f.evaluate(() => { const b = document.querySelector('.rec-btn'); return { label: b.getAttribute('aria-label'), mode: b.dataset.mode }; });
  console.log('big button', JSON.stringify(big));
  const [ch2] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }), f.locator('.rec-btn').click()]);
  await ch2.setFiles(`${__dirname}/range.mp4`);
  await p.waitForTimeout(1500);
  console.log('after big', JSON.stringify(await f.evaluate(() => ({ tray: document.querySelector('.rec-tray-n')?.textContent, nulltext: /\bnull\b/.test(document.querySelector('.sheet')?.innerText || '') }))));
  console.log('ERRORS', errs.filter((e) => !/Permissions policy violation: camera/.test(e)));
  await b.close(); host.close();
})().catch((e) => { console.error(e); process.exit(1); });
