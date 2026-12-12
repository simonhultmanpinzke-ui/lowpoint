const { chromium } = require('playwright'); const fs = require('fs');
// the mark on a 1024 canvas: a dashed U (club path) and a ground line; options for the orange part of the line
const PAPER = '#F2EDE3', INK = '#141414', OR = '#FF5A1F';
function icon({ seg = null, dashed = true, curveW = 50, lineW = 42, bg = PAPER, ink = INK }) {
  // centred in the 1024 box: the curve from y 270 down to just above the ground line at y 720
  const cx = 512, by = 720, half = 300, top = 270, bot = by - 58;
  const curve = `M${cx - half} ${top} C ${cx - half * 0.6} ${bot + 4}, ${cx - half * 0.3} ${bot}, ${cx} ${bot} S ${cx + half * 0.6} ${bot + 4}, ${cx + half} ${top}`;
  const L = cx - half - 20, R = cx + half + 20;
  // a whole number of dashes, so both ends finish on a full dash
  const n = 11, d = 1000 / (n + (n - 1) * 0.8), g = d * 0.8;
  const dash = dashed ? `pathLength="1000" stroke-dasharray="${d.toFixed(2)} ${g.toFixed(2)}"` : '';
  let line = `<line x1="${L}" y1="${by}" x2="${R}" y2="${by}" stroke="${ink}" stroke-width="${lineW}"/>`;
  if (seg) line += `<line x1="${seg[0]}" y1="${by}" x2="${seg[1]}" y2="${by}" stroke="${OR}" stroke-width="${lineW}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="${bg}"/>
<path d="${curve}" fill="none" stroke="${ink}" stroke-width="${curveW}" stroke-linecap="butt" ${dash}/>${line}</svg>`;
}
const cx = 512;
const V = [
  { label: '1  No orange', o: {} },
  { label: '2  Orange just past the low point', o: { seg: [cx + 20, cx + 190] } },
  { label: '3  Orange centred under it', o: { seg: [cx - 90, cx + 90] } },
  { label: '4  Orange from the low point on', o: { seg: [cx, cx + 320] } },
  { label: '5  Short orange tick', o: { seg: [cx + 30, cx + 110] } },
  { label: '6  Solid curve, orange past it', o: { seg: [cx + 20, cx + 190], dashed: false } },
];
fs.mkdirSync('png', { recursive: true });
V.forEach((v, i) => fs.writeFileSync(`png/v${i + 1}.svg`, icon(v.o)));
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
  const tile = (i, v) => `<figure><div class="ic big"><img src="png/v${i + 1}.svg"></div><div class="small"><div class="ic m"><img src="png/v${i + 1}.svg"></div><div class="ic s"><img src="png/v${i + 1}.svg"></div></div><figcaption>${v.label}</figcaption></figure>`;
  const html = `<html><head><style>
  body{margin:0;background:#E7E5E0;font:500 22px/1.3 Inter,system-ui,sans-serif;color:#141414}
  .wrap{display:grid;grid-template-columns:repeat(3,1fr);gap:40px 48px;padding:56px}
  figure{margin:0} .ic{border-radius:22.5%;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.12),0 12px 30px -16px rgba(0,0,0,.35)}
  .ic img{display:block;width:100%;height:100%} .big{width:300px;height:300px}
  .small{display:flex;gap:18px;align-items:end;margin-top:-80px;margin-left:330px;height:80px} .m{width:76px;height:76px} .s{width:40px;height:40px}
  figcaption{margin-top:18px;font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:19px;letter-spacing:.04em}
  </style></head><body><div class="wrap">${V.map((v, i) => tile(i, v)).join('')}</div></body></html>`;
  fs.writeFileSync('sheet.html', html);
  await p.goto('file://' + process.cwd() + '/sheet.html'); await p.waitForTimeout(300);
  await p.screenshot({ path: 'icon-ideas.png', fullPage: true });
  await b.close();
})();
