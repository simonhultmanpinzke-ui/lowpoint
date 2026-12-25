// Two phones filming the same swing, placed to each other. Each phone's own place is worked out from the golfer it sees (onpicture.js),
// which leaves the two several degrees apart and their clocks a few milliseconds off: at impact the clubhead moves 4 cm in a millisecond.
// Here both are found together, from what both see at the same moment: the joints the body model reads well, and the clubhead, which
// goes furthest and fastest of all. A pair of phones is right when the two lines of sight to the same thing meet.
import { PHONE } from './onpicture.js';
import { LM } from './landmarks.js';
import { showsHead } from './clubdirs.js';
import { lambdaFor, whittaker } from './smooth.js';

const JOINTS = [LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lknee, LM.rknee, LM.lank, LM.rank];
const TURNS = 2.5; // degrees
const N = 16; // seven numbers a phone (fitCamera), how far apart the clocks are, and the club's length

/** a point of the golf frame on the picture of a phone p (see fitCamera) */
export function onPhone(p, q, fo, dir, W, H) {
  const [s, D, turn, down, h, roll, round] = p, A = dir * (fo ? q[0] : q[1]), B = fo ? -q[1] : q[0], cr = Math.cos(round), sr = Math.sin(round);
  const a = A * cr - B * sr, b = A * sr + B * cr + D, a1 = a * Math.cos(turn) - b * Math.sin(turn), b1 = a * Math.sin(turn) + b * Math.cos(turn), z = q[2] - h, z1 = z * Math.cos(down) + b1 * Math.sin(down);
  const g = (s * D) / Math.max(0.5, b1 * Math.cos(down) - z * Math.sin(down)), x = g * a1, y = -g * z1, c = Math.cos(roll), e = Math.sin(roll);
  return [W / 2 + x * c - y * e, H / 2 + x * e + y * c];
}

const solve = (A, n) => { // Gauss, in place, last column the right side
  for (let i = 0; i < n; i++) {
    let b = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r;
    [A[i], A[b]] = [A[b], A[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const m = A[r][i] / A[i][i]; if (m) for (let c = i; c <= n; c++) A[r][c] -= m * A[i][c]; }
  }
  return A.map((r, i) => r[n] / r[i]);
};

/**
 * Where the two lines of sight pass closest, drawn toward body (weight wb) where there is one. more: a second thing that is a fixed
 * step away and seen as well, { step: [x, y, z], us, ws }: the clubhead, when it is the hands that are looked for.
 */
export function meet(cams, us, ws, X0, body, wb, its = 3, more = null) {
  let X = X0.slice(); const h = 1e-3;
  for (let it = 0; it < its; it++) {
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (let q = 0; q < (more ? 4 : 2); q++) {
      const v = q & 1, far = q > 1, at = far ? X.map((x, c) => x + more.step[c]) : X, u = far ? more.us[v] : us[v]; if (!u) continue;
      const { p, fo, dir, W, H } = cams[v], e = onPhone(p, at, fo, dir, W, H), J = [0, 1, 2].map((c) => { const Y = at.slice(); Y[c] += h; const g = onPhone(p, Y, fo, dir, W, H); return [(g[0] - e[0]) / h, (g[1] - e[1]) / h]; }), r = [u[0] - e[0], u[1] - e[1]], w = (far ? more.ws : ws)[v] ** 2;
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += w * (J[i][0] * J[j][0] + J[i][1] * J[j][1]); A[i][3] += w * (J[i][0] * r[0] + J[i][1] * r[1]); }
    }
    for (let i = 0; i < 3; i++) { A[i][i] += (body ? wb * wb : 0) + 1e-6; if (body) A[i][3] += wb * wb * (body[i] - X[i]); }
    const d = solve(A, 3), l = Math.hypot(...d); X = X.map((x, i) => x + d[i] * Math.min(1, 0.5 / (l || 1))); if (l < 1e-5) break;
  }
  return X;
}

/** The clubhead between two pictures: it turns about the hands from one to the next. */
function turning(C, x) {
  const i = Math.max(0, Math.min(C.length - 2, Math.floor(x))), u = x - i, a = C[i], b = C[i + 1]; if (!a?.hands || !b?.hands || !a.head || !b.head) return null;
  const A = [a.head[0] - a.hands[0], a.head[1] - a.hands[1]], B = [b.head[0] - b.hands[0], b.head[1] - b.hands[1]], ta = Math.atan2(A[1], A[0]); let tb = Math.atan2(B[1], B[0]); if (tb - ta > Math.PI) tb -= 2 * Math.PI; else if (ta - tb > Math.PI) tb += 2 * Math.PI;
  if (Math.abs(tb - ta) > 1.2) return null; const r = Math.hypot(...A) * (1 - u) + Math.hypot(...B) * u, th = ta + (tb - ta) * u; return [a.hands[0] + (b.hands[0] - a.hands[0]) * u + r * Math.cos(th), a.hands[1] + (b.hands[1] - a.hands[1]) * u + r * Math.sin(th)];
}

/**
 * @param o { t: [k] the master clock, F: [k][33] the golfer in 3D, views: [{ view, dir, W, H, phone (fitCamera's p), lm: [j][33], club: [j] { head, seen, conf }, at(k), fs }] the
 *   master's first, from, to: master frames to read, sig: { joint, body, head } metres, clock: seconds the clocks may be apart }
 * @returns { phones: [p, p], clock: seconds to add to the second one's time, heads: n used, rms } or null
 */
export function pairPhones(o) {
  const { t, F, views, from, to } = o, sig = { joint: 0.04, body: 0.08, head: 0.02, len: 0.04, ...o.sig }, few = { joint: 48, head: 60, ...o.few }, clock = o.clock ?? 0.008, [M, O] = views, cam = views.map((v) => ({ p: v.phone.slice(), seen: v.seen, fo: v.view === 'fo', dir: v.dir, W: v.W, H: v.H }));
  const obs = [], step = Math.max(1, Math.floor((to - from) / 60)); let nj = 0, nh = 0;
  for (let k = from; k <= to; k++) {
    if ((k - from) % step === 0) for (const j of JOINTS) { const a = M.lm[k]?.[j], q = O.lm[Math.round(O.at(k))]?.[j]; if (a && q && a[3] > 0.5 && q[3] > 0.5 && F[k][j]) { obs.push({ k, j, body: F[k][j].slice(0, 3), X: F[k][j].slice(0, 3), c: Math.sqrt(a[3] * q[3]) }); nj++; } }
    const a = M.club[k], x = O.at(k), i = Math.floor(x), q = O.club[i], r = O.club[i + 1]; if (showsHead(M, a) && showsHead(O, q) && showsHead(O, r) && a.conf > 0.3) { obs.push({ k, head: true, X: null, c: 1 }); nh++; }
  }
  if (nj < 40 || nh < 12) return null;
  const wj = Math.min(1, Math.sqrt(few.joint / nj)), wh = Math.min(1, Math.sqrt(few.head / nh));
  // what the second camera sees at a moment between two of its pictures
  const lerp = (A, x, get) => { const i = Math.max(0, Math.min(A.length - 2, Math.floor(x))), u = x - i, a = get(A[i]), b = get(A[i + 1]); return a && b ? [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] : null; };
  const turn = (x) => turning(O.club, x);
  const s0 = cam.map((c) => c.p[0]);
  for (const q of obs) { const s = q.head ? sig.head : sig.joint, w = (q.head ? wh : wj) * q.c; q.ws = s0.map((x) => w / (s * x)); q.wb = w / sig.body; q.u0 = q.head ? M.club[q.k].head : M.lm[q.k][q.j]; if (q.head) q.g0 = M.club[q.k].hands; }
  const all = (P, warm) => { // everything that is off, for phones and clock P
    const cs = cam.map((c, v) => ({ ...c, p: P.slice(7 * v, 7 * v + 7) })), out = [];
    for (const q of obs) {
      const x = O.at(q.k) + P[14] * O.fs, u1 = q.head ? turn(x) : lerp(O.lm, x, (f) => f?.[q.j]); if (!u1) { out.push(0, 0, 0, 0, 0, 0, 0); continue; }
      const X = meet(cs, [q.u0, u1], q.ws, q.X || (q.head ? F[q.k][LM.lwr] : q.body), q.body, q.wb, q.X ? 2 : 8); if (warm) q.X = X;
      const a = onPhone(cs[0].p, X, cs[0].fo, cs[0].dir, cs[0].W, cs[0].H), b = onPhone(cs[1].p, X, cs[1].fo, cs[1].dir, cs[1].W, cs[1].H);
      out.push(q.ws[0] * (a[0] - q.u0[0]), q.ws[0] * (a[1] - q.u0[1]), q.ws[1] * (b[0] - u1[0]), q.ws[1] * (b[1] - u1[1]));
      if (q.head) { // the club keeps its length, whichever way it points: that says how far round the golfer the two stand from each other
        const i = Math.max(0, Math.min(O.club.length - 2, Math.floor(x))), u = x - i, ga = O.club[i].hands, gb = O.club[i + 1].hands, g1 = [ga[0] + (gb[0] - ga[0]) * u, ga[1] + (gb[1] - ga[1]) * u], G = meet(cs, [q.g0, g1], q.ws, q.G || F[q.k][LM.lwr], null, 0, q.G ? 2 : 8); if (warm) q.G = G;
        out.push((wh / sig.len) * (Math.hypot(X[0] - G[0], X[1] - G[1], X[2] - G[2]) - P[15]), 0, 0);
      } if (!q.head) out.push(q.wb * (X[0] - q.body[0]), q.wb * (X[1] - q.body[1]), q.wb * (X[2] - q.body[2]));
    }
    return out;
  };
  let P = [...cam[0].p, ...cam[1].p, 0, o.len]; const at0 = P.slice(), own = (c, usual, s) => usual.map((x, i) => (c.seen && PHONE.seen[i] ? (s ? PHONE.seen[i] : [0, c.seen.D, 0, 0, c.seen.h, 0, c.seen.round][i]) : x)), sd = [...cam.flatMap((c) => own(c, PHONE.sd, true)), clock, 0.04 * o.len], c0 = [...cam.flatMap((c) => own(c, PHONE.at, false)), 0, o.len], h = P.map((x, i) => (i === 14 ? 1e-4 : i === 15 ? 1e-3 : [x * 1e-3, 1e-2, 1e-3, 1e-3, 1e-2, 1e-3, 1e-3][i % 7]));
  let rms = 0;
  for (let it = 0; it < (o.its || 8); it++) {
    const r = all(P, true), J = h.map((d, i) => { const Q = P.slice(); Q[i] += d; const g = all(Q, false); return g.map((x, z) => (x - r[z]) / d); });
    // what is far off counts for little: whole points at a time
    const W = new Float64Array(r.length); let z = 0; for (const q of obs) { const m = 7, sc = (q.head ? wh : wj) * 1; let e = 0; for (let i = 0; i < m; i++) e += r[z + i] ** 2; const w = 1 / (1 + e / (sc * sc * 9)) ** 2; for (let i = 0; i < m; i++) W[z + i] = w; z += m; }
    const A = Array.from({ length: N }, () => new Float64Array(N + 1));
    for (let i = 0; i < N; i++) { for (let j = 0; j <= i; j++) { let s = 0; const a = J[i], b = J[j]; for (let q = 0; q < r.length; q++) s += W[q] * a[q] * b[q]; A[i][j] = A[j][i] = s; } let s = 0; for (let q = 0; q < r.length; q++) s -= W[q] * J[i][q] * r[q]; A[i][N] = s; }
    for (let i = 0; i < N; i++) { const m = sd[i] ? 1 / (sd[i] * sd[i]) : 1e-9; A[i][i] += m; A[i][N] += m * (c0[i] - P[i]); }
    for (let i = 0; i < N; i += 7) if (i < 14) A[i][i] += 1 / (0.03 * at0[i]) ** 2, A[i][N] += (at0[i] - P[i]) / (0.03 * at0[i]) ** 2; // the golfer's size on the picture
    const d = solve(A.map((x) => Array.from(x)), N); if (!d.every(Number.isFinite)) return null;
    let mv = 0; P = P.map((x, i) => { mv = Math.max(mv, Math.abs(d[i]) / h[i]); return x + d[i]; }); for (const i of [1, 8]) P[i] = Math.max(1.8, Math.min(9, P[i]));
    rms = Math.sqrt(r.reduce((s, x, i) => s + W[i] * x * x, 0) / obs.length); if (mv < 0.05) break;
  }
  // the solved body turns a little less than the golfer does, which puts both phones too far round (see phoneOf)
  const phones = [P.slice(0, 7), P.slice(7, 14)]; phones.forEach((p, i) => { if (!cam[i].seen) p[6] -= ((cam[i].dir || 1) * TURNS * Math.PI) / 180; });
  return { phones, clock: P[14], len: P[15], heads: nh, joints: nj, rms };
}

/**
 * How far, in metres, the clubhead found in 3D lies from where each camera saw it, over the pictures either side of master frame k: a
 * 3D club that does not land on the clubhead in the videos is not to be believed, however smooth it looks.
 * @returns [{ view, miss }], miss NaN where that camera did not see it
 */
export function offPicture(head, views, k, reach = 1) {
  return views.map((v) => {
    const out = [];
    for (let i = Math.max(0, k - reach); i <= Math.min(head.length - 1, k + reach); i++) { const x = v.at(i), j = Math.floor(x), u = x - j, a = v.club[j], b = v.club[j + 1] || a; if (!showsHead(v, a) || !showsHead(v, b) || !head[i]) continue; const p = onPhone(v.phone, head[i], v.view === 'fo', v.dir, v.W, v.H); out.push(Math.hypot(p[0] - a.head[0] - (b.head[0] - a.head[0]) * u, p[1] - a.head[1] - (b.head[1] - a.head[1]) * u) / v.phone[0]); }
    out.sort((x, y) => x - y); return { view: v.view, miss: out.length ? out[out.length >> 1] : NaN };
  });
}

const WRIST = 0.045; // metres: how far a wrist's dot may be from where the solved golfer has that wrist before it counts for a quarter

/**
 * The middle of the hands, from where both phones see them and from the solved golfer.
 * @param o as in pairPhones, with the phones and the clock already put right
 * @param o.club the club in 3D as solved (head, wrists): where the clubhead is seen then says where the hands are too
 * @returns [k][x, y, z] metres
 */
export function handsOfPair({ t, F, views, club = null }, { seen = 0.03, body = 0.05, fc = 14, head = 0.025 } = {}) {
  const n = t.length, [M, O] = views, cam = views.map((v) => ({ p: v.phone, fo: v.view === 'fo', dir: v.dir, W: v.W, H: v.H })), ws0 = cam.map((c) => 1 / (seen * c.p[0])), G = F.map((f) => [0, 1, 2].map((c) => (f[LM.lwr][c] + f[LM.rwr][c]) / 2));
  // One hand hides the other from behind at impact and face on at the top, and the body model guesses at the hidden wrist, 10 cm off
  // as easily as not. Each wrist's dot counts by how near it is to where the solved golfer has that wrist.
  const look = (v, c, f, x) => {
    const i = Math.max(0, Math.min(v.lm.length - 2, Math.floor(x))), u = x - i; let e = [0, 0], w = 0; const at = (j) => onPhone(c.p, f[j], c.fo, c.dir, c.W, c.H), l = at(LM.lwr), r = at(LM.rwr);
    for (const [j, q] of [[LM.lwr, l], [LM.rwr, r]]) { const a = v.lm[i]?.[j], b = v.lm[i + 1]?.[j] || a; if (!a) continue; const d = [0, 1].map((z) => a[z] + (b[z] - a[z]) * u - q[z]), g = 1 / (1 + (Math.hypot(...d) / (WRIST * c.p[0])) ** 2) ** 2; e = [e[0] + g * d[0], e[1] + g * d[1]]; w += g; }
    return w > 0.02 ? { at: [(l[0] + r[0]) / 2 + e[0] / w, (l[1] + r[1]) / 2 + e[1] / w], w: Math.min(1, w) } : null;
  };
  const T = G.map((g, k) => {
    const x = O.at(k), C = O.club, i = Math.max(0, Math.min(C.length - 2, Math.floor(x))), u = x - i; if (u < -0.5 || u > 1.5) return null;
    const A0 = look(M, cam[0], F[k], k), B0 = look(O, cam[1], F[k], x); if (!A0 || !B0) return null; const ws = [ws0[0] * Math.sqrt(A0.w), ws0[1] * Math.sqrt(B0.w)];
    const A = M.club[k], more = club ? { step: club.head[k].map((q, c) => q - club.wrists[k][c]), us: [showsHead(M, A) ? A.head : null, turning(C, x)], ws: cam.map((c) => 1 / (head * c.p[0])) } : null; if (more && !(showsHead(O, C[i]) && showsHead(O, C[i + 1]))) more.us[1] = null;
    return meet(cam, [A0.at, B0.at], ws, g, g, 1 / body, 3, more);
  });
  const fs = (n - 1) / (t[n - 1] - t[0] || 1), w = Float64Array.from(T, (x) => (x ? 1 : 0.01)), S = [0, 1, 2].map((c) => whittaker(Float64Array.from(T, (x, k) => (x ? x[c] : G[k][c])), w, lambdaFor(fs, fc)));
  return G.map((_, k) => [S[0][k], S[1][k], S[2][k]]);
}
