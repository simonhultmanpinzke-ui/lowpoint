// Body dots on a paused frame of the self-analysis screen.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem('tourline:intro', '1'); globalThis.__poseDelegate = 'CPU'; });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Library', exact: true }).click(); await p.waitForTimeout(600);
  await p.locator('.lib-draw input').setInputFiles(process.argv[2]); await p.waitForTimeout(2000);
  await p.getByRole('button', { name: 'Body dots' }).click();
  let pose = null;
  for (let i = 0; i < 90 && !pose; i++) { await p.waitForTimeout(1000); pose = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].pose); }
  console.log(pose ? 'ok   body dots found, ' + pose.length + ' points' : 'FAIL no body dots', await p.locator('.sd-hint').innerText());
  await p.getByRole('button', { name: 'Zoom to the golfer' }).click(); await p.waitForTimeout(300);
  await p.screenshot({ path: __dirname + '/5-body.png' });
  console.log('ERRORS', errs); await b.close();
})();
