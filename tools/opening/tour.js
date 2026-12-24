import { TOUR } from './tourshape.js';
// A different golfer's swing every seed: the captured swing with its hips, chest, spine, arms, legs and timing moved
// on their own, smoothly and by random amounts, so no part's motion can be told from another's.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const R = Math.PI / 180;
const rotv = (v, ax, th) => { const c = Math.cos(th), s = Math.sin(th), d = dot(ax, v), x = cross(ax, v); return [0, 1, 2].map((i) => v[i] * c + x[i] * s + ax[i] * d * (1 - c)); };
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export const rngf = (seed) => { // (golfers from a million up: seeds side by side gave golfers side by side, every one of a batch with the same hips, so theirs are scrambled first)
  if (seed >= 1e6) { let a = Math.imul((seed ^ (seed >>> 15)) | 0, 0x2c1b3c6d) ^ 0x5bd1e995; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  let s = (seed * 2654435761) % 2147483647 || 1; for (let i = 0; i < 5; i++) s = (s * 16807) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/** the feet of the finish: the trail foot up on its toe and turned to the target, the lead foot flat and opened a little */
function feet(F, P) {
  const A = F[P.P1].lm, Z = [0, 0, 1], D = Math.PI / 180;
  const put = (T, vs, yaw, pitch) => { const f = rotv(norm([-vs[1][0], -vs[1][1], 0]), Z, yaw), lat = cross(f, Z); return vs.map((v) => add(T, rotv(rotv(v, Z, yaw), lat, -pitch))); };
  const p0 = F.map((f) => { const v = sub(f.lm[30], f.lm[32]), a = sub(A[30], A[32]); return Math.atan2(v[2], Math.hypot(v[0], v[1])) - Math.atan2(a[2], Math.hypot(a[0], a[1])); });
  return F.map((f, k) => {
    const lm = f.lm.slice(), w = ease((k - P.P6 + 4) / (P.P10 - P.P6 - 8)), w0 = ease((k - P.P4) / (P.P6 - P.P4)), T = add(A[32], [0.085 * ease((k - P.P7) / (P.P10 - P.P7)), 0.0, -0.012 * w]);
    const [an, he] = put(T, [sub(A[28], A[32]), sub(A[30], A[32])], -52 * D * w, Math.max(p0[k] * w0 * (1 - w), 0) + 74 * D * w);
    lm[28] = an; lm[30] = he; lm[32] = T;
    const wl = ease((k - P.P5) / 14), lt = 24 * D * ease((k - P.P7) / 40), c = A[29], turn = (q) => add(c, rotv(sub(q, c), Z, -lt)); for (const j of [27, 29, 31]) { const q = turn(A[j]); lm[j] = f.lm[j].map((v, i) => v + (q[i] - v) * wl); }
    // the head comes up to follow the ball
    const wh = ease((k - P.P8 - 3) / 34), E = mid(f.lm[7], f.lm[8]), G = F[P.P10].lm, E1 = mid(G[7], G[8]); if (wh > 0 && k < P.P10) for (let j = 0; j <= 10; j++) lm[j] = add(E, sub(f.lm[j], E).map((v, i) => v + (G[j][i] - E1[i] - v) * wh));
    return { ...f, lm };
  });
}
export function genSwing(M) {
  const P = M.P, n = M.frames.length, own = carry(feet(M.frames, P), P, 1);
  const keys = ['P1', 'P2', 'P4', 'P6', 'P7', 'P8', 'P10'].map((q) => P[q]), fac = TOUR.fac;
  const knots = [[0, 0]]; let t = 0, prev = 0;
  for (let i = 0; i < keys.length; i++) { t += ((keys[i] - prev) / M.fps) * (i === 0 ? 1 : fac[i - 1]); knots.push([t, keys[i]]); prev = keys[i]; }
  knots.push([t + (n - 2 - prev) / M.fps, n - 2]);
  const at = (tt) => { for (let i = 1; i < knots.length; i++) if (tt <= knots[i][0]) { const [ta, a] = knots[i - 1], [tb, b] = knots[i]; return a + ((b - a) * (tt - ta)) / (tb - ta || 1); } return n - 2; };
  const tOf = (x) => { for (let i = 1; i < knots.length; i++) if (x <= knots[i][1]) { const [ta, a] = knots[i - 1], [tb, b] = knots[i]; return ta + ((tb - ta) * (x - a)) / (b - a || 1); } return knots[knots.length - 1][0]; };
  return { M: { ...M, frames: own.frames }, lead: own.lead, at, tOf, T: knots[knots.length - 1][0] };
}
/**
 * The captured swing is a beginner's: hips 20 cm back and the trunk over the front foot at the top, the shoulders still closed at impact,
 * the lead arm at a right angle. This carries it the way golfers from tour players to beginners do: hips, trunk, shoulders and knees at
 * address, the top, impact and the finish drawn from how those really stand, and the hands and club taken along with the chest.
 * The lead arm is straightened afterwards (reach in golfer.js), as only there the arm's length is known; how far is in `lead`.
 */
export function carry(F, P, seed) {
  const r = rngf(seed * 13 + 5), g = () => 0, D = Math.PI / 180, Z = [0, 0, 1], X = [1, 0, 0], Y = [0, 1, 0];
  const ks = ['P1', 'P4', 'P7', 'P10'].map((q) => P[q]), draw = (...a) => a.map(([m, sd]) => m + sd * g());
  const H = 1.75, L = (f, a, b) => Math.hypot(...sub(f.lm[a], f.lm[b]));
  const at = (f) => { const h = mid(f.lm[23], f.lm[24]), s = mid(f.lm[11], f.lm[12]), t = sub(s, h), l = sub(f.lm[11], f.lm[12]), w = sub(f.lm[23], f.lm[24]); return { h, side: Math.atan2(t[0], t[2]), bend: Math.atan2(t[1], t[2]), chest: Math.atan2(l[1], l[0]), hip: Math.atan2(w[1], w[0]), tilt: Math.atan2(l[2], Math.hypot(l[0], l[1])) }; };
  const un = (a) => { for (let i = 1; i < a.length; i++) { while (a[i] - a[i - 1] > Math.PI) a[i] -= 2 * Math.PI; while (a[i] - a[i - 1] < -Math.PI) a[i] += 2 * Math.PI; } return a; };
  const N = F.map(at), hipY = un(N.map((v) => v.hip)), chY = un(N.map((v) => v.chest)), a0 = N[ks[0]].h;
  // at P1, P2, P4, P6, P7, P9 and P10
  const k7 = ['P1', 'P2', 'P4', 'P6', 'P7', 'P9', 'P10'].map((q) => P[q]), one = (sds, ...m) => { const a = g(), b = g(), c = g(), z = g(); return m.map((v, i) => v + sds[i] * (i === 0 ? z : i < 3 ? 0.9 * a + 0.45 * g() * (i > 1) : i < 6 ? 0.85 * b + 0.5 * g() * (i > 3) : c)); }; // (one part of the swing carried off its middle all along, not up and down)
  const sc = (v, m) => v.map((x) => x * m), T = TOUR, want = { px: sc(T.px, H), py: sc(T.py, H), side: sc(T.side, D), bend: sc(T.bend, D), tilt: sc(T.tilt, D), hip: sc(T.hip, D), chest: sc(T.chest, D) };
  const knee = T.knee;
  const have = (q, k) => (q === 'px' ? N[k].h[0] - a0[0] : q === 'py' ? N[k].h[1] - a0[1] : q === 'hip' ? hipY[k] : q === 'chest' ? chY[k] : N[k][q]);
  const d = Object.fromEntries(Object.entries(want).map(([q, v]) => [q, v.map((x, i) => x - have(q, k7[i]))]));
  const over = (v, k) => { let o = v[0]; for (let i = 1; i < 4; i++) if (k > ks[i - 1]) o = v[i - 1] + (v[i] - v[i - 1]) * ease((k - ks[i - 1]) / (ks[i] - ks[i - 1])); return o; };
  // what each part is moved by in every frame: straight from one of those moments to the next, then evened out over a twentieth of a second
  const even = (y, sd) => y.map((_, k) => { let o = 0, w = 0; for (let j = -3 * sd; j <= 3 * sd; j++) { const e = Math.exp(-0.5 * (j / sd) ** 2); o += e * y[Math.max(0, Math.min(y.length - 1, k + j))]; w += e; } return o / w; });
  const go = Object.fromEntries(Object.entries(d).map(([q, v]) => [q, even(F.map((_, k) => { if (k <= k7[0]) return v[0]; for (let i = 1; i < 7; i++) if (k <= k7[i]) return v[i - 1] + ((v[i] - v[i - 1]) * (k - k7[i - 1])) / (k7[i] - k7[i - 1]); return v[6]; }), 6)]));
  const reach = (f, h, kn, a, off, hm, b) => { const s = L(f, h, kn), t = L(f, kn, a), q = add(hm, off), R2 = s * s + t * t + 2 * s * t * Math.cos(b * D); return f.lm[a][2] + Math.sqrt(Math.max(0.01, R2 - (q[0] - f.lm[a][0]) ** 2 - (q[1] - f.lm[a][1]) ** 2)) - off[2]; };
  const lf = sc(T.lift, D), dp = sc(T.deep, D), zs = [];
  const frames = F.map((f, k) => {
    const V = (q) => go[q][k], hm = N[k].h, sm = mid(f.lm[11], f.lm[12]), hr = V('hip'), p = add(hm, [V('px'), V('py'), 0]), oL = rotv(sub(f.lm[23], hm), Z, hr), oT = rotv(sub(f.lm[24], hm), Z, hr);
    // the pelvis as high as the knees of this golfer put it: both at address, the trail one at the top, the lead one through impact
    const w = over([0.5, 0.03, 0.97, 1], k), zl = reach(f, 23, 25, 27, oL, p, over(knee.l, k)), zt = reach(f, 24, 26, 28, oT, p, over(knee.t, k)), ml = reach(f, 23, 25, 27, oL, p, 4), mt = reach(f, 24, 26, 28, oT, p, 4);
    p[2] = Math.min(w * zl + (1 - w) * zt, ml, mt); zs.push(p[2]);
    return { p, oL, oT, V, sm, hm, f };
  });
  // (that height comes from two legs taking turns: made even)
  const zz = zs.map((_, k) => { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { const q = Math.max(0, Math.min(zs.length - 1, k + j)), a = Math.exp(-((j / 3) ** 2)); s += a * zs[q]; w += a; } return s / w; });
  const out = frames.map(({ p, oL, oT, V, sm, hm, f }, k) => {
    p[2] = zz[k] - T.squat * Math.exp(-(((k - (P.P5 + P.P6) / 2) / 9) ** 2)); const n = at(f), t0 = sub(sm, hm), l0 = sub(f.lm[11], f.lm[12]);
    // the trunk leaned to where it should be, then the shoulder line turned and tilted: together one turn of the chest
    const side = n.side + V('side'), bend = n.bend + V('bend'), t1 = norm([Math.tan(side), Math.tan(bend), 1]).map((v) => v * Math.hypot(...t0) * (Math.abs(bend) < 1.5 ? 1 : 1)), ch = Math.atan2(l0[1], l0[0]) + V('chest'), ti = n.tilt + V('tilt'), l1 = [Math.cos(ch) * Math.cos(ti), Math.sin(ch) * Math.cos(ti), Math.sin(ti)];
    const base = (t, l) => { const y = norm(t), x = norm(add(l, y, -dot(l, y))); return [x, y, cross(x, y)]; }, A = base(t0, l0), B = base(t1, l1), rot = (v) => { const c = A.map((u) => dot(u, v)); return [0, 1, 2].map((i) => B[0][i] * c[0] + B[1][i] * c[1] + B[2][i] * c[2]); };
    const m1 = add(p, t1), half = Math.hypot(...l0) / 2, S = (s) => add(m1, l1, s * half), H0 = mid(f.lm[15], f.lm[16]);
    const lift = over(lf, k), deep = over(dp, k), lat = B[0], arm = (v) => rotv(rotv(rot(v), lat, lift), B[1], deep), H1 = add(m1, arm(sub(H0, sm))), cl = (v) => arm(v);
    const e0 = mid(f.lm[7], f.lm[8]), e1 = add(m1, rotBy(sub(e0, sm), t0, t1)), kneeAt = (h, kn, a, h1) => { const s = L(f, h, kn), t = L(f, kn, a), v = sub(f.lm[a], h1), D2 = Math.min(s + t - 1e-3, Math.hypot(...v)), u = norm(v), o0 = sub(f.lm[kn], f.lm[h]), o = norm(add(o0, u, -dot(o0, u))), x = (s * s - t * t + D2 * D2) / (2 * D2); return add(add(h1, u, x), o, Math.sqrt(Math.max(0, s * s - x * x))); };
    const chin = (v, k) => rotv(v, norm(sub(f.lm[8], f.lm[7])), -T.chin * D * (1 - ease((k - P.P8) / 34)));
    const hl = add(p, oL), ht = add(p, oT);
    const lm = f.lm.map((q, j) => (j <= 10 ? add(e1, chin(sub(q, e0), k)) : j === 11 ? S(1) : j === 12 ? S(-1) : j <= 22 ? add(m1, arm(sub(q, sm))) : j === 23 ? hl : j === 24 ? ht : j === 25 ? kneeAt(23, 25, 27, hl) : j === 26 ? kneeAt(24, 26, 28, ht) : q));
    return { ...f, lm, butt: add(H1, cl(sub(f.butt, H0))), head: add(H1, cl(sub(f.head, H0))), toe: norm(cl(f.toe)), face: norm(cl(f.face)) };
  });
  return { frames: out, lead: T.lead };
}
const rotBy = (v, a, b) => { const x = norm(a), y = norm(b), c = cross(x, y), s = Math.hypot(...c); return s < 1e-6 ? v : rotv(v, c.map((q) => q / s), Math.atan2(s, dot(x, y))); };

/** a random golfer, clothes, light and camera */
export function genCfg(seed, view) {
  const r = rngf(seed * 7 + (view === 'fo' ? 1 : 2)), u = (a, b) => a + (b - a) * r(), pick = (a) => a[Math.floor(r() * a.length)];
  const hsl = (h, s, l) => `hsl(${h | 0},${s | 0}%,${l | 0}%)`;
  const dist = u(2.6, 6), share = u(0.34, 0.66); // the golfer's share of the picture's height
  const fov = (2 * Math.atan((0.95 / share) / dist)) * 180 / Math.PI;
  return {
    view, seed, W: 432, H: 768, mesh: pick(['man', 'man', 'woman', 'big', 'thin', 'mus', 'wbig', 'wthin']), sx: u(0.94, 1.06), sy: u(0.965, 1.035),
    shirt: pick([hsl(u(0, 360), u(20, 90), u(18, 80)), '#f2f2f0', '#17181c', hsl(u(200, 240), u(30, 70), u(20, 60))]), pants: pick(['#1c1d22', '#e9e5da', '#c9bd9f', '#8b8f96', hsl(u(200, 230), 35, u(18, 45)), hsl(u(0, 360), u(10, 50), u(25, 75))]),
    skin: pick(['#e8c0a2', '#d9a883', '#c99b7c', '#a8744f', '#7b4f35', '#4f3324']), cap: pick(['#20242c', '#f4f4f2', '#b52a2a', '#2c4a8c', '#2b1d14', '#3a2a1c', '#c9a66b']), noBrim: r() < 0.3, shorts: r() < 0.35, long: r() < 0.25,
    hair: pick(['#2b1d14', '#5a3b22', '#a98352', '#8a8a8a']), sky: pick(['blue', 'cloudy', 'evening', 'blue', 'indoor']), grass: pick(['#5f8038', '#6d8a3e', '#4d6e35', '#8a8f55', '#7d7f80']), club: pick(['driver', '7i', '7i', '3w', 'pw']),
    dist, fov, camH: u(0.6, 1.7), yaw: u(-16, 16), roll: u(-2, 2), aimX: u(-0.25, 0.25), aimZ: u(0.8, 1.25), clutter: r() < 0.7,
  };
}
