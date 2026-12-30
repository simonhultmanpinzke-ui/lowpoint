// Two swings in step. For every moment of one: the same moment of the other. At a position both of them show (P1 to P10, the phases
// of a stroke) it is that position; from one to the next it goes at a speed that changes without a jolt and never turns back; before
// the first and after the last it runs at its own speed.
import { notInClip } from './metrics.js';

const isNum = Number.isFinite;
const moments = (R) => (R.kind === 'swing' ? Object.entries(R.P || {}).filter(([p, e]) => isNum(e?.t) && !notInClip(R.P).includes(p)) : Object.entries(R.phases || {}).filter(([, e]) => isNum(e?.t))).map(([p, e]) => [p, e.t]);

/**
 * @param A, B two analyses (analysis.js)
 * @returns { at(T): the time in B for a time in A, shared: the positions they were laid together at }, or null when they have fewer than two in common
 */
export function inStep(A, B) {
  if (A.kind !== B.kind) return null;
  const there = new Map(moments(B)), x = [], y = [], shared = [];
  for (const [p, t] of moments(A).filter(([p]) => there.has(p)).sort((a, b) => a[1] - b[1])) { // two positions on one moment, or the wrong way round, count as one
    const u = there.get(p); if (x.length && (t - x[x.length - 1] < 0.004 || u - y[y.length - 1] < 0.004)) continue; x.push(t); y.push(u); shared.push(p);
  }
  const n = x.length; if (n < 2) return null;
  // the speed at each of them: between the speeds before and after it, and never so fast that the way there would overshoot
  const s = Array.from({ length: n - 1 }, (_, i) => (y[i + 1] - y[i]) / (x[i + 1] - x[i])), v = s.map((q, i) => { if (!i) return Math.min(1, 3 * q); const a = x[i] - x[i - 1], b = x[i + 1] - x[i], p = s[i - 1], u = 2 * b + a, w = b + 2 * a; return (u + w) / (u / p + w / q); }); v.push(Math.min(1, 3 * s[n - 2]));
  return {
    shared,
    at(T) {
      if (T <= x[0]) return y[0] + T - x[0]; if (T >= x[n - 1]) return y[n - 1] + T - x[n - 1];
      let i = 0; while (T > x[i + 1]) i++; const h = x[i + 1] - x[i], u = (T - x[i]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * v[i] + (3 * u2 - 2 * u3) * y[i + 1] + (u3 - u2) * h * v[i + 1];
    },
  };
}
