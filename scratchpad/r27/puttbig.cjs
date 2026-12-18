// The putt drawing made big, sampled through one loop.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(1000);
  await p.addStyleTag({ content: '.home-go-putt .hg-ic{width:256px!important;height:224px!important;position:fixed;left:0;top:0;z-index:99;background:#e8e1d6}' });
  const ic = p.locator('.home-go-putt .hg-ic');
  for (let i = 0; i < 24; i++) { await ic.screenshot({ path: `${__dirname}/pb-${String(i).padStart(2, '0')}.png` }); await p.waitForTimeout(90); }
  await b.close();
})();
