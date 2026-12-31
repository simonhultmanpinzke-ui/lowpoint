// How a ball flies, worked out from how it left the club: most launch monitors send that and leave the flight to their own app.
// Sea level, no wind. The drag and the lift of a golf ball were fitted to Trackman's averages of both tours (test/flight.test.mjs): the carry is within 5%.
const M = 0.04593, R = 0.02134, K = 0.5 * 1.2 * Math.PI * R * R / M, G = 9.81, STEP = 0.02, RAD = Math.PI / 180;
/**
 * @param shot ballSpeed m/s, launch degrees up, side degrees right, spin rpm, axis degrees (leans right)
 * @returns { carry, off: metres right of the target, path: [[forward, right, up]] } or null when it cannot be told
 */
export function flightOf({ ballSpeed, launch, spin, side = 0, axis = 0 }) {
  if (!(ballSpeed > 0) || !(launch > 0) || !(spin > 0)) return null;
  const flat = ballSpeed * Math.cos(launch * RAD), up = Math.cos(axis * RAD), over = Math.sin(axis * RAD), path = [[0, 0, 0]]; let v = [flat * Math.cos(side * RAD), flat * Math.sin(side * RAD), ballSpeed * Math.sin(launch * RAD)], p = [0, 0, 0], w = spin * 2 * Math.PI / 60;
  for (let k = 0; k < 1500; k++) {
    const s = Math.hypot(...v), g = Math.hypot(v[0], v[1]), S = R * w / s, drag = 0.201 + 0.301 * S + 0.105 * Math.max(0, (40 - s) / 40), lift = 0.453 * S ** 0.442, was = p;
    p = p.map((x, i) => x + v[i] * STEP);
    if (p[2] < 0) { const u = was[2] / (was[2] - p[2]); p = was.map((x, i) => x + (p[i] - x) * u); path.push(p); return { carry: p[0], off: p[1], path }; }
    path.push(p);
    // the lift stands square on the flight: up, and to the side the spin leans to
    const L = [-v[2] * v[0] / (s * g) * up - v[1] / g * over, -v[2] * v[1] / (s * g) * up + v[0] / g * over, g / s * up];
    v = v.map((x, i) => x + (-K * s * drag * x + K * s * s * lift * L[i] - (i === 2 ? G : 0)) * STEP); w *= Math.exp(-STEP / 24.5);
  }
  return null;
}
export const carryOf = (shot) => flightOf(shot)?.carry ?? null;
