// Projects the demo swing's hands and clubhead into a down-the-line view, for the home button's drawing.
import { readFileSync, writeFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('dist/demo/swing.json', 'utf8'));
const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
const v3 = (o) => [q[o] * d.scale, q[o + 1] * d.scale, q[o + 2] * d.scale];
const F = []; for (let k = 0; k < d.frames; k++) { const o = k * d.stride, lm = []; for (let j = 0; j < 33; j++) lm.push(v3(o + j * 3)); F.push({ lm, butt: v3(o + 99), head: v3(o + 102), toe: v3(o + 105), face: v3(o + 108) }); }
console.log('fps', d.fps, 'frames', d.frames, 'P', JSON.stringify(d.P), 'ball', d.ball, 'len', d.len);
const a = F[Math.round(d.P.P1)];
console.log('address ankles', a.lm[27].map((x) => x.toFixed(2)), a.lm[28].map((x) => x.toFixed(2)), 'hips', a.lm[23].map((x) => x.toFixed(2)), 'head', a.head.map((x) => x.toFixed(2)), 'butt', a.butt.map((x) => x.toFixed(2)));

// ---- camera behind the golfer on the target line (+X), at the hands' line and hip height
const [xc, yc, zc, yaw] = (process.env.CAM || '-3.4,0.42,1.0,0').split(',').map(Number), f = 1;
const cy = Math.cos(yaw * Math.PI / 180), sy = Math.sin(yaw * Math.PI / 180);
// camera on the target line behind the golfer, turned by yaw (degrees) about the ball towards face on
const bx = 0.05, by = 0.743;
const proj = (p) => {
  // rotate the world about the ball by -yaw so the camera can stay on the +X line
  const x0 = p[0] - bx, y0 = p[1] - by;
  const x = bx + x0 * cy + y0 * sy, y = by - x0 * sy + y0 * cy;
  return [(y - yc) / (x - xc) * f, -(p[2] - zc) / (x - xc) * f];
};
const k0 = Math.round(d.P.P1), k1 = Math.round(d.P.P10);
const ks = []; for (let k = k0; k <= k1; k += 2) ks.push(k);
const raw = ks.map((k) => {
  const fr = F[k];
  const hands = [0, 1, 2].map((i) => fr.butt[i] + (fr.head[i] - fr.butt[i]) * 0.1); // just below the butt end
  const tl = Math.hypot(...fr.toe) || 1, toe = fr.head.map((v, i) => v + (fr.toe[i] / tl) * 0.075); // toe is stored as a short vector
  const mid = (a, b) => [0, 1, 2].map((i) => (fr.lm[a][i] + fr.lm[b][i]) / 2);
  const B = [mid(7, 8), fr.lm[11], fr.lm[12], fr.lm[23], fr.lm[24], fr.lm[25], fr.lm[26], fr.lm[27], fr.lm[28]].map(proj);
  return { k, H: proj(hands), C: proj(fr.head), T: proj(toe), B };
});
const ball = proj(d.ball), vp = proj([bx + 2000, by, zc]); // where the target line meets the horizon
// fit into the icon (64 x 56) with a margin, keeping the aspect
const pts = raw.flatMap((r) => [r.H, r.C, r.T, ...(process.env.BODY ? r.B : [])]).concat([ball]);
const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
const s = Math.min(60 / (maxX - minX), Number(process.env.VSPAN || 50) / (maxY - minY));
const ox = (64 - (maxX - minX) * s) / 2 - minX * s, oy = 54 - maxY * s; // the ball sits near the bottom; the top of the swing may rise past the box
const T = (p) => [+(p[0] * s + ox).toFixed(1), +(p[1] * s + oy).toFixed(1)];
const out = { fps: d.fps / 2, P: Object.fromEntries(Object.entries(d.P).map(([n, k]) => [n, Math.round((k - k0) / 2)])), ball: T(ball), vp: T(vp), frames: raw.map((r) => [...T(r.H), ...T(r.C), ...T(r.T)]), body: raw.map((r) => r.B.flatMap(T)) };
writeFileSync('scratchpad/r26/dtl.json', JSON.stringify(out));
console.log('frames', out.frames.length, 'P', JSON.stringify(out.P), 'ball', out.ball, 'vp', out.vp, 'scale', s.toFixed(1));
// preview: every 6th frame as small SVGs
const svgs = out.frames.filter((_, i) => i % 6 === 0).map((fr) => `<svg viewBox="0 0 64 56" width="128" height="112" style="background:#141414;margin:12px 2px;overflow:visible">
<circle cx="${out.ball[0]}" cy="${out.ball[1]}" r="1.6" fill="#ccc"/>
<path d="M${out.ball[0]} ${out.ball[1]} L${out.frames[0][0]} ${out.frames[0][1]}" stroke="#FF5A1F" stroke-dasharray="2 3" stroke-width="1"/>
<line x1="${fr[0]}" y1="${fr[1]}" x2="${fr[2]}" y2="${fr[3]}" stroke="#F2EDE3" stroke-width="1.6" stroke-linecap="round"/>
<line x1="${fr[2]}" y1="${fr[3]}" x2="${fr[4]}" y2="${fr[5]}" stroke="#FFD23F" stroke-width="2.6" stroke-linecap="round"/>
<circle cx="${fr[0]}" cy="${fr[1]}" r="2.4" fill="#F2EDE3"/></svg>`).join('');
const path = 'M' + out.frames.map((fr) => `${fr[2]} ${fr[3]}`).join(' L');
writeFileSync('dist/dtlprev.html', `<body style="margin:0;background:#333">${svgs}<br><svg viewBox="0 0 64 56" width="256" height="224" style="background:#141414"><path d="${path}" fill="none" stroke="#FF5A1F" stroke-width="0.8"/><circle cx="${out.ball[0]}" cy="${out.ball[1]}" r="1.6" fill="#ccc"/><circle cx="${out.vp[0]}" cy="${out.vp[1]}" r="1" fill="#5B7BFF"/></svg></body>`);
