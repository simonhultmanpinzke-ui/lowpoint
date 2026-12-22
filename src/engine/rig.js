// Presentation-only clean-up of the 3D body for the viewer. The fused 3D frames are estimates: an upper
// arm or a shin can stretch and shrink from frame to frame, which reads as a rubber limb. Here each upper
// arm, forearm, thigh and shin keeps one length for the whole swing (its median).
// Two-view rendering can also temper width errors without moving the torso centres.
// Hands and ankles remain measured. Only the display copy changes.
const LIMBS = [[11, 13, 15], [12, 14, 16], [23, 25, 27], [24, 26, 28]]; // root, middle, end
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const med = (v) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const ok = (f, j) => !!(f && f[j] && Number.isFinite(f[j][0]) && Number.isFinite(f[j][1]) && Number.isFinite(f[j][2]));

/** frames: [k][33][x, y, z, ...] -> a new array, elbows and knees placed for constant limb lengths. */
export function rigFrames(frames, { stabilizeTorso = false } = {}) {
  if (!Array.isArray(frames) || frames.length < 2) return frames;
  // Scapulae move more freely than the pelvis. Leave small changes alone.
  const widths = stabilizeTorso ? [[11, .08], [23, .04]].map(([j, tolerance]) => {
    const usable = frames.filter(f => ok(f,j) && ok(f,j+1) &&
      Math.min(f[j][3] ?? 1, f[j+1][3] ?? 1) >= .5);
    const width = usable.length >= 8 ? med(usable.map(f => len(sub(f[j], f[j+1])))) : NaN;
    return {j, tolerance, width};
  }) : [];
  const L = LIMBS.map(([r, m, e]) => [
    med(frames.map((f) => (ok(f, r) && ok(f, m) ? len(sub(f[m], f[r])) : NaN))),
    med(frames.map((f) => (ok(f, m) && ok(f, e) ? len(sub(f[e], f[m])) : NaN))),
  ]);
  return frames.map((f) => {
    if (!f) return f;
    const g = f.map((p) => (p ? p.slice() : p));
    for (const {j, tolerance, width} of widths) {
      if (!(width > 0) || !ok(g,j) || !ok(g,j+1)) continue;
      const axis = sub(g[j], g[j+1]), d = len(axis);
      if (d < .5 * width || d > 1.6 * width) continue;
      const error = width - d;
      const shift = Math.sign(error) * Math.min(.08 * width,
        .4 * Math.max(0, Math.abs(error) - tolerance * width));
      for (let c = 0; c < 3; c++) {
        const delta = shift * axis[c] / d;
        g[j][c] += delta;
        g[j+1][c] -= delta;
      }
    }
    LIMBS.forEach(([r, m, e], i) => {
      const [a, b] = L[i];
      if (!ok(g, r) || !ok(g, m) || !ok(g, e) || !(a > 0) || !(b > 0)) return;
      const R = g[r], E = g[e], v = sub(E, R), dRaw = len(v);
      if (!(dRaw > 1e-6)) return;
      const d = Math.min(a + b - 1e-6, Math.max(Math.abs(a - b) + 1e-6, dRaw));
      const u = v.map((c) => c / dRaw);
      // bend direction: the measured middle joint's offset from the root-end line
      const w = sub(g[m], R), along = dot(w, u);
      let n = w.map((c, j) => c - along * u[j]), nl = len(n);
      if (!(nl > 1e-6)) return; // limb straight: nothing to place
      n = n.map((c) => c / nl);
      const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
      for (let c = 0; c < 3; c++) g[m][c] = R[c] + u[c] * x + n[c] * h;
    });
    return g;
  });
}
