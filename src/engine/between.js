// The 3D golfer and the club at a moment between two frames of the film: for playing slower than it was filmed, for the path the clubhead leaves, and for another swing at this one's moments.
import { slerp } from './club3d.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** the joints: straight from the one frame to the next */
export function bodyAt(F, x) {
  const n = F.length, k = Math.max(0, Math.min(n - 1, Math.floor(x))), u = Math.max(0, Math.min(1, x - k)); if (u < 0.002 || k + 1 >= n) return F[k];
  const A = F[k], B = F[k + 1]; return A.map((p, j) => [p[0] + (B[j][0] - p[0]) * u, p[1] + (B[j][1] - p[1]) * u, p[2] + (B[j][2] - p[2]) * u, p[3]]);
}

// directions: how far and which way b is from a, and where that gets from a
const toward = (a, b) => { const c = Math.max(-1, Math.min(1, dot(a, b))), w = Math.acos(c), s = Math.sin(w); return s < 1e-6 ? [0, 0, 0] : b.map((v, i) => ((v - c * a[i]) * w) / s); };
const onward = (a, v) => { const w = Math.hypot(v[0], v[1], v[2]); return w < 1e-9 ? a : a.map((q, i) => q * Math.cos(w) + (v[i] * Math.sin(w)) / w); };
/** where the way through a frame bends to: with it the turn goes into the frame as fast, and the same way, as it comes out of it */
const lean = (p, a, b) => (p && b ? onward(a, toward(a, b).map((v, i) => -(v + toward(a, p)[i]) / 4)) : a);

/**
 * The club: it turns about the hands and is not slid. At 30 frames a second it turns by 60 degrees and more from one frame to the next on the way down; turned evenly from each to the next, the
 * path of its head has a corner in every frame. So the hands and the turn go through each frame without a jolt, by way of the frames before and after it as well.
 */
export function clubAt(C, x) {
  if (!C) return null;
  const n = C.length, k = Math.max(0, Math.min(n - 1, Math.floor(x))), u = Math.max(0, Math.min(1, x - k)), a = C[k], b = C[k + 1]; if (u < 0.002 || !a || !b) return a || (u > 0.5 ? b : null) || null;
  const p = C[k - 1], q = C[k + 2], u2 = u * u, u3 = u2 * u, L = a.len || Math.hypot(a.grip[0] - a.head[0], a.grip[1] - a.head[1], a.grip[2] - a.head[2]);
  const axis = slerp(slerp(a.axis, b.axis, u), slerp(lean(p?.axis, a.axis, b.axis), lean(a.axis, b.axis, q?.axis), u), 2 * u * (1 - u));
  const grip = a.grip.map((v, i) => { const w = b.grip[i], s = p ? (w - p.grip[i]) / 2 : w - v, e = q ? (q.grip[i] - v) / 2 : w - v; return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * s + (3 * u2 - 2 * u3) * w + (u3 - u2) * e; });
  const out = { ...a, axis, grip, head: grip.map((v, i) => v - axis[i] * L) };
  if (a.toe && b.toe) { const t = slerp(a.toe, b.toe, u), d = dot(t, axis), o = t.map((v, i) => v - axis[i] * d), l = Math.hypot(o[0], o[1], o[2]) || 1; out.toe = o.map((v) => v / l); out.face = cross(out.toe, axis); }
  return out;
}
