const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.goto('http://127.0.0.1:8777/index.html', { waitUntil: 'networkidle' });
  for (const t of [600, 1400, 2400]) { await p.waitForTimeout(t === 600 ? 600 : t - 600); await p.screenshot({ path: `intro-${t}.png` }); }
  await b.close();
})();
