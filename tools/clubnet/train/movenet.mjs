// movenet.mjs <movenet-thunder.json> <out name> [bits 8|16]: MoveNet Thunder (Google, Apache 2.0), as the TensorFlow.js files hold it, written out in the way the app's own
// nets are (<name>.json, <name>.bin for build.sh): four answers of 64 x 64, the middle of the body, where each joint is, where the middle says it is, and the finer place
import fs from 'node:fs';
const [src, name, bits = '8'] = process.argv.slice(2), j = JSON.parse(fs.readFileSync(src)), raw = fs.readFileSync(src.replace(/json$/, 'bin'));
const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15); };
const W = {}; let at = 0; for (const w of j.weightsManifest.flatMap((m) => m.weights)) { const n = w.shape.reduce((a, b) => a * b, 1), h = (w.quantization?.dtype || w.dtype) === 'float16'; if (h) W[w.name] = { s: w.shape, v: Float32Array.from({ length: n }, (_, i) => half(raw.readUInt16LE(at + 2 * i))) }; at += n * (h ? 2 : 4); }
const toHalf = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return (x) => { f[0] = x; const b = u[0], s = (b >>> 16) & 0x8000; let e = ((b >>> 23) & 255) - 112, m = b & 0x7fffff; if (e <= 0) { if (e < -10) return s; m |= 0x800000; const t = 14 - e; return s | ((m + (1 << (t - 1))) >> t); } const r = s | (e << 10) | (m >> 13); return r + ((m >> 12) & 1); }; })();
const bin = []; let size = 0; const put = (b) => { const o = size; bin.push(b); size += b.length; const p = (16 - (size % 16)) % 16; if (p) { bin.push(Buffer.alloc(p)); size += p; } return o; };
const h16 = (v) => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16LE(toHalf(x), 2 * i)); return b; };
const store = (v, s, b = +bits) => { const c = s[s.length - 1]; if (b !== 8) return [put(h16(v)), s, 16]; const m = new Float32Array(c); v.forEach((x, i) => { m[i % c] = Math.max(m[i % c], Math.abs(x)); }); const o = Buffer.alloc(4 * c + v.length); for (let i = 0; i < c; i++) o.writeFloatLE(m[i] / 127 || 1e-9, 4 * i); v.forEach((x, i) => o.writeInt8(Math.round((x * 127) / (m[i % c] || 1)), 4 * c + i)); return [put(o), s, 8]; };
const DW = +(process.env.DW || bits), MIN = +(process.env.MIN || 0), ops = [], id = {}, shape = [], op = (o) => { o.o = ops.length; shape.push(o.s); ops.push(o); return o.o; }, str = (b) => Buffer.from(b, 'base64').toString();
id.sub_1 = op({ op: 'in', s: [256, 256, 3] });
const want = ['center_0/conv2d_4', 'kpt_heatmap_0/conv2d_5', 'kpt_regress_0/conv2d_6', 'kpt_offset_0/conv2d_7'].map((n) => `StatefulPartitionedCall/${n}/BiasAdd`);
for (const n of j.modelTopology.node) {
  const I = (n.input || []).filter((i) => i in id).map((i) => id[i]); if (!I.length && !/Conv1_relu/.test(n.name)) continue; if (!/Conv|AddV2|ResizeBilinear/.test(n.op) || /^StatefulPartitionedCall\/(add|truediv|sub|mul)_?\d*$/.test(n.name)) continue;
  const act = (n.attr.fused_ops?.list?.s || []).map(str), relu = act.includes('Relu6') ? 6 : act.includes('Relu') ? 1 : 0, from = I.length ? I : [0], [h, w, c] = shape[from[0]];
  if (n.op === '_FusedConv2D') { const k = W[n.input[1]], b = W[n.input[2]], st = +n.attr.strides.list.i[1]; id[n.name] = op({ op: 'conv', i: from, s: [Math.ceil(h / st), Math.ceil(w / st), k.s[3]], k: k.s[0], st, relu, W: store(k.v, k.s, k.v.length < MIN ? 16 : +bits), b: [put(h16(b.v)), b.s, 16] }); }
  else if (/Depthwise/.test(n.op)) { const k = W[n.input[1]], b = W[n.input[2]], st = +n.attr.strides.list.i[1]; id[n.name] = op({ op: 'dw', i: from, s: [Math.ceil(h / st), Math.ceil(w / st), c], k: 3, st, relu, W: store(k.v, [3, 3, k.s[2]], DW), b: [put(h16(b ? b.v : new Float32Array(c))), [c], 16] }); }
  else if (n.op === 'AddV2') id[n.name] = op({ op: 'add', i: I, s: [h, w, c], relu: 0 });
  else id[n.name] = op({ op: 'up', i: I, s: [2 * h, 2 * w, c] });
}
fs.writeFileSync(`${name}.json`, JSON.stringify({ n: 256, ops, out: want.map((w) => { if (!(w in id)) throw new Error(w); return id[w]; }) })); fs.writeFileSync(`${name}.bin`, Buffer.concat(bin)); console.log(ops.length, 'layers', (size / 1e6).toFixed(2), 'MB');
