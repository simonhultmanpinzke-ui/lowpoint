// boxes of the Home score parts: node trendbox.cjs <url> <wallet.json>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [url, wf] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((w) => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', w); } catch {} }, fs.readFileSync(wf, 'utf8'));
  const p = await ctx.newPage();
  await p.goto(url + '?nosplash'); await p.waitForTimeout(4000);
  const r = await p.evaluate(() => {
    const d = document.querySelector('iframe').contentDocument;
    const box = (sel) => { const e = d.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); const cs = d.defaultView.getComputedStyle(e); return `${sel}: y ${r.top.toFixed(0)} h ${r.height.toFixed(0)} pos ${cs.position} disp ${cs.display} fs ${cs.fontSize} lh ${cs.lineHeight}`; };
    return ['.home-trend', '.ht-top', '.ht-hd', '.ht-score', '.ht-num', '.ht-dg', '.ht-chart', '.ht-meta-low'].map(box).join('\n');
  });
  console.log(r);
  await b.close();
})();
