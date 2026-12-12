const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(3000);
  await p.mouse.click(370, 420);
  for (const t of [800, 1600, 3200, 5000]) { await p.waitForTimeout(t === 800 ? 800 : t - [800,1600,3200,5000][[800,1600,3200,5000].indexOf(t)-1]); await p.screenshot({ path: path.join(__dirname, 'r13-s1', `s1-${t}.png`) }); }
  const info = await p.evaluate(() => [...document.querySelectorAll('.scene')].map(s => s.className + ' | ' + (s.querySelector('.shout')||{}).textContent + ' | op ' + getComputedStyle(s).opacity));
  console.log(info.join('\n')); console.log('errors', errs); await b.close();
})();
