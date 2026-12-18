// Home in the computer's phone frame with a saved wallet: node homereal.cjs <url> <wallet.json> <out.png>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [url, wf, out] = process.argv.slice(2);
  const wallet = fs.readFileSync(wf, 'utf8');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((w) => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', w); } catch {} }, wallet);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url + '?nosplash'); await p.waitForTimeout(4500);
  const info = await p.evaluate(() => { const d = document.querySelector('iframe')?.contentDocument || document; const t = d.querySelector('.home-trend'); return { trend: t && t.className, right: d.querySelector('.ht-r')?.textContent, pro: !!d.querySelector('.ht-pro') }; });
  console.log(JSON.stringify(info), 'ERRORS', errs);
  await p.screenshot({ path: out, clip: { x: 420, y: 0, width: 440, height: 900 } });
  await b.close();
})();
