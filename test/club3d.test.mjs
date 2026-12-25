// The club in 3D from a phone that does not stand exactly in line (src/engine/clubdirs.js): where it stood is worked out from the
// golfer (fitCamera) and used to say which way the club points.
//   node test/club3d.test.mjs
import { camera, clubIn3D, onGround } from '../src/engine/clubdirs.js';
import { fitCamera } from '../src/engine/onpicture.js';
import { sides } from '../src/engine/geometry.js';
import { readStrike } from '../src/engine/club3d.js';

let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
const R = Math.PI / 180, W = 720, H = 1280, fs = 120, S = sides('right'), LEN = 0.952, LIE = 62; // (that long, the head lies on the ground at address)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) / R, mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// a swing: the club goes round in one tilted plane, back 250 degrees, down through the ball and round to the finish; the hands go with it
const keys = [[0, 0], [0.3, 0], [1.15, -250], [1.4, 0], [1.9, 230], [2.05, 230]], n = Math.round(2.05 * fs) + 1, el = (LIE - 4) * R;
const phi = Array.from({ length: n }, (_, k) => { const t = k / fs; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0] + 1e-9) { const [a, p] = keys[i - 1], [b, q] = keys[i], u = (t - a) / (b - a), e = i === 3 ? u * u : i === 4 ? 1 - (1 - u) ** 4.35 : (1 - Math.cos(Math.PI * u)) / 2; return p + (q - p) * e; } return 230; });
const dir = phi.map((f) => [Math.sin(f * R), Math.cos(f * R) * Math.cos(el), -Math.cos(f * R) * Math.sin(el)]);
const F = phi.map((f, k) => {
  const g = 0.62 * f * R, turn = -0.36 * f * R, q = Array.from({ length: 33 }, () => null), pair = (l, r, half, y, z, a) => { q[l] = [half * Math.cos(a), y + half * Math.sin(a), z]; q[r] = [-half * Math.cos(a), y - half * Math.sin(a), z]; };
  pair(11, 12, 0.19, 0.3, 1.42, turn); pair(23, 24, 0.13, 0, 0.95, turn / 2); pair(25, 26, 0.17, 0.12, 0.5, 0); pair(27, 28, 0.2, 0, 0.08, 0);
  const h = [0.6 * Math.sin(g), 0.32 - 0.12 * Math.cos(g) + 0.1, 1.42 - 0.62 * Math.cos(g) * 0.95]; q[15] = [h[0] + 0.02, h[1], h[2] + 0.03]; q[16] = [h[0] - 0.02, h[1], h[2] - 0.03];
  for (const [e, s, w] of [[13, 11, 15], [14, 12, 16]]) q[e] = [0, 1, 2].map((c) => (q[s][c] + q[w][c]) / 2 - (c === 2 ? 0.06 : 0));
  return q;
});
const first = (t0, t1, f) => { for (let k = Math.round(t0 * fs); k < Math.round(t1 * fs); k++) if (f(phi[k])) return k; return Math.round(t1 * fs); };
const P = { P1: Math.round(0.3 * fs), P2: first(0.3, 1.15, (p) => p <= -90), P3: first(0.3, 1.15, (p) => p <= -165), P4: Math.round(1.15 * fs), P5: first(1.15, 1.4, (p) => p >= -165), P6: first(1.15, 1.4, (p) => p >= -90), P7: Math.round(1.4 * fs), P8: first(1.4, 1.9, (p) => p >= 90), P9: first(1.4, 1.9, (p) => p >= 165), P10: Math.round(1.9 * fs) };
const hand = (k) => [0, 1, 2].map((c) => (F[k][15][c] + F[k][16][c]) / 2);

for (const [view, side] of [['fo', 1], ['dtl', 1], ['dtl', -1]]) {
  // 12 degrees round to one side, waist high, tilted down a little and not quite level
  const true_ = [340, 4.2, 0.05 * side, 0.05, 1.0, 1.2 * R, 12 * side * R], cal = { s: 340 * 1.03, x0: W / 2 - 340 * 4.2 * Math.tan(0.05 * side), groundY: H / 2 + 340 * 0.8, dir: side, heightM: 1.8 }, name = `${view === 'fo' ? 'face on' : 'from behind'}${side < 0 ? ', the ball on the left' : ''}`;
  const { put } = fitCamera(F.slice(0, 1), [], { view, W, H, cal }), lm = F.map((f) => f.map((q) => (q ? [...put(true_, q), 0, 1] : null))), { p } = fitCamera(F, lm, { view, W, H, cal });
  check(Math.abs(p[6] - true_[6]) < 2 * R, `${name}: how far round the phone stands is found (${(p[6] / R).toFixed(1)} degrees, true ${(true_[6] / R).toFixed(0)})`);
  const cam = camera({ view, dir: side, W, H, s: cal.s, phone: true_ }); let off = 0, way = 0;
  for (let k = 0; k < n; k += 7) {
    const h = hand(k), hp = put(true_, h), tip = put(true_, h.map((x, c) => x + LEN * dir[k][c])), q = cam.project(hp, dir[k], LEN, cam.depth(h));
    off = Math.max(off, Math.hypot(q[0] - tip[0], q[1] - tip[1])); way = Math.max(way, Math.min(...cam.both(hp, tip, LEN, cam.depth(h)).map((d) => ang(d, dir[k]))));
  }
  check(off < 1e-6 && way < 3, `${name}: the club lands where that phone sees it, and one of the two ways it can point is the true one`);
  const club = F.map((_, k) => { const h = hand(k); return { hands: put(true_, h), head: put(true_, h.map((x, c) => x + LEN * dir[k][c])), seen: true, conf: 1 }; }), kA = P.P1, L = Math.hypot(club[kA].head[0] - club[kA].hands[0], club[kA].head[1] - club[kA].hands[1]);
  const solve = (phone) => { const r = clubIn3D({ views: [{ view, club, L, W, H, s: cal.s, dir: side, phone, at: (k) => k }], t: F.map((_, k) => k / fs), F, S, P, kA, len: LEN, lie: LIE }), e = []; for (let k = P.P1; k <= P.P9; k++) e.push(ang(r.d[k], dir[k])); return mid(e); };
  const now = solve(p), before = solve(null);
  check(now < 4 && now < before * 0.6, `${name}: the club's direction in 3D is right to ${now.toFixed(1)} degrees (${before.toFixed(1)} with the phone taken as straight on)`);
}
// ---------- what is known without looking: the club lies on the ground at address, hits the ball and goes on through it ----------
{
  const true_ = [340, 4.2, 0.05, 0.05, 1.0, 1.2 * R, 12 * R], at7 = 1.4;
  // the same swing at `fps` pictures a second, the ball struck between two of them. view; phone: as it is taken to stand; end: seconds the clip goes on after the ball; bent(q, k): the solved golfer, off a little
  const film = ({ view, fps, phone = true_, end = 1, know = true, bent = (q) => q }) => {
    const cal = { s: 340, x0: W / 2, groundY: H / 2 + 340, dir: 1, heightM: 1.8 }, { put } = fitCamera(F.slice(0, 1), [], { view, W, H, cal }), t0 = 0.4 / fps, m = Math.min(Math.floor((2.05 - t0) * fps), Math.floor((at7 + end - t0) * fps)) + 1, t = Array.from({ length: m }, (_, k) => t0 + k / fps);
    const mix = (A, x) => { const k = Math.min(n - 2, Math.floor(x)), u = x - k; return A[k].map((v, c) => v + (A[k + 1][c] - v) * u); }, joints = t.map((x) => { const k = Math.min(n - 2, Math.floor(x * fs)), u = x * fs - k; return F[k].map((q, j) => (q ? q.map((v, c) => v + (F[k + 1][j][c] - v) * u) : null)); });
    const H3 = joints.map((f) => [0, 1, 2].map((c) => (f[15][c] + f[16][c]) / 2)), D = t.map((x) => { const d = mix(dir, x * fs), l = Math.hypot(...d); return d.map((v) => v / l); }), club = H3.map((h, k) => ({ hands: put(true_, h), head: put(true_, h.map((x, c) => x + LEN * D[k][c])), seen: true, conf: 1 }));
    const kOf = (x) => Math.max(0, Math.min(m - 1, Math.round((x / fs - t0) * fps))), Q = Object.fromEntries(Object.entries(P).filter(([p, k]) => k / fs <= at7 + end || /P10|P7/.test(p)).map(([p, k]) => [p, kOf(k)])), kA = Q.P1, L = Math.hypot(club[kA].head[0] - club[kA].hands[0], club[kA].head[1] - club[kA].hands[1]), x7 = (at7 - t0) * fps;
    const r = clubIn3D({ views: [{ view, club, L, W, H, s: 340, dir: 1, phone, at: (k) => k }], t, F: joints.map((f, k) => f.map((q) => q && bent(q, k))), S, P: Q, kA, len: LEN, lie: LIE, hit: know ? { x: x7, off: 0.25 } : null });
    const k = Math.floor(x7), u = x7 - k, h = r.hands[k].map((v, c) => v + (r.hands[k + 1][c] - v) * u), a = r.d[k], b = r.d[k + 1], g = Math.acos(dot(a, b)), d = a.map((v, c) => (v * Math.sin((1 - u) * g) + b[c] * Math.sin(u * g)) / Math.sin(g)), ball = r.head[kA];
    return { r, miss: Math.hypot(...h.map((v, c) => v + r.Lm * d[c] - ball[c])), g: onGround(r, kA), kA };
  };
  // the hands of the solved golfer 5 cm too near the ball round impact: face on that is depth, which the picture does not show
  for (const fps of [30, 60]) {
    const bent = (q, k) => q.map((v, c) => v + (c === 1 ? 0.05 * Math.exp(-(((k / fps - at7) / 0.12) ** 2)) : 0)), is = film({ view: 'fo', fps, bent }), was = film({ view: 'fo', fps, bent, know: false });
    check(is.miss < 0.02 && is.miss < 0.4 * was.miss, `face on, ${fps} a second, the hands 5 cm off: at impact the club in 3D is ${(is.miss * 100).toFixed(1)} cm from the ball (${(was.miss * 100).toFixed(1)} without knowing that it hits it)`);
  }
  for (const view of ['fo', 'dtl']) {
    const { r, g, kA } = film({ view, fps: 60, phone: true_.map((v, i) => (i === 4 ? v - 0.12 : v)) }), rest = g.head[kA][2], low = Math.min(...g.head.map((q) => q[2])), long = Math.max(...g.head.map((q, k) => Math.abs(Math.hypot(...q.map((v, c) => v - g.hands[k][c])) - r.Lm)));
    check(low > 0.02 && Math.abs(rest - 0.024) < 1e-6 && long < 1e-6, `${view === 'fo' ? 'face on' : 'from behind'}, the phone taken 12 cm too low: the club as drawn lies on the ground at address (${(rest * 100).toFixed(1)} cm, ${(r.head[kA][2] * 100).toFixed(1)} as measured), is never under it (${(low * 100).toFixed(1)} at the lowest) and keeps its length`);
  }
  const cut = film({ view: 'dtl', fps: 60, end: 0.04 }); check(cut.r.d[cut.r.d.length - 1][0] > 0.4, `a clip from behind that stops two pictures after the ball: the club goes on through it (${cut.r.d[cut.r.d.length - 1][0].toFixed(2)} toward the target)`);
}
{ // without a known phone: level and straight on, as the clubhead finder has it
  const c = camera({ view: 'fo', dir: 1, W, H, s: 300 }), D = H / 300, h = [0.1, 0.3, 1], q = c.project([W / 2 + 30, H / 2], [1, 0, 0], 1, c.depth(h));
  check(Math.abs(c.depth(h) - (D - 0.3)) < 1e-9 && Math.abs(q[0] - (W / 2 + 30 + (300 * D) / (D - 0.3))) < 1e-6 && Math.abs(q[1] - H / 2) < 1e-9, 'without a known phone the camera is level and straight on');
}
// the strike off a club that is known: it turns ever faster round hands that move on, 9 degrees of the plane's bottom short of its lowest at the ball
for (const rate of [240, 60]) {
  const O = (t) => [0.05 + 4 * t, 0.1, 0.9], a = (t) => -0.16 + 34 * t + 60 * t * t, el = 58 * R, D = (t) => [Math.sin(a(t)), Math.cos(a(t)) * Math.cos(el), -Math.cos(a(t)) * Math.sin(el)], at = (t) => O(t).map((x, c) => x + 1.1 * D(t)[c]);
  const t = Array.from({ length: Math.round(rate * 0.4) }, (_, k) => (k - Math.round(rate * 0.2)) / rate + 0.3 / rate), v = at(1e-5).map((x, c) => (x - at(-1e-5)[c]) / 2e-5), ball = at(0), head = [ball, ...t.map(at)], hands = [ball.map((x, c) => x - 1.1 * D(0)[c]), ...t.map(O)], shaft = [D(0), ...t.map(D)].map((d) => d.map((x) => -x));
  let lo = 0; for (let x = -0.02; x < 0.02; x += 1e-4) if (at(x)[2] < at(lo)[2]) lo = x;
  const s = readStrike({ head, hands, shaft, t: [t[0] - 1 / rate, ...t], kA: 0, k7: Math.round(rate * 0.2) + 1 }), w = { speed: Math.hypot(...v), attack: Math.atan2(v[2], Math.hypot(v[0], v[1])) / R, path: Math.atan2(v[1], v[0]) / R, low: at(lo)[0] - ball[0] };
  check(s && Math.abs(s.speed / w.speed - 1) < 0.02 && Math.abs(s.attack - w.attack) < 0.6 && Math.abs(s.path - w.path) < 0.6 && Math.abs(s.low - w.low) < 0.015, `${rate} pictures a second: speed ${s?.speed.toFixed(1)} of ${w.speed.toFixed(1)} m/s, attack ${s?.attack.toFixed(1)} of ${w.attack.toFixed(1)}, path ${s?.path.toFixed(1)} of ${w.path.toFixed(1)} degrees, low point ${(s?.low * 100).toFixed(1)} of ${(w.low * 100).toFixed(1)} cm`);
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
