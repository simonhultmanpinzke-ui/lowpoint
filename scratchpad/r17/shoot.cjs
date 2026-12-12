// node shoot.cjs out.png "fix=sway&mode=both&cam=fo&at=P4" [more name=query pairs...]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 440, height: 640 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 2) {
    await p.goto('http://127.0.0.1:8778/index.html?' + args[i + 1]);
    await p.waitForFunction(() => window.__ready || window.__err, null, { timeout: 30000 });
    await p.waitForTimeout(700);
    await p.screenshot({ path: args[i] });
    console.log(args[i], await p.evaluate(() => document.getElementById('cap').textContent));
  }
  if (errs.length) console.log('ERRORS', errs);
  await b.close();
})();
