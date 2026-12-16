// Pictogram golfer (thick strokes, group opacity) with the club, at real icon size and big.
const { chromium } = require('playwright');
const d = require(process.env.DTL);
const step = +(process.argv[2] || 6), out = process.argv[3], OP = process.env.OP || 0.3, SC = +(process.env.SC || 3);
const fr = d.frames, B = d.body;
const pt = (b, j) => [b[j * 2], b[j * 2 + 1]];
const mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
const S = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
function svg(i) {
  const f = fr[i], b = B[i], H = [f[0], f[1]];
  const hd = pt(b, 0), sL = pt(b, 1), sR = pt(b, 2), hL = pt(b, 3), hR = pt(b, 4), kL = pt(b, 5), kR = pt(b, 6), aL = pt(b, 7), aR = pt(b, 8);
  const sh = mid(sL, sR), hp = mid(hL, hR);
  // neck: from the shoulders a little towards the head
  const nk = [sh[0] + (hd[0] - sh[0]) * 0.55, sh[1] + (hd[1] - sh[1]) * 0.55];
  return `<svg viewBox="0 0 64 56" width="${64 * SC}" height="${56 * SC}" style="background:#141414;margin:3px;overflow:visible;stroke-linecap:round;stroke-linejoin:round;fill:none">
  <path d="M${d.ball[0]} ${d.ball[1]} L${d.ball[0] + (fr[0][0] - d.ball[0]) * 1.55} ${d.ball[1] + (fr[0][1] - d.ball[1]) * 1.55}" stroke="#FF5A1F" stroke-dasharray="2 3" stroke-width="1.2"/>
  <g opacity="${OP}" stroke="#F2EDE3">
    <path d="M${S(sL)}L${S(H)}" stroke-width="2.1"/>
    <path d="M${S(hL)}L${S(kL)}L${S(aL)}" stroke-width="3.2"/>
    <path d="M${S(hR)}L${S(kR)}L${S(aR)}" stroke-width="3.2"/>
    <path d="M${S(hp)}L${S(sh)}" stroke-width="5.2"/>
    <path d="M${S(sh)}L${S(nk)}" stroke-width="2.6"/>
    <circle cx="${hd[0]}" cy="${hd[1]}" r="3.3" fill="#F2EDE3" stroke="none"/>
    <path d="M${S(sR)}L${S(H)}" stroke-width="2.1"/>
  </g>
  <circle cx="${d.ball[0]}" cy="${d.ball[1]}" r="2.2" fill="#F2EDE3" opacity=".85"/>
  <line x1="${f[0]}" y1="${f[1]}" x2="${f[2]}" y2="${f[3]}" stroke="#F2EDE3" stroke-width="1.7"/>
  <line x1="${f[2]}" y1="${f[3]}" x2="${f[4]}" y2="${f[5]}" stroke="#FFC53D" stroke-width="3.2"/>
  <circle cx="${f[0]}" cy="${f[1]}" r="2.6" fill="#F2EDE3"/></svg>`;
}
let html = '';
for (let i = 0; i < fr.length; i += step) html += svg(i);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 600 }, deviceScaleFactor: SC === 1 ? 3 : 1 });
  await p.setContent(`<body style="margin:0;background:#333">${html}</body>`);
  await p.screenshot({ path: out, fullPage: true }); await b.close();
})();
