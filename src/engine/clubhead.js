// The clubhead itself, looked for in every frame.
//
// The shaft solver (clubsolve.js) follows a thin line from the hands and takes its far end for the club. That
// line ends at the hosel, breaks up in the blur of the downswing and is lost against a busy background. This
// module looks at what is new in the picture instead: the scene without the golfer is known (the median of
// frames spread through the clip), and against it the club stands out whole, shaft and head, in nearly every
// frame. Around the hands every place the clubhead could be is scored: is there a patch of the head's size, does
// a line of new pixels run from the hands to it, does it stop there. One pass over the whole swing then picks the
// path in three dimensions: the club is a stick of fixed length turning about the hands, so what is drawn short
// is pointing at or away from the camera, and it comes out the other side of the hands the way a real one does.
import { isNum } from '../util/math.js';
import { scenePlate } from './clubsolve.js';
import { HEAD_NET } from './headnet.js';
import { lambdaFor, robustSmooth } from './smooth.js';
import { toFrame } from './steady.js';
import { clubSpec } from './club3d.js';

const D2R = Math.PI / 180;

// ---------- the scene, and what is new against it ----------


/** min or max over a (2r+1) square: windows of 1, 2, 4... pixels put together, so the cost hardly grows with r */
function sweep(src, out, w, h, r, up, buf) {
  const W = w + 2 * r, H = h + 2 * r, n = W * H, k = 2 * r + 1; if (!buf || buf.length < n) buf = new Uint8Array(n);
  for (let y = 0; y < H; y++) { const o = y * W, i = Math.max(0, Math.min(h - 1, y - r)) * w; buf.fill(src[i], o, o + r); buf.set(src.subarray(i, i + w), o + r); buf.fill(src[i + w - 1], o + r + w, o + W); }
  for (const m of [1, W]) {
    let c = 1;
    while (c < k) { const s = Math.min(c, k - c) * m, e = n - s; if (up) { for (let i = 0; i < e; i++) { const v = buf[i + s]; if (v > buf[i]) buf[i] = v; } } else for (let i = 0; i < e; i++) { const v = buf[i + s]; if (v < buf[i]) buf[i] = v; } c = Math.min(k, 2 * c); }
  }
  for (let y = 0; y < h; y++) out.set(buf.subarray(y * W, y * W + w), y * w);
  return out;
}
/** what is brighter or darker than everything round it and narrower than 2r+1 pixels: the shirt is not, the club over it is */
export function smallThings(G, w, h, r, out = new Uint8Array(w * h), S = {}) {
  const n = w * h, N = (w + 2 * r) * (h + 2 * r); if (!S.a || S.a.length !== n || S.p.length < N) { S.a = new Uint8Array(n); S.b = new Uint8Array(n); S.p = new Uint8Array(N); }
  sweep(sweep(G, S.a, w, h, r, false, S.p), S.b, w, h, r, true, S.p); for (let i = 0; i < n; i++) out[i] = G[i] - S.b[i];
  sweep(sweep(G, S.a, w, h, r, true, S.p), S.b, w, h, r, false, S.p); for (let i = 0; i < n; i++) { const d = S.b[i] - G[i]; if (d > out[i]) out[i] = d; }
  return out;
}

/** the picture's own range of brightness round each pixel: a phone held in the hand moves a pixel or two */
export function localRange(plate, W, H, r = 2) {
  const p = plate instanceof Uint8Array ? plate : Uint8Array.from(plate, (v) => Math.max(0, Math.min(255, Math.round(v))));
  return { lo: sweep(p, new Uint8Array(W * H), W, H, r, false), hi: sweep(p, new Uint8Array(W * H), W, H, r, true), plate: p };
}

// polar grid round the hands: directions every 3 degrees, distances in club lengths
export const TH = 120, RN = 40, RMIN = 0.1, RSTEP = 0.034;
const LTH = 360, LB = 7, LBS = 0.022, LR = 44, LR0 = 0.14, LRS = 0.029; // lines: every degree, 7 offsets beside the hands
export const NF = 28;

/** Finds what is new in each frame and scores every place round the hands the clubhead could be. */
export class HeadField {
  constructor(W, H, range) {
    this.W = W; this.H = H; this.lo = range.lo; this.hi = range.hi;
    const w2 = (this.w2 = W >> 1), h2 = (this.h2 = H >> 1);
    this.ch = new Uint8Array(w2 * h2); // what is new, averaged over 2 x 2
    this.on = new Uint8Array(w2 * h2); // and its strongest pixel, which keeps thin lines
    this.mask = new Uint8Array(w2 * h2);
    this.thin = new Uint8Array(w2 * h2); // new and as thin as a shaft
    this.sm = new Uint8Array(w2 * h2); // new and no bigger than a clubhead
    this.ii = new Uint32Array((w2 + 1) * (h2 + 1)); this.is = new Uint32Array((w2 + 1) * (h2 + 1));
    this.sh = new Uint8Array(w2 * h2); this.ih = new Uint32Array((w2 + 1) * (h2 + 1)); // what could be a shadow on the ground
    this.big = new Uint8Array(w2 * h2); this.ib = new Uint32Array((w2 + 1) * (h2 + 1)); this.s3 = new Uint8Array(w2 * h2); // new and bigger than any clubhead: the golfer
    this.G0 = new Uint8Array(w2 * h2); const g = range.plate; if (g) for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = 2 * y * W + 2 * x; this.G0[y * w2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4; }
    this.t0 = 5; this.t1 = 26;
  }

  /** What one frame needs later: its change against the scene, and itself at half size with its local range */
  prepare(g) {
    const { W, lo, hi, w2, h2, t0, t1 } = this, k = 255 / (t1 - t0), n = w2 * h2, A = new Uint8Array(n), M = new Uint8Array(n), G = new Uint8Array(n);
    const dev = (i) => { const v = g[i], d = v > hi[i] ? v - hi[i] : v < lo[i] ? lo[i] - v : 0; return d <= t0 ? 0 : d >= t1 ? 255 : (d - t0) * k; };
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const i = 2 * y * W + 2 * x, o = y * w2 + x, a = dev(i), b = dev(i + 1), c = dev(i + W), d = dev(i + W + 1);
      A[o] = (a + b + c + d) / 4; M[o] = Math.max(a, b, c, d); G[o] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
    }
    const { lo: l1, hi: h1 } = localRange(G, w2, h2, 1);
    return { A, M, G, lo: l1, hi: h1 };
  }

  /**
   * The change map of frame F. P, N: a frame a moment before and one after, by which time the club has moved on but the
   * body has hardly moved: only what was not there at either moment counts, by weight w (0 while the club stands still).
   */
  load(F, P = null, N = null, w = 0, L = 200) {
    const { w2, h2, ch, on, ii, thin, sm, is, sh, ih, big, ib, G0 } = this, n = w2 * h2; this.G = F.G;
    if (P && N && w > 0) {
      const g = F.G, k = 255 / 10;
      for (let i = 0; i < n; i++) {
        if (!F.M[i]) { ch[i] = 0; on[i] = 0; continue; }
        const v = g[i], a = v > P.hi[i] ? v - P.hi[i] : v < P.lo[i] ? P.lo[i] - v : 0, b = v > N.hi[i] ? v - N.hi[i] : v < N.lo[i] ? N.lo[i] - v : 0;
        const d = a < b ? a : b, t = 1 - w + w * (d <= 2 ? 0 : d >= 12 ? 1 : ((d - 2) * k) / 255);
        ch[i] = F.A[i] * t; on[i] = F.M[i] * t;
      }
    } else { ch.set(F.A); on.set(F.M); }
    // the golfer is new against the scene as a whole, so over the body only what is small in the picture itself can be the club
    smallThings(F.G, w2, h2, Math.max(2, Math.round(0.013 * L)), thin, (this.s1 = this.s1 || {})); smallThings(F.G, w2, h2, Math.max(4, Math.round(0.042 * L)), sm, (this.s2 = this.s2 || {}));
    const R = Math.max(3, Math.round(0.035 * L)); sweep(sweep(F.A, this.s3, w2, h2, R, false), big, w2, h2, R, true);
    for (let i = 0; i < n; i++) { const m = F.M[i]; if (!m) { thin[i] = 0; sm[i] = 0; sh[i] = 0; continue; }
      const z = (F.G[i] + 6) / (G0[i] + 6); sh[i] = z > 0.94 || z < 0.3 ? 0 : z > 0.88 ? ((0.94 - z) / 0.06) * 255 : z < 0.42 ? ((z - 0.3) / 0.12) * 255 : 255; // a shadow dims the ground, it does not black it out
      const a = thin[i], b = sm[i]; thin[i] = a <= 4 ? 0 : a >= 24 ? 255 : (a - 4) * 12.75; const q = b <= 6 ? 0 : b >= 46 ? 255 : (b - 6) * 6.375, c = F.A[i]; sm[i] = q < c ? q : c; }
    for (let y = 0; y < h2; y++) { let row = 0, r2 = 0, r3 = 0, r4 = 0; const o = (y + 1) * (w2 + 1), up = y * (w2 + 1); for (let x = 0; x < w2; x++) { row += ch[y * w2 + x]; ii[o + x + 1] = ii[up + x + 1] + row; r2 += sm[y * w2 + x]; is[o + x + 1] = is[up + x + 1] + r2; r3 += sh[y * w2 + x]; ih[o + x + 1] = ih[up + x + 1] + r3; r4 += big[y * w2 + x]; ib[o + x + 1] = ib[up + x + 1] + r4; } }
  }

  /** mean change (0-1) in a square of half-size r about (x, y) (full-size pixels); NaN off the picture */
  box(x, y, r, ii = this.ii) {
    const { w2, h2 } = this; x /= 2; y /= 2; r /= 2;
    const x0 = Math.max(0, Math.round(x - r)), x1 = Math.min(w2, Math.round(x + r + 1)), y0 = Math.max(0, Math.round(y - r)), y1 = Math.min(h2, Math.round(y + r + 1));
    const a = (x1 - x0) * (y1 - y0);
    if (x1 <= x0 || y1 <= y0 || a < 1.4 * r * r) return NaN;
    const w = w2 + 1;
    return (ii[y1 * w + x1] - ii[y0 * w + x1] - ii[y1 * w + x0] + ii[y0 * w + x0]) / (a * 255);
  }

  /** the golfer's own body, which is new against the scene everywhere: nothing there says club or no club */
  body(f, S) {
    const { mask, w2, h2 } = this; mask.fill(0);
    if (!f) return;
    const cap = (a, b, ra, rb, u0 = 0, u1 = 1) => {
      const ax = (a[0] + (b[0] - a[0]) * u0) / 2, ay = (a[1] + (b[1] - a[1]) * u0) / 2, bx = (a[0] + (b[0] - a[0]) * u1) / 2, by = (a[1] + (b[1] - a[1]) * u1) / 2;
      const r0 = (ra * S) / 2, r1 = (rb * S) / 2, R = Math.max(r0, r1);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(w2 - 1, Math.ceil(Math.max(ax, bx) + R)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(h2 - 1, Math.ceil(Math.max(ay, by) + R));
      const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / dd)), r = r0 + (r1 - r0) * t, ex = ax + dx * t - x, ey = ay + dy * t - y;
        if (ex * ex + ey * ey < r * r) mask[y * w2 + x] = 1;
      }
    };
    const m = (a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2], sh = m(11, 12), hp = m(23, 24), hd = m(7, 8);
    cap(sh, hp, 0.085, 0.085); cap(f[11], f[23], 0.055, 0.06); cap(f[12], f[24], 0.055, 0.06); cap(f[11], f[12], 0.045, 0.045); cap(f[23], f[24], 0.06, 0.06);
    for (const [h, k, a, t] of [[23, 25, 27, 31], [24, 26, 28, 32]]) { cap(f[h], f[k], 0.06, 0.042); cap(f[k], f[a], 0.042, 0.03); cap(f[a], f[t], 0.03, 0.025); }
    for (const [s, e, w] of [[11, 13, 15], [12, 14, 16]]) { cap(f[s], f[e], 0.042, 0.033); cap(f[e], f[w], 0.033, 0.026, 0, 0.8); }
    cap(hd, sh, 0.045, 0.045); cap(hd, hd, 0.075, 0.075);
  }

  /**
   * Scores for one frame. hands: [x, y], L: the club from the hands to the middle of its head, side on, in pixels.
   * Returns { hands, F } with F[(t * RN + r) * NF + j]:
   * 0 patch, 1 change round the patch, 2 share of the line that is there, 3 the same near the head, 4 share of the line in view,
   * 5 change past the head, 6 the head's place is in front of or behind the body, 7 how far beside the hands the line starts,
   * 8 the place is off the picture; then the same from what is small in the picture itself, which also holds in front of the
   * body, as when the club hangs behind the back in the finish: 9 share of the line, 10 near the head, 11 patch, 12 round it, 13 line past the head,
   * 14 how much of the patch could be a shadow, 15 the last stretch of the line, just before the head,
   * 16 near an elbow, 17 near the golfer's own head, 18 near a foot: round things at the end of a line, too,
   * 19-22 the line as a ridge in the picture, lighter or darker than both its sides (the edge of a shirt is not): share of it, near the
   * head, all of it lighter or all darker, past the head; 23 how much of the patch is the golfer (new and bigger than any clubhead); 24, 25 whether the club goes on from the forearms
   * (1) or folds back over them (-1), which no wrist does: the straighter and the more bent of the two (0 for one pointing at the lens);
   * 26, 27 how far beside the hands the lines of 9 and 19 start
   */
  score(hands, L, lm = null) {
    const { on, mask, thin, w2, h2, G } = this, [hx, hy] = hands;
    // every straight line near the hands: running counts of samples in view and samples lit
    const S = 2 * LB + 1; const N = LTH * S * (LR + 1);
    if (!this.cv || this.cv.length !== N) { this.cv = new Float32Array(N); this.cl = new Float32Array(N); this.av = new Float32Array(N); this.al = new Float32Array(N); this.rl = new Float32Array(N); this.rd = new Float32Array(N); }
    const cv = this.cv, cl = this.cl, av = this.av, al = this.al, rl = this.rl, rd = this.rd, side = Math.max(2.2, 0.013 * L) / 2 + 1.2;
    for (let a = 0; a < LTH; a++) {
      const c = Math.cos(a * D2R), s = Math.sin(a * D2R), nx = -s, ny = c;
      for (let b = 0; b < S; b++) {
        const ob = (b - LB) * LBS * L, ox = (hx + nx * ob) / 2, oy = (hy + ny * ob) / 2; let vis = 0, lit = 0, avis = 0, alit = 0, light = 0, dark = 0, o = (a * S + b) * (LR + 1);
        cv[o] = 0; cl[o] = 0; av[o] = 0; al[o] = 0; rl[o] = 0; rd[o] = 0;
        for (let q = 0; q < LR; q++) {
          const r = ((LR0 + q * LRS) * L) / 2, x = ox + c * r, y = oy + s * r, xi = Math.round(x), yi = Math.round(y);
          if (xi >= 3 && yi >= 3 && xi < w2 - 3 && yi < h2 - 3) {
            const i0 = yi * w2 + xi, ip = Math.round(y + ny) * w2 + Math.round(x + nx), iq = Math.round(y - ny) * w2 + Math.round(x - nx), m = on[i0], p = on[ip], n = on[iq], open = !mask[i0];
            avis++; if (open) vis++;
            if (m > 25 || p > 25 || n > 25) { // most of the picture is as it was
              const ie = Math.round(y + ny * side) * w2 + Math.round(x + nx * side), ig = Math.round(y - ny * side) * w2 + Math.round(x - nx * side), e = on[ie], g = on[ig];
              const c0 = G[i0], c1 = G[ip], c2 = G[iq], s1 = G[ie], s2 = G[ig], up = Math.max(c0, c1, c2) - Math.max(s1, s2), dn = Math.min(s1, s2) - Math.min(c0, c1, c2);
              if (up > 2 && up >= dn) light += up > 12 ? 1 : (up - 2) / 10; else if (dn > 2) dark += dn > 12 ? 1 : (dn - 2) / 10;
              const line = Math.max(m, p, n) - 0.75 * Math.min(e, g) - 0.25 * Math.max(e, g), v = line > 90 ? 1 : line > 25 ? (line - 25) / 65 : 0;
              if (open) lit += v;
              alit += Math.max(thin[yi * w2 + xi], thin[Math.round(y + ny * 0.8) * w2 + Math.round(x + nx * 0.8)], thin[Math.round(y - ny * 0.8) * w2 + Math.round(x - nx * 0.8)]) / 255;
            }
          }
          o++; cv[o] = vis; cl[o] = lit; av[o] = avis; al[o] = alit; rl[o] = light; rd[o] = dark;
        }
      }
    }
    const el = lm ? [lm[13], lm[14]] : [], hd = lm ? [[(lm[7][0] + lm[8][0]) / 2, (lm[7][1] + lm[8][1]) / 2]] : [], ft = lm ? [27, 28, 31, 32].map((j) => lm[j]) : [];
    const arms = lm ? [[13, 15], [14, 16]].map(([a, b]) => { const dx = lm[b][0] - lm[a][0], dy = lm[b][1] - lm[a][1], l = Math.hypot(dx, dy) || 1, q = Math.min(1, l / (0.2 * L)) / l; return [dx * q, dy * q]; }) : [[0, 0], [0, 0]];
    const by = (x, y, P, r) => { let m = 0; for (const p of P) { const d2 = ((x - p[0]) ** 2 + (y - p[1]) ** 2) / (r * r); if (d2 < 6) { const v = Math.exp(-d2); if (v > m) m = v; } } return m; };
    const F = new Float32Array(TH * RN * NF), rho = 0.042 * L, LA = new Int16Array(TH * RN), LO = new Float32Array(TH * RN);
    for (let t = 0; t < TH; t++) {
      const th = t * 3 * D2R, c = Math.cos(th), s = Math.sin(th), fa = arms[0][0] * c + arms[0][1] * s, fb = arms[1][0] * c + arms[1][1] * s;
      for (let ri = 0; ri < RN; ri++) {
        const rr = RMIN + ri * RSTEP, r = rr * L, x = hx + c * r, y = hy + s * r, o = (t * RN + ri) * NF; F[o + 24] = Math.max(fa, fb); F[o + 25] = Math.min(fa, fb);
        F[o + 16] = by(x, y, el, 0.08 * L); F[o + 17] = by(x, y, hd, 0.13 * L); F[o + 18] = by(x, y, ft, 0.1 * L);
        const xi = Math.round(x / 2), yi = Math.round(y / 2), inn = xi >= 0 && yi >= 0 && xi < w2 && yi < h2;
        const B = this.box(x, y, rho);
        const outside = !inn || B !== B; F[o + 8] = outside ? 1 : 0; F[o + 6] = !outside && mask[yi * w2 + xi] ? 1 : 0;
        const b0 = outside ? 0 : B; F[o] = b0;
        const B2 = this.box(x, y, 2.3 * rho); F[o + 1] = B2 === B2 ? Math.max(0, (B2 * 5.29 - b0) / 4.29) : 0;
        const P = this.box(x + c * 2.6 * rho, y + s * 2.6 * rho, rho); F[o + 5] = P === P ? P : b0; // at the edge of the picture the club may well go on
        if (!outside) { const T = this.box(x, y, rho, this.is), T2 = this.box(x, y, 2.3 * rho, this.is); F[o + 11] = T; F[o + 12] = T2 === T2 ? Math.max(0, (T2 * 5.29 - T) / 4.29) : 0; F[o + 14] = this.box(x, y, rho, this.ih); F[o + 23] = this.box(x, y, rho, this.ib); }
        // the best line from beside the hands to this place, which may enter the head off its middle
        const q1 = Math.max(0, Math.min(LR, Math.floor((rr - 0.045 - LR0) / LRS) + 1)), q0 = Math.max(0, Math.floor(q1 * 0.62));
        let best = -1, bV = 0, bE = 0, bO = 0, bA = t * 3, besA = -1, besR = -1;
        if (q1 >= 2) for (let b = 0; b < S; b++) for (let e = -1; e <= 1; e++) {
          const ob = (b - LB) * LBS, off = ob + e * 0.035; if (Math.abs(off) > 0.7 * rr) continue;
          const a = ((Math.round((th - Math.asin(off / rr)) / D2R) % LTH) + LTH) % LTH, i0 = (a * S + b) * (LR + 1);
          const w = av[i0 + q1];
          if (w >= 0.25 * q1 && w >= 2) {
            const cov = al[i0 + q1] / w, we = w - av[i0 + q0], en = we >= 1 ? (al[i0 + q1] - al[i0 + q0]) / we : cov, sc = cov + 0.35 * en - 0.05 * Math.abs(b - LB) / LB;
            if (sc > besA) { besA = sc; F[o + 26] = Math.abs(ob) * 10; F[o + 9] = cov; F[o + 10] = en; const qa = Math.min(LR, q1 + 3), qb = Math.min(LR, q1 + 8), wa = av[i0 + qb] - av[i0 + qa]; F[o + 13] = wa >= 1 ? (al[i0 + qb] - al[i0 + qa]) / wa : 0; const qc = Math.max(0, q1 - 5), wc = w - av[i0 + qc]; F[o + 15] = wc >= 1 ? (al[i0 + q1] - al[i0 + qc]) / wc : en; }
            const lt = rl[i0 + q1], dk = rd[i0 + q1], rc = (lt + dk) / w, re = we >= 1 ? (lt + dk - rl[i0 + q0] - rd[i0 + q0]) / we : rc, rs = rc + 0.35 * re - 0.05 * Math.abs(b - LB) / LB;
            if (rs > besR) { besR = rs; F[o + 27] = Math.abs(ob) * 10; F[o + 19] = rc; F[o + 20] = re; F[o + 21] = Math.max(lt, dk) / w; const qa = Math.min(LR, q1 + 3), qb = Math.min(LR, q1 + 8), wa = av[i0 + qb] - av[i0 + qa]; F[o + 22] = wa >= 1 ? (rl[i0 + qb] + rd[i0 + qb] - rl[i0 + qa] - rd[i0 + qa]) / wa : 0; }
          }
          const v = cv[i0 + q1]; if (v < 0.25 * q1 || v < 2) continue;
          const cov = cl[i0 + q1] / v, ve = v - cv[i0 + q0], en = ve >= 1 ? (cl[i0 + q1] - cl[i0 + q0]) / ve : cov, sc = cov + 0.35 * en - 0.05 * Math.abs(b - LB) / LB;
          if (sc > best) { best = sc; bV = v / q1; bE = en; bO = ob; bA = a; F[o + 2] = cov; }
        }
        F[o + 3] = bE; F[o + 4] = best >= 0 ? bV : 0; F[o + 7] = bO; LA[t * RN + ri] = bA; LO[t * RN + ri] = bO;
      }
    }
    return { hands: [hx, hy], L, F, LA, LO };
  }

  /**
   * The shaft itself, exactly: from the best straight line of the grid (a degrees, b club lengths beside the hands) to the middle
   * of what is lit along it, blur and all, between the hands and the head at z. { a, b, q: how much of it is there, 0 to 1 }
   */
  line(hands, L, a, b, z) {
    const { w2, h2, on, thin, mask } = this, hx = hands[0] / 2, hy = hands[1] / 2, l = L / 2; let A = a * D2R, o = b * l, q = 0;
    for (const wide of [0.055, 0.04, 0.03]) {
      const c = Math.cos(A), s = Math.sin(A), ox = hx - s * o, oy = hy + c * o, r0 = 0.2 * l, r1 = (z.x / 2 - ox) * c + (z.y / 2 - oy) * s - 0.065 * l, n = Math.min(60, Math.floor(r1 - r0)); if (r1 - r0 < 0.14 * l || n < 6) break;
      const W = Math.max(2.5, wide * l); let Sw = 0, Sr = 0, Srr = 0, St = 0, Srt = 0, hit = 0;
      for (let i = 0; i < n; i++) {
        const r = r0 + ((i + 0.5) * (r1 - r0)) / n, px = ox + c * r, py = oy + s * r; let m = 0, mt = 0, all = 0, cnt = 0;
        for (let t = -W; t <= W; t += 0.5) {
          const x = Math.round(px - s * t), y = Math.round(py + c * t); if (x < 0 || y < 0 || x >= w2 || y >= h2) continue;
          const j = y * w2 + x, v = (mask[j] ? thin[j] : on[j]) * (1 - (t / W) ** 2); m += v; mt += v * t; all += v > 60 ? 1 : 0; cnt++;
        }
        if (!cnt || m < 160 || all > 0.8 * cnt) continue; // nothing there, or all of it is new: no line to be seen
        const w = Math.min(1, m / 700), tc = mt / m; Sw += w; Sr += w * r; Srr += w * r * r; St += w * tc; Srt += w * r * tc; hit++;
      }
      q = hit / n; if (hit < 5 || q < 0.25) { q = 0; break; }
      const lam = 0.5, D = (Sw + lam) * (Srr + lam * l * l) - Sr * Sr, al = ((Srr + lam * l * l) * St - Sr * Srt) / D, be = ((Sw + lam) * Srt - Sr * St) / D;
      if (Math.abs(be) > 0.12 || Math.abs(al) > 0.09 * l) { q = 0; break; }
      o = (al + o) / Math.hypot(1, be); A += Math.atan(be);
    }
    return { a: A / D2R, b: o / l, q };
  }

  /** the middle of the patch of change nearest (x, y): the head's own centre */
  centre(x, y, L, R = 0.075) {
    const { w2, h2, sm } = this; let cx = x / 2, cy = y / 2, sum = 0, w0 = 0; L /= 2;
    // where all is new (the body behind it, or not in the mask) the patch itself is what is small there
    const near = this.box(x, y, 0.16 * L * 2), ch = near > 0.45 ? sm : this.ch;
    for (let it = 0; it < 6; it++) {
      const r = (it < 2 ? R : 0.062) * L, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w2 - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h2 - 1, Math.ceil(cy + r));
      let sx = 0, sy = 0; sum = 0; w0 = 0;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const dx = i - cx, dy = j - cy, d2 = (dx * dx + dy * dy) / (r * r); if (d2 > 1) continue;
        const w = 1 - d2; w0 += w; const v = ch[j * w2 + i] * w; sum += v; sx += v * dx; sy += v * dy;
      }
      if (!(sum > 0)) return null;
      const mx = sx / sum, my = sy / sum; cx += mx; cy += my; if (mx * mx + my * my < 0.0025) break;
    }
    return { x: 2 * cx + 0.5, y: 2 * cy + 0.5, fill: sum / (w0 * 255) };
  }
}

// ---------- how likely the clubhead is at each place ----------

/**
 * log-probability of the clubhead being at each place of one frame's grid, and of it being nowhere to be seen.
 * behind: filmed from behind (down the line), high: how high the hands are (handsHigh)
 */
export function headEvidence(F, moving = 1, behind = false, high = 0) {
  const n = TH * RN, out = new Float32Array(n), { W, b, v, c, none } = HEAD_NET, NX = W[0].length, x = new Float32Array(62);
  x[17] = moving; x[39] = behind ? 1 : 0; x[40] = high; x[41] = x[39] * high;
  let mx = none;
  for (let i = 0; i < n; i++) {
    const o = i * NF, B = F[o]; if (B < 0.02 && F[o + 11] < 0.02 && !F[o + 8]) { out[i] = none - 12; continue; } // nothing new there: most of the picture, and never the head
    const Bo = F[o + 1], cov = F[o + 2], cE = F[o + 3], cN = F[o + 4], bey = F[o + 5], mk = F[o + 6], q = Math.sqrt(cN);
    x[0] = B; x[1] = Bo; x[2] = cov * q; x[3] = cE * q; x[4] = cN; x[5] = bey; x[6] = B * (1 - mk); x[7] = Math.min(B, cov); x[8] = mk; x[9] = Math.abs(F[o + 7]) * 10; x[10] = B * bey; x[11] = RMIN + (i % RN) * RSTEP; x[12] = cov * cE; x[13] = B * Bo; x[14] = B - bey; x[15] = Math.sqrt(B); x[16] = F[o + 8];
    x[18] = F[o + 9]; x[19] = F[o + 10]; x[20] = mk * x[18] * x[19]; x[21] = mk * B;
    const T = F[o + 11], pa = F[o + 13]; x[22] = T; x[23] = F[o + 12]; x[24] = pa; x[25] = T * x[18]; x[26] = T * x[19]; x[27] = x[18] * (1 - pa); x[28] = Math.sqrt(T);
    const sh = F[o + 14], la = F[o + 15]; x[29] = sh; x[30] = la; x[31] = sh * B; x[32] = la * B; x[33] = la * T; x[34] = F[o + 16]; x[35] = F[o + 17]; x[36] = F[o + 18]; x[37] = F[o + 16] * (1 - x[19]); x[38] = F[o + 18] * sh;
    const R = F[o + 19], Re = F[o + 20], Rp = F[o + 22], O = F[o + 23]; x[42] = R; x[43] = Re; x[44] = F[o + 21]; x[45] = Rp; x[46] = O; x[47] = 4 * O * (1 - O); x[48] = R * T; x[49] = Re * T; x[50] = mk * R; x[51] = O * (1 - T); x[52] = R * (1 - Rp); x[53] = O * R; x[54] = F[o + 24]; x[55] = F[o + 25]; x[56] = F[o + 26]; x[57] = F[o + 27]; x[58] = x[56] * x[18]; x[59] = x[57] * R; x[60] = x[56] * mk; x[61] = x[57] * mk;
    let y = c;
    for (let h = 0; h < W.length; h++) { const w = W[h]; let a = b[h]; for (let j = 0; j < NX; j++) a += w[j] * x[j]; y += v[h] * Math.tanh(a); }
    out[i] = y; if (y > mx) mx = y;
  }
  let sum = Math.exp(none - mx); for (let i = 0; i < n; i++) sum += Math.exp(out[i] - mx);
  const Z = mx + Math.log(sum); for (let i = 0; i < n; i++) out[i] -= Z;
  return { lp: out, none: none - Z };
}

/**
 * Collects the evidence while the clip is read once: push each frame in order with the body model's reading.
 * plate: grey frames spread through the clip, L: the club on screen at address (hands to the middle of the head),
 * fs: frames a real second, S: the golfer's height on screen (read off the legs when not given), seedK: the marked frame.
 */
export class HeadFinder {
  constructor({ W, H, plate, L, S = 0, fs, seedK = 0, view = 'fo' }) {
    this.view = view;
    this.W = W; this.H = H; this.L = L; this.S = S; this.fs = fs; this.seedK = seedK; this.every = Math.max(1, Math.round(fs / 60));
    this.hf = new HeadField(W, H, localRange(scenePlate(plate), W, H, 2));
    this.cap = Math.max(1, Math.round(0.1 * fs)); this.next = 0; this.n = 0;
    this.prep = []; this.lm = []; this.hands = []; this.out = [];
  }

  push(gray, lm) {
    const k = this.n++;
    this.prep[k] = this.hf.prepare(gray); this.lm[k] = lm;
    this.hands[k] = lm ? handsOf(lm) : null;
    while (this.next + this.cap <= k) this.step(this.next++, false);
    const old = this.next - this.cap - 1; if (old >= 0) this.prep[old] = null;
  }

  /** the middle of the clubhead nearest a marked point (which may be its hosel or its edge), from one picture; the point itself when unclear */
  snap(gray, lm, x, y) {
    this.hf.load(this.hf.prepare(gray), null, null, 0, this.L); if (lm) this.hf.body(lm, this.S || golferPx(lm, this.view));
    const z = this.hf.centre(x, y, this.L); return z && z.fill > 0.25 && Math.hypot(z.x - x, z.y - y) < 0.09 * this.L ? [z.x, z.y] : [x, y];
  }

  finish() { while (this.next < this.n) { this.step(this.next++, true); } this.prep.length = 0; return this.out; }

  step(k) {
    const { hf, L, hands, cap, n } = this, h = hands[k];
    if (!h) { this.out[k] = null; return; }
    if (!this.S) { const l = []; for (const f of this.lm) if (f) l.push(golferPx(f, this.view)); this.S = l.sort((a, b) => a - b)[l.length >> 1] || 2.2 * L; }
    // slow motion: sixty pictures a second hold the swing back and the finish, the downswing gets them all
    if (this.every > 1 && (k - this.seedK) % this.every !== 0) {
      const p = hands[k - 1] || h, q = hands[k + 1] || h;
      if ((Math.hypot(q[0] - p[0], q[1] - p[1]) / L) * (this.fs / 2) < 3) { this.out[k] = { hands: h, lp: null, none: 0, cand: [], skip: true }; return; }
    }
    // a moment before and one after: far enough apart that the hands have moved a twentieth of the club
    let d = 1, m = 0, a = -1, b = -1;
    for (; d <= cap; d++) {
      const i = k - d, j = k + d; if (i < 0 || j >= n || !this.prep[i] || !this.prep[j]) break;
      a = i; b = j; const p = hands[i] || h, q = hands[j] || h;
      m = Math.min(Math.hypot(p[0] - h[0], p[1] - h[1]), Math.hypot(q[0] - h[0], q[1] - h[1])) / L; if (m > 0.05) break;
    }
    const w = a >= 0 ? Math.max(0, Math.min(1, (m - 0.008) / 0.015)) : 0;
    hf.load(this.prep[k], a >= 0 ? this.prep[a] : null, b >= 0 ? this.prep[b] : null, w, L);
    hf.body(this.lm[k], this.S);
    const s = hf.score(h, L, this.lm[k]), e = headEvidence(s.F, w, this.view === 'dtl', handsHigh(this.lm[k]));
    // the likeliest places, each moved to the middle of its patch
    const c = [], lp = e.lp, used = new Uint8Array(TH * RN);
    for (let q = 0; q < 8; q++) {
      let bi = -1, bv = -Infinity; for (let i = 0; i < lp.length; i++) if (!used[i] && lp[i] > bv) { bv = lp[i]; bi = i; }
      if (bi < 0 || bv < e.none - 4) break;
      const t = Math.floor(bi / RN), r = RMIN + (bi % RN) * RSTEP, th = t * 3 * D2R, x = h[0] + Math.cos(th) * r * L, y = h[1] + Math.sin(th) * r * L;
      for (let tt = 0; tt < TH; tt++) { const dt = tt * 3 * D2R; for (let rr = 0; rr < RN; rr++) { const R = RMIN + rr * RSTEP; if (Math.hypot(Math.cos(dt) * R - Math.cos(th) * r, Math.sin(dt) * R - Math.sin(th) * r) < 0.1) used[tt * RN + rr] = 1; } }
      const z = hf.centre(x, y, L); if (!z || Math.hypot(z.x - x, z.y - y) > 0.13 * L) continue;
      const ln = c.length < 4 ? hf.line(h, L, s.LA[bi], s.LO[bi], z) : null;
      c.push({ x: z.x, y: z.y, fill: z.fill, lp: bv, a: ln?.q ? ln.a : s.LA[bi], b: ln?.q ? ln.b : s.LO[bi], lq: ln?.q || 0, line: s.F[bi * NF + 2] });
    }
    this.out[k] = { hands: h, lp, none: e.none, cand: c, body: this.view === 'dtl' && this.lm[k] ? outline(this.lm[k], this.S) : null };
  }
}

/** the golfer's height on screen, from hip to ankle as the body model places them (measured on rendered golfers of known height) */
export const golferPx = (f, view = 'fo') => Math.max(Math.hypot(f[23][0] - f[27][0], f[23][1] - f[27][1]), Math.hypot(f[24][0] - f[28][0], f[24][1] - f[28][1])) / (view === 'dtl' ? 0.457 : 0.427);
/** how high the hands are: 0 at the hips, 1 at the shoulders */
export const handsHigh = (f) => { const y = (a, b) => (f[a][1] + f[b][1]) / 2, hip = y(23, 24); return Math.max(-1, Math.min(2, (hip - y(15, 16)) / Math.max(1e-3, hip - y(11, 12)))); };
/** the size the finder works at: the long side at most 960 pixels, both sides even */
export const finderSize = (W, H) => { const r = Math.min(1, 960 / Math.max(W, H)); return { W: 2 * Math.round((W * r) / 2), H: 2 * Math.round((H * r) / 2) }; };
/** The golfer's outline as bars with round ends between the joints: [x, y, dx, dy, radius, how much wider at the other end], radii in shares of the height S */
export function outline(f, S) {
  const mid = (a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2], on = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bars = [], bar = (a, b, r, q) => bars.push([a[0], a[1], b[0] - a[0], b[1] - a[1], r, q - r]);
  const neck = mid(11, 12), ears = mid(7, 8);
  bar(neck, mid(23, 24), 0.09, 0.09); bar(f[11], f[23], 0.055, 0.065); bar(f[12], f[24], 0.055, 0.065); bar(f[11], f[12], 0.05, 0.05); bar(f[23], f[24], 0.075, 0.075);
  bar(ears, neck, 0.045, 0.05); bar(ears, on(ears, f[0], 1.15), 0.066, 0.05); // the back of the head, and the brim of a cap
  for (const [hip, knee, ankle, toe] of [[23, 25, 27, 31], [24, 26, 28, 32]]) { bar(f[hip], f[knee], 0.065, 0.045); bar(f[knee], f[ankle], 0.045, 0.03); bar(f[ankle], f[toe], 0.03, 0.025); }
  for (const [sh, el, wr] of [[11, 13, 15], [12, 14, 16]]) { bar(f[sh], f[el], 0.045, 0.036); bar(f[el], on(f[el], f[wr], 0.8), 0.036, 0.026); }
  return { S, bars };
}
/** how far outside it a point lies, in shares of the golfer's height; less than 0 on the golfer */
export function beside({ S, bars }, x, y) {
  let m = Infinity;
  for (const [ax, ay, dx, dy, r, q] of bars) { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + dx * t - x, ay + dy * t - y) / S - r - q * t; if (d < m) m = d; }
  return m;
}
export const handsOf = (f) => { const a = f[15], b = f[16], wa = Math.max(0.05, a[3] ?? 1), wb = Math.max(0.05, b[3] ?? 1); return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)]; };

// ---------- the path through the whole swing ----------

const PLACES = 6; // log of how many places the head could be in
const NS = 1600, DEAD = 4; // the sphere's points are 5 degrees apart: a step to the next one is free
let SPH = null;
function sphere() {
  if (SPH) return SPH;
  const P = [], g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < NS; i++) { const z = 1 - (2 * (i + 0.5)) / NS, r = Math.sqrt(1 - z * z); P.push([r * Math.cos(g * i), r * Math.sin(g * i), z]); }
  // neighbours within 75 degrees, nearest first, and a lookup from any direction to its nearest point
  const nb = P.map((p) => { const l = []; for (let j = 0; j < NS; j++) { const d = p[0] * P[j][0] + p[1] * P[j][1] + p[2] * P[j][2]; if (d > 0.26) l.push([j, Math.acos(Math.min(1, d)) / D2R]); } l.sort((a, b) => a[1] - b[1]); return { j: Int16Array.from(l, (x) => x[0]), a: Float32Array.from(l, (x) => x[1]) }; });
  const GA = 72, GZ = 36, look = new Int16Array(GA * GZ);
  for (let z = 0; z < GZ; z++) for (let a = 0; a < GA; a++) { const Z = -1 + (2 * (z + 0.5)) / GZ, R = Math.sqrt(1 - Z * Z), A = ((a + 0.5) / GA) * 2 * Math.PI, x = R * Math.cos(A), y = R * Math.sin(A); let bi = 0, bv = -2; for (let i = 0; i < NS; i++) { const d = x * P[i][0] + y * P[i][1] + Z * P[i][2]; if (d > bv) { bv = d; bi = i; } } look[z * GA + a] = bi; }
  const near = (d) => { const z = Math.max(0, Math.min(GZ - 1, Math.floor(((d[2] + 1) / 2) * GZ))), a = Math.floor(((Math.atan2(d[1], d[0]) / (2 * Math.PI) + 1) % 1) * GA) % GA; let i = look[z * GA + a], best = d[0] * P[i][0] + d[1] * P[i][1] + d[2] * P[i][2]; for (let it = 0; it < 4; it++) { let moved = false; const l = nb[i].j; for (let q = 1; q < 9; q++) { const j = l[q], v = d[0] * P[j][0] + d[1] * P[j][1] + d[2] * P[j][2]; if (v > best) { best = v; i = j; moved = true; } } if (!moved) break; } return i; };
  return (SPH = { P, nb, near });
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotAbout = (v, n, t) => { const c = Math.cos(t), s = Math.sin(t), d = dot3(n, v), x = crs(n, v); return [v[0] * c + x[0] * s + n[0] * d * (1 - c), v[1] * c + x[1] * s + n[1] * d * (1 - c), v[2] * c + x[2] * s + n[2] * d * (1 - c)]; };
const slerp3 = (a, b, u) => { const d = Math.max(-1, Math.min(1, dot3(a, b))), w = Math.acos(d); if (w < 1e-4) return a.slice(); const s = Math.sin(w) || 1e-6, p = Math.sin((1 - u) * w) / s, q = Math.sin(u * w) / s; return nrm([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]); };

// which way the club points (hands to head) at each position: toward the target, toward the ball, up. Only a loose guide, the
// same for everyone: it says which way round the club goes, not where it is
const GUIDE = [['P1', null], ['P2', [-1, 0.05, -0.05]], ['P3', [-0.35, -0.4, 0.85]], ['P4', [0.8, -0.2, 0.55]], ['P5', [-0.35, -0.45, 0.82]], ['P6', [-1, -0.05, 0]], ['P7', null], ['P8', [1, 0, 0]], ['P9', [0.45, -0.35, 0.82]], ['WRAP', [-0.88, 0.15, -0.35]], ['P10', [-0.88, 0.15, -0.35]]];

// The arms say more than the calendar: the club against the lead forearm, seen in the plane of the swing, goes the same way round in
// nearly every swing. In front of it at address, folded back by the wrists to the top, let out again on the way down, passing the arm
// at the ball. [position and part of the way to the next, degrees ahead of the forearm, degrees out of the plane]
const FOLD = [[1, 21, -4], [1.5, 18, -4], [2, -12, 5], [2.5, -39, 13], [3, -63, 14], [3.5, -74, 13], [4, -74, 12], [4.5, -76, 16], [5, -69, 18], [5.5, -49, 12], [6, -16, -4], [6.5, 5, -14], [7, 27, -19], [7.5, 53, -4], [8, 60, 6], [8.5, 60, 11], [9, 60, 15]];
const PLANE = 52 * D2R, PX = [1, 0, 0], PY = [0, -Math.cos(PLANE), Math.sin(PLANE)], PN = [0, Math.sin(PLANE), Math.cos(PLANE)];
/** the way the club should point in each frame going by the lead forearm, up to P9; null where it cannot be told */
function foldGuide(fore, P, fs, n) {
  const at = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => P[`P${i}`]); if (!fore || at.some((v, i) => !isNum(v) || (i && v <= at[i - 1]))) return null;
  // the forearm's angle in the plane, without its jitter
  let last = null; const raw = fore.map((F) => { if (!F) return NaN; const x = dot3(F, PX), y = dot3(F, PY); if (Math.hypot(x, y) < 0.25) return NaN; let a = Math.atan2(y, x) / D2R; if (last !== null) a += 360 * Math.round((last - a) / 360); return (last = a); });
  const w = Math.max(1, Math.round(0.025 * fs)), out = new Array(n).fill(null);
  for (let k = Math.max(0, Math.ceil(at[0])); k < n && k <= at[8]; k++) {
    let s = 0, m = 0; for (let j = -w; j <= w; j++) { const v = raw[k + j], q = w + 1 - Math.abs(j); if (isNum(v)) { s += v * q; m += q; } } if (!m) continue;
    let i = 0; while (i < 7 && k >= at[i + 1]) i++;
    const ph = i + 1 + (k - at[i]) / (at[i + 1] - at[i]); let j = 0; while (j < FOLD.length - 2 && ph >= FOLD[j + 1][0]) j++;
    const A = FOLD[j], B = FOLD[j + 1], u = Math.max(0, Math.min(1, (ph - A[0]) / (B[0] - A[0]))), a = (s / m + A[1] + (B[1] - A[1]) * u) * D2R, e = (A[2] + (B[2] - A[2]) * u) * D2R, c = Math.cos(e);
    out[k] = [0, 1, 2].map((q) => c * (Math.cos(a) * PX[q] + Math.sin(a) * PY[q]) + Math.sin(e) * PN[q]);
  }
  return out;
}

const TOP = [0.35, 0.7]; // the top, filmed from behind: from this part of the way from P3 to P4, to this part of the way from P4 to P5
const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
const SURE_HEAD = 0.9, ONCE = 0.05; // from here on the network is sure of a head; for how long, in seconds, a place named on end counts in full
/**
 * What is named in one and the same place look after look, and never for sure, is one witness, not a dozen: at the top nothing moves, so what is taken for the head in one picture (a golfer in the
 * background, a cap, the glove) is taken for it in all of them. What can be followed from there, look after look, to where the network was sure is the head: held over the shoulder in the finish it hardly
 * moves either, and is seen ever less well.
 * @param E the looks, looks: their frames, i0: which of them this is, c: the place named in it, L: the club on screen, fs: frames a second  @returns how much this look says, 0 to 1
 */
export function oneWitness(E, looks, i0, c, L, fs) {
  if (c.p >= 0.8) return 1; const k = looks[i0]; let T = 0;
  for (const st of [-1, 1]) {
    let e = k, at = c, when = k; for (let i = i0 + st, miss = 0; i >= 0 && i < looks.length && miss < 2; i += st) {
      const near = Math.max(0.03, (1.5 * Math.abs(looks[i] - when)) / fs) * L, q = E[looks[i]].cand.find((q) => Math.hypot(q.x - at.x, q.y - at.y) < near); if (!q) { miss++; continue; }
      if (q.p >= SURE_HEAD) return 1; at = q; when = looks[i]; miss = 0; if (Math.hypot(q.x - c.x, q.y - c.y) < 0.03 * L) e = looks[i];
    }
    T += Math.abs(e - k) / fs;
  }
  return 1 - (1 - Math.min(1, ONCE / Math.max(T, 1e-6))) * (1 - ramp(c.p, 0.6, 0.8));
}

const NEAR = 0.06; // how near the edge of the picture, in clubs, a shaft counts as running out of it
/**
 * What flies off after the hit, filmed from behind: the ball, or a piece of turf. Away from the phone it goes on one straight line of the picture, from where the ball lay, ever slower: a way s after a
 * time t, 1 / s = 1 / D + tau / (D t). The clubhead goes the faster the further it is round. And the network is not that sure of it
 * all the way, as it is of a head. No shaft leads to it (led: how surely one does; 31 December, 200 such places in 27 films: 9 had one, all of them the club). Each place named on such a line in three looks or more, one after the other -> how surely it is that,
 * 0 to 1: not in the first twentieth of a second, when head, ball and turf are still together
 */
export function flying(E, o) {
  const out = new Map(), { fs, mark, kImp: k0 } = o; if (o.view !== 'dtl' || !mark || !isNum(k0) || !(k0 > (o.seedK || 0))) return out;
  const S = 1.78 * o.s, k1 = Math.min(E.length - 1, ((o.Px || o.P).P9 ?? k0) + 0.03 * fs), Q = []; let n = 0; for (let k = Math.ceil(k0); k <= k1; k++) if (E[k]?.eye && !E[k].skip) { for (const c of E[k].cand) if (c.p > 0.05 && c.p < 0.96) Q.push({ c, k, n, x: c.x, y: c.y }); n++; }
  for (let round = 0; round < 4; round++) {
    let best = null; const free = Q.filter((q) => !out.has(q.c));
    for (let late = -0.5; late <= 1; late += 0.25) for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      const a = free[i], b = free[j], T = (q) => (q.k - k0 + late) / fs, ta = T(a), tb = T(b), d = Math.hypot(b.x - a.x, b.y - a.y); if (tb - ta > 0.2) break; if (a.k === b.k || d < 0.04 * S || !(ta > 0)) continue;
      const u = [(b.x - a.x) / d, (b.y - a.y) / d], along = (q) => (q.x - mark[0]) * u[0] + (q.y - mark[1]) * u[1], sa = along(a), sb = along(b); if (u[1] > -0.6 || sa < 0.03 * S || Math.abs((mark[0] - a.x) * u[1] - (mark[1] - a.y) * u[0]) > 0.08 * S) continue;
      const B = (1 / sa - 1 / sb) / (1 / ta - 1 / tb), A = 1 / sb - B / tb; if (!(A > 0.4 / S) || !(B > 0.02 * A) || B > 0.25 * A) continue;
      let run = [], L = []; for (const q of free) { // (looks one after the other, the likeliest of each)
        const t = T(q); if (!(t > 0) || Math.abs((q.x - a.x) * u[1] - (q.y - a.y) * u[0]) > 0.015 * S || Math.abs(along(q) - 1 / (A + B / t)) > 0.02 * S) continue;
        const l = run[run.length - 1]; if (l?.n === q.n) { if (q.c.p > l.c.p) run[run.length - 1] = q; } else { if (l && q.n - l.n > 2 && (q.k - l.k) / fs > 0.035) run = []; run.push(q); } if (run.length > L.length || (run.length === L.length && run[0] === L[0])) L = run.slice();
      }
      if (L.length < 3 || (L[L.length - 1].k - L[0].k) / fs < 0.045 || along(L[L.length - 1]) - along(L[0]) < 0.12 * S) continue; const v = L.reduce((x, q) => x + Math.min(1, q.c.p + 0.2) - 0.5 * ((along(q) - 1 / (A + B / T(q))) / (0.02 * S)) ** 2, 0); if (!best || v > best.v) best = { v, L, late };
    }
    if (!best) break; const p = best.L.reduce((x, q) => x + q.c.p, 0) / best.L.length; for (const q of best.L) out.set(q.c, q.c.led > 0.6 ? 0 : (1 - ramp(p, 0.78, 0.88)) * (1 - ramp(q.c.p, 0.94, 0.96)) * ramp((q.k - k0 + best.late) / fs, 0.045, 0.06));
  }
  return out;
}

/**
 * Just after the hit, filmed from behind, a piece of turf or the ball beside the clubhead is named as surely as the head is, and is not on the shaft: the middle of a head lies 6 cm beside the line of it at the
 * most. (Below the hands: turf is not up in the air yet. 31 December, 24 such places in 17 real films looked at close by: 22 of them turf or the ball, the head itself nearly always named second and on the shaft.)
 * @param e the look, S: the golfer's height on screen  @returns { of: per place named how surely it is off the shaft, 0 to 1, rays: the shaft }, or null where none is seen
 */
export function offShaft(e, S) {
  const s = e.shaft?.find((s) => !s.out && s.q >= 0.6), l = s ? Math.hypot(s.neck[0] - s.grip[0], s.neck[1] - s.grip[1]) : 0, r = e.rays?.find((r) => r.p >= 0.9) || (l > 0.2 * S ? { from: s.grip, u: [(s.neck[0] - s.grip[0]) / l, (s.neck[1] - s.grip[1]) / l], to: 0.8 * l, q: s.q, p: 0.97 } : null);
  return r && { of: e.cand.map((c) => {
    const x = c.x - r.from[0], y = c.y - r.from[1], off = Math.abs(x * r.u[1] - y * r.u[0]); // (a line that points somewhere else altogether is not the shaft: someone's drawing on the film)
    return y > 0 && x * r.u[0] + y * r.u[1] > 2.2 * off ? ramp(off / S, 0.038, 0.044) : 0;
  }), rays: e.rays?.length ? e.rays : [r] };
}

/**
 * What the network names, without what cannot be the clubhead. Filmed from behind, the club at the top points away from the lens: its head is further off
 * than the golfer, who hides it, and what looks like one on the golfer is a sleeve, an elbow, the glove or the brim of a cap (39 made swings: named there by less than 0.75,
 * 1 in 10 was the clubhead, 9 in 10 when named beside the golfer with as much). And where the picture is what it is without the golfer, something in the
 * background was taken for it (1 in 7 was the clubhead). Being plain to see outweighs both. (Where the shaft runs out of the picture the network names the
 * place it leaves by, cutOff: no head is to be seen there.)
 */
function credible(E, o) {
  const P = o.Px || o.P, a = P.P3 + TOP[0] * (P.P4 - P.P3), b = P.P4 + TOP[1] * (P.P5 - P.P4); if (!E.some((e) => e?.eye) || !isNum(a) || !isNum(b)) return E; const off = flying(E, o);
  return E.map((e, k) => {
    if (!e?.eye || !(k >= P.P2 && k <= P.P9)) return e; const aside = o.view === 'dtl' && isNum(o.kImp) && k > o.kImp && k <= o.kImp + 0.12 * o.fs ? offShaft(e, 1.78 * o.s) : null, top = o.view === 'dtl' && e.body && k >= a && k <= b, cand = e.cand.map((c, i) => {
      const on = top ? 1 - Math.min(ramp(beside(e.body, c.x, c.y), 0, 0.02), e.hands ? ramp(Math.hypot(c.x - e.hands[0], c.y - e.hands[1]) / (1.78 * o.s), 0.045, 0.07) : 1) : 0, bare = isNum(c.bare) && !(o.mark && Math.hypot(c.x - o.mark[0], c.y - o.mark[1]) < 0.15 * o.L) && !(o.edge && o.edge(k, c.x, c.y) <= NEAR * o.L) ? 1 - (k >= a && k <= b ? ramp(c.bare, 8, 12) : ramp(c.bare, 3, 6)) : 0;
      // before the hit, round about the ball: where nothing lies that was not there while the club was up in the air, that is the ball itself or a mark in the grass, not the head
      const old = isNum(c.news) && isNum(o.kImp) && k < o.kImp && k >= P.P5 && o.mark && Math.hypot(c.x - o.mark[0], c.y - o.mark[1]) < 0.3 * o.L ? 1 - ramp(c.news, 6, 9) : 0;
      return { ...c, p: c.p * (1 - on * (1 - 0.5 * ramp(c.p, 0.9, 0.98))) * (1 - bare * (1 - ramp(c.p, 0.5, 0.75))) * (1 - old * (1 - ramp(c.p, 0.9, 0.97))) * (1 - (off.get(c) || 0)) * (1 - 0.98 * (aside?.of[i] || 0)) };
    }); return { ...e, ...(aside?.of.some((v) => v > 0.5) ? { rays: aside.rays } : null), cand: cand.filter((c) => c.p > 0.01).sort((x, y) => y.p - x.p) };
  });
}

/**
 * The clubhead through the swing. How long the club is, is read off the mark at first; if the whole swing fits a club a little
 * longer or shorter clearly better, it is that long (face on the marked club points at the lens, so its length is hard to tell).
 * o.Lm: its length in metres, when that is known from an earlier round.
 */
export function headPath(E, o) {
  E = credible(E, o); let r = pathFor(E, o, 1); if (isNum(o.Lm)) return r;
  for (const step of [1.08, 1 / 1.08]) { let moved = false; for (let mul = step; mul > 0.75 && mul < 1.4; mul *= step) { const z = pathFor(E, o, mul); if (z.cost > r.cost - 20) break; r = z; moved = true; } if (moved) break; }
  return r;
}

/**
 * When the clubhead is back where it lay at address, in frames with a fraction. At 30 a second it comes round by a third of a circle between
 * two pictures, and the ball is hit somewhere in there: on the way from one to the next the hands slide and the club turns about them.
 * (2026-12-25, 72 real clips judged by eye: 0.57 -> 0.27 of a frame off on average.)
 * @param R from headPath, o: as given to it, from, to: the frames between which, extra(x): what else speaks against that moment
 */
export function meetsBall(R, o, from, to, extra = null) {
  const { path, hands: H } = R, n = path.length, L = o.L, fo = o.view === 'fo', a = path[o.seedK]; if (!a) return null;
  const flat = (d) => [(fo ? d[0] : d[1]) * o.dir, -d[2]], deep = (d) => (fo ? d[1] : d[0]), lean = fo ? 0 : 0.05; // down the line the shaft leans to the target at the hit, away from the lens
  const off = (k) => { const p = path[k], f = flat(p.d); return [(p.x - H[k][0]) / L - f[0], (p.y - H[k][1]) / L - f[1]]; }; let at = null, least = Infinity;
  for (let x = Math.max(0, from); x <= Math.min(n - 1, to) + 1e-6; x += 0.05) {
    const i = Math.min(n - 1, Math.floor(x + 1e-9)), j = Math.min(n - 1, i + 1), u = x - i; if (!path[i] || !path[j]) continue;
    const d = slerp3(path[i].d, path[j].d, u), f = flat(d), p = off(i), q = off(j), e = [0, 1].map((c) => (H[i][c] * (1 - u) + H[j][c] * u - (c ? a.y : a.x)) / L + f[c] + p[c] * (1 - u) + q[c] * u);
    const v = Math.hypot(e[0], e[1], 0.1 * (deep(d) - deep(a.d) + lean)) + (extra ? extra(x) : 0); if (v < least) { least = v; at = x; }
  }
  return at === null ? null : { x: at, off: least };
}

/**
 * A shaft that runs out of the picture, or null: the network then has the head about where it leaves, half sure of it and the rest spread over
 * places further out. (Of 233 such frames judged by eye, a head that is there at the edge has 0.83 and up, one that is not 0.7 at the most.)
 * How sure of that: as much as it finds likely out there, that way. What it finds likely nowhere in particular says no such thing: that is a club it does not see, as when
 * it points at the phone and is lost in front of the hands (30 December: with an eighth at the edge and the rest anywhere, the club was drawn swinging out of the picture).
 * And little of it says nothing: of 51 heads that were off the picture 50 had 0.31 and up, half of them 0.88.
 * e: what it named, h: the hands, edge(x, y): how far inside the picture @returns { x, y: where the line leaves, u: which way it goes, p: how sure, of: the places meant, head: how sure that
 *   it is no such thing, but the head itself that is seen there, at the edge }
 */
function cutOff(e, h, L, edge) {
  const c = e.cand[0]; if (!c) return null; const near = NEAR * L, l = Math.hypot(c.x - h[0], c.y - h[1]), in0 = edge(c.x, c.y); if (in0 > near || l < 0.2 * L) return null;
  const sure = in0 < -0.4 * near ? 1 : Math.max(0, Math.min(1, (0.84 - c.p) / 0.1)), u = [(c.x - h[0]) / l, (c.y - h[1]) / l]; if (!(sure > 0) || edge(c.x + 2.5 * near * u[0], c.y + 2.5 * near * u[1]) > 0) return null;
  const of = e.cand.filter((p) => edge(p.x, p.y) <= near), s = Math.round(Math.atan2(u[1], u[0]) / D2R / 10) + 36; let all = of.reduce((a, p) => a + p.p, 0); if (e.out) for (let i = -3; i < 3; i++) all += e.out[(s + i) % 36]; // (30 degrees to each side)
  const p = Math.min(0.99, sure * all); return { x: c.x, y: c.y, u, p: p * ramp(p, 0.28, 0.35), of, head: 1 - sure };
}

// how long at the least a swing takes from each position to the next, in seconds
const LEAST = { P2: 0.15, P3: 0.08, P4: 0.08, P5: 0.08, P6: 0.025, P7: 0.02, P8: 0.025, P9: 0.035, P10: 0.25 };
/** The positions with that much time between them: at 30 a second P7, P8 and P9 can fall on one and the same picture, and no club gets from one to the next in no time. The hit stays */
function apart(P, fs) {
  const o = { ...P }, N = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']; if (N.some((p) => !isNum(o[p]))) return o;
  for (let i = 7; i < 10; i++) o[N[i]] = Math.max(o[N[i]], o[N[i - 1]] + LEAST[N[i]] * fs);
  for (let i = 5; i > 0; i--) o[N[i]] = Math.min(o[N[i]], o[N[i + 1]] - LEAST[N[i + 1]] * fs); return o;
}

/** the middle value of the places round each frame, w to each side: the hands without the jitter of the body model */
const calm = (P, w) => P.map((_, k) => { const a = P.slice(Math.max(0, k - w), k + w + 1), m = (i) => a.map((p) => p[i]).sort((x, y) => x - y)[a.length >> 1]; return [m(0), m(1)]; });

/**
 * Between two looks that saw the head well: which of the places named in the looks between them it went by. A club has weight: it does not turn round in a hundredth of a second. So a place counts
 * for what speaks for it, less what it takes to get there and away again: how hard the head is pushed, against how hard it is by going round at the speed it has. (Its way in the picture, not about
 * the hands, whose reading jitters: 0.024 clubs off in the middle over a tenth of a second instead of 0.040, in 197 stretches of real swings in which it was plain to see.)
 * @param a, b { t, o: [x, y] in the picture, v: its speed there or null }, N: per look between them { t, k, c: [{ o, w: what speaks for it, at, was: the path so far goes by it }] }, least: how fast
 *   it goes there at the least; in clubs and seconds. The places the path so far goes by stay unless others are worth 10 more than they are
 * @returns { by: the places gone by [{ t, k, o, at }], at(t): where it is }
 */
function through(a, b, N, least = 0) {
  const T = b.t - a.t, chord = [(b.o[0] - a.o[0]) / T, (b.o[1] - a.o[1]) / T], va = a.v || chord, vb = b.v || chord, D = 0.035, len = (v) => Math.hypot(v[0], v[1]);
  const P = [{ t: a.t - D, o: [a.o[0] - D * va[0], a.o[1] - D * va[1]], w: 0 }, { t: a.t, o: a.o, w: 0 }]; for (const n of N) for (const c of n.c) P.push({ t: n.t, k: n.k, o: c.o, w: c.w, at: c.at, was: c.was });
  P.push({ t: b.t, o: b.o, w: 0 }, { t: b.t + D, o: [b.o[0] + D * vb[0], b.o[1] + D * vb[1]], w: 0 }); const m = P.length, end = m - 2;
  const fast = Math.max(len(va), len(vb), len(chord), least), hard = 60 + 1.5 * fast * fast, noise = 0.015 + 0.001 * fast;
  const push = (p, q, r) => { const s = q.t - p.t, u = r.t - q.t, h = (s + u) / 2, x = ((r.o[0] - q.o[0]) / u - (q.o[0] - p.o[0]) / s) / h, y = ((r.o[1] - q.o[1]) / u - (q.o[1] - p.o[1]) / s) / h, n = (noise * Math.hypot(1 / s, 1 / u, 1 / s + 1 / u)) / h; return Math.min(12, (0.5 * (x * x + y * y)) / (hard * hard + n * n)); };
  const worth = (W) => { let v = 0; for (let i = 1; i < W.length - 1; i++) v += (W[i].w || 0) - push(W[i - 1], W[i], W[i + 1]); return v; }, whole = (by) => [P[0], P[1], ...by, P[end], P[end + 1]];
  // the best way to each place by each place before it
  const S = Array.from({ length: m }, () => new Map()), from = Array.from({ length: m }, () => new Map()); S[1].set(0, 0);
  const near = (i, j) => i === 1 || j === end || P[j].t - P[i].t <= 0.1; // (a longer stretch of nothing in between: straight from the one end or to the other)
  for (let r = 2; r <= end; r++) for (let q = 1; q < r; q++) {
    if (!(P[r].t > P[q].t) || !near(q, r)) continue; let v = -Infinity, by = -1; for (const [p, s] of S[q]) { const c = s - push(P[p], P[q], P[r]); if (c > v) { v = c; by = p; } } if (by >= 0) { S[r].set(q, v + P[r].w); from[r].set(q, by); }
  }
  let v = -Infinity, q = -1; for (const [p, s] of S[end]) { const c = s - push(P[p], P[end], P[end + 1]); if (c > v) { v = c; q = p; } } if (q < 0) return null;
  let by = []; for (let r = end; r > 1; ) { const p = from[r].get(q); if (r < end) by.unshift(P[r]); r = q; q = p; }
  const was = P.filter((n) => n.was); if (!(worth(whole(by)) > worth(whole(was)) + 10)) by = was;
  const W = whole(by), tan = W.map((n, i) => { if (i === 1) return va; if (i === W.length - 2) return vb; const l = W[i - 1], r = W[i + 1]; if (!l || !r) return va; const s = n.t - l.t, u = r.t - n.t; return [0, 1].map((c) => ((n.o[c] - l.o[c]) / s) * (u / (s + u)) + ((r.o[c] - n.o[c]) / u) * (s / (s + u))); });
  return { by, at: (t) => { let i = 1; while (i < W.length - 3 && W[i + 1].t <= t) i++; const p = W[i], r = W[i + 1], h = r.t - p.t, u = (t - p.t) / h, u2 = u * u, u3 = u2 * u; return [0, 1].map((c) => (2 * u3 - 3 * u2 + 1) * p.o[c] + (u3 - 2 * u2 + u) * h * tan[i][c] + (3 * u2 - 2 * u3) * r.o[c] + (u3 - u2) * h * tan[i + 1][c]); } };
}

/**
 * Out and back again within a look or two, harder than a club can be pushed: a sign on the film, a flare in the lens or an arm was named for the head there. What the looks before and after have it at
 * counts for as much, or nearly, and without that place it goes evenly from the one to the other. (1 January: in the real films that takes out 31 places, all looked at by eye: what goes by them was nearer
 * the club in 12, on the same line of the shaft in 15, and could not be told in 4. With less asked of the looks on both sides, or from a smaller push on, the two were as often right.) A head that is plain
 * to see stays, and so does one on its own shaft
 * @param N the looks { k, x, y: the head, hx, hy: the hands (in clubs, in the picture), p: how surely the head was named there, line: how surely its shaft was seen that way, own: how much of a shaft there is between it and the hands }, fs: frames a second
 * @returns [{ a, b: the looks it goes from and to, at: where it goes by in between [[x, y]] }]
 */
export function leaps(N, fs) {
  const Q = N.map((n) => ({ ...n })), out = [], sure = (n) => Math.max(n.p, n.line), speed = (a, b) => { const t = (b.k - a.k) / fs; return [(b.x - a.x) / t, (b.y - a.y) / t]; };
  const push = (a, b, c, hard) => { const s = (b.k - a.k) / fs, u = (c.k - b.k) / fs, h = (s + u) / 2, v = speed(a, b), w = speed(b, c), n = (0.02 * Math.hypot(1 / s, 1 / u, 1 / s + 1 / u)) / h; return Math.hypot(w[0] - v[0], w[1] - v[1]) / h / Math.hypot(hard, n); };
  for (const m of [1, 2]) for (let i = 2; i + m + 1 < Q.length; i++) {
    const z = Q[i - 2], A = Q[i - 1], mid = Q.slice(i, i + m), B = Q[i + m], y = Q[i + m + 1], v = Math.max(...mid.map((n) => n.p)); if (B.k - A.k > Math.max(m + 1, 0.1 * fs) || v >= 0.9 || Math.min(sure(A), sure(B)) < Math.max(0.1, 0.85 * v)) continue;
    const fast = Math.max(...[[z, A], [A, B], [B, y]].map(([a, b]) => Math.hypot(...speed(a, b)))), hard = 60 + 1.5 * fast * fast, all = [z, A, ...mid, B, y]; let most = 0; for (let j = 1; j < all.length - 1; j++) most = Math.max(most, push(all[j - 1], all[j], all[j + 1], hard));
    const without = Math.max(push(z, A, B, hard), push(A, B, y, hard)); if (!(most > LEAP.hard && without < LEAP.even && without < 0.35 * most)) continue;
    const T = B.k - A.k, slope = (a, b, c) => { const s = b.k - a.k, u = c.k - b.k; return ['x', 'y'].map((q) => ((b[q] - a[q]) / s) * (u / (s + u)) + ((c[q] - b[q]) / u) * (s / (s + u))); }, va = slope(z, A, B), vb = slope(A, B, y);
    const at = mid.map((n) => { const u = (n.k - A.k) / T, u2 = u * u, u3 = u2 * u; return ['x', 'y'].map((q, c) => (2 * u3 - 3 * u2 + 1) * A[q] + (u3 - 2 * u2 + u) * T * va[c] + (3 * u2 - 2 * u3) * B[q] + (u3 - u2) * T * vb[c]); });
    if (Math.max(...mid.map((n, j) => Math.hypot(at[j][0] - n.x, at[j][1] - n.y))) < LEAP.far) continue;
    if (mid.some((n, j) => { if (n.p >= 0.6 && n.own >= 0.5 && Math.hypot(n.x - n.hx, n.y - n.hy) < Math.hypot(at[j][0] - n.hx, at[j][1] - n.hy) + 0.06) return true; if (n.line < 0.5) return false; const d = Math.atan2(n.y - n.hy, n.x - n.hx) - Math.atan2(at[j][1] - n.hy, at[j][0] - n.hx); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.2; })) continue; // (it is at the end of a shaft in plain sight, and not further out than that, as the ball is; or its shaft is seen there)
    mid.forEach((n, j) => { [n.x, n.y] = at[j]; n.p = n.line = 0; }); out.push({ a: i - 1, b: i + m, at }); i += m;
  }
  return out;
}
const LEAP = { hard: 4.5, even: 2, far: 0.08 }; // how many times harder than it goes round anyway, how hard it may be without that place, and how far it has to be from where it goes by, in clubs

/**
 * The likeliest path for one length of club.
 * @param E per frame { hands, lp, none, cand } or null (HeadFinder)
 * @param o { own: whether the golfer put the mark there, view, dir: +1 when the target (face on) or the ball (down the line) is to the right on screen, W, H, L,
 *   s: pixels a metre at the golfer, fs, seedK, mark: [x, y] of the head in the marked frame, kImp, P: position -> frame, club, pin,
 *   handDepth: per frame, how much nearer the lens than the feet the hands are, fore: per frame, which way the lead forearm points,
 *   edge(k, x, y): how far inside the picture as filmed a place lies in frame k, less than 0 when it is off it }
 * @returns { path: per frame { x, y, d: direction hands -> head (golf frame), seen, conf, a, b, cut: only the line it lies on was seen, the head is off the picture, way: between two clear looks, on
 *   the way it can only have gone }, kHit: the frame it goes by the ball }
 */
function pathFor(E, o, longer) {
  const n = E.length, { P: S, nb, near } = sphere(), { W, H, L, fs, view } = o, fo = view === 'fo', eye = E.some((e) => e?.eye);
  const hands = E.map((e) => (e ? e.hands : null)); for (let k = 0, l = hands.find(Boolean); k < n; k++) l = hands[k] = hands[k] || l;
  // the camera: how much bigger things look a club length nearer the lens
  const cx = W / 2, cy = H / 2, f = Math.max(W, H), Dc = f / o.s; // metres
  const lie = (clubSpec(o.club, 'swing').lie - 7) * D2R, d0 = [0, Math.cos(lie), -Math.sin(lie)];
  // how much nearer the lens than the feet the hands are: known from the body when it was solved, else about this much
  const depth = (k) => { const v = o.handDepth?.[k]; return isNum(v) ? Math.max(-1.2, Math.min(1.2, v)) : fo ? 0.2 : 0; };
  const proj = (h, d, Lm, yH) => {
    const q0 = Dc / (Dc - yH), dep = fo ? d[1] : -d[0], q1 = Dc / (Dc - yH - Lm * dep), side = (fo ? d[0] : d[1]) * o.dir;
    return [cx + ((h[0] - cx) / q0 + side * Lm * o.s) * q1, cy + ((h[1] - cy) / q0 - d[2] * Lm * o.s) * q1];
  };
  // the club's true length: what makes its marked length on screen
  let Lm = L / o.s; if (isNum(o.Lm)) Lm = o.Lm; else for (let it = 0; it < 25; it++) { const p = proj(hands[o.seedK], d0, Lm, depth(o.seedK)), r = Math.hypot(p[0] - hands[o.seedK][0], p[1] - hands[o.seedK][1]); Lm *= Math.max(0.8, Math.min(1.25, L / (r || 1))); }
  Lm *= longer;
  // the direction at the mark: across the picture as marked, the rest from the lie
  const h0 = hands[o.seedK], mk = o.mark || proj(h0, d0, Lm, depth(o.seedK)), sure = o.mark ? o.sure ?? 1 : 0; let dA = d0, bA = Infinity;
  if (o.mark) for (let i = 0; i < NS; i++) { const p = proj(h0, S[i], Lm, depth(o.seedK)), e = Math.hypot(p[0] - mk[0], p[1] - mk[1]) / L + 0.15 * Math.acos(Math.min(1, dot3(S[i], d0))); if (e < bA) { bA = e; dA = S[i]; } }
  const at0 = eye ? apart(o.Px || o.P, fs) : { ...o.P }; if (isNum(at0.P9) && isNum(at0.P10)) at0.WRAP = at0.P9 + 0.6 * (at0.P10 - at0.P9); // it is round the back well before the golfer stands still
  const keys = GUIDE.filter(([p]) => isNum(at0[p])).map(([p, v]) => [at0[p], nrm(v || dA)]).sort((a, b) => a[0] - b[0]);
  const loose = (k) => { if (!keys.length) return dA; if (k <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [ka, a] = keys[i - 1], [kb, b] = keys[i]; return slerp3(a, b, (k - ka) / (kb - ka || 1)); } return keys[keys.length - 1][1]; };
  // by the arms from the takeaway to P9, by the mark at the ball, and by the usual way round where the arms fold up at the finish
  const PT = eye ? at0 : o.P, fold = foldGuide(o.fore, PT, fs, n), near1 = (k, a, w) => (isNum(a) ? Math.max(0, 1 - Math.abs(k - a) / (w || 1)) : 0);
  const G = Array.from({ length: n }, (_, k) => { const f = fold?.[k], l = loose(k); if (!f) return l; const w = Math.max(near1(k, PT.P1, 0.5 * (PT.P2 - PT.P1)), near1(k, PT.P7, 0.4 * (k < PT.P7 ? PT.P7 - PT.P6 : PT.P8 - PT.P7)), near1(k, PT.P9, 0.3 * (PT.P9 - PT.P8))); return w > 0 ? slerp3(f, l, w) : f; });
  const guide = (k) => { const a = Math.max(0, Math.min(n - 1, Math.floor(k))), b = Math.min(n - 1, a + 1); return k <= 0 || k >= n - 1 || a === k ? G[a] : slerp3(G[a], G[b], k - a); };
  // one step every sixtieth of a second: finer steps are smaller than the sphere's points are apart. Before and after the ball the club
  // goes round by more than that in a two hundred and fortieth, so where the network looked at every frame every one of those is a step
  const m = Math.max(1, Math.round(fs / 60)), fine = Math.max(1, Math.round(fs / 240)), ks = []; for (let k = eye ? 0 : o.seedK % m; k < n; k++) if (eye ? k % m === 0 || k === n - 1 || (E[k]?.eye && k % fine === 0) : (k - (o.seedK % m)) % m === 0) ks.push(k);
  if (!ks.includes(o.seedK)) { ks.push(o.seedK); ks.sort((a, b) => a - b); }
  // round the mark, as long as the hands stay where they were, so does the club (a waggle moves them). Before the frame of address, the last in which it lies
  // there, the network holds a golfer who does not move for less than sure of anything: there the hands may shake a little, and only a sure sight of the club elsewhere counts against it
  const still = new Float32Array(n).fill(1), agreed = eye && !o.own ? 1.5 * (o.sure ?? 0) : 0, calmed = agreed ? calm(hands, Math.max(1, Math.round(0.07 * fs))) : hands, lay = new Float32Array(n);
  if (!eye || o.own || agreed) for (const st of [-1, 1]) for (let k = o.seedK, far = 0; k >= 0 && k < n; k += st) {
    const early = agreed && st < 0, h = (early ? calmed : hands)[k], a = (early ? calmed : hands)[o.seedK]; far = Math.max(far, Math.hypot(h[0] - a[0], h[1] - a[1]) / L);
    still[k] = Math.min(1, Math.max(0, early ? (far - 0.06) / 0.05 : (far - 0.012) / 0.03)); if (still[k] >= 1) break; if (early) lay[k] = 2 * agreed * Math.max(0, Math.min(1, (0.93 - (E[k]?.eye ? E[k].cand[0]?.p ?? 0 : 0)) / 0.15));
  }
  const inside = agreed && o.edge && o.edge(o.seedK, mk[0], mk[1]) > 0; // and a club that lies in the picture does not run out of it
  // From the hit to where the club is level again behind the golfer the head does not rest in the picture, and is not far from where the arms and the calendar have it. What is named well away from
  // there and still lies in the same place a hundredth of a second on is the ball on its way, turf in the air or the club's shadow, unless the network is sure of it: slower than 6 clubs a second it
  // is that, and from 10 on it may be the head. Just after the hit the head too is slow in the picture and the calendar is rough, so more is let pass there; and right by the hands the club points
  // at the lens or away from it. (30 December, 247 such places in 36 films judged by eye: of 136 that were not the head 94 were taken for it before and 46 now, of 111 that were 108 were kept before and 106 now)
  const hasHit = isNum(o.kImp) && o.kImp > o.seedK, looks = eye ? E.map((e, k) => (e?.eye && !e.skip && !e.again ? k : -1)).filter((k) => k >= 0) : [], nth = new Map(looks.map((k, i) => [k, i]));
  const rests = (k, c) => {
    if (!hasHit || !nth.has(k) || k > PT.P9 || k <= o.kImp || c.p < 0.25) return 0; let slow = 0;
    for (const st of [-1, 1]) for (let i = nth.get(k) + st, dt; (dt = Math.abs(looks[i] - k) / fs) <= 0.045; i += st) {
      if (dt < 0.012) continue; for (const q of E[looks[i]].cand) if (q.p > Math.min(0.2, 0.3 * c.p)) slow = Math.max(slow, 1 - ramp((Math.hypot(q.x - c.x, q.y - c.y) / L - 0.015) / dt, 6, 9.6)); break;
    }
    if (!slow) return 0; const t = proj(hands[k], guide(k), Lm, depth(k)), away = Math.hypot(t[0] - c.x, t[1] - c.y) / L, late = ramp((k - o.kImp) / (PT.P8 - o.kImp || 1), 0.5, 0.8);
    return slow * ramp(away, 0.3 - 0.15 * late, 0.5 - 0.2 * late) * ramp(Math.hypot(c.x - hands[k][0], c.y - hands[k][1]) / L, 0.1, 0.15) * ramp(c.p, 0.25, 0.32) * (1 - ramp(c.p, 0.93, 0.99));
  };
  const again = (k, c) => (!nth.has(k) || k <= o.seedK ? 1 : oneWitness(E, looks, nth.get(k), c, L, fs));
  const cuts = E.map((e, k) => (e?.eye && o.edge && !(inside && k <= o.seedK && still[k] < 1) ? cutOff(e, hands[k], L, (x, y) => o.edge(k, x, y)) : null));
  E.forEach((e, k) => { // the places the network named, each against its being nowhere. Of a shaft that runs out of the picture: anywhere on from there
    if (!e?.eye) return; const no = Math.max(0.01, 1 - e.cand.reduce((a, c) => a + c.p, 0)), z = cuts[k], odds = (q, n) => Math.log(Math.max(1, q / 0.0044 / n));
    e.pk = e.cand.map((c) => [c.x, c.y, again(k, c) * odds(c.p * (z?.of.includes(c) ? z.head : 1) * (1 - rests(k, c)), no), 0, 0]).filter((c) => c[2] > 0); if (z) e.pk.push([z.x, z.y, odds(z.p, Math.max(0.05, 1 - z.p)), z.u[0], z.u[1]]);
  });
  // The thin line of a shaft that starts at the hands (shaftline.js) says which way the club is where its head is a blur, or hidden, or out of the picture: the head lies on it, and no nearer than it is
  // seen to go. Against its being anywhere: a line that is the shaft 97 times in 100 leaves 3 for all the rest
  const onLine = (r, x, y) => { const X = x - r.from[0], Y = y - r.from[1], f = X * r.u[0] + Y * r.u[1]; return f < 0.6 * r.to ? 0 : ramp(f / r.to, 0.6, 0.85) * Math.exp(-0.5 * ((X * r.u[1] - Y * r.u[0]) / (0.025 * L + 0.05 * f)) ** 2); };
  const lines = (e, x, y) => { let all = 0, v = 0; for (const r of e.rays) { all += r.p; v += r.p * onLine(r, x, y); } return Math.log((1 - Math.min(0.97, all) + 20 * (v / Math.max(1, all)))); };
  const at = (e, x, y) => { // the evidence at a point of the picture
    if (e.eye) {
      let best = 0; const sg = 0.055 * L;
      for (const [cx, cy, v, ux, uy] of e.pk) {
        const dx = x - cx, dy = y - cy, on = dx * ux + dy * uy, d2 = on > 0 ? (dx * uy - dy * ux) ** 2 / (sg * sg + (0.06 * on) ** 2) : (dx * dx + dy * dy) / (sg * sg); if (d2 < 24) { const w = v - 0.5 * d2; if (w > best) best = w; }
      }
      return best;
    }
    const dx = (x - e.hands[0]) / L, dy = (y - e.hands[1]) / L, r = (Math.hypot(dx, dy) - RMIN) / RSTEP, t = ((Math.atan2(dy, dx) / D2R + 360) % 360) / 3;
    if (r < 0 || r > RN - 1) return 0;
    const t0 = Math.floor(t) % TH, t1 = (t0 + 1) % TH, ft = t - Math.floor(t), r0 = Math.min(RN - 2, Math.floor(r)), fr = r - r0, v = e.lp;
    const a = v[t0 * RN + r0] * (1 - fr) + v[t0 * RN + r0 + 1] * fr, b = v[t1 * RN + r0] * (1 - fr) + v[t1 * RN + r0 + 1] * fr;
    // the clubhead is seen here, or it is here and hidden. There are some hundreds of places it could be, so one of them being half
    // as likely as "nowhere to be seen" already says a lot
    return Math.log1p(Math.exp(Math.min(30, a * (1 - ft) + b * ft - e.none + PLACES)));
  };
  // behind the golfer's back the wrists are read short of where they are, and the club then looks longer than it can be: a little
  // past the end of its reach the head still counts, for less
  const LONG = eye ? [[1, 0], [1.1, 0.8], [1.2, 1.6], [1.35, 3], [1.5, 4.5]] : [[1, 0], [1.1, 0.8], [1.2, 1.6]], reachOut = (h, p, q) => [h[0] + (p[0] - h[0]) * q, h[1] + (p[1] - h[1]) * q];
  const sees = (e, h, p) => { let v = at(e, p[0], p[1]), f = 1; if (Math.hypot(p[0] - h[0], p[1] - h[1]) > 0.85 * L) for (let i = 1; i < LONG.length; i++) { const z = reachOut(h, p, LONG[i][0]), w = at(e, z[0], z[1]) - LONG[i][1]; if (w > v) { v = w; f = LONG[i][0]; } } return [v, f]; };
  // From behind, the club at the top points away from the lens, so its head is further off than the golfer, who hides it. What looks like
  // a clubhead there, on the golfer or close beside, is an elbow, the brim of a cap or the hem of a shirt. From half way up to half way
  // down only: past the ball the hands are too fast to say how far off they are. `edge`: how far beside the golfer it still counts
  const hidden = (k, p, d, edge) => {
    const B = E[k]?.body; if (fo || !B || E[k].eye || !(k >= o.P.P2 && k <= o.P.P6)) return 0;
    const far = Math.min(1, (Lm * d[0] - depth(k) - 0.15) / 0.3); return far > 0 ? far * Math.max(0, Math.min(1, 1 - beside(B, p[0], p[1]) / edge)) : 0;
  };
  // ... and where the network finds no clubhead at the top, it is behind the golfer: anywhere else in the picture it would have been seen. How much that counts for
  const behind = (k, e) => (fo || !e.body || !(k >= PT.P3 + TOP[0] * (PT.P4 - PT.P3) && k <= PT.P5) ? 0 : 2 * Math.max(0, 1 - e.cand.reduce((a, c) => a + c.p, 0) / 0.5)), open = (k, h, p) => { // (of a club that is out of the picture: the shaft where it leaves)
    const out = o.edge ? o.edge(k, p[0], p[1]) : 0, u = out < 0 ? Math.max(0, o.edge(k, h[0], h[1])) / (Math.max(0, o.edge(k, h[0], h[1])) - out) : 1, x = h[0] + (p[0] - h[0]) * u, y = h[1] + (p[1] - h[1]) * u;
    return Math.hypot(x - h[0], y - h[1]) < 0.1 * L ? 0 : ramp(beside(E[k].body, x, y), 0, 0.04);
  };
  // the ball is met once, at about kImp: when exactly is settled with the rest, as the step where the path goes by the mark.
  // Before it the path is on one track, after it on the other, and near that time it may cross, the cheaper the nearer it is to both
  const HT = 0.03, near01 = (k) => hasHit && Math.abs(k - o.kImp) <= Math.max(m, 3 * HT * fs), DM = new Float32Array(NS);
  // A look weighs by the time it stands for, up to a sixtieth of a second, unless it is sure: in slow motion a dozen pictures on end show the same moment, and what the network
  // takes for the head in one of them for want of anything better it takes for it in the next. One witness, not a dozen
  const spans = (K) => new Map(K.map((k, q) => [k, Math.min(1, (60 * ((K[q + 1] ?? k) - (K[q - 1] ?? k))) / (2 * fs))])), span = spans(ks), say = (e, k, by = span) => (e.eye ? by.get(k) + (1 - by.get(k)) * ramp(e.cand[0]?.p ?? 0, 0.3, 0.75) : 1);
  const un = (k) => {
    const U = new Float32Array(NS), e = E[k]?.lp || E[k]?.eye ? E[k] : null, g = guide(k), h = hands[k], zk = depth(k), lost = e?.eye ? behind(k, e) : 0, ray = e?.rays?.length ? span.get(k) : 0;
    for (let i = 0; i < NS; i++) {
      const p = proj(h, S[i], Lm, zk); let u = e ? -say(e, k) * sees(e, h, p)[0] : 0; if (ray) u -= ray * lines(e, p[0], p[1]); if (u < 0) u *= 1 - hidden(k, p, S[i], 0.08); if (lost > 0) u += lost * open(k, h, p);
      const off = Math.acos(Math.max(-1, Math.min(1, dot3(S[i], g)))) / D2R; u += Math.min(4, 0.5 * (off / 50) ** 2);
      const dm = Math.hypot(p[0] - mk[0], p[1] - mk[1]) / L;
      if (eye && !o.own) { if (agreed && still[k] < 1) u += (1 - still[k]) * (k < o.seedK ? lay[k] * Math.min(4, 0.5 * (dm / 0.04) ** 2) : agreed * Math.min(4, 0.5 * (dm / 0.06) ** 2)); } else if (k === o.seedK) u += sure * Math.min(60, 0.5 * (dm / 0.03) ** 2); else if (still[k] < 1) u += sure * (1 - still[k]) * Math.min(12, 0.5 * (dm / 0.06) ** 2);
      DM[i] = dm;
      if (o.pin && Math.abs(k - o.pin.k) < m) u += Math.min(40, 0.5 * (Math.hypot(p[0] - o.pin.head[0], p[1] - o.pin.head[1]) / L / 0.05) ** 2);
      U[i] = u;
    }
    return U;
  };
  const TURN = 0.45, [DRIFT, CAP] = eye ? [450, 6] : [260, 12.5]; // how far a step strays from the guide's own turn: part of that turn, and so many degrees a second; what it costs at the most (the network is sure of itself: two pictures that agree outweigh any step)
  // While the hands rest, before the swing and after it, the club does not leap either: there a leap has to be paid for in full, and what is named for the head in one picture (a shoe, a sign) does not pay for the way there and back
  const calmAt = Float32Array.from({ length: n }, (_, k) => { if (!eye || (k > PT.P1 && k < PT.P10)) return 0; const w = Math.max(1, Math.round(0.07 * fs)), a = Math.max(0, k - w), b = Math.min(n - 1, k + w); let far = 0; for (let j = a; j <= b; j++) far = Math.max(far, Math.hypot(hands[j][0] - hands[k][0], hands[j][1] - hands[k][1])); return 1 - ramp(far / (w / fs) / o.s, k < PT.P10 ? 0.25 : 0.5, k < PT.P10 ? 0.6 : 1.1); }); // (metres a second; out of the finish the arms come down slowly, and the club with them)
  const SPIN = !eye ? () => 1e9 : (k) => (k > PT.P5 && k <= PT.P9 + 1 ? 2800 : 1400); // no club turns faster, degrees a second: in a clip that stops at the ball the last positions stand on top of each other, and the guide with them
  const PULL = 5; // how much it can cost to meet the ball away from the mark
  const CUT = eye ? 20 : 10; // a clip that was cut, or sped up after the hit: the club is somewhere else altogether from one step to the next
  const go = (C, q) => { // one step of one track, without what is seen at its end: each place turns the way the guide does, give or take
    const k = ks[q], kp = ks[q - 1], gp = guide(kp), gk = guide(k), turn = Math.min((SPIN(k) * (k - kp)) / fs, Math.acos(Math.max(-1, Math.min(1, dot3(gp, gk)))) / D2R), nn = nrm(crs(gp, gk)), rest = Math.min(calmAt[k], calmAt[kp]), cap = CAP + 14 * rest, sg = TURN * turn + (DRIFT * (1 - 0.6 * rest) * (k - kp)) / fs, reach = Math.min(75, 5 * sg), ig = 0.5 / sg ** 2, flat = turn < 0.5, D = new Float32Array(NS).fill(1e9), bp = new Int16Array(NS);
    let cm = Infinity; for (let i = 0; i < NS; i++) if (C[i] < cm) cm = C[i];
    for (let i = 0; i < NS; i++) {
      const ci = C[i]; if (ci > cm + 30) continue;
      const l = nb[flat ? i : near(rotAbout(S[i], nn, turn * D2R))];
      for (let z = 0; z < l.j.length && l.a[z] <= reach; z++) {
        const j = l.j[z], mv = l.a[z] - DEAD, v = ci + (mv > 0 ? Math.min(cap, mv * mv * ig) : 0);
        if (v < D[j]) { D[j] = v; bp[j] = i; }
      }
    }
    if (eye) { const i = C.indexOf(cm), v = cm + CUT; for (let j = 0; j < NS; j++) if (v < D[j]) { D[j] = v; bp[j] = i; } }
    return { D, bp };
  };
  let C0 = un(ks[0]), C1 = null; const back = [[null, null, null]], width = 0.12 + 18 / fs, lastNear = hasHit ? ks.filter(near01).pop() : -1;
  for (let q = 1; q < ks.length; q++) {
    const k = ks[q], a = C0 && go(C0, q), b = C1 && go(C1, q), U = un(k); let x = null;
    for (const g of [a, b]) if (g) for (let i = 0; i < NS; i++) g.D[i] += U[i];
    C0 = a?.D || null; C1 = b?.D || null;
    if (C0 && near01(k)) { // the ball is met about here, somewhere between two pictures
      const w = 0.5 * ((k - o.kImp) / fs / HT) ** 2; x = new Uint8Array(NS); if (!C1) C1 = new Float32Array(NS).fill(1e9);
      for (let i = 0; i < NS; i++) { const v = C0[i] + w + Math.min(PULL, 0.5 * (DM[i] / width) ** 2); if (v < C1[i]) { C1[i] = v; x[i] = 1; } }
    }
    back.push([a?.bp, b?.bp, x]); if (k === lastNear) C0 = null; // it has been hit by now
  }
  const C = C1 || C0; let e = 0; for (let i = 1; i < NS; i++) if (C[i] < C[e]) e = i;
  const st = new Array(ks.length); let track = C1 ? 1 : 0, kHit = null; st[ks.length - 1] = e;
  for (let q = ks.length - 1; q > 0; q--) { if (track && back[q][2]?.[st[q]]) { track = 0; kHit = ks[q]; } st[q - 1] = back[q][track][st[q]]; }
  // every frame: between the steps the club turns evenly, and where a patch of the head's kind lies near, that is the head
  const out = new Array(n), last = ks.length - 1;
  for (let k = 0, q = 0; k < n; k++) {
    while (q < last && ks[q + 1] <= k) q++;
    const a = S[st[q]], b = S[st[Math.min(last, q + 1)]], cut = eye && dot3(a, b) < 0.2, u = cut ? +(k - ks[q] > ks[q + 1] - k) : q < last ? Math.max(0, Math.min(1, (k - ks[q]) / (ks[q + 1] - ks[q]))) : 0, d = slerp3(a, b, u), ev = E[k]?.lp || E[k]?.eye ? E[k] : null; let p = proj(hands[k], d, Lm, depth(k));
    if (ev && k !== o.seedK) p = reachOut(hands[k], p, sees(ev, hands[k], p)[1]);
    const move = q < last ? (Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) * m) / (ks[q + 1] - ks[q]) : 0, gate = Math.min(0.3, 0.12 + 0.2 * move);
    let best = null, bs = -Infinity; const z = cuts[k];
    if (z?.p > 0) { // only the line it lies on shows: as far out on it as the path has it
      const h = hands[k], far = Math.max(Math.hypot(p[0] - h[0], p[1] - h[1]), Math.hypot(z.x - h[0], z.y - h[1])), x = h[0] + z.u[0] * far, y = h[1] + z.u[1] * far;
      if (Math.hypot(x - p[0], y - p[1]) / L < gate + 0.06) { const conf = Math.max(0, Math.min(1, (z.p - 0.02) / 0.4)); out[k] = { x: conf > 0.2 ? x : p[0], y: conf > 0.2 ? y : p[1], px: p, d, seen: conf > 0.2, conf, cut: true, a: null, b: 0, lq: 0, line: 0 }; continue; }
    }
    if (ev) for (const c of ev.cand) { const is = z?.of.includes(c) ? z.head : 1; if (!is) continue; const dd = Math.hypot(c.x - p[0], c.y - p[1]) / L; if (dd > gate) continue; const sc = (ev.eye ? Math.log(is * c.p) : c.lp) - 3 * (dd / gate) ** 2; if (sc > bs) { bs = sc; best = c; } }
    const conf = !best ? 0 : ev.eye ? Math.max(0, Math.min(1, (best.p - 0.02) / 0.4)) : Math.max(0, Math.min(1, (best.lp - ev.none + 3) / 5)) * Math.max(0, Math.min(1, best.fill / 0.15)) * (1 - hidden(k, [best.x, best.y], d, 0.03));
    out[k] = { x: best && conf > 0.2 ? best.x : p[0], y: best && conf > 0.2 ? best.y : p[1], px: p, d, seen: conf > 0.2, conf, a: best ? best.a : null, b: best ? best.b : 0, lq: best && conf > 0.2 ? best.lq || 0 : 0, line: best ? best.line : 0, sure: !!ev?.eye && best?.p >= 0.9 };
    if (!(conf > 0.2) && ev?.rays) { // no head to be seen, but the shaft: on its line, as far out as the path has it
      let r = null, m = 0; for (const c of ev.rays) { const v = c.p * onLine(c, p[0], p[1]); if (v > m) { m = v; r = c; } }
      if (m > 0.2) { const f = Math.max(r.to, (p[0] - r.from[0]) * r.u[0] + (p[1] - r.from[1]) * r.u[1]); Object.assign(out[k], { x: r.from[0] + r.u[0] * f, y: r.from[1] + r.u[1] * f, ray: r }); }
    }
  }
  for (let k = 1, a = 0; k < n; k++) {
    if (E[k]?.skip) continue;
    for (let j = a + 1; j < k; j++) {
      const u = (j - a) / (k - a), A = out[a], B = out[k], ox = (A.x - hands[a][0]) * (1 - u) + (B.x - hands[k][0]) * u, oy = (A.y - hands[a][1]) * (1 - u) + (B.y - hands[k][1]) * u;
      out[j] = { ...out[j], x: hands[j][0] + ox, y: hands[j][1] + oy, seen: A.seen && B.seen, conf: Math.min(A.conf, B.conf), cut: !!(A.cut || B.cut), lq: 0 };
    }
    a = k;
  }
  // Out and straight back again within a look or two: no club turns round and round again in no time. Something else was named there, a bird in the sky or a flare in the lens,
  // so it goes on from the look before to the look after: where that place was hardly seen, or no plainer than the two (from the way down until past the ball it may:
  // at 24 a second the club does come round that far). 2026-12-25: 9 looks in 7 of 175 real clips, looked at by eye: 8 of them on something else, the ninth no worse after
  if (eye && isNum(PT.P5) && isNum(PT.P8)) {
    const K = ks.filter((k) => !E[k]?.skip), turn = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(out[a].d, out[b].d)))) / D2R;
    const named = (k) => Math.max(0, ...(E[k]?.cand || []).filter((c) => Math.hypot(c.x - out[k].x, c.y - out[k].y) < 0.1 * L || (out[k].cut && cuts[k]?.of.includes(c))).map((c) => c.p));
    for (const m of [1, 2]) for (let i = 1; i + m < K.length; i++) {
      const A = K[i - 1], B = K[i + m], mid = K.slice(i, i + m); if (B - A > Math.max(m + 1, 0.1 * fs) || mid.includes(o.seedK) || (B > PT.P5 && A < PT.P8)) continue;
      const least = Math.min(turn(A, mid[0]), turn(mid[m - 1], B)); if (!(least > 20 && turn(A, B) < 0.65 * least)) continue;
      const v = Math.max(...mid.map(named)), w = Math.min(named(A), named(B)), wild = 2 * least * ((2 * fs) / (B - A)) ** 2 > 60000; // (degrees a second, a second)
      if (v > 0.2 && !(w >= 0.6 * v && (v <= 0.5 || wild))) continue;
      for (let k = A + 1; k < B; k++) {
        const u = (k - A) / (B - A), at = (c, q) => (out[A][q] - hands[A][c]) * (1 - u) + (out[B][q] - hands[B][c]) * u, x = hands[k][0] + at(0, 'x'), y = hands[k][1] + at(1, 'y');
        out[k] = { ...out[k], x, y, px: [x, y], d: slerp3(out[A].d, out[B].d, u), seen: false, conf: Math.min(0.2, out[k].conf), cut: !!(out[A].cut && out[B].cut), lq: 0, sure: false };
      }
    }
  }
  if (eye) { // (and by how hard it would have to be pushed, `leaps`: that holds on the way down too)
    const K = ks.filter((k) => !E[k]?.skip && !E[k]?.again && E[k]?.eye), N = K.map((k) => {
      const o = out[k], h = hands[k], far = Math.hypot(o.x - h[0], o.y - h[1]) || 1, u = [(o.x - h[0]) / far, (o.y - h[1]) / far];
      return { k, x: o.x / L, y: o.y / L, hx: h[0] / L, hy: h[1] / L, p: Math.max(0, ...E[k].cand.filter((c) => Math.hypot(c.x - o.x, c.y - o.y) < 0.1 * L).map((c) => c.p)), line: Math.max(0, ...(E[k].rays || []).filter((r) => r.u[0] * u[0] + r.u[1] * u[1] > 0.989).map((r) => r.p)), own: Math.max(0, ...(E[k].shaft || []).filter((s) => s.head && Math.hypot(s.head[0] - o.x, s.head[1] - o.y) < 0.03 * L).map((s) => s.q)) };
    });
    for (const l of leaps(N, fs)) { const a = K[l.a], b = K[l.b]; l.at.forEach(([x, y], j) => { const k = K[l.a + 1 + j], p = [x * L, y * L]; out[k] = { ...out[k], x: p[0], y: p[1], px: p, d: slerp3(out[a].d, out[b].d, (k - a) / (b - a)), seen: false, conf: Math.min(0.2, out[k].conf), cut: !!(out[a].cut && out[b].cut), lq: 0, sure: false, ray: undefined }; }); }
  }
  // A moment in which the head was not seen, or something was named without being sure of it, between two looks that saw it well: it goes by the places a club can get to and away from again in
  // that time (`through`), and evenly from one to the next. By the turning alone it may wander after anything where it points at the phone: a few degrees are half a club on the picture there
  // (30 December, a film of Simon's: 0.64 clubs off half way back). A place on a shaft in plain sight counts for more than one beside it (1 January, r169: a glove was gone by instead of the head)
  if (eye) {
    const off = (x, y) => [x / L, y / L], place = (k) => off(out[k].x, out[k].y), seen = (k) => k !== undefined && out[k].seen && !out[k].cut;
    const step = new Set(ks), every = E.map((_, k) => k).filter((k) => !E[k]?.skip && (E[k]?.eye || step.has(k))); // (in slow motion there are looks between the steps too)
    const at0 = new Map(every.map((k) => [k, seen(k) && E[k]?.eye ? Math.max(0, ...E[k].cand.filter((c) => c.x === out[k].x && c.y === out[k].y).map((c) => c.p)) : 0])), plain = (k) => at0.get(k) >= 0.42;
    const K = every.filter((k) => !(E[k]?.again && !plain(k))), part = spans(K);
    const dirAt = (k, x, y, by) => { // the direction that puts the head there, of the two (nearer the lens, further off) the one like `by`
      const h = hands[k], z = depth(k), q0 = Dc / (Dc - z), w = fo ? by[1] : -by[0]; let dep = w, a = 0, b = 0;
      for (let i = 0; i < 5; i++) { const q1 = Dc / (Dc - z - Lm * dep); a = (((x - cx) / q1 - (h[0] - cx) / q0) * o.dir) / (Lm * o.s); b = -((y - cy) / q1 - (h[1] - cy) / q0) / (Lm * o.s); const m = a * a + b * b; dep = Math.sqrt(Math.max(0, 1 - m)) * (w < 0 ? -1 : 1); if (m > 1) { a /= Math.sqrt(m); b /= Math.sqrt(m); } }
      return fo ? [a, dep, b] : [-dep, a, b];
    };
    // how fast it goes on the way down at the least: three quarters of a circle in that time, evenly faster from the top to the ball
    const done = new Set(), down = (A, B) => (B > PT.P4 && A < PT.P8 && PT.P7 > PT.P4 ? ((9.4 * fs) / (PT.P7 - PT.P4)) * Math.min(1, (B - PT.P4) / (PT.P7 - PT.P4)) : 0);
    // how fast it goes at a look, by those that saw it on the one side of it: the ones it was plain in, or else the next one
    const speed = (i, st) => { let e = i; while (Math.abs(K[e + st] - K[i]) <= Math.max(1, 0.035 * fs) + 0.01 && plain(K[e + st])) e += st; if (e === i && seen(K[i + st]) && Math.abs(K[i + st] - K[i]) <= Math.max(1, 0.05 * fs) + 0.01) e = i + st; if (e === i) return null; const p = place(K[i]), q = place(K[e]), t = (K[i] - K[e]) / fs; return [(p[0] - q[0]) / t, (p[1] - q[1]) / t]; };
    for (const least of [0.9, 0.42]) for (let i = 0; i < K.length - 1; i++) {
      const well = (k) => at0.get(k) >= least; if (!well(K[i])) continue; let j = i + 1; while (j < K.length && !well(K[j])) j++; const from = i; i = j - 1; if (j >= K.length || K[j] - K[from] < 2 || done.has(K[from] + 1)) continue;
      const A = K[from], B = K[j], T = (B - A) / fs, mid = K.slice(from + 1, j); if (!mid.length || T > 0.25 + 0.5 / fs || (hasHit && o.kImp >= A && o.kImp <= B) || mid.some((k) => cuts[k]?.p > 0.1)) continue;
      const way = through({ t: A / fs, o: place(A), v: speed(from, -1) }, { t: B / fs, o: place(B), v: speed(j, 1) }, mid.map((k) => ({ t: k / fs, k, c: [...(E[k]?.eye ? E[k].pk : []).filter((c) => c[2] > 0 && !c[3] && !c[4]).map((c) => ({ o: off(c[0], c[1]), w: say(E[k], k, part) * c[2] + (E[k].rays?.length ? part.get(k) * lines(E[k], c[0], c[1]) : 0), at: c, was: seen(k) && c[0] === out[k].x && c[1] === out[k].y })), ...(out[k].ray ? [{ o: place(k), w: 3 * part.get(k), at: [out[k].x, out[k].y], was: true }] : [])] })), down(A, B));
      if (!way) continue; let was = place(A); for (let k = A + 1; k < B; k++) {
        let w = way.at(k / fs), c = null; const on = way.by.find((n) => n.k === k);
        if (on) c = E[k].cand.find((c) => c.x === on.at[0] && c.y === on.at[1]);
        else if (E[k]?.again && E[k].eye) { // the picture before over again: the head is where that one had it, or on its way from there
          const u = [w[0] - was[0], w[1] - was[1]], l = u[0] * u[0] + u[1] * u[1]; for (const q of E[k].cand) { const v = off(q.x, q.y), z = l ? Math.max(0, Math.min(1, ((v[0] - was[0]) * u[0] + (v[1] - was[1]) * u[1]) / l)) : 0; if (Math.hypot(v[0] - was[0] - z * u[0], v[1] - was[1] - z * u[1]) < 0.1 && !(c?.p >= q.p)) c = q; } w = c ? off(c.x, c.y) : was;
        }
        const x = w[0] * L, y = w[1] * L, conf = c ? Math.max(0, Math.min(1, (c.p - 0.02) / 0.4)) : 0, see = conf > 0.2;
        done.add(k); was = w; out[k] = { ...out[k], x, y, px: [x, y], d: dirAt(k, x, y, slerp3(out[A].d, out[B].d, (k - A) / (B - A))), seen: see, conf: see ? conf : Math.min(0.2, conf), cut: false, lq: 0, sure: see && c.p >= 0.9, way: true, ray: on && !c ? out[k].ray : undefined };
      }
      for (let k = A + 1, a = A; k <= B; k++) if (!E[k]?.skip) { if (out[a].seen && out[k].seen) for (let j = a + 1; j < k; j++) Object.assign(out[j], { seen: true, conf: Math.min(out[a].conf, out[k].conf) }); a = k; } // (a picture that was not looked at, between two that saw it)
    }
  }
  // gone behind the golfer at the top: it goes on the way it went in and comes back the way it comes out, one curve through both, as long as nobody would have seen it there
  if (eye && !fo && E.some((e) => e?.body)) {
    const plain = (k) => (out[k].seen && !out[k].cut && out[k].conf > 0.5) || out[k].ray, w = Math.max(1, Math.round(0.035 * fs)), lo = PT.P3 + TOP[0] * (PT.P4 - PT.P3), hi = PT.P4 + TOP[1] * (PT.P5 - PT.P4);
    const flat = (k) => { const p = out[k], h = hands[k], z = depth(k), q0 = Dc / (Dc - z); let d = p.d[0], v; for (let i = 0; i < 4; i++) { const q1 = Dc / (Dc - z + Lm * d); v = [(((p.x - cx) / q1 - (h[0] - cx) / q0) * o.dir) / (Lm * o.s), -((p.y - cy) / q1 - (h[1] - cy) / q0) / (Lm * o.s)]; d = Math.sqrt(Math.max(0, 1 - v[0] ** 2 - v[1] ** 2)) * (d < 0 ? -1 : 1); } return v; }; // which way it points, as seen on the film: to the ball, up
    const speed = (k, st) => { let j = k; while (Math.abs(j - k) < w && out[j + st] && plain(j + st)) j += st; if (j === k) return [0, 0]; const p = flat(k), q = flat(j); return [0, 1].map((c) => (p[c] - q[c]) / (k - j)); };
    for (let a = Math.max(0, Math.floor(lo)); a < Math.min(n - 1, hi); a++) {
      if (!plain(a)) continue; let b = a + 1; while (b < n && !plain(b)) b++; if (b - a < 3 || b >= n || b > PT.P5 || b - a > 0.6 * fs) { a = b - 1; continue; }
      const T = b - a, A = flat(a), B = flat(b), va = speed(a, -1), vb = speed(b, 1);
      for (const m of [1, 0.5, 0.25, 0]) {
        const F = []; for (let k = a + 1; k < b; k++) { const u = (k - a) / T, u2 = u * u, u3 = u2 * u, g = [0, 1].map((c) => (2 * u3 - 3 * u2 + 1) * A[c] + (u3 - 2 * u2 + u) * T * m * va[c] + (3 * u2 - 2 * u3) * B[c] + (u3 - u2) * T * m * vb[c]), r = Math.max(1, Math.hypot(...g) / 0.98), d = [0, g[0] / r, g[1] / r]; d[0] = Math.sqrt(1 - d[1] ** 2 - d[2] ** 2); F.push({ k, d, p: proj(hands[k], d, Lm, depth(k)) }); }
        if (F.some(({ k, p }) => E[k]?.body && open(k, hands[k], p) > 0.5)) continue;
        for (const { k, d, p } of F) out[k] = { ...out[k], x: p[0], y: p[1], px: p, d, seen: false, conf: Math.min(out[k].conf, 0.2), way: false }; break;
      }
      a = b - 1;
    }
  }
  return { path: out, kHit, Lm, L, cost: C[e], proj: (k, d) => proj(hands[k], d, Lm, depth(k)), hands, guide };
}

// ---------- the club as the rest of the app reads it ----------

/**
 * Puts the found clubhead into the track: from here on the club's end is the middle of its head, not the hosel, in the drawing,
 * the 3D and the numbers. The hands and the top of the grip stay where the body and the shaft solver have them.
 * @param tr track with club from solveClubTrack, R from headPath, q: finder pixels -> track pixels
 */
export function takeHeads(tr, R, q) {
  const n = tr.club.length, L0 = tr.clubL0; let th0 = null;
  for (let k = 0; k < n; k++) {
    const c = tr.club[k], p = R.path[k], raw = R.hands[k]; if (!c || !p || !raw) continue;
    const H = c.hands && Number.isFinite(c.hands[0]) ? c.hands : raw.map((v) => v * q), dx = c.head[0] - c.grip[0], dy = c.head[1] - c.grip[1], l = Math.hypot(dx, dy) || 1;
    const sH = Math.max(-0.05 * L0, Math.min(0.3 * L0, ((H[0] - c.grip[0]) * dx + (H[1] - c.grip[1]) * dy) / l));
    const head = p.seen ? [p.x * q, p.y * q] : [H[0] + (p.x - raw[0]) * q, H[1] + (p.y - raw[1]) * q], ox = head[0] - H[0], oy = head[1] - H[1], m = Math.hypot(ox, oy) || 1, g = sH * Math.min(1, m / (0.6 * L0));
    let th = (Math.atan2(oy, ox) * 180) / Math.PI; if (th0 !== null) th += 360 * Math.round((th0 - th) / 360); th0 = th;
    c.hosel = c.head; c.shaftConf = c.conf; c.grip = [H[0] - (ox / m) * g, H[1] - (oy / m) * g]; c.head = head; c.theta = th; c.flip = false; c.seen = p.seen; c.conf = p.seen ? Math.max(0.5, p.conf) : Math.min(0.2, 0.2 * (p.conf / 0.2)); c.hands = H; c.d = p.d; c.line = null;
    if (p.seen && p.lq > 0.3 && m > 0.25 * L0) { // where the shaft itself was seen, from the hands to level with the middle of the head
      const a = p.a * D2R, ux = Math.cos(a), uy = Math.sin(a), qx = (raw[0] - uy * p.b * R.L) * q, qy = (raw[1] + ux * p.b * R.L) * q, at = (x, y) => (x - qx) * ux + (y - qy) * uy, r0 = at(H[0], H[1]) - g, r1 = at(head[0], head[1]);
      c.line = { grip: [qx + ux * r0, qy + uy * r0], neck: [qx + ux * r1, qy + uy * r1], q: p.lq };
    }
  }
  tr.headCentred = true;
  return tr;
}

/**
 * From behind, from where the club is level on the way down until it is at the ball, the trail forearm lies over the top of the grip, and its end is
 * named too near the golfer: 1.9 cm in the middle of 23 real swings at impact and over 5 in one of ten, and as much with the computer-made golfers, whose
 * hands are known. The wrists as read, carried on into the palms, lie less far off on the other side. So the hands go six tenths of the way there.
 * @param lm the golfer's points per frame, P: position -> frame, S: the golfer's height on screen
 * @returns per frame nothing or { w: how much of the way, p: where the wrists have the hands }
 */
export function overTheGrip(lm, P, S, hand) {
  const o = [], [le, lw, te, tw] = hand === 'left' ? [14, 16, 13, 15] : [13, 15, 14, 16], { P5, P6, P7, P8 } = P; if (![P5, P6, P7].every(isNum)) return o;
  const a = P6 - 0.25 * (P6 - P5), b = P7 + 0.25 * ((isNum(P8) && P8 > P7 ? P8 : P7 + (P7 - P6)) - P7), on = (f, i) => f[i] && isNum(f[i][0]) && isNum(f[i][1]);
  for (let k = Math.max(0, Math.ceil(a)); k < b && k < lm.length; k++) {
    const f = lm[k], w = 0.6 * Math.min(1, k < P6 ? (k - a) / (P6 - a) : 1, k > P7 ? (b - k) / (b - P7) : 1); if (!(w > 0) || !f || ![le, lw, te, tw].every((i) => on(f, i))) continue;
    const palm = (e, h, m) => { const x = f[h][0] - f[e][0], y = f[h][1] - f[e][1], l = Math.hypot(x, y) || 1; return [f[h][0] + (x / l) * m * S, f[h][1] + (y / l) * m * S]; }, A = palm(le, lw, 0.048), B = palm(te, tw, 0.022);
    o[k] = { w, p: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] };
  }
  return o;
}

/**
 * A head off the picture: only its shaft says where it is. Of the thin lines found that go about the way the path has the club the clearest, the nearer its way the better (a twentieth of a right angle off
 * counts as a tenth less clear), and the head on it, as far out as the path has it. What starts at the hands and is only perhaps a shaft has to go nearly that way.
 * @param e the look, h: the hands, p: the head as the path has it  @returns null or { head, on: a place -> the nearest on that line, q: how clear it is }
 */
function offPicture(e, h, p) {
  const far = Math.hypot(p[0] - h[0], p[1] - h[1]) || 1, v = [(p[0] - h[0]) / far, (p[1] - h[1]) / far]; let best = null, m = 0;
  const way = (f, t) => { const l = Math.hypot(t[0] - f[0], t[1] - f[1]) || 1; return [(t[0] - f[0]) / l, (t[1] - f[1]) / l]; }, all = [...(e.shaft || []).map((s) => ({ f: s.grip, u: way(s.grip, s.neck), q: s.q, off: 25 })), ...(e.rays || []).filter((r) => r.p > 0.6).map((r) => ({ f: r.from, u: r.u, q: r.p, off: r.p > 0.9 ? 25 : 10 }))];
  for (const l of all) { const a = Math.acos(Math.max(-1, Math.min(1, l.u[0] * v[0] + l.u[1] * v[1]))) / D2R, w = a > l.off ? 0 : l.q + 0.6 - 0.02 * a; if (w > m) { m = w; best = l; } }
  if (!best) return null; const on = (z) => { const t = (z[0] - best.f[0]) * best.u[0] + (z[1] - best.f[1]) * best.u[1]; return [best.f[0] + best.u[0] * t, best.f[1] + best.u[1] * t]; }, o = on(h);
  return { head: [o[0] + best.u[0] * far, o[1] + best.u[1] * far], on, q: Math.min(1, 0.5 + best.q) };
}

/**
 * The club in each frame, when the network looked for it (clubeye.js): its far end from the path, its near end where the top of the grip was seen,
 * else as far above the hands as it usually is, and the line of the shaft where both its ends were seen.
 * @param tr track, R from headPath, E: what was seen, S: the golfer's height on screen, L0: the club on screen at address, hands to head
 * @param over where an arm lies over the grip (overTheGrip)
 */
export function clubFromPath(tr, R, E, S, L0, over = []) {
  const n = R.path.length, H = R.hands, unit = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l, l]; }, ends = E.map((e, k) => { const b = e?.eye && e.butt[0], p = R.path[k]; if (!b || !p?.seen || !(b.p > 0.25) || !H[k]) return null; const l = Math.hypot(b.x - H[k][0], b.y - H[k][1]); return l < 0.12 * S && Math.hypot(p.x - b.x, p.y - b.y) > l ? [b.x, b.y] : null; });
  const s = []; for (let k = 0; k < n; k++) if (ends[k]) { const [x, y, l] = unit(ends[k], [R.path[k].x, R.path[k].y]); if (l > 0.7 * L0) s.push((H[k][0] - ends[k][0]) * x + (H[k][1] - ends[k][1]) * y); }
  s.sort((a, b) => a - b); const sH = Math.max(0.03 * L0, Math.min(0.2 * L0, s.length > 4 ? s[s.length >> 1] : 0.1 * L0)); let th0 = null;
  tr.club = R.path.map((p, k) => {
    if (!p || !H[k]) return null; const e = E[k]?.eye ? E[k] : null, out = p.cut && p.seen && e ? offPicture(e, H[k], [p.x, p.y]) : null, head = out ? out.head : [p.x, p.y], o1 = over[k], q = o1 && unit(H[k], head), aside = o1 ? Math.max(-0.035 * S, Math.min(0.035 * S, o1.w * ((o1.p[1] - H[k][1]) * q[0] - (o1.p[0] - H[k][0]) * q[1]))) : 0;
    const by = (a) => (a && aside ? [a[0] - aside * q[1], a[1] + aside * q[0]] : a), b = by(ends[k]), h = by(H[k]), [, , m] = unit(b || h, head), g = sH * Math.min(1, m / (0.6 * L0)), [vx, vy, l] = unit(h, head); // (across the club only)
    let th = (Math.atan2(vy, vx) * 180) / Math.PI; if (th0 !== null) th += 360 * Math.round((th0 - th) / 360); th0 = th;
    const c = { grip: [h[0] - vx * g, h[1] - vy * g], head, hands: h, theta: th, len: l / L0, flip: false, seen: p.seen, conf: p.seen ? Math.max(0.5, p.conf) : Math.min(0.2, p.conf), d: p.d, line: null, ...(p.cut ? { cut: true } : null), ...(p.sure && !p.cut ? { sure: true } : null), ...(p.way && !p.seen ? { way: true } : null), ...(p.ray && !p.seen ? { ray: true } : null), ...(E[k]?.again ? { again: true } : null) }, o = e?.hosel[0];
    c.hosel = o && o.p > 0.3 && Math.hypot(o.x - head[0], o.y - head[1]) < 0.14 * S ? [o.x, o.y] : [head[0] - vx * 0.05 * L0, head[1] - vy * 0.05 * L0]; c.shaftConf = c.conf;
    if (b && o?.p > 0.3 && p.seen) { const [ax, ay, al] = unit(b, [o.x, o.y]), t = (head[0] - b[0]) * ax + (head[1] - b[1]) * ay; if (al > 0.25 * L0 && Math.abs((head[0] - b[0]) * ay - (head[1] - b[1]) * ax) < 0.06 * S) c.line = { grip: b, neck: [b[0] + ax * t, b[1] + ay * t], q: Math.min(e.butt[0].p, o.p) }; } // (a neck that is by the head)
    // better: the thin line it makes in the picture (shaftline.js), as long as the head is where the path has it
    const sh = p.seen ? e?.shaft?.find((s) => (s.out ? p.cut && (([x, y]) => x * vx + y * vy > 0.98)(unit(s.grip, s.neck)) : !p.cut && Math.hypot(s.head[0] - head[0], s.head[1] - head[1]) < 0.05 * S)) : null;
    if (sh) { const [ax, ay] = unit(sh.grip, sh.neck), on = (z) => { const t = (z[0] - sh.grip[0]) * ax + (z[1] - sh.grip[1]) * ay; return [sh.grip[0] + ax * t, sh.grip[1] + ay * t]; }; c.line = { grip: on(b || c.grip), neck: on(head), q: Math.min(1, 0.5 + sh.q), ...(sh.bow ? { bow: sh.bow } : null) }; }
    if (out) c.line = { grip: out.on(b || c.grip), neck: head, q: out.q };
    if (c.ray) { const { from: f, u } = p.ray, on = (z) => { const t = (z[0] - f[0]) * u[0] + (z[1] - f[1]) * u[1]; return [f[0] + u[0] * t, f[1] + u[1] * t]; }; if (Math.hypot(on(head)[0] - head[0], on(head)[1] - head[1]) < 0.03 * L0) c.line = { grip: on(c.grip), neck: on(head), q: p.ray.p }; }
    return c;
  });
  tr.headCentred = true; return tr;
}

/**
 * The club as drawn on the video. The offset from the hands to the head is smoothed, not the head itself: the hands move slowly
 * and the club turns about them.
 * In an ordinary film the fast part stands frame by frame where it was found: a smooth curve would cut the corner, and a jitter of a
 * centimetre does not show there. In slow motion a frame is so short that reading by reading is mostly jitter, and the line came out
 * wobbly. There one curve goes through the whole swing, stiffer the slower the club moves, and a find far off it is left out as wrong.
 * Round the hit nearly every frame is far off a stiff curve, so there it takes much more to be left out (`hit`: that frame).
 * (2026-12-22, 14 slow-motion films of the computer-made golfer, against two curves mixed by speed: the drawn line bent 1400 degrees
 * more than the true one from behind and 455 face on, now 260 and 4; 9 in 10 frames within 9.9 -> 7.9 cm and 4.7 -> 4.7.)
 * A picture that is the one before over again (clubeye.js shownAgain; one film in four of those people put online has them) shows the club where that one did, and it is drawn there.
 */
export function smoothHeads(club, fs, o = {}) {
  const n = club.length, again = club.map((c) => !!c?.again), last = []; for (let k = 0, a = 0; k < n; k++) { if (!again[k]) a = k; last[k] = a; }
  if (!again.some(Boolean)) return smoothClub(club, fs, o); let out;
  // of a picture shown several times the showing in which the club was seen best speaks for all of them
  const sure = (c) => (c && c.hands && Number.isFinite(c.head[0]) ? (c.seen ? 1 + c.conf : c.ray ? 0.5 : 0.1) : 0), best = club.slice(); for (let k = 0; k < n; k++) if (again[k] && sure(club[k]) > sure(best[last[k]])) best[last[k]] = club[k];
  if (oneMore(club, last)) { // pictures put in between: without them the film runs evenly
    const K = club.map((_, k) => k).filter((k) => !again[k]), at = new Map(K.map((k, i) => [k, i])), i = (k) => at.get(last[k]);
    // (how many a second it was filmed at: by the swing down and through, where nobody misses a picture shown again. While the golfer stands still one looks like the next)
    const swing = isNum(o.hit) ? again.slice(Math.max(0, Math.round(o.hit - 0.3 * fs)), Math.round(o.hit + 0.2 * fs)) : [], of = swing.length > 8 ? swing : again;
    const P = smoothClub(K.map((k) => best[k]), (fs * of.filter((a) => !a).length) / of.length, { ...o, anchors: (o.anchors || []).filter((k) => k >= 0 && k < n).map(i), hit: isNum(o.hit) ? i(Math.max(0, Math.min(n - 1, Math.round(o.hit)))) : o.hit });
    out = club.map((_, k) => P[i(k)]);
  } else { const P = smoothClub(club.map((_, k) => (again[k] ? null : best[k])), fs, o); out = club.map((_, k) => P[last[k]]); }
  return out.map((c, k) => (c && again[k] ? { ...c } : c));
}

/**
 * Pictures shown again: were they put in between (a film brought to a higher rate: past one the club goes on as far as it does from any picture to the next) or does each stand for one that was lost
 * (past it the club has gone twice as far)? By the steps of the head where it is fast and was seen. last: per frame the last picture that was a new one
 */
function oneMore(club, last) {
  const n = club.length, at = (k) => { const c = club[k]; return c?.seen && c.conf >= 0.5 && c.hands ? [c.head[0] - c.hands[0], c.head[1] - c.hands[1]] : null; }, len = (k, j) => { const a = at(k), b = at(j); return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : NaN; }, L = Math.max(1, ...club.map((c, k) => (at(k) ? Math.hypot(...at(k)) : 0)));
  let past = 0, even = 0; const fresh = (k) => k >= 0 && k < n && last[k] === k;
  for (let k = 1; k < n; k++) { if (fresh(k)) continue; const i = last[k]; let j = k; while (j < n && !fresh(j)) j++; k = j; if (!fresh(i - 1) || !fresh(j + 1)) continue; const d = len(i, j), e = (len(i - 1, i) + len(j, j + 1)) / 2; if (e > 0.03 * L && Number.isFinite(d)) { past += Math.min(d, 4 * e); even += e; } }
  return past < 1.5 * even || !even;
}

/** One view's drawn points a frame ([k][joint][x, y]): where a picture is shown several times on end they stand still too, in the middle of the way they went meanwhile */
export function asShown(rows, club) {
  if (!rows || !club?.some((c) => c?.again)) return rows; const n = rows.length, out = rows.slice();
  for (let a = 0; a < n; a++) { let b = a; while (b + 1 < n && club[b + 1]?.again) b++; if (b === a) continue; const R = rows.slice(a, b + 1).filter(Boolean); if (R.length) { const m = R[0].map((_, j) => [0, 1].map((c) => R.reduce((v, r) => v + r[j][c], 0) / R.length)); for (let k = a; k <= b; k++) if (rows[k]) out[k] = m; } a = b; }
  return out;
}

function smoothClub(club, fs, { anchors = [], hit = null } = {}) {
  const n = club.length, ok = (c) => c && c.hands && Number.isFinite(c.head[0]), raw = club.map((c) => (ok(c) ? [c.head[0] - c.hands[0], c.head[1] - c.hands[1]] : null)), w = club.map((c) => (ok(c) ? (c.seen ? Math.max(0.3, c.conf) : c.ray ? 0.5 : 0.12) : 0));
  const hands = club.map((c) => (ok(c) ? c.hands.slice(0, 2) : null)), one = w.map((v) => (v ? 1 : 0)), len = club.map((c, k) => (raw[k] ? Math.hypot(...raw[k]) : 0)).sort((a, b) => a - b), L = len[Math.floor(0.9 * (n - 1))] || 1, slow = fs > 90;
  const v = speeds(robustSmooth(raw, w, lambdaFor(fs, slow ? 15 : 6), { anchors, floor: 0.02 * L }), fs, L), fc = (a, b, m) => v.map((x) => lambdaFor(fs, Math.min(m, a + b * x))), slack = slow ? v.map((_, k) => (isNum(hit) ? 1 + 10 * Math.max(0, 1 - Math.abs(k - hit) / (0.15 * fs)) : 1)) : null;
  const lamH = slow ? fc(7, 1.5, 30) : fc(4, 3, 10); let lam = slow ? fc(5, 2.5, 60) : fc(4, 2.5, 9);
  const H = robustSmooth(hands, one, lamH, { anchors, floor: slow ? 0.005 * L : 1, slack });
  // the head from the hands as they are drawn: where the hands shake and the head was seen, it stays where it was seen
  const off = club.map((c, k) => (!raw[k] ? null : (c.seen || c.ray) && H[k] ? [c.head[0] - H[k][0], c.head[1] - H[k][1]] : raw[k])), curve = (pin) => robustSmooth(off, w, lam, { anchors: pin, floor: slow ? 0.015 * L : 1.5, slack }); let O = curve(anchors);
  if (slow) lam = givingWay(club, fs, L, v, off, O, (l) => (O = robustSmooth(off, w, l, { anchors, floor: 0.015 * L, slack }))) || lam;
  // where the network was sure of the head (right 99 times in 100) the line goes through it: in a film that changes speed on the way the curve is too stiff for part of it
  const far = slow ? club.flatMap((c, k) => (c?.sure && O[k] && Math.hypot(O[k][0] - off[k][0], O[k][1] - off[k][1]) > 0.045 * L ? [k] : [])) : []; if (far.length) O = curve([...anchors, ...far]);
  // (past the last picture that agrees with it the curve goes on as it went: at the ends of a film it does not leave a head that was seen)
  for (const k of [0, 1, 2, 3, n - 4, n - 3, n - 2, n - 1]) if (k >= 0 && k < n && O[k] && off[k] && club[k].seen && Math.hypot(O[k][0] - off[k][0], O[k][1] - off[k][1]) > 0.1 * L) O[k] = off[k].slice();
  const fast = slow ? () => 0 : (k) => { let step = 0; for (const i of [-2, -1, 0, 1]) { const a = raw[k + i], g = raw[k + i + 1] ? 1 : 2, b = raw[k + i + g]; if (a && b) step = Math.max(step, Math.hypot(b[0] - a[0], b[1] - a[1]) / g); } return Math.max(0, Math.min(1, ((step / L) * fs - 2.5) / 3)); };
  const blend = (p, q, u) => [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
  // how far to the side of the straight line from the hands to the head the shaft runs, at its top and level with the head, and how far its middle is out of the straight (a club held still is straight) (from the hands as they are drawn: in a fast picture where they were found, not where the curve has them)
  const swift = v.map((x) => ramp(x, 2, 5)), side = club.map((c, k) => { if (!off[k] || !c.line || !H[k]) return null; const h = c.seen || c.ray ? blend(H[k], hands[k], fast(k)) : c.hands, d = [c.head[0] - h[0], c.head[1] - h[1]], m = Math.hypot(...d) || 1, v = [-d[1] / m, d[0] / m], f = (p) => (p[0] - h[0]) * v[0] + (p[1] - h[1]) * v[1]; const e = [f(c.line.grip), f(c.line.neck), (c.line.bow || 0) * swift[k]]; return Math.max(Math.abs(e[0]), Math.abs(e[1])) < 0.16 * L ? e : null; });
  const lines = side.some(Boolean), clear = side.map((e, k) => (e ? club[k].line.q : 0)), gap = new Array(n).fill(1e9), E = lines ? robustSmooth(side, clear, slow ? lam : lambdaFor(fs, 7), { floor: 1 }) : null;
  for (let k = 0, a = -1e9; k < n; k++) { if (side[k]) a = k; gap[k] = k - a; } for (let k = n - 1, a = 1e9; k >= 0; k--) { if (side[k]) a = k; gap[k] = Math.min(gap[k], a - k); }
  return club.map((c, k) => {
    if (!ok(c) || !H[k] || !O[k]) return null;
    // (in an ordinary film a head found in plain sight is drawn there too where the curve, pulled along by the pictures round it, ends well beside it)
    const u = fast(k), hd = blend(H[k], hands[k], u), at = [H[k][0] + O[k][0], H[k][1] + O[k][1]], plain = !slow && !c.cut && (c.sure || (c.seen && c.line?.q >= 0.6)), head = blend(at, c.head, Math.max(u, plain ? ramp(Math.hypot(c.head[0] - at[0], c.head[1] - at[1]) / L, 0.02, 0.05) : 0)), o = [head[0] - hd[0], head[1] - hd[1]], m = Math.hypot(o[0], o[1]) || 1;
    const g = Math.hypot(c.hands[0] - c.grip[0], c.hands[1] - c.grip[1]) * Math.sign((c.hands[0] - c.grip[0]) * raw[k][0] + (c.hands[1] - c.grip[1]) * raw[k][1] || 1);
    const out = { grip: [hd[0] - (o[0] / m) * g, hd[1] - (o[1] / m) * g], head, hands: hd };
    const near = E?.[k] ? Math.max(0, Math.min(1, 2 - gap[k] / (0.06 * fs))) : 0; // where the shaft was not seen for a while, straight from the hands to the head
    if (near > 0) { const own = side[k] ? u * ramp(clear[k], 0.3, 0.6) : 0, e = [0, 1, 2].map((i) => near * (E[k][i] + (own ? own * (side[k][i] - E[k][i]) : 0))), v = [-o[1] / m, o[0] / m]; out.grip = [out.grip[0] + v[0] * e[0], out.grip[1] + v[1] * e[0]]; out.neck = [out.head[0] + v[0] * e[1], out.head[1] + v[1] * e[1]]; if (Math.abs(e[2]) > 0.005 * L) out.mid = [0, 1].map((i) => (out.grip[i] + out.neck[i]) / 2 + v[i] * e[2]); }
    return out;
  });
}

/**
 * In slow motion the curve is stiff, and where the club speeds up or turns within a few pictures it runs beside a head that was found in plain sight, on its shaft. There it gives way, step by step, until
 * it is back at what was found. Not where what was found lies a leap away from what was found just before or after, much further than the club goes there: that is a shoe or a fold of the shirt.
 * v: how fast the head goes, off: where it was found from the hands, O: the curve, again(l): the curve anew, stiff as l says  @returns how stiff it ended up, or null when it never gave way
 */
function givingWay(club, fs, L, v, off, O, again) {
  const n = club.length, plain = (k) => club[k]?.sure || (club[k]?.seen && club[k].line?.q >= 0.6), soft = new Float32Array(n).fill(1), r = Math.max(2, Math.round(0.02 * fs)); let lam = null;
  const d = (A, k) => (k > 0 && k < n && A[k] && A[k - 1] ? Math.hypot(A[k][0] - A[k - 1][0], A[k][1] - A[k - 1][1]) / L : 0);
  for (let it = 0; it < 4; it++) {
    const past = (k) => plain(k) && O[k] && off[k] && Math.hypot(O[k][0] - off[k][0], O[k][1] - off[k][1]) > 0.03 * L, near = new Uint8Array(n); let some = false;
    for (let a = 0; a < n; a++) {
      if (!past(a)) continue; let b = a; for (let j = a + 1; j <= Math.min(n - 1, b + 3); j++) if (past(j)) b = j;
      let goes = 0; for (let k = a - 1; k <= b + 1; k++) goes = Math.max(goes, d(O, k)); if (Math.max(d(off, a - 1), d(off, a), d(off, b + 1), d(off, b + 2)) <= 3.5 * goes + 0.12) { some = true; near.fill(1, Math.max(0, a - r), Math.min(n, b + r + 1)); } a = b;
    }
    if (!some) break; near.forEach((x, k) => { if (x) soft[k] *= 1.6; }); lam = v.map((x, k) => lambdaFor(fs, Math.min(60, 5 + 2.5 * x) * soft[k])); O = again(lam);
  }
  return lam;
}

/** how fast the head goes about the hands in each frame, in clubs a second: the fastest within a sixtieth of a second either way */
function speeds(P, fs, L) {
  const n = P.length, r = Math.round(fs / 60), v = P.map((_, k) => { const i = Math.max(0, k - 1), j = Math.min(n - 1, k + 1), a = P[i], b = P[j]; return a && b && j > i ? (Math.hypot(b[0] - a[0], b[1] - a[1]) / (j - i) / L) * fs : 0; });
  return v.map((_, k) => { let m = 0; for (let j = Math.max(0, k - r); j <= Math.min(n - 1, k + r); j++) if (v[j] > m) m = v[j]; return m; });
}

/** How much of the swing the clubhead is outside the picture as it was filmed, 0 to 1, and whether it is so at address. tr: the track with its club, from, to: frames */
export function outOfPicture(tr, from, to) {
  const off = (k) => { const p = tr.club?.[k]?.head; if (!p) return false; const [x, y] = toFrame(tr.cam?.[k], p[0], p[1]); return x < 0 || y < 0 || x > tr.W || y > tr.H; };
  let n = 0; for (let k = from; k <= to; k++) if (off(k)) n++; return { share: n / Math.max(1, to - from + 1), address: off(from) };
}
