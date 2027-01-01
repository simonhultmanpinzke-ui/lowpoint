// Numeric helpers shared by the engine. Plain arrays, no allocation-heavy abstractions.

export const DEG = 180 / Math.PI;
export const RAD = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---- 2D / 3D vectors as arrays ----
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const scale = (a, s) => a.map((v) => v * s);
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export const unit = (a) => { const n = norm(a) || 1; return a.map((v) => v / n); };
export const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
export const dist = (a, b) => norm(sub(a, b));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Angle in degrees at vertex b formed by a-b-c (0..180). */
export function jointAngle(a, b, c) {
  const u = sub(a, b), v = sub(c, b);
  const d = dot(u, v) / ((norm(u) * norm(v)) || 1);
  return Math.acos(clamp(d, -1, 1)) * DEG;
}

/** Angle between two direction vectors in degrees (0..180). */
export function angleBetween(u, v) {
  const d = dot(u, v) / ((norm(u) * norm(v)) || 1);
  return Math.acos(clamp(d, -1, 1)) * DEG;
}

/** Wrap an angle in degrees to (-180, 180]. */
export function wrap180(a) {
  let x = ((a + 180) % 360 + 360) % 360 - 180;
  return x === -180 ? 180 : x;
}

/** Unwrap a sequence of angles (degrees) so there are no 360° jumps. */
export function unwrapDeg(arr) {
  const out = arr.slice();
  for (let i = 1; i < out.length; i++) {
    if (!isNum(out[i]) || !isNum(out[i - 1])) continue;
    let d = out[i] - out[i - 1];
    while (d > 180) { out[i] -= 360; d -= 360; }
    while (d < -180) { out[i] += 360; d += 360; }
  }
  return out;
}

/**
 * A golfer's turn, from the way a shoulder or hip line points (degrees, closed positive): between 200 open and 160 closed. No golfer
 * turns further, so a line that stands on end for a frame at the top, and points anywhere, cannot set the count a full circle out.
 */
export const golfTurn = (a) => (isNum(a) ? a - 360 * Math.floor((a + 200) / 360) : a);
/** The same over a whole swing (angles already unwrapped): a chest that turns on past 200 degrees open in the finish stays open, and does not read 160 closed from one picture to the next. */
export const golfTurns = (arr) => { let off = null; return Array.from(arr, (a) => { if (!isNum(a)) return a; if (off == null || a + off < -270 || a + off > 200) off = golfTurn(a) - a; return a + off; }); };

// ---- statistics ----
export function mean(a) { let s = 0, n = 0; for (const v of a) if (isNum(v)) { s += v; n++; } return n ? s / n : NaN; }
export function median(a) {
  const b = a.filter(isNum).sort((x, y) => x - y);
  if (!b.length) return NaN;
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
}
export function std(a) { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); }
export function argmax(a, from = 0, to = a.length) { let bi = -1, bv = -Infinity; for (let i = from; i < to; i++) if (isNum(a[i]) && a[i] > bv) { bv = a[i]; bi = i; } return bi; }
export function argmin(a, from = 0, to = a.length) { let bi = -1, bv = Infinity; for (let i = from; i < to; i++) if (isNum(a[i]) && a[i] < bv) { bv = a[i]; bi = i; } return bi; }

/** Least-squares line fit y = a + b x. */
export function linfit(xs, ys) {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!isNum(xs[i]) || !isNum(ys[i])) continue;
    n++; sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i];
  }
  const d = n * sxx - sx * sx;
  if (!n || Math.abs(d) < 1e-12) return { a: sy / (n || 1), b: 0 };
  const b = (n * sxy - sx * sy) / d;
  return { a: (sy - b * sx) / n, b };
}

// ---- gap filling & filtering ----

/** Fill NaN gaps by linear interpolation; edges held constant. */
export function fillGaps(a) {
  const out = a.slice();
  const n = out.length;
  let first = out.findIndex(isNum);
  if (first < 0) return out;
  for (let i = 0; i < first; i++) out[i] = out[first];
  let last = first;
  for (let i = first + 1; i < n; i++) {
    if (isNum(out[i])) {
      if (i - last > 1) for (let k = last + 1; k < i; k++) out[k] = lerp(out[last], out[i], (k - last) / (i - last));
      last = i;
    }
  }
  for (let i = last + 1; i < n; i++) out[i] = out[last];
  return out;
}

/** Running median, odd window. */
export function medianFilter(a, w = 5) {
  const h = w >> 1, out = new Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const s = Math.max(0, i - h), e = Math.min(a.length, i + h + 1);
    out[i] = median(a.slice(s, e));
  }
  return out;
}

/** Second-order Butterworth low-pass coefficients (bilinear, prewarped). fc and fs in Hz. */
function butter2(fc, fs) {
  const f = Math.min(fc, fs * 0.45);
  const w = Math.tan(Math.PI * f / fs);
  const k1 = Math.SQRT2 * w, k2 = w * w;
  const a0 = 1 + k1 + k2;
  return { b: [k2 / a0, 2 * k2 / a0, k2 / a0], a: [1, 2 * (k2 - 1) / a0, (1 - k1 + k2) / a0] };
}

function iir(x, { b, a }) {
  const y = new Array(x.length);
  let x1 = x[0], x2 = x[0], y1 = x[0], y2 = x[0];
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/**
 * Zero-phase low-pass (forward-backward 2nd-order Butterworth, effectively 4th order).
 * Pads the ends by odd reflection to suppress start-up transients.
 */
export function lowpass(x, fc, fs) {
  const n = x.length;
  if (n < 4 || !(fc > 0) || !(fs > 0) || fc >= fs * 0.45) return fillGaps(x);
  const xs = fillGaps(x);
  const pad = Math.min(n - 1, Math.max(6, Math.round(fs / fc * 1.5)));
  const ext = [];
  for (let i = pad; i >= 1; i--) ext.push(2 * xs[0] - xs[i]);
  for (const v of xs) ext.push(v);
  for (let i = n - 2; i >= n - 1 - pad; i--) ext.push(2 * xs[n - 1] - xs[i]);
  const c = butter2(fc, fs);
  const f = iir(ext, c).reverse();
  const r = iir(f, c).reverse();
  return r.slice(pad, pad + n);
}

/** Central-difference derivative with sample spacing dt (seconds). */
export function deriv(x, dt) {
  const n = x.length, d = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = x[Math.max(0, i - 1)], b = x[Math.min(n - 1, i + 1)];
    const span = (Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * dt;
    d[i] = span > 0 ? (b - a) / span : 0;
  }
  return d;
}

/** Linear interpolation of series ys (sampled at ts ascending) at time t. */
export function interpAt(ts, ys, t) {
  if (!ts.length) return NaN;
  if (t <= ts[0]) return ys[0];
  if (t >= ts[ts.length - 1]) return ys[ys.length - 1];
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  const u = (t - ts[lo]) / ((ts[hi] - ts[lo]) || 1);
  return lerp(ys[lo], ys[hi], u);
}

/** Index of sample nearest to t. */
export function nearestIndex(ts, t) {
  let lo = 0, hi = ts.length - 1;
  if (hi < 0) return -1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  return Math.abs(ts[lo] - t) <= Math.abs(ts[hi] - t) ? lo : hi;
}

/** Sub-sample time at which series crosses level between i0..i1 (first crossing), or null. */
export function crossingTime(ts, ys, level, i0 = 0, i1 = ys.length - 1, dir = 0) {
  for (let i = Math.max(1, i0 + 1); i <= i1; i++) {
    const a = ys[i - 1] - level, b = ys[i] - level;
    if (!isNum(a) || !isNum(b)) continue;
    if ((a <= 0 && b > 0 && dir >= 0) || (a >= 0 && b < 0 && dir <= 0)) {
      const u = a / ((a - b) || 1);
      return { t: lerp(ts[i - 1], ts[i], u), i: u < 0.5 ? i - 1 : i };
    }
  }
  return null;
}

export const round = (v, d = 1) => (isNum(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
export const M_TO_IN = 39.3701;
