// The plus inside the phone view on a computer: no live camera there, the panel offers a video.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(3000);
  const f = p.frames().find((x) => x.name() === 'lp-phone');
  await f.getByRole('button', { name: 'Film a swing' }).click(); await p.waitForTimeout(2000);
  console.log('panel', JSON.stringify(await f.evaluate(() => document.querySelector('.rec-nocam')?.innerText)), 'big', await f.evaluate(() => document.querySelector('.rec-btn').getAttribute('aria-label')));
  await p.screenshot({ path: `${__dirname}/shots/desk-plus.png` });
  console.log('ERRORS', errs); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
