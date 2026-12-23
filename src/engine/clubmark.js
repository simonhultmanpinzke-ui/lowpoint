// Where the club is at address, found without being told.
//
// The whole swing hangs on one line: the club as it lies behind the ball. It used to be read off that one picture, as the
// strongest thin line from the hands to the ground, and a trouser seam or a line in the mat can be stronger than a steel shaft.
// Three things together settle it: a thin line that runs from the hands the whole way to the ground, of a length that fits the
// club and the golfer, with something the size of a clubhead at the end of it that is gone a second later, when the club is up.
import { clubSpec, HEAD_CENTRE } from './club3d.js';
import { HeadField, headEvidence, golferPx, handsHigh, handsOf, localRange, TH, RN, RMIN, RSTEP } from './clubhead.js';
import { scenePlate } from './clubsolve.js';

const D2R = Math.PI / 180, HANDS = 0.02; // the middle of the wrists from the top of the grip, along the shaft (m)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** which way the golfer faces on screen, down the line: -1 left, +1 right. The hands hang in front of the hips and feet. */
export function facing(f) {
  const x = (...j) => j.reduce((a, i) => a + f[i][0], 0) / j.length, h = handsOf(f)[0], S = golferPx(f, 'dtl');
  const v = (h - 0.5 * (x(23, 24) + x(27, 28))) / S + 0.3 * Math.sign(x(31, 32) - x(29, 30)) * 0.1 + 0.3 * Math.sign(f[0][0] - x(7, 8)) * 0.1;
  return v >= 0 ? 1 : -1;
}

/** frames of the clip to take the scene from: well after the takeaway, when the club has left the ground by the ball */
export function sceneFrames(scan, n, count = 9) {
  const a = scan.takeaway + 0.3 * (scan.end - scan.takeaway), b = Math.min(n - 1, scan.end), out = [];
  for (let i = 0; i < count; i++) out.push(Math.round(a + ((b - a) * i) / (count - 1)));
  return [...new Set(out)];
}

/** how much of a thin line runs along each ray from beside the hands: running sums, one step every 0.025 of the club */
function rays(g, W, H, hands, L, S, a0, a1, da, B, bs) {
  const NR = 60, dr = 0.025, NA = Math.round((a1 - a0) / da) + 1, sum = new Float32Array(NA * B * (NR + 1)), seen = new Float32Array(NA * B * (NR + 1));
  const rad = Math.max(0.9, 0.0034 * S), side = rad + Math.max(1.4, 0.0022 * S), m = Math.max(3, Math.round(dr * L)), at = (x, y) => { const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = Y * W + X; return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + W] * (1 - u) + g[i + W + 1] * u) * v; };
  for (let ia = 0; ia < NA; ia++) {
    const a = (a0 + ia * da) * D2R, c = Math.cos(a), s = Math.sin(a);
    for (let ib = 0; ib < B; ib++) {
      const b = (ib - (B - 1) / 2) * bs * L, ox = hands[0] - s * b, oy = hands[1] + c * b, o = (ia * B + ib) * (NR + 1);
      for (let q = 0; q < NR; q++) {
        let M = 0, P = 0, N = 0, P2 = 0, N2 = 0, n = 0;
        for (let j = 0; j < m; j++) {
          const r = (q + (j + 0.5) / m) * dr * L, x = ox + c * r, y = oy + s * r; if (x < side + 2 || y < side + 2 || x > W - side - 3 || y > H - side - 3) continue;
          const k = 0.45 * rad, p = at(x - s * side, y + c * side), e = at(x + s * side, y - c * side); M += (at(x, y) + at(x - s * k, y + c * k) + at(x + s * k, y - c * k)) / 3; P += p; N += e; P2 += p * p; N2 += e * e; n++;
        }
        let v = 0; if (n >= 2) { M /= n; P /= n; N /= n; const tex = Math.sqrt(Math.max(0, (P2 / n - P * P + N2 / n - N * N) / 2)), d = Math.max(M - Math.max(P, N), Math.min(P, N) - M); v = clamp((d - 1.5) / (5 + 0.6 * tex), 0, 1); }
        sum[o + q + 1] = sum[o + q] + v; seen[o + q + 1] = seen[o + q] + (n >= 2 ? 1 : 0);
      }
    }
  }
  return { NR, dr, NA, B, sum, seen, a0, da, bs };
}

/**
 * @param gray the address picture (W x H greys), plates the same size from sceneFrames, lm the body in those pixels
 * @param o { view, club, heightM, hand }
 * @returns { grip, head, hosel, hands, L, conf } in the same pixels: head is the middle of the clubhead; or null
 */
export function findClub(gray, plates, W, H, lm, o = {}) {
  if (!lm || plates.length < 5) return null;
  const { view = 'fo' } = o, fo = view === 'fo', spec = clubSpec(o.club, 'swing'), hands = handsOf(lm), S = golferPx(lm, view); if (!(S > 60)) return null;
  const s = S / (o.heightM || 1.75), c = HEAD_CENTRE[spec.type], real = spec.len - HANDS, face = fo ? 0 : facing(lm), dir = o.hand === 'left' ? -1 : 1; // face on, a right-handed golfer's target is to the right
  // from the end of the shaft to the middle of the head on screen: behind the hosel seen from the front, out toward the ball down the line
  const out = fo ? [dir * c[2] * s, 0.012 * s] : [face * c[0] * s, 0.008 * s];
  // how long the club looks: face on it comes toward the lens, more so the more the camera looks down, and the shoes show how much that is
  const tilt = clamp((lm[31][1] + lm[32][1] - lm[29][1] - lm[30][1]) / 2 / S, 0.01, 0.07), Lx = real * s * (fo ? Math.exp(4.1 * tilt - 0.153) : 1), hf = new HeadField(W, H, localRange(scenePlate(plates), W, H, 2)), F = hf.prepare(gray), feet = Math.max(...[27, 28, 29, 30, 31, 32].map((j) => lm[j][1]));
  hf.load(F, null, null, 0, Lx); hf.body(lm, S);
  const e = headEvidence(hf.score(hands, Lx, lm).F, 0, !fo, handsHigh(lm)), lpAt = (x, y) => { const dx = (x - hands[0]) / Lx, dy = (y - hands[1]) / Lx, r = (Math.hypot(dx, dy) - RMIN) / RSTEP, t = ((Math.atan2(dy, dx) / D2R + 360) % 360) / 3, t0 = Math.floor(t) % TH, r0 = clamp(Math.floor(r), 0, RN - 2), ft = t - Math.floor(t), fr = clamp(r - r0, 0, 1), v = e.lp, i = t0 * RN + r0, j = ((t0 + 1) % TH) * RN + r0; return (v[i] * (1 - fr) + v[i + 1] * fr) * (1 - ft) + (v[j] * (1 - fr) + v[j + 1] * fr) * ft - e.none; };
  // the head sits a little to one side or the other as the club is turned and leaned: the best place near where it should be
  const NEAR = [[0, 0, 0], [0.035, 0, 0.3], [-0.035, 0, 0.3], [0, 0.035, 0.3], [0, -0.03, 0.6], [0.025, 0.03, 0.4], [-0.025, 0.03, 0.4]], headAt = (x, y) => { let m = -99; for (const [dx, dy, p] of NEAR) { const v = lpAt(x + dx * Lx, y + dy * Lx) - p; if (v > m) m = v; } return clamp(m, -8, 6); };
  const [a0, a1] = fo ? [48, 132] : face > 0 ? [18, 78] : [102, 162], mid = fo ? 90 : face > 0 ? 47 : 133, sg = fo ? 14 : 12, R = rays(gray, W, H, hands, Lx, S, a0, a1, 1, 13, 0.01);
  const list = [];
  for (let ia = 0; ia < R.NA; ia++) for (let ib = 0; ib < R.B; ib++) {
    const a = (R.a0 + ia * R.da) * D2R, b = (ib - (R.B - 1) / 2) * R.bs * Lx, ox = hands[0] - Math.sin(a) * b, oy = hands[1] + Math.cos(a) * b, i0 = (ia * R.B + ib) * (R.NR + 1), q0 = 5; let best = null;
    for (let q = 22; q <= 58; q++) {
      const r = q * R.dr * Lx, x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r, g = (y - feet) / S, lo = fo ? -0.05 : -0.17, hi = fo ? 0.24 : 0.07;
      const n = R.seen[i0 + q] - R.seen[i0 + q0], q1 = Math.round(q0 + 0.6 * (q - q0)), n1 = R.seen[i0 + q] - R.seen[i0 + q1], cov = n > 3 ? (R.sum[i0 + q] - R.sum[i0 + q0]) / n : 0, end = n1 > 1 ? (R.sum[i0 + q] - R.sum[i0 + q1]) / n1 : cov;
      const pr = -0.5 * ((a / D2R - mid) / sg) ** 2 - 0.5 * (Math.log(r / Lx) / 0.12) ** 2 - (g < lo ? ((lo - g) / 0.03) ** 2 : g > hi ? ((g - hi) / 0.03) ** 2 : 0);
      if (pr < -12) continue;
      // the shaft goes on past here: this is a shadow, a shoe or the ball it runs by, not the head
      const p0 = Math.min(R.NR, q + 2), p1 = Math.min(R.NR, q + 7), n2 = R.seen[i0 + p1] - R.seen[i0 + p0], on = n2 > 1 ? (R.sum[i0 + p1] - R.sum[i0 + p0]) / n2 : 0;
      const lp = headAt(x + out[0], y + out[1]), v = 7 * cov + 4 * end + 0.8 * lp + pr - 6 * on; if (!best || v > best.v) best = { v, a, b, r, x, y, cov, end, lp, pr, on, g };
    }
    if (best) list.push(best);
  }
  if (!list.length) return null;
  list.sort((p, q) => q.v - p.v); const cand = []; for (const p of list) { if (cand.length > 5) break; if (!cand.some((z) => Math.hypot(z.x - p.x, z.y - p.y) < 0.08 * Lx)) cand.push(p); }
  // (from behind, the patch of an iron's thin head is drawn in to the end of the shaft: the shape of the club says better how far out its middle is)
  const flat = !fo && (spec.type === 'iron' || spec.type === 'wedge'), b = cand[0], px = b.x + out[0], py = b.y + out[1], z = hf.centre(px, py, Lx), ok = z && z.fill > 0.15 && Math.hypot(z.x - px, z.y - py) < 0.07 * Lx, head = ok ? [flat ? px : z.x, z.y] : [px, py];
  // the top of the grip: just above the wrists
  const up = (HANDS / real) * b.r, c0 = Math.cos(b.a), s0 = Math.sin(b.a), grip = [hands[0] - s0 * b.b - c0 * up, hands[1] + c0 * b.b - s0 * up];
  const lead = b.v - (cand[1]?.v ?? b.v - 6);
  return { grip, head, hosel: [b.x, b.y], hands, L: Math.hypot(head[0] - hands[0], head[1] - hands[1]), theta: b.a / D2R, conf: clamp((b.v - 3) / 6, 0, 1) * clamp(0.4 + lead / 4, 0, 1) };
}

/**
 * Where the shaft ends, for a club marked by hand: the golfer puts the dot on the middle of the clubhead, the shaft runs in beside it.
 * The clearest thin line from the hands that passes the mark closely, cut off level with it. null when no line is clear.
 */
export function shaftNear(gray, W, H, hands, head, S, view = 'fo') {
  const dx = head[0] - hands[0], dy = head[1] - hands[1], L = Math.hypot(dx, dy), a = Math.atan2(dy, dx) / D2R; if (!(L > 40)) return null;
  const R = rays(gray, W, H, hands, L, S, a - 7, a + 7, 0.5, 13, 0.01); let best = null;
  for (let ia = 0; ia < R.NA; ia++) for (let ib = 0; ib < R.B; ib++) {
    const t = (R.a0 + ia * R.da) * D2R, b = (ib - (R.B - 1) / 2) * R.bs * L, c = Math.cos(t), s = Math.sin(t), ox = hands[0] - s * b, oy = hands[1] + c * b, r = (head[0] - ox) * c + (head[1] - oy) * s, off = Math.abs(-(head[0] - ox) * s + (head[1] - oy) * c) / L;
    if (off > 0.09) continue;
    const i0 = (ia * R.B + ib) * (R.NR + 1), q = clamp(Math.floor(r / L / R.dr) - 1, 8, R.NR), n = R.seen[i0 + q] - R.seen[i0 + 5]; if (n < 4) continue;
    const cov = (R.sum[i0 + q] - R.sum[i0 + 5]) / n, v = cov - 1.5 * off; if (!best || v > best.v) best = { v, cov, x: ox + c * (r - (view === 'dtl' ? 0.03 : 0.01) * L), y: oy + s * (r - (view === 'dtl' ? 0.03 : 0.01) * L) };
  }
  return best && best.cov > 0.4 ? [best.x, best.y] : null;
}
