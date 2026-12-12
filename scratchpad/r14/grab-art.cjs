const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'mock', 'img');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForSelector('.door-swing.has3d', { timeout: 60000 });
  // the putt drawing and the 2D figure as markup
  const svgs = await p.evaluate(() => ({ putt: document.querySelector('.door-putt svg').outerHTML, fig: document.querySelector('.door-swing .door-art svg')?.outerHTML || '' }));
  fs.writeFileSync(path.join(out, 'putt.svg.html'), svgs.putt); fs.writeFileSync(path.join(out, 'fig.svg.html'), svgs.fig);
  // make the door a big square stage with no background, so the golfer comes out on alpha
  await p.addStyleTag({ content: `html,body,.app,main,.home{background:transparent!important}
    .door-swing{background:transparent!important;box-shadow:none!important;border:0!important}
    .door-swing>*:not(.demo3d-box){visibility:hidden!important}
    .door-swing .demo3d-box{inset:0!important;right:0!important;width:100%!important;left:0!important;top:0!important;bottom:0!important}` });
  await p.waitForTimeout(400);
  const box = await p.$('.door-swing .demo3d-box');
  const bb = await box.boundingBox(); console.log('box', bb);
  for (let i = 0; i < 14; i++) { await box.screenshot({ path: path.join(out, `g3d-${String(i).padStart(2, '0')}.png`), omitBackground: true }); await p.waitForTimeout(260); }
  console.log('errors', errs); await b.close();
})();
