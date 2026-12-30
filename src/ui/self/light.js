// The whole swing in one picture, as if the club had a light on it and the shutter stood open: the golfer at impact in the dusk, the fan of the
// shaft and the way of the clubhead drawn in light. Violet going back, ember coming down, butter going through. Where only the body is known
// it is the hands that draw.
import { between } from './body.js';
import { sign } from './take.js';

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], BACK = [138, 132, 255], DOWN = [255, 106, 53], THROUGH = [243, 226, 150], css = (c, a) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
/** a curve through points, u from 0 to 1 between the second and the third */
const bend = (a, b, c, d, u) => [0, 1].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * u + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * u * u + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * u ** 3));

/** The way of the club, or of the hands: [{ i, grip, tip }] in 0..1, only frames where it is known; tip is null without a club */
export function wayOf({ known, club = null }, from, to) {
  const L = []; for (let i = from; i <= to; i++) { const f = between(known, i, 40), c = club?.size ? club.get(i) : null; if (!f || (club?.size && !c)) continue; L.push({ i, grip: mid(f[15], f[16]), tip: c ? [c[0], c[1]] : null }); } return L;
}

/**
 * @param P the pane, standing at impact, o { start, top, hit, end: times in the file }
 * @returns a JPEG as a Blob, or null when too little of the club is known
 */
export async function lightOf(P, { start, top, hit, end }) {
  const v = P.video, vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1.6, 1920 / Math.max(vw, vh)), W = Math.round((vw * k) / 2) * 2, H = Math.round((vh * k) / 2) * 2, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const F = [start, top, hit, end].map(P.frameAt), way = wayOf(P.body, F[0], F[3]), px = (p) => [(P.flip ? 1 - p[0] : p[0]) * W, p[1] * H]; if (way.length < 8) return null;
  if (P.flip) { g.save(); g.translate(W, 0); g.scale(-1, 1); } g.drawImage(v, 0, 0, W, H); if (P.flip) g.restore();
  // dusk: dark towards the edges, the golfer in what is left of the light
  const f = between(P.body.known, F[2], 40), c = f ? px(mid(mid(f[11], f[12]), mid(f[25], f[26]))) : [W / 2, H / 2], tall = f ? Math.abs(px(mid(f[27], f[28]))[1] - px(f[0])[1]) : H * 0.5, dusk = g.createRadialGradient(c[0], c[1], tall * 0.25, c[0], c[1], Math.max(tall * 1.5, H * 0.62));
  dusk.addColorStop(0, '#A9A29C'); dusk.addColorStop(0.45, '#57525A'); dusk.addColorStop(1, '#25232C'); g.globalCompositeOperation = 'multiply'; g.fillStyle = dusk; g.fillRect(0, 0, W, H);
  // every frame, and the moments between them, so the light runs without a gap
  const U = Math.max(W, H) / 1000, tone = (i) => (i <= F[1] ? BACK : i <= F[2] ? DOWN : THROUGH), fine = [];
  for (let n = 0; n < way.length - 1; n++) {
    const [a, b, d, e] = [way[Math.max(0, n - 1)], way[n], way[n + 1], way[Math.min(way.length - 1, n + 2)]]; if (d.i - b.i > 8) continue; const p = b.tip || b.grip, q = d.tip || d.grip, m = Math.max(1, Math.min(24, Math.ceil(Math.hypot((q[0] - p[0]) * W, (q[1] - p[1]) * H) / (9 * U))));
    for (let j = 0; j < m; j++) { const u = j / m, at = (key) => (b[key] ? px(bend(a[key] || b[key], b[key], d[key], e[key] || d[key], u)) : null); fine.push({ i: b.i + (d.i - b.i) * u, grip: at('grip'), tip: at('tip'), cut: !j && n && b.i - way[n - 1].i > 8 }); }
  }
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round'; const club = fine.some((q) => q.tip);
  if (club) for (const q of fine) { const t = tone(q.i), G = g.createLinearGradient(...q.grip, ...q.tip); G.addColorStop(0, css(t, 0.01)); G.addColorStop(1, css(t, q.i <= F[1] ? 0.07 : 0.11)); g.strokeStyle = G; g.lineWidth = 2.4 * U; g.beginPath(); g.moveTo(...q.grip); g.lineTo(...q.tip); g.stroke(); }
  const run = (key, w, a, white = 0) => { for (const [lo, hi] of [[F[0], F[1]], [F[1], F[2]], [F[2], F[3]]]) { const t = tone((lo + hi) / 2).map((x) => x + (255 - x) * white); g.strokeStyle = css(t, a); g.lineWidth = w * U; g.beginPath(); let on = false; for (const q of fine) { if (q.i < lo - 1e-6 || q.i > hi + 1.01) continue; if (!on || q.cut) g.moveTo(...q[key]); else g.lineTo(...q[key]); on = true; } g.stroke(); } };
  const glow = (key, s) => { run(key, 26 * s, 0.05); run(key, 15 * s, 0.09); run(key, 8 * s, 0.2); run(key, 3.6 * s, 0.85, 0.35); run(key, 1.5 * s, 0.8, 0.9); }; glow(club ? 'tip' : 'grip', club ? 1 : 1.5);
  // the shaft stands still for a moment at the positions
  if (club) for (const q of P.flags) { const i = P.frameAt(q.t), x = fine.reduce((b, z) => (Math.abs(z.i - i) < Math.abs(b.i - i) ? z : b)); if (Math.abs(x.i - i) > 2 || i < F[0] || i > F[3]) continue; const t = tone(i); g.strokeStyle = css(t.map((c2) => c2 + (255 - c2) * 0.4), 0.55); g.lineWidth = 2.6 * U; g.beginPath(); g.moveTo(...x.grip); g.lineTo(...x.tip); g.stroke(); g.fillStyle = css(t, 0.25); g.beginPath(); g.arc(...x.tip, 15 * U, 0, 7); g.fill(); g.fillStyle = 'rgba(255, 250, 240, 0.95)'; g.beginPath(); g.arc(...x.tip, 5.4 * U, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over'; const s = Math.max(22, W * 0.042); sign(g, s, H - s, s); return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.93));
}
