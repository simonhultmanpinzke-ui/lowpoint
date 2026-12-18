const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1200);
  await p.click('text=Plans'); await p.waitForTimeout(900);
  const t = await p.evaluate(() => [...document.querySelectorAll('.plan-price, .plan-note, .seg button, [aria-pressed]')].map((e) => e.textContent.trim()).filter(Boolean).join(' | '));
  console.log(t);
  await p.screenshot({ path: path.join(__dirname, 'plans.png'), fullPage: false });
  await b.close();
})();
