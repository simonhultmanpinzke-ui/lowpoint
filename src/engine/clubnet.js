// The clubhead finder: a small network that looks at the picture round the hands and says where the clubhead, the end of the
// shaft and the top of the grip are, how sure it is, and how far the club points at the camera.
//
// It sees four pictures at once: the frame, one a moment before, one a moment after, and the scene without the club (the median of
// the clip). It learnt from filmed computer-made golfers, whose clubs are known exactly (tools/clubnet). The file it is loaded from
// holds the layers in order, their weights, and the kernels that run them (tools/clubnet/net.c, WebAssembly on 128-bit vectors).
const pad8 = (n) => (n + 7) & ~7;
const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15); };

/** the network in one file, ready to run */
export async function makeNet(file) {
  const u8 = file instanceof Uint8Array ? file : new Uint8Array(file), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), part = []; for (let o = 0; part.length < 3; ) { const n = dv.getUint32(o, true); part.push(u8.subarray(o + 8, o + 8 + n)); o += 8 + n + ((8 - (n % 8)) % 8); }
  const spec = JSON.parse(new TextDecoder().decode(part[0])), { instance } = await WebAssembly.instantiate(part[1].slice(), {}), X = instance.exports, wv = new DataView(part[2].buffer, part[2].byteOffset, part[2].byteLength);
  // a table of numbers: halves, or whole numbers of 8 bits with a scale for each channel out
  const read = ([o, sh, bits]) => { const n = sh.reduce((a, b) => a * b, 1), c = sh[sh.length - 1], w = new Float32Array(n); if (bits === 8) { const s = []; for (let i = 0; i < c; i++) s.push(wv.getFloat32(o + 4 * i, true)); for (let i = 0; i < n; i++) w[i] = wv.getInt8(o + 4 * c + i) * s[i % c]; } else for (let i = 0; i < n; i++) w[i] = half(wv.getUint16(o + 2 * i, true)); return w; };
  let top = (X.base() + 63) & ~63; const room = (floats) => { const p = top; top = (top + floats * 4 + 63) & ~63; return p; }, B = [], fill = [], run = [], f32 = (p, n) => new Float32Array(X.memory.buffer, p, n);
  // (what a layer said is written over once the last one that reads it has: a large net would otherwise take four times the memory)
  const last = {}; for (const q of spec.ops) for (const i of q.i || []) last[i] = q.o; for (const i of [spec.ops[0].o, ...spec.out]) last[i] = Infinity; const free = [];
  const lend = (floats) => { let m = null; for (const f of free) if (f.n >= floats && (!m || f.n < m.n)) m = f; if (!m) return { p: room(floats), n: floats }; free.splice(free.indexOf(m), 1); return m; };
  for (const q of spec.ops) {
    const s = q.s, flat = s.length === 1, h = flat ? 1 : s[0], w = flat ? 1 : s[1], c0 = s[s.length - 1], c = pad8(c0), l = lend(h * w * c), b = (B[q.o] = { p: l.p, l, h, w, c, c0 }), I = (q.i || []).map((i) => B[i]);
    if (q.op === 'conv') { // weights in groups of 8 channels out
      const k = q.k, ci = I[0].c, cr = q.W[1][2], W = read(q.W), bb = read(q.b), wp = room(k * k * ci * c), bp = room(c);
      fill.push(() => { const F = f32(wp, k * k * ci * c); f32(bp, c).set(bb); for (let g = 0; g < c / 8; g++) for (let t = 0; t < k * k; t++) for (let i = 0; i < cr; i++) for (let o = 0; o < 8; o++) if (g * 8 + o < c0) F[((g * k * k + t) * ci + i) * 8 + o] = W[(t * cr + i) * c0 + g * 8 + o]; });
      run.push(() => X.conv(I[0].p, I[0].h, I[0].w, ci, b.p, c, k, q.st, wp, bp, q.relu));
    } else if (q.op === 'dw') { const W = read(q.W), bb = read(q.b), wp = room(9 * c), bp = room(c); fill.push(() => { f32(wp, 9 * c).set(W); f32(bp, c).set(bb); }); run.push(q.st ? () => X.dws(I[0].p, I[0].h, I[0].w, c, b.p, q.st, wp, bp, q.relu) : () => X.depthwise(I[0].p, h, w, c, b.p, wp, bp, q.relu)); }
    else if (q.op === 'add') run.push(() => X.add(I[0].p, I[1].p, b.p, h * w * c, q.relu));
    else if (q.op === 'up') run.push(() => X.up2(I[0].p, I[0].h, I[0].w, c, b.p));
    else if (q.op === 'cat') run.push(() => X.concat(I[0].p, I[0].c, I[1].p, I[1].c, b.p, h * w));
    else if (q.op === 'gap') run.push(() => X.mean(I[0].p, I[0].h * I[0].w, c, b.p));
    else if (q.op === 'fc') { const W = read(q.W), bb = read(q.b), ci = q.W[1][0]; run.push(() => { const x = f32(I[0].p, ci), o = f32(b.p, c0); for (let j = 0; j < c0; j++) { let a = bb[j]; for (let i = 0; i < ci; i++) a += x[i] * W[i * c0 + j]; o[j] = q.relu && a < 0 ? 0 : a; } }); }
    else if (q.op !== 'in') throw new Error(`club net: ${q.op}`);
    for (const i of new Set(q.i || [])) if (last[i] === q.o) free.push(B[i].l);
  }
  const more = Math.ceil((top - X.memory.buffer.byteLength) / 65536); if (more > 0) X.memory.grow(more); for (const f of fill) f();
  const inp = B[spec.ops[0].o];
  return { n: spec.n, side: spec.side || 1.6, channels: inp.c, input: f32(inp.p, inp.h * inp.w * inp.c), run() { for (const f of run) f(); return spec.out.map((o) => ({ ...B[o], v: f32(B[o].p, B[o].h * B[o].w * B[o].c) })); } };
}

const ready = {}; // the loaded nets, or the promises of them
const fromApp = (name) => async () => { const r = await fetch(new URL(`models/${name}.wasm`, document.baseURI)); if (!r.ok) throw new Error(`${name} net ${r.status}`); return r.arrayBuffer(); };
const load = (name, get = fromApp(name)) => (ready[name] ||= (async () => { try { return await makeNet(await get()); } catch (e) { console.warn(`${name} net`, e); ready[name] = null; return null; } })());
/** Loads it once. get: () => its bytes (tests read them from disk). Null when it cannot be had: the club is then followed by its shaft alone. */
export const loadClubNet = (get) => load('club', get);
/** A second finder of the same make, taught on more swings and weighted towards the ball: asked only where the first is unsure (clubeye.js). Without it the first answers alone. */
export const loadSecondNet = (get) => load('club2', get);
/** The arm reader (armeye.js), the same way. Without it the arms are where the body model puts them. */
export const loadArmNet = (get) => load('arms', get);
/** The third opinion on the arms (joints.js). Without it the other two decide. */
export const loadJointNet = (get) => load('joints', get);

/** how each of n places along a line is made of the s pixels it covers (more pixels than places), or lies between (fewer) */
function shares(s, n) {
  const z = s / n, out = [];
  for (let i = 0; i < n; i++) {
    if (s >= n) { const a = i * z, b = a + z, j0 = Math.floor(a + 1e-6), w = []; for (let j = j0; j < s && j < b - 1e-6; j++) w.push((Math.min(b, j + 1) - Math.max(a, j)) / z); out.push([j0, w]); }
    else { const x = (i + 0.5) * z - 0.5, j = Math.floor(x), u = x - j; if (j < 0) out.push([0, [1]]); else if (j >= s - 1) out.push([s - 1, [1]]); else out.push([j, [1 - u, u]]); }
  }
  return out;
}

/** cuts the same square out of several pictures of w x h greys (1 and up), n x n each; what lies off the picture is 0 */
export function cutter(w, h, n) {
  let S = 0, sh = null, row = new Float32Array(0);
  return (G, x0, y0, s, out) => {
    if (s !== S) { S = s; sh = shares(s, n); row = new Float32Array(n * s); }
    const ya = Math.max(0, -y0), yb = Math.min(s, h - y0), xa = -x0, xb = w - x0; row.fill(0);
    for (let y = ya; y < yb; y++) { const o = (y + y0) * w + x0, r = y * n; for (let i = 0; i < n; i++) { const [j0, W] = sh[i]; let a = 0; for (let q = 0; q < W.length; q++) { const j = j0 + q; if (j >= xa && j < xb) a += G[o + j] * W[q]; } row[r + i] = a; } }
    for (let i = 0; i < n; i++) { const [j0, W] = sh[i], o = i * n; for (let x = 0; x < n; x++) { let a = 0; for (let q = 0; q < W.length; q++) a += row[(j0 + q) * n + x] * W[q]; out[o + x] = Math.round(a); } }
    return out;
  };
}

/**
 * Makes what is laid beside a frame as light as the frame is: lamps flicker in a film of 240 pictures a second, and a phone turns its exposure up and down.
 * What shows something else altogether is left out (the frame itself in its place): a film that opens on a black picture, a cut.
 * @param A the frame, B: another picture of the same place, changed here; greys, 0 off the picture. next: it was taken a moment before or after, so it should look the same
 */
function asLight(A, B, next) {
  let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0; const H = new Uint16Array(512); // how many times as light, in 128ths
  for (let i = 0; i < A.length; i += 3) { const x = A[i], y = B[i]; if (!x || !y) continue; n++; a += x; b += y; aa += x * x; bb += y * y; ab += x * y; H[Math.min(511, Math.round((128 * x) / y))]++; }
  if (n < 100) return; const same = (ab / n - (a * b) / n / n) / Math.sqrt((aa / n - (a / n) ** 2) * (bb / n - (b / n) ** 2) + 1e-6);
  if (next && same < 0.5) { B.set(A); return; }
  let s = 0, i = 0; while (s + H[i] < n / 2) s += H[i++]; const g = (i - 0.5 + (n / 2 - s) / H[i]) / 128; if (Math.abs(g - 1) < 0.02) return;
  for (let i = 0; i < B.length; i++) if (B[i]) B[i] = Math.max(1, Math.min(255, Math.round(B[i] * g)));
}

/**
 * Looks at one frame. pics: [the frame, one before, one after, the scene], greys of w x h; (cx, cy) the hands and S the golfer's height, in those pixels.
 * flip: look in a mirror; zoom: at so many times as much of the picture
 * @returns { x0, y0, s: the square looked at, m: places along its side, head, hosel, butt: { p: likelihood of each place (m x m), off: of being outside the square }, seen, toward }
 */
export function lookFor(net, cut, pics, cx, cy, S, { flip = false, zoom = 1 } = {}) {
  const A = lookAt(net, cut, pics, cx, cy, S, { flip, zoom }), vis = A.more[0].v, [head, hosel, butt] = A.maps;
  return { x0: A.x0, y0: A.y0, s: A.s, m: A.m, head, hosel, butt, seen: 1 / (1 + Math.exp(-vis[0])), toward: Math.max(-1, Math.min(1, vis[1])) };
}

/** One look at one frame by a network of this make: { x0, y0, s, m, maps: one { p, off } for each kind of place it knows, more: what else it says } */
export function lookAt(net, cut, pics, cx, cy, S, { flip = false, zoom = 1 } = {}) {
  const n = net.n, side = net.side * S * zoom, s = Math.max(8, Math.round(side)), x0 = Math.round(cx - side / 2), y0 = Math.round(cy - side / 2), nn = n * n, T = (net.pic ||= [0, 1, 2, 3].map(() => new Uint8Array(nn))), I = net.input, C = net.channels;
  pics.forEach((G, i) => { cut(G, x0, y0, s, T[i]); if (i) asLight(T[0], T[i], i < 3); }); if (flip) for (const t of T) for (let y = 0; y < n; y++) t.subarray(y * n, y * n + n).reverse();
  let k = 1, m = 0, v = 0; const A = T[0]; for (let i = 0; i < nn; i++) if (A[i]) { k++; m += A[i]; } m /= k; for (let i = 0; i < nn; i++) if (A[i]) v += (A[i] - m) ** 2; const z = 1 / (Math.sqrt(v / k) + 10);
  for (let i = 0, o = 0; i < nn; i++, o += C) { const a = A[i]; if (!a) { I[o] = I[o + 1] = I[o + 2] = I[o + 3] = I[o + 4] = 0; continue; } I[o] = (a - m) * z; I[o + 1] = (a - (T[1][i] || a)) * 2 * z; I[o + 2] = (a - (T[2][i] || a)) * 2 * z; I[o + 3] = (a - (T[3][i] || a)) * 2 * z; I[o + 4] = 1; }
  // the maps come out at a quarter of the size with four places in each pixel, all the kinds side by side
  const [heat, none, ...more] = net.run(), M = 2 * heat.h, mm = M * M, K = heat.c0 >> 2, one = (c) => {
    const p = new Float32Array(mm), v = heat.v; let hi = none.v[c];
    for (let y = 0, o = c; y < heat.h; y++) for (let x = 0; x < heat.w; x++, o += heat.c) for (let b = 0; b < 4; b++) { const a = v[o + K * b], X = 2 * x + (b & 1); p[(2 * y + (b >> 1)) * M + (flip ? M - 1 - X : X)] = a; if (a > hi) hi = a; }
    const off = Math.exp(none.v[c] - hi); let sum = off; for (let i = 0; i < mm; i++) sum += p[i] = Math.exp(p[i] - hi);
    for (let i = 0; i < mm; i++) p[i] /= sum; return { p, off: off / sum };
  };
  return { x0, y0, s, m: M, maps: Array.from({ length: K }, (_, c) => one(c)), more };
}

/** Several looks at one frame made into one, on the first one's square: a place counts by how likely all of them find it */
export function together(L) {
  const B = L[0], { m } = B, u = 1 / L.length, one = (c) => {
    const p = new Float32Array(m * m); let off = 0;
    for (const A of L) {
      const q = A[c].p, z = B.s / A.s, r = z * z; off += u * Math.log(A[c].off + 1e-9);
      if (A === B || (A.s === B.s && A.x0 === B.x0 && A.y0 === B.y0)) { for (let i = 0; i < p.length; i++) p[i] += u * Math.log(q[i] + 1e-7); continue; }
      const dx = ((B.x0 - A.x0) * m) / A.s, dy = ((B.y0 - A.y0) * m) / A.s, g = (i, j) => (i < 0 || j < 0 || i >= m || j >= m ? 0 : q[j * m + i]), own = B[c].p, out = (v) => v < 0 || v > m - 1; // (what a closer look does not show is left to the first one)
      for (let y = 0; y < m; y++) { const Y = (y + 0.5) * z + dy - 0.5, b = Math.floor(Y), v = Y - b; for (let x = 0; x < m; x++) { const X = (x + 0.5) * z + dx - 0.5, a = Math.floor(X), w = X - a; p[y * m + x] += u * Math.log(out(X) || out(Y) ? own[y * m + x] + 1e-7 : r * ((g(a, b) * (1 - w) + g(a + 1, b) * w) * (1 - v) + (g(a, b + 1) * (1 - w) + g(a + 1, b + 1) * w) * v) + 1e-7); } }
    }
    let sum = (off = Math.exp(off)); for (let i = 0; i < p.length; i++) sum += p[i] = Math.exp(p[i]); for (let i = 0; i < p.length; i++) p[i] /= sum;
    return { p, off: off / sum };
  };
  const mean = (c) => L.reduce((a, l) => a + l[c], 0) * u; return { ...B, head: one('head'), hosel: one('hosel'), butt: one('butt'), seen: mean('seen'), toward: mean('toward') };
}

/** The likeliest places of one of the maps, most likely first: { x, y, p: how much of the likelihood lies there }, in the pixels of the picture looked at. p: a copy of the map, left with what is not in any of them */
export function peaks(L, map, count = 4, least = 0.01, p = map.p.slice()) {
  const { m, x0, y0, s } = L, out = [], q = s / m;
  while (out.length < count) {
    let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i;
    const y = Math.floor(b / m), x = b % m; let t = 0, sx = 0, sy = 0;
    for (let j = Math.max(0, y - 3); j < Math.min(m, y + 4); j++) for (let i = Math.max(0, x - 3); i < Math.min(m, x + 4); i++) { const v = p[j * m + i]; t += v; sx += v * i; sy += v * j; p[j * m + i] = 0; }
    if (t < least) break; out.push({ x: x0 + (sx / t + 0.5) * q, y: y0 + (sy / t + 0.5) * q, p: t });
  }
  return out;
}
