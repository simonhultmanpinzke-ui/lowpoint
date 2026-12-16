// Home at phone size; crops of the swing and putt buttons over a few moments of their animations.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(1200);
  const tag = process.argv[2] || 'a';
  await p.screenshot({ path: `${__dirname}/../r27/home-${tag}.png` });
  const sw = p.locator('.home-go-swing .hg-ic'), pu = p.locator('.home-go-putt .hg-ic');
  for (let i = 0; i < 18; i++) {
    await sw.screenshot({ path: `${__dirname}/../r27/sw-${tag}-${String(i).padStart(2, '0')}.png` });
    await pu.screenshot({ path: `${__dirname}/../r27/pu-${tag}-${String(i).padStart(2, '0')}.png` });
    await p.waitForTimeout(220);
  }
  await b.close();
})();
