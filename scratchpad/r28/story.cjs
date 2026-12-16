// The intro story at phone size: each scene once its entrance has played.
const { chromium } = require('playwright');
(async () => {
  const tag = process.argv[2] || 'a';
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(3000);
  for (let i = 0; i < 7; i++) {
    await p.screenshot({ path: `${__dirname}/st-${tag}-${i}.png` });
    const nx = p.locator('.story-nav.next');
    if (await nx.isVisible().catch(() => false)) await nx.click(); else await p.mouse.click(350, 420);
    await p.waitForTimeout(2600);
  }
  await b.close();
})();
