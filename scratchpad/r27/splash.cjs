// The launch splash (the broadcast replay) at phone size, a frame every STEP ms, for finding the top.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html');
  const tag = process.argv[2] || 'a', n = +(process.argv[3] || 14), step = +(process.argv[4] || 400), wait0 = +(process.argv[5] || 600);
  await p.waitForTimeout(wait0);
  for (let i = 0; i < n; i++) { await p.screenshot({ path: `${__dirname}/sp-${tag}-${String(i).padStart(2, '0')}.png` }); await p.waitForTimeout(step); }
  await b.close();
})();
