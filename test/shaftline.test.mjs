// The shaft laid on the thin line it makes in the picture (src/engine/shaftline.js).
import { shaftLine } from '../src/engine/shaftline.js';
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
{ const pole = [[A[0] + 10, A[1] - 8], [B[0] + 10, B[1] - 8], 20], L = shaftLine(scene([pole, [A, B, 230]]), scene([pole]), W, H, [A[0] + 9, A[1] - 7], B, S); ok(L && off(L.from, A, B) < 1, `a pole that stands in the scene beside it is not taken for it (${L ? off(L.from, A, B).toFixed(1) : '-'} cm)`); }
{ const two = [[A, B, 30], [[A[0] + 12, A[1] - 9], [B[0] + 8, B[1] - 6], 30]], L = shaftLine(scene(two), bare, W, H, [A[0] + 6, A[1] - 4.5], [B[0] + 4, B[1] - 3], S); ok(L === null, 'two lines as good as each other: it does not choose'); }
{ const L = shaftLine(scene([[A, [A[0] + 20, A[1] + 26], 30]]), bare, W, H, A, [A[0] + 20, A[1] + 26], S); ok(L === null, 'a club that points at the phone has no line to go by'); }
{ const g = scene([[A, B, 30]]), b = bare.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < 150; x++) g[y * W + x] = b[y * W + x] = 0; const L = shaftLine(g, b, W, H, [A[0] + 6, A[1] - 4], B, S); ok(L && off(L.to, A, B) < 1.2, 'part of it off the picture: the rest will do'); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
