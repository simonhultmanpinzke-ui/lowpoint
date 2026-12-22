// The club shaft through the whole swing, solved at once rather than frame by frame.
//
// Every frame scores each direction the shaft could point from the hands with a thin-line detector.
// The detector compares the brightness along a candidate line with the brightness just either side of
// it, a few centimetres of shaft at a time, over the whole length of the club: on a phone clip the shaft
// is a pixel or two wide and broken by compression, by the golfer's legs behind it and by motion blur,
// so no single point can be trusted but the run of a straight line can. Straight lines that are not the
// shaft are discounted:
//   - lines in the scene (the horizon, a net frame, an alignment stick) sit at the same pixels in an
//     earlier frame when the hands were elsewhere, and a shaft held in moving hands does not;
//   - the edges of the golfer's own arms are lines too, so the forearms and upper arms (from the body
//     model) are masked out, and a direction that runs back along a forearm is ruled unlikely.
// One dynamic-programming pass then picks a direction per frame, weighing that evidence against what
// is true of every golf swing:
//   - at the frame the golfer marked, the shaft is where they marked it;
//   - the club turns with the arms: from one frame to the next it keeps the turn the hands make around
//     the shoulders, plus or minus what the wrists add (the hinge going back, the release coming down);
//   - the shaft never folds back along a forearm (the wrist cannot bend that far);
//   - at impact it points where it pointed at address.
// A frame-by-frame tracker loses the shaft in the blur of the release and then locks onto a forearm;
// solving the whole swing at once lets the frames either side of the blur decide what happened in it.
// Where the shaft cannot be seen, the frame says so (low confidence) and the drawing fades.

import { sampler } from './club.js';
import { lowpass, fillGaps, isNum } from '../util/math.js';

const D2R = Math.PI / 180;
export const BIN = 2;               // degrees per direction bin
export const NB = 360 / BIN;
// along the shaft, in shaft lengths from the hands: samples, grouped into short pieces
const R0 = 0.1, R1 = 1.15, NS = 46, SEG = 4, NSEG = Math.floor(NS / SEG);

/** Line width and search geometry from the shaft length marked at address (analysis pixels). */
export function shaftGeometry(L0) {
  return { L0, w: Math.min(7, Math.max(1.5, L0 * 0.011)) };
}

/**
 * The parts of the golfer that draw straight edges near the hands, as capsules [ax, ay, bx, by, r] in
 * pixels: forearms (stopping short of the wrist, where the shaft starts) and upper arms.
 * f: landmarks [x, y, z, visibility] in pixels (MediaPipe order).
 */
export function armCapsules(f) {
  if (!f) return [];
  const caps = [];
  const seg = (a, b, from, to, rad) => {
    const A = f[a], B = f[b];
    if (!A || !B || !((A[3] ?? 1) > 0.2) || !((B[3] ?? 1) > 0.2)) return;
    const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
    if (!(L > 2)) return;
    caps.push([A[0] + dx * from, A[1] + dy * from, A[0] + dx * to, A[1] + dy * to, rad * L]);
  };
  seg(13, 15, 0, 0.7, 0.2); seg(14, 16, 0, 0.7, 0.2);   // forearms, elbow → most of the way to the wrist
  seg(11, 13, 0.1, 1, 0.22); seg(12, 14, 0.1, 1, 0.22); // upper arms
  // the head: a round dark-and-light blob with hard edges, right beside the shaft at the top
  const hd = [0, 7, 8].map((j) => f[j]).filter((p) => p && (p[3] ?? 1) > 0.3);
  if (hd.length >= 2 && f[11] && f[12]) {
    const cx = hd.reduce((a, p) => a + p[0], 0) / hd.length, cy = hd.reduce((a, p) => a + p[1], 0) / hd.length;
    let r = 0.25 * Math.hypot(f[11][0] - f[12][0], f[11][1] - f[12][1]);
    for (const p of hd) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy));
    caps.push([cx, cy, cx, cy, 1.6 * r]);
  }
  return caps;
}

export const inCaps = (caps, x, y) => {
  for (let i = 0; i < caps.length; i++) {
    const [ax, ay, bx, by, r] = caps[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const ex = ax + dx * t - x, ey = ay + dy * t - y;
    if (ex * ex + ey * ey < r * r) return true;
  }
  return false;
};

// A single frame tests hundreds of thousands of points against the
// same arm segments. Prepare the bounds and projection once per frame.
function prepareMask(caps) {
  return caps.map(([x,y,u,v,r])=>{
    const dx=u-x, dy=v-y;
    return {x,y,dx,dy,den:dx*dx+dy*dy||1,r2:r*r,
      left:Math.min(x,u)-r,right:Math.max(x,u)+r,
      top:Math.min(y,v)-r,bottom:Math.max(y,v)+r};
  });
}
function masked(caps,x,y) {
  for(let i=0;i<caps.length;i++){
    const a=caps[i];
    if(x<a.left || x>a.right || y<a.top || y>a.bottom) continue;
    const t=Math.max(0,Math.min(1,((x-a.x)*a.dx+(y-a.y)*a.dy)/a.den));
    const ex=a.x+a.dx*t-x, ey=a.y+a.dy*t-y;
    if(ex*ex+ey*ey<a.r2) return true;
  }
  return false;
}

/**
 * Score every shaft direction from the hands in one frame.
 * @param gray Float32Array (W*H), hands [x,y] in pixels, geo from shaftGeometry
 * @param refs earlier frames, most recent first: [{ g, hands }] (same size), for scene lines
 * @param caps body parts to ignore (armCapsules), or []
 * @returns { hands, sc, ext, off } sc: line strength per direction bin; ext: how far the line runs
 *   from the hands (px, NaN where it runs off the frame or is not seen); off: sideways offset of the
 *   best line from the hands (px)
 */
export function shaftProfile(gray, W, H, hands, geo, refs = [], caps = []) {
  const S = sampler(gray, W, H);
  caps = prepareMask(caps);
  const RS = refs.map((r) => ({ S: sampler(r.g, W, H), hands: r.hands }));
  const { L0, w } = geo;
  // the body model's wrists can be a few centimetres off in fast or crowded frames: search lines
  // that pass beside them too, coarse first, then fine around the best, mildly preferring close ones
  const B = 0.16 * L0 + 2;
  const cStep = Math.max(1.5, 1.5 * w), nC = 2 * Math.ceil(B / cStep) + 1;
  const fStep = cStep / 3;
  const r0 = R0 * L0, dr = ((R1 - R0) * L0) / (NS - 1);
  const minSeg = Math.ceil(0.45 * NSEG);
  const sc = new Float32Array(NB), ext = new Float32Array(NB), off = new Float32Array(NB);
  const wid = new Float32Array(NB), raw = new Float32Array(NB), sub = new Float32Array(NB);
  const cs = new Float32Array(NSEG), csBest = new Float32Array(NSEG), okBest = new Int8Array(NSEG);
  const ok = new Int8Array(NSEG);
  let c = 0, s = 0;
  const G = { r0, dr, B, minSeg };
  const line = (b, ww, keep, Sx = S) => lineScore(Sx, hands, c, s, b, ww, caps, G, keep ? cs : null, keep ? ok : null);
  for (let i = 0; i < NB; i++) {
    const th = i * BIN * D2R;
    c = Math.cos(th); s = Math.sin(th);
    const nx = -s, ny = c;
    let bc = -1, bb = 0;
    for (let o = 0; o < nC; o++) {
      const b = (o - (nC - 1) / 2) * cStep;
      const v = line(b, 1.4 * w, false);
      if (v > bc) { bc = v; bb = b; }
    }
    let bs = -1, bf = bb, bw = w;
    for (let o = -3; o <= 3; o++) {
      const b = bb + o * fStep;
      // a blurred shaft is a wider, fainter line
      for (const ww of [w, 2 * w]) {
        const v = line(b, ww, true);
        if (v > bs) { bs = v; bf = b; bw = ww; csBest.set(cs); okBest.set(ok); }
      }
    }
    // the same pixels in the latest earlier frame where the hands sat well to one side of this line
    const need = Math.max(4 * w, 0.08 * L0);
    raw[i] = bs;
    for (const r of RS) {
      if (Math.abs((hands[0] - r.hands[0]) * nx + (hands[1] - r.hands[1]) * ny) < need) continue;
      sub[i] = 0.9 * line(bf, bw, false, r.S);
      bs = Math.max(0, bs - sub[i]);
      break;
    }
    sc[i] = bs; off[i] = bf; wid[i] = bw;
    // extent: the end of the last piece where the line holds up, allowing short gaps (a leg behind
    // the shaft, a highlight); NaN where the line runs off the frame while still seen
    const thr = Math.max(2, 0.4 * bs);
    let last = -1, gap = 0, edge = false;
    for (let g = 0; g < NSEG; g++) {
      if (okBest[g] < 0) { if (last >= 0 && gap <= 2) edge = true; break; }
      if (okBest[g] === 1 && csBest[g] >= thr) { last = g; gap = 0; } else if (last >= 0) { gap++; if (gap > 2) break; }
    }
    ext[i] = last < 0 || edge ? NaN : r0 + ((last + 1) * SEG - 1) * dr;
    // the end to the sample, not the piece (a twelfth of the club: at 240 fps the length changes by a
    // fiftieth a frame, so whole pieces read it in steps): over the last piece and the one after it, the
    // cut that best parts samples as bright as the line from those that are not
    if (last >= 0 && !edge) {
      let mean = 0, nm = 0;
      for (let g = 0; g <= last; g++) if (okBest[g] === 1 && csBest[g] >= thr) { mean += csBest[g]; nm++; }
      const tau = (0.5 * mean) / Math.max(1, nm), ox = hands[0] + nx * bf, oy = hands[1] + ny * bf;
      const q0 = last * SEG, q1 = Math.min(NS, (last + 2) * SEG);
      let acc = 0, best = -Infinity, cut = (last + 1) * SEG;
      for (let q = q0; q < q1; q++) {
        const r = r0 + q * dr, x = ox + c * r, y = oy + s * r;
        const vm = S(x, y), vl = S(x + nx * bw, y + ny * bw), vp = S(x - nx * bw, y - ny * bw);
        if (vm !== vm || vl !== vl || vp !== vp) break;
        const v = caps.length && masked(caps, x, y) ? tau : Math.max(0, Math.abs(vm - (vl + vp) / 2) - 0.6 * Math.abs(vl - vp));
        acc += v - tau;
        if (acc > best) { best = acc; cut = q + 1; }
      }
      ext[i] = r0 + (cut - 1) * dr;
    }
  }
  return { hands: [hands[0], hands[1]], sc, ext, off, wid, raw, sub };
}

// mean contrast of a line's pieces: each piece compares its centre with its two sides, averaged over
// its samples first (noise cancels), so a faint broken shaft still adds up; a piece on an edge (one
// side brighter than the other) scores nothing. ok: 1 seen, 0 masked or off the frame
function lineScore(Sx, hands, c, s, b, ww, caps, G, cs, ok) {
  const nx = -s, ny = c, { r0, dr, B, minSeg } = G;
  const ox = hands[0] + nx * b, oy = hands[1] + ny * b;
  let acc = 0, valid = 0;
  for (let g = 0; g < NSEG; g++) {
    let m = 0, l = 0, p = 0, n = 0, out = false;
    for (let q = g * SEG; q < (g + 1) * SEG; q++) {
      const r = r0 + q * dr, x = ox + c * r, y = oy + s * r;
      const vm = Sx(x, y), vl = Sx(x + nx * ww, y + ny * ww), vp = Sx(x - nx * ww, y - ny * ww);
      if (vm !== vm || vl !== vl || vp !== vp) { out = true; break; }
      if (caps.length && masked(caps, x, y)) continue;
      m += vm; l += vl; p += vp; n++;
    }
    let v = 0;
    if (!out && n >= SEG - 1) {
      m /= n; l /= n; p /= n;
      v = Math.abs(m - (l + p) / 2) - 0.6 * Math.abs(l - p);
      if (v < 0) v = 0;
      acc += v; valid++;
      if (cs) { cs[g] = v; ok[g] = 1; }
    } else if (cs) { cs[g] = 0; ok[g] = out ? -1 : 0; }
  }
  // a line mostly off the frame or hidden scores little; one partly hidden is judged on what is seen
  return (acc / Math.max(valid, minSeg)) * (1 - 0.3 * (b / B) ** 2);
}

/**
 * The scene without the club: the per-pixel median of frames spread through the clip. The shaft is in
 * any one place for a small part of the swing, so it drops out; lines that stay put (the horizon, the
 * edge of a tree line against the sky, a net, the golfer's own legs) stay in. frames: grey images.
 */
export function scenePlate(frames) {
  const K = frames.length, N = frames[0].length, out = new Float32Array(N), v = new Float32Array(K);
  const mid = K >> 1;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < K; j++) v[j] = frames[j][i];
    // quickselect the middle value
    let lo = 0, hi = K - 1;
    while (lo < hi) {
      const piv = v[mid];
      let a = lo, b = hi;
      while (a <= b) {
        while (v[a] < piv) a++;
        while (v[b] > piv) b--;
        if (a <= b) { const t = v[a]; v[a] = v[b]; v[b] = t; a++; b--; }
      }
      if (b < mid) lo = a;
      if (mid < a) hi = b;
    }
    out[i] = v[mid];
  }
  return out;
}

/**
 * Discount lines that are in the scene plate at the same pixels: whatever the hands did. The check
 * against earlier frames in shaftProfile only works once the hands have moved across a line, which at
 * address, and where they travel along a scene line going back, they have not.
 * capsOf(k): the body parts masked in frame k (as passed to shaftProfile).
 */
export function sceneCorrect(prof, plate, W, H, geo, capsOf, wt = 0.9) {
  const S = sampler(plate, W, H), { L0 } = geo;
  const G = { r0: R0 * L0, dr: ((R1 - R0) * L0) / (NS - 1), B: 0.16 * L0 + 2, minSeg: Math.ceil(0.45 * NSEG) };
  // a hand-held phone (or a broadcast camera) drifts a few pixels: the line is looked for a little to
  // either side and a degree or two round in the plate. Only lines that could win are checked
  const reach = Math.max(8, 0.025 * L0), step = Math.max(1.5, reach / 5);
  for (let k = 0; k < prof.length; k++) {
    const p = prof[k];
    if (!p || !p.wid) continue;
    const caps = prepareMask(capsOf(k) || []);
    let mx = 0;
    for (let i = 0; i < NB; i++) mx = Math.max(mx, p.raw[i]);
    for (let i = 0; i < NB; i++) {
      let v = 0;
      if (p.raw[i] > 0.25 * mx) {
        for (let da = -1; da <= 1; da++) {
          const th = (i + da) * BIN * D2R, c = Math.cos(th), sn = Math.sin(th);
          for (let b = p.off[i] - reach; b <= p.off[i] + reach + 1e-6; b += step) v = Math.max(v, lineScore(S, p.hands, c, sn, b, p.wid[i], caps, G, null, null));
        }
      }
      p.sc[i] = Math.max(0, p.raw[i] - Math.max(p.sub[i], wt * v));
    }
  }
  return prof;
}

function median(a) {
  const b = Array.from(a).filter(isNum).sort((x, y) => x - y);
  return b.length ? b[b.length >> 1] : NaN;
}

const wrapBin = (i) => ((i % NB) + NB) % NB;
const angDiff = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

/**
 * Pick the shaft direction in every frame.
 * @param prof per-frame shaftProfile output (null where the golfer was not found)
 * @param o {
 *   theta0: shaft angle at the marked frame (deg, image coordinates), seedK,
 *   kImp: impact frame or -1, impTol: degrees of slack at impact,
 *   fs: frames per real second,
 *   arms(k): { leadFore:[elbow, wrist], trailFore:[elbow, wrist], leadArm:[shoulder, wrist],
 *              swing:[mid-shoulder, hands] } in px, or null
 * }
 * @returns { theta: unwrapped degrees per frame (refined), q: evidence per frame (1 = as clear as at address), bin, ref }
 */
export function solveShaft(prof, o) {
  const n = prof.length;
  const { theta0, seedK, fs } = o;
  const pin = o.pin && o.pin.k >= 0 && o.pin.k < n && isNum(o.pin.theta) ? o.pin : null, pinW = Math.max(1, Math.round(0.06 * fs));
  // evidence, normalised by how clearly the shaft showed where it was marked
  const med = prof.map((p) => (p ? median(p.sc) : NaN));
  const b0 = wrapBin(Math.round(theta0 / BIN));
  let ref = NaN;
  for (let k = Math.max(0, seedK - 2); k <= Math.min(n - 1, seedK + 2); k++) {
    const p = prof[k]; if (!p) continue;
    let m = 0; for (let d = -2; d <= 2; d++) m = Math.max(m, p.sc[wrapBin(b0 + d)]);
    if (!(m - med[k] <= ref)) ref = m - med[k];
  }
  const spread = median(prof.map((p, k) => (p ? Math.max(...p.sc) - med[k] : NaN)));
  if (!(ref > 0)) ref = spread;
  ref = Math.max(ref, 0.6 * (spread || 0), 1e-3);
  const q = prof.map((p, k) => (p ? Float32Array.from(p.sc, (v) => Math.min(1.5, Math.max(0, (v - med[k]) / ref))) : null));
  // the same without the cap: a crisp shaft saturates q over a few degrees either side of it, and the
  // strongest of those is where it lies (see climb below)
  const qr = prof.map((p, k) => (p ? Float32Array.from(p.sc, (v) => Math.max(0, (v - med[k]) / ref)) : null));
  // the evidence before the hands rule below, for the frames that rule gets wrong (see the rescue of hidden frames)
  const q0 = q.map((a) => (a ? Float32Array.from(a) : null));
  // The shaft runs through the hands. The profile searches lines well to the side of the body model's
  // wrists because in the blur of the downswing they can be several centimetres off; while the hands
  // move slowly (address, the top) the body model has them where they are, and a line that far beside
  // them is some other edge: the top of a shoulder, the brim of a cap behind the hands at the top. So
  // the allowance grows with hand speed, and with how far apart the two wrists are (both hands hold the
  // grip, so wrists well apart mean one of them is misplaced, often at the finish).
  if (o.arms && o.L0 && fs > 0) {
    const L0 = o.L0, hp = (k) => o.arms(k)?.swing?.[1] || null;
    for (let k = 0; k < n; k++) {
      const p = prof[k];
      if (!p || !q[k]) continue;
      const ka = Math.max(0, k - 2), kb = Math.min(n - 1, k + 2), a = hp(ka), b = hp(kb);
      const v = a && b && kb > ka ? (Math.hypot(b[0] - a[0], b[1] - a[1]) / L0) * (fs / (kb - ka)) : 8; // shaft lengths a second
      const ar = o.arms(k), wa = ar?.leadFore?.[1], wb = ar?.trailFore?.[1];
      const sep = wa && wb ? Math.hypot(wa[0] - wb[0], wa[1] - wb[1]) / L0 : 1;
      const lim = Math.min(0.16, Math.max(0.06 + 0.012 * v, 0.03 + 0.75 * sep)) * L0, fall = 0.04 * L0;
      for (let i = 0; i < NB; i++) {
        const e = Math.abs(p.off[i]) - lim;
        if (e > 0) { const f = Math.max(0, 1 - e / fall); q[k][i] *= f; qr[k][i] *= f; }
      }
    }
  }

  // the arm rules: a segment shorter than usual on screen points at the camera and is skipped
  const RULES = [['leadFore', 35, 1.2], ['trailFore', 30, 1.0], ['leadArm', 22, 0.6]];
  const seg = (k, name) => o.arms?.(k)?.[name] || null;
  const len = (f) => (f ? Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) : NaN);
  const p90 = (a) => { const b = a.filter(isNum).sort((x, y) => x - y); return b.length ? b[Math.floor(0.9 * (b.length - 1))] : NaN; };
  const typical = {};
  for (const name of ['leadFore', 'trailFore', 'leadArm', 'swing']) typical[name] = p90(Array.from({ length: n }, (_, k) => len(seg(k, name))));
  const pens = new Array(n);
  const armPen = (k) => {
    if (pens[k]) return pens[k];
    const pen = new Float32Array(NB);
    for (const [name, half, wt] of RULES) {
      const f = seg(k, name);
      if (!f || !(len(f) > 0.45 * typical[name])) continue;
      const dir = Math.atan2(f[0][1] - f[1][1], f[0][0] - f[1][0]) / D2R; // wrist -> elbow / shoulder
      for (let i = 0; i < NB; i++) {
        const d = Math.abs(angDiff(i * BIN, dir));
        if (d < half) pen[i] = Math.max(pen[i], wt * (1 - (d / half) ** 2));
      }
    }
    // a line that runs along a thigh or shin is the edge of a leg (face on, the trail leg lines up with
    // the hands through impact): the detected line itself, with its sideways offset, is checked
    const legs = o.arms?.(k)?.legs, p = prof[k];
    if (legs && p) {
      const L0 = o.L0 || 100;
      for (let i = 0; i < NB; i++) {
        const th = i * BIN * D2R, c = Math.cos(th), sn = Math.sin(th), nx = -sn, ny = c;
        const ox = p.hands[0] + nx * p.off[i], oy = p.hands[1] + ny * p.off[i];
        for (const [A, B] of legs) {
          const dl = Math.atan2(B[1] - A[1], B[0] - A[0]) / D2R;
          const da = Math.abs(angDiff(i * BIN, dl)), along = Math.min(da, 180 - da);
          if (along > 8) continue;
          // both ends of the leg segment beside the line, and the segment ahead of the hands, not behind
          const dA = Math.abs((A[0] - ox) * nx + (A[1] - oy) * ny), dB = Math.abs((B[0] - ox) * nx + (B[1] - oy) * ny);
          const tA = (A[0] - ox) * c + (A[1] - oy) * sn, tB = (B[0] - ox) * c + (B[1] - oy) * sn;
          if (Math.max(dA, dB) < 0.07 * L0 && Math.max(tA, tB) > 0.2 * L0) pen[i] = Math.max(pen[i], 0.9 * (1 - along / 8));
        }
      }
    }
    return (pens[k] = pen);
  };
  // how far the hands turned around the shoulders since the last frame (deg); the club keeps that turn
  const swingDir = (k) => {
    const f = seg(k, 'swing');
    if (!f || !(len(f) > 0.35 * typical.swing)) return NaN;
    return Math.atan2(f[1][1] - f[0][1], f[1][0] - f[0][0]) / D2R;
  };
  const turn = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    const a = swingDir(k - 1), b = swingDir(k);
    turn[k] = isNum(a) && isNum(b) ? angDiff(b, a) : 0;
  }

  // smooth turning about the arms' own turn, but any step is allowed: the drawn angle flips fast where
  // the shaft passes the camera's line of sight (down the line, at P2, P6 and P8), so a step beyond what
  // a club can turn in a frame pays a fixed extra instead of being ruled out
  const sigma = Math.max(2.5, 600 / fs);
  const lam = 0.08, cap = 10, phys = Math.min(170, Math.max(12, 3500 / fs));
  const trans = new Float32Array(NB);
  for (let d = 0; d < NB; d++) {
    const a = Math.abs(angDiff(d * BIN, 0));
    trans[d] = lam * Math.min(cap, (a / sigma) ** 2) + (a > phys ? 1 : 0);
  }
  // face on the club turns the same way as the arms and, with the wrists hinging going back and
  // releasing coming down, up to about three times as far; it never turns back against them. Down the
  // line the shaft passes the camera's line of sight and its drawn angle can flip, so there only the
  // symmetric rule above applies
  const faceOn = o.view === 'fo';
  const slack = Math.max(2, 150 / fs);
  const transFO = (dDeg, t) => {
    const a = Math.min(0.7 * t, 3 * t) - slack, b = Math.max(0.7 * t, 3 * t) + slack;
    let e = 0, wrong = false;
    // short of the arms' turn or back against it: the far end of that is a club turning the wrong way
    // round, which no swing does, so it is not capped like an over-quick turn is; nor is any quick turn
    // while the arms are all but still (at address, at the top), where the wrists do not flick the club
    if (dDeg < a) { e = a - dDeg; wrong = t >= 0; } else if (dDeg > b) { e = dDeg - b; wrong = t < 0; }
    const capE = wrong || Math.abs(t) < slack ? 40 : cap;
    return lam * Math.min(capE, (e / slack) ** 2) + (Math.abs(dDeg - t) > phys ? 1 : 0);
  };
  // while the hands stay near where they were at the marked frame (address, the first inches of the
  // takeaway) the club cannot have swung far from where it was marked: the clubhead leads the hands
  // going back, but by an angle that grows with how far they have moved, never in a jump. Without this a
  // strong line in the scene beside the hands (a bunker edge, a fence) can outscore a faint shaft over
  // the long still stretch at address
  const holdTol = new Float32Array(n).fill(Infinity);
  {
    const L0h = o.L0 || 100, hp = prof.map((p) => (p ? p.hands : null));
    const at = Math.max(0, Math.min(n - 1, seedK)), h0 = hp[at];
    if (h0) {
      const hx = lowpass(fillGaps(hp.map((h) => (h ? h[0] : NaN))), Math.min(6, 0.3 * fs), fs);
      const hy = lowpass(fillGaps(hp.map((h) => (h ? h[1] : NaN))), Math.min(6, 0.3 * fs), fs);
      const x0 = hx[at], y0 = hy[at];
      for (const dir of [1, -1]) {
        for (let k = at; k >= 0 && k < n; k += dir) {
          const d = Math.hypot(hx[k] - x0, hy[k] - y0) / L0h;
          if (!(d < 0.12)) break;
          holdTol[k] = 8 + 290 * d;
        }
      }
    }
  }
  // A shaft pointing nearly at or away from the camera shows short, and its angle on screen says little
  // about how the wrists hold it: down the line at the top a club across the line points at the target,
  // and on screen it lies back toward the shoulders, along the lead forearm and well round from the
  // arms, all of which the rules about the wrists would rule out. A clear line that passes through the
  // hands and ends well short of the club's length is that shaft, so those rules give way for it.
  const endOn = (k, i) => {
    const p = prof[k], qk = q[k];
    if (faceOn || !p || !qk || !o.L0) return 0;
    const e = p.ext[i] / o.L0;
    if (!isNum(e)) return 0;
    const short = Math.max(0, Math.min(1, (0.55 - e) / 0.2));
    const clear = Math.max(0, Math.min(1, (qk[i] - 0.4) / 0.3));
    const near = Math.max(0, Math.min(1, 1 - (Math.abs(p.off[i]) - 0.03 * o.L0) / (0.04 * o.L0)));
    return short * clear * near;
  };
  // the evidence comes and goes from frame to frame at the top (a blurred or blended frame shows nothing),
  // so a line seen end on counts for a few frames either side and a direction or two either way
  const eoRaw = new Array(n), eoCache = new Array(n), eoW = Math.max(1, Math.round(0.01 * fs));
  const eoR = (k) => eoRaw[k] || (eoRaw[k] = Float32Array.from({ length: NB }, (_, i) => endOn(k, i)));
  const eoAt = (k) => {
    if (eoCache[k]) return eoCache[k];
    const out = new Float32Array(NB);
    for (let kk = Math.max(0, k - eoW); kk <= Math.min(n - 1, k + eoW); kk++) {
      const r = eoR(kk);
      for (let i = 0; i < NB; i++) {
        const v = Math.max(r[i], r[wrapBin(i - 1)], r[wrapBin(i + 1)]);
        if (v > out[i]) out[i] = v;
      }
    }
    return (eoCache[k] = out);
  };
  const unary = (k) => {
    const U = new Float32Array(NB), qk = q[k], pen = armPen(k);
    for (let i = 0; i < NB; i++) {
      let u = (qk ? -qk[i] : 0) + pen[i] * (1 - eoAt(k)[i]);
      const da = angDiff(i * BIN, theta0);
      if (k === seedK) u += 6 * Math.min(1, (da / 6) ** 2);
      if (Math.abs(da) > holdTol[k]) u += Math.min(6, 3 * ((Math.abs(da) - holdTol[k]) / 8) ** 2);
      if (o._force) { const f = o._force(k); if (isNum(f) && Math.abs(angDiff(i * BIN, f)) > 6) u += 50; }
      // the club marked at the top: that frame is held to the mark, the frames either side drawn toward it
      // by less the further they are (the club moves slowest at the top, so the mark speaks for its neighbours)
      if (pin) {
        const dk = Math.abs(k - pin.k), dp = Math.abs(angDiff(i * BIN, pin.theta));
        if (dk === 0) { if (dp > 6) u += 50; } else if (dk <= pinW) { const tol = 8 + (dk / pinW) * 40; u += 2 * Math.min(1, (dp / tol) ** 2); }
      }
      if (k === o.kImp) u += 1.2 * Math.min(1, (da / (o.impTol || 40)) ** 2);
      U[i] = u;
    }
    return U;
  };
  // the arms' own direction through the swing, unwrapped, smoothed and filled where the body model is
  // unsure: the shaft is solved as the angle the wrists put between it and the arms
  let A = null;
  {
    const un = new Array(n).fill(NaN);
    let prev = NaN, nOk = 0;
    for (let k = 0; k < n; k++) {
      const a = swingDir(k);
      if (!isNum(a)) continue;
      un[k] = isNum(prev) ? prev + angDiff(a, prev) : a; prev = un[k]; nOk++;
    }
    if (nOk >= Math.max(3, 0.3 * n)) A = lowpass(fillGaps(un), Math.min(8, 0.3 * fs), fs);
  }
  const bin = new Int16Array(n);
  const theta = new Float64Array(n), qq = new Float32Array(n);
  const refine = (k) => {
    const i = bin[k], p = prof[k];
    let t = i * BIN;
    if (p) {
      const a = p.sc[wrapBin(i - 1)], b = p.sc[i], c = p.sc[wrapBin(i + 1)];
      const den = a - 2 * b + c;
      if (den < 0) t += BIN * Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
    }
    return t;
  };
  // Where the chosen direction sits on that saturated plateau the path settled there by smoothness
  // alone, a few degrees off the line; over the length of the shaft that is enough to miss its far end,
  // so the club is drawn at the wrong angle and short (down the line in the follow-through, against the
  // sky). There the direction moves to the strongest line within two bins either way, by the uncapped
  // evidence with the arm rules still applied.
  const climb = (k) => {
    const qk = q[k], rk = qr[k];
    if (!qk || !rk || qk[bin[k]] < 1.49) return;
    const pen = armPen(k), eo = eoAt(k), ev = (i) => rk[i] - pen[i] * (1 - eo[i]);
    let b = bin[k];
    for (let s = 0; s < 2; s++) {
      const l = wrapBin(b - 1), r = wrapBin(b + 1);
      const nb = ev(l) > ev(b) && ev(l) >= ev(r) ? l : ev(r) > ev(b) ? r : b;
      if (nb === b) break;
      b = nb;
    }
    bin[k] = b;
  };
  const k0 = Math.max(0, Math.min(n - 1, seedK));
  if (A) {
    // the wrists bend the shaft at most about 150 degrees either way from the line of the arms, so the
    // club can never run a whole turn ahead of them (or behind) the way an absolute angle can
    const PHI = 176, J0 = Math.round(PHI / BIN), NJ = 2 * J0 + 1;
    const hinge = new Float32Array(NJ);
    for (let j = 0; j < NJ; j++) { const a = Math.abs(j - J0) * BIN; hinge[j] = a > 145 ? 3 * ((a - 145) / (PHI - 145)) ** 2 : 0; }
    // and which side of the arms the shaft is on depends on the phase: going back and coming down it
    // trails them (the wrists hinge, then hold the lag), after impact it leads them (the release and
    // the fold of the finish). The way the arms turn going back gives the sense (either hand, either
    // camera side); near impact the two meet and the impact frame from the hands may be a frame out
    let sideOf = null;
    if (o.kImp >= 0 && o.kImp > k0) {
      let kTop = k0;
      for (let k = k0; k <= o.kImp; k++) if (Math.abs(A[k] - A[k0]) > Math.abs(A[kTop] - A[k0])) kTop = k;
      const sgn = A[kTop] >= A[k0] ? 1 : -1, nearImp = Math.max(1, Math.round(0.03 * fs));
      sideOf = (k, phi) => {
        // the short way round: down the line, in the follow-through the arms point almost at the camera and
        // the club can look nearly opposite them on screen, which is the club well ahead, not far behind
        phi = ((((phi + 180) % 360) + 360) % 360) - 180;
        let s = sgn * phi;
        // before impact down the line, a club hinged on round past the arms' line (across the line at the
        // top, seen end on) is still ahead of them, not behind
        if (!faceOn && k <= o.kImp && s <= -140) s += 360;
        const lim = Math.abs(k - o.kImp) <= nearImp ? 70 : 40;
        // after impact the club leads arms that keep turning the same way, which is what a face-on camera
        // sees; down the line the hands come back up the same side of the screen they went back on, so on
        // screen the arms reverse and the side the club is on says nothing there
        if (k > o.kImp && !faceOn) return 0;
        const e = k <= o.kImp ? -lim - s : s - lim;
        return e > 0 ? Math.min(3, 2 * (e / 40) ** 2) : 0;
      };
    }
    // the state is the shaft's angle from the arms; which side it is on is judged against the angle it
    // made with them at address (down the line the shaft points out to the ball, well off the arms)
    const aBin = Array.from(A, (a) => Math.round(a / BIN)), phiAddr = angDiff(theta0, A[k0]);
    const binAt = (k, j) => wrapBin(aBin[k] + j - J0);
    let Dp = new Float32Array(NJ);
    const side = (k, j) => (sideOf ? sideOf(k, (j - J0) * BIN + aBin[k] * BIN - A[k] - phiAddr) : 0);
    // the wrist rules weigh less on a shaft that shows end on (endOn)
    const wr = (k, j) => (hinge[j] + side(k, j)) * (1 - eoAt(k)[binAt(k, j)]);
    { const U = unary(0); for (let j = 0; j < NJ; j++) Dp[j] = U[binAt(0, j)] + wr(0, j); }
    // Down the line the shaft passes through the camera's line of sight (going back, coming down and
    // after impact): it points almost straight at or away from the lens, shrinks to a stub behind the
    // hands and comes out on the other side of them. Kept smooth frame to frame it would be swept round
    // at full length through whatever lines lie between, so there it may instead be hidden, for up to a
    // twentieth of a second, and come out of hiding at any angle. Not at the marked frame or at impact,
    // where it is in plain view.
    const NH = faceOn || o.hide === false ? 0 : Math.max(1, Math.round(0.05 * fs));
    // hiding pays as well as the clearest line in the frame would, up to a point: it wins only where no
    // line stands out (end on, every direction is faint), never against a clear shaft
    const hideAt = (k) => (q[k] ? -Math.min(0.4, 0.85 * Math.max(0.18, ...q[k])) : -0.18);
    // Going into hiding and coming out are paid once a run, while holding or turning the shaft is paid every
    // frame; above 60 fps a turn has more frames to pay for, so the once-only price grows with the rate too
    // (at 240 fps the early downswing, a plain line coming out from end on, was hidden instead)
    const hk = Math.max(1, fs / 60);
    const cIn = 0.5 * hk, cOut = 0.5 * hk, impHold = Math.max(1, Math.round(0.01 * fs));
    const noHide = (k) => Math.abs(k - k0) <= 2 || (o.kImp >= 0 && Math.abs(k - o.kImp) <= impHold) || (o._force && isNum(o._force(k))) || (pin && k === pin.k);
    let Dh = new Float32Array(NH).fill(Infinity);
    const backH = new Array(n);
    const backJ = new Array(n), Tc = new Float32Array(2 * NJ - 1);
    for (let k = 1; k < n; k++) {
      const U = unary(k), t = A[k] - A[k - 1], sh = aBin[k] - aBin[k - 1];
      // face on the club turns with the arms and never back against them; down the line the drawn angle
      // can swing fast where the shaft passes the line of sight, so there it is only kept smooth about them,
      // except while the arms are all but still (address, the start of the takeaway): then so is the club
      const still = Math.abs(t) < slack;
      for (let dj = 1 - NJ; dj < NJ; dj++) {
        const dTh = (sh + dj) * BIN, a = Math.abs(dTh - t);
        Tc[dj + NJ - 1] = faceOn ? transFO(dTh, t)
          : (still ? lam * Math.min(40, (a / slack) ** 2) : lam * Math.min(cap, (a / sigma) ** 2)) + (a > phys ? 1 : 0);
      }
      const Dn = new Float32Array(NJ), bp = new Int16Array(NJ);
      let hBest = Infinity, hArg = 0;
      for (let i = 0; i < NH; i++) if (Dh[i] < hBest) { hBest = Dh[i]; hArg = i; }
      for (let j = 0; j < NJ; j++) {
        let bv = Infinity, bj = j;
        for (let jp = 0; jp < NJ; jp++) {
          const v = Dp[jp] + Tc[j - jp + NJ - 1];
          if (v < bv) { bv = v; bj = jp; }
        }
        if (hBest + cOut < bv) { bv = hBest + cOut; bj = NJ + hArg; }
        Dn[j] = bv + U[binAt(k, j)] + wr(k, j); bp[j] = bj;
      }
      if (NH) {
        const Dhn = new Float32Array(NH).fill(Infinity), bh = new Int16Array(NH);
        if (!noHide(k)) {
          let pv = Infinity, pj = 0;
          for (let jp = 0; jp < NJ; jp++) if (Dp[jp] < pv) { pv = Dp[jp]; pj = jp; }
          const hu = hideAt(k);
          Dhn[0] = pv + cIn + hu; bh[0] = pj;
          for (let i = 1; i < NH; i++) { Dhn[i] = Dh[i - 1] + hu; bh[i] = NJ + i - 1; }
        }
        backH[k] = bh; Dh = Dhn;
      }
      backJ[k] = bp; Dp = Dn;
    }
    // the path back from the cheapest end state; states NJ.. are the hidden ones
    let sEnd = 0;
    for (let j = 1; j < NJ; j++) if (Dp[j] < Dp[sEnd]) sEnd = j;
    for (let i = 0; i < NH; i++) if (Dh[i] < (sEnd < NJ ? Dp[sEnd] : Dh[sEnd - NJ])) sEnd = NJ + i;
    const st = new Int16Array(n);
    st[n - 1] = sEnd;
    for (let k = n - 1; k > 0; k--) st[k - 1] = st[k] < NJ ? backJ[k][st[k]] : backH[k][st[k] - NJ];
    const hidden = Array.from(st, (v) => v >= NJ);
    // a hidden frame keeps the arm-relative angle of the frame before it (or after, at the start) for
    // the bookkeeping below; nothing is drawn from it
    const js = new Int16Array(n);
    let lastJ = -1;
    for (let k = 0; k < n; k++) if (!hidden[k]) { lastJ = st[k]; break; }
    for (let k = 0; k < n; k++) { if (!hidden[k]) lastJ = st[k]; js[k] = lastJ < 0 ? J0 : lastJ; }
    // Down the line in the downswing the shaft holds its angle on screen while the arms swing through a
    // quarter turn, and the body model's wrists trail the real hands by a few centimetres in the blur. The
    // path then prefers to hide the club for those frames, and it was drawn by joining the frames either
    // side: at the right angle but beside the real shaft, off by however far the wrists were out. Where
    // the club comes out of hiding pointing the way it went in (so it was never end on) and a plain line
    // runs that way in a hidden frame, even one further to the side of the wrists than the hands rule
    // allows, that line is the shaft: the frame is seen after all, at that line.
    const rescued = new Uint8Array(n);
    // The same where the path did not hide the shaft but let it turn on with the arms: at 240 fps holding
    // the shaft against the arms' quarter turn costs a little every frame, and the path followed the arms
    // off the line instead (a frame with no line under it, the shaft in plain view beside it). After a frame
    // seen at its angle, each next frame with next to nothing under its angle takes the plain line that
    // carries on from the last one, while there is one (before the rescue of hidden runs below, which starts from
    // the angle the shaft went in at, and again after it).
    const qAt = (k) => (rescued[k] ? q0[k][binAt(k, js[k])] : q[k] ? q[k][binAt(k, js[k])] : 0);
    const setBin = (k, bi) => {
      let j = bi - aBin[k] + J0;
      while (j < 0) j += NB; while (j >= NB) j -= NB;
      if (j >= NJ) j -= NB;
      if (j < 0 || j >= NJ) return false;
      js[k] = j; rescued[k] = 1;
      return true;
    };
    // a shaft seen in the frame beyond, turned most of the way round, has passed the line of sight in
    // between: at least one frame stays unseen for the flip to be drawn through (at 30 fps into impact)
    const flipNext = (k, dir, bi) => {
      const m = k + dir;
      return m >= 0 && m < n && !hidden[m] && qAt(m) >= 0.25 && Math.abs(angDiff(binAt(m, js[m]) * BIN, bi * BIN)) > 75;
    };
    const walkOn = () => {
      // Where the path picked an angle with next to nothing under it (under 0.1) and the frame's clearest
      // line, twice the plain-line bar, lies beside the hands, that line is the shaft (at 30 fps, coming
      // down out of the top, the path swung the shaft round with the arms to meet impact: dtl-30-1 frame 45,
      // a line of 0.88 at 250°, the path at 48° on 0.01)
      for (let k = 0; k < n; k++) {
        if (hidden[k] || !q[k] || !prof[k] || qAt(k) >= 0.1 || noHide(k)) continue; // not the mark, address or impact
        let best = 0, bi = -1;
        for (let i = 0; i < NB; i++) if (q0[k][i] > best && Math.abs(prof[k].off[i]) <= 0.2 * o.L0) { best = q0[k][i]; bi = i; }
        if (best < 0.5 || flipNext(k, 1, bi) || flipNext(k, -1, bi)) continue;
        // not a line that stays put while the shaft is seen elsewhere (a cap's brim beside still hands, the
        // edge of a body part): in a clearly seen frame within 0.1 s, at another angle, it shows as strongly
        let other = false;
        for (let j = Math.max(0, k - Math.round(0.1 * fs)); j <= Math.min(n - 1, k + Math.round(0.1 * fs)) && !other; j++) {
          if (j === k || hidden[j] || !q0[j] || !prof[j] || qAt(j) < 0.25) continue;
          other = Math.abs(angDiff(binAt(j, js[j]) * BIN, bi * BIN)) > 10 && q0[j][bi] >= 0.5 * best && Math.abs(prof[j].off[bi]) <= 0.2 * o.L0;
        }
        if (other) continue;
        setBin(k, bi);
      }
      // from each seen frame on, both ways
      for (const dir of [1, -1]) {
        for (let k0 = dir > 0 ? 1 : n - 2; k0 >= 0 && k0 < n; k0 += dir) {
          let k = k0;
          if (hidden[k] || hidden[k - dir] || !q[k] || qAt(k - dir) < 0.25 || qAt(k) >= 0.25) continue;
          let c = binAt(k - dir, js[k - dir]), off = prof[k - dir] ? prof[k - dir].off[c] : NaN;
          if (!isNum(off)) continue;
          for (; k >= 0 && k < n && !hidden[k] && q[k] && qAt(k) < 0.25; k += dir) {
            const p = prof[k], qk = q0[k];
            if (!p || !qk) break;
            // the same line: beside the hands where it was a frame ago (not another one at that angle, such
            // as a stripe in the background when the hands have moved far, at 30 fps)
            let best = -1, bi = c;
            for (let e = -2; e <= 2; e++) { const i = wrapBin(c + e); if (qk[i] > best && Math.abs(p.off[i]) <= 0.2 * o.L0 && Math.abs(p.off[i] - off) <= 0.05 * o.L0) { best = qk[i]; bi = i; } }
            if (best < 0.25 || flipNext(k, dir, bi)) break;
            off = p.off[bi];
            if (!setBin(k, bi)) break;
            c = bi;
          }
          k0 = k;
        }
      }
    };
    if (!faceOn && o.L0) walkOn();
    if (!faceOn && o.L0) {
      for (let a = 1; a < n - 1; a++) {
        if (!hidden[a] || hidden[a - 1]) continue;
        let b = a;
        while (b + 1 < n && hidden[b + 1]) b++;
        if (b + 1 >= n) break;
        const tA = binAt(a - 1, js[a - 1]) * BIN, d = angDiff(binAt(b + 1, st[b + 1]) * BIN, tA);
        if (Math.abs(d) <= 30) {
          for (let k = a; k <= b; k++) {
            const p = prof[k], qk = q0[k];
            if (!p || !qk) continue;
            const c = wrapBin(Math.round((tA + (d * (k - a + 1)) / (b - a + 2)) / BIN));
            let best = -1, bi = c;
            for (let e = -3; e <= 3; e++) { const i = wrapBin(c + e); if (qk[i] > best && Math.abs(p.off[i]) <= 0.2 * o.L0) { best = qk[i]; bi = i; } }
            if (best < 0.25) continue;
            let j = bi - aBin[k] + J0;
            while (j < 0) j += NB; while (j >= NB) j -= NB;
            if (j >= NJ) j -= NB;
            if (j < 0 || j >= NJ) continue;
            hidden[k] = false; js[k] = j; rescued[k] = 1;
          }
        } else {
          // the run ends in a flip (the shaft passes the line of sight), but it went into hiding a few
          // frames before it showed end on: while the same plain line still runs at the angle it went in
          // with, following it frame to frame, those frames are seen too
          let c = wrapBin(Math.round(tA / BIN));
          for (let k = a; k <= b; k++) {
            const p = prof[k], qk = q0[k];
            if (!p || !qk) break;
            let best = -1, bi = c;
            for (let e = -2; e <= 2; e++) { const i = wrapBin(c + e); if (qk[i] > best && Math.abs(p.off[i]) <= 0.2 * o.L0) { best = qk[i]; bi = i; } }
            if (best < 0.25) break;
            let j = bi - aBin[k] + J0;
            while (j < 0) j += NB; while (j >= NB) j -= NB;
            if (j >= NJ) j -= NB;
            if (j < 0 || j >= NJ) break;
            hidden[k] = false; js[k] = j; rescued[k] = 1; c = bi;
          }
        }
        a = b;
      }
    }
    if (!faceOn && o.L0) walkOn();
    if (o._dbg) {
      // the cost terms along the chosen path, for tuning
      o._dbg.total = sEnd < NJ ? Dp[sEnd] : Dh[sEnd - NJ]; o._dbg.terms = [];
      for (let k = 0; k < n; k++) {
        const U = unary(k), j = js[k], b = binAt(k, j);
        let tc = 0;
        if (k > 0) {
          const t = A[k] - A[k - 1], sh = aBin[k] - aBin[k - 1], dTh = (sh + j - js[k - 1]) * BIN, a = Math.abs(dTh - t);
          tc = faceOn ? transFO(dTh, t) : (Math.abs(t) < slack ? lam * Math.min(40, (a / slack) ** 2) : lam * Math.min(cap, (a / sigma) ** 2)) + (a > phys ? 1 : 0);
        }
        o._dbg.terms.push({ k, th: b * BIN, A: A[k], rel: (j - J0) * BIN, u: U[b], q: q[k] ? q[k][b] : 0, pen: armPen(k)[b], hinge: hinge[j], side: side(k, j), tc, hidden: hidden[k] });
      }
    }
    for (let k = 0; k < n; k++) { bin[k] = binAt(k, js[k]); if (!hidden[k]) climb(k); }
    // unwrapped: the arms' angle plus the wrists', refined on the evidence, turned to match the mark
    for (let k = 0; k < n; k++) { const base = (aBin[k] + js[k] - J0) * BIN; theta[k] = base + angDiff(refine(k), base); }
    const m = Math.round((theta0 - theta[k0]) / 360);
    for (let k = 0; k < n; k++) theta[k] += 360 * m;
    for (let k = 0; k < n; k++) qq[k] = hidden[k] ? 0 : rescued[k] ? Math.min(1, q0[k][bin[k]]) : q[k] ? q[k][bin[k]] - armPen(k)[bin[k]] * (1 - eoAt(k)[bin[k]]) : 0;
    if (pin) { theta[pin.k] = theta[pin.k] + angDiff(pin.theta, theta[pin.k]); qq[pin.k] = 1; }
    return { theta, q: qq, bin, ref, hidden, arms: A };
  }
  let D = unary(0);
  const back = new Array(n);
  for (let k = 1; k < n; k++) {
    const U = unary(k), Dn = new Float32Array(NB), bp = new Int16Array(NB);
    const sh = Math.round(turn[k] / BIN);
    let T = null;
    if (faceOn) {
      T = new Float32Array(NB);
      for (let d = 0; d < NB; d++) T[d] = transFO(angDiff(d * BIN, 0), turn[k]);
    }
    for (let i = 0; i < NB; i++) {
      let bv = Infinity, bi = i;
      for (let ip = 0; ip < NB; ip++) {
        const v = D[ip] + (T ? T[wrapBin(i - ip)] : trans[wrapBin(i - ip - sh)]);
        if (v < bv) { bv = v; bi = ip; }
      }
      Dn[i] = bv + U[i]; bp[i] = bi;
    }
    back[k] = bp; D = Dn;
  }
  let iEnd = 0;
  for (let i = 1; i < NB; i++) if (D[i] < D[iEnd]) iEnd = i;
  bin[n - 1] = iEnd;
  for (let k = n - 1; k > 0; k--) bin[k - 1] = back[k][bin[k]];
  for (let k = 0; k < n; k++) climb(k);

  // unwrap along the path from the marked frame, with sub-bin refinement on the evidence
  theta[k0] = theta0 + angDiff(refine(k0), theta0);
  for (let k = k0 + 1; k < n; k++) theta[k] = theta[k - 1] + angDiff(refine(k), theta[k - 1]);
  for (let k = k0 - 1; k >= 0; k--) theta[k] = theta[k + 1] + angDiff(refine(k), theta[k + 1]);
  for (let k = 0; k < n; k++) qq[k] = q[k] ? q[k][bin[k]] - armPen(k)[bin[k]] * (1 - eoAt(k)[bin[k]]) : 0;
  if (pin) { theta[pin.k] = theta[pin.k] + angDiff(pin.theta, theta[pin.k]); qq[pin.k] = 1; }
  return { theta, q: qq, bin, ref };
}

/**
 * How long the shaft looks face on at screen angle th (deg), as a fraction of its true length. The club
 * swings on a plane tilted away from a face-on camera, so a shaft pointing along the target line shows
 * its full length and one pointing up or down the plane shows cos(tilt) of it.
 */
export function faceOnLength(th, tilt = 37, near = 0) {
  const c = Math.cos(tilt * D2R), t = th * D2R;
  const l = 1 / Math.sqrt(Math.cos(t) ** 2 + (Math.sin(t) / c) ** 2);
  // `near`: how much nearer the lens the shaft's middle comes, as a share of the hands' distance, when the club
  // points straight down the plane at the ball (and that much farther pointing straight up it). Up the plane
  // in the picture is up on the screen (y down), so the club's reach up the plane is -l·sin(th)/c
  return near ? l / (1 - near * l * Math.sin(t) / c) : l;
}

/**
 * The drawn club per frame from the solved directions: anchored to the (smoothed) hands so the shaft
 * and the hand dots move as one, with the sideways offset and the visible length smoothed over time.
 * Face on, the visible length follows the swing plane (faceOnLength) from the length marked at address;
 * down the line it comes from how far the line runs in the frame, held to the marked length at address.
 * @param o { L0, sH: grip top to hands along the shaft at address (px), fs, mode, hands(k) -> [x,y] smoothed,
 *   view: 'fo'|'dtl', seedK, theta0, kImp: impact frame or -1 }
 */
export function buildClub(prof, sol, o) {
  const n = prof.length;
  const { L0, sH, fs, mode } = o;
  const pin = o.pin && o.pin.k >= 0 && o.pin.k < n && isNum(o.pin.theta) ? o.pin : null;
  const keep = (k) => (prof[k] && sol.q[k] >= 0.22) || (pin && k === pin.k);
  const th = Array.from(sol.theta, (t, k) => (keep(k) ? t : NaN));
  if (th.every((v) => !isNum(v))) th[0] = sol.theta[0];
  const fcA = mode === 'putt' ? 8 : 28;
  const bS = [], lnS = [];
  for (let k = 0; k < n; k++) {
    const p = prof[k], h = o.hands(k);
    if (!p || !keep(k) || !h) { bS.push(NaN); lnS.push(NaN); continue; }
    const t = sol.theta[k] * D2R, u = [Math.cos(t), Math.sin(t)], nn = [-u[1], u[0]];
    const ob = p.off[sol.bin[k]];
    const O = [p.hands[0] + nn[0] * ob, p.hands[1] + nn[1] * ob];
    bS.push((O[0] - h[0]) * nn[0] + (O[1] - h[1]) * nn[1]);
    const e = p.ext[sol.bin[k]];
    lnS.push(isNum(e) && sol.q[k] >= 0.3 ? (e + sH) / L0 : NaN);
  }
  if (pin) {
    // the marked frame: the angle and the length on screen are the mark's
    const k = pin.k;
    th[k] = sol.theta[k];
    if (!isNum(bS[k])) bS[k] = 0;
    lnS[k] = pin.len;
  }
  if (bS.every((v) => !isNum(v))) bS[0] = 0;
  if (lnS.every((v) => !isNum(v))) lnS[0] = 1;
  const sk = Math.max(0, Math.min(n - 1, o.seedK ?? -1));
  const dtl = o.view !== 'fo' && mode !== 'putt';
  const qOut = Array.from(sol.q);
  // Down the line, a gap between two seen frames across which the drawn angle turns most of the way
  // round is the shaft passing the camera's line of sight (see solveShaft): its end comes straight
  // through the hands, shrinking and growing again. There the head is interpolated in the picture, not
  // by angle, and the seen stretches either side are smoothed each on their own.
  let flips = [];
  const findFlips = () => {
    const f = [];
    let a = -1;
    for (let k = 0; k < n; k++) {
      if (!isNum(th[k])) continue;
      if (a >= 0 && k - a > 1 && Math.abs(angDiff(th[k], th[a])) > 75) f.push([a, k]);
      a = k;
    }
    return f;
  };
  if (dtl) {
    // a faint line seen for a moment between two flips is something else: the shaft cannot swing out
    // from end on to a new angle and back end on again in a few hundredths of a second
    const island = Math.max(1, Math.round(0.05 * fs));
    for (let it = 0; it < 8; it++) {
      flips = findFlips();
      let changed = false;
      for (let i = 0; i + 1 < flips.length; i++) {
        const s0 = flips[i][1], s1 = flips[i + 1][0];
        if (s1 - s0 + 1 > island) continue;
        let qm = 0;
        for (let k = s0; k <= s1; k++) qm = Math.max(qm, sol.q[k]);
        if (qm >= 0.6) continue;
        for (let k = s0; k <= s1; k++) { th[k] = NaN; bS[k] = NaN; lnS[k] = NaN; qOut[k] = 0; }
        changed = true;
      }
      if (!changed) break;
    }
  }
  const lnRaw = lnS.slice(); // the run as measured in each frame, before the median and the smoothing below
  if (dtl) {
    // the line's run is measured afresh every frame and now and then carries on past the head along
    // whatever lies beyond it; the length on screen changes smoothly, so each frame takes the median of
    // the seen frames around it, over 0.015 s either side. At 30 fps that is no neighbours: a frame either
    // side spans 0.07 s, over which the shaft can go from full length to a stub (into the finish), and the
    // median held the last seen frame long
    const W = Math.round(0.015 * fs), raw = lnS.slice();
    for (let k = 0; k < n; k++) {
      if (!isNum(raw[k])) continue;
      const w = [];
      for (let j = Math.max(0, k - W); j <= Math.min(n - 1, k + W); j++) if (isNum(raw[j])) w.push(raw[j]);
      w.sort((a, b) => a - b);
      // For a single missing sample, trust a short reading only when
      // the two neighbours on the visible side predict the same trend
      // through the gap. Otherwise retain the robust upper median.
      if (w.length === 2 && W === 1) {
        const d = isNum(raw[k - 1]) ? 1 : -1;
        const a = raw[k - 2*d], b = raw[k - d], c = raw[k], e = raw[k + 2*d];
        if (isNum(a) && isNum(e) && c < b && e < c && a > b &&
            Math.abs(c - (b + (e - b) / 3)) < 0.02 &&
            Math.abs((a - b) - (b - c)) < 0.03) continue;
      }
      lnS[k] = w[w.length >> 1];
    }
  }
  const bF = lowpass(fillGaps(bS), 8, fs);
  const segs = [];
  { let s0 = 0; for (const [a, b] of flips) { segs.push([s0, a]); s0 = b; } segs.push([s0, n - 1]); }
  if (dtl && o.seedK >= 0 && o.seedK < n) {
    for (let k = Math.max(0, sk - 2); k <= Math.min(n - 1, sk + 2); k++) lnS[k] = 1;
    // and while the hands have not left their address spot, nor has the club: it is as long as marked
    const h0 = o.hands(sk);
    if (h0 && isNum(o.theta0)) {
      for (const dir of [-1, 1]) {
        for (let k = sk + dir; k >= 0 && k < n; k += dir) {
          const h = o.hands(k);
          if (!h || Math.hypot(h[0] - h0[0], h[1] - h0[1]) > 0.06 * L0) break;
          // but the clubhead leads the hands going back: the shaft turns toward the lens and shortens on screen
          // before the hands have gone far (down the line, a third shorter a twentieth of a second before it
          // points at the lens). A clear frame measured short, with the next one out shorter still or gone from
          // sight (end on), is that, and ends the hold: held at its marked length there, the club was drawn a
          // third too long and came through the hands late (2026-12-18 scoreboard: measured runs within 0.03 of
          // the truth). A lone short reading among long ones (the run now and then stops short) does not
          const short = (j) => j >= 0 && j < n && sol.q[j] >= 0.4 && isNum(lnRaw[j]) && lnRaw[j] < 0.9;
          const gone = (j) => j >= 0 && j < n && !(sol.q[j] >= 0.22);
          if (short(k) && ((short(k + dir) && lnRaw[k + dir] < lnRaw[k]) || gone(k + dir))) break;
          if (isNum(th[k]) && Math.abs(angDiff(th[k], o.theta0)) < 15) lnS[k] = 1;
        }
      }
    }
  }
  // at impact the shaft is back about where it was at address, and about as long on screen; the far end
  // of a shaft that fast is a faint smear that stops the measured line short
  if (dtl && o.kImp >= 0 && o.kImp < n && isNum(o.theta0)) {
    const w = Math.max(1, Math.round(0.01 * fs));
    for (let k = Math.max(0, o.kImp - w); k <= Math.min(n - 1, o.kImp + w); k++) {
      if (isNum(th[k]) && Math.abs(angDiff(th[k], o.theta0)) < 25) lnS[k] = Math.max(isNum(lnS[k]) ? lnS[k] : 0, 0.95);
    }
  }
  const shown = th.map(isNum); // the frames the shaft was seen in (before the tail below is filled)
  // After the last frame the shaft was seen in, a full swing's club does not stop dead: it carries on round
  // into the finish, slowing as it goes. Holding the last seen angle froze the club in mid follow-through
  // while the hands went on. So the unseen tail keeps the turning speed it had and loses it steadily
  // (about a sixth of a second to spend most of it), never more than 210 degrees in all.
  if (mode !== 'putt' && fs > 0) {
    let a = n - 1;
    while (a >= 0 && !isNum(th[a])) a--;
    if (a >= 2 && a < n - 1 && (!(o.kImp >= 0) || a >= o.kImp)) {
      let b = a - 1;
      const back = Math.max(1, Math.round(0.07 * fs));
      for (let k = a - 1; k >= Math.max(0, a - back); k--) if (isNum(th[k])) b = k;
      const w = isNum(th[b]) && b < a ? (th[a] - th[b]) / (a - b) : 0; // degrees a frame
      if (Math.abs(w) * fs > 200) {
        const tau = 0.15 * fs, total = Math.sign(w) * Math.min(210, Math.abs(w) * tau);
        for (let k = a + 1; k < n; k++) th[k] = th[a] + total * (1 - Math.exp(-(k - a) / tau));
      }
    }
  }
  // Face on, across a short stretch the shaft was not seen in (the downswing's blur, a quarter of a second or less),
  // the angle filled in evenly in time lagged the real club: it speeds up all the way down to the ball and slows
  // after. The arms do the same, and they are tracked in every frame. So there it is the wrists' angle to the arms
  // that is filled in evenly, and the club turns with the arms (2026-12-18 scoreboard, at 30 fps: 35 degrees behind
  // at impact, now 23; the face-on downswing clubhead 15-30 cm, now 12-25). Over a longer stretch the wrists cock,
  // release and fold again and a steady change says nothing (the intro figure's clip, unseen from the top to the
  // finish: the arms led the club there), so that keeps the even fill
  if (o.view === 'fo' && mode !== 'putt' && sol.arms && fs > 0) {
    const A = sol.arms;
    let p = -1;
    for (let k = 0; k < n; k++) {
      if (!isNum(th[k])) continue;
      if (p >= 0 && k - p > 1 && k - p <= 0.25 * fs && isNum(A[p]) && isNum(A[k])) {
        const hp = th[p] - A[p], hq = th[k] - A[k];
        if (Math.abs(hq - hp) < 360) for (let j = p + 1; j < k; j++) th[j] = A[j] + hp + ((hq - hp) * (j - p)) / (k - p);
      }
      p = k;
    }
  }
  const minRun = new Float32Array(n);
  const thS = new Array(n).fill(NaN), lF = new Array(n).fill(NaN), flip = new Array(n).fill(false);
  for (const [a, b] of segs) {
    const t = lowpass(fillGaps(th.slice(a, b + 1)), fcA, fs);
    for (let i = 0; i < t.length; i++) thS[a + i] = t[i];
    if (dtl) {
      // the marked frame is known exactly; the line's run elsewhere tends to stop short, never long.
      // In slow motion the frames are close enough to follow the length as fast as it really changes
      // (a few hundredths of a second from end on to side on after impact); in ordinary clips, 6 Hz
      const l = lowpass(fillGaps(lnS.slice(a, b + 1)), Math.max(6, Math.min(12, 0.05 * fs)), fs);
      for (let i = 0; i < l.length; i++) lF[a + i] = Math.max(0.15, Math.min(1.15, isNum(l[i]) ? l[i] : 1));
    }
  }
  if (mode === 'putt') lF.fill(1);
  else if (o.view === 'fo') {
    // How the shaft's length on screen changes with its angle depends on the plane's tilt away from the lens,
    // and also on how far off the camera stands: close up, the clubhead at address is much nearer the lens than
    // the hands and looks long, so a club level at the top looks no longer than at address, not a quarter
    // longer as the plane alone says (2026-12-17 scoreboard: the face-on club drawn 1.2 times too long at the
    // top). So the tilt is fitted to this clip: to the shaft's own measured run in the frames it was seen
    // clearly, where the angle makes a difference. The run tends to stop short of the clubhead, never long,
    // so the fit goes by the upper part of the misfits. Too few such frames: the plane's usual 37 degrees.
    const th0 = isNum(o.theta0) ? o.theta0 : thS[sk];
    const pts = [];
    for (let k = 0; k < n; k++) {
      if (!(sol.q[k] >= 0.6) || !isNum(lnS[k]) || !isNum(thS[k])) continue;
      if (Math.abs(angDiff(thS[k], th0)) > 25) pts.push([thS[k], lnS[k]]);
    }
    // The camera's distance matters a second way (2026-12-17 scoreboard): the clubhead's end of the shaft is
    // nearer the lens pointing down the plane and farther pointing up it, so the same plane shows the club
    // shorter straight up in the backswing than at address. That is fitted with the tilt (`near`, a share of the
    // hands' distance; about a tenth with a phone 3-4 m off), by the 65th percentile of the misfits: the loss
    // that, like the single tilt before, lets most of the run fall short of the model and little run past it.
    // Too few such frames to fit: a tilt of 10° and a twenty-fifth for the distance. That fits two different
    // cameras to within 3.5% of the club's length on average (the scoreboard's, 4 m off, and the intro figure's
    // face-on clip, farther), where the plane alone (37°, no distance) was 11-17% off and drew the club a fifth
    // too long at the top (2026-12-17)
    let tilt = 10, near = 0.04;
    if (pts.length >= 8) {
      let best = Infinity;
      for (let t = 0; t <= 50; t++) for (let e = 0; e <= 0.2001; e += 0.01) {
        const ref = faceOnLength(th0, t, e);
        let v = 0;
        for (const [a, m] of pts) { const r = m - faceOnLength(a, t, e) / ref; v += r >= 0 ? 0.65 * r : -0.35 * r; }
        if (v < best - 1e-9) { best = v; tilt = t; near = e; }
      }
    }
    const ref = faceOnLength(th0, tilt, near);
    for (let k = 0; k < n; k++) lF[k] = Math.max(0.5, Math.min(1.5, faceOnLength(thS[k], tilt, near) / ref));
    // A clipped line can make the global plane fit too short. Only raise
    // that estimate with repeated, nearby, high-quality longer readings.
    const W = Math.max(2, Math.round(fs * 0.1));
    const lower = new Array(n).fill(0);
    for (let k = 0; k < n; k++) {
      if (Math.abs(angDiff(thS[k], th0)) < 30 || k === o.kImp) continue;
      const runs = [];
      for (let j = Math.max(0, k-W); j <= Math.min(n-1, k+W); j++) {
        if (sol.q[j] >= .75 && isNum(lnRaw[j]) && lnRaw[j] <= 1.25 &&
            Math.abs(angDiff(thS[j], thS[k])) < 25) runs.push(lnRaw[j]);
      }
      runs.sort((a,b) => b-a);
      if (runs.length >= 3 && runs[2] > lF[k] && runs[0]-runs[2] < .15)
        lower[k] = runs[2] - lF[k];
      else lower[k] = 0;
    }
    const lift = lowpass(lower, 5, fs);
    for (let k = 0; k < n; k++) if (k !== sk && k !== o.kImp) {
      lF[k] += Math.max(0, Math.min(.25, lift[k]));
      // Length was already smoothed from repeated line support. Keep the
      // display filter from trimming the supported portion a second time.
      if (lower[k] > 0) minRun[k] = lF[k] * L0;
    }

  }
  if (pin && mode !== 'putt') {
    // at the marked top the club is as long and as angled as marked; the frames around it ease from
    // their own reading to the mark (the club moves slowest there, so a twentieth of a second either side)
    const W = Math.max(1, Math.round(0.06 * fs));
    for (let k = Math.max(0, pin.k - W); k <= Math.min(n - 1, pin.k + W); k++) {
      const x = 1 - Math.abs(k - pin.k) / (W + 1), wgt = x * x * (3 - 2 * x);
      if (!isNum(lF[k])) lF[k] = pin.len;
      lF[k] += (pin.len - lF[k]) * wgt;
      if (isNum(thS[k])) thS[k] += angDiff(pin.theta, thS[k]) * wgt;
    }
    qOut[pin.k] = 1;
  }
  // Coming down, the shaft passes the camera's line of sight when it is level and points along the target
  // line (P6), and that comes a moment before impact: about a twentieth of a second (2026-12-18: the motion
  // capture swing 0.05 s at 30 and 60 fps; the GolfDB tour swing, already down 0.04 s before impact). Evenly in
  // time across a long gap, the head came through the hands far too early: a gap from the top of the backswing
  // at 30 fps put it through at the top and drew the club pointing down at the ball all through the downswing.
  // So in a flip that ends at impact the head keeps to the same straight line in the picture but reaches the
  // hands then: the stretch before it slows, the one after speeds up. And it does not slide along that line at a
  // steady pace: the shaft swings round in a plane the camera sees almost edge on, so what shows of it goes as the
  // cosine of an angle that turns steadily. It stays long until just before it reaches the hands and comes out
  // fast on the other side (GolfDB clip: the head a frame before the hands still near full length, then most of
  // the way back out two frames after; drawn evenly it was at half length and lagged behind the real head).
  // Other flips (the takeaway, after impact) keep the even pace: a gap there can hold the top, where the shaft
  // shrinks without crossing.
  const kCross = o.kImp >= 0 && fs > 0 ? o.kImp - 0.05 * fs : NaN, impEnd = Math.max(1, Math.round(0.02 * fs));
  // And before it crosses, the shaft does not shrink all the way from the top: coming out of the top it points
  // along the target line and shows a stub, then grows as it swings up the plane behind the hands, and shows its
  // full length (pointing straight up the plane) only a few hundredths of a second before it whips through them.
  // So a flip into impact that starts before that grows the club out to full length first (from the top, which
  // it reaches on the way it was shrinking, or from where it was last seen) and then folds it through the hands
  // in the last 0.03 s before the crossing, the shaft turning fast (2026-12-18: the motion capture shows its full
  // length 0.04 s before the crossing at 60 fps and collapses in 0.04 s; the GolfDB swing is still growing two frames
  // at 120 fps before it, 0.017 s; shrunk straight from the top, the 30 fps club was drawn a stub near the hands all
  // the way down while the real one swung out to full length, the drawn head half a club off)
  let kTopH = -1;
  if (dtl && o.kImp > sk) { let yb = Infinity; for (let k = sk; k < o.kImp; k++) { const h = o.hands(k); if (h && h[1] < yb) { yb = h[1]; kTopH = k; } } }
  const kPeak = isNum(kCross) ? kCross - 0.03 * fs : NaN;
  for (const [a, b] of flips) {
    const va = [Math.cos(thS[a] * D2R) * lF[a], Math.sin(thS[a] * D2R) * lF[a]];
    const vb = [Math.cos(thS[b] * D2R) * lF[b], Math.sin(thS[b] * D2R) * lF[b]];
    const la = Math.hypot(va[0], va[1]), lb = Math.hypot(vb[0], vb[1]), s0 = la + lb > 0 ? la / (la + lb) : 0.5;
    const timed = dtl && a > sk && kCross > a && kCross < b && b <= o.kImp + impEnd;
    const grow = timed && kPeak > a;
    let lenAt = null;
    if (grow) {
      // up to the top, on the way it was going: a straight line through the runs measured just before
      const kT = Math.max(a, kTopH), LPK = Math.max(la, 1);
      let e0 = la, r = 0;
      if (kT > a) {
        const pts = [];
        for (let j = Math.max(0, a - Math.round(0.1 * fs)); j <= a; j++) if (shown[j] && isNum(lnRaw[j])) pts.push([j, lnRaw[j]]);
        if (pts.length >= 3) {
          const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
          let sxy = 0, sxx = 0;
          for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
          const m = sxx > 0 ? sxy / sxx : 0;
          if (m < 0) { r = m; e0 = Math.min(la, Math.max(0.15, my + m * (a - mx))); }
        }
      }
      const down = (k) => Math.max(0.15, e0 + r * (k - a)), LT = down(kT);
      lenAt = (k) => (k <= kT ? down(k) : k <= kPeak ? LT + ((LPK - LT) * (k - kT)) / (kPeak - kT)
        : LPK * Math.cos((Math.PI / 2) * ((k - kPeak) / (kCross - kPeak))));
    }
    for (let k = a + 1; k < b; k++) {
      if (grow && k <= kCross) {
        thS[k] = thS[a]; lF[k] = Math.max(0.02, lenAt(k)); flip[k] = true;
        continue;
      }
      const ph0 = Math.acos(1 - 2 * s0);
      const ph = k <= kCross ? (ph0 * (k - a)) / (kCross - a) : ph0 + ((Math.PI - ph0) * (k - kCross)) / (b - kCross);
      const s = !timed ? (k - a) / (b - a) : (1 - Math.cos(ph)) / 2;
      const v = [va[0] + (vb[0] - va[0]) * s, va[1] + (vb[1] - va[1]) * s];
      const ang = Math.atan2(v[1], v[0]) / D2R, near = s < 0.5 ? thS[a] : thS[b];
      thS[k] = near + angDiff(ang, near);
      lF[k] = Math.max(0.02, Math.hypot(v[0], v[1]));
      flip[k] = true;
    }
  }
  // Down the line after impact the shaft swings round through the camera's line of sight on its way to the
  // finish: on screen it shrinks to a stub at the hands and comes out the other side of them, pointing down
  // behind the back (and back again, if the golfer lets the club down after the finish). Where the shaft was
  // last seen shrinking fast going into a stretch it was not seen in, or growing fast coming out of one,
  // the unseen frames carry on the way the head was going relative to the hands (the shaft as it shows, as
  // a vector from the grip), slowing as it goes, from both ends and blended across; so the club passes
  // through the hands as the real one does. Holding the last length and angle drew a full-length club
  // pointing at the sky all through the finish (2026-12-18 scoreboard: 0.7 of the club up, the real one
  // a stub turning down behind the back). The same at the top of the backswing, where the shaft points along
  // the target line, away from the lens: seen shrinking going into the top and growing coming out, it was held
  // at its last length, upright over the hands at twice the stub it really shows (the backlog's "long and
  // upright at the top"); now it shrinks into the top and grows out of it. A flip into impact is timed above.
  if (dtl && fs > 0 && o.kImp >= 0) {
    const back = Math.max(1, Math.round(0.07 * fs)), tau = 0.15 * fs;
    // the length at the edge of a stretch, by a straight line through the runs measured in the seen frames
    // next to it (the smoothed length lags a fast change by a few frames, and was filled across the stretch
    // by holding its last value)
    const lenFit = (k0, k1) => {
      const lo = Math.min(k0, k1), hi = Math.max(k0, k1), pts = [];
      for (let k = lo; k <= hi; k++) if (shown[k] && isNum(lnRaw[k])) pts.push([k, lnRaw[k]]);
      if (pts.length < 3) return null;
      const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
      let sxy = 0, sxx = 0;
      for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
      const m = sxx > 0 ? sxy / sxx : 0, at = (k) => Math.max(0.02, Math.min(1.15, my + m * (k - mx)));
      return { edge: at(k1), from: at(k0) };
    };
    // The shaft turns toward the lens at a steady rate, so what shows of it goes as the cosine of that turn:
    // it shrinks faster and faster on its way to end on. A straight line through the lengths reads the speed
    // at the edge low (the finish at 60 fps: 0.075 of the club a frame against 0.12), and the club, slowing
    // from there, stopped short of the hands instead of swinging through them. So the turn itself is fitted
    // (the angle whose cosine is the length, against the longest the shaft shows) and the length and its
    // change a frame at the edge come from it. Only after impact, where the club is near its fastest and
    // turns at a steady rate; into the top of the backswing it is slowing to turn round, and there the
    // straight line fits better (120 and 240 fps: the backswing and downswing 4-5% worse with the turn).
    const cosFit = (k0, k1) => {
      const lo = Math.min(k0, k1), hi = Math.max(k0, k1), pts = [];
      for (let k = lo; k <= hi; k++) if (shown[k] && isNum(lnRaw[k])) pts.push([k, lnRaw[k]]);
      if (pts.length < 3) return null;
      const Lm = Math.max(1, ...pts.map((p) => p[1])), ph = pts.map(([k, L]) => [k, Math.acos(Math.min(1, L / Lm))]);
      const mx = ph.reduce((t, p) => t + p[0], 0) / ph.length, my = ph.reduce((t, p) => t + p[1], 0) / ph.length;
      let sxy = 0, sxx = 0;
      for (const [x, y] of ph) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
      const m = sxx > 0 ? sxy / sxx : 0, pe = Math.min(Math.PI / 2, Math.max(0, my + m * (k1 - mx)));
      return { edge: Math.max(0.02, Lm * Math.cos(pe)), d: -Lm * Math.sin(pe) * m * Math.sign(k1 - k0), Lm, pe, rate: m * Math.sign(k1 - k0) };
    };
    const vec = (k, L) => [Math.cos(thS[k] * D2R) * L, Math.sin(thS[k] * D2R) * L];
    // the shaft's vector at the edge k1 and its change a frame, if its length changes fast toward the gap:
    // along the shaft from the turn, across it from the change in angle
    const edge = (k0, k1) => {
      if (!isNum(thS[k0]) || !isNum(thS[k1])) return null;
      const f = lenFit(k0, k1);
      if (!f || !(((f.from - f.edge) / back) * fs > 1.5)) return null;
      const c = k0 > o.kImp && k1 > o.kImp ? cosFit(k0, k1) : null, u = vec(k1, 1);
      const v1 = vec(k1, f.edge), v0 = vec(k0, f.from), w = [(v1[0] - v0[0]) / back, (v1[1] - v0[1]) / back];
      if (!c) return { v: v1, w };
      const along = w[0] * u[0] + w[1] * u[1];
      const perp = [w[0] - u[0] * along, w[1] - u[1] * along];
      // carried on, the shaft keeps turning at that rate (slowing as below): what shows goes as the cosine of
      // the turn, faster and faster to end on and out the other side of the hands, not on in a straight line
      const turn = c.rate > 0 ? (sl) => { const L = c.Lm * Math.cos(c.pe + c.rate * sl); return [u[0] * L + perp[0] * sl, u[1] * L + perp[1] * sl]; } : null;
      return { v: vec(k1, c.edge), w: [perp[0] + u[0] * c.d, perp[1] + u[1] * c.d], turn };
    };
    // a window that reads the shaft's speed must not straddle impact (the club turns round there)
    const one = (k0, k1) => (k0 > o.kImp) === (k1 > o.kImp);
    for (let a = 0; a < n - 1; a++) {
      if (!shown[a] || shown[a + 1]) continue;
      let b = a + 1;
      while (b < n && !shown[b]) b++;
      // going in: shrinking over the last few seen frames, all after impact; coming out: growing
      // a flip into impact is timed above
      if (b < n && b <= o.kImp + impEnd && Math.abs(angDiff(thS[b], thS[a])) > 75) { a = b - 1; continue; }
      const eA = a - back >= 0 && one(a - back, a) ? edge(a - back, a) : null, eB = b + back < n && one(b, b + back) ? edge(b + back, b) : null;
      // a stretch across the top of the backswing, the shaft pointing the same way either side: as a flip
      // from the top (above), it shrinks on the way it was going to the hands' highest point, no shorter
      // than a stub, then grows straight to where it is seen again (the carry-on from both sides shrank it
      // through the hands, where the real shaft turns back)
      if (b < n && b <= o.kImp && kTopH > a && kTopH < b && Math.abs(angDiff(thS[b], thS[a])) <= 30) {
        const pts = [];
        for (let j = Math.max(0, a - Math.round(0.1 * fs)); j <= a; j++) if (shown[j] && isNum(lnRaw[j])) pts.push([j, lnRaw[j]]);
        let e0 = lF[a], r = 0;
        if (pts.length >= 3) {
          const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
          let sxy = 0, sxx = 0;
          for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
          const m = sxx > 0 ? sxy / sxx : 0;
          if (m < 0) { r = m; e0 = Math.min(lF[a], Math.max(0.15, my + m * (a - mx))); }
        }
        const down = (k) => Math.max(0.15, e0 + r * (k - a)), LT = down(kTopH);
        for (let k = a + 1; k < b; k++) {
          lF[k] = k <= kTopH ? down(k) : LT + ((lF[b] - LT) * (k - kTopH)) / (b - kTopH);
          thS[k] = thS[a] + (angDiff(thS[b], thS[a]) * (k - a)) / (b - a);
          flip[k] = true;
        }
        a = b - 1;
        continue;
      }
      if (eA || eB) {
        const va = eA ? eA.v : vec(a, lF[a]), wa = eA ? eA.w : [0, 0];
        const vb = b < n ? (eB ? eB.v : vec(b, lF[b])) : null, wb = eB ? eB.w : [0, 0];
        for (let k = a + 1; k < b; k++) {
          const sa = tau * (1 - Math.exp(-(k - a) / tau)), F = eA && eA.turn ? eA.turn(sa) : [va[0] + wa[0] * sa, va[1] + wa[1] * sa];
          let v = F;
          if (vb) {
            const sb = tau * (1 - Math.exp(-(b - k) / tau)), B = [vb[0] + wb[0] * sb, vb[1] + wb[1] * sb];
            const x = (k - a) / (b - a), w = x * x * (3 - 2 * x);
            v = [F[0] + (B[0] - F[0]) * w, F[1] + (B[1] - F[1]) * w];
          }
          thS[k] = thS[k - 1] + angDiff(Math.atan2(v[1], v[0]) / D2R, thS[k - 1]);
          lF[k] = Math.max(0.02, Math.min(1.15, Math.hypot(v[0], v[1])));
          flip[k] = true;
        }
      }
      a = b - 1;
    }
  }
  const out = new Array(n);
  for (let k = 0; k < n; k++) {
    const h = o.hands(k) || prof[k]?.hands || [NaN, NaN];
    const t = thS[k] * D2R, u = [Math.cos(t), Math.sin(t)], nn = [-u[1], u[0]];
    const O = [h[0] + nn[0] * bF[k], h[1] + nn[1] * bF[k]];
    // the grip end sits beyond the hands by a share of the shaft as it shows (none, end on)
    const g = flip[k] ? sH * Math.min(1, lF[k]) : sH;
    const grip = [O[0] - u[0] * g, O[1] - u[1] * g];
    const L = lF[k] * L0;
    out[k] = {
      grip, head: [grip[0] + u[0] * L, grip[1] + u[1] * L], hands: O,
      theta: thS[k], len: lF[k], conf: Math.max(0, Math.min(1, qOut[k])),
      ...(minRun[k] && !pin ? { minRun: minRun[k] } : {}),
      ...(flip[k] ? { flip: true } : {}),
    };
    // A user mark supplies position too. Recentring on an occluded wrist
    // would move the entire shaft even with angle and length held fixed.
    if (pin && k === pin.k && mode !== 'putt') {
      const c = out[k];
      c.pinned = true;
      if ([pin.grip, pin.head].every((p) => p && isNum(p[0]) && isNum(p[1]))) {
        c.grip = pin.grip.slice(0, 2);
        c.head = pin.head.slice(0, 2);
        c.hands = c.grip.map((v, i) => v + (c.head[i] - v) * (sH / L0));
        c.theta += angDiff(pin.theta, c.theta);
        c.len = pin.len;
        c.conf = 1;
      }
    }
  }
  return out;
}
