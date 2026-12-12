// Round 18b: the arrows on the home buttons stay black and white. Reads the computed colours of each arrow
// and takes a laptop screenshot: node arrows.cjs
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const out = [];
  for (const [w, h, s] of [[390, 844, 1], [1440, 900, 1]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: s });
    await p.addInitScript(() => localStorage.setItem('tourline:intro', '1'));
    await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(2200);
    const r = await p.evaluate(() => [...document.querySelectorAll('.hg-arrow')].map((a) => {
      const cs = getComputedStyle(a), btn = a.closest('button, a, [class*=home-]');
      return { in: btn ? btn.className.split(' ').find((c) => /home-(go-swing|go-putt|lib)/.test(c)) || btn.className : '?', bg: cs.backgroundColor, fg: cs.color, border: cs.borderTopWidth + ' ' + cs.borderTopColor };
    }));
    out.push({ size: `${w}x${h}`, arrows: r });
    if (w > 500) await p.screenshot({ path: path.join(__dirname, `arrows_${w}x${h}.png`) });
    await p.close();
  }
  await b.close();
  console.log(JSON.stringify(out, null, 1));
  // black/white = each channel equal (grey axis) or the paper/ink tokens
  const isBW = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m) return true; const [r, g, bb, a] = m.map(Number); if (a === 0) return true; const sat = Math.max(r, g, bb) - Math.min(r, g, bb); return sat <= 25; };
  const bad = out.flatMap((o) => o.arrows.filter((a) => !(isBW(a.bg) && isBW(a.fg) && isBW(a.border.split(' ').slice(1).join(' ')))).map((a) => `${o.size} ${a.in} ${a.bg} ${a.fg} ${a.border}`));
  console.log(bad.length ? 'NOT BLACK/WHITE: ' + bad.join(' | ') : 'ARROWS: PASS (all black and white)');
})();
