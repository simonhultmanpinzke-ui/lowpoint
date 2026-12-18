const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [w, hh] = (process.env.VP || '390x844').split('x').map(Number);
  const p = await b.newPage({ viewport: { width: w, height: hh }, deviceScaleFactor: +(process.env.DPR||1) });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash&intro');
  for (let i = 0; i < 8; i++) { await p.waitForTimeout(600); await p.screenshot({ path: path.join(__dirname, 'intro', `s1_${i}.png`), clip: { x: 0, y: 0, width: w, height: Math.round(hh * 0.65) } }); }
  await b.close();
})();
