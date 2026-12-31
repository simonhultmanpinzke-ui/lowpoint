// Draws the golfer on the Swing button: the swing written in swing.js on the app's own figure, dressed, seen from a little to the side, and
// traced into flat shapes, 60 pictures for a second of show. Writes src/ui/golfershapes.js.
//   node tools/golfer/make.mjs
import { build } from 'esbuild'; import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const js = (await build({ entryPoints: [path.join(here, 'page.js')], bundle: true, format: 'iife', write: false, logLevel: 'warning' })).outputFiles[0].text;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async () => { const p = await b.newPage(); p.on('pageerror', (e) => { console.error(e.stack); process.exit(1); }); p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); }); await p.setContent('<!doctype html><body></body>'); await p.addScriptTag({ content: js }); return [p, await p.evaluate(() => start())]; };
const W = 4, pages = await Promise.all(Array.from({ length: W }, open)), info = pages[0][1], P = info.P;

// every picture has its own club; the body is drawn again only once it has moved by STEP (a third of a point on a phone), so slow moments take few
const STEP = 1.3, n = info.n - 1, fresh = [], use = []; let gone = 1e9; for (let k = 0; k < n; k++) { gone += info.moved[k]; if (gone >= STEP) { fresh.push(k); gone = 0; } use.push(fresh.length - 1); }
const list = Array.from({ length: n }, (_, k) => [k, fresh[use[k]] === k]), out = new Array(n); let at = 0; const t0 = Date.now();
await Promise.all(pages.map(async ([p]) => { while (at < n) { const i = at; at += 4; const got = await p.evaluate((l) => frames(l), list.slice(i, i + 4)); got.forEach((g, j) => { out[i + j] = g; }); } }));
const side = await pages[0][0].evaluate(() => side()); await b.close();
for (const f of [...out, side.p]) f.club.seen = f.club.seen.filter(([a, c]) => c > 0.25 || c - a > 0.08); // no crumbs of grip between the fingers
console.log(n, 'pictures,', fresh.length, 'bodies in', ((Date.now() - t0) / 1000).toFixed(0), 's');

// ---- packing: whole pixels (about a fifth of a millimetre on a phone), every number after the first as the difference to the one before, seven bits a byte
const Q = 1, bytes = []; const u = (v) => { v = Math.round(v); while (v > 127) { bytes.push((v & 127) | 128); v >>>= 7; } bytes.push(v); }, z = (v) => u(v < 0 ? -2 * v - 1 : 2 * v);
let pts = 0; const loops = (L) => { u(L.length); let px = 0, py = 0; for (const p of L) { u(p.length); for (const [x, y] of p) { const X = Math.round(x * Q), Y = Math.round(y * Q); z(X - px); z(Y - py); px = X; py = Y; pts++; } } };
const bodyOf = (f) => f.areas.forEach(loops), clubOf = (f) => { loops([[f.club.butt, f.club.neck]]); u(f.club.seen.length); for (const [a, c] of f.club.seen) { u(a * 200); u(c * 200); } loops(f.club.head); };
const size = (f, g) => { const s = bytes.length; g(f); return bytes.length - s; }, all = [...fresh.map((k) => out[k]), side.p], body = all.map((f) => size(f, bodyOf)), club = [...out, side.p].map((f) => size(f, clubOf));
const r1 = (v) => Math.round(v * 10) / 10, flat = (a) => a.slice(0, n).flatMap((p) => p.map((v) => Math.round(v)));
const data = { layers: info.layers, q: Q, fps: info.fps, n, P, fresh, body, club, ball: info.ball.map(r1), head: flat(info.mid), half: flat(info.half), side: { ball: side.ball.map(r1) }, shapes: Buffer.from(bytes).toString('base64') };
const file = path.join(root, 'src/ui/golfershapes.js');
writeFileSync(file, `// The golfer on the Swing button, picture by picture, as outlines. Made by tools/golfer/make.mjs; do not edit.\nexport const SHAPES = ${JSON.stringify(data)};\n`);
console.log('points', pts, 'a body', Math.round(pts / all.length), 'bytes', bytes.length, 'file', readFileSync(file).length);
