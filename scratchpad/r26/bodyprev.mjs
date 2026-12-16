import { readFileSync, writeFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('scratchpad/r26/dtl.json', 'utf8'));
const pick = [0, 31, 37, 50, 56, 66, 70, 72, 76, 90, 102];
const svg = pick.map((i) => { const f = d.frames[i], b = d.body[i], P = (j) => [b[j * 2], b[j * 2 + 1]];
  const L = (a, c) => `<line x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"/>`;
  const sh = [(P(1)[0] + P(2)[0]) / 2, (P(1)[1] + P(2)[1]) / 2], hp = [(P(3)[0] + P(4)[0]) / 2, (P(3)[1] + P(4)[1]) / 2];
  return `<svg viewBox="0 0 64 56" width="160" height="140" style="background:#141414;margin:16px 2px;overflow:visible">
  <g stroke="#F2EDE3" stroke-opacity="0.32" stroke-width="2.2" stroke-linecap="round" fill="none">${L(sh, hp)}${L(P(3), P(5))}${L(P(5), P(7))}${L(P(4), P(6))}${L(P(6), P(8))}${L(P(1), [f[0], f[1]])}${L(P(2), [f[0], f[1]])}${L(P(1), P(2))}${L(P(3), P(4))}<circle cx="${P(0)[0]}" cy="${P(0)[1]}" r="3.2" fill="#F2EDE3" fill-opacity="0.32" stroke="none"/></g>
  <line x1="${d.ball[0]}" y1="${d.ball[1]}" x2="${d.ball[0] + (d.frames[0][0] - d.ball[0]) * 1.55}" y2="${d.ball[1] + (d.frames[0][1] - d.ball[1]) * 1.55}" stroke="#FF5A1F" stroke-dasharray="2 3" stroke-width="1.2"/>
  <circle cx="${d.ball[0]}" cy="${d.ball[1]}" r="2.2" fill="#F2EDE3"/>
  <line x1="${f[0]}" y1="${f[1]}" x2="${f[2]}" y2="${f[3]}" stroke="#F2EDE3" stroke-width="1.7" stroke-linecap="round"/>
  <line x1="${f[2]}" y1="${f[3]}" x2="${f[4]}" y2="${f[5]}" stroke="#FFD23F" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="${f[0]}" cy="${f[1]}" r="2.6" fill="#F2EDE3"/></svg>`; }).join('');
writeFileSync('dist/bodyprev.html', `<body style="margin:0;background:#333">${svg}</body>`);
