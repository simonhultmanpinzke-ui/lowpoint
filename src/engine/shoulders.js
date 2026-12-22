// Face on, the shoulders cross. A full turn takes the lead shoulder under the chin and the trail shoulder behind
// the head, so past about 90° each shows on the other's side of the picture. The body model will not have it:
// it reads the face, which still looks at the camera, and keeps the lead shoulder's label on the target side.
// At the top it finds the two shoulders about where they are, but with their labels swapped (Simon's frames,
// 2026-12-17). The dots then never cross, and the turn, read from how narrow the shoulder line looks, can never
// pass 90°: a full turn reads as an under-turn.
//
// So, face on, which of the model's two shoulder points is the lead is decided again, frame by frame:
//  - the straight arm points at its shoulder: from halfway back to impact the line from the lead wrist through
//    the lead elbow runs on toward the lead shoulder, after impact the trail arm's toward the trail shoulder
//    (a bent arm moves that point sideways, so it only says which of the two points, never where);
//  - from the lead arm parallel back to the lead arm parallel down, the lead shoulder is the lower one (it turns
//    down and toward the camera, the trail shoulder up and away); after impact the trail one is;
//  - the labels hold from frame to frame unless the evidence says otherwise, and they are the model's own at
//    halfway back and at impact, where the shoulders are square enough to be read right.
// Where the labels change, the two dots slide through each other (the line narrows to nothing and opens again)
// instead of jumping.
import { sides } from './geometry.js';

const UPPER_OVER_FORE = 1.3; // shoulder-to-elbow over elbow-to-wrist, about, for an adult arm
const SWITCH = 0.9;          // what a change of labels costs, in shoulder widths of evidence

const ok = (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  (p.length<4 || (Number.isFinite(p[3]) && p[3]>.15 && p[3]<=1));
const d2 = (a, b) => ok(a) && ok(b) ? Math.hypot(a[0] - b[0], a[1] - b[1]) : NaN;

/**
 * Face-on swing: put each shoulder's label on the right point (tr.lm, and tr.world to match).
 * ev: the swing's positions (ev.P.P2.k …). Returns the number of frames whose labels were swapped.
 */
export function placeShouldersFO(tr, hand, addrK, ev, fs) {
  const lm = tr.lm, n = lm?.length || 0;
  const S = sides(hand);
  const kOf = (p) => (Number.isInteger(ev?.P?.[p]?.k) ? ev.P[p].k : null);
  const k2 = kOf('P2'), k4 = kOf('P4'), k7 = kOf('P7');
  if (n < 10 || k2 == null || k4 == null || k7 == null || !(k2 < k4 && k4 < k7)) return 0;
  const k3 = kOf('P3') ?? Math.round((k2 + k4) / 2), k5 = kOf('P5') ?? Math.round((2 * k4 + k7) / 3);
  const k8 = kOf('P8') ?? Math.min(n - 1, k7 + Math.round(0.1 * fs)), k9 = kOf('P9') ?? Math.min(n - 1, k8 + Math.round(0.05 * fs));
  const k10 = Math.min(n - 1, kOf('P10') ?? k9 + Math.round(0.5 * fs));

  const around = [];
  for (let k = Math.max(0, addrK - 3); k <= Math.min(n - 1, addrK + 3); k++) if (ok(lm[k]?.[S.leadSh]) && ok(lm[k]?.[S.trailSh])) around.push(lm[k]);
  const med = (a) => { const q = a.filter(Number.isFinite).sort((x, y) => x - y); return q.length ? q[q.length >> 1] : NaN; };
  const w0 = med(around.map((f) => d2(f[S.leadSh], f[S.trailSh])));
  if (!(w0 > 4)) return 0;
  const ratio = (sh, el, wr) => {
    const r = med(around.map((f) => d2(f[sh], f[el]) / Math.max(1e-6, d2(f[el], f[wr]))));
    return Number.isFinite(r) ? 0.25 * UPPER_OVER_FORE + 0.75 * Math.min(1.6, Math.max(1.0, r)) : UPPER_OVER_FORE;
  };
  const rho = { lead: ratio(S.leadSh, S.leadEl, S.leadWr), trail: ratio(S.trailSh, S.trailEl, S.trailWr) };

  // How wide the line looks, signed as at address (lead side positive). With the labels kept by side it never
  // goes below zero: past 90° it narrows to almost nothing and then opens again on the same side. That second
  // opening, on the way to the top, is the crossing, and the narrowest point on the way down crosses it back.
  // It is the one sign that holds when the model hangs each arm on the shoulder that carries its label, so the
  // arm line points at the wrong point too (Simon's second clip, 2026-12-17).
  const x0 = med(around.map((f) => f[S.leadSh][0] - f[S.trailSh][0]));
  const sgn = x0 < 0 ? -1 : 1;
  const wx = [];
  for (let k = 0; k < n; k++) {
    const f = lm[k], A = f?.[S.leadSh], B = f?.[S.trailSh];
    wx.push(ok(A) && ok(B) ? sgn * (A[0] - B[0]) / w0 : NaN);
  }
  // a median over five frames, three below 45 fps: at 30 fps the chest passes 90° after impact in two frames, and
  // five frames' median hid the narrowing altogether (2026-12-17 scoreboard). Not wider in slow motion: at 120 fps
  // nine frames blunt the narrowing at the top as much
  const hw = fs > 0 && fs < 45 ? 1 : 2;
  const wm = (k) => med(wx.slice(Math.max(0, k - hw), k + hw + 1));
  const argmin = (a, b) => { let kb = -1, v = Infinity; for (let k = a; k <= b; k++) { const x = wm(k); if (x < v) { v = x; kb = k; } } return [kb, v]; };
  let crossA = -1, crossB = -1;
  {
    const [ka, va] = argmin(k2, k4), [kb, vb] = argmin(k4, k7);
    const top = Math.max(...Array.from({ length: Math.max(0, kb - ka + 1) }, (_, i) => wm(ka + i)).filter(Number.isFinite), -Infinity);
    // narrow at both ends, and clearly wider again in between
    if (ka > k2 && kb < k7 && ka < kb && va < 0.35 && vb < 0.35 && top - Math.max(va, vb) > 0.09) { crossA = ka; crossB = kb; }
  }
  // The same after impact. Turning on to the finish the chest comes round to face the target and past it, so the
  // line narrows to almost nothing a little after impact and opens again on the same side; from there the labels
  // kept by side are crossed (the scoreboard's face-on swings, 2026-12-17: the dots a shoulder width apart all
  // through the finish). The golfer turns one way only from impact to the finish, so the line opening again before
  // the finish can only be the chest passing 90°; a line that opens again after the finish is the golfer
  // unwinding, which turns them back across: that is where the labels cross back. A line that goes through to the
  // other side is a model that crossed the labels itself and is left alone.
  let crossC = -1, crossD = n;
  {
    const [kc, vc] = argmin(k7 + 1, k10);
    const top = Math.max(...Array.from({ length: Math.max(0, k10 - kc) }, (_, i) => wm(kc + 1 + i)).filter(Number.isFinite), -Infinity);
    if (kc > k7 && kc < k10 && vc < 0.35 && vc > -0.15 && top - vc > 0.12) {
      crossC = kc;
      if (k10 < n - 1) {
        const [kd, vd] = argmin(k10 + 1, n - 1);
        const after = Math.max(...Array.from({ length: Math.max(0, n - 1 - kd) }, (_, i) => wm(kd + 1 + i)).filter(Number.isFinite), -Infinity);
        if (kd > k10 && vd < 0.35 && after - vd > 0.12) crossD = kd;
      }
    }
  }
  const kLast = crossC >= 0 ? n - 1 : k10;

  // evidence for "keep" (0) and "swap" (1) in each frame from k2 to the finish, in shoulder widths
  const ks = [], cost = [];
  for (let k = k2; k <= kLast; k++) {
    const f = lm[k];
    const A = f?.[S.leadSh], B = f?.[S.trailSh];
    if (!ok(A) || !ok(B)) { ks.push(k); cost.push([0, 0]); continue; }
    const c = [0, 0];
    const cand = [[A, B], [B, A]]; // [lead, trail] for keep and for swap
    // the straight arm
    const armName = k <= k7 ? 'lead' : k <= k9 ? 'trail' : null;
    if (armName) {
      const [el, wr] = armName === 'lead' ? [S.leadEl, S.leadWr] : [S.trailEl, S.trailWr];
      const E = f[el], W = f[wr];
      if (ok(E) && ok(W) && Math.min(E[3] ?? 1, W[3] ?? 1) > 0.3) {
        const r = rho[armName], X = [E[0] + (E[0] - W[0]) * r, E[1] + (E[1] - W[1]) * r];
        for (const st of [0, 1]) c[st] += d2(cand[st][armName === 'lead' ? 0 : 1], X) / w0;
      }
    }
    // the lower shoulder: the lead one around the top, the trail one after impact
    const low = k >= k3 && k <= k5 ? 0 : k >= k8 && k <= k10 ? 1 : -1;
    if (low >= 0) for (const st of [0, 1]) {
      const [L, T] = cand[st], lower = low === 0 ? L : T, upper = low === 0 ? T : L;
      c[st] += 1.5 * Math.max(0, upper[1] - lower[1]) / w0;
    }
    // between the two narrowest points the labels kept by side are crossed: this outweighs a bent or misread arm
    if (crossA >= 0 && k > crossA && k < crossB) c[0] += 3;
    // and from the narrowest point after impact on through the finish, until the golfer unwinds back across
    if (crossC >= 0 && k > crossC) c[k < crossD ? 0 : 1] += 3;
    ks.push(k); cost.push(c);
  }
  // best labels over time (two states), held to the model's own at the start and at impact
  const m = ks.length, INF = 1e9, acc = [], back = [];
  for (let i = 0; i < m; i++) {
    const forced = ks[i] === k2 || ks[i] === k7 ? 0 : null;
    acc.push([0, 0]); back.push([0, 0]);
    for (const st of [0, 1]) {
      if (forced != null && st !== forced) { acc[i][st] = INF; continue; }
      if (i === 0) { acc[i][st] = cost[i][st]; continue; }
      const stay = acc[i - 1][st], move = acc[i - 1][1 - st] + SWITCH;
      acc[i][st] = Math.min(stay, move) + cost[i][st];
      back[i][st] = stay <= move ? st : 1 - st;
    }
  }
  const state = new Array(m);
  state[m - 1] = acc[m - 1][1] < acc[m - 1][0] ? 1 : 0;
  for (let i = m - 1; i > 0; i--) state[i - 1] = back[i][state[i]];
  // swap, and let the dots pass through each other over a few frames where the labels change
  const r = Math.max(2, Math.round(0.05 * fs));
  const switches = [];
  for (let i = 1; i < m; i++) if (state[i] !== state[i - 1]) switches.push(i - 0.5);
  let swapped = 0;
  for (let i = 0; i < m; i++) {
    const k = ks[i], f = lm[k];
    const A = f?.[S.leadSh], B = f?.[S.trailSh];
    if (!ok(A) || !ok(B)) continue;
    let L = A, T = B;
    if (state[i]) {
      L = B; T = A; swapped++;
      if (tr.world?.[k]) { const w = tr.world[k]; [w[S.leadSh], w[S.trailSh]] = [w[S.trailSh], w[S.leadSh]]; }
    }
    // A screen-space crossover need not exchange which shoulder is
    // closer to the camera. Keep the continuous depth ordering where
    // swapping the labels alone would reverse a clearly separated pair.
    if (state[i] && tr.world?.[k] && tr.world[k-1]) {
      const w = tr.world[k], prev = tr.world[k-1];
      const a = w[S.leadSh], b = w[S.trailSh];
      const before = prev[S.leadSh]?.[2] - prev[S.trailSh]?.[2];
      const after = a?.[2] - b?.[2];
      if (before * after < 0 && Math.min(Math.abs(before), Math.abs(after)) > .09) {
        w[S.leadSh] = [a[0], a[1], b[2]];
        w[S.trailSh] = [b[0], b[1], a[2]];
      }
    }
    const near = switches.reduce((a, s) => Math.min(a, Math.abs(i - s)), Infinity);
    const g = Math.min(1, near / r);
    const mid = [(L[0] + T[0]) / 2, (L[1] + T[1]) / 2];
    const at = (p) => [mid[0] + (p[0] - mid[0]) * g, mid[1] + (p[1] - mid[1]) * g];
    const nl = at(L), nt = at(T);
    f[S.leadSh] = [nl[0], nl[1], L[2], L[3]];
    f[S.trailSh] = [nt[0], nt[1], T[2], T[3]];
  }
  // Around the top the lead shoulder sits well below the trail one: turned about a spine bent over the ball it
  // goes down and under the chin, the trail one up behind the head (on the motion-capture swing the drop is about
  // 0.75 shoulder widths at the top). The model tends to read the line level there, so where it shows less drop
  // than the turn implies, the line is tilted to a cautious 0.6 of the width the turn has taken out of it. The
  // middle of the line and its width are kept. This is for the picture only (tr.shDisp, drawn by overlay.js):
  // the measurements keep the model's own heights.
  const TILT = 0.6;
  tr.shDisp = {};
  for (let k = k2; k <= k7; k++) {
    const wt = k < k3 ? (k - k2) / Math.max(1, k3 - k2) : k <= k5 ? 1 : (k7 - k) / Math.max(1, k7 - k5);
    const f = lm[k], L = f?.[S.leadSh], T = f?.[S.trailSh];
    if (!(wt > 0) || !ok(L) || !ok(T)) continue;
    const c = Math.min(1, Math.abs(L[0] - T[0]) / w0), want = TILT * w0 * Math.sqrt(1 - c * c), drop = L[1] - T[1];
    if (drop >= want) continue;
    const nd = drop + wt * (want - drop), my = (L[1] + T[1]) / 2;
    tr.shDisp[k] = { [S.leadSh]: [L[0], my + nd / 2, L[2], L[3]], [S.trailSh]: [T[0], my - nd / 2, T[2], T[3]] };
  }
  // After impact it is the other way round: the trail shoulder works down and under through the ball and stays
  // the lower one into the finish, less so as the golfer stands up (on the motion capture 0.9 shoulder widths
  // just past the cross, a quarter at the finish). Once the labels are crossed again there the model reads the
  // line level too (the scoreboard's face-on swings, 2026-12-17). The same cautious tilt, in full to the trail
  // arm parallel (P9) and easing to half by the finish. Square at impact the line is full width and wants none.
  for (let k = k7 + 1; k <= kLast; k++) {
    const wt = k <= k9 ? 1 : k < k10 ? 1 - (0.5 * (k - k9)) / Math.max(1, k10 - k9) : 0.5;
    const f = lm[k], L = f?.[S.leadSh], T = f?.[S.trailSh];
    if (!ok(L) || !ok(T)) continue;
    const c = Math.min(1, Math.abs(L[0] - T[0]) / w0), want = TILT * w0 * Math.sqrt(1 - c * c), drop = T[1] - L[1];
    if (drop >= want) continue;
    const nd = drop + wt * (want - drop), my = (L[1] + T[1]) / 2;
    tr.shDisp[k] = { [S.leadSh]: [L[0], my - nd / 2, L[2], L[3]], [S.trailSh]: [T[0], my + nd / 2, T[2], T[3]] };
  }
  return swapped;
}
