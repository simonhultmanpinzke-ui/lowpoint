// Which way the club points in three dimensions, for the whole swing at once.
//
// The picture shows where the clubhead is across and up; how far it is from the lens has to be worked out. Three things
// give it away: the club keeps its length, so a head that looks near the hands points toward the lens or away from it;
// it turns smoothly, so it cannot flip from one to the other; and with a second camera the depth of the first is simply
// seen. All frames are solved together: the direction from the hands to the middle of the head that lands on the head in
// every picture and turns the most evenly.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const basis = (d) => { const a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = nrm(crs(a, d)); return [e1, crs(d, e1)]; };

/** solves A x = b for a symmetric positive band matrix (half band w, rows of w + 1: A[i][i - j]) */
function bandSolve(A, b, n, w) {
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let j = Math.max(0, i - w); j <= i; j++) {
      let s = A[i * (w + 1) + (i - j)];
      for (let k = Math.max(0, i - w, j - w); k < j; k++) s -= A[i * (w + 1) + (i - k)] * A[j * (w + 1) + (j - k)];
      if (i === j) A[i * (w + 1)] = Math.sqrt(Math.max(1e-12, s)); else A[i * (w + 1) + (i - j)] = s / A[j * (w + 1)];
    }
  }
  for (let i = 0; i < n; i++) { let s = x[i]; for (let k = Math.max(0, i - w); k < i; k++) s -= A[i * (w + 1) + (i - k)] * x[k]; x[i] = s / A[i * (w + 1)]; }
  for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k <= Math.min(n - 1, i + w); k++) s -= A[k * (w + 1) + (k - i)] * x[k]; x[i] = s / A[i * (w + 1)]; }
  return x;
}

/**
 * The camera the club was filmed with. phone: where it stood, worked out from the golfer (fitCamera in onpicture.js); without it the
 * camera is taken as the clubhead finder has it: level, straight on, looking through the middle of the picture. Things nearer the lens
 * are larger either way.
 */
export function camera({ view, dir = 1, W, H, s, f, phone }) {
  const cx = W / 2, cy = H / 2, fo = view === 'fo', q = phone || [s, (f || Math.max(W, H)) / s, 0, 0, 0, 0, 0], F = q[0] * q[1], [cr, sr, ct, st, cd, sd, co, so] = [q[6], q[2], q[3], q[5]].flatMap((x) => [Math.cos(x), Math.sin(x)]);
  // the lens' own axes in golf directions (toward the target, toward the ball, up): across the picture, up it, and into it
  const g = (A, B, z) => (fo ? [dir * A, -B, z] : [B, dir * A, z]), X = g(cr * ct - sr * st, -(sr * ct + cr * st), 0), I = g((cr * st + sr * ct) * cd, (cr * ct - sr * st) * cd, -sd), U = g((cr * st + sr * ct) * sd, (cr * ct - sr * st) * sd, cd);
  // a spot of the picture as it leaves the lens: [across, up] for every metre into the picture
  const ray = (h) => { const a = h[0] - cx, b = h[1] - cy; return [(a * co + b * so) / F, (a * so - b * co) / F]; };
  const lens = phone ? q[4] : 0; // its height, metres
  return { s: q[0], view,
    /** how far in front of the lens a point of the golf frame is, metres */
    depth: (p) => dot(p, I) + (phone ? q[1] * cd * ct + lens * sd : q[1]),
    /** where a point of the golf frame is on the picture; only with the phone's place known */
    spot(p) { const z = dot(p, I) + q[1] * cd * ct + lens * sd, x = (F * (dot(p, X) - q[1] * st)) / z, y = (F * (dot(p, U) + q[1] * ct * sd - lens * cd)) / z; return [cx + x * co + y * so, cy + x * so - y * co]; },
    /** a point moved across the line of sight to where it lies on that spot of the picture; only with the phone's place known */
    onto(p, h) { const r = ray(h), z = dot(p, I) + q[1] * cd * ct + lens * sd, a = r[0] * z - (dot(p, X) - q[1] * st), b = r[1] * z - (dot(p, U) + q[1] * ct * sd - lens * cd); return p.map((x, c) => x + a * X[c] + b * U[c]); },
    project(h, d, Lm, dep) { // h: the hands on the picture, dep: how far from the lens they are
      const r = ray(h), z = dep + Lm * dot(d, I), x = (F * (r[0] * dep + Lm * dot(d, X))) / z, y = (F * (r[1] * dep + Lm * dot(d, U))) / z;
      return [cx + x * co + y * so, cy + x * so - y * co];
    },
    /** the two ways a club of that length can point and still end on that spot of the picture: toward the lens and away from it */
    both(h, head, Lm, dep) {
      const r = ray(h), u = ray(head), P = [r[0] * dep, r[1] * dep, dep], A = u[0] * u[0] + u[1] * u[1] + 1, B = u[0] * P[0] + u[1] * P[1] + P[2], C = P[0] * P[0] + P[1] * P[1] + P[2] * P[2] - Lm * Lm, w = Math.sqrt(Math.max(0, B * B - A * C));
      return [1, -1].map((e) => { const z = (B + e * w) / A, v = [u[0] * z - P[0], u[1] * z - P[1], z - P[2]]; return nrm([0, 1, 2].map((c) => v[0] * X[c] + v[1] * U[c] + v[2] * I[c])); });
    } };
}

/**
 * A first guess for one camera: of the two ways the club can point in each picture, the run of them that turns evenly, starts as
 * a club is held at address and goes round the way a swing does (guide), with the wrists hinged about as far as wrists are at that point of
 * a swing (hinge(k) -> [which way the lead forearm points, degrees between it and the club]).
 */
export function pickSides({ n, dt, cam, at, Lm, guide, still, d0, tilt, hinge }) {
  const S = []; for (let k = 0; k < n; k++) { const q = at(k); S.push(q ? { d: cam.both(q.hand, q.head, Lm, q.far), w: q.w } : { d: [guide(k), guide(k)], w: 0 }); }
  const an = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))), fo = cam.view === 'fo';
  const un = (k, d) => { let u = Math.min(4, 0.5 * (an(d, guide(k)) / 0.7) ** 2); if (tilt) u += Math.min(6, 0.5 * ((d[1] + (d[2] > 0 ? tilt[0] : tilt[1]) * d[2]) / (1.5 * tilt[2])) ** 2); if (hinge) { const [f, w] = hinge(k); u += Math.min(4, 0.5 * (((an(d, f) * 180) / Math.PI - w) / 30) ** 2); } if (k >= still[0] && k <= still[1]) u += Math.min(12, 0.5 * ((fo ? d[1] - d0[1] : d[0] - d0[0]) / 0.12) ** 2); return u; };
  let C = S[0].d.map((d) => un(0, d)); const bk = [];
  for (let k = 1; k < n; k++) {
    const ex = an(guide(k - 1), guide(k)), sg = 0.1 + 5 * dt + 0.5 * ex, b = [], D = S[k].d.map((d, j) => { let m = Infinity; for (let i = 0; i < 2; i++) { const c = C[i] + Math.min(20, 0.5 * (Math.max(0, an(S[k - 1].d[i], d) - ex) / sg) ** 2); if (c < m) { m = c; b[j] = i; } } return m + un(k, d); });
    bk.push(b); C = D;
  }
  let j = C[0] <= C[1] ? 0 : 1; const out = new Array(n);
  for (let k = n - 1; k >= 0; k--) { out[k] = S[k].d[j]; if (k) j = bk[k - 1][j]; }
  return out;
}

/**
 * @param o { t: seconds per frame, init: [k] unit vectors (a guess of the whole swing, right about which way round),
 *   obs: [{ cam, at(k) -> { hand: [x, y], head: [x, y], far: how far from the lens the hands are, w, sig, along: how much its distance counts } or null }], Lm: hands to head in metres, spec: the same from
 *   the club's own length, guide(k): the way a club usually points then, pins: { k: [[axis, value, spread]] } what is known about
 *   the direction in some frames, hit: { x: a frame with a fraction, at(Lm) -> [[axis, value, spread]] } the same for a moment between two }
 * @returns { d: [k] unit vectors hands -> middle of the head, Lm, cost }
 */
export function solveClubDirs(o) {
  const n = o.t.length, dt = (o.t[n - 1] - o.t[0]) / (n - 1 || 1);
  const seen = o.obs.map((v) => o.t.map((_, k) => v.at(k)));
  const run = (Lm, iters, from) => {
    let d = from.map((v) => v.slice()), cost = 0;
    const SP = o.sp ?? 0.35, B = 5, N = 2 * n;
    for (let it = 0; it < iters; it++) {
      const A = new Float64Array(N * (B + 1)), b = new Float64Array(N), E = d.map(basis); cost = 0;
      const put = (i, j, v) => { if (i >= j) A[i * (B + 1) + (i - j)] += v; };
      const row = (idx, jac, r, w) => { cost += w * r * r; for (let p = 0; p < idx.length; p++) { b[idx[p]] -= w * jac[p] * r; for (let q = 0; q < idx.length; q++) put(idx[p], idx[q], w * jac[p] * jac[q]); } };
      // how fast it turns, for how sharply it may speed up
      const om = d.map((v, k) => { const a = d[Math.max(0, k - 1)], c = d[Math.min(n - 1, k + 1)]; return Math.acos(Math.max(-1, Math.min(1, dot(a, c)))) / (dt * (Math.min(n - 1, k + 1) - Math.max(0, k - 1)) || 1); });
      for (let k = 0; k < n; k++) {
        const [e1, e2] = E[k], i = 2 * k;
        // on the picture
        for (let v = 0; v < seen.length; v++) {
          const q = seen[v][k]; if (!q) continue; const cam = o.obs[v].cam, Lp = Lm * cam.s, h = 1e-3;
          const p = cam.project(q.hand, d[k], Lm, q.far), a = cam.project(q.hand, nrm(d[k].map((x, c) => x + h * e1[c])), Lm, q.far), c = cam.project(q.hand, nrm(d[k].map((x, z) => x + h * e2[z])), Lm, q.far);
          // along the club as it lies on the picture, and across it
          const sx = q.head[0] - q.hand[0], sy = q.head[1] - q.hand[1], sl = Math.hypot(sx, sy) || 1, ux = sx / sl, uy = sy / sl, on = (z) => [((z[0] - p[0]) * ux + (z[1] - p[1]) * uy) / (h * Lp), ((z[1] - p[1]) * ux - (z[0] - p[0]) * uy) / (h * Lp)];
          const rx = (p[0] - q.head[0]) / Lp, ry = (p[1] - q.head[1]) / Lp, ra = rx * ux + ry * uy, rb = ry * ux - rx * uy, A1 = on(a), C1 = on(c), al = q.along ?? 1, sig = q.sig, w = q.w / (sig * sig) / (1 + (al * ra * ra + rb * rb) / (sig * sig) / (o.rob ?? 100)) ** 2;
          row([i, i + 1], [A1[0], C1[0]], ra, w * al); row([i, i + 1], [A1[1], C1[1]], rb, w);
        }
        // round the way swings go, loosely, and held as clubs are held at address
        const g = o.guide ? o.guide(k) : o.init[k], wp = 1 / (SP * SP); row([i], [1], -dot(e1, g), wp); row([i + 1], [1], -dot(e2, g), wp);
        // face on, how near the lens is the hardest to tell: a club turns in a plane tilted toward the ball
        if (o.tilt) { const c = d[k][2] > 0 ? o.tilt[0] : o.tilt[1], wt = 1 / (o.tilt[2] * o.tilt[2]); row([i, i + 1], [e1[1] + c * e1[2], e2[1] + c * e2[2]], d[k][1] + c * d[k][2], wt); }
        for (const [c, v, s] of o.pins?.[k] || []) row([i, i + 1], [e1[c], e2[c]], d[k][c] - v, 1 / (s * s));
        // turning evenly: the change of turn, seen along the sphere
        if (k > 0 && k < n - 1) {
          const acc = (o.a0 ?? 60) + (o.a1 ?? 14) * Math.max(om[k - 1], om[k], om[k + 1]), sg = Math.max(0.0008, acc * dt * dt), w = 1 / (sg * sg);
          for (const [e, z] of [[e1, 0], [e2, 1]]) {
            const r = dot(e, d[k - 1]) + dot(e, d[k + 1]), jac = [dot(e, E[k - 1][0]), dot(e, E[k - 1][1]), z === 0 ? -2 : 0, z === 1 ? -2 : 0, dot(e, E[k + 1][0]), dot(e, E[k + 1][1])];
            row([i - 2, i - 1, i, i + 1, i + 2, i + 3], jac, r, w);
          }
        }
      }
      // what is known at a moment between two frames, as the club turns from the one to the other
      if (o.hit) {
        const { x, at } = o.hit, k = Math.max(0, Math.min(n - 2, Math.floor(x))), u = x - k, i = 2 * k, g = Math.acos(Math.max(-1, Math.min(1, dot(d[k], d[k + 1])))), [p, q] = g < 1e-3 ? [1 - u, u] : [Math.sin((1 - u) * g) / Math.sin(g), Math.sin(u * g) / Math.sin(g)];
        for (const [c, v, s] of at(Lm)) row([i, i + 1, i + 2, i + 3], [p * E[k][0][c], p * E[k][1][c], q * E[k + 1][0][c], q * E[k + 1][1][c]], p * d[k][c] + q * d[k + 1][c] - v, 1 / (s * s));
      }
      for (let i = 0; i < N; i++) A[i * (B + 1)] += 1;
      const x = bandSolve(A, b, N, B); let mx = 0;
      d = d.map((v, k) => { let a = x[2 * k], c = x[2 * k + 1]; const l = Math.hypot(a, c), s = Math.min(1, 0.5 / (l || 1)); a *= s; c *= s; mx = Math.max(mx, l); return nrm(v.map((q, z) => q + a * E[k][0][z] + c * E[k][1][z])); });
      if (mx < 1e-3) break;
    }
    return { d, cost };
  };
  // the club's length: as marked, as the club's own, and as the swing shows it
  let best = null;
  const pri = (L) => (Math.log(L / o.Lm) / 0.05) ** 2 + (o.spec ? (Math.log(L / o.spec) / 0.05) ** 2 : 0), mid = o.spec ? Math.sqrt(o.Lm * o.spec) : o.Lm;
  const first = run(mid, 12, o.init);
  for (const z of o.scales || [0.92, 0.95, 0.98, 1, 1.02, 1.05, 1.08]) { const L = mid * z, r = run(L, 5, first.d), c = r.cost + (o.lw ?? 1) * pri(L); if (!best || c < best.c) best = { c, L, d: r.d }; }
  const r = run(best.L, 10, best.d);
  return { d: r.d, Lm: best.L, cost: r.cost };
}

const slerp3 = (a, b, u) => { const c = Math.max(-1, Math.min(1, dot(a, b))), w = Math.acos(c); if (w < 1e-3) return a; const s = Math.sin(w); return nrm(a.map((x, i) => (x * Math.sin((1 - u) * w) + b[i] * Math.sin(u * w)) / s)); };
// the way a club usually points at each position (toward the target, toward the ball, up): which way round it goes, not where it is
const WAY = { P2: [-1, 0.05, -0.05], P3: [-0.35, -0.4, 0.85], P4: [0.8, -0.2, 0.55], P5: [-0.35, -0.45, 0.82], P6: [-1, -0.05, 0], P8: [1, 0, 0], P9: [0.45, -0.35, 0.82] };
// how far the club is hinged off the line of the lead forearm, in degrees, in a usual swing: only for telling the two ways a club can point in
// a picture from each other (from behind, near the top, the wrong one often lies straight in line with the arm), never for the direction itself
const HINGE = { P1: 35, P2: 50, P3: 80, P4: 90, P5: 95, P6: 75, P7: 30, P8: 45, P9: 75, P10: 100 };
const SOLE = 0.024; // how high the middle of a clubhead is that lies on the ground, metres
const THROUGH = 0.07; // seconds from the ball to the club pointing at the target
const SPEED = 35, ARC = 1.7; // about how fast the clubhead comes to the ball, metres a second, and how far it is from what it turns round

// A clubhead that has left the picture is placed by the shaft that still shows: that says which way it lies, not how far off it is. Taken
// at its word it had the club point 39 degrees wrong past the ball in a tenth of the frames face on (16 made-up golfers), without it 21.
const inside = (v, p) => p[0] >= 0 && p[1] >= 0 && p[0] <= v.W && p[1] <= v.H, inPicture = (v, c) => !c.cut && inside(v, c.at || c.head);
/** did camera v see the clubhead itself? c: the club in one of its frames */
export const showsHead = (v, c) => !!c?.seen && !c.lost && inPicture(v, c);

// from the middle of the two wrists to where the hands have the club, metres along the lead forearm and along the trail one (16 made-up
// golfers: 2.6 cm left over in the middle case, against 5.5 for the wrists themselves)
const PALM = [0.043, 0.02];
/** how far below the top of the grip the film's place of the hands is, metres */
export const HELD = 0.05;
/** the vector from the middle of the wrists to the club in the hands. f: a golfer in 3D, S: sides(hand) */
export const palm = (f, S) => { const a = nrm([0, 1, 2].map((c) => f[S.leadWr][c] - f[S.leadEl][c])), b = nrm([0, 1, 2].map((c) => f[S.trailWr][c] - f[S.trailEl][c])); return a.map((x, c) => PALM[0] * x + PALM[1] * b[c]); };

/**
 * The clubhead in 3D for the whole swing, from one camera or two.
 * @param o { views: [{ view, club: [j] { hands: [x, y], head: [x, y], seen, conf }, L: marked length hands to head on screen,
 *   W, H, s: pixels a metre, dir, phone: where the camera stood, if known, at(k) -> frame of that camera (a fraction) at master frame k }], t: the master clock,
 *   F: [k][33] joints in metres, S: sides(hand), P: { P1.. -> master frame }, kA, len: the club's own length, hands to the
 *   middle of its head, hit: { x: when the ball was struck, a master frame with a fraction, off: how far off that may be, in frames } if known,
 *   go: when it was seen to leave the place it lay in, a master frame with a fraction, if it was }
 * @returns { d: [k] unit vectors, hands: [k] where the club is held, held: how far that is below the top of the grip, wrists: [k] the middle of the wrists, head: [k] middle
 *   of the clubhead, Lm: from the hands to it, conf: [k] } metres, or null
 */
export function clubIn3D({ views, t, F, S, P, kA, len, hit = null, go = null }) {
  const n = t.length; if (n < 8 || !views.length) return null;
  const dt = (t[n - 1] - t[0]) / (n - 1), film = views.length === 1 && views[0].phone, palms = film || views.length > 1, W0 = F.map((f) => [0, 1, 2].map((c) => (f[S.leadWr][c] + f[S.trailWr][c]) / 2));
  let H = W0;
  if (palms) { // the club lies in the palms, a little below the wrists, and that is where the pictures have the hands
    len -= HELD; H = W0.map((w, k) => { const g = palm(F[k], S); return w.map((x, c) => x + g[c]); });
    // one phone: the club is held where the film has it; how far from the lens that is, the solved golfer says
    if (film) { const v = views[0], cam = camera({ view: v.view, dir: v.dir, W: v.W, H: v.H, s: v.s, phone: v.phone }); H = H.map((g, k) => { const at = v.club[Math.round(v.at(k))]?.hands; return at && Number.isFinite(at[0]) ? cam.onto(g, at) : g; }); }
  }
  // How steep a club stands at address goes by how high the hands are held: its head lies on the ground, and it is as long as it is. (By its lie it came out far
  // too steep, 58 degrees for an iron and 54 for a driver: filmed from behind, where it is plain to see, 24 real ones stood at 51 and 42. Face on that is what the
  // whole swing is solved from, and the club went round 8 to 9 degrees too upright.)
  const el = Math.asin(Math.max(0.5, Math.min(0.94, (H[kA][2] - SOLE) / len))), d0 = [0, Math.cos(el), -Math.sin(el)];
  const obs = views.map((v) => {
    const cam = camera({ view: v.view, dir: v.dir, W: v.W, H: v.H, s: v.s, phone: v.phone }), C = v.club, m = C.length;
    // one hand hides the other, from behind above all, and at speed they smear: the golfer as solved, whole body and whole swing at once,
    // knows better where they are than the picture they were marked on. With two cameras the solved hands already come from both pictures.
    const own = film ? 0 : v.phone && views.length === 1 ? (v.view === 'fo' ? 0.5 : 0.75) : 0;
    // (a head nobody could tell, lost: clublost.js, says as little as one that was not seen)
    const at = (k) => {
      const x = v.at(k), j = Math.max(0, Math.min(m - 2, Math.floor(x))), u = Math.max(0, Math.min(1, x - j)), a = C[j], b = C[j + 1], one = u < 0.02 ? a : u > 0.98 ? b : null;
      if (x < -0.5 || x > m - 0.5) return null;
      const far = cam.depth(H[k]), solved = own && cam.spot(H[k]), pack = (hand, head, seen, conf, on) => ({ hand: solved ? hand.map((e, c) => e + own * (solved[c] - e)) : hand, head, far, w: seen ? 1 : 0.05, sig: seen ? 0.03 * (2 - conf) : 0.1, along: on ? 1 : 0.05 });
      if (one) {
        if (!one.hands || !Number.isFinite(one.head[0])) return null; const q = pack(one.hands, one.head, one.seen && !one.lost, one.conf, inPicture(v, one));
        // a picture that is the one before over again shows the club up to a frame late: it is off by as much as the club goes in one
        if (one.again) { const i = one === a ? j : j + 1, p = C[i - 1], r = C[i + 1], o = (c, z) => c.head[z] - c.hands[z]; q.sig = Math.hypot(q.sig, p?.hands && r?.hands ? Math.hypot(o(r, 0) - o(p, 0), o(r, 1) - o(p, 1)) / 2 / v.L : 0.3); }
        return q;
      }
      if (!a?.hands || !b?.hands) return null;
      // between two pictures of the second camera the club turns about the hands
      const A = [a.head[0] - a.hands[0], a.head[1] - a.hands[1]], B = [b.head[0] - b.hands[0], b.head[1] - b.hands[1]], ra = Math.hypot(...A), rb = Math.hypot(...B);
      let ta = Math.atan2(A[1], A[0]), tb = Math.atan2(B[1], B[0]); if (tb - ta > Math.PI) tb -= 2 * Math.PI; else if (ta - tb > Math.PI) tb += 2 * Math.PI;
      const h = a.hands.map((q, c) => q + (b.hands[c] - q) * u), r = ra + (rb - ra) * u, th = ta + (tb - ta) * u;
      return { ...pack(h, [h[0] + r * Math.cos(th), h[1] + r * Math.sin(th)], a.seen && b.seen && !a.lost && !b.lost && Math.abs(tb - ta) < 1, Math.min(a.conf, b.conf), inPicture(v, a) && inPicture(v, b)) };
    };
    return { cam, at, v };
  });
  const lead = obs[0], one = obs.length === 1, fo = lead.cam.view === 'fo';
  // the length from the marked picture, with the club held as it is at address
  let Lm = lead.v.L / lead.v.s; { const q = lead.at(kA); if (q) for (let it = 0; it < 25; it++) { const p = lead.cam.project(q.hand, d0, Lm, q.far), r = Math.hypot(p[0] - q.hand[0], p[1] - q.hand[1]); Lm *= Math.max(0.8, Math.min(1.25, lead.v.L / (r || 1))); } }
  // at the finish the club hangs behind the golfer: away from where the chest looks
  const behind = (k) => { const f = F[Math.round(Math.max(0, Math.min(n - 1, k)))], up = [0, 1, 2].map((c) => f[S.leadSh][c] + f[S.trailSh][c] - f[S.leadHip][c] - f[S.trailHip][c]), l = [0, 1, 2].map((c) => f[S.leadSh][c] - f[S.trailSh][c]), w = crs(up, l), fw = nrm([w[0], w[1], 0]); return nrm([-0.9 * fw[0], -0.9 * fw[1], -0.36]); };
  const K = { ...P }, keys = [[kA, d0]]; for (const [p, v] of Object.entries(WAY)) if (Number.isFinite(K[p])) keys.push([K[p], nrm(v)]);
  if (Number.isFinite(K.P7)) { keys.push([K.P7, d0]); if (!(K.P8 > K.P7)) keys.push([K.P7 + THROUGH / dt, WAY.P8]); } // (a clip that stops just after the ball: the club still goes through)
  if (Number.isFinite(K.P9) && Number.isFinite(K.P10)) { const w = K.P9 + 0.6 * (K.P10 - K.P9), b = behind((w + K.P10) / 2); keys.push([w, b], [K.P10, b]); }
  keys.sort((a, b) => a[0] - b[0]);
  // it rests as long as the head and the hands stay put
  const Q = Array.from({ length: n }, (_, k) => lead.at(k)), far = (k) => (Q[k] && Q[kA] ? Math.max(Math.hypot(Q[k].head[0] - Q[kA].head[0], Q[k].head[1] - Q[kA].head[1]), Math.hypot(Q[k].hand[0] - Q[kA].hand[0], Q[k].hand[1] - Q[kA].hand[1])) / lead.v.L : 9);
  let r0 = kA, r1 = kA; while (r0 > 0 && far(r0 - 1) < 0.05) r0--; while (r1 < n - 1 && far(r1 + 1) < 0.05) r1++;
  // (from behind it comes straight at the phone first and hardly moves in the picture: held as at address until it did, it then had to jump round. 9 of 24 real swings, 2 with this)
  if (go != null && go < r1) { r1 = Math.max(0, Math.floor(go)); r0 = Math.min(r0, r1); }
  // it sets off from rest and stops at the top, so it covers little ground just after the one and round the other: taken as even, the club
  // seems to point away from the target long before it does, and from behind that way fits the picture as well as the true one
  if (r1 < K.P2) keys[0][0] = r1;
  const pace = (i, u) => (i === 1 || keys[i - 1][0] === K.P4 ? u * u : keys[i][0] === K.P4 ? 1 - (1 - u) * (1 - u) : u);
  const guide = (k) => { if (k <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [ka, a] = keys[i - 1], [kb, b] = keys[i]; return slerp3(a, b, pace(i, (k - ka) / (kb - ka || 1))); } return keys[keys.length - 1][1]; };
  // face on, how near the lens is the hardest to tell: a club turns in a plane tilted toward the ball
  const tilt = one && fo ? [0.55 / Math.tan(el), 0.8 / Math.tan(el), 0.2] : null, axis = fo ? 1 : 0, pins = {};
  if (one) for (let k = r0; k <= r1; k++) pins[k] = [[axis, d0[axis], 0.1]];
  const hk = Object.entries(HINGE).map(([p, w]) => [p === 'P1' ? kA : K[p], w]).filter(([k]) => Number.isFinite(k)).sort((a, b) => a[0] - b[0]);
  const hinge = (k) => { let i = 1; while (i < hk.length - 1 && k > hk[i][0]) i++; const [ka, a] = hk[i - 1], [kb, b] = hk[i] || hk[i - 1]; return [nrm([0, 1, 2].map((c) => F[k][S.leadWr][c] - F[k][S.leadEl][c])), a + (b - a) * Math.max(0, Math.min(1, (k - ka) / (kb - ka || 1)))]; };
  const L0 = Math.sqrt(Lm * len), init = pickSides({ n, dt, cam: lead.cam, at: (k) => Q[k], Lm: L0, guide, still: [r0, r1], d0, tilt, hinge });
  let R = solveClubDirs({ t, init, guide, pins, tilt, obs, Lm, spec: len, sp: 0.7, lw: 10, rob: 30 });
  // It hits the ball, so at that moment the head is back where it lay at address. How far along the line it is then is known as well as the moment is; how
  // far out and how high a good deal better, since that is where it goes straight past. (On 39 real swings filmed with one phone it went by
  // the ball 8 to 10 cm off without this, and 4 to 7 with it. On made-up ones, where the truth is known, the numbers came out neither better nor worse.)
  if (hit && hit.x > r1 && hit.x < n - 1) {
    // (one moment against many pictures: the more of them there are a second, the more it has to weigh)
    const far = SPEED * hit.off * dt, near = 0.025 * Math.min(1, Math.sqrt(60 * dt)), k = Math.floor(hit.x), u = hit.x - k, h = H[k].map((v, c) => v + (H[k + 1][c] - v) * u);
    for (let it = 0; it < 3; it++) {
      const L = R.Lm, ball = H[kA].map((v, c) => v + L * R.d[kA][c]), at = (l) => ball.map((v, c) => [c, (v - h[c]) / l, Math.hypot(near, c ? (far * far) / (2 * ARC) : far) / l]).filter(([c]) => c || !one || fo); // (from behind, how far along the line it lay at address is a guess itself)
      R = solveClubDirs({ t, init: R.d, guide, pins, tilt, obs, hit: { x: hit.x, at }, Lm: L, spec: L, scales: [1], sp: 0.7, lw: 10, rob: 30 });
    }
  }
  return { d: R.d, hands: H, wrists: W0, Lm: R.Lm, held: palms ? HELD : 0, head: R.d.map((d, k) => [0, 1, 2].map((c) => H[k][c] + R.Lm * d[c])), conf: Array.from({ length: n }, (_, k) => { let c = 0; for (const o of obs) { const q = o.at(k); if (q && q.w === 1) c = Math.max(c, 1 - (q.sig / 0.03 - 1)); } return c; }) };
}

/**
 * The same club to look at: on the ground at address and never under it. What it is off by at address the ground is off by round the ball, all of
 * that low down and none of it above the hips. (For the eye only: the numbers were better read without it, on 75 made-up swings.)
 * @param heads from clubIn3D, @param kA frame of address
 */
export function onGround(heads, kA) {
  const { hands: H, Lm } = heads, at = (k, d) => H[k].map((v, c) => v + Lm * d[c]), ball = at(kA, heads.d[kA]), off = Math.max(-0.25, Math.min(0.25, SOLE - ball[2]));
  const d = heads.d.map((v, k) => {
    const p = at(k, v), u = Math.max(0, Math.min(1, (Math.hypot(...p.map((x, c) => x - ball[c])) - 0.8) / 1.2)), z = Math.max(SOLE, p[2] + off * (1 - u * u * (3 - 2 * u))), up = Math.max(-0.995, Math.min(0.995, (z - H[k][2]) / Lm)), l = Math.hypot(v[0], v[1]), w = Math.sqrt(1 - up * up);
    return Math.abs(z - p[2]) > 1e-4 && l > 1e-6 ? [(v[0] / l) * w, (v[1] / l) * w, up] : v;
  });
  return { ...heads, d, head: d.map((v, k) => at(k, v)) };
}
