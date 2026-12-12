const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForTimeout(5100);
  const next = p.getByRole('button', { name: /next|continue|start|let|go/i });
  if (await next.count()) await next.first().click().catch(() => {}); else await p.mouse.click(300, 420);
  let last = 0;
  for (const t of [1600, 3000, 5000]) { await p.waitForTimeout(t - last); last = t; await p.screenshot({ path: path.join(__dirname, 'r13-s1', `s1-${t}.png`) }); }
  console.log(await p.evaluate(() => [...document.querySelectorAll('.scene .shout')].map(s => s.textContent).join(' / ')));
  console.log('errors', errs); await b.close();
})();
