const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1200);
  await p.click('text=Plans'); await p.waitForTimeout(900);
  await p.screenshot({ path: path.join(__dirname, 'plans2.png'), fullPage: true });
  console.log(await p.evaluate(() => document.querySelector('.sheet, [role=dialog]')?.innerText.replace(/\s+/g, ' ').slice(0, 900)));
  await p.click('text=Start free trial'); await p.waitForTimeout(600);
  await p.click('text=Confirm test purchase'); await p.waitForTimeout(900);
  console.log('pro:', await p.evaluate(() => JSON.parse(localStorage.getItem('tourline:wallet:v1')).sub));
  console.log('errs', JSON.stringify(errs));
  await b.close();
})();
