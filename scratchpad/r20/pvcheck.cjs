const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const port = process.argv[2] || '8778', clip = path.resolve(process.argv[3]), shot = process.argv[4];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto(`http://127.0.0.1:${port}/index.html?debug&nosplash&desktop=1`);
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-fo', clip);
  try { await p.selectOption('#cap', 'real', { timeout: 3000 }); } catch {}
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Analyse' }).click();
  await p.waitForSelector('.unlock, .reveal', { timeout: 1500000 });
  const d = await p.evaluate(() => { const tr = window.__tl.result.views.fo.tr; const k = tr.kImp; return { kImp: k, ball: tr.shaft?.head, confAt: tr.club?.[k]?.conf, near: [k - 2, k - 1, k, k + 1, k + 2].map((i) => tr.club?.[i] && [Math.round(tr.club[i].head[0]), Math.round(tr.club[i].head[1]), +tr.club[i].conf.toFixed(2)]) }; });
  console.log(JSON.stringify(d));
  if (shot) { await p.waitForTimeout(1500); await p.screenshot({ path: shot }); }
  console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
