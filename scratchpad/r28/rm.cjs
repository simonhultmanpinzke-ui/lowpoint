const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(2000);
  const box = await p.locator('.home-go-row').boundingBox();
  await p.screenshot({ path: `${__dirname}/hb-rm.png`, clip: { x: 0, y: box.y - 50, width: 390, height: box.height + 60 } });
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
