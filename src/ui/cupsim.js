// Golf balls, a green and a cup, in real sizes: millimetres and seconds. The origin is the middle of the hole
// at the height of the green, x runs along the putt, y across it, z up. Used by the Putt button on Home.
//   ball 42.67 mm across, hole 108 mm across and 101.6 mm (4 in) deep: the Rules of Golf (Equipment Rules 4.2, Definitions)
//   the flagstick's socket in the cup's floor: about 19 mm across, less than half a ball
// Every contact (green, lip, wall, floor, socket, another ball) is the same impulse: a normal part with a bounce
// and a friction part that also turns the ball (a solid sphere), so skid, roll, spin and rattle come out of it.
export const BALL = 21.335, HOLE = 54, DEPTH = 101.6, SOCKET = 9.5;
const G = 9810;                 // gravity, mm/s²
const ROLL = 550;               // what a green of about 10 on the stimpmeter takes off a rolling ball, mm/s²
const SLOPE = 0.1;              // the floor falls a little to the socket, so a ball ends in the middle
const H = 1 / 1200;             // step, s
const DRAG = 450;               // what the cup takes off a ball rolling in it, mm/s²: a steady rate, as rolling friction is, so it never creeps
const SLEEP = 0.25;             // still for this long, a ball is asleep until it is knocked, s
const REST = 70;                // slower than this into a surface, a ball does not bounce, mm/s
// bounce and friction against each surface: turf is dead, the lip is turf over the cup's edge, the cup is hard plastic
const TURF = [0.18, 0.35], LIP = [0.3, 0.3], WALL = [0.52, 0.22], FLOOR = [0.55, 0.25], BALLS = [0.72, 0.12];

export function makeBall(x, y = 0) {
  return { x, y, z: BALL, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, m: [1, 0, 0, 0, 1, 0, 0, 0, 1], still: 0, px: x, py: y, pz: BALL, hits: 0, hard: 0 };
}
export const inCup = (b) => b.z < BALL * 0.6 && Math.hypot(b.x, b.y) < HOLE;

// a soft touch does not bounce at all and a firm one bounces in full
const lively = (vn) => Math.min(1, Math.max(0, (-vn - REST) / 180));
// one contact: n points into the ball, pen is how far it has gone in
function hit(b, nx, ny, nz, pen, [e, mu]) {
  b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return;
  const jn = -(1 + e * lively(vn)) * vn;
  if (vn < -REST) { b.hits += 1; b.hard = Math.max(b.hard, -vn); }
  b.vx += jn * nx; b.vy += jn * ny; b.vz += jn * nz;
  // the speed of the ball's skin where it touches: v + w × (−r n)
  let ux = b.vx - BALL * (b.wy * nz - b.wz * ny), uy = b.vy - BALL * (b.wz * nx - b.wx * nz), uz = b.vz - BALL * (b.wx * ny - b.wy * nx);
  const un = ux * nx + uy * ny + uz * nz; ux -= un * nx; uy -= un * ny; uz -= un * nz;
  const u = Math.hypot(ux, uy, uz);
  if (u < 1e-6) return;
  const jt = Math.min(mu * jn, (2 / 7) * u), tx = -ux / u * jt, ty = -uy / u * jt, tz = -uz / u * jt;
  b.vx += tx; b.vy += ty; b.vz += tz;
  const k = -2.5 / BALL; // (−r n) × j over the sphere's moment, 2/5 r²
  b.wx += k * (ny * tz - nz * ty); b.wy += k * (nz * tx - nx * tz); b.wz += k * (nx * ty - ny * tx);
}

function surfaces(b) {
  const rho = Math.hypot(b.x, b.y), dx = rho > 1e-9 ? b.x / rho : 1, dy = rho > 1e-9 ? b.y / rho : 0;
  let green = false;
  if (rho >= HOLE) {
    if (b.z < BALL && b.z > -BALL) { hit(b, 0, 0, 1, BALL - b.z, TURF); green = true; }
  } else if (b.z > 0) {
    // over the hole: only the lip can hold it
    const ex = (rho - HOLE) * dx, ey = (rho - HOLE) * dy, d = Math.hypot(ex, ey, b.z);
    if (d < BALL) hit(b, ex / d, ey / d, b.z / d, BALL - d, LIP);
  } else {
    if (rho + BALL > HOLE) hit(b, -dx, -dy, 0, rho + BALL - HOLE, WALL);
    const c = 1 / Math.hypot(1, SLOPE);
    if (rho > SOCKET - BALL * SLOPE * c) {
      const gap = (b.z + DEPTH - SLOPE * (rho - SOCKET)) * c;
      if (gap < BALL) hit(b, -dx * SLOPE * c, -dy * SLOPE * c, c, BALL - gap, FLOOR);
    } else {
      // on the socket's edge: it sits a couple of millimetres into it
      const ex = (rho - SOCKET) * dx, ey = (rho - SOCKET) * dy, ez = b.z + DEPTH, d = Math.hypot(ex, ey, ez);
      if (d < BALL) hit(b, ex / d, ey / d, ez / d, BALL - d, FLOOR);
    }
  }
  return green;
}

function pair(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
  if (d >= 2 * BALL || d < 1e-6) return;
  const nx = dx / d, ny = dy / d, nz = dz / d, pen = 2 * BALL - d;
  // a ball asleep is as good as fixed: the other one takes the whole of it
  const A = a.still > SLEEP ? 0 : 1, B = b.still > SLEEP ? 0 : 1, M = A + B;
  a.x -= nx * pen * A / M; a.y -= ny * pen * A / M; a.z -= nz * pen * A / M; b.x += nx * pen * B / M; b.y += ny * pen * B / M; b.z += nz * pen * B / M;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
  if (vn >= 0) return;
  const j = -(1 + BALLS[0] * lively(vn)) * vn / M;
  if (vn < -REST) { a.hits += 1; b.hits += 1; b.hard = Math.max(b.hard, -vn); }
  a.vx -= A * j * nx; a.vy -= A * j * ny; a.vz -= A * j * nz; b.vx += B * j * nx; b.vy += B * j * ny; b.vz += B * j * nz;
  // their skins rub: the same friction impulse on both, turning both the same way
  let ux = b.vx - a.vx - BALL * ((a.wy + b.wy) * nz - (a.wz + b.wz) * ny), uy = b.vy - a.vy - BALL * ((a.wz + b.wz) * nx - (a.wx + b.wx) * nz), uz = b.vz - a.vz - BALL * ((a.wx + b.wx) * ny - (a.wy + b.wy) * nx);
  const un = ux * nx + uy * ny + uz * nz; ux -= un * nx; uy -= un * ny; uz -= un * nz;
  const u = Math.hypot(ux, uy, uz);
  if (u < 1e-6) return;
  const jt = Math.min(BALLS[1] * j, (2 / 7) * u / M), tx = -ux / u * jt, ty = -uy / u * jt, tz = -uz / u * jt, k = -2.5 / BALL;
  const ax = k * (ny * tz - nz * ty), ay = k * (nz * tx - nx * tz), az = k * (nx * ty - ny * tx);
  a.vx -= A * tx; a.vy -= A * ty; a.vz -= A * tz; b.vx += B * tx; b.vy += B * ty; b.vz += B * tz;
  a.wx += A * ax; a.wy += A * ay; a.wz += A * az; b.wx += B * ax; b.wy += B * ay; b.wz += B * az;
}

// turn the ball by its spin (columns of m are the ball's own axes)
function turn(b, dt) {
  const w = Math.hypot(b.wx, b.wy, b.wz), a = w * dt;
  if (a < 1e-7) return;
  const x = b.wx / w, y = b.wy / w, z = b.wz / w, c = Math.cos(a), s = Math.sin(a), t = 1 - c, m = b.m;
  const r = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  b.m = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j]));
}

/** Move every ball on by `dt` seconds (of the balls' own time). */
export function advance(balls, dt) {
  const n = Math.max(1, Math.round(dt / H)), h = dt / n;
  for (let k = 0; k < n; k++) {
    for (const b of balls) {
      if (b.still > SLEEP) continue;
      b.vz -= G * h;
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      if (a.still > SLEEP && b.still > SLEEP) continue;
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
      if (d2 < 4 * BALL * BALL) {
        // a ball at rest is woken by a real knock, not by one leaning on it
        const v = Math.hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz);
        if (v > 60) for (const c of balls) if (c.z < BALL * 0.9) c.still = 0; // a knock goes through the pile
        pair(a, b);
      }
    }
    for (const b of balls) {
      if (b.still > SLEEP) continue;
      const green = surfaces(b), v = Math.hypot(b.vx, b.vy, b.vz);
      if (green && v > 0) {
        const f = Math.max(0, 1 - (ROLL * h) / v); b.vx *= f; b.vy *= f; b.wx *= f; b.wy *= f; b.wz *= Math.exp(-6 * h);
      } else if (b.z < 0) { const f = v > 0 ? Math.max(0, 1 - (DRAG * h) / v) * Math.exp(-0.6 * h) : 0; b.vx *= f; b.vy *= f; b.wx *= f; b.wy *= f; b.wz *= f; }
      // at rest once it has stayed within half a millimetre for a quarter of a second (a pile always trembles a little)
      if ((b.x - b.px) ** 2 + (b.y - b.py) ** 2 + (b.z - b.pz) ** 2 > 0.25) { b.px = b.x; b.py = b.y; b.pz = b.z; b.still = 0; } else b.still += h;
      if (b.still > SLEEP) { b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
    }
  }
  for (const b of balls) turn(b, dt);
}

/** The speed off the putter that reaches the hole's edge, `dist` away, still going `end` mm/s: tried out on the green,
 *  because the ball skids first and gives up about two sevenths of its speed before it rolls. */
export function putt(dist, end) {
  let lo = end, hi = 4000;
  for (let i = 0; i < 16; i++) {
    const v = (lo + hi) / 2, b = makeBall(-HOLE - dist);
    b.vx = v;
    while (b.x < -HOLE && b.vx > end * 0.5) advance([b], 4 * H);
    if (b.x >= -HOLE && b.vx > end) hi = v; else lo = v;
  }
  return (lo + hi) / 2;
}

// ---- a putt worked out before it is hit
const SHOT = 1 / 240;           // how often the balls are noted down, s of their own time
const LONGEST = 4;              // whatever still trembles after this long is laid to rest, s
const LAID = 0.6;               // this close to where it ends, a ball looks at rest, mm
const EASE = 170, CREEP = 80;   // in the cup nothing is shown slower than a ball that is braking to its last place (mm/s² and mm/s on the screen)
const copy = (b) => ({ ...b, m: b.m.slice() });

/**
 * One putt from start to rest, worked out ahead so that it can be played without a stop. `balls`: how they lie, the last one struck.
 * more(steps) works on it and says when it is done. Then: T how long it plays (s on the screen, the balls' time slowed by `pace`),
 * cost how far it is from a putt that drops and settles in one go (0 is one that does), end the balls at rest, and show(balls, t)
 * puts them where they are at t.
 */
export function takePutt(balls, pace = 1) {
  const live = balls.map(copy), n = live.length, shots = [live.map((b) => [b.x, b.y, b.z, ...b.m])];
  const o = { T: 0, cost: 0, end: null };
  let inAt = -1, ready = false, at = null, slow = 0;
  const far = (p, q) => { let m = 0; for (let j = 0; j < n; j++) m = Math.max(m, Math.hypot(p[j][0] - q[j][0], p[j][1] - q[j][1], p[j][2] - q[j][2])); return m; };
  const finish = () => {
    ready = true;
    let last = shots.length - 1; const rest = shots[last]; while (last > 0 && far(shots[last - 1], rest) < LAID) last--;
    shots.length = last + 1; shots[last] = rest;
    // how far there still is to go from each note, and how long each step is shown for
    const go = new Float64Array(last + 1), tt = (at = new Float64Array(last + 1));
    for (let k = last - 1; k >= 0; k--) go[k] = go[k + 1] + far(shots[k], shots[k + 1]);
    for (let k = 0; k < last; k++) {
      const real = SHOT / pace, most = k < inAt || inAt < 0 ? Infinity : (go[k] - go[k + 1]) / Math.max(1, Math.min(CREEP, Math.sqrt(2 * EASE * go[k])));
      tt[k + 1] = tt[k] + Math.min(real, most); if (most < real) slow += real - most;
    }
    o.T = at[last]; o.cost = inCup(live[n - 1]) ? slow + Math.max(0, o.T - at[Math.min(last, inAt)] - 1.2) : 50;
    o.end = live.map((b) => Object.assign(copy(b), { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, still: 1 }));
  };
  o.more = (steps = Infinity) => {
    for (let k = 0; k < steps && !ready; k++) {
      advance(live, SHOT); shots.push(live.map((b) => [b.x, b.y, b.z, ...b.m]));
      if (inAt < 0 && Math.hypot(live[n - 1].x, live[n - 1].y) < HOLE * 0.9) inAt = shots.length - 1; // over the hole
      if (live.every((b) => b.still > SLEEP) || shots.length * SHOT > LONGEST) finish();
    }
    return ready;
  };
  o.show = (to, t) => {
    const z = at.length - 1; let lo = 0, hi = z; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= t) lo = m; else hi = m; }
    const k1 = Math.min(z, lo + 1), u = Math.max(0, Math.min(1, (t - at[lo]) / (at[k1] - at[lo] || 1))), A = shots[lo], B = shots[k1];
    for (let j = 0; j < n; j++) { const b = to[j], p = A[j], q = B[j], v = (c) => p[c] + (q[c] - p[c]) * u; b.x = v(0); b.y = v(1); b.z = v(2); for (let c = 0; c < 9; c++) b.m[c] = v(3 + c); b.still = t >= o.T ? 1 : 0; }
  };
  return o;
}

/**
 * Looks for a putt that goes in and settles in one go, a little at a time so no picture is late: `make()` gives the balls with a new
 * one struck, up to `tries` are worked out and the best is kept. think(steps) says when it has one; best() is it, worked out on the spot if need be.
 */
export function pickPutt(make, pace, tries = 6) {
  let cur = null, best = null, left = tries;
  const think = (steps = Infinity) => {
    if (best && (best.cost < 0.12 || !left)) return true;
    if (!cur) { left--; const m = make(); cur = Object.assign(takePutt(m.balls, pace), m); }
    if (cur.more(steps)) { if (!best || cur.cost < best.cost) best = cur; cur = null; }
    return false;
  };
  return { think, best() { while (!best) think(); return best; } };
}
