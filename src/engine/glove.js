// The lead glove. Most golfers wear a white glove on the lead hand, and on a clear clip it is the brightest
// compact patch at the end of the lead forearm. It wraps the grip, so its middle is on the shaft: where it
// is found it places the hands more exactly than the body model's wrist points, which sit a few
// centimetres back up the forearms and drift further in a fast or blurred frame.

/**
 * @param data RGBA bytes (W*H*4), f landmarks [x, y, z, visibility] in pixels (MediaPipe order),
 *   lead { wr, el, ix, pk } landmark indices of the lead hand, L0 shaft length at address (px)
 * @returns { p: [x, y], area } or null where no glove-like patch is clear
 */
export function findGlove(data, W, H, f, lead, L0) {
  const wr = f[lead.wr], el = f[lead.el];
  if (!wr || !el || !((wr[3] ?? 1) > 0.2)) return null;
  // the hand lies past the wrist along the forearm; search a box round where it should be
  const fx = wr[0] - el[0], fy = wr[1] - el[1], fl = Math.hypot(fx, fy) || 1;
  const reach = Math.max(4, 0.03 * L0);
  const cx = wr[0] + (fx / fl) * reach, cy = wr[1] + (fy / fl) * reach;
  const r = Math.round(Math.max(10, 0.12 * L0, 0.45 * fl));
  const x0 = Math.max(0, Math.round(cx - r)), x1 = Math.min(W - 1, Math.round(cx + r));
  const y0 = Math.max(0, Math.round(cy - r)), y1 = Math.min(H - 1, Math.round(cy + r));
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (bw < 6 || bh < 6) return null;
  // white: bright and nearly grey, brighter than most of the box
  const Y = new Float32Array(bw * bh), S = new Float32Array(bw * bh);
  let ymax = 0;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const j = ((y0 + y) * W + (x0 + x)) * 4, R = data[j], G = data[j + 1], B = data[j + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B), i = y * bw + x;
      Y[i] = 0.299 * R + 0.587 * G + 0.114 * B; S[i] = (mx - mn) / (mx + 1);
      if (Y[i] > ymax) ymax = Y[i];
    }
  }
  const thr = Math.max(150, 0.82 * ymax);
  const lab = new Int32Array(bw * bh).fill(-1);
  const stack = [];
  let best = null;
  const aMin = Math.max(6, (0.018 * L0) ** 2), aMax = Math.max(60, (0.16 * L0) ** 2);
  for (let i0 = 0; i0 < lab.length; i0++) {
    if (lab[i0] !== -1 || !(Y[i0] >= thr && S[i0] <= 0.22)) continue;
    // one connected white patch
    let n = 0, sx = 0, sy = 0, edge = 0;
    lab[i0] = i0; stack.push(i0);
    while (stack.length) {
      const i = stack.pop(), x = i % bw, y = (i - x) / bw;
      n++; sx += x; sy += y;
      if (x === 0 || y === 0 || x === bw - 1 || y === bh - 1) edge++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Yy = y + dy;
        if (X < 0 || Yy < 0 || X >= bw || Yy >= bh) continue;
        const k = Yy * bw + X;
        if (lab[k] === -1 && Y[k] >= thr && S[k] <= 0.22) { lab[k] = i0; stack.push(k); }
      }
    }
    // a hand-sized patch inside the box (not the sky, a white shirt or cap running out of it)
    if (n < aMin || n > aMax || edge > 0.15 * Math.sqrt(n) * 4) continue;
    const px = x0 + sx / n, py = y0 + sy / n;
    const d = Math.hypot(px - cx, py - cy);
    const score = n / (1 + (d / r) ** 2);
    if (!best || score > best.score) best = { p: [px, py], area: n, score };
  }
  return best && { p: best.p, area: best.area };
}
