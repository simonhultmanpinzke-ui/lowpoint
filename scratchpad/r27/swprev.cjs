// Renders the down-the-line data as big frames: golfer at full strength, club, ball, plane.
const { chromium } = require('playwright');
const d = require(process.env.DTL || '../r26/dtl.json');
const step = +(process.argv[2] || 6), out = process.argv[3] || __dirname + '/swprev.png';
const fr = d.frames, B = d.body;
const P = (b, j) => `${b[j * 2]} ${b[j * 2 + 1]}`;
const mid = (b, a, c) => `${(b[a * 2] + b[c * 2]) / 2} ${(b[a * 2 + 1] + b[c * 2 + 1]) / 2}`;
let svgs = '';
for (let i = 0; i < fr.length; i += step) {
  const f = fr[i], b = B[i], H = `${f[0]} ${f[1]}`;
  svgs += `<div style="display:inline-block;color:#888;font:10px monospace;text-align:center"><svg viewBox="0 0 64 56" width="192" height="168" style="background:#141414;margin:4px;overflow:visible">
  <path d="M${d.ball[0]} ${d.ball[1]} L${d.ball[0] + (fr[0][0] - d.ball[0]) * 1.55} ${d.ball[1] + (fr[0][1] - d.ball[1]) * 1.55}" stroke="#FF5A1F" stroke-dasharray="2 3" stroke-width="1"/>
  <path d="M${mid(b,1,2)}L${mid(b,3,4)}M${P(b,1)}L${P(b,2)}M${P(b,3)}L${P(b,4)}M${P(b,3)}L${P(b,5)}L${P(b,7)}M${P(b,4)}L${P(b,6)}L${P(b,8)}M${P(b,1)}L${H}M${P(b,2)}L${H}" stroke="#777" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${b[0]}" cy="${b[1]}" r="3.2" fill="#777"/>
  <circle cx="${b[2]}" cy="${b[3]}" r="1" fill="#5B7BFF"/><circle cx="${b[6]}" cy="${b[7]}" r="1" fill="#5B7BFF"/>
  <circle cx="${d.ball[0]}" cy="${d.ball[1]}" r="2" fill="#ddd"/>
  <line x1="${f[0]}" y1="${f[1]}" x2="${f[2]}" y2="${f[3]}" stroke="#F2EDE3" stroke-width="1.7" stroke-linecap="round"/>
  <line x1="${f[2]}" y1="${f[3]}" x2="${f[4]}" y2="${f[5]}" stroke="#FFD23F" stroke-width="3" stroke-linecap="round"/>
  <circle cx="${f[0]}" cy="${f[1]}" r="2.4" fill="#F2EDE3"/></svg><br>${i}</div>`;
}
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1640, height: 800 } });
  await p.setContent(`<body style="margin:0;background:#333">${svgs}</body>`);
  await p.screenshot({ path: out, fullPage: true }); await b.close();
})();
