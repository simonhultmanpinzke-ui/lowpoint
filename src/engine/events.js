// Swing positions P1–P10 and putting stroke phases.
// Works on a "series" that exposes golf-frame coordinates: p(k, j) -> [X, Y, Z, vis] (NaN for an axis the
// view cannot see) and club(k) -> { grip:[X,Y,Z], head:[X,Y,Z], conf } or null.
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { leavesRest } from './atrest.js';
import { isNum, nearestIndex, lowpass, fillGaps } from '../util/math.js';

const nanSafe = (v) => (isNum(v) ? v : 0);

function hands(S, s, k) {
  const a = s.p(k, S.leadWr), b = s.p(k, S.trailWr);
  return [0, 1, 2].map((c) => (a[c] + b[c]) / 2);
}

function d3(a, b) {
  let s = 0, n = 0;
  for (let c = 0; c < 3; c++) if (isNum(a[c]) && isNum(b[c])) { s += (a[c] - b[c]) ** 2; n++; }
  return n ? Math.sqrt(s) : NaN;
}

/** first index in (from, to] where f crosses 0 in the given direction (+1 up, -1 down); sub-frame time too */
function crossing(s, f, from, to, dir) {
  let prev = f(from);
  for (let k = from + 1; k <= to; k++) {
    const v = f(k);
    if (isNum(prev) && isNum(v) && ((dir > 0 && prev < 0 && v >= 0) || (dir < 0 && prev > 0 && v <= 0))) {
      const u = prev / (prev - v);
      return { k: u < 0.5 ? k - 1 : k, t: s.t[k - 1] + (s.t[k] - s.t[k - 1]) * u };
    }
    prev = v;
  }
  return null;
}

// Impact comes after the hands' peak speed by a share of the downswing. Scale the search window with
// the downswing itself, not only with clock time, so a clip whose speed setting is off still finds it.
/** the vertex of a least-squares parabola through v over k0 ± w (the window kept symmetric), between frames */
function lowPoint(v, k0, w) {
  w = Math.min(w, k0, v.length - 1 - k0);
  if (w < 1) return k0;
  let S0 = 0, S2 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
  for (let x = -w; x <= w; x++) {
    const y = v[k0 + x];
    if (!isNum(y)) return k0;
    S0++; S2 += x * x; S4 += x ** 4; T0 += y; T1 += x * y; T2 += x * x * y;
  }
  const a = (T2 * S0 - S2 * T0) / (S4 * S0 - S2 * S2), b = T1 / S2;
  return a > 0 ? k0 + Math.max(-w, Math.min(w, -b / (2 * a))) : k0;
}

function winEndOf(n, vmaxK, kTop, fs) {
  // no downswing takes 0.8 s from the top to the ball: past that the club coming back to the ball is the
  // golfer grounding it again after the shot (or the next swing), not impact
  return Math.min(n - 1, kTop + Math.round(0.8 * fs), vmaxK + Math.max(Math.round(0.1 * fs), Math.round(vmaxK - kTop)));
}

/** the light patches in a square grid of samples: which samples, how wide and high, whether they reach the edge */
function lightPatches(v, thr) {
  const N = Math.round(Math.sqrt(v.length)), was = new Uint8Array(v.length), out = [];
  for (let i = 0; i < v.length; i++) {
    if (was[i] || !(v[i] > thr)) continue;
    const c = { i: [], sum: 0, edge: false }, q = [i]; let x0 = N, x1 = 0, y0 = N, y1 = 0; was[i] = 1;
    while (q.length) {
      const p = q.pop(), x = p % N, y = (p / N) | 0; c.i.push(p); c.sum += v[p] - thr;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!x || !y || x === N - 1 || y === N - 1) c.edge = true;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b, j = Y * N + X; if (X >= 0 && Y >= 0 && X < N && Y < N && !was[j] && v[j] > thr) { was[j] = 1; q.push(j); } }
    }
    c.w = x1 - x0 + 1; c.h = y1 - y0 + 1; out.push(c);
  }
  return out;
}

/**
 * Impact from the ball's spot: the patch around the address clubhead is still through the backswing.
 * At impact it jumps (the clubhead arrives) and it never settles back (the ball is gone). Returns the
 * first frame with that jump and that lasting shift, or -1 when the clip does not show it clearly.
 * could(k): whether the hands and the club could be at the ball at all in that frame.
 */
function ballLeavesSpot(s, kTA, kTop, vmaxK, winEnd, fs, could = () => true) {
  if (!s.spot) return -1;
  const n = s.t.length;
  const refK = [];
  for (let k = Math.round((kTA + kTop) / 2); k <= kTop; k++) if (s.spot(k)) refK.push(k);
  if (refK.length < 3) return -1;
  const L = s.spot(refK[0]).length;
  const ref = new Float32Array(L);
  const col = new Array(refK.length);
  for (let i = 0; i < L; i++) {
    for (let j = 0; j < refK.length; j++) col[j] = s.spot(refK[j])[i];
    col.sort((a, b) => a - b);
    ref[i] = col[col.length >> 1];
  }
  // a high percentile of the change: the ball covers only a few percent of the patch
  const memo = new Map();
  const change = (k) => {
    if (memo.has(k)) return memo.get(k);
    const p = s.spot(k);
    let v = NaN;
    if (p) {
      const d = [];
      for (let i = 0; i < L; i++) if (isNum(p[i]) && isNum(ref[i])) d.push(Math.abs(p[i] - ref[i]));
      if (d.length >= L / 2) { d.sort((a, b) => a - b); v = d[Math.floor(0.98 * (d.length - 1))]; }
    }
    memo.set(k, v);
    return v;
  };
  const med = (a) => { const b = a.filter(isNum).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
  const from = kTop + Math.max(1, Math.round(0.4 * (vmaxK - kTop)));
  const to = Math.min(n - 5, winEnd + Math.round(0.15 * fs));

  // First the ball itself: the few bright samples in the still patch. Watching only those, the first
  // frame where they change for good is the first frame the ball is covered or gone, so contact is that
  // frame or just before it. On 30 fps clips the ball is too small for the whole-patch test below,
  // which then fires on the follow-through a frame or two late.
  const vals = Array.from(ref).filter(isNum).sort((a, b) => a - b);
  if (vals.length > L / 2) {
    const pm = vals[vals.length >> 1], pmax = vals[vals.length - 1];
    const thr = pm + Math.max(25, 0.5 * (pmax - pm));
    // a light shoe or a line on the ground can reach into the patch, and a shoe moves before the ball does: the ball is the
    // small light patch that stands clear of the edge
    const all = lightPatches(ref, thr), small = all.filter((c) => !c.edge && c.w <= 6 && c.h <= 6);
    const ball = small.length ? small.reduce((a, b) => (b.sum > a.sum ? b : a)).i : [];
    if (ball.length >= 2 && ball.length <= 0.2 * L) {
      const bm = new Map();
      const bchange = (k) => {
        if (bm.has(k)) return bm.get(k);
        const p = s.spot(k);
        let v = NaN, sum = 0, m = 0;
        if (p) for (const i of ball) if (isNum(p[i])) { sum += Math.abs(p[i] - ref[i]); m++; }
        if (m >= ball.length / 2) v = sum / m;
        bm.set(k, v);
        return v;
      };
      const bn = refK.map(bchange).filter(isNum).sort((a, b) => a - b);
      const bnoise = bn.length ? bn[Math.floor(0.9 * (bn.length - 1))] : NaN;
      // when it goes, its samples drop to the ground's brightness: a small part of that is a shadow passing or the camera moving
      const stand = ball.reduce((a, i) => a + ref[i], 0) / ball.length - pm;
      // the golfer's own shadow can fall on the ball in the downswing and stay there. It darkens the ball and the ground round it
      // alike, so a ball in the shade still stands out as much for the light there is; one that has gone does not
      const inBall = new Uint8Array(L); for (const i of ball) inBall[i] = 1;
      const out = (p) => { const g = []; let b = 0, m = 0; for (let i = 0; i < L; i++) if (isNum(p[i])) { if (inBall[i]) { b += p[i]; m++; } else g.push(p[i]); } if (!m || g.length < 9) return NaN; g.sort((x, y) => x - y); const q = g[g.length >> 1]; return (b / m - q) / (q + 12); };
      const out0 = out(ref), sm = new Map(), there = (k) => { if (!sm.has(k)) { const p = s.spot(k); sm.set(k, p ? out(p) / out0 : NaN); } return sm.get(k); };
      if (isNum(bnoise) && bnoise < 25) {
        for (let k = Math.max(from, 1); k <= to; k++) {
          const c = bchange(k);
          if (!isNum(c) || c <= Math.max(20, 3 * bnoise, 0.45 * stand) || !could(k)) continue;
          const post = med([bchange(k + 1), bchange(k + 2), bchange(k + 3)]), left = med([there(k + 1), there(k + 2), there(k + 3)]);
          if (isNum(post) && post > Math.max(15, 2 * bnoise) && !(left > 0.55)) return k;
        }
      }
    }
  }

  const noiseL = refK.map(change).filter(isNum).sort((a, b) => a - b);
  if (!noiseL.length) return -1;
  const noise = noiseL[Math.floor(0.9 * (noiseL.length - 1))];
  for (let k = Math.max(from, 4); k <= to; k++) {
    const pre = med([change(k - 4), change(k - 3), change(k - 2), change(k - 1)]);
    const post = med([change(k + 2), change(k + 3), change(k + 4)]);
    const c = change(k);
    if (!isNum(pre) || !isNum(post) || !isNum(c) || !could(k)) continue;
    // the head enters the patch a ball-width or so before it reaches the ball: contact is the next frame
    if (c - pre > Math.max(10, 2 * noise) && post - pre > Math.max(4, noise)) return Math.min(k + 1, n - 1);
  }
  return -1;
}

/**
 * The frame of the hands' peak speed in the downswing. The fastest frame of the whole clip can be another one: down the line a quick
 * takeaway, or the hands rising after the ball, looks faster than a downswing that comes toward the lens. The downswing is where the
 * hands fall the fastest from up high (the first such fall: a golfer may drop the club quickly after the finish).
 */
function downswingPeak(sp, hz, kA, fs) {
  const n = sp.length, all = sp.indexOf(Math.max(...sp)), w = Math.max(2, Math.round(0.15 * fs)), fall = new Array(n).fill(0);
  let top = -Infinity, most = 0;
  for (let k = kA + 1; k < n - 1; k++) { top = Math.max(top, hz[k]); if (top - hz[kA] > 0.25) { fall[k] = ((hz[k - 1] - hz[k + 1]) * fs) / 2; most = Math.max(most, fall[k]); } }
  if (!(most > 1)) return all;
  let kd = kA + 1; while (fall[kd] < 0.7 * most) kd++;
  while (kd + 1 < n - 1 && fall[kd + 1] > fall[kd]) kd++;
  if (Math.abs(all - kd) <= w) return all;
  let best = kd; for (let k = Math.max(kA + 1, kd - w); k <= Math.min(n - 2, kd + w); k++) if (sp[k] > sp[best]) best = k;
  return best;
}

/**
 * Which way and how fast something moves at moment k (between frames too), metres a second, or null: off a parabola through its places h seconds either side,
 * each counting by how clearly it was seen, because from one frame to the next it moves less than it is read off by.
 * at(j): { head, conf } or null; axes: the ones to go by (a camera face on does not see depth); last: the last frame
 */
function velocityAt(at, k, h, fs, last, axes = [0, 1, 2]) {
  const S = [0, 0, 0, 0, 0], T = axes.map(() => [0, 0, 0]); let n = 0;
  for (let j = Math.max(0, Math.ceil(k - h * fs)); j <= Math.min(last, Math.floor(k + h * fs)); j++) {
    const c = at(j), u = (j - k) / fs, w = c ? (1 - (u / h) ** 2) ** 2 * (c.conf ?? 1) : 0; if (!(w > 1e-6)) continue; n++;
    for (let e = 0; e < 5; e++) S[e] += w * u ** e;
    axes.forEach((x, a) => { if (isNum(c.head[x])) for (let e = 0; e < 3; e++) T[a][e] += w * u ** e * c.head[x]; });
  }
  const [a, b, c, d, e] = S, det = a * (c * e - d * d) - b * (b * e - c * d) + c * (b * d - c * c); if (n < 4 || !(Math.abs(det) > 1e-18)) return null;
  return T.map(([p, q, r]) => (a * (q * e - d * r) - p * (b * e - c * d) + c * (b * r - q * c)) / det);
}

const speedAt = (...a) => { const v = velocityAt(...a); return v ? Math.hypot(...v) : NaN; };

/**
 * When the club sets off, between frames, or null: from a frame in which it is well on its way (the shaft level) back to where the
 * clubhead last stood still or turned round, so a waggle or a press before it does not count. (2026-12-23, 75 films of the
 * computer-made golfer, against where the clubhead was last near its place at address: from behind 208 -> 29 ms off in the middle
 * case, two cameras 38 -> 8, the worst tenth of those 475 -> 14.)
 */
function clubLeaves(at, kEnd, fs, axes) {
  const h = 0.08, V = (k) => velocityAt(at, k, h, fs, kEnd + h * fs, axes), v = (k) => { const x = V(k); return x ? Math.hypot(...x) : NaN; }, near = 0.025 * fs, step = 0.25;
  // (a club that is only taken back slowly goes on the way it went)
  const turns = (k) => { const a = V(k - 2 * near), b = V(k + 2 * near); return !a || !b || a.reduce((q, x, i) => q + x * b[i], 0) < 0.7 * Math.hypot(...a) * Math.hypot(...b); };
  let blind = 0; if (!(v(kEnd) > 0.25)) return null;
  for (let k = kEnd; k > 1; k -= step) {
    const now = v(k); if (isNum(now)) blind = 0; else if ((blind += step) > 0.1 * fs) return null; // not seen setting off
    if (now < 0.25) { const gain = (v(k + 0.04 * fs) - now) / 0.04; return k - Math.min(0.06, gain > 0 ? now / gain : 0) * fs; } // on to where it stood still, by how fast it gathers speed
    if (now < 0.8 && v(k - near) > now && v(k + near) > now && v(k - step) >= now && turns(k)) return k;
  }
  return null;
}

/**
 * When the club turns at the top, between frames, or null: the clubhead at its slowest near frame k0. First roughly, over a wide stretch and kept near k0, then closely. (2026-12-22, 52 films of the
 * computer-made golfer: 17 -> 7 ms off in the middle case, the worst fifth 33 -> 15.)
 * club(k): { head, conf } or null, kEnd: a frame well into the downswing
 */
function clubTurns(club, k0, kEnd, fs) {
  const speed = (k, h) => speedAt(club, k, h, fs, kEnd);
  const slowest = (from, to, h, pull) => { let at = null, least = Infinity; for (let k = from; k <= to; k += 0.25) { const v = (speed(k, h) + 0.03) * (1 + (pull * Math.abs(k - k0)) / fs); if (v < least) { least = v; at = k; } } return at; };
  const rough = slowest(k0 - 0.06 * fs, Math.min(kEnd, k0 + 0.12 * fs), 0.12, 6); if (rough == null) return null;
  return slowest(rough - 0.03 * fs, Math.min(kEnd, rough + 0.03 * fs), 0.08, 0) ?? rough;
}

/**
 * @param s series (s.drop: { top, low }, the frames between which the hands come down, when known; told: low is within a tenth of a second of the ball), @param hand 'right'|'left', @param addrK address index hint
 * @returns { P:{P1..P10:{k,t,method}}, takeaway, quality }
 */
export function detectSwingEvents(s, hand, addrK = 0) {
  const S = sides(hand);
  const n = s.t.length;
  const dt = (s.t[n - 1] - s.t[0]) / (n - 1);
  const fs = 1 / dt;
  const H = Array.from({ length: n }, (_, k) => hands(S, s, k));
  const hz = lowpass(fillGaps(H.map((h) => h[2])), 12, fs);
  // hand speed from whatever axes are visible
  const sp = new Array(n).fill(0);
  for (let k = 1; k < n - 1; k++) sp[k] = d3(H[k + 1], H[k - 1]) / (2 * dt);
  const spS = lowpass(fillGaps(sp), 10, fs);

  // address: stillest point near the hint, before the motion
  let kA = Math.max(0, Math.min(n - 1, addrK));
  // the downswing as the quick look at the clip found it (track.js handsDrop), where it did
  const d = s.drop, vmaxK = d && d.low > d.top && d.low < n ? spS.reduce((b, v, k) => (k >= d.top && k <= d.low && !(v <= spS[b]) ? k : b), Math.max(1, d.top)) : downswingPeak(spS, hz, kA, fs);
  if (kA >= vmaxK) kA = 0;
  // takeaway: hands leave the address position by 1.5 cm and keep going
  let kTA = kA;
  for (let k = kA + 1; k < vmaxK; k++) {
    if (d3(H[k], H[kA]) > 0.015) { kTA = k; break; }
  }
  // walk back to the start of the movement
  while (kTA > kA + 1 && d3(H[kTA - 1], H[kA]) > 0.004) kTA--;

  // top: hands are slowest while high, between takeaway and the speed peak, and it is where their last fall begins: a golfer who goes back
  // in two goes, stops at the top or pumps the club has them stand stiller well before it
  const zA = hz[kA];
  const zMax = Math.max(...hz.slice(kTA, vmaxK + 1));
  let kTop = -1, best = Infinity;
  let kLow = vmaxK; while (kLow < n - 1 && hz[kLow + 1] < hz[kLow]) kLow++;
  const above = (share) => { let k = vmaxK; while (k > kTA && hz[k] < zMax - share * (zMax - hz[kLow])) k--; return k; }, quick = 1.5 * (kLow - above(0.35));
  let kFall = above(0.2); if (kLow - kFall > 4 * quick) kFall = Math.round(kLow - quick); // (they may sink part of the way and wait there)
  for (let k = Math.max(kTA + 3, kFall - Math.round(Math.max(0.3 * fs, 1.3 * (kLow - kFall)))); k < vmaxK; k++) {
    if (hz[k] < zA + 0.55 * (zMax - zA)) continue;
    if (spS[k] < best) { best = spS[k]; kTop = k; }
  }
  if (kTop < 0) kTop = Math.round((kTA + vmaxK) / 2);
  // a club that is still moving back while the hands stop: use the club's own reversal if available. The
  // club finishes going back at or after the hands do (the lag starts there), never well before them
  const club = (k) => s.club(k);
  const hasClub = !!club(kTop) && !!club(kA);
  if (hasClub) {
    const hd = (k) => club(k).head;
    // (the way it goes in the same bit of time whatever the frame rate: from one frame to the next at 240 fps it is all jitter)
    let kc = kTop, bc = Infinity; const w = Math.max(1, Math.round(0.02 * fs));
    for (let k = Math.max(kTA + 2, w, kTop - Math.round(0.03 * fs)); k <= Math.min(vmaxK - 1, n - 1 - w, kTop + Math.round(0.12 * fs)); k++) {
      const v = d3(hd(k + w), hd(k - w));
      if (v < bc && club(k).conf > 0.15) { bc = v; kc = k; }
    }
    kTop = Math.round(0.4 * kTop + 0.6 * kc);
  }
  // The club's own top: the 3:1 tour figure for tempo is timed to the club changing direction, and it may keep going back for a few
  // hundredths after the hands stop (the downswing starts from the ground up). Between frames, so that at 30 fps it is not a frame out.
  let tClubTop = s.t[kTop], topSeen = false;
  if (hasClub) {
    // was the club itself seen through the top? Where it was not (a thin shaft against a bright sky),
    // the frames there are filled in from either side and the moment it turns cannot be told
    const k0 = Math.max(kTA + 1, kTop - Math.round(0.03 * fs)), k9 = Math.min(vmaxK - 1, kTop + Math.round(0.12 * fs));
    let nSeen = 0;
    for (let k = k0; k <= k9; k++) if ((club(k)?.conf ?? 0) > 0.15) nSeen++;
    topSeen = nSeen >= Math.max(2, 0.4 * (k9 - k0 + 1));
    const at = clubTurns(club, kTop, vmaxK - 1, fs);
    if (at != null && at > kTA && at < vmaxK) { const i = Math.floor(at); tClubTop = s.t[i] + (s.t[Math.min(n - 1, i + 1)] - s.t[i]) * (at - i); kTop = Math.round(at); }
  }

  // impact
  let imp = null, impMethod = 'hands';
  let winEnd = winEndOf(n, vmaxK, kTop, fs);
  // the clubhead's way back to where it lay: how near it passes and when, between the frames too
  let pass = null; const reach = Math.max(3, Math.round(0.0125 * fs)), when = (x) => { const i = Math.min(n - 1, Math.floor(x)); return s.t[i] + (s.t[Math.min(n - 1, i + 1)] - s.t[i]) * (x - i); };
  if (hasClub) {
    // the path of the head was solved to go by the ball once (clubhead.js headPath): it is there, seen or not
    // (from behind, the hands can be at their fastest a sixth of a second before the hit, and the window by them ends too soon)
    const hit = isNum(s.hit) && s.hit > kTop && s.hit <= Math.min(kTop + 0.8 * fs, winEnd + 0.12 * fs) ? s.hit : null, w = Math.max(1, Math.round(0.035 * fs)); if (hit != null) winEnd = Math.max(winEnd, Math.min(n - 1, hit + reach));
    const h0 = club(kA).head, at = (k) => { const c = club(k); return c && (hit != null || (c.conf ?? 1) > 0.2) ? c.head : null; };
    for (let k = hit != null ? Math.max(kTop + 1, hit - w - 1) : kTop + 1; k <= (hit != null ? Math.min(winEnd, hit + w + 1) : winEnd); k++) {
      const a = at(k - 1), b = at(k); if (!b) continue;
      let u = 1, d = d3(b, h0);
      if (a && k - 1 > kTop) { let ab = 0, ah = 0; for (let c = 0; c < 3; c++) if (isNum(a[c]) && isNum(b[c])) { ab += (b[c] - a[c]) ** 2; ah += (h0[c] - a[c]) * (b[c] - a[c]); } if (ab > 0) { const q = Math.max(0, Math.min(1, ah / ab)), p = [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * q), dq = d3(p, h0); if (dq < d) { d = dq; u = q; } } }
      if (!pass || d < pass.d) pass = { k: k - 1 + u, d };
    }
    // exactly when, where the path itself can say (clubhead.js meetsBall)
    const m = hit != null && s.meets ? s.meets(Math.max(kTop + 1, hit - reach), Math.min(winEnd, hit + reach)) : null; if (pass && m) pass = { k: m.x, d: Math.min(pass.d, m.off), exact: true };
    // seen on both sides of the ball, or it may only be the last place it was seen in
    if (pass) { let before = 0, after = 0; for (let j = 1; j <= w + 1; j++) { if (at(Math.floor(pass.k) - j + 1)) before++; if (at(Math.ceil(pass.k) + j - 1)) after++; } pass.sure = pass.d < 0.25 && before > 0 && after > 0; }
  }
  // first choice: the ball leaving its spot, seen directly in the pixels. The hands are back down by then, and the clubhead is there
  const could = (k) => {
    if (hz[k] - zA > 0.45 * (hz[kTop] - zA)) return false;
    const c = hasClub ? club(k) : null, off = c ? d3(c.head, club(kA).head) : NaN;
    // it does not go before the clubhead is there: where the path goes by it, or the head was plainly seen at it
    if (pass?.sure) return (k >= pass.k - Math.max(1, 0.012 * fs) && k <= pass.k + Math.max(1.5, 0.02 * fs)) || (off < 0.25 && (c.conf ?? 0) > 0.8);
    return !((c?.conf ?? 1) > 0.4 && off > 0.9);
  };
  const kBall = ballLeavesSpot(s, kTA, kTop, vmaxK, winEnd, fs, could);
  if (kBall > 0) {
    imp = { k: kBall, t: s.t[kBall] }; impMethod = 'ball';
    // it was hit between the last picture it lay in and the first it was gone from: when, the clubhead's way past says. (In slow motion
    // the edge of the clubhead and its shadow reach the ball's patch a few frames before the ball is struck: then a little after that.)
    const m = pass?.exact ? s.meets(Math.max(kTop + 1, kBall - reach), Math.min(winEnd, kBall + reach), (x) => (Math.max(0, kBall - 1 - x, x - kBall) * 3) / fs) : null;
    if (m) imp = { k: Math.round(m.x), t: when(m.x), exact: true };
    else if (fs > 200 && pass?.sure && pass.k > kBall && pass.k - kBall <= 0.012 * fs) { const k = Math.min(n - 1, Math.ceil(pass.k)); imp = { k, t: s.t[k] }; }
  }
  if (!imp && pass?.sure) { imp = { k: Math.min(n - 1, Math.round(pass.k)), t: when(pass.k), exact: !!pass.exact }; impMethod = 'club'; }
  if (!imp && hasClub) {
    // only frames the shaft was seen in: face on, through impact it is a blur the tracker rarely reads, and the
    // club drawn there is filled in between the frames it was seen in either side, so its head passes the ball
    // wherever the fill happens to (2026-12-18, the intro figure's face-on clip: 98, the real impact 95.25, three
    // frames late, where the first estimate from the hands had 94). Unseen, the hands' estimate below stands
    const h0 = club(kA).head;
    let bk = -1, bd = Infinity;
    for (let k = kTop + 1; k <= winEnd; k++) {
      const c = club(k); if (!c || !((c.conf ?? 1) > 0.2)) continue;
      const d = d3(c.head, h0);
      if (d < bd) { bd = d; bk = k; }
    }
    if (bk > 0 && bd < 0.35) { imp = { k: bk, t: s.t[bk] }; impMethod = 'club'; }
  }
  if (!imp) {
    // without the club: the hands bottom out at about impact; face on, they also pass their address line
    const hA = H[kA];
    let kLow = -1, zLow = Infinity;
    // (a quick check knows from the swing finder about when the ball was hit: a hitch on the way down is not taken for it)
    const kFrom = d?.told ? Math.max(kTop, Math.round(d.low - 0.09 * fs)) : kTop; if (d?.told) winEnd = Math.max(kFrom + 1, Math.min(n - 1, Math.round(d.low + 0.08 * fs)));
    for (let k = kFrom + 1; k <= winEnd; k++) if (hz[k] < zLow) { zLow = hz[k]; kLow = k; }
    // Both cues are taken between frames and averaged before rounding to one. The bottom of the hands' path is
    // flat (about a centimetre over a tenth of a second), so the body model's jitter puts the single lowest frame
    // a frame either way; the low point is the vertex of a parabola fitted over 0.06 s either side of it
    // (2026-12-18: at 30 fps impact came a frame late on three of the scoreboard's six swings, 42 ms; now none)
    const cands = [];
    if (kLow > 0) cands.push(lowPoint(hz, kLow, Math.max(2, Math.round(0.06 * fs))));
    if (isNum(hA[0])) {
      const c = crossing(s, (k) => H[k][0] - (hA[0] + 0.05), kFrom, winEnd, +1);
      if (c) cands.push(c.k + (c.t - s.t[c.k]) / dt);
    }
    if (cands.length) {
      const k = Math.max(kTop + 1, Math.min(n - 1, Math.round(cands.reduce((a, b) => a + b, 0) / cands.length)));
      imp = { k, t: s.t[k] };
    } else imp = { k: Math.min(n - 1, vmaxK + 1), t: s.t[Math.min(n - 1, vmaxK + 1)] };
    // the hands lead the clubhead into the ball, so they come back a frame or three early: where the shaft
    // was seen, impact is the frame near that where it swings back through the angle it had at address
    if (hasClub) {
      const dir = (c) => {
        const v = [0, 1, 2].map((i) => (c.head[i] ?? 0) - (c.grip[i] ?? 0)), L = Math.hypot(...v);
        return L > 1e-6 && v.every(isNum) ? v.map((x) => x / L) : null;
      };
      const u0 = dir(club(kA));
      let bk = -1, bd = 15;
      for (let k = Math.max(kTop + 1, imp.k - 3); u0 && k <= Math.min(winEnd, imp.k + Math.max(2, Math.round(0.15 * fs))); k++) {
        const c = club(k), u = c && c.conf > 0.2 ? dir(c) : null;
        if (!u) continue;
        const a = (Math.acos(Math.max(-1, Math.min(1, u[0] * u0[0] + u[1] * u0[1] + u[2] * u0[2]))) * 180) / Math.PI;
        if (a < bd) { bd = a; bk = k; }
      }
      if (bk > 0) { imp = { k: bk, t: s.t[bk] }; impMethod = 'shaft'; }
    }
  }
  const kImp = imp.k;

  // positions from the vertical axis (every camera sees it)
  const P = {};
  P.P1 = { k: kA, t: s.t[kA], method: 'still frame before takeaway' };
  P.P4 = { k: kTop, t: s.t[kTop], method: hasClub ? 'club and hands change direction' : 'hands change direction' };
  P.P7 = { k: kImp, t: imp.t, ...(imp.exact ? { exact: true } : null), method: impMethod === 'ball' ? 'ball leaves its spot' : impMethod === 'club' ? 'clubhead returns to the ball' : impMethod === 'shaft' ? 'shaft back at its address angle' : 'hands return to address' };
  const shaftV = (k) => { const c = club(k); return c ? c.head[2] - c.grip[2] : NaN; };
  const leadArmV = (k) => s.p(k, S.leadWr)[2] - s.p(k, S.leadSh)[2];
  const trailArmV = (k) => s.p(k, S.trailWr)[2] - s.p(k, S.trailSh)[2];
  const hipZ = (k) => (s.p(k, LM.lhip)[2] + s.p(k, LM.rhip)[2]) / 2;
  const mk = (r, method) => (r ? { k: r.k, t: r.t, method } : null);
  // the shaft reaches parallel before the lead arm does going back (P2, P3) and after it coming down
  // (P5, P6): searching it only on the right side of the arm keeps a shaft that hovers about level at
  // the top (a driver, seen down the line) from being taken for P6
  P.P3 = mk(crossing(s, leadArmV, kTA, kTop, +1), 'lead arm parallel to ground');
  P.P5 = mk(crossing(s, leadArmV, kTop, kImp, -1), 'lead arm parallel to ground');
  P.P2 = hasClub ? mk(crossing(s, shaftV, kTA, P.P3 ? P.P3.k : kTop, +1), 'shaft parallel to ground') : null;
  P.P6 = hasClub ? mk(crossing(s, shaftV, P.P5 ? P.P5.k : kTop, kImp, -1), 'shaft parallel to ground') : null;
  const endK = n - 1;
  P.P8 = hasClub ? mk(crossing(s, shaftV, kImp, Math.min(endK, kImp + Math.round(0.4 * fs)), +1), 'shaft parallel to ground') : null;
  P.P9 = mk(crossing(s, trailArmV, kImp, Math.min(endK, kImp + Math.round(0.6 * fs)), +1), 'trail arm parallel to ground');
  if (!P.P2) P.P2 = mk(crossing(s, (k) => hz[k] - (hipZ(k) + 0.06), kTA, kTop, +1), 'hands at hip height (estimated)');
  if (!P.P6) P.P6 = mk(crossing(s, (k) => hz[k] - (hipZ(k) + 0.1), kTop, kImp, -1), 'hands at hip height (estimated)');
  if (!P.P8) P.P8 = mk(crossing(s, (k) => hz[k] - (hipZ(k) + 0.12), kImp, Math.min(endK, kImp + Math.round(0.4 * fs)), +1), 'hands at hip height (estimated)');
  // finish: hands come to rest after P9
  const from = P.P9 ? P.P9.k : Math.min(endK, kImp + Math.round(0.25 * fs));
  let kFin = endK, minSp = Infinity;
  const peak = spS[vmaxK];
  for (let k = from + Math.round(0.05 * fs); k <= endK; k++) {
    // (nearly still, and then on to where they are slowest: the club is wrapping round the back until then)
    if (spS[k] < peak * 0.12) { const k9 = Math.min(endK, k + Math.round(0.25 * fs)); while (k < k9 && spS[k + 1] < spS[k]) k++; kFin = k; break; }
    if (spS[k] < minSp) { minSp = spS[k]; kFin = k; }
  }
  // a clip that ends with the hands still on their way does not show the finish: what stands there is only its last moment
  // (spS always runs out to nothing at the last frame, so the hands' own way there tells; and a fifth of a second after the ball nobody is at the
  // finish yet, however still the last pictures are: the soonest of 33 real swings was there after 0.26 s)
  const m = Math.max(1, Math.round(0.04 * fs)), cut = kFin >= endK - Math.round(0.06 * fs) && (s.t[endK] - imp.t < 0.2 || d3(H[endK], H[endK - m]) / (m * dt) > peak * 0.2);
  P.P10 = { k: kFin, t: s.t[kFin], method: cut ? 'the clip ends before the finish' : 'hands come to rest', ...(cut ? { estimated: true } : null) };

  // fill gaps / enforce order using typical tour timing fractions
  const frac = { P2: [1, 4, 0.36], P3: [1, 4, 0.62], P5: [4, 7, 0.45], P6: [4, 7, 0.76], P8: [7, 10, 0.16], P9: [7, 10, 0.32] };
  const tTA = s.t[kTA];
  for (const key of ['P2', 'P3', 'P5', 'P6', 'P8', 'P9']) {
    const [a, b, f] = frac[key];
    const ta = a === 1 ? tTA : P['P' + a].t, tb = P['P' + b].t;
    const ok = P[key] && P[key].t > ta && P[key].t < tb;
    if (!ok) {
      // (a clip that stops just after the ball leaves little room: they stay in their order)
      const i = +key.slice(1), lo = Math.max(ta, P['P' + (i - 1)].t), up = P['P' + (i + 1)], hi = up && up.t > lo && up.t < tb ? up.t : tb;
      let t = ta + (tb - ta) * f; if (!(t > lo && t < hi)) t = (lo + hi) / 2;
      P[key] = { k: nearestIndex(s.t, t), t, method: 'estimated from timing (position not clearly visible)', estimated: true };
    }
  }
  // (a golfer who holds the club off: the trail arm is level a moment before the shaft is. Both are put where they meet, in their order)
  if (!(P.P9.t > P.P8.t)) { const m = (P.P8.t + P.P9.t) / 2; for (const [p, t] of [['P8', Math.max(m - dt / 2, (P.P7.t + m) / 2)], ['P9', m + dt / 2]]) P[p] = { ...P[p], k: nearestIndex(s.t, t), t }; }
  // the swing starts when the club does: off the place it lay in, where one camera's picture shows it lying still; otherwise by how it gathers speed
  let go = null, rest = null;
  if (hasClub) {
    const seen = (k) => { const c = k >= 0 && k < n ? club(k) : null; return c && (c.conf ?? 1) > 0.15 ? c : null; }, kE = Math.min(kTop, P.P2.k), h = club(kA).head, behind = !isNum(h[0]);
    if (behind || !isNum(h[1])) rest = leavesRest((k) => { const c = seen(k); return c && [c.head[behind ? 1 : 0], c.head[2]]; }, kE, fs, { behind, forward: (p) => p[behind ? 1 : 0] }); // (from behind, further toward the target is higher up in the picture)
    go = rest ? rest.k : clubLeaves(seen, kE, fs, s.axes);
  }
  if (go != null) go = Math.max(0, Math.min(kTop - 1, go));
  return {
    P,
    takeaway: { k: go == null ? kTA : Math.round(go), t: go == null ? tTA : when(go), rest: !!rest }, // rest: the club was seen to lie still and leave
    clubTop: { k: kTop, t: tClubTop, seen: topSeen },
    peakHandSpeedK: vmaxK,
    hasClub,
  };
}

/**
 * Putting phases. Uses the putter head position along the target line (overhead or face-on), or hands.
 * @param s series with s.putterX(k) -> metres along target line (or NaN), s.ballMoved(k) -> bool
 */
export function detectPuttEvents(s, hand, addrK = 0) {
  const S = sides(hand);
  const n = s.t.length;
  const dt = (s.t[n - 1] - s.t[0]) / (n - 1);
  const fs = 1 / dt;
  let x = Array.from({ length: n }, (_, k) => s.putterX ? s.putterX(k) : NaN);
  let source = 'putter';
  if (x.filter(isNum).length < n * 0.6) {
    source = 'hands';
    x = Array.from({ length: n }, (_, k) => (s.p(k, S.leadWr)[0] + s.p(k, S.trailWr)[0]) / 2);
  }
  const xs = lowpass(fillGaps(x), 8, fs);
  let kA = Math.max(0, Math.min(n - 1, addrK));
  // find the largest backstroke: global minimum of x after address
  let kTop = kA;
  for (let k = kA; k < n; k++) if (xs[k] < xs[kTop]) kTop = k;
  // start: walk back from top to where motion began (1 mm from address level)
  const x0 = xs[kA];
  let kStart = kA;
  for (let k = kTop; k > kA; k--) { if (x0 - xs[k] < 0.0015) { kStart = k; break; } }
  // impact
  let kImp = -1, method = '';
  if (s.contact) {
    // overhead: the frame where the face reaches the back of the ball
    for (let k = kTop + 1; k < n; k++) {
      const c = s.contact(k), cp = s.contact(k - 1);
      if (isNum(c) && isNum(cp) && c >= 0 && cp < 0) { kImp = c - 0 < 0 - cp ? k : k - 1; method = 'face reaches the ball'; break; }
    }
  }
  if (kImp < 0 && s.ballMoved) {
    for (let k = kTop; k < n; k++) if (s.ballMoved(k)) { kImp = Math.max(kTop + 1, k - 1); method = 'ball starts moving'; break; }
  }
  if (kImp < 0) {
    const r = crossing(s, (k) => xs[k] - (x0 + 0.008), kTop, n - 1, +1);
    kImp = r ? r.k : Math.min(n - 1, kTop + Math.round((kTop - kStart) / 2));
    method = 'putter returns past address';
  }
  // finish: furthest point of the follow-through
  let kFin = kImp;
  for (let k = kImp; k < n; k++) { if (xs[k] >= xs[kFin]) kFin = k; else if (xs[kFin] - xs[k] > 0.01) break; }
  return {
    phases: {
      address: { k: kA, t: s.t[kA] },
      start: { k: kStart, t: s.t[kStart] },
      top: { k: kTop, t: s.t[kTop] },
      impact: { k: kImp, t: s.t[kImp], method },
      finish: { k: kFin, t: s.t[kFin] },
    },
    source,
    xs,
  };
}

export { nanSafe };

/** for tests */
export const _ballLeavesSpot = ballLeavesSpot, _clubLeaves = clubLeaves, _clubTurns = clubTurns;
