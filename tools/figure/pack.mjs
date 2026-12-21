// Fewer triangles where the shape is plain, small numbers, one module: node pack.mjs <raw.json> <src/ui/figuremesh.js> [triangles]
// needs meshoptimizer (MIT) next to it or in NODE_PATH; only used here, not in the app
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(process.env.MESHOPT_DIR ? process.env.MESHOPT_DIR + '/x.js' : import.meta.url);
const { MeshoptSimplifier } = await import(req.resolve('meshoptimizer'));
await MeshoptSimplifier.ready;
const [inp, out, want = '15000'] = process.argv.slice(2), R = JSON.parse(readFileSync(inp));
const n = R.pos.length, pos = new Float32Array(R.pos.flat()), idx = new Uint32Array(R.tri.flat()), nb = R.bones.length, w = new Float32Array(R.w.flat()), nr = new Float32Array(R.nrm.flat());
const na = nb + 3, at = new Float32Array(n * na); // weights, then normals
for (let i = 0; i < n; i++) { for (let b = 0; b < nb; b++) at[i * na + b] = w[i * nb + b]; for (let c = 0; c < 3; c++) at[i * na + nb + c] = nr[3 * i + c]; }
// the weights count as attributes, so joints keep the rings they bend on; seams of weight matter more than flat skin
const [ix] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, na, [...new Array(nb).fill(0.25), 0.35, 0.35, 0.35], null, +want * 3, 0.03, []);
const used = new Int32Array(n).fill(-1); let m = 0; const order = [];
for (const i of ix) if (used[i] < 0) { used[i] = m++; order.push(i); }
const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
for (const i of order) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[3 * i + c]); hi[c] = Math.max(hi[c], pos[3 * i + c]); }
const P = new Uint16Array(m * 3), J = new Uint8Array(m * 4), W = new Uint8Array(m * 4), T = new Uint16Array(ix.length), Nn = new Int8Array(m * 3);
order.forEach((i, k) => {
  for (let c = 0; c < 3; c++) P[3 * k + c] = Math.round(((pos[3 * i + c] - lo[c]) / (hi[c] - lo[c])) * 65535);
  for (let c = 0; c < 3; c++) Nn[3 * k + c] = Math.round(nr[3 * i + c] * 127);
  const s = Array.from({ length: nb }, (_, b) => [w[i * nb + b], b]).sort((a, b) => b[0] - a[0]).slice(0, 4), t = s.reduce((a, b) => a + b[0], 0) || 1;
  let left = 255; s.forEach(([v, b], q) => { const x = q === 3 ? left : Math.min(left, Math.round((v / t) * 255)); J[4 * k + q] = v > 0 || q === 0 ? b : 0; W[4 * k + q] = x; left -= x; }); W[4 * k] += 255 - W.slice(4 * k, 4 * k + 4).reduce((a, b) => a + b, 0);
});
ix.forEach((i, k) => { T[k] = used[i]; });
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const o = { n: m, lo: lo.map((v) => +v.toFixed(6)), hi: hi.map((v) => +v.toFixed(6)), pos: b64(P), nrm: b64(Nn), j: b64(J), w: b64(W), tri: b64(T), bones: R.bones, extra: R.extra };
writeFileSync(out, `// The viewer's figure: a plain mannequin made from the MakeHuman base mesh (CC0). Built by tools/figure; do not edit.\nexport const FIGURE = ${JSON.stringify(o)};\n`);
console.log('verts', m, 'tris', ix.length / 3, 'KB', (JSON.stringify(o).length / 1024) | 0);
