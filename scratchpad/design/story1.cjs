const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  for (const t of [2500, 4500]) { await p.waitForTimeout(t === 2500 ? 2500 : 2000); await p.screenshot({ path: path.join(__dirname, 'r13-a', `s0-${t}.png`) }); }
  // hold to pause, then next scenes after their entrance
  for (let i = 1; i < 7; i++) { await p.mouse.click(370, 420); await p.waitForTimeout(2600); await p.screenshot({ path: path.join(__dirname, 'r13-a', `s${i}.png`) }); }
  console.log('errors', errs); await b.close();
})();
