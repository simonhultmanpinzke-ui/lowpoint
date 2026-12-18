// Swap a clip after going back from the mark screen: the mark screen must show the new clip.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  const first = await p.locator('.mark-more .note').last().textContent();
  console.log('first:', first);
  await p.getByRole('button', { name: 'Back' }).click();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Remove' }).first().click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, 'fo60s/clip.mp4'));
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  const second = await p.locator('.mark-more .note').last().textContent();
  console.log('second:', second);
  console.log(first !== second ? 'SWAP OK' : 'SWAP FAILED (same clip)');
  console.log('views', await p.evaluate(() => Object.keys(__tl.views).join(',')), 'errs', errs);
  await b.close();
})();
