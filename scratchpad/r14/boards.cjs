// Builds the comparison boards as HTML and screenshots them.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const M = path.join(__dirname, 'mock'), OUT = path.join(__dirname, 'boards');
fs.mkdirSync(OUT, { recursive: true });
const head = `<meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url(${M}/fonts/inter.woff2); font-weight: 100 900; }
body { margin: 0; background: #E9E9EC; font-family: Inter; color: #141414; padding: 36px 40px 44px; display: inline-block; }
h1 { margin: 0 0 6px; font-size: 34px; letter-spacing: -0.04em; font-weight: 650; }
.sub { margin: 0 0 26px; font-size: 17px; color: #5B5B60; max-width: 1400px; line-height: 1.4; }
.row { display: flex; gap: 28px; align-items: flex-start; }
.col { width: 390px; }
.lab { height: 64px; font-size: 19px; font-weight: 650; letter-spacing: -0.02em; line-height: 1.2; }
.lab small { display: block; font-size: 14px; font-weight: 450; color: #5B5B60; margin-top: 4px; letter-spacing: 0; }
.lab b { display: inline-block; min-width: 34px; height: 26px; padding: 0 8px; border-radius: 13px; background: #141414; color: #fff; font-size: 14px; text-align: center; line-height: 26px; margin-right: 6px; }
.lab.now b { background: #8A8A90; }
.ph { width: 390px; border-radius: 22px; overflow: hidden; box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 18px 40px -24px rgba(0,0,0,.35); background: #fff; position: relative; }
.ph img { display: block; width: 390px; }
.cut { position: relative; overflow: hidden; }
.cut img { position: absolute; left: 0; width: 390px; }
</style>`;

const homeBoard = `<html><head>${head}</head><body>
<h1>Home: the two options</h1><p class="sub">Same words, same art. Only how the Swing and Putt choices are laid out changes.</p>
<div class="row">
<div class="col"><div class="lab now"><b>Now</b>Two dark cards<small>Words sit on top of the art</small></div><div class="ph"><img src="${M}/out/home-now.png"></div></div>
<div class="col"><div class="lab"><b>H1</b>Side by side<small>Two equal tiles, words under the picture</small></div><div class="ph"><img src="${M}/out/home-h1.png"></div></div>
<div class="col"><div class="lab"><b>H2</b>Swing first<small>Swing is the big card, Putt a row under it</small></div><div class="ph"><img src="${M}/out/home-h2.png"></div></div>
<div class="col"><div class="lab"><b>H3</b>Picture, then buttons<small>One golfer on top, two clear buttons</small></div><div class="ph"><img src="${M}/out/home-h3.png"></div></div>
</div></body></html>`;

// a long phone page cut into side-by-side columns
function cols(name, cssH, n) {
  const h = Math.ceil(cssH / n);
  return Array.from({ length: n }, (_, k) => `<div class="ph cut" style="height:${Math.min(h, cssH - k * h)}px"><img src="${M}/out/${name}.png" style="top:${-k * h}px"></div>`).join('');
}
const lessonBoard = (name, cssH, n, tag, title, note) => `<html><head>${head}</head><body>
<h1><span style="display:inline-block;background:#141414;color:#fff;border-radius:12px;padding:0 12px;margin-right:10px;font-size:26px;line-height:40px;vertical-align:6px">${tag}</span>${title}</h1><p class="sub">${note}</p>
<div class="row">${cols(name, cssH, n)}</div></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 });
  const size = async (f) => { const i = await p.evaluate(async (src) => { const im = new Image(); im.src = src; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }, 'file://' + path.join(M, 'out', f + '.png')); return i; };
  await p.goto('file://' + M + '/');
  const boards = [['home', homeBoard]];
  const L = [
    ['lesson-a1', 'A1', 'One clean scroll', 'Same order as today, every part rebuilt: the score panel tidied, each fix a picture card with the drill as plain text (no box inside a box), the measurement and gauge at the bottom as the proof, and the player down to two rows.'],
    ['lesson-a2', 'A2', 'One fix at a time', 'The three fixes sit side by side and you swipe (or tap the arrows) from one to the next, so the page is a third shorter. The body numbers fold away under one row.'],
    ['lesson-a3', 'A3', 'Video first', 'The swing video opens the lesson. The score becomes one strip under it, and the fixes are rows: the first is open, the others open in place when tapped.'],
  ];
  for (const [f, tag, t, note] of L) {
    const [w, h] = await size(f); const cssH = h * 390 / w;
    boards.push([f, lessonBoard(f, cssH, cssH > 4000 ? 4 : 3, tag, t, note)]);
  }
  const [w, h] = await size('lesson-now'); const nowH = h * 390 / w;
  boards.push(['lesson-now', lessonBoard('lesson-now', nowH, 4, 'Now', 'The analysis page today', 'For comparison: the same lesson as it looks in the app now.')]);
  for (const [n, html] of boards) {
    const f = path.join(OUT, n + '.html'); fs.writeFileSync(f, html);
    await p.goto('file://' + f); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
    const bb = await p.evaluate(() => { const r = document.body.getBoundingClientRect(); return [Math.ceil(r.width), Math.ceil(r.height)]; });
    await p.setViewportSize({ width: bb[0], height: Math.min(bb[1], 4000) });
    await p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: true });
  }
  await b.close(); console.log('ok');
})();
