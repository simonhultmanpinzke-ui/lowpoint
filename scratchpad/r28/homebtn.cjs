// The three home buttons at phone size, a frame every STEP ms, for checking the putt scene and the layouts.
// Usage: node homebtn.cjs <tag> [frames] [step ms] [width] [height]
const { chromium } = require('playwright');
(async () => {
  const [tag = 'a', N = '8', STEP = '700', W = '390', H = '844'] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(2200);
  const box = await p.locator('.home-go-row').boundingBox();
  const clip = { x: 0, y: Math.max(0, box.y - 50), width: +W, height: box.height + 60 };
  for (let i = 0; i < +N; i++) { await p.screenshot({ path: `${__dirname}/hb-${tag}-${i}.png`, clip }); await p.waitForTimeout(+STEP); }
  await p.screenshot({ path: `${__dirname}/hb-${tag}-full.png` });
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
