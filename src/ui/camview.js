// What the phone should see from each side: a golfer in lines, swinging, drawn from where that camera stands. The swing is the motion capture the
// app ships with (demo3d.js); a putt is the same address with the shoulders rocking.
import { h } from './dom.js';
import { loadDemoSwing } from './demo3d.js';
import { still } from './feel.js';

const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
const PROJ = { fo: ([x, , z]) => [x, z], dtl: ([, y, z]) => [y, z], oh: ([x, y]) => [x, -y] }; // golf coordinates: x to the target, y to the ball, z up

/** @param o { putt, left(): is the golfer left-handed, ink, trail, delay } */
export function camView(view, { putt = false, left = () => false, ink = '#F2EDE3', trail = '#EF6B3E', delay = 0 } = {}) {
  const cv = h('canvas', { class: 'cam-cv', 'aria-hidden': 'true' }), P = PROJ[view]; let D = null, raf = 0, on = false, t0 = 0, box = null, W = 0, H = 0, dpr = 1;
  /** the body and the club at a time of the loop (s) */
  const pose = (t) => {
    if (!putt) { const q = [[0, D.P.P1], [0.5, D.P.P1], [1.65, D.P.P4], [2.35, D.P.P6], [2.6, D.P.P8], [3.2, D.P.P10], [4.4, D.P.P10]]; let k = q.length - 1; while (k > 0 && q[k - 1][0] > t) k--; const [ta, fa] = q[Math.max(0, k - 1)], [tb, fb] = q[k], u = tb > ta ? Math.max(0, Math.min(1, (t - ta) / (tb - ta))) : 1, f = fa + (fb - fa) * u, i = Math.floor(f), A = D.frames[i], B = D.frames[Math.min(D.frames.length - 1, i + 1)], w = f - i; return { lm: A.lm.map((p, j) => lerp(p, B.lm[j], w)), butt: lerp(A.butt, B.butt, w), head: lerp(A.head, B.head, w), f }; }
    const A = D.frames[D.P.P1], a = Math.sin(((t % 2.4) / 2.4) * 2 * Math.PI) * 0.24, c = lerp(A.lm[11], A.lm[12], 0.5), cs = Math.cos(a), sn = Math.sin(a), rot = ([x, y, z]) => { const dx = x - c[0], dz = z - c[2]; return [c[0] + dx * cs - dz * sn, y, c[2] + dx * sn + dz * cs]; }, up = new Set([11, 12, 13, 14, 15, 16]);
    return { lm: A.lm.map((p, j) => (up.has(j) ? rot(p) : p)), butt: rot(A.butt), head: rot(A.head), f: 0 };
  };
  const LEN = putt ? 2.4 : 4.4, way = [];
  const prepare = () => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (p) => { const [x, y] = P(p); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    for (let t = 0; t <= LEN; t += 0.05) { const q = pose(t); for (const j of [0, 11, 12, 15, 16, 27, 28, 31, 32]) add(q.lm[j]); const e = lerp(q.lm[7], q.lm[8], 0.5); for (const d of [-0.13, 0.13]) add([e[0] + d, e[1] + d, e[2] + d]); add(q.head); }
    for (let t = 0; t <= LEN; t += 0.012) way.push([t, pose(t).head]); box = [x0, y0, x1, y1];
  };
  const draw = (t) => {
    const g = cv.getContext('2d'), q = pose(t), [x0, y0, x1, y1] = box, s = Math.min(W / ((x1 - x0) * 1.14), H / ((y1 - y0) * 1.05)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, m = left() ? -1 : 1;
    const at = (p) => { const [x, y] = P(p); return [W / 2 + (x - cx) * s * m, H / 2 - (y - cy) * s]; }, line = (a, b) => { g.beginPath(); g.moveTo(...at(a)); g.lineTo(...at(b)); g.stroke(); };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; const u = Math.max(1.6, Math.min(W, H) / 74);
    // the way of the clubhead so far, thin at its tail
    const past = way.filter(([a]) => a <= t && a > t - (putt ? 0.7 : 1.1)); g.strokeStyle = trail; for (let i = 1; i < past.length; i++) { g.globalAlpha = i / past.length; g.lineWidth = u * (0.5 + 0.9 * (i / past.length)); line(past[i - 1][1], past[i][1]); } g.globalAlpha = 1;
    g.strokeStyle = ink; g.lineWidth = u * 0.8; g.globalAlpha = 0.85; line(q.butt, q.head); g.globalAlpha = 1; g.lineWidth = u * 1.5; for (const [a, b] of BONES) line(q.lm[a], q.lm[b]);
    const neck = lerp(q.lm[11], q.lm[12], 0.5), ear = lerp(q.lm[7], q.lm[8], 0.5), [hx, hy] = at(ear); g.lineWidth = u * 1.5; if (view !== 'oh') line(neck, lerp(neck, ear, 0.45)); g.beginPath(); g.arc(hx, hy, 0.108 * s, 0, 7); g.stroke();
    g.fillStyle = trail; if (putt || t < 2.45) { const [bx, by] = at(D.ball); g.beginPath(); g.arc(bx, by, Math.max(2.4, 0.03 * s), 0, 7); g.fill(); }
  };
  const size = () => { W = cv.clientWidth; H = cv.clientHeight; dpr = Math.min(3, window.devicePixelRatio || 1); if (!W || !H) return false; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); return true; };
  const tick = (now) => { raf = 0; if (!on || !cv.isConnected) return; if (!W) size(); if (W) draw(((now - t0) / 1000 + LEN - delay) % LEN); raf = requestAnimationFrame(tick); };
  loadDemoSwing().then((d) => { D = d; prepare(); if (size()) draw(putt ? 0 : 1.6); if (on && !still()) { t0 = performance.now(); raf = requestAnimationFrame(tick); } }).catch(() => { cv.remove(); });
  const ro = new ResizeObserver(() => { if (D && size()) draw(putt ? 0 : 1.6); }); ro.observe(cv);
  return { el: cv, start() { on = true; if (D && !raf && !still()) { t0 = performance.now(); raf = requestAnimationFrame(tick); } }, stop() { on = false; cancelAnimationFrame(raf); raf = 0; }, dispose() { this.stop(); ro.disconnect(); } };
}
