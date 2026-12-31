// Draws the golfer on the Swing button: the app's own captured swing (assets/demo-swing.json, CMU motion capture) on the app's own figure,
// dressed, seen from a little to the side, and traced into flat shapes. Writes src/ui/golfershapes.js.
//   node tools/golfer/make.mjs
import { build } from 'esbuild'; import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const js = (await build({ entryPoints: [path.join(here, 'page.js')], bundle: true, format: 'iife', write: false, logLevel: 'warning' })).outputFiles[0].text;
const srv = createServer((q, a) => { if (q.url === '/demo/swing.json') { a.setHeader('content-type', 'application/json'); a.end(readFileSync(path.join(root, 'assets/demo-swing.json'))); } else { a.setHeader('content-type', 'text/html'); a.end('<!doctype html><body></body>'); } }).listen(0); await new Promise((r) => srv.once('listening', r)); const port = srv.address().port;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async () => { const p = await b.newPage(); p.on('pageerror', (e) => { console.error(e.stack); process.exit(1); }); p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); }); await p.goto(`http://127.0.0.1:${port}/`); await p.addScriptTag({ content: js }); return [p, await p.evaluate(() => start())]; };
const W = 4, pages = await Promise.all(Array.from({ length: W }, open)), info = pages[0][1], P = info.P;

// which moments are drawn: every other frame of the backswing, all of the downswing and the strike, every other to the finish
const list = []; const add = (w, a, z, d) => { for (let k = a; k <= z; k += d) list.push([w, k]); };
add('swing', P.P1, P.P4 - 6, 2); add('swing', P.P4 - 5, 222, 1); add('swing', 224, info.n - 2, 2); add('swing', info.n - 1, info.n - 1, 1); const nSwing = list.length; add('back', 0, info.back - 1, 1);
const out = new Array(list.length); let at = 0; const t0 = Date.now();
await Promise.all(pages.map(async ([p]) => { while (at < list.length) { const i = at; at += 4; const got = await p.evaluate((l) => frames(l), list.slice(i, i + 4)); got.forEach((g, j) => { out[i + j] = g; }); } }));
const side = await pages[0][0].evaluate(() => side()); await b.close(); srv.close();
console.log(list.length, 'pictures in', ((Date.now() - t0) / 1000).toFixed(0), 's');

// ---- packing: whole pixels (about a fifth of a millimetre on a phone), every number after the first as the difference to the one before, seven bits a byte
const Q = 1, bytes = []; const u = (v) => { v = Math.round(v); while (v > 127) { bytes.push((v & 127) | 128); v >>>= 7; } bytes.push(v); }, z = (v) => u(v < 0 ? -2 * v - 1 : 2 * v);
let pts = 0; const loops = (L) => { u(L.length); let px = 0, py = 0; for (const p of L) { u(p.length); for (const [x, y] of p) { const X = Math.round(x * Q), Y = Math.round(y * Q); z(X - px); z(Y - py); px = X; py = Y; pts++; } } };
const pic = (f) => { f.areas.forEach(loops); loops([[f.club.butt, f.club.neck]]); u(f.club.seen.length); for (const [a, c] of f.club.seen) { u(a * 200); u(c * 200); } loops(f.club.head); };
for (const f of [...out, side.p]) { const s = bytes.length; pic(f); f.len = bytes.length - s; }
const r1 = (v) => Math.round(v * 10) / 10, flat = (a) => a.flatMap((p) => p.map((v) => Math.round(v)));
const data = { layers: info.layers, q: Q, scale: r1(info.scale), P, swing: list.slice(0, nSwing).map((l) => l[1]), back: info.back, len: [...out, side.p].map((f) => f.len), ball: info.ball.map(r1), head: flat(info.mid), half: flat(info.half), side: { ball: side.ball.map(r1) }, shapes: Buffer.from(bytes).toString('base64') };
const file = path.join(root, 'src/ui/golfershapes.js');
writeFileSync(file, `// The golfer on the Swing button, picture by picture, as outlines. Made by tools/golfer/make.mjs; do not edit.\nexport const SHAPES = ${JSON.stringify(data)};\n`);
console.log('points', pts, 'a picture', Math.round(pts / out.length), 'bytes', bytes.length, 'file', readFileSync(file).length);
