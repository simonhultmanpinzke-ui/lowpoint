const { chromium } = require('playwright');
const path = require('path');
const F = '/home/claude/lowpoint/dist/fonts/';
const D = path.join(__dirname, 'ideas');
const OUT = process.argv[2];
const IDEAS = [
  ['A', 'last-lesson', 'Last lesson', 'Your latest score and the one thing to fix, with the free re-check date. Day one: a filming tip.'],
  ['B', 'todays-drill', 'Today’s drill', 'Today’s drill from your 14-day plan, ticked off right on Home. The strip shows the whole plan.'],
  ['C', 'this-week', 'This week', 'What you did each day this week, your streak and how close the next level is.'],
  ['D', 'score-trend', 'Score trend', 'Your swing score and its line over the last 8 lessons. The line is Pro.'],
];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2 });
  for (const [k, slug, title, line] of IDEAS) {
    const html = `<!doctype html><meta charset=utf-8><style>
@font-face{font-family:IS;src:url(file://${F}instrument-serif.woff2)}
@font-face{font-family:IS;font-style:italic;src:url(file://${F}instrument-serif-italic.woff2)}
@font-face{font-family:PM;src:url(file://${F}plexmono-500.woff2)}
@font-face{font-family:IN;src:url(file://${F}inter.woff2)}
body{margin:0;background:#E4DDCF;font-family:IN}
.w{padding:34px 36px 38px;width:828px}
.k{font:500 15px PM;letter-spacing:.16em;color:#B83A14;text-transform:uppercase}
h1{margin:6px 0 4px;font:400 54px/1 IS;letter-spacing:-.02em;color:#141414}
p{margin:0 0 22px;font-size:18px;line-height:1.4;color:#57524A;max-width:760px}
.r{display:flex;gap:28px}
.c{flex:1}
.c span{display:block;margin-bottom:10px;font:500 13px PM;letter-spacing:.14em;text-transform:uppercase;color:#57524A}
img{display:block;width:100%;border-radius:22px;border:1px solid rgba(20,20,20,.28)}
</style><div class=w><div class=k>Idea ${k}</div><h1>${title}</h1><p>${line}</p>
<div class=r><div class=c><span>After a few lessons</span><img src="file://${D}/${k}-${slug}-full.png"></div>
<div class=c><span>Day one</span><img src="file://${D}/${k}-${slug}-empty.png"></div></div></div>`;
    const fp = path.join(__dirname, 'sheet-tmp.html'); require('fs').writeFileSync(fp, html);
    await p.goto('file://' + fp, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    const el = await p.$('.w');
    await el.screenshot({ path: path.join(OUT, `idea-${k}-${slug}.png`) });
  }
  await b.close();
})();
