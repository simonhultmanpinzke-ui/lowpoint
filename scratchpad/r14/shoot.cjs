// shoot.cjs name1,name2 [full]  → mock/out/<name>.png at 390 wide, 2x
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const names = process.argv[2].split(','); const full = process.argv[3] === 'full';
  const out = path.join(__dirname, 'mock', 'out'); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('requestfailed', (r) => errs.push('failed ' + r.url()));
  for (const n of names) {
    await p.goto('file://' + path.join(__dirname, 'mock', n + '.html'));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full });
  }
  console.log('errors', errs); await b.close();
})();
