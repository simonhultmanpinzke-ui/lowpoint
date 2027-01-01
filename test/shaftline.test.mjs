// The shaft laid on the thin line it makes in the picture (src/engine/shaftline.js).
import { FROM_HEAD, rayOdds, shaftLine, shaftRays } from '../src/engine/shaftline.js';
let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };
let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const W = 320, H = 320, S = 240;
/** a scene with some grain, bright and dark places in it, and lines when asked */
const scene = (lines = []) => { s = 9; const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 110 + 30 * Math.sin(x / 23) * Math.cos(y / 31) + 8 * rnd(); for (const l of lines) draw(g, ...l); return g; };
const draw = (g, a, b, v, half = 0.9, to = 1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = (x - a[0]) * ux + (y - a[1]) * uy, d = Math.abs(-(x - a[0]) * uy + (y - a[1]) * ux); if (t < 0 || t > L * to) continue; const c = Math.max(0, Math.min(1, half + 0.5 - d)); g[y * W + x] += c * (v - g[y * W + x]); } };
const off = (p, a, b) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) / S * 178;
const A = [120, 80], B = [225, 215], bare = scene();
for (const [v, what] of [[30, 'a dark'], [230, 'a light']]) {
  const L = shaftLine(scene([[A, B, v]]), bare, W, H, [A[0] + 9, A[1] - 7], [B[0] + 2, B[1] - 2], S); // the end by the hands 8 cm beside the shaft
  ok(L && off(L.from, A, B) < 1 && off(L.to, A, B) < 1, `${what} shaft is found from an end that lay ${off([A[0] + 9, A[1] - 7], A, B).toFixed(1)} cm beside it: ${L ? off(L.from, A, B).toFixed(1) : '-'} cm`);
}
{ const L = shaftLine(bare, bare, W, H, A, B, S); ok(L === null, 'where there is no shaft no line is named'); }
{ // a shaft that bends on its way down, 4 cm out of the straight halfway (1 January, r243, r130: the drawn one ran straight past it), and one that comes half at the camera
  const l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], arc = (b) => { const g = scene(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = ((x - A[0]) * u[0] + (y - A[1]) * u[1]) / l; if (t < 0 || t > 1) continue; const d = Math.abs(-(x - A[0]) * u[1] + (y - A[1]) * u[0] - 4 * b * t * (1 - t)), c = Math.max(0, Math.min(1, 1.4 - d)); g[y * W + x] += c * (30 - g[y * W + x]); } return g; };
  const mid = (L, b) => { const n = [-(L.to[1] - L.from[1]), L.to[0] - L.from[0]], m = Math.hypot(...n), p = [0, 1].map((i) => (L.from[i] + L.to[i]) / 2 + (n[i] / m) * (L.bow || 0)); return Math.abs(-(p[0] - A[0]) * u[1] + (p[1] - A[1]) * u[0] - b) / S * 178; };
  for (const b of [5.5, -5.5]) { const L = shaftLine(arc(b), bare, W, H, A, B, S); ok(L && L.bow * b > 0 && mid(L, b) < 1, `a bent shaft is followed along its bend, ${b > 0 ? 'to one side' : 'to the other'} (halfway ${L ? mid(L, b).toFixed(1) : '-'} cm off it)`); }
  { const L = shaftLine(arc(0), bare, W, H, A, B, S); ok(L && !L.bow, 'a straight one stays straight'); }
  const C = [A[0] + 0.2 * S * u[0], A[1] + 0.2 * S * u[1]], L = shaftLine(scene([[A, C, 30]]), bare, W, H, [A[0] + 4, A[1] - 3], C, S); ok(L && off(L.from, A, C) < 1.2, 'one that comes half at the camera is short, and found where it is very clear');
}
{ const pole = [[A[0] + 10, A[1] - 8], [B[0] + 10, B[1] - 8], 20], L = shaftLine(scene([pole, [A, B, 230]]), scene([pole]), W, H, [A[0] + 9, A[1] - 7], B, S); ok(L && off(L.from, A, B) < 1, `a pole that stands in the scene beside it is not taken for it (${L ? off(L.from, A, B).toFixed(1) : '-'} cm)`); }
{ const two = [[A, B, 30], [[A[0] + 12, A[1] - 9], [B[0] + 8, B[1] - 6], 30]], L = shaftLine(scene(two), bare, W, H, [A[0] + 6, A[1] - 4.5], [B[0] + 4, B[1] - 3], S); ok(L === null, 'two lines as good as each other: it does not choose'); }
{ const L = shaftLine(scene([[A, [A[0] + 20, A[1] + 26], 30]]), bare, W, H, A, [A[0] + 20, A[1] + 26], S); ok(L === null, 'a club that points at the phone has no line to go by'); }
{ const g = scene([[A, B, 30]]), b = bare.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < 150; x++) g[y * W + x] = b[y * W + x] = 0; const L = shaftLine(g, b, W, H, [A[0] + 6, A[1] - 4], B, S); ok(L && off(L.to, A, B) < 1.2, 'part of it off the picture: the rest will do'); }
{ // the golfer hides the hands and half the shaft, and the hands are thought to be 14 cm beside it (31 December, r045: a finish, the club was drawn from the belly)
  const way = (u) => (Math.atan2(u[1], u[0]) * 180) / Math.PI, back = way([A[0] - B[0], A[1] - B[1]]), l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l], h = [A[0] + 0.08 * S * n[0], A[1] + 0.08 * S * n[1]], d = Math.hypot(h[0] - B[0], h[1] - B[1]), to = [(h[0] - B[0]) / d, (h[1] - B[1]) / d], half = scene([[B, A, 30, 0.9, 0.45]]);
  const old = shaftLine(half, bare, W, H, h, B, S), R = shaftRays(half, bare, W, H, B, S, FROM_HEAD, to), r = R[0]; ok((!old || off(old.from, A, B) > 3) && r && Math.abs(way(r.u) - back) <= 2.5 && rayOdds(r, null, S) > 0.9, `half hidden, the shaft is found from its head: ${r ? way(r.u).toFixed(0) : '-'} degrees (${back.toFixed(0)}), sure ${r ? rayOdds(r, null, S).toFixed(2) : '-'}`);
  ok(shaftRays(scene([[B, [B[0] + 60, B[1] - 60], 30]]), bare, W, H, B, S, FROM_HEAD, to).every((r) => rayOdds(r, null, S) < 0.5), 'a line that leaves the head to the other side is not the shaft');
}
{ // the lines that start at the hands, with no head to go by
  const way = (u) => (Math.atan2(u[1], u[0]) * 180) / Math.PI, true0 = way([B[0] - A[0], B[1] - A[1]]), hands = [A[0] + 4, A[1] - 5];
  for (const [v, what] of [[30, 'a dark'], [230, 'a light']]) { const R = shaftRays(scene([[A, B, v]]), bare, W, H, hands, S), r = R[0]; ok(r && Math.abs(way(r.u) - true0) <= 3 && rayOdds(r, null, S) > 0.9 && R.slice(1).every((x) => rayOdds(x, null, S) < 0.5), `${what} shaft is found from the hands alone: ${r ? way(r.u).toFixed(0) : '-'} degrees (${true0.toFixed(0)}), sure ${r ? rayOdds(r, null, S).toFixed(2) : '-'}`); }
  ok(shaftRays(bare, bare, W, H, hands, S).every((r) => rayOdds(r, null, S) < 0.5), 'where there is no shaft no line from the hands counts');
  { const pole = [[A[0] - 60, A[1]], [A[0] - 5, A[1] + 140], 20], R = shaftRays(scene([pole]), scene([pole]), W, H, hands, S); ok(R.every((r) => rayOdds(r, null, S) < 0.5), 'nor does a pole that stands in the scene'); }
  { // the edge of the picture beside the hands, a little brighter than the scene as it was put together from the others
    const cut = (g, v) => { for (let y = 0; y < H; y++) { for (let x = 0; x < 112; x++) g[y * W + x] = 0; if (v) for (let x = 112; x < 115; x++) g[y * W + x] = Math.min(255, g[y * W + x] + v); } return g; }, R = shaftRays(cut(scene(), 45), cut(scene(), 0), W, H, [122, 80], S);
    ok(R.every((r) => rayOdds(r, null, S) < 0.5), `nor does the edge of the picture (${Math.max(0, ...R.map((r) => rayOdds(r, null, S))).toFixed(2)})`); }
  // the same line along a thigh is a trouser leg; the belt is one too
  const f = Array.from({ length: 33 }, () => [0, 0]); f[23] = [A[0] + 6, A[1] + 2]; f[25] = [(A[0] + B[0]) / 2 + 5, (A[1] + B[1]) / 2]; f[27] = [B[0] + 5, B[1]]; const r = shaftRays(scene([[A, B, 30]]), bare, W, H, hands, S)[0];
  ok(rayOdds(r, f, S) < 0.1, `a line that runs down the leg is not taken for the shaft (${rayOdds(r, f, S).toFixed(2)})`);
  const g = f.map(() => [0, 0]); g[23] = [120, 200]; g[24] = [170, 200]; ok(rayOdds({ from: [118, 186], u: [1, 0], to: 60, q: 1 }, g, S) < 0.1, 'nor is the belt'); ok(rayOdds({ from: [145, 170], u: [0, 1], to: 90, q: 1 }, g, S) > 0.9, 'a shaft that hangs down across the hips is');
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
