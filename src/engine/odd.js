// The checker: looks over what was tracked for moves no golfer makes.
//
// A tracked point that is right goes its way: what lies in the middle of a short stretch can be told from what comes before and after it. Where it cannot, something jumped, or turned round and back.
// Each such stretch is flagged, and then asked: is this the golfer, or was it read wrong?
import { toFrame } from './steady.js';
import { LM } from './landmarks.js';

const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
/** the smooth way from p (going at v) to q (going at w) in time T, at u of it */
const way = (p, v, q, w, T, u) => { const u2 = u * u, u3 = u2 * u; return p.map((a, i) => (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * T * v[i] + (3 * u2 - 2 * u3) * q[i] + (u3 - u2) * T * w[i]); };

/**
 * What lies between two moments, told from what is on either side of them.
 * @param p [k][x, y(, z)] or null, a, b: the stretch left out, fs: frames a second, o: { back, reach: how long before and after it how fast it goes is taken from (s), r: the tightest turn it makes (same unit as p), pull: how hard it is ever
 *   started or stopped (that unit a second a second), w: [k] how far each is to be trusted (0 to 1), or null }
 * @returns { at: one place for each frame a..b, give: how far it may be out, in the unit of p } or null where one side is missing
 */
export function told(p, a, b, fs, { back = 0.012, r = Infinity, pull = 0, reach = 0.06, w = null } = {}) {
  const i = a - 1, j = b + 1, near = Math.max(1, Math.round(back * fs)), far = Math.max(near, Math.round(reach * fs)); if (!p[i] || !p[j]) return null;
  // where it was a moment before and after: the first one far enough away, and trusted if there is one
  const side = (k, s) => { let m = null; for (let n = near; n <= far; n++) { const q = k + s * n; if (!p[q]) continue; if (!w || w[q] >= 0.5) return q; m ??= q; } return m; }, i0 = side(i, -1), j0 = side(j, 1), T = (j - i) / fs, D = Math.max(i0 == null ? 0 : i - i0, j0 == null ? 0 : j0 - j) / fs;
  const chord = p[j].map((x, c) => (x - p[i][c]) / T), v = i0 == null ? chord : p[i].map((x, c) => ((x - p[i0][c]) / (i - i0)) * fs), u = j0 == null ? chord : p[j].map((x, c) => ((p[j0][c] - x) / (j0 - j)) * fs), at = [];
  const go = Math.max(Math.hypot(...v), Math.hypot(...u), Math.hypot(...chord));
  for (let k = a; k <= b; k++) at.push(way(p[i], v, p[j], u, T, (k - i) / (j - i)));
  // how far out this can be: how fast it goes is taken from a moment earlier and later, and it turns and speeds up meanwhile
  return { at, go, give: (T * (D + T / 4) * ((go * go) / r + pull)) / 8 };
}

/** The pictures that are the one before over again beside what was put right, U: those that are not, a..b: of U: each lies between its neighbours. set(k, before, after, u) */
const inBetween = (U, a, b, set) => { for (let i = Math.max(1, a); i <= Math.min(U.length - 1, b + 1); i++) for (let k = U[i - 1] + 1; k < U[i]; k++) set(k, U[i - 1], U[i], (k - U[i - 1]) / (U[i] - U[i - 1])); };

/**
 * The stretches that do not fit in with what is round them, the worst first.
 * @param p as for told, o: told's and { longest: seconds, least: what is never worth a word, far: how many times as far as it may be, w: how far each is to be trusted,
 *   blame(i, j, a, b, found, w): is the stretch a..b what is wrong, rather than what is beside it at i and j? }
 * @returns [{ a, b, off: how far the worst frame of it is from where it would be, give, times: off over what may be, go: how fast it goes there, at }]
 */
export function oddRuns(p, fs, o = {}) {
  const { longest = 0.1, least = 1, far = 1, blame = null } = o, M = Math.max(1, Math.round(longest * fs)), q = p.slice(), w = o.w?.slice() || null, out = [];
  // (most of it goes its way, which the straight line from before to after already tells)
  const plain = (a, b) => { const P = q[a - 1], Q = q[b + 1], R = q[a - 2] || P, S = q[b + 2] || Q; for (let k = a; k <= b; k++) { if (!q[k]) continue; const u = (k - a + 1) / (b - a + 2); let d = 0, v = 0; for (let c = 0; c < P.length; c++) { d += (q[k][c] - P[c] - u * (Q[c] - P[c])) ** 2; v += (P[c] - R[c]) ** 2 + (S[c] - Q[c]) ** 2; } if (Math.sqrt(d) + Math.sqrt(v) * (b - a + 2) * 0.25 > least * far) return false; } return true; };
  const look = (a, b) => {
    if (!q[a] || !q[b] || !q[a - 1] || !q[b + 1] || plain(a, b) || (blame && !blame(a - 1, b + 1, a, b, null, w))) return null; const t = told(q, a, b, fs, { ...o, w }), may = least + t.give; let off = 0, ends = Infinity;
    for (let k = a; k <= b; k++) { if (!q[k]) continue; const e = dist(q[k], t.at[k - a]); off = Math.max(off, e); if (k === a || k === b) ends = Math.min(ends, e); }
    // (both ends of it have to be out themselves, else it is a shorter one)
    const R = { a, b, off, give: t.give, times: off / may, go: t.go, at: t.at }; return off > far * may && ends > 0.4 * off && (!blame || blame(a - 1, b + 1, a, b, R, w)) ? R : null;
  };
  // (what changed round the last one is looked at again, the rest is kept)
  const all = new Map(), worth = (r) => r.times / (1 + (0.5 * (r.b - r.a)) / M), lengths = []; for (let m = 1; m <= M; m = Math.max(m + 1, Math.round(m * 1.3))) lengths.push(m);
  const scan = (from, to) => { for (const m of lengths) for (let a = Math.max(1, from - m); a <= Math.min(p.length - 1 - m, to); a++) { const r = look(a, a + m - 1), id = a * 1000 + m; if (r) all.set(id, r); else all.delete(id); } };
  scan(1, p.length); const wide = Math.ceil(0.1 * fs) + 2;
  while (out.length < 60 && all.size) {
    let best = null; for (const r of all.values()) if (!best || worth(r) > worth(best)) best = r;
    out.push(best); for (let k = best.a; k <= best.b; k++) { q[k] = best.at[k - best.a]; if (w) w[k] = 0; } scan(best.a - wide, best.b + wide);
  }
  return out;
}

// Is it the golfer, or was it read wrong? A head the finder is surest of is where the club is, however it moved: what is beside a stretch has to be that sure (sure), and surer than the stretch (by more), for the stretch
// to be what is wrong.
// Only where the club hardly moves (still, cm a second), or goes slowly (slow) and jumps faster than a club is swung back (jump), and that by a long way (never: times as far as it may), it is wrong however sure the finder
// was: at address it takes a shoe for the head now and then.
// r: how far a clubhead strays from the smooth way, as the tightest turn it makes (11,000 heads the finder is sure of, each left out and told from those round it: 98 in 100 lie nearer than that),
// least: what is not worth a word (cm). cand: what the finder has to have said of another place for the club to be put there, when that is where it goes by (move: cm at most).
// What is drawn where the finder named a head (named: how sure it was) is only moved to a place it is surer of (better: by how much), and else kept: with 30 pictures a second a club can do that between two of them. One
// that it was less sure of and that cannot be moved there is left out; only where it named next to nothing (better) is the club put where it goes by.
// Out of the picture, or at its edge, only which way the shaft goes shows (along: degrees), and the finder likes to take the place where the shaft leaves the picture for the head (edge: how near that is, in the golfer's height): how far out the head is
// is left as it is.
// give: how well the way has to be known for the club to be put on it where nothing was seen (cm), out: and outside the picture
const CLUB = { r: 70, least: 5, longest: 0.13, far: 1.2 }, RULE = { sure: 0.6, more: 0.2, never: 3, still: 150, slow: 600, jump: 2000, cand: 0.05, move: 12, give: 6, out: 20, named: 0.5, better: 0.2, edge: 0.05, along: 12 }, NEAR = 0.025;

/**
 * Goes over the club as it is drawn: what jumps, or turns round and back, is put right, or left out where it cannot be told. What the finder is sure of is the golfer's own swing and stays.
 * @param tr { club, clubDisp, cam, W, H }, said: whatItSaid (clublost.js), S: the golfer's height in the picture, fs: pictures a real second, cm: centimetres in a pixel
 * @returns [{ a, b, off: cm, times, did: 'moved' (to another place the finder named) | 'way' (to where it goes by) | 'out' (left out) | 'kept' (it may have been the golfer, or does not show) }]
 */
export function checkClub(tr, said, S, fs, cm, o = {}) {
  const c = { ...CLUB, ...RULE, ...o }, { club, clubDisp: D, W, H } = tr, U = []; if (!D) return []; for (let k = 0; k < club.length; k++) if (!k || !club[k]?.again) U.push(k); if (U.length < 5) return [];
  const f = (fs * U.length) / club.length, p = U.map((k) => (D[k]?.head && !club[k]?.lost && Number.isFinite(D[k].head[0]) ? D[k].head.map((x) => x * cm) : null));
  // how sure the finder was of a head right there
  const w = U.map((k, i) => { let v = 0; if (p[i]) for (const [x, y, s] of said[k]?.cand || []) if (s > v && Math.hypot(x - D[k].head[0], y - D[k].head[1]) < NEAR * S) v = s; return v; });
  const blame = (i, j, a, b, r, w) => { const lo = Math.min(w[i], w[j]); if (lo < c.sure) return false; let hi = 0; for (let k = a; k <= b; k++) hi = Math.max(hi, w[k]); if (lo >= hi + c.more) return true; return shoe(i, j, a, b, r, lo); };
  const shoe = (i, j, a, b, r, lo) => lo >= 0.9 && (!r || (r.times >= c.never && (r.go < c.still || (r.go < c.slow && Math.min(dist(p[i], p[a]), dist(p[b], p[j])) * f > c.jump))));
  const within = (k, q) => { const [x, y] = toFrame(tr.cam?.[k], ...q); return Math.min(x, y, W - x, H - y); }, angle = (o, a, b) => { const d = Math.atan2(a[1] - o[1], a[0] - o[0]) - Math.atan2(b[1] - o[1], b[0] - o[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI; };
  const flags = [];
  for (const run of oddRuns(p, f, { ...c, w, blame })) {
    const flag = { a: U[run.a], b: U[run.b], off: run.off, times: run.times, give: run.give, did: 'kept' }, never = shoe(run.a - 1, run.b + 1, run.a, run.b, run, Math.min(w[run.a - 1], w[run.b + 1])), did = (x) => { const o = ['kept', 'way', 'moved', 'out']; if (o.indexOf(x) > o.indexOf(flag.did)) flag.did = x; }; flags.push(flag);
    for (let i = run.a; i <= run.b; i++) {
      const k = U[i], want = run.at[i - run.a].map((x) => x / cm); if (!D[k]) continue; let best = null;
      for (const [x, y, s] of said[k]?.cand || []) { const d = Math.hypot(x - want[0], y - want[1]) * cm; if (s >= (never ? c.cand : w[i] + c.better) && d < Math.min(c.move, Math.max(c.least, run.give)) && (!best || d / s < best.s)) best = { q: [x, y], s: d / s }; }
      if (!best && !never && w[i] >= c.named) continue;
      const to = best?.q || want, h = D[k].hands; if (h && Math.max(within(k, D[k].head), within(k, to)) < c.edge * S && angle(h, D[k].head, to) < c.along) continue;
      const [x, y] = toFrame(tr.cam?.[k], ...want), at = best ? best.q : (never || w[i] < c.better) && run.give <= (x >= 0 && y >= 0 && x <= W && y <= H ? c.give : c.out) ? want : null;
      if (at) { D[k] = { ...D[k], head: at }; club[k].mended = true; delete club[k].lost; did(best ? 'moved' : 'way'); } else { club[k].lost = true; did('out'); }
    }
    if (flag.did !== 'kept') inBetween(U, run.a, run.b, (k, x, y, u) => { if (!D[k] || !D[x]?.head || !D[y]?.head) return; D[k] = { ...D[k], head: D[x].head.map((v, c) => v + u * (D[y].head[c] - v)) }; if (club[x]?.lost || club[y]?.lost) club[k].lost = true; else delete club[k].lost; });
  }
  return flags;
}

// How hard each part of a golfer is ever started or stopped (pull, cm a second a second) and how far off it has to be to be worth a word (least, cm)
const PARTS = [[[LM.nose, LM.lear, LM.rear], 4000, 3], [[LM.lsh, LM.rsh, LM.lhip, LM.rhip], 2000, 3], [[LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lknee, LM.rknee, LM.lank, LM.rank, LM.lheel, LM.rheel, LM.ltoe, LM.rtoe], 4000, 4]];
const LIMITS = Object.fromEntries(PARTS.flatMap(([js, pull, least]) => js.map((j) => [j, { pull, least }]))), BODY = { r: 25, longest: 0.13, far: 1.5, beside: 6, calm: 400, quick: 50 }, LIMBS = [[LM.lsh, LM.lel, LM.lwr], [LM.rsh, LM.rel, LM.rwr], [LM.lhip, LM.lknee, LM.lank], [LM.rhip, LM.rknee, LM.rank]];
const ARMS = [LM.lel, LM.rel, LM.lwr, LM.rwr], ANKLE = { [LM.lheel]: LM.lank, [LM.ltoe]: LM.lank, [LM.rheel]: LM.rank, [LM.rtoe]: LM.rank };

/**
 * Goes over the joints of a golfer, as drawn on a picture or in 3D: one that jumps and comes back within a moment is put where it goes by.
 *
 * Is it the golfer? In 3D the picture tells: a joint that goes its way in the picture and jumps in 3D was solved wrong. One that jumps in both is the golfer, or cannot be told from him, and stays. (1 January, 61 films of
 * 30 pictures a second made from slow motion: put right without asking the picture, more joints came out further from the slow motion than nearer. Asked, 9.8 cm off became 4.1.)
 * An arm can turn round between two pictures of an ordinary film: with fewer than `quick` a second it is left alone (in the same films 14 of 20 that were put right came out worse). And a heel that lifts by itself is the
 * golfer's: a heel or a toe is only put right where its ankle jumped too.
 * @param rows [k][i] = [x, y(, z), ...] or null, changed in place, js: which landmark each i is, cm: centimetres in a unit of rows, fs: pictures a real second, o: { dims: 2 or 3, same: [k] true where a picture is the one
 *   before over again, seen: (k, j) => where the picture has joint j, in cm along the axes `plane` of rows, or null }
 * @returns [{ j: landmark, a, b, off: cm, times }] what was put right
 */
export function checkBody(rows, js, cm, fs, { dims = 2, same = null, seen = null, plane = [0, 2], ...o } = {}) {
  const c = { ...BODY, ...o }, U = []; for (let k = 0; k < rows.length; k++) if (!k || !same?.[k]) U.push(k); if (U.length < 5) return []; const f = (fs * U.length) / rows.length, flags = [], bones = LIMBS.map((l) => l.map((j) => js.indexOf(j))).filter((l) => dims === 3 && !l.includes(-1));
  const long = (k, a, b) => dist(rows[k][a].slice(0, 3), rows[k][b].slice(0, 3)), len = bones.map(([a, b, e]) => rows.map((r, k) => (r?.[a] && r[b] && r[e] ? [long(k, a, b), long(k, b, e)] : null))), moved = new Set();
  js.forEach((j, i) => {
    const l = LIMITS[j]; if (!l || (f < c.quick && ARMS.includes(j))) return; const p = U.map((k) => { const q = rows[k]?.[i]; return q && Number.isFinite(q[0]) && Number.isFinite(q[1]) ? Array.from({ length: dims }, (_, x) => q[x] * cm) : null; }), eye = seen ? U.map((k) => seen(k, j)) : null;
    for (const x of oddRuns(p, f, { ...c, ...l })) {
      if (x.go > c.calm || (ANKLE[j] && js.includes(ANKLE[j]) && !flags.some((g) => g.j === ANKLE[j] && g.a <= U[x.b] && g.b >= U[x.a]))) continue;
      if (eye) {
        // what the picture shows of the jump stays, what it does not show goes
        const t = told(eye, x.a, x.b, f); if (!t) continue; let out = 0; const at = x.at.map((w, u) => { const e = eye[x.a + u], q = w.slice(), now = p[x.a + u]; if (!e) return q; plane.forEach((d, n) => { q[d] += e[n] - t.at[u][n]; }); if (now) out = Math.max(out, Math.hypot(...plane.map((d) => now[d] - q[d]))); return q; });
        if (out < c.beside) continue; x.at = at;
      }
      flags.push({ j, a: U[x.a], b: U[x.b], off: x.off, times: x.times, go: x.go });
      for (let u = x.a; u <= x.b; u++) { const k = U[u], q = rows[k]?.[i]; if (q) { rows[k][i] = q.map((v, d) => (d < dims ? x.at[u - x.a][d] / cm : v)); moved.add(k); } }
      inBetween(U, x.a, x.b, (k, y, z, u) => { const q = rows[k]?.[i], g = rows[y]?.[i], n = rows[z]?.[i]; if (q && g && n) { rows[k][i] = q.map((v, d) => (d < dims ? g[d] + u * (n[d] - g[d]) : v)); moved.add(k); } });
    }
  });
  // (arms and legs keep their bones as long as they were)
  for (const k of moved) bones.forEach(([a, b, e], n) => { const L = len[n][k]; if (!L) return; for (const [x, y, m] of [[a, b, L[0]], [b, e, L[1]]]) { const g = rows[k][x], h = rows[k][y], d = long(k, x, y); if (d > 0 && Math.abs(d - m) > 1e-9) rows[k][y] = h.map((v, i) => (i < 3 ? g[i] + ((v - g[i]) * m) / d : v)); } });
  return flags;
}

// How fast a measurement can turn round (degrees or inches a second a second) and what is not worth a word: a good way past what any of 175 real swings does, but for the ones that were read wrong.
// (and it has to be out of its way this many times over: in ordinary films made from slow motion what was put right at less came out worse more often than better)
const SERIES = { pelvisTurn: [6000, 5], torsoTurn: [8000, 5], torsoBend: [6000, 5], torsoSide: [6000, 5], leadArm: [20000, 8], leadKnee: [10000, 6], trailKnee: [10000, 6], lag: [60000, 10], ...Object.fromEntries(['pelvisSway', 'pelvisThrust', 'pelvisLift', 'torsoSway', 'torsoLift'].map((id) => [id, [1000, 0.8]])), headSway: [1500, 0.8], headLift: [1500, 0.8] }, PLAIN = 2.2;

/**
 * Goes over the measurements of a swing over time (live.js): one that shoots up or down and comes back faster than a body can is put where it goes by, in place.
 * @param m { id: number[] }, fs: pictures a real second, from, to: where the swing is  @returns [{ id, a, b, off, times }]
 */
export function checkSeries(m, fs, from, to) {
  const flags = [];
  for (const [id, [pull, least]] of Object.entries(SERIES)) {
    const s = m[id]; if (!s || !(fs > 0)) continue;
    const runs = oddRuns(Array.from(s, (v, k) => (k >= from && k <= to && Number.isFinite(v) ? [v] : null)), fs, { longest: BODY.longest, least, pull, far: PLAIN }); if (!runs.length) continue;
    const out = Array.from(s); for (const x of runs) { flags.push({ id, a: x.a, b: x.b, off: x.off, times: x.times }); for (let k = x.a; k <= x.b; k++) if (Number.isFinite(out[k])) out[k] = x.at[k - x.a][0]; } m[id] = out;
  }
  return flags;
}

const PART = { nose: 'the head', ear: 'the head', sh: 'a shoulder', el: 'an elbow', wr: 'a wrist', hip: 'the hips', knee: 'a knee', ank: 'a foot', heel: 'a foot', toe: 'a foot' };
const NAMES = Object.fromEntries(Object.entries(LM).map(([n, j]) => [j, PART[n] || PART[n.slice(1)] || 'the body']));
/** What the checker did, in a sentence or two for the golfer, or null. flags: of checkClub, checkBody and checkSeries, each with what: 'club' | 'body' | 'number' (label: what it is called) */
export function whatWasOdd(flags) {
  flags = (flags || []).filter((f) => f.did !== 'kept'); if (!flags.length) return null; const left = flags.filter((f) => f.did === 'out').length, club = flags.filter((f) => f.what === 'club').length - left, parts = [...new Set(flags.filter((f) => f.what === 'body').map((f) => NAMES[f.j]))], out = [];
  const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]), on = [...(club ? ['the club'] : []), ...parts];
  if (on.length) out.push(`The tracking of ${list(on)} jumped for a moment, faster than a golfer can move, and was put right.`);
  const numbers = [...new Set(flags.filter((f) => f.what === 'number').map((f) => f.label.toLowerCase()))]; if (numbers.length) out.push(`So did ${numbers.length > 1 ? 'these numbers' : 'this number'}: ${list(numbers)}.`.replace(/^So did (.*): (.*)\.$/, on.length ? 'So did $1: $2.' : 'For a moment $1 jumped, faster than a body can move, and was put right: $2.'));
  if (left) out.push(`The club jumped ${left === 1 ? 'once' : `${left} times`} where the video does not show where it is, and is left out there.`);
  return out.join(' ');
}
