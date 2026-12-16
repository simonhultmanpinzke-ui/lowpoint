// Presentation-only clean-up of the 3D body for the viewer. The fused 3D frames are estimates: an upper
// arm or a shin can stretch and shrink from frame to frame, which reads as a rubber limb. Here each upper
// arm, forearm, thigh and shin keeps one length for the whole swing (its median). The shoulders, hands,
// hips and ankles stay where they were measured (so the club stays in the hands and the feet on the
// ground) and only the elbow and knee are moved: placed where two bones of those lengths meet, on the
// side the measured joint bent. This is a copy for drawing: metrics, findings and the 2D overlay keep
// reading the measured frames.

const LIMBS = [[11, 13, 15], [12, 14, 16], [23, 25, 27], [24, 26, 28]]; // root, middle, end
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const med = (v) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const ok = (f, j) => !!(f && f[j] && Number.isFinite(f[j][0]) && Number.isFinite(f[j][1]) && Number.isFinite(f[j][2]));

/** frames: [k][33][x, y, z, ...] -> a new array, elbows and knees placed for constant limb lengths. */
export function rigFrames(frames) {
  if (!Array.isArray(frames) || frames.length < 2) return frames;
  const L = LIMBS.map(([r, m, e]) => [
    med(frames.map((f) => (ok(f, r) && ok(f, m) ? len(sub(f[m], f[r])) : NaN))),
    med(frames.map((f) => (ok(f, m) && ok(f, e) ? len(sub(f[e], f[m])) : NaN))),
  ]);
  return frames.map((f) => {
    if (!f) return f;
    const g = f.map((p) => (p ? p.slice() : p));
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
