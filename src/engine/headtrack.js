// The clubhead through the stretches where the shaft line cannot be seen (down the line, slow motion).
//
// Down the line the shaft points at the camera going back (P2), near the top, coming down (P6) and after
// impact (P8): it shows as a stub a fraction of its length, or not at all, and the line solver
// (clubsolve.js) has nothing to go on there. Through impact it is a smear. The clubhead itself stays in
// view, and two things find it:
//  - by its look, where it moves a few pixels a frame (the top of a slow-motion swing): a patch around
//    it, matched frame to frame by normalised cross-correlation, forward from the frame where the shaft
//    went out of sight and backward from the frame where it came back;
//  - by what moves, where it is fast (the takeaway, the downswing, after impact): in the difference
//    between a frame and the frames either side the head is a bright blob and the still golfer drops out.
// The two, the direction the solver saw where it saw one, and a smooth curve through the frames either
// side are put together as the best path through the stretch (motionPath). Where none of them finds the
// head for more than a few frames, the solver's own drawing is left as it was.
//
// Things the follower must not do: settle on the scene behind the head when the head blurs (a patch of
// still background matches itself perfectly), take the moving hands or arms for the head, or make up a
// path where nothing was found. So patches are weighed by how much they differ from the scene without the
// golfer (the scene plate), blobs at the hands, arms and the golfer's head count for little, and a frame
// with nothing found is filled only on a short bridge.

import { sampler } from './club.js';
import { armCapsules, inCaps } from './clubsolve.js';
import { whittaker, lambdaFor } from './smooth.js';

const D2R = Math.PI / 180;

// the legs and feet, as capsules like the arms (see armCapsules): through impact the knees and hips move
// fast and the trail heel comes up, the head passes over them down the line, and a moving trouser leg or
// shoe is a bigger blob than the head
function legCapsules(f) {
  if (!f) return [];
  const caps = [];
  for (const [a, b, r] of [[23, 25, 0.3], [24, 26, 0.3], [25, 27, 0.22], [26, 28, 0.22], [29, 31, 0.5], [30, 32, 0.5]]) {
    const A = f[a], B = f[b];
    if (!A || !B || !((A[3] ?? 1) > 0.2) || !((B[3] ?? 1) > 0.2)) continue;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L > 2) caps.push([A[0], A[1], B[0], B[1], r * L]);
  }
  return caps;
}
// the short way round from angle b to angle a (degrees)
const angTo = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;

/**
 * Where the shaft meets the head along a seen line, at pixel resolution: the end of the run of thin-line
 * contrast that starts near the hands. The line solver measures how far a line runs in pieces of a few
 * centimetres; the head moves on from there.
 * @param gray grey frame (W*H), c { grip, head, theta } as drawn, L0 marked shaft length (px)
 * @returns [x, y] or null
 */
export function headAlongLine(gray, W, H, c, L0) {
  if (!c || !isFinite(c.theta)) return null;
  const S = sampler(gray, W, H), w0 = Math.min(7, Math.max(1.5, L0 * 0.011));
  const g = c.grip, L = Math.hypot(c.head[0] - g[0], c.head[1] - g[1]);
  let best = null;
  for (let da = -2; da <= 2; da += 0.5) {
    const t = (c.theta + da) * D2R, u = [Math.cos(t), Math.sin(t)], nn = [-u[1], u[0]];
    for (let ob = -6; ob <= 6; ob += 1.5) {
      const ox = g[0] + nn[0] * ob, oy = g[1] + nn[1] * ob;
      const r0 = Math.max(0.12 * L0, 0.3 * L), r1 = 1.25 * L0, cs = [];
      for (let r = r0; r <= r1; r += 1) {
        const x = ox + u[0] * r, y = oy + u[1] * r;
        const m = S(x, y), l = S(x + nn[0] * w0, y + nn[1] * w0), p = S(x - nn[0] * w0, y - nn[1] * w0);
        if (m !== m || l !== l || p !== p) break;
        cs.push(Math.max(0, Math.abs(m - (l + p) / 2) - 0.6 * Math.abs(l - p)));
      }
      if (cs.length < 20) continue;
      const sm = cs.map((_, i) => { let s = 0, q = 0; for (let j = Math.max(0, i - 2); j <= Math.min(cs.length - 1, i + 2); j++) { s += cs[j]; q++; } return s / q; });
      // the shaft's own contrast, from the near half of the line as drawn; the run ends where the
      // contrast stays below a fraction of it (the best prefix of contrast less that fraction)
      const ref = sm.slice(0, Math.max(10, Math.round(0.5 * (L - r0)))).sort((a, b) => a - b);
      const tau = 0.45 * ref[ref.length >> 1];
      let acc = 0, bestAcc = 0, end = -1;
      for (let i = 0; i < sm.length; i++) { acc += sm[i] - tau; if (acc > bestAcc) { bestAcc = acc; end = i; } }
      if (end < 0) continue;
      if (!best || bestAcc > best.s) best = { s: bestAcc, p: [ox + u[0] * (r0 + end), oy + u[1] * (r0 + end)] };
    }
  }
  return best ? best.p : null;
}

// a part of a frame at reduced size: { g, x0, y0, w, h, sc } (g in the reduced pixels)
function shrink(gray, W, box, sc) {
  const w = Math.floor((box[2] - box[0]) / sc), h = Math.floor((box[3] - box[1]) / sc), g = new Uint8ClampedArray(w * h);
  const a = 1 / (sc * sc);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      const bx = box[0] + x * sc, by = box[1] + y * sc;
      for (let j = 0; j < sc; j++) for (let i = 0; i < sc; i++) s += gray[(by + j) * W + bx + i];
      g[y * w + x] = s * a;
    }
  }
  return { g, x0: box[0], y0: box[1], w, h, sc };
}

/**
 * Follow one point (the head) through frames by weighted normalised cross-correlation.
 * frames: reduced images (shrink) in order; plate: the scene plate reduced the same way, or null.
 * Returns per step { p: [x, y] in analysis pixels, v: match } until the head is lost.
 */
function follow(frames, plate, p0, v0, rT) {
  const N = 2 * rT + 1, F0 = frames[0], sc = F0.sc, w = F0.w, h = F0.h;
  const tmpl = (g, cx, cy) => {
    const t = new Float32Array(N * N), wt = new Float32Array(N * N), X = Math.round(cx), Y = Math.round(cy);
    let fg = 0;
    for (let j = -rT; j <= rT; j++) for (let i = -rT; i <= rT; i++) {
      const x = Math.min(w - 1, Math.max(0, X + i)), y = Math.min(h - 1, Math.max(0, Y + j)), q = (j + rT) * N + i + rT;
      t[q] = g[y * w + x];
      wt[q] = plate ? Math.max(0.1, Math.min(1, Math.abs(g[y * w + x] - plate[y * w + x]) / 25)) : 1;
      fg += wt[q];
    }
    let sw = 0, m = 0;
    for (let q = 0; q < t.length; q++) { sw += wt[q]; m += wt[q] * t[q]; }
    m /= sw;
    let s = 0;
    for (let q = 0; q < t.length; q++) { t[q] -= m; s += wt[q] * t[q] * t[q]; }
    return { t, wt, sw, s: Math.sqrt(s), fg: fg / (N * N) };
  };
  const score = (g, T, cx, cy) => {
    if (cx - rT < 0 || cy - rT < 0 || cx + rT >= w || cy + rT >= h) return -2;
    let m = 0;
    for (let j = -rT; j <= rT; j++) for (let i = -rT; i <= rT; i++) m += T.wt[(j + rT) * N + i + rT] * g[(cy + j) * w + cx + i];
    m /= T.sw;
    let c = 0, s = 0;
    for (let j = -rT; j <= rT; j++) for (let i = -rT; i <= rT; i++) {
      const q = (j + rT) * N + i + rT, v = g[(cy + j) * w + cx + i] - m;
      c += T.wt[q] * v * T.t[q]; s += T.wt[q] * v * v;
    }
    return c / (Math.sqrt(s) * T.s + 1e-6);
  };
  const match = (g, T, px, py, R) => {
    const X = Math.round(px), Y = Math.round(py), M = 2 * R + 1, S = new Float32Array(M * M).fill(-2);
    let bv = -2, bx = X, by = Y;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const v = score(g, T, X + dx, Y + dy);
      S[(dy + R) * M + dx + R] = v;
      if (v > bv) { bv = v; bx = X + dx; by = Y + dy; }
    }
    const at = (x, y) => (Math.abs(x - X) <= R && Math.abs(y - Y) <= R ? S[(y - Y + R) * M + x - X + R] : -2);
    let fx = bx, fy = by;
    const l = at(bx - 1, by), r = at(bx + 1, by), u = at(bx, by - 1), d = at(bx, by + 1);
    if (l > -2 && r > -2) { const den = l - 2 * bv + r; if (den < 0) fx += Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / den)); }
    if (u > -2 && d > -2) { const den = u - 2 * bv + d; if (den < 0) fy += Math.max(-0.5, Math.min(0.5, (0.5 * (u - d)) / den)); }
    return { v: bv, x: fx, y: fy };
  };
  const out = [];
  let x = (p0[0] - F0.x0) / sc, y = (p0[1] - F0.y0) / sc, vx = v0[0] / sc, vy = v0[1] / sc;
  let key = tmpl(F0.g, x, y), prev = key;
  // a patch that hardly differs from the empty scene is not the head (the start was off it); and a head
  // moving more than about half its own size a frame is a smear whose look changes faster than it moves
  const fast = () => Math.hypot(vx, vy) > 0.6 * rT;
  if ((plate && key.fg < 0.2) || fast()) return out;
  for (let i = 1; i < frames.length; i++) {
    if (fast()) break;
    const g = frames[i].g, R = Math.min(2 * rT, Math.max(3, Math.ceil(1.5 * Math.hypot(vx, vy)) + 3));
    const a = match(g, key, x + vx, y + vy, R), b = match(g, prev, x + vx, y + vy, R);
    const m = a.v >= b.v ? a : b;
    const next = tmpl(g, m.x, m.y);
    // lost: a poor match, or one on the empty scene (a still patch of background matches itself)
    if (!(m.v >= 0.75) || (plate && next.fg < 0.2)) break;
    vx = 0.6 * vx + 0.4 * (m.x - x); vy = 0.6 * vy + 0.4 * (m.y - y);
    x = m.x; y = m.y;
    prev = next;
    if (a.v < 0.8) key = next;
    out.push({ p: [F0.x0 + x * sc, F0.y0 + y * sc], v: m.v });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The head from what moves. Where the head is a smear (the downswing, just after impact, the takeaway
// in a fast clip) a patch cannot follow it, but the head is the fastest thing in the picture: in
//   min(|frame k - frame k-d|, |frame k - frame k+d|)
// whatever is in its place in frame k only (the head, and faintly the shaft) shows bright and the still
// golfer and scene drop out. A compact bright blob there, within a club's length of the hands, is the
// head. Over a stretch of frames the head is the best path through those blobs that moves on from frame
// to frame about as the frames around it say (a Viterbi over places; the cost of a step is a squared
// distance, so the best way into every place comes from one distance transform, at any frame rate).

const BIG = 1e30;

// one-dimensional squared distance transform (lower envelope of parabolas), with the argmin:
// fo[q] = min_p fi[p] + a (q - p)^2 over the n entries at off, off + stride, ...
function dt1(fi, fo, ao, off, stride, n, a, v, z) {
  let k = -1;
  for (let q = 0; q < n; q++) {
    const fq = fi[off + q * stride];
    if (!(fq < 1e29)) continue;
    if (k < 0) { k = 0; v[0] = q; z[0] = -Infinity; z[1] = Infinity; continue; }
    let s;
    for (;;) {
      const p = v[k], fp = fi[off + p * stride];
      s = (fq + a * q * q - fp - a * p * p) / (2 * a * (q - p));
      if (s <= z[k]) k--; else break; // z[0] is -Infinity, so k stays >= 0
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  if (k < 0) { for (let q = 0; q < n; q++) { fo[off + q * stride] = BIG; ao[off + q * stride] = -1; } return; }
  for (let q = 0, j = 0; q < n; q++) {
    while (z[j + 1] < q) j++;
    const p = v[j];
    fo[off + q * stride] = fi[off + p * stride] + a * (q - p) * (q - p);
    ao[off + q * stride] = p;
  }
}

// the same over an S x S grid; src[c] is the cell the minimum at c came from
function dt2(f, S, a, out, src, T, AX, AY, v, z) {
  for (let y = 0; y < S; y++) dt1(f, T, AX, y * S, 1, S, a, v, z);
  for (let x = 0; x < S; x++) dt1(T, out, AY, x, S, S, a, v, z);
  for (let c = 0; c < S * S; c++) {
    const yy = AY[c];
    src[c] = yy < 0 ? -1 : yy * S + AX[yy * S + (c % S)];
  }
}

function integral(D, w, h, I) {
  for (let x = 0; x <= w; x++) I[x] = 0;
  for (let y = 0; y < h; y++) {
    let s = 0;
    I[(y + 1) * (w + 1)] = 0;
    for (let x = 0; x < w; x++) { s += D[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; }
  }
}

// a compact bright blob at (x, y): the mean over a head-sized square less the mean round it
function blob(I, w, h, x, y, r) {
  const sum = (x0, y0, x1, y1) => {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
    if (x1 <= x0 || y1 <= y0) return [0, 0];
    const W1 = w + 1;
    return [I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0], (x1 - x0) * (y1 - y0)];
  };
  const [si, ai] = sum(x - r, y - r, x + r + 1, y + r + 1);
  if (!ai) return 0;
  const [so, ao] = sum(x - 2 * r, y - 2 * r, x + 2 * r + 1, y + 2 * r + 1);
  return si / ai - (so - si) / Math.max(1, ao - ai);
}

/**
 * The head through frames a..b from what moves (see above). All positions in reduced pixels, the head's
 * relative to the hands.
 * @param o { F: k -> reduced frame or null, w, h, a, b, d: k -> frames apart for what moves, wm: k -> how far
 *   to trust what moves (0..1; little where the head hardly moves), hands: k -> [x, y], prior: k -> [dx, dy],
 *   pa, pb: [dx, dy] at a and b, rho: head size, rMin, rMax, sigV: how far the step from one frame to the
 *   next may differ from the prior's, sigP: how far the head may stray from the prior,
 *   obs: k -> { p: [dx, dy], w } | null (the head followed by its look), ray: k -> { u, w } | null (the
 *   direction the line solver saw) }
 * @returns { path: [[dx, dy]...], sup: [0..1...] } for a..b, or null
 */
function motionPath(o) {
  const { F, w, h, a, b, d, wm, hands, prior, pa, pb, rho, rMin, rMax, rNear, sigV, sigP, obs, ray, caps, pin } = o;
  const N = b - a + 1;
  if (N < 3) return null;
  const step = Math.max(1, Math.round(rho / 2));
  const M = Math.ceil(rMax / step), S = 2 * M + 1, NC = S * S;
  // the places are where the shaft meets the head (as the rest of the club is drawn); the blob that is
  // the head sits a little further out along the shaft, about a head's half width and a bit
  const px = new Float32Array(NC), py = new Float32Array(NC), valid = new Uint8Array(NC);
  const bx = new Float32Array(NC), by = new Float32Array(NC), wr = new Float32Array(NC);
  for (let c = 0; c < NC; c++) {
    px[c] = ((c % S) - M) * step; py[c] = (((c / S) | 0) - M) * step;
    const r = Math.hypot(px[c], py[c]);
    valid[c] = r >= rMin && r <= rMax ? 1 : 0;
    bx[c] = r > 0 ? px[c] * (1 + (1.25 * rho) / r) : 0; by[c] = r > 0 ? py[c] * (1 + (1.25 * rho) / r) : 0;
    // the hands and wrists move too, fast in the downswing: a blob close to them is as likely theirs
    wr[c] = 0.2 + 0.8 * Math.max(0, Math.min(1, (r - rMin) / Math.max(1, rNear - rMin)));
  }
  // how much each place looks like the head in each frame
  const E = [], maxes = [];
  const Dm = new Float32Array(w * h), I = new Float64Array((w + 1) * (h + 1));
  for (let j = 0; j < N; j++) {
    const k = a + j, dk = d(k), g = F(k), gp = F(k - dk), gn = F(k + dk), e = new Float32Array(NC);
    if (g && gp && gn) {
      for (let i = 0; i < w * h; i++) Dm[i] = Math.min(Math.abs(g[i] - gp[i]), Math.abs(g[i] - gn[i]));
      integral(Dm, w, h, I);
      const [hx, hy] = hands(k), cp = caps ? caps(k) : [], wk = wm(k);
      let mx = 0;
      for (let c = 0; c < NC; c++) {
        if (!valid[c]) continue;
        const X = Math.round(hx + bx[c]), Y = Math.round(hy + by[c]);
        // and the arms and the golfer's head (they move, and the golfer's head is a round blob)
        const v = blob(I, w, h, X, Y, rho) * wr[c] * wk * (cp.length && inCaps(cp, X, Y) ? 0.25 : 1);
        e[c] = v;
        if (v > mx) mx = v;
      }
      if (j > 0 && j < N - 1) maxes.push(mx);
    }
    E.push(e);
  }
  maxes.sort((x, y) => x - y);
  const ref = Math.max(1, maxes.length ? maxes[maxes.length >> 1] : 1);
  const wE = 4, wT = 4, wS = 2, s0 = rho, sT = 1.5 * rho;
  const ev = (j, c) => Math.min(1, Math.max(0, E[j][c] / ref));
  const support = (j, c) => {
    const k = a + j;
    let s = ev(j, c);
    const ob = obs(k);
    if (ob) s = Math.max(s, ob.w * Math.exp(-((px[c] - ob.p[0]) ** 2 + (py[c] - ob.p[1]) ** 2) / (2 * sT * sT)));
    const ry = ray(k);
    if (ry) {
      const al = px[c] * ry.u[0] + py[c] * ry.u[1], pe = px[c] * ry.u[1] - py[c] * ry.u[0];
      if (al > rMin) s = Math.max(s, 0.8 * ry.w * Math.exp(-(pe * pe) / (2 * rho * rho)));
    }
    return s;
  };
  const unary = (j, c) => {
    const k = a + j, pr = prior(k);
    let u = ((px[c] - pr[0]) ** 2 + (py[c] - pr[1]) ** 2) / (2 * sigP * sigP) - wE * ev(j, c);
    const ob = obs(k);
    if (ob) u -= wT * ob.w * Math.exp(-((px[c] - ob.p[0]) ** 2 + (py[c] - ob.p[1]) ** 2) / (2 * sT * sT));
    const ry = ray(k);
    if (ry) {
      const al = px[c] * ry.u[0] + py[c] * ry.u[1], pe = px[c] * ry.u[1] - py[c] * ry.u[0];
      if (al > rMin) u -= wS * ry.w * Math.exp(-(pe * pe) / (2 * rho * rho));
    }
    // a place the head is known to pass near (the ball at impact): pulls the path, but is no sign of the
    // head in the frame, so it adds nothing to how well the head was found
    const pn = pin ? pin(k) : null;
    if (pn) u -= wT * pn.w * Math.exp(-((px[c] - pn.p[0]) ** 2 + (py[c] - pn.p[1]) ** 2) / (2 * pn.s * pn.s));
    return u;
  };
  // the best path: soft start at pa, soft end at pb
  let Dp = new Float64Array(NC), Dn = new Float64Array(NC);
  for (let c = 0; c < NC; c++) Dp[c] = valid[c] ? ((px[c] - pa[0]) ** 2 + (py[c] - pa[1]) ** 2) / (2 * s0 * s0) : BIG;
  const back = [], out = new Float64Array(NC), src = new Int32Array(NC), T = new Float64Array(NC);
  const AX = new Int32Array(NC), AY = new Int32Array(NC), v = new Int32Array(S + 1), z = new Float64Array(S + 2);
  const aT = (step * step) / (2 * sigV * sigV);
  for (let j = 1; j < N; j++) {
    dt2(Dp, S, aT, out, src, T, AX, AY, v, z);
    const k = a + j, p0 = prior(k - 1), p1 = prior(k);
    const sx = Math.round((p1[0] - p0[0]) / step), sy = Math.round((p1[1] - p0[1]) / step);
    const bp = new Int32Array(NC).fill(-1);
    for (let c = 0; c < NC; c++) {
      Dn[c] = BIG;
      if (!valid[c]) continue;
      const qx = (c % S) - sx, qy = ((c / S) | 0) - sy;
      if (qx < 0 || qy < 0 || qx >= S || qy >= S) continue;
      const q = qy * S + qx;
      if (!(out[q] < 1e29)) continue;
      let u = unary(j, c);
      if (j === N - 1) u += ((px[c] - pb[0]) ** 2 + (py[c] - pb[1]) ** 2) / (2 * s0 * s0);
      Dn[c] = out[q] + u;
      bp[c] = src[q];
    }
    back.push(bp);
    const t = Dp; Dp = Dn; Dn = t;
  }
  let best = -1;
  for (let c = 0; c < NC; c++) if (Dp[c] < 1e29 && (best < 0 || Dp[c] < Dp[best])) best = c;
  if (best < 0) return null;
  const cells = new Int32Array(N);
  cells[N - 1] = best;
  for (let j = N - 1; j > 0; j--) {
    const pc = back[j - 1][cells[j]];
    if (pc < 0) return null;
    cells[j - 1] = pc;
  }
  return { path: Array.from(cells, (c) => [px[c], py[c]]), sup: Array.from(cells, (c, j) => support(j, c)) };
}

/**
 * Fill the club where the shaft was not seen, from the clubhead followed by its look (see above).
 * Works on tr.club as built by buildClub (grip, head, hands, theta, len, conf, flip) and rewrites the
 * frames of each stretch it fills. Full swings in slow motion (the head must move a few pixels a frame for
 * a patch to follow it); face on, only the stretches round impact (see below).
 * @param tr { club, clubL0, W, H, view }
 * @param getGray async (k) => grey frame k at analysis size
 * @param o { fs: frames per real second, plate: scene plate (W*H) or null }
 * @returns number of frames filled
 */
export async function followClubHead(tr, getGray, { fs, plate = null, minFs = 100, bridgeS = 0.02, kImp = -1, addrK = -1, dbg = null } = {}) {
  const club = tr.club, L0 = tr.clubL0, W = tr.W, H = tr.H;
  if (!club || !L0 || !(fs >= minFs)) return 0;
  const n = club.length;
  const conf = club.map((c) => (c ? c.conf : 0));
  // where the shaft was plain to see and long enough on screen for its end to be found (its end is read to
  // the pixel, see runEnd in clubsolve.js: a third of the club is plenty)
  const anchor = (k) => club[k] && !club[k].flip && conf[k] >= 0.85 && club[k].len >= 0.3;
  const gaps = [];
  // up to most of a second: the top of a slow backswing, with a pause, is easily half a second between
  // the last frame the shaft is seen going back and the first coming down
  const maxGap = Math.round(0.8 * fs);
  for (let a = -1, k = 0; k < n; k++) {
    if (!anchor(k)) continue;
    if (a >= 0 && k - a >= 3 && k - a <= maxGap) {
      let weak = false;
      for (let j = a + 1; j < k; j++) if (conf[j] < 0.5) { weak = true; break; }
      if (weak) gaps.push([a, k]);
    }
    a = k;
  }
  // face on the shaft lies across the picture and is seen all the way round, faint against trees at worst,
  // and the solver's line holds better than a followed head there (it carries on turning where the head is
  // lost in the leaves). It goes from sight only through impact, where it is a blur: face on, only the
  // stretches round impact are followed
  if (tr.view === 'fo') {
    const lo = kImp - Math.round(0.06 * fs), hi = kImp + Math.round(0.1 * fs);
    for (let i = gaps.length - 1; i >= 0; i--) if (!(kImp > 0 && gaps[i][1] >= lo && gaps[i][0] <= hi)) gaps.splice(i, 1);
  }
  if (!gaps.length) return 0;
  // at impact the head is back at the ball, where it sat at address (down the line within a tenth or so of
  // the club's length): a place to go through when the shaft is a smear either side of it
  const impHead = kImp > 0 && kImp < n && addrK >= 0 && club[addrK] && conf[addrK] >= 0.5 ? club[addrK].head : null;
  // through impact the head is at the ball between the last frame the shaft was seen coming down and the
  // first going on to the finish, so the curve is held at both ends and the middle: it is filled over a
  // longer stretch there (about a tenth of a second) than elsewhere
  const nearImp = (k) => impHead && Math.abs(k - kImp) <= Math.round(0.12 * fs);
  // the patch: about the size of a driver head; the frames reduced so it is about nine pixels across
  const sc = Math.max(1, Math.min(3, Math.round((0.05 * L0) / 9)));
  const rT = Math.max(5, Math.round((0.05 * L0) / sc));
  const lam = lambdaFor(fs, 25);
  // what moves: a blob about a head across; the step from frame to frame free to differ from the smooth
  // curve's by about this much (more frames a second, less it can differ)
  const rB = Math.max(2, Math.round((0.045 * L0) / sc));
  const sV = Math.max(0.03, Math.min(0.2, 0.04 * (480 / fs))) * L0;
  const hands = (k) => club[k].hands;
  // how far from the hands the head can be on screen, in lengths of the club as seen at address. Face on,
  // the club at address leans toward the camera and is seen shortened; after impact it lies across the
  // frame and reads up to about a quarter longer
  const faceOnView = tr.view === 'fo';
  const reach = faceOnView ? 1.4 : 1.2;
  let filled = 0;
  for (const [a, b] of gaps) {
    // the area the head can be in: the hands through the stretch, a club's length round
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (let k = a; k <= b; k++) { const p = hands(k); bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); }
    const bR = (reach - 0.1) * L0;
    const box = [Math.max(0, Math.floor(bx0 - bR)), Math.max(0, Math.floor(by0 - bR)), Math.min(W, Math.ceil(bx1 + bR)), Math.min(H, Math.ceil(by1 + bR))];
    box[2] = box[0] + Math.floor((box[2] - box[0]) / sc) * sc; box[3] = box[1] + Math.floor((box[3] - box[1]) / sc) * sc;
    if (box[2] - box[0] < 4 * rT * sc || box[3] - box[1] < 4 * rT * sc) continue;
    // the frames of the stretch, and a few either side for what moves (see motionPath)
    const red = new Map();
    let ha = null, hb = null, ok = true;
    for (let k = Math.max(0, a - 4); k <= Math.min(n - 1, b + 4); k++) {
      const g = await getGray(k);
      if (!g) { if (k >= a && k <= b) { ok = false; break; } continue; }
      if (k === a) ha = headAlongLine(g, W, H, club[a], L0);
      if (k === b) hb = headAlongLine(g, W, H, club[b], L0);
      red.set(k, shrink(g, W, box, sc));
    }
    if (!ok) continue;
    const frames = [];
    for (let k = a; k <= b; k++) frames.push(red.get(k));
    const pl = plate ? shrink(plate, W, box, sc).g : null;
    // the end of the seen line refines the solver's head by a few pixels; far from it, the line has faded
    // out along a fast shaft before its end and the solver's (measured over the whole clip) is the better
    const near = (p, c) => p && Math.hypot(p[0] - c.head[0], p[1] - c.head[1]) < 0.12 * L0;
    const pa = near(ha, club[a]) ? ha : club[a].head, pb = near(hb, club[b]) ? hb : club[b].head;
    // how the head was moving as it went out of sight and as it came back
    // (over a few frames: the head's place along a seen line is good to a few pixels, about what it moves
    // in a frame at the top of a slow-motion swing)
    const vel = (k, d) => {
      let j = 0;
      for (let t = 1; t <= 6; t++) { const kk = k - d * t; if (kk < 0 || kk >= n || !anchor(kk)) break; j = t; }
      return j ? [(club[k].head[0] - club[k - d * j].head[0]) / j, (club[k].head[1] - club[k - d * j].head[1]) / j] : [0, 0];
    };
    const vA = vel(a, 1), vB = vel(b, -1);
    const Fw = follow(frames, pl, pa, vA, rT);
    const Bw = follow(frames.slice().reverse(), pl, pb, vB, rT);
    const len = b - a - 1;
    if (dbg) dbg.push({ a, b, pa, pb, vA, vB, F: Fw.map((t) => [Math.round(t.p[0]), Math.round(t.p[1]), +t.v.toFixed(2)]), B: Bw.map((t) => [Math.round(t.p[0]), Math.round(t.p[1]), +t.v.toFixed(2)]) });
    const obs = new Array(len).fill(null), q = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const k = a + 1 + i, f = Fw[i], g = Bw[b - k - 1], s = (k - a) / (b - a);
      if (f && g) {
        const d = Math.hypot(f.p[0] - g.p[0], f.p[1] - g.p[1]);
        if (d < 0.06 * L0) { obs[i] = [f.p[0] * (1 - s) + g.p[0] * s, f.p[1] * (1 - s) + g.p[1] * s]; q[i] = Math.max(f.v, g.v); }
        else { const t = s <= 0.5 ? f : g; obs[i] = t.p; q[i] = t.v * 0.8; }
      } else if (f) { obs[i] = f.p; q[i] = f.v * (g ? 1 : 0.9); } else if (g) { obs[i] = g.p; q[i] = g.v * 0.9; }
    }
    const pinImp = impHead && kImp > a && kImp < b && conf[kImp] < 0.5;
    // the head relative to the hands, smoothed through the stretch, held at the frames either side and at
    // the frames inside it where the shaft was seen well enough to draw solid
    const m = Math.min(6, a, n - 1 - b);
    const k0 = a - m, k1 = b + m, N = k1 - k0 + 1;
    const vx = new Float64Array(N), vy = new Float64Array(N), wt = new Float64Array(N);
    // (face on, after impact, the shaft is a blur and the solver can settle on another line in the picture
    // at middling confidence, tens of degrees off: there only a clearly seen shaft holds the curve)
    const solid = (k) => conf[k] >= (faceOnView ? 0.85 : 0.5);
    for (let j = 0; j < N; j++) {
      const k = k0 + j, h = hands(k);
      if (k === a && pa) { vx[j] = pa[0] - h[0]; vy[j] = pa[1] - h[1]; wt[j] = 1e4; continue; }
      if (k === b && pb) { vx[j] = pb[0] - h[0]; vy[j] = pb[1] - h[1]; wt[j] = 1e4; continue; }
      if (solid(k)) { vx[j] = club[k].head[0] - h[0]; vy[j] = club[k].head[1] - h[1]; wt[j] = 50; continue; }
      const o = k > a && k < b ? obs[k - a - 1] : null;
      if (o) { vx[j] = o[0] - h[0]; vy[j] = o[1] - h[1]; wt[j] = 2 + 18 * Math.max(0, Math.min(1, (q[k - a - 1] - 0.75) / 0.2)); }
      else if (pinImp && k === kImp) { vx[j] = impHead[0] - h[0]; vy[j] = impHead[1] - h[1]; wt[j] = 10; }
    }
    let sx, sy;
    if (faceOnView) {
      // face on the club turns in the hands across the picture: the curve is drawn as a turn and a length
      // about them, not as a straight line between its ends, which would cut inside the arc and stand
      // nearly still half way along it
      const an = new Float64Array(N), rr = new Float64Array(N);
      let prev = null;
      for (let j = 0; j < N; j++) {
        if (!(wt[j] > 0)) continue;
        let t = Math.atan2(vy[j], vx[j]);
        if (prev !== null) t += 2 * Math.PI * Math.round((prev - t) / (2 * Math.PI));
        an[j] = t; rr[j] = Math.hypot(vx[j], vy[j]); prev = t;
      }
      const sa = whittaker(an, wt, lam), sr = whittaker(rr, wt, lam);
      sx = Array.from(sa, (t, j) => sr[j] * Math.cos(t)); sy = Array.from(sa, (t, j) => sr[j] * Math.sin(t));
    } else { sx = whittaker(vx, wt, lam); sy = whittaker(vy, wt, lam); }
    // the head through the stretch from what moves, held to the followed head where there is one, to the
    // line the solver saw, and near the smooth curve above
    const fr = frames[0], hR = (k) => [(hands(k)[0] - fr.x0) / sc, (hands(k)[1] - fr.y0) / sc];
    // what moves needs the head to have moved about its own size between the frames compared: they are
    // taken that far apart where the curve says the head is slow, and trusted less where it barely moves
    const spd = (k) => {
      const j = Math.max(k0 + 1, Math.min(k1, k)) - k0, h1 = hands(k0 + j), h0 = hands(k0 + j - 1);
      return Math.hypot(h1[0] + sx[j] - h0[0] - sx[j - 1], h1[1] + sy[j] - h0[1] - sy[j - 1]);
    };
    const headPx = rB * sc;
    const dOf = (k) => Math.max(1, Math.min(4, Math.round((1.2 * headPx) / Math.max(1e-3, spd(k)))));
    const wOf = (k) => Math.max(0.15, Math.min(1, ((spd(k) * dOf(k)) / headPx - 0.25) / 0.5));
    const mp = motionPath({
      F: (k) => (red.has(k) ? red.get(k).g : null), w: fr.w, h: fr.h, a, b, d: dOf, wm: wOf, hands: hR,
      prior: (k) => [sx[k - k0] / sc, sy[k - k0] / sc],
      pa: [(pa[0] - hands(a)[0]) / sc, (pa[1] - hands(a)[1]) / sc], pb: [(pb[0] - hands(b)[0]) / sc, (pb[1] - hands(b)[1]) / sc],
      rho: rB, rMin: (0.06 * L0) / sc, rMax: (reach * L0) / sc, rNear: (0.25 * L0) / sc, sigV: sV / sc, sigP: (0.4 * L0) / sc,
      caps: tr.lm ? (k) => [...armCapsules(tr.lm[k]), ...legCapsules(tr.lm[k])].map(([ax, ay, bx2, by2, r]) => [(ax - fr.x0) / sc, (ay - fr.y0) / sc, (bx2 - fr.x0) / sc, (by2 - fr.y0) / sc, r / sc]) : null,
      obs: (k) => {
        const o = k > a && k < b ? obs[k - a - 1] : null;
        if (!o) return null;
        return { p: [(o[0] - hands(k)[0]) / sc, (o[1] - hands(k)[1]) / sc], w: 0.5 + 0.5 * Math.max(0, Math.min(1, (q[k - a - 1] - 0.75) / 0.2)) };
      },
      pin: (k) => (pinImp && k === kImp ? { p: [(impHead[0] - hands(k)[0]) / sc, (impHead[1] - hands(k)[1]) / sc], w: 0.6, s: 3 * rB } : null),
      ray: (k) => {
        const c = club[k];
        if (k <= a || k >= b || !c || c.flip || !(conf[k] >= (faceOnView ? 0.85 : 0.3)) || !isFinite(c.theta)) return null;
        return { u: [Math.cos(c.theta * D2R), Math.sin(c.theta * D2R)], w: Math.min(1, conf[k]) };
      },
    });
    let mv = null;
    if (mp) {
      // smoothed lightly (the places are on a grid a quarter of a head apart), in analysis pixels
      const px = mp.path.map((p) => p[0] * sc), py = mp.path.map((p) => p[1] * sc);
      const ww = mp.sup.map((s) => 0.2 + s);
      ww[0] = ww[ww.length - 1] = 1e4;
      px[0] = pa[0] - hands(a)[0]; py[0] = pa[1] - hands(a)[1];
      px[px.length - 1] = pb[0] - hands(b)[0]; py[py.length - 1] = pb[1] - hands(b)[1];
      const qx = whittaker(px, ww, lambdaFor(fs, 30)), qy = whittaker(py, ww, lambdaFor(fs, 30));
      mv = mp.path.map((_, j) => ({ v: [qx[j], qy[j]], s: mp.sup[j] }));
    }
    if (dbg) dbg[dbg.length - 1].M = mv ? mv.map((m, j) => [Math.round(hands(a + j)[0] + m.v[0]), Math.round(hands(a + j)[1] + m.v[1]), +m.s.toFixed(2)]) : null;
    // a frame with nothing to go on is filled only on a short bridge between frames that had something
    // (a followed head, or a shaft seen solid): over a long one the curve is a guess, and the solver's
    // own drawing is left as it was
    // (impact counts as something: the head is at the ball then)
    const has = (k) => k <= a || k >= b || (pinImp && k === kImp) || (mv ? mv[k - a].s >= 0.35 || conf[k] >= 0.5 : solid(k) || !!obs[k - a - 1]);
    const bridge = Math.max(2, Math.round(bridgeS * fs)), bridgeImp = Math.max(bridge, Math.round(0.1 * fs));
    const bridgeAt = (k) => (nearImp(k) ? bridgeImp : bridge);
    const runOf = new Int32Array(b - a + 1);
    for (let k = a + 1; k < b;) {
      if (has(k)) { k++; continue; }
      let e = k; while (e < b && !has(e)) e++;
      for (let j = k; j < e; j++) runOf[j - a] = e - k;
      k = e;
    }
    let shift = 0, prevNew = false;
    for (let k = a + 1; k < b; k++) {
      const c = club[k], o = obs[k - a - 1], m = mv ? mv[k - a] : null;
      // from what moves: wherever the solver was unsure and the head was found, or nothing better was
      // (where nothing was found, only over a short bridge: further on the path is a guess)
      const take = m ? conf[k] < 0.85 && (m.s >= 0.35 || (conf[k] < 0.5 && runOf[k - a] <= bridgeAt(k))) : !solid(k) && (o || runOf[k - a] <= bridgeAt(k));
      if (!take) {
        if (isFinite(c.theta)) {
          c.theta += shift;
          if (prevNew) { const t = Math.round((club[k - 1].theta + angTo(c.theta, club[k - 1].theta) - c.theta) / 360); if (t) { c.theta += 360 * t; shift += 360 * t; } }
        }
        prevNew = false;
        continue;
      }
      const h = hands(k), v = m ? m.v : [sx[k - k0], sy[k - k0]], L = Math.hypot(v[0], v[1]);
      const qi = q[k - a - 1];
      // on the longer stretch through impact, where nothing was found, the frame is drawn faint: it is the
      // curve between frames that had something
      const far = runOf[k - a] > bridge || (pinImp && k === kImp);
      const cf = m ? (m.s >= 0.35 || !far ? Math.min(0.95, 0.35 + 0.6 * m.s) : 0.3) : o ? Math.min(0.95, 0.45 + 0.5 * Math.max(0, (qi - 0.75) / 0.2)) : far ? 0.3 : 0.5;
      const u = L > 1e-6 ? [v[0] / L, v[1] / L] : [Math.cos(c.theta * D2R), Math.sin(c.theta * D2R)];
      const sH = Math.hypot(c.hands[0] - c.grip[0], c.hands[1] - c.grip[1]);
      const lF = (L + sH) / L0, gp = sH * Math.min(1, lF);
      // the angle unwrapped next to the frame before, so the drawn angle carries on round
      let th = Math.atan2(u[1], u[0]) / D2R;
      const prev = club[k - 1].theta;
      if (isFinite(prev)) th = prev + angTo(th, prev);
      club[k] = {
        grip: [h[0] - u[0] * gp, h[1] - u[1] * gp], head: [h[0] + v[0], h[1] + v[1]], hands: h.slice(),
        theta: th, len: lF, conf: m ? cf : Math.max(c.conf, cf), followed: true,
        // filled over a short gap with nothing found in the picture: the club path does not count it as seen
        ...((m ? m.s < 0.35 : !o) ? { bridged: true } : {}),
        // a club seen nearly end on: kept as built by the display smoothing, which would otherwise swing it
        // round at the length of the frames either side (see smoothClub2D)
        ...(L < 0.35 * L0 ? { flip: true } : {}),
      };
      prevNew = true;
      filled++;
    }
    // the frames after carry on from the filled angle, whole turns apart from what the solver made of it
    if (prevNew) { const c0 = club[b - 1], cb = club[b]; shift += 360 * Math.round((c0.theta + angTo(cb.theta + shift, c0.theta) - cb.theta - shift) / 360); }
    if (shift) for (let k = b; k < n; k++) if (club[k] && isFinite(club[k].theta)) club[k].theta += shift;
  }
  return filled;
}
