const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://127.0.0.1:8777/fig.html');
  await p.waitForFunction(() => window.__render);
  const views = { front: [0, 0.2, 4.5], dtl: [4.5, 0.2, 0], back: [0, 0.2, -4.5], other: [-4.5, 0.2, 0], above: [0.01, 4.5, 0.5] };
  for (const fr of process.argv.slice(2).length ? process.argv.slice(2) : ['addr', 'top']) {
    const imgs = await p.evaluate(([f, v]) => window.__render(f, v), [fr, Object.values(views)]);
    Object.keys(views).forEach((n, i) => fs.writeFileSync(`${__dirname}/fig-${fr}-${n}.png`, Buffer.from(imgs[i].split(',')[1], 'base64')));
  }
  await b.close();
})();
