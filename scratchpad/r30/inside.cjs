// Use the app inside the phone on a computer: open Swing, go back, open the intro replay (a dark screen).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, screen: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(2500);
  const f = p.frameLocator('iframe[name="lp-phone"]');
  const clip = { x: 1440 / 2 - 215, y: 6, width: 430, height: 888 };
  await f.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${__dirname}/in-swing.png`, clip });
  await f.getByRole('button', { name: 'Back' }).click(); await p.waitForTimeout(1200);
  await f.getByRole('button', { name: /You: name/ }).click(); await p.waitForTimeout(800);
  await p.screenshot({ path: `${__dirname}/in-me.png`, clip });
  await f.getByRole('button', { name: 'Replay the intro' }).click(); await p.waitForTimeout(3000);
  await p.screenshot({ path: `${__dirname}/in-intro.png`, clip });
  console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
