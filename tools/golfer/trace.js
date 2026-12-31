// From a picture of codes (one number per pixel) to smooth closed outlines.

/** three box blurs: close enough to a round one. a: Float32Array w × h, r: half width */
export function blur(a, w, h, r, times = 3) {
  let src = a, dst = new Float32Array(a.length); const n = 2 * r + 1;
  for (let t = 0; t < times; t++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += x >= 0 && x < w ? src[o + x] : 0; for (let x = 0; x < w; x++) { dst[o + x] = s / n; s += (x + r + 1 < w ? src[o + x + r + 1] : 0) - (x - r >= 0 ? src[o + x - r] : 0); } }
    [src, dst] = [dst, src === a ? new Float32Array(a.length) : src];
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += y >= 0 && y < h ? src[y * w + x] : 0; for (let y = 0; y < h; y++) { dst[y * w + x] = s / n; s += (y + r + 1 < h ? src[(y + r + 1) * w + x] : 0) - (y - r >= 0 ? src[(y - r) * w + x] : 0); } }
    [src, dst] = [dst, src];
  }
  return src;
}

/** marching squares at `iso`, points placed between the pixels; closed loops of [x, y] */
export function outlines(f, w, h, iso = 0.5) {
  const next = new Map(), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : f[y * w + x]);
  // an edge between two pixels has a number: 2 × pixel, + 0 to the right, + 1 down
  const id = (x, y, d) => 2 * ((y + 1) * (w + 2) + x + 1) + d, pt = new Map();
  const cut = (x, y, d) => { const k = id(x, y, d); if (!pt.has(k)) { const a = at(x, y), b = d ? at(x, y + 1) : at(x + 1, y), u = (iso - a) / (b - a || 1e-9); pt.set(k, d ? [x, y + u] : [x + u, y]); } return k; };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y) >= iso, b = at(x + 1, y) >= iso, c = at(x + 1, y + 1) >= iso, d = at(x, y + 1) >= iso, m = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
    if (!m || m === 15) continue;
    const T = () => cut(x, y, 0), B = () => cut(x, y + 1, 0), L = () => cut(x, y, 1), R = () => cut(x + 1, y, 1), go = (p, q) => next.set(p, q);
    // inside on the right hand
    switch (m) {
      case 1: go(L(), T()); break; case 2: go(T(), R()); break; case 3: go(L(), R()); break; case 4: go(R(), B()); break;
      case 5: go(L(), T()); go(R(), B()); break; case 6: go(T(), B()); break; case 7: go(L(), B()); break; case 8: go(B(), L()); break;
      case 9: go(B(), T()); break; case 10: go(T(), R()); go(B(), L()); break; case 11: go(B(), R()); break; case 12: go(R(), L()); break; case 13: go(R(), T()); break; case 14: go(T(), L()); break;
    }
  }
  const out = [];
  while (next.size) { const [s] = next.keys(), loop = []; let k = s; while (next.has(k)) { loop.push(pt.get(k)); const n = next.get(k); next.delete(k); k = n; } if (loop.length > 2) out.push(loop); }
  return out;
}

export const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };

/** fewer points, none of the old ones further than `tol` from the new outline */
export function simplify(p, tol) {
  const n = p.length; if (n < 5) return p;
  let far = 0, fd = -1; for (let i = 1; i < n; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
  const q = [...p, p[0]], keep = new Uint8Array(n + 1); keep[0] = keep[far] = keep[n] = 1;
  const st = [[0, far], [far, n]];
  while (st.length) { const [a, b] = st.pop(), [ax, ay] = q[a], dx = q[b][0] - ax, dy = q[b][1] - ay, L = Math.hypot(dx, dy) || 1e-9; let m = -1, md = tol; for (let i = a + 1; i < b; i++) { const d = Math.abs((q[i][0] - ax) * dy - (q[i][1] - ay) * dx) / L; if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  return p.filter((_, i) => keep[i]);
}
