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
export const NF = 19;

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
    const { w2, h2, ch, on, ii, thin, sm, is, sh, ih, G0 } = this, n = w2 * h2;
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
    for (let i = 0; i < n; i++) { const m = F.M[i]; if (!m) { thin[i] = 0; sm[i] = 0; sh[i] = 0; continue; }
      const z = (F.G[i] + 6) / (G0[i] + 6); sh[i] = z > 0.94 || z < 0.3 ? 0 : z > 0.88 ? ((0.94 - z) / 0.06) * 255 : z < 0.42 ? ((z - 0.3) / 0.12) * 255 : 255; // a shadow dims the ground, it does not black it out
      const a = thin[i], b = sm[i]; thin[i] = a <= 4 ? 0 : a >= 24 ? 255 : (a - 4) * 12.75; const q = b <= 6 ? 0 : b >= 46 ? 255 : (b - 6) * 6.375, c = F.A[i]; sm[i] = q < c ? q : c; }
    for (let y = 0; y < h2; y++) { let row = 0, r2 = 0, r3 = 0; const o = (y + 1) * (w2 + 1), up = y * (w2 + 1); for (let x = 0; x < w2; x++) { row += ch[y * w2 + x]; ii[o + x + 1] = ii[up + x + 1] + row; r2 += sm[y * w2 + x]; is[o + x + 1] = is[up + x + 1] + r2; r3 += sh[y * w2 + x]; ih[o + x + 1] = ih[up + x + 1] + r3; } }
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
   * 16 near an elbow, 17 near the golfer's own head, 18 near a foot: round things at the end of a line, too
   */
  score(hands, L, lm = null) {
    const { on, mask, thin, w2, h2 } = this, [hx, hy] = hands;
    // every straight line near the hands: running counts of samples in view and samples lit
    const S = 2 * LB + 1; const N = LTH * S * (LR + 1);
    if (!this.cv || this.cv.length !== N) { this.cv = new Float32Array(N); this.cl = new Float32Array(N); this.av = new Float32Array(N); this.al = new Float32Array(N); }
    const cv = this.cv, cl = this.cl, av = this.av, al = this.al, side = Math.max(2.2, 0.013 * L) / 2 + 1.2;
    for (let a = 0; a < LTH; a++) {
      const c = Math.cos(a * D2R), s = Math.sin(a * D2R), nx = -s, ny = c;
      for (let b = 0; b < S; b++) {
        const ob = (b - LB) * LBS * L, ox = (hx + nx * ob) / 2, oy = (hy + ny * ob) / 2; let vis = 0, lit = 0, avis = 0, alit = 0, o = (a * S + b) * (LR + 1);
        cv[o] = 0; cl[o] = 0; av[o] = 0; al[o] = 0;
        for (let q = 0; q < LR; q++) {
          const r = ((LR0 + q * LRS) * L) / 2, x = ox + c * r, y = oy + s * r, xi = Math.round(x), yi = Math.round(y);
          if (xi >= 3 && yi >= 3 && xi < w2 - 3 && yi < h2 - 3) {
            const m = on[yi * w2 + xi], p = on[Math.round(y + ny) * w2 + Math.round(x + nx)], n = on[Math.round(y - ny) * w2 + Math.round(x - nx)], open = !mask[yi * w2 + xi];
            avis++; if (open) vis++;
            if (m > 25 || p > 25 || n > 25) { // most of the picture is as it was
              const e = on[Math.round(y + ny * side) * w2 + Math.round(x + nx * side)], g = on[Math.round(y - ny * side) * w2 + Math.round(x - nx * side)];
              const line = Math.max(m, p, n) - 0.75 * Math.min(e, g) - 0.25 * Math.max(e, g), v = line > 90 ? 1 : line > 25 ? (line - 25) / 65 : 0;
              if (open) lit += v;
              alit += Math.max(thin[yi * w2 + xi], thin[Math.round(y + ny * 0.8) * w2 + Math.round(x + nx * 0.8)], thin[Math.round(y - ny * 0.8) * w2 + Math.round(x - nx * 0.8)]) / 255;
            }
          }
          o++; cv[o] = vis; cl[o] = lit; av[o] = avis; al[o] = alit;
        }
      }
    }
    const el = lm ? [lm[13], lm[14]] : [], hd = lm ? [[(lm[7][0] + lm[8][0]) / 2, (lm[7][1] + lm[8][1]) / 2]] : [], ft = lm ? [27, 28, 31, 32].map((j) => lm[j]) : [];
    const by = (x, y, P, r) => { let m = 0; for (const p of P) { const d2 = ((x - p[0]) ** 2 + (y - p[1]) ** 2) / (r * r); if (d2 < 6) { const v = Math.exp(-d2); if (v > m) m = v; } } return m; };
    const F = new Float32Array(TH * RN * NF), rho = 0.042 * L, LA = new Int16Array(TH * RN), LO = new Float32Array(TH * RN);
    for (let t = 0; t < TH; t++) {
      const th = t * 3 * D2R, c = Math.cos(th), s = Math.sin(th);
      for (let ri = 0; ri < RN; ri++) {
        const rr = RMIN + ri * RSTEP, r = rr * L, x = hx + c * r, y = hy + s * r, o = (t * RN + ri) * NF;
        F[o + 16] = by(x, y, el, 0.08 * L); F[o + 17] = by(x, y, hd, 0.13 * L); F[o + 18] = by(x, y, ft, 0.1 * L);
        const xi = Math.round(x / 2), yi = Math.round(y / 2), inn = xi >= 0 && yi >= 0 && xi < w2 && yi < h2;
        const B = this.box(x, y, rho);
        const outside = !inn || B !== B; F[o + 8] = outside ? 1 : 0; F[o + 6] = !outside && mask[yi * w2 + xi] ? 1 : 0;
        const b0 = outside ? 0 : B; F[o] = b0;
        const B2 = this.box(x, y, 2.3 * rho); F[o + 1] = B2 === B2 ? Math.max(0, (B2 * 5.29 - b0) / 4.29) : 0;
        const P = this.box(x + c * 2.6 * rho, y + s * 2.6 * rho, rho); F[o + 5] = P === P ? P : b0; // at the edge of the picture the club may well go on
        if (!outside) { const T = this.box(x, y, rho, this.is), T2 = this.box(x, y, 2.3 * rho, this.is); F[o + 11] = T; F[o + 12] = T2 === T2 ? Math.max(0, (T2 * 5.29 - T) / 4.29) : 0; F[o + 14] = this.box(x, y, rho, this.ih); }
        // the best line from beside the hands to this place, which may enter the head off its middle
        const q1 = Math.max(0, Math.min(LR, Math.floor((rr - 0.045 - LR0) / LRS) + 1)), q0 = Math.max(0, Math.floor(q1 * 0.62));
        let best = -1, bV = 0, bE = 0, bO = 0, bA = t * 3, besA = -1;
        if (q1 >= 2) for (let b = 0; b < S; b++) for (let e = -1; e <= 1; e++) {
          const ob = (b - LB) * LBS, off = ob + e * 0.035; if (Math.abs(off) > 0.7 * rr) continue;
          const a = ((Math.round((th - Math.asin(off / rr)) / D2R) % LTH) + LTH) % LTH, i0 = (a * S + b) * (LR + 1);
          const w = av[i0 + q1];
          if (w >= 0.25 * q1 && w >= 2) {
            const cov = al[i0 + q1] / w, we = w - av[i0 + q0], en = we >= 1 ? (al[i0 + q1] - al[i0 + q0]) / we : cov, sc = cov + 0.35 * en - 0.05 * Math.abs(b - LB) / LB;
            if (sc > besA) { besA = sc; F[o + 9] = cov; F[o + 10] = en; const qa = Math.min(LR, q1 + 3), qb = Math.min(LR, q1 + 8), wa = av[i0 + qb] - av[i0 + qa]; F[o + 13] = wa >= 1 ? (al[i0 + qb] - al[i0 + qa]) / wa : 0; const qc = Math.max(0, q1 - 5), wc = w - av[i0 + qc]; F[o + 15] = wc >= 1 ? (al[i0 + q1] - al[i0 + qc]) / wc : en; }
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

/** log-probability of the clubhead being at each place of one frame's grid, and of it being nowhere to be seen */
export function headEvidence(F, moving = 1) {
  const n = TH * RN, out = new Float32Array(n), { W, b, v, c, none } = HEAD_NET, NX = 39, x = new Float32Array(NX);
  x[17] = moving;
  let mx = none;
  for (let i = 0; i < n; i++) {
    const o = i * NF, B = F[o], Bo = F[o + 1], cov = F[o + 2], cE = F[o + 3], cN = F[o + 4], bey = F[o + 5], mk = F[o + 6], q = Math.sqrt(cN);
    x[0] = B; x[1] = Bo; x[2] = cov * q; x[3] = cE * q; x[4] = cN; x[5] = bey; x[6] = B * (1 - mk); x[7] = Math.min(B, cov); x[8] = mk; x[9] = Math.abs(F[o + 7]) * 10; x[10] = B * bey; x[11] = RMIN + (i % RN) * RSTEP; x[12] = cov * cE; x[13] = B * Bo; x[14] = B - bey; x[15] = Math.sqrt(B); x[16] = F[o + 8];
    x[18] = F[o + 9]; x[19] = F[o + 10]; x[20] = mk * x[18] * x[19]; x[21] = mk * B;
    const T = F[o + 11], pa = F[o + 13]; x[22] = T; x[23] = F[o + 12]; x[24] = pa; x[25] = T * x[18]; x[26] = T * x[19]; x[27] = x[18] * (1 - pa); x[28] = Math.sqrt(T);
    const sh = F[o + 14], la = F[o + 15]; x[29] = sh; x[30] = la; x[31] = sh * B; x[32] = la * B; x[33] = la * T; x[34] = F[o + 16]; x[35] = F[o + 17]; x[36] = F[o + 18]; x[37] = F[o + 16] * (1 - x[19]); x[38] = F[o + 18] * sh;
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
    const s = hf.score(h, L, this.lm[k]), e = headEvidence(s.F, w);
    // the likeliest places, each moved to the middle of its patch
    const c = [], lp = e.lp, used = new Uint8Array(TH * RN);
    for (let q = 0; q < 8; q++) {
      let bi = -1, bv = -Infinity; for (let i = 0; i < lp.length; i++) if (!used[i] && lp[i] > bv) { bv = lp[i]; bi = i; }
      if (bi < 0 || bv < e.none - 4) break;
      const t = Math.floor(bi / RN), r = RMIN + (bi % RN) * RSTEP, th = t * 3 * D2R, x = h[0] + Math.cos(th) * r * L, y = h[1] + Math.sin(th) * r * L;
      for (let tt = 0; tt < TH; tt++) { const dt = tt * 3 * D2R; for (let rr = 0; rr < RN; rr++) { const R = RMIN + rr * RSTEP; if (Math.hypot(Math.cos(dt) * R - Math.cos(th) * r, Math.sin(dt) * R - Math.sin(th) * r) < 0.1) used[tt * RN + rr] = 1; } }
      const z = hf.centre(x, y, L); if (!z || Math.hypot(z.x - x, z.y - y) > 0.13 * L) continue;
      c.push({ x: z.x, y: z.y, fill: z.fill, lp: bv, a: s.LA[bi], b: s.LO[bi], line: s.F[bi * NF + 2] });
    }
    this.out[k] = { hands: h, lp, none: e.none, cand: c };
  }
}

/** the golfer's height on screen, from hip to ankle as the body model places them (measured on rendered golfers of known height) */
export const golferPx = (f, view = 'fo') => Math.max(Math.hypot(f[23][0] - f[27][0], f[23][1] - f[27][1]), Math.hypot(f[24][0] - f[28][0], f[24][1] - f[28][1])) / (view === 'dtl' ? 0.457 : 0.427);
/** the size the finder works at: the long side at most 960 pixels, both sides even */
export const finderSize = (W, H) => { const r = Math.min(1, 960 / Math.max(W, H)); return { W: 2 * Math.round((W * r) / 2), H: 2 * Math.round((H * r) / 2) }; };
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

/**
 * The clubhead through the swing.
 * @param E per frame { hands, lp, none, cand } or null (HeadFinder)
 * @param o { view, dir: +1 when the target (face on) or the ball (down the line) is to the right on screen, W, H, L,
 *   s: pixels a metre at the golfer, fs, seedK, mark: [x, y] of the head in the marked frame, kImp, P: position -> frame, club, pin }
 * @returns per frame { x, y, d: direction hands -> head (golf frame), seen, conf, a, b }
 */
export function headPath(E, o) {
  const n = E.length, { P: S, nb, near } = sphere(), { W, H, L, fs, view } = o, fo = view === 'fo';
  const hands = E.map((e) => (e ? e.hands : null)); for (let k = 0, l = hands.find(Boolean); k < n; k++) l = hands[k] = hands[k] || l;
  // the camera: how much bigger things look a club length nearer the lens
  const cx = W / 2, cy = H / 2, f = o.f || 1.0 * Math.max(W, H), Dc = f / o.s; // metres
  const lie = (clubSpec(o.club, 'swing').lie - 7) * D2R, d0 = [0, Math.cos(lie), -Math.sin(lie)];
  // how much nearer the lens than the feet the hands are: known from the body when it was solved, else about this much
  const depth = (k) => { const v = o.handDepth?.[k]; return isNum(v) ? Math.max(-1.2, Math.min(1.2, v)) : fo ? 0.2 : 0; };
  const proj = (h, d, Lm, yH) => {
    const q0 = Dc / (Dc - yH), dep = fo ? d[1] : -d[0], q1 = Dc / (Dc - yH - Lm * dep), side = (fo ? d[0] : d[1]) * o.dir;
    return [cx + ((h[0] - cx) / q0 + side * Lm * o.s) * q1, cy + ((h[1] - cy) / q0 - d[2] * Lm * o.s) * q1];
  };
  // the club's true length: what makes its marked length on screen
  let Lm = L / o.s; for (let it = 0; it < 25; it++) { const p = proj(hands[o.seedK], d0, Lm, depth(o.seedK)), r = Math.hypot(p[0] - hands[o.seedK][0], p[1] - hands[o.seedK][1]); Lm *= Math.max(0.8, Math.min(1.25, L / (r || 1))); }
  // the direction at the mark: across the picture as marked, the rest from the lie
  const mk = o.mark, h0 = hands[o.seedK]; let dA = d0, bA = Infinity;
  for (let i = 0; i < NS; i++) { const p = proj(h0, S[i], Lm, depth(o.seedK)), e = Math.hypot(p[0] - mk[0], p[1] - mk[1]) / L + 0.15 * Math.acos(Math.min(1, dot3(S[i], d0))); if (e < bA) { bA = e; dA = S[i]; } }
  const at0 = { ...o.P }; if (isNum(at0.P9) && isNum(at0.P10)) at0.WRAP = at0.P9 + 0.6 * (at0.P10 - at0.P9); // it is round the back well before the golfer stands still
  const keys = GUIDE.filter(([p]) => isNum(at0[p])).map(([p, v]) => [at0[p], nrm(v || dA)]).sort((a, b) => a[0] - b[0]);
  const guide = (k) => { if (!keys.length) return dA; if (k <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [ka, a] = keys[i - 1], [kb, b] = keys[i]; return slerp3(a, b, (k - ka) / (kb - ka || 1)); } return keys[keys.length - 1][1]; };
  // one step every sixtieth of a second: finer steps are smaller than the sphere's points are apart
  const m = Math.max(1, Math.round(fs / 60)), ks = []; for (let k = o.seedK % m; k < n; k += m) ks.push(k); if (!ks.includes(o.seedK)) { ks.push(o.seedK); ks.sort((a, b) => a - b); }
  const at = (e, x, y) => { // the evidence at a point of the picture
    const dx = (x - e.hands[0]) / L, dy = (y - e.hands[1]) / L, r = (Math.hypot(dx, dy) - RMIN) / RSTEP, t = ((Math.atan2(dy, dx) / D2R + 360) % 360) / 3;
    if (r < 0 || r > RN - 1) return 0;
    const t0 = Math.floor(t) % TH, t1 = (t0 + 1) % TH, ft = t - Math.floor(t), r0 = Math.min(RN - 2, Math.floor(r)), fr = r - r0, v = e.lp;
    const a = v[t0 * RN + r0] * (1 - fr) + v[t0 * RN + r0 + 1] * fr, b = v[t1 * RN + r0] * (1 - fr) + v[t1 * RN + r0 + 1] * fr;
    // the clubhead is seen here, or it is here and hidden. There are some hundreds of places it could be, so one of them being half
    // as likely as "nowhere to be seen" already says a lot
    return Math.log1p(Math.exp(Math.min(30, a * (1 - ft) + b * ft - e.none + PLACES)));
  };
  // round the mark, as long as the hands stay where they were, so does the club (a waggle moves them)
  const still = new Float32Array(n).fill(1); for (const st of [-1, 1]) for (let k = o.seedK, far = 0; k >= 0 && k < n; k += st) { const h = hands[k]; far = Math.max(far, Math.hypot(h[0] - h0[0], h[1] - h0[1]) / L); still[k] = Math.min(1, Math.max(0, (far - 0.012) / 0.03)); if (still[k] >= 1) break; }
  const un = (k) => {
    const U = new Float32Array(NS), e = E[k]?.lp ? E[k] : null, g = guide(k), h = hands[k], zk = depth(k);
    for (let i = 0; i < NS; i++) {
      const p = proj(h, S[i], Lm, zk); let u = e ? -at(e, p[0], p[1]) : 0;
      const off = Math.acos(Math.max(-1, Math.min(1, dot3(S[i], g)))) / D2R; u += Math.min(4, 0.5 * (off / 50) ** 2);
      const dm = Math.hypot(p[0] - mk[0], p[1] - mk[1]) / L;
      if (k === o.seedK) u += Math.min(60, 0.5 * (dm / 0.03) ** 2); else if (still[k] < 1) u += (1 - still[k]) * Math.min(12, 0.5 * (dm / 0.06) ** 2);
      if (k === o.kImp) u += Math.min(5, 0.5 * (dm / (0.12 + 18 / fs)) ** 2); // the ball is met somewhere between two pictures
      if (o.pin && Math.abs(k - o.pin.k) < m) u += Math.min(40, 0.5 * (Math.hypot(p[0] - o.pin.head[0], p[1] - o.pin.head[1]) / L / 0.05) ** 2);
      U[i] = u;
    }
    return U;
  };
  let C = un(ks[0]); const back = [null];
  for (let q = 1; q < ks.length; q++) {
    const k = ks[q], kp = ks[q - 1], dt = (k - kp) / fs, gp = guide(kp), gk = guide(k), turn = Math.acos(Math.max(-1, Math.min(1, dot3(gp, gk)))) / D2R, nn = nrm(crs(gp, gk)), sg = 0.45 * turn + 260 * dt, reach = Math.min(75, 5 * sg), U = un(k), D = new Float32Array(NS).fill(1e9), bp = new Int16Array(NS);
    let cm = Infinity; for (let i = 0; i < NS; i++) if (C[i] < cm) cm = C[i];
    for (let i = 0; i < NS; i++) {
      const ci = C[i]; if (ci > cm + 30) continue;
      const j0 = turn < 0.5 ? i : near(rotAbout(S[i], nn, turn * D2R)), l = nb[j0];
      for (let z = 0; z < l.j.length && l.a[z] <= reach; z++) { const mv = Math.max(0, l.a[z] - DEAD), v = ci + Math.min(12.5, 0.5 * (mv / sg) ** 2), j = l.j[z]; if (v < D[j]) { D[j] = v; bp[j] = i; } }
    }
    for (let i = 0; i < NS; i++) D[i] += U[i];
    back.push(bp); C = D;
  }
  let e = 0; for (let i = 1; i < NS; i++) if (C[i] < C[e]) e = i;
  const st = new Array(ks.length); st[ks.length - 1] = e; for (let q = ks.length - 1; q > 0; q--) st[q - 1] = back[q][st[q]];
  // every frame: between the steps the club turns evenly, and where a patch of the head's kind lies near, that is the head
  const out = new Array(n), last = ks.length - 1;
  for (let k = 0, q = 0; k < n; k++) {
    while (q < last && ks[q + 1] <= k) q++;
    const a = S[st[q]], b = S[st[Math.min(last, q + 1)]], u = q < last ? Math.max(0, Math.min(1, (k - ks[q]) / (ks[q + 1] - ks[q]))) : 0, d = slerp3(a, b, u), p = proj(hands[k], d, Lm, depth(k));
    const ev = E[k]?.lp ? E[k] : null, move = q < last ? (Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) * m) / (ks[q + 1] - ks[q]) : 0, gate = Math.min(0.3, 0.12 + 0.2 * move);
    let best = null, bs = -Infinity;
    if (ev) for (const c of ev.cand) { const dd = Math.hypot(c.x - p[0], c.y - p[1]) / L; if (dd > gate) continue; const sc = c.lp - 3 * (dd / gate) ** 2; if (sc > bs) { bs = sc; best = c; } }
    const conf = best ? Math.max(0, Math.min(1, (best.lp - ev.none + 3) / 5)) * Math.max(0, Math.min(1, best.fill / 0.15)) : 0;
    out[k] = { x: best && conf > 0.2 ? best.x : p[0], y: best && conf > 0.2 ? best.y : p[1], px: p, d, seen: conf > 0.2, conf, a: best ? best.a : null, b: best ? best.b : 0, line: best ? best.line : 0 };
  }
  for (let k = 1, a = 0; k < n; k++) {
    if (E[k]?.skip) continue;
    for (let j = a + 1; j < k; j++) {
      const u = (j - a) / (k - a), A = out[a], B = out[k], ox = (A.x - hands[a][0]) * (1 - u) + (B.x - hands[k][0]) * u, oy = (A.y - hands[a][1]) * (1 - u) + (B.y - hands[k][1]) * u;
      out[j] = { ...out[j], x: hands[j][0] + ox, y: hands[j][1] + oy, seen: A.seen && B.seen, conf: Math.min(A.conf, B.conf) };
    }
    a = k;
  }
  return { path: out, Lm, cost: C[e], proj: (k, d) => proj(hands[k], d, Lm, depth(k)), hands, guide };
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
    c.hosel = c.head; c.shaftConf = c.conf; c.grip = [H[0] - (ox / m) * g, H[1] - (oy / m) * g]; c.head = head; c.theta = th; c.flip = false; c.seen = p.seen; c.conf = p.seen ? Math.max(0.5, p.conf) : Math.min(0.2, 0.2 * (p.conf / 0.2)); c.hands = H; c.d = p.d;
  }
  tr.headCentred = true;
  return tr;
}

/**
 * The club as drawn on the video. The offset from the hands to the head is smoothed, not the head itself: the hands move slowly
 * and the club turns about them. In the fast part every frame stands where it was found, there a jitter of a centimetre does not show.
 */
export function smoothHeads(club, fs, { anchors = [] } = {}) {
  const n = club.length, ok = (c) => c && c.hands && Number.isFinite(c.head[0]), off = club.map((c) => (ok(c) ? [c.head[0] - c.hands[0], c.head[1] - c.hands[1]] : null)), w = club.map((c) => (ok(c) ? (c.seen ? Math.max(0.3, c.conf) : 0.12) : 0));
  const H = robustSmooth(club.map((c) => (ok(c) ? c.hands.slice(0, 2) : null)), w.map((v) => (v ? 1 : 0)), lambdaFor(fs, 10), { anchors, floor: 1 }), O = robustSmooth(off, w, lambdaFor(fs, 9), { anchors, floor: 1.5 });
  const len = club.map((c, k) => (off[k] ? Math.hypot(...off[k]) : 0)).sort((a, b) => a - b), L = len[Math.floor(0.9 * (n - 1))] || 1;
  return club.map((c, k) => {
    if (!ok(c) || !H[k] || !O[k]) return null;
    let step = 0; for (const j of [k - 2, k - 1, k, k + 1]) if (off[j] && off[j + 1]) step = Math.max(step, Math.hypot(off[j + 1][0] - off[j][0], off[j + 1][1] - off[j][1]));
    const u = Math.max(0, Math.min(1, ((step / L) * fs - 2.5) / 3)), mix = (p, q) => [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
    const hd = mix(H[k], c.hands), o = mix(O[k], off[k]), m = Math.hypot(o[0], o[1]) || 1;
    const g = Math.hypot(c.hands[0] - c.grip[0], c.hands[1] - c.grip[1]) * Math.sign((c.hands[0] - c.grip[0]) * off[k][0] + (c.hands[1] - c.grip[1]) * off[k][1] || 1);
    return { grip: [hd[0] - (o[0] / m) * g, hd[1] - (o[1] / m) * g], head: [hd[0] + o[0], hd[1] + o[1]] };
  });
}
