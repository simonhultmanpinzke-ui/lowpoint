const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1500);
  const row = await p.$('.home-go-row');
  for (let i = 0; i < 8; i++) { await row.screenshot({ path: path.join(__dirname, 'btn' + i + '.png') }); await p.waitForTimeout(420); }
  await b.close();
})();
