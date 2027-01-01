// The club in every frame, found by looking at the pictures (clubnet.js), with nothing marked by the golfer.
//
// While the clip is read once for the body, a small grey copy of each picture is kept. Then, with the hands known through the whole
// swing and the scene without the golfer known from the clip itself, the network looks at the square round the hands in each frame and
// says where the clubhead, the end of the shaft and the top of the grip are. What it says of one frame can be wrong, or nothing when the
// club is out of sight: clubhead.js turns it into one swing of one club.
import { LOOK, jointsIn } from './joints.js';
import { cutter, lookAt, lookFor, peaks, together } from './clubnet.js';
import { bodyPx, steadyHands } from './hands.js';
import { beside as offBody, outline } from './clubhead.js';
import { leavesRest } from './atrest.js';
import { FROM_HEAD, rayOdds, SHAFT, shaftLine, shaftRays, LAID } from './shaftline.js';
import { cameraPath, relay, toSteady } from './steady.js';

const KEEP = 240; // how tall the golfer is in the pictures kept
const SURE = 0.9; // how sure of the clubhead one look has to be to be enough
const SLOW = 0.6; // golfer's heights a second: what moves no faster may be followed by what it looks like
const OFTEN = 4; // looks that name one and the same thing at 40 % or more, for it to be the clubhead though none was sure
const HELD = 0.95; // and how sure a place is at which it was seen just before, and which has not changed since
const AWAY = { ...SHAFT, side: [SHAFT.side[0], 0.12], sd: [SHAFT.sd[0], 0.06] }; // where the head is only known to be off the picture that way
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** the middle value of each pixel over some pictures: the scene without the golfer. 0 where none of them shows it */
function middle(P) {
  const n = P.length, o = new Uint8Array(P[0].length), v = new Uint8Array(n);
  for (let i = 0; i < o.length; i++) { let c = 0; for (let q = 0; q < n; q++) { const x = P[q][i]; if (!x) continue; let j = c++; while (j > 0 && v[j - 1] > x) { v[j] = v[j - 1]; j--; } v[j] = x; } o[i] = c ? v[c >> 1] : 0; }
  return o;
}

/**
 * Which pictures are the one before them over again: a film that was brought to another rate shows some of them twice (one in eight of the clips
 * people put online). The club then seems to stand still for a frame in the middle of the swing: in 3D it goes on (clubdirs.js).
 * (What the network finds in them is as good as elsewhere: showing it the pictures round the pair in place of the same one again made it no better.)
 * Where the light flickers every new picture differs from the last one all over, and two in the same light look like one picture though the club went on: so not where some place in it is quite another.
 * @param G greys, one array a frame, w: how wide  @returns per frame true or false
 */
export function shownAgain(G, w = 0) {
  const T = 8, h = w ? Math.floor((G[0]?.length || 0) / w) : 0, there = (k) => k > 0 && k < G.length;
  const place = (k) => { if (!there(k)) return 0; const a = G[k - 1], b = G[k]; let v = 0; for (let y = 0; y + T <= h; y += T) for (let x = 0; x + T <= w; x += T) { let e = 0; for (let j = 0; j < T; j += 2) for (let i = 0; i < T; i += 2) { const o = (y + j) * w + x + i, d = a[o] - b[o]; e += d < 0 ? -d : d; } if (e > v) v = e; } return (4 * v) / (T * T); }; // the place that changed most, in greys
  const light = (k) => { if (!there(k)) return 0; const a = G[k - 1], b = G[k]; let d = 0, c = 0; for (let i = 0; i < a.length; i += 31, c++) d += a[i] - b[i]; return Math.abs(d / c); };
  const same = (k) => {
    if (!h) return true; const v = place(k), by = (f) => Math.min(Math.max(f(k - 1), f(k - 2), f(k - 3)), Math.max(f(k + 1), f(k + 2), f(k + 3))); if (v <= 3) return true;
    return v < 0.8 * by(place) && !(v > 9 && by(light) > 3);
  };
  const n = G.length, m = new Float32Array(n); // how much of the picture is another than in the one before
  for (let k = 1; k < n; k++) { const a = G[k - 1], b = G[k]; let c = 0; for (let i = 0; i < a.length; i += 3) { const d = a[i] - b[i]; if (d > 8 || d < -8) c++; } m[k] = (3 * c) / a.length; }
  const most = (a, b) => { let v = 0; for (let k = Math.max(1, a); k <= Math.min(n - 1, b); k++) if (m[k] > v) v = m[k]; return v; };
  // (in the last pictures of a film only what came before tells, in the first ones only what comes after)
  return Array.from(m, (v, k) => { if (!k) return false; const round = k + 3 >= n ? most(k - 5, k - 1) : k < 4 ? most(k + 1, k + 5) : Math.min(most(k - 3, k - 1), most(k + 1, k + 3)); return round > 0.004 && v < 0.05 * round && same(k); });
}

export class ClubEye {
  /** W, H: the picture the body is read from; S: the golfer's height in it; box: [x0, y0, x1, y1] of it to keep (all when not given) */
  constructor({ W, H, S, box = null }) {
    const z = Math.min(1, KEEP / S); this.w2 = 2 * Math.round(W * z); this.h2 = 2 * Math.round(H * z); if (z === 1) { this.w2 = W; this.h2 = H; this.one = true; }
    const w = this.one ? W : this.w2 >> 1, h = this.one ? H : this.h2 >> 1; this.q = W / w; // pixels of the body's picture in one of these
    const b = box ? box.map((v) => v / this.q) : [0, 0, w, h]; this.x0 = Math.max(0, Math.floor(b[0])); this.y0 = Math.max(0, Math.floor(b[1])); this.w = Math.min(w, Math.ceil(b[2])) - this.x0; this.h = Math.min(h, Math.ceil(b[3])) - this.y0;
    this.G = []; this.S = S; this.W = W; this.H = H;
  }

  /** the next frame, grey, w2 x h2: kept at half that size */
  keep(g) {
    const { w, h, x0, y0, w2 } = this, o = new Uint8Array(w * h);
    // (0 is kept for what a picture does not show)
    if (this.one) for (let y = 0; y < h; y++) for (let x = 0, i = (y + y0) * w2 + x0, j = y * w; x < w; x++) o[j++] = Math.max(1, g[i++] + 0.5);
    else for (let y = 0; y < h; y++) for (let x = 0, i = 2 * ((y + y0) * w2 + x0), j = y * w; x < w; x++, i += 2, j++) o[j] = Math.max(1, (g[i] + g[i + 1] + g[i + w2] + g[i + w2 + 1]) / 4 + 0.5);
    this.G.push(o);
  }

  /**
   * A phone held in the hand: every picture is laid over that of frame k0, and from here on it is as if it had stood on a tripod.
   * @param lm: the golfer's points per frame, in the body's picture, until: the frame up to which the feet stand still
   * @returns per frame where a place of the steady picture lies in the one filmed (steady.js, in the body's picture), or null when the phone stood still
   */
  async steady(lm, fs, k0, { until = Infinity, pause = null } = {}) {
    const { q, w, h } = this, ox = this.x0 + 0.5, oy = this.y0 + 0.5, S = this.S / q, f = lm.map((f) => f && f.map((p) => [p[0] / q - ox, p[1] / q - oy])), cam = await cameraPath(this.G, w, h, f, S, k0, fs, { until, pause }); if (!cam) return null;
    const X = [], Y = []; f.forEach((f, k) => { if (f) for (const j of [15, 16]) { const p = toSteady(cam[k], ...f[j]); X.push(p[0]); Y.push(p[1]); } }); X.sort((a, b) => a - b); Y.sort((a, b) => a - b); const at = (v, u) => v[Math.round(u * (v.length - 1))], r = 0.95 * S;
    this.twice = shownAgain(this.G, w); const N = await relay(this.G, w, h, cam, [at(X, 0.02) - r, at(Y, 0.02) - r, at(X, 0.98) + r, at(Y, 0.98) + r], pause); this.G = N.G; this.w = N.w; this.h = N.h; this.x0 += N.x0; this.y0 += N.y0;
    return cam.map((M) => ({ a: M.a, b: M.b, x: q * (M.x + ox - M.a * ox + M.b * oy), y: q * (M.y + oy - M.b * ox - M.a * oy) }));
  }

  /**
   * Looks at the club in every frame.
   * @param net clubnet.js, lm: the body's points per frame (or null) in the body's picture, fs: frames a real second
   * @returns per frame null, or { hands, skip } where it was not looked at, or { hands, eye: true, cand: the likeliest places of the head, butt, hosel: of the top
   *   of the grip and the end of the shaft, { x, y, p } each, out: how sure it is of a head off the picture, by direction, seen, toward }, in pixels of the body's picture
   */
  async look(net, lm, fs, { arms = null, onProgress = null, signal = null, pause = null } = {}) {
    const n = this.G.length, S = bodyPx(lm) || this.S, H = steadyHands(lm, fs, { S, arms }).map((s) => s && s.p), E = new Array(n).fill(null); this.hands = H; this.S = S; this.grip = null; if (!n) return E;
    const every = Math.max(1, Math.round(fs / 60)), see = (k, c) => this.see(net, k, c, fs); this.scene = this.L = null;
    const there = (k, c) => !!lm[k] && offBody(outline(lm[k], S), c.x, c.y) > 0.02 && this.shows(k, c, 0.03 * S) && this.differs(k, c) >= 30;
    for (let k = 0; k < n; k++) {
      const c = H[k]; if (!c) continue;
      // slow motion: sixty looks a second at the swing back and the finish, the downswing gets them all
      if (every > 1 && k % every) { const a = H[k - 1] || c, b = H[k + 1] || c; if ((dist(a, b) / S) * (fs / 2) < 1.6) { E[k] = { hands: c, skip: true, cand: [] }; continue; } }
      E[k] = see(k, c);
      if (k % 4 === 3) { onProgress?.((k + 1) / n); if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); if (pause) await pause(); }
    }
    dropScenery(E, H, S, there);
    // (and slow motion again: where the club went a long way between two of those looks, or was not found, the pictures between them. What is seen no better there than round it says nothing new)
    if (every > 1) { let m = 0; for (const [k, p] of passedOver(E, H, S, fs)) { const e = see(k, H[k]); if ((e.cand[0]?.p ?? 0) > p) E[k] = e; if (++m % 4 === 0) { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); if (pause) await pause(); } } if (m) dropScenery(E, H, S, there); }
    // the hands once more, now that the club's own end is known; where they were somewhere else altogether, one more look round the right place
    let g = handsOnClub(lm, E, H, fs, S, arms), again = 0;
    for (let k = 0; k < n; k++) if (E[k]?.eye && g.H[k] && dist(g.H[k], E[k].hands) > 0.16 * S) { E[k] = see(k, g.H[k]); if (++again % 4 === 0 && pause) await pause(); }
    if (again) { dropScenery(E, H, S, there); g = handsOnClub(lm, E, H, fs, S, arms); }
    const twice = this.twice || shownAgain(this.G, this.w); for (let k = 0; k < n; k++) if (E[k]) { if (g.H[k]) E[k].hands = g.H[k]; if (twice[k]) E[k].again = true; }
    fromTheFirst(E, twice);
    this.stillThere(E, fs, there);
    // (where the golfer is, and whether there is anything at the places it was not sure of: clubhead.js credible)
    for (let k = 0; k < n; k++) if (E[k]?.eye) { E[k].body = lm[k] ? outline(lm[k], S) : null; for (const c of E[k].cand) if (c.p < SURE) c.bare = this.differs(k, c); }
    // (and whether anything lies there that did not while the club was up in the air: the ball does, and a mark in the grass)
    const up = this.lawn(lm, g.H, fs); if (up) for (let k = up.to; k < n; k++) if (E[k]?.eye) for (const c of E[k].cand) if (c.p < 0.97) c.news = this.differs(k, c, up.plate);
    for (let k = 0; k < n; k++) if (E[k]?.eye) { E[k].shaft = this.shaft(k, E[k], lm[k]); if (k % 16 === 15 && pause) await pause(); }
    this.atRest(E, g, fs);
    // hands that lie beside the shaft one sees are put on it, and what was looked for from there is looked for again
    const on = handsOnShaft(g.H, E, S, fs); for (let k = 0; k < n; k++) if (on[k]) { g.H[k] = on[k]; g.M[k] = [[...on[k], 0.99]]; if (E[k]) { E[k].hands = on[k]; if (E[k].eye) E[k].shaft = this.shaft(k, E[k], lm[k]); } }
    // (led: how surely a shaft leaves the place towards the hands, as it does a clubhead and not a ball or a piece of turf)
    for (let k = 0; k < n; k++) if (E[k]?.eye) { E[k].rays = this.rays(k, E[k], lm[k]); for (const c of E[k].cand) if (c.p > 0.05 && c.p < 0.96) c.led = this.fromHead(k, [c.x, c.y], E[k].hands, lm[k])?.p || 0; if (k % 16 === 15 && pause) await pause(); }
    // what turns out to be another golfer's club, or the shadow of this one: it is as good as not named, and the shaft may be looked for there
    const line = (k) => this.rays(k, E[k], lm[k], true);
    if (notOurs(E, line, S, fs) + itsShadow(E, S, fs) + notYet(E, S, fs)) for (let k = 0; k < n; k++) if (E[k]?.cand.some((c) => c.other)) { E[k].rays ||= line(k); for (const c of E[k].cand) if (c.other) c.p *= 0.02; E[k].cand.sort((a, b) => b.p - a.p); }
    this.hands = g.H; this.grip = g.M; return E;
  }

  /** the scene without the golfer */
  ground() { const { G } = this, n = G.length, m = Math.min(n, 21); return (this.scene ||= middle(Array.from({ length: m }, (_, i) => G[Math.floor(((i + 0.5) * n) / m)]))); }

  /** the scene while the hands are high for the first time, with the club well off the ground: { plate, to: the frame they are down again }, or null */
  lawn(lm, H, fs) {
    const y = (f, a, b) => (f[a][1] + f[b][1]) / 2, high = lm.map((f, k) => (f && H[k] ? (y(f, 23, 24) - H[k][1]) / Math.max(1, y(f, 23, 24) - y(f, 11, 12)) : 0)), m = Math.max(2, Math.round(0.1 * fs));
    const a = high.findIndex((v, k) => v > 0.6 && high.slice(k, k + m).every((v) => v > 0.5)); if (a < 0) return null; let b = a; while (b < high.length && high[b] > 0.5) b++;
    const N = Math.min(11, b - a); return { plate: middle(Array.from({ length: N }, (_, i) => this.G[a + Math.floor(((i + 0.5) * (b - a)) / N)])), to: b };
  }

  /**
   * Follows a small thing from where it was surely seen, from picture to picture, as long as it looks the same and is not what the scene shows there anyway. The networks go by what moves: in a finish
   * held still they lose the hands and the clubhead in the very picture in which those come to rest. (31 December, clubheads of 5 real films followed from one sure sight to others up to a second and a
   * half away: 820 of 820 within 3.5 cm)
   * @param k0, p: the frame and the place there, in the body's picture, ks: the frames to go through, in order, fs: frames a real second, r: how much round it, in golfer's heights, blink: for how long
   *   it may be blurred and then be there again, in seconds, like, still: how unlike it may be next to how unlike the scene is, on its way and while it does not move
   * @returns the places [x, y] in ks, as far as it can be followed
   */
  follow(k0, p, ks, fs, { r = 0.035, like = 0.35, still = 0.5, least = 5, blink = 0.1 } = {}) {
    const { G, w, h, q, x0, y0 } = this, B = this.ground(), s = this.S / q, R = Math.max(3, Math.round(r * s)), m = 2 * R + 1, X0 = Math.round(p[0] / q - x0 - 0.5), Y0 = Math.round(p[1] / q - y0 - 0.5), out = [];
    const patch = (g, X, Y, o) => { for (let y = 0, i = 0; y < m; y++) for (let x = 0; x < m; x++, i++) { const a = X + x - R, b = Y + y - R; o[i] = a < 0 || b < 0 || a >= w || b >= h ? 0 : g[b * w + a]; } return o; };
    // how unlike two of them are, in greys, one pixel counting for 60 at the most; stops as soon as it is more than what is still of use
    const unlike = (T, g, X, Y, most) => { let c = 0, d = 0; const all = most * m * m; for (let y = 0, i = 0; y < m; y++) { const b = Y + y - R; if (b < 0 || b >= h) { i += m; continue; } for (let x = 0; x < m; x++, i++) { const a = X + x - R; if (a < 0 || a >= w || !T[i]) continue; const v = g[b * w + a]; if (!v) continue; const e = v > T[i] ? v - T[i] : T[i] - v; c++; d += e < 60 ? e : 60; } if (d > all) return Infinity; } return c > 0.6 * m * m ? d / c : Infinity; };
    let X = X0, Y = Y0, T = patch(G[k0], X, Y, new Uint8Array(m * m)), last = k0, gone = [];
    for (const k of ks) {
      const reach = Math.max(2, Math.round((0.9 * s * Math.abs(k - last)) / fs)); let best = Infinity, ax = X, ay = Y;
      for (let e = 0; e <= reach; e++) for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx += Math.abs(dy) === e ? 1 : 2 * e || 1) { const z = 0.15 * Math.hypot(dx, dy); if (z >= best) continue; const d = unlike(T, G[k], X + dx, Y + dy, best - z) + z; if (d < best) { best = d; ax = X + dx; ay = Y + dy; } }
      const other = unlike(T, B, ax, ay, 60); if (!(other >= least && best < (Math.abs(ax - X) + Math.abs(ay - Y) < 2 ? still : like) * other)) { if (Math.abs(k - last) >= blink * fs) break; gone.push(k); continue; }
      for (const g of gone) { const u = (g - last) / (k - last); out.push([p[0] + (X + (ax - X) * u - X0) * q, p[1] + (Y + (ay - Y) * u - Y0) * q]); }
      gone = []; X = ax; Y = ay; last = k; patch(G[k], X, Y, T); out.push([p[0] + (X - X0) * q, p[1] + (Y - Y0) * q]);
    }
    return out;
  }

  /**
   * The clubhead where it was surely seen just before or after and nothing has changed since: named there again, as surely as that is right. And what was never sure, but was named OFTEN times or more in one
   * thing that can be followed from the one to the next for a third of a second, is there beside the golfer, well away from the hands, and is no part of the scene, while nothing else was surely the
   * head: a club held over the shoulder. (31 December, 40 such chains looked at: where nothing named the place any more, or named another, it was turf, a shadow or a spectator)
   * @param there(k, c): whether a place in frame k shows what the scene without the golfer does not, and is not on the golfer
   */
  stillThere(E, fs, there) {
    const { S } = this, looks = E.map((e, k) => (e?.eye ? k : -1)).filter((k) => k >= 0), P = new Map(), at = (k, p) => E[k].cand.find((c) => dist([c.x, c.y], p) < 0.03 * S), sure = (k) => E[k].cand[0]?.p >= SURE; let m = 0;
    // (followed from look i on, and on again from where it is named the next time, if that is soon and there: straight on in between)
    const from = (i, st, a) => {
      const ks = [], F = []; for (let j = i + st; j >= 0 && j < looks.length && !(E[looks[j]].cand[0]?.p >= HELD); j += st) ks.push(looks[j]); let k0 = looks[i], p0 = [a.x, a.y];
      while (F.length < ks.length) {
        F.push(...this.follow(k0, p0, ks.slice(F.length), fs)); const e = F.length, k1 = e ? ks[e - 1] : looks[i], p1 = e ? F[e - 1] : p0; let z = e, c = null;
        for (; z < ks.length && Math.abs(ks[z] - k1) <= 0.3 * fs && !c; z++) c = E[ks[z]].cand.find((c) => c.p >= 0.15 && dist([c.x, c.y], p1) < 0.05 * S && there(ks[z], c)); if (!c) break;
        k0 = ks[z - 1]; p0 = [c.x, c.y]; for (let u = e; u < z; u++) { const w = (ks[u] - k1) / (k0 - k1); F.push([p1[0] + (p0[0] - p1[0]) * w, p1[1] + (p0[1] - p1[1]) * w]); }
      }
      // as far as it was named there now and then, and on from there for as long again; but not where something else is
      const on = F.findIndex((p, j) => dist(p, E[ks[j]].hands) < 0.07 * S); if (on >= 0) F.length = on; // (what lies on the hands is the glove)
      let e = F.length - 1; while (e >= 0 && !(at(ks[e], F[e])?.p >= 0.15)) e--; if (e < 0) return { ks, F: [] }; const T = Math.abs(ks[e] - looks[i]), k1 = ks[e];
      while (e + 1 < F.length && Math.abs(ks[e + 1] - k1) <= T && !E[ks[e + 1]].cand.some((c) => c.p >= 0.45 && dist([c.x, c.y], F[e + 1]) > 0.05 * S)) e++; return { ks, F: F.slice(0, e + 1) };
    };
    const put = (ks, F) => F.forEach((p, j) => { const k = ks[j], was = P.get(k); if (!was || j < was.j) P.set(k, { p, j }); });
    // (one that has hardly moved for a moment on the other side: what a club that flies by was in front of looks like the club to this too, and so does the turf it throws up)
    const calm = (i, st) => { const k0 = looks[i], a = E[k0].cand[0]; let far = 0; for (let j = i + st, k; (k = looks[j]) !== undefined && Math.abs(k - k0) <= Math.max(1, 0.07 * fs); j += st) if (sure(k)) { const t = Math.abs(k - k0) / fs, c = E[k].cand[0]; if (dist([c.x, c.y], [a.x, a.y]) > (SLOW * t + 0.01) * S) return false; far = t; } return far >= 0.03; };
    for (const st of [1, -1]) for (let i = 0; i < looks.length; i++) { const a = E[looks[i]].cand[0]; if (sure(looks[i]) && looks[i + st] !== undefined && !sure(looks[i + st]) && calm(i, -st)) { const { ks, F } = from(i, st, a); put(ks, F); } }
    const done = new Set(); for (const i of looks.map((k, i) => i).filter((i) => !sure(looks[i]) && !P.has(looks[i]) && E[looks[i]].cand[0]?.p >= 0.6).sort((a, b) => E[looks[b]].cand[0].p - E[looks[a]].cand[0].p)) {
      const k0 = looks[i], a = E[k0].cand[0]; if (done.has(k0) || !there(k0, a)) continue; const W = [1, -1].map((st) => from(i, st, a)), all = [[k0, [a.x, a.y]], ...W.flatMap(({ ks, F }) => F.map((p, j) => [ks[j], p]))]; for (const [k, p] of all) if (at(k, p)) done.add(k);
      const K = all.map(([k]) => k), far = all.filter(([k, p]) => dist(p, E[k].hands) > 0.15 * S).length > 0.7 * all.length;
      if (far && a.p >= 0.75 && Math.max(...K) - Math.min(...K) >= 0.3 * fs && all.filter(([k, p]) => at(k, p)?.p >= 0.4).length >= OFTEN) { P.set(k0, { p: [a.x, a.y], j: 0 }); for (const { ks, F } of W) put(ks, F); }
    }
    for (const [k, { p }] of P) { const c = E[k].cand, z = at(k, p), o = z || { x: p[0], y: p[1], p: 0 }; for (const q of c) if (q !== o) q.p *= 0.05; o.p = HELD; o.held = true; if (!z) c.push(o); c.sort((a, b) => b.p - a.p); m++; }
    return m;
  }

  /** whether frame k shows a place, and what is r to every side of it */
  shows(k, c, r) { const { G, w, h, q, x0, y0 } = this; return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => { const x = Math.floor((c.x + a) / q - x0), y = Math.floor((c.y + b) / q - y0); return x >= 0 && y >= 0 && x < w && y < h && G[k][y * w + x] > 0; }); }

  /** how much frame k shows something else at a place than the scene without the golfer (or the one given), in greys (of 255), give or take three pixels of a phone that shakes; NaN where the scene is not known */
  differs(k, c, s = this.ground()) {
    const { G, w, h, q, x0, y0 } = this, g = G[k], cx = Math.round(c.x / q - x0 - 0.5), cy = Math.round(c.y / q - y0 - 0.5), r = Math.max(3, Math.round((0.022 * this.S) / q) + 1), H = new Uint16Array(256); let least = NaN;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      H.fill(0); let m = 0;
      for (let y = Math.max(0, cy - r, -dy); y <= Math.min(h - 1, cy + r, h - 1 - dy); y++) for (let x = Math.max(0, cx - r, -dx); x <= Math.min(w - 1, cx + r, w - 1 - dx); x++) { const a = g[y * w + x], b = s[(y + dy) * w + x + dx]; if (a && b) { H[a > b ? a - b : b - a]++; m++; } }
      if (m < 0.5 * (2 * r + 1) ** 2) continue; let v = 0, sum = H[0]; while (sum < 0.8 * m) sum += H[++v]; if (!(v >= least)) least = v; // (four in five of the pixels are within this)
    }
    return least;
  }

  /** how light each place of picture k is: the means of squares of 16 pixels, 0 where it shows nothing */
  light(k) {
    const { G, w, h } = this, L = (this.L ||= []); if (L[k]) return L[k];
    const g = G[k], bw = Math.ceil(w / 16), n = bw * Math.ceil(h / 16), s = new Float32Array(n), m = new Uint16Array(n); for (let y = 1; y < h; y += 3) for (let x = 1; x < w; x += 3) { const v = g[y * w + x], b = (y >> 4) * bw + (x >> 4); if (v) { s[b] += v; m[b]++; } }
    return (L[k] = s.map((v, b) => (m[b] > 12 ? v / m[b] : 0)));
  }

  /**
   * The picture d frames on from k, or the nearest to that one in the same light as k. Lamps go on and off a hundred times a second: in slow motion every other picture
   * is a tenth darker, or lighter by one lamp and darker by another, and all of that would look like something that moves. In the same light the middle one of the places
   * is within 1 % (99 in 100 pairs of the real clips within 2), in another 5 to 10 % off. (By the light alone, not by which picture looks most like k: that is the one in
   * which the least has moved, or k over again in a film that shows its pictures twice.)
   */
  beside(k, d) {
    const { G } = this, n = G.length, j = Math.max(0, Math.min(n - 1, k + d)), way = Math.sign(d); if (Math.abs(d) < 3) return G[j];
    const A = this.light(k), off = (i) => { const B = this.light(i), v = []; for (let b = 0; b < A.length; b++) if (A[b] && B[b]) v.push(Math.abs(A[b] - B[b]) / (A[b] + 8)); return v.length ? v.sort((x, y) => x - y)[v.length >> 1] : 0; }, far = off(j); if (far < 0.03) return G[j];
    for (const e of [1, -1, 2, -2]) { const i = j + way * e; if (i >= 0 && i < n && off(i) < far / 3) return G[i]; } return G[j];
  }

  /** one look: frame k, the square round c */
  see(net, k, c, fs) {
    const { G, w, h, q } = this, d = Math.max(1, Math.round(fs / 45));
    this.ground(); this.cut ||= cutter(w, h, net.n);
    const P = [G[k], this.beside(k, -d), this.beside(k, d), this.scene], one = (o, N = net) => lookFor(N, this.cut, P, c[0] / q - this.x0, c[1] / q - this.y0, this.S / q, o), L = one(), e = this.evidence(L, c, k);
    // not sure: two more looks from nearer by, where a head that hangs close to the hands or the body is twice as plain, and two of the second finder's; what they agree on
    if (e.cand[0]?.p >= SURE) return e; const two = net.second, near = (N) => [one({ flip: true, zoom: 0.87 }, N), one({ zoom: 0.75 }, N)];
    return this.evidence(together([L, ...near(net), ...(two ? near(two) : [])]), c, k);
  }

  /** the shaft in frame k as it is seen beside its head, on the way to the hands: { from, u, to, q, p: how sure it is one }, or null. f: the golfer there */
  fromHead(k, head, hands, f = null) {
    const { G, w, h, q, x0, y0, S } = this, l = dist(head, hands) || 1, up = (p) => [(p[0] + 0.5 + x0) * q, (p[1] + 0.5 + y0) * q];
    return shaftRays(G[k], this.ground(), w, h, [head[0] / q - x0 - 0.5, head[1] / q - y0 - 0.5], S / q, FROM_HEAD, [0, 1].map((i) => (hands[i] - head[i]) / l)).map((r) => ({ from: up(r.from), u: r.u, to: r.to * q, q: r.q })).map((r) => ({ ...r, p: rayOdds(r, f, S) })).sort((a, b) => b.p - a.p)[0] || null;
  }

  /** the line of the shaft in frame k for each of the likeliest places of the head (shaftline.js): { head, grip, neck, q } each, in the body's picture (beside: seen beside the head only). f: the golfer there */
  shaft(k, e, f = null) {
    const { G, w, h, q, x0, y0 } = this, to = (p) => [p[0] / q - x0 - 0.5, p[1] / q - y0 - 0.5], up = (p) => [(p[0] + 0.5 + x0) * q, (p[1] + 0.5 + y0) * q], S = this.S, b = e.butt[0], o = e.hosel[0], out = [];
    for (const c of e.cand.slice(0, 2)) {
      if (!(c.p > 0.15)) continue; const head = [c.x, c.y], l = dist(head, e.hands) || 1, palm = [0, 1].map((i) => e.hands[i] - ((head[i] - e.hands[i]) / l) * 0.04 * S), off = b?.p > 0.25 ? dist([b.x, b.y], e.hands) : S, neck = o?.p > 0.3 && dist([o.x, o.y], head) < 0.14 * S ? [o.x, o.y] : head;
      // (from the end of the grip and, where that was seen well away from the hands, from the hands too: the line that more of the shaft lies on. The top of a cap was taken for the grip, r024)
      const fit = (end) => { const s = shaftLine(G[k], this.ground(), w, h, to(end), to(neck), S / q); return s && { ...s, much: s.q * dist(s.from, s.to) }; }, two = off < 0.2 * S ? [fit([b.x, b.y]), off > 0.08 * S ? fit(palm) : null] : [fit(palm)], s = two[1]?.much > (two[0]?.much || 0) ? two[1] : two[0]; if (s) { out.push({ head, grip: up(s.from), neck: up(s.to), q: s.q, ...(s.bow ? { bow: s.bow * q } : null) }); continue; }
      // the hands are hidden, or are not where they were thought to be: the shaft beside its head, if that is the head (a line of writing on the picture is as straight)
      const r = c.p >= SURE && l > 0.15 * S ? this.fromHead(k, head, e.hands, f) : null;
      if (r?.p >= SURE) { const t = (e.hands[0] - r.from[0]) * r.u[0] + (e.hands[1] - r.from[1]) * r.u[1]; out.push({ head, grip: [r.from[0] + r.u[0] * t, r.from[1] + r.u[1] * t], neck: r.from, q: Math.min(1, r.q), beside: true }); }
    }
    // a head off the picture: the shaft still shows which way it is, better than ten degrees at a time
    if (e.out) {
      let i = 0; for (let j = 1; j < 36; j++) if (e.out[j] > e.out[i]) i = j; const n = e.out, l = n[(i + 35) % 36], r = n[(i + 1) % 36], all = l + n[i] + r; if (all > 0.15) {
        const a = ((i + 0.5 + (r - l) / all) * Math.PI) / 18, u = [Math.cos(a), Math.sin(a)], end = b?.p > 0.25 && dist([b.x, b.y], e.hands) < 0.2 * S ? [b.x, b.y] : [0, 1].map((c) => e.hands[c] - u[c] * 0.04 * S), s = shaftLine(G[k], this.ground(), w, h, to(end), to([0, 1].map((c) => e.hands[c] + u[c] * 0.5 * S)), S / q, AWAY);
        if (s) out.push({ out: true, grip: up(s.from), neck: up(s.to), q: s.q });
      }
    }
    return out;
  }

  /**
   * The club held still, as in the finish: its shaft lies where it lay a moment ago, and too faint a line in any one picture is a clear one in twenty. Where the head stands still in plain sight and no shaft
   * was found in most of those pictures, the lines that leave the head towards the hands are added up over all of them. Hands read well beside that line hold the club there, as far from the head as in the
   * pictures where they were on it (1 January, r145: a finish in front of a crowd, the arms were read in the golfer's back for a second, and the club with them).
   * @param g { H: the hands per frame, M: what the club says of them }, both put right here, as are the looks' lines (shaft)
   */
  atRest(E, g, fs) {
    const { G, w, h, q, x0, y0, S } = this, H = g.H, looks = E.map((e, k) => (e?.eye && H[k] ? k : -1)).filter((k) => k >= 0), at = (k) => { const c = E[k].cand[0]; return c?.p >= SURE && !c.other ? [c.x, c.y] : null; }; let moved = 0;
    for (let i = 0, j; i < looks.length; i = j + 1) {
      j = i; const a = at(looks[i]); if (!a) continue; while (j + 1 < looks.length && at(looks[j + 1]) && dist(at(looks[j + 1]), at(looks[j])) < 0.015 * S && dist(at(looks[j + 1]), a) < 0.1 * S) j++;
      const T = looks.slice(i, j + 1); if (T[T.length - 1] - T[0] < 0.25 * fs || T.length < 6 || T.filter((k) => E[k].shaft?.length).length > 0.5 * T.length) continue;
      const some = T.filter((_, m) => m % Math.ceil(T.length / 16) === 0), mean = (v) => v.reduce((x, y) => x + y, 0) / v.length, to = [0, 1].map((c) => mean(T.map((k) => H[k][c] - at(k)[c]))), l = Math.hypot(...to); if (!(l > 0.1 * S)) continue;
      const R = some.map((k) => shaftRays(G[k], this.ground(), w, h, [at(k)[0] / q - x0 - 0.5, at(k)[1] / q - y0 - 0.5], S / q, { ...FROM_HEAD, within: 60 }, to.map((v) => v / l)).map((r) => ({ u: r.u, q: Math.min(1, r.q), from: [(r.from[0] + 0.5 + x0) * q - at(k)[0], (r.from[1] + 0.5 + y0) * q - at(k)[1]] })));
      // (the way most of them go, one line a picture, within six degrees of it)
      const along = (u, deg) => R.map((v) => v.filter((r) => r.u[0] * u[0] + r.u[1] * u[1] > Math.cos((deg * Math.PI) / 180)).sort((x, y) => y.q - x.q)[0]).filter(Boolean), sum = (v) => v.reduce((m, r) => m + r.q, 0) / R.length, all = R.flat().map((r) => { const v = along(r.u, 6); return { u: r.u, v, s: sum(v) }; }).sort((x, y) => y.s - x.s), b = all[0];
      if (!b || b.s < 0.25 || b.v.length < 0.6 * R.length || all.some((o) => o.u[0] * b.u[0] + o.u[1] * b.u[1] < Math.cos(Math.PI / 12) && o.s > 0.6 * b.s)) continue;
      const f = [0, 1].map((c) => mean(b.v.map((r) => r.from[c]))), d = [0, 1].map((c) => b.v.reduce((m, r) => m + r.q * r.u[c], 0)), m = Math.hypot(...d), u = d.map((v) => v / m), on = (k) => { const p = [0, 1].map((c) => H[k][c] - at(k)[c] - f[c]); return [p[0] * u[0] + p[1] * u[1], -p[0] * u[1] + p[1] * u[0]]; };
      const far = T.map(on).filter(([t, s]) => t > 0 && Math.abs(s) < 0.05 * S).map(([t]) => t).sort((x, y) => x - y), out = far[Math.floor(0.8 * (far.length - 1))] || 0;
      for (const k of T) {
        const head = at(k), [t, s] = on(k), put = (z) => [0, 1].map((c) => head[c] + f[c] + u[c] * z);
        if (Math.abs(s) > 0.05 * S) { const p = put(Math.max(t, out, 0.15 * S)); H[k] = p; g.M[k] = [[...p, 0.99]]; E[k].hands = p; moved++; E[k].shaft = []; }
        if (!E[k].shaft?.length) E[k].shaft = [{ head, grip: put(on(k)[0]), neck: put(0), q: Math.min(1, 0.4 + b.s), beside: true }];
      }
    }
    if (moved) { const ks = looks; for (let i = 1; i < ks.length; i++) for (let k = ks[i - 1] + 1; k < ks[i]; k++) if (E[k] && H[k]) { const v = (k - ks[i - 1]) / (ks[i] - ks[i - 1]), p = [0, 1].map((c) => H[ks[i - 1]][c] * (1 - v) + H[ks[i]][c] * v); if (dist(p, H[k]) > 0.05 * S) { H[k] = p; E[k].hands = p; } } }
    return moved;
  }

  /**
   * The club as it is going to be drawn, held against the pictures once more: where a shaft in plain sight runs beside the drawn one, and nothing like it runs under that, it is laid on the one that is seen.
   * Whatever put it beside it: a head taken for its toe, a phone that was jerked, a curve too stiff for the moment, hands that let go of the club after the finish. (1 January: in 105 of 22,365 pictures of real
   * films with a shaft in plain sight the drawn one lay 2.5 to 10 cm beside it)
   * @param D per frame { grip, head, hands, neck, mid } or null (clubhead.js smoothHeads), seen: per frame whether the head itself was found  @returns the same, with those put right (laid: true)
   */
  layOn(D, seen, fs, T = LAID) {
    const { G, w, h, q, x0, y0, S } = this, n = D.length, to = (p) => [p[0] / q - x0 - 0.5, p[1] / q - y0 - 0.5], C = D.map((d, k) => {
      if (!d || !G[k]) return null; const a = d.grip, b = d.neck || d.head, l = dist(a, b); if (!(l > 0.2 * S)) return null;
      const v = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], mid = d.mid ? (d.mid[0] - (a[0] + b[0]) / 2) * v[0] + (d.mid[1] - (a[1] + b[1]) / 2) * v[1] : 0, s = shaftLine(G[k], this.ground(), w, h, to(a), to(b), S / q, { ...T, mid: mid / q }); if (!s) return null;
      const side = (p, o) => ((p[0] - to(o)[0]) * v[0] + (p[1] - to(o)[1]) * v[1]) * q; return s.q - s.on > T.more ? { v, e: [side(s.from, a), side(s.to, b), (s.bow || 0) * q - mid] } : { v, e: [0, 0, 0] };
    });
    if (!C.some((c) => c && c.e.some(Boolean))) return D;
    // in slow motion the pictures round it have a say: a single one in which a line lay elsewhere does not make the club jump
    const r = fs > 90 ? Math.max(1, Math.round(0.012 * fs)) : 0, out = D.slice();
    for (let k = 0; k < n; k++) {
      let e = C[k]?.e; if (r) { const N = [0, 0, 0]; let m = 0; for (let j = Math.max(0, k - r); j <= Math.min(n - 1, k + r); j++) if (C[j]) { const u = 1 - Math.abs(j - k) / (r + 1); m += u; for (let i = 0; i < 3; i++) N[i] += u * C[j].e[i]; } e = m ? N.map((x) => x / m) : null; }
      if (!e || !D[k] || !e.some((x) => Math.abs(x) > 0.002 * S)) continue; const d = D[k], a = d.grip, b = d.neck || d.head, l = dist(a, b) || 1, v = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], put = (p, x) => [p[0] + v[0] * x, p[1] + v[1] * x], grip = put(a, e[0]), neck = put(b, e[1]);
      const bow = (d.mid ? (d.mid[0] - (a[0] + b[0]) / 2) * v[0] + (d.mid[1] - (a[1] + b[1]) / 2) * v[1] : 0) + e[2], { mid, ...o } = d;
      out[k] = { ...o, grip, neck, head: seen[k] ? d.head : put(d.head, e[1]), laid: true, ...(Math.abs(bow) > 0.003 * S ? { mid: put([(grip[0] + neck[0]) / 2, (grip[1] + neck[1]) / 2], bow) } : null) };
    }
    return out;
  }

  /** the thin lines from the hands in frame k that may be the shaft, where the network is not sure of the head: { from, u, to, p: how likely }, in the body's picture. f: the golfer there */
  rays(k, e, f, all = false) {
    const { G, w, h, q, x0, y0, S } = this, c = e.cand[0], H = e.hands; if (c?.p >= SURE && !all) return null;
    return shaftRays(G[k], this.ground(), w, h, [H[0] / q - x0 - 0.5, H[1] / q - y0 - 0.5], S / q).map((r) => { const o = { from: [(r.from[0] + 0.5 + x0) * q, (r.from[1] + 0.5 + y0) * q], u: r.u, to: r.to * q, q: r.q }; return { ...o, p: rayOdds(o, f, S) }; }).filter((r) => r.p > 0.5);
  }

  /** the arms in frame k, the square round c (armeye.js): the likeliest places of each of the kinds its network knows. flip: a left-handed golfer, looked at in a mirror */
  seeArms(net, k, c, fs, S, flip = false) {
    const { G, w, h, q, x0, y0 } = this, d = Math.max(1, Math.round(fs / 45)); this.ground(); this.cutA ||= cutter(w, h, net.n);
    const L = lookAt(net, this.cutA, [G[k], this.beside(k, -d), this.beside(k, d), this.scene], c[0] / q - x0, c[1] / q - y0, S / q, { flip });
    return L.maps.map((M) => peaks(L, M, 3, 0.04).map((p) => ({ x: (p.x + x0) * q, y: (p.y + y0) * q, p: p.p })));
  }

  /** the arms in frame k by the third pair of eyes (joints.js), which looks at one picture at a time. f: the body's points there  @returns 17 x [x, y, how sure] */
  seeJoints(net, k, f, S) {
    const { G, w, h, q, x0, y0 } = this, n = net.n, m = (a, b, c) => (f[a][c] + f[b][c]) / 2, side = (LOOK * S) / q, s = Math.round(side), x = Math.round((m(11, 12, 0) + m(15, 16, 0)) / 2 / q - x0 - side / 2), y = Math.round((0.6 * m(11, 12, 1) + 0.4 * m(15, 16, 1)) / q - y0 - side / 2);
    this.cutJ ||= cutter(w, h, n); const A = this.cutJ(G[k], x, y, s, (this.picJ ||= new Uint8Array(n * n))), I = net.input, C = net.channels; for (let i = 0; i < A.length; i++) I[i * C] = I[i * C + 1] = I[i * C + 2] = A[i] / 127.5 - 1;
    return jointsIn(net).map(([u, v, p]) => [(x + u * s + x0) * q, (y + v * s + y0) * q, p]);
  }

  evidence(L, hands, k) {
    const { q, x0, y0 } = this, up = (p) => ({ x: (p.x + x0) * q, y: (p.y + y0) * q, p: p.p }), rest = L.head.p.slice();
    return { hands, eye: true, cand: peaks(L, L.head, 4, 0.01, rest).map(up), out: this.outside(L, rest, hands, k), butt: peaks(L, L.butt, 2).map(up), hosel: peaks(L, L.hosel, 2).map(up), seen: L.seen, toward: L.toward, off: L.head.off };
  }

  /** how much of what is left of the likelihood (p) lies off picture k, by which way that is from the hands: 36 directions, or null when it is next to nothing */
  outside(L, p, hands, k) {
    const { G, w, h, q, x0, y0 } = this, g = G[k], { m } = L, z = L.s / m, hx = hands[0] / q - x0, hy = hands[1] / q - y0, o = new Float32Array(36); let all = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const v = p[j * m + i]; if (v < 1e-6) continue; const x = L.x0 + (i + 0.5) * z, y = L.y0 + (j + 0.5) * z; if (x >= 0 && y >= 0 && x < w && y < h && g[Math.floor(y) * w + Math.floor(x)]) continue;
      o[Math.floor(((Math.atan2(y - hy, x - hx) / Math.PI + 2) * 18) % 36)] += v; all += v;
    }
    return all > 0.01 ? o : null;
  }

  /** a patch of n x n greys round a place (in the body's picture), r to each side, in every frame: where the ball lies (events.js) */
  patch(k, c, r, N) {
    const { G, w, h, q, x0, y0 } = this, g = G[k], o = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (c[0] + r * ((2 * i) / (N - 1) - 1)) / q - x0 - 0.5, y = (c[1] + r * ((2 * j) / (N - 1) - 1)) / q - y0 - 0.5, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, z = b * w + a; o[j * N + i] = a < 0 || b < 0 || a >= w - 1 || b >= h - 1 || !(g[z] && g[z + 1] && g[z + w] && g[z + w + 1]) ? NaN : (g[z] * (1 - u) + g[z + 1] * u) * (1 - v) + (g[z + w] * (1 - u) + g[z + w + 1] * u) * v; }
    return o;
  }
}

/**
 * Takes out what looks like a clubhead and is part of the scene: a place that lights up with the hands here, there and somewhere else again, and never
 * for sure. A club that swings goes by a place once on the way up and once on the way down. (88 real swings: 28 such places in the frames judged by eye, the clubhead
 * was in none of them; one of them, a dozen looks long, outweighed the real head beside it.)
 * What is there, beside the golfer, and not in the scene without them is no part of it: with the hands misread now here and now there, the club held still in the finish looks just like that.
 * (31 December, r145: named rightly in 14 looks, up to 85 % sure, and taken out of all of them)
 * @param there(k, c): whether that is so of a place in frame k
 */
export function dropScenery(E, H, S, there = null) {
  const all = E.flatMap((e, k) => (e?.eye && H[k] ? e.cand.map((c) => ({ c, k, h: H[k] })) : [])), out = new Set();
  for (const { c, k } of all) {
    if (c.p >= SURE) continue; const at = [];
    for (const o of all) { if (Math.abs(o.c.x - c.x) > 0.02 * S || dist([o.c.x, o.c.y], [c.x, c.y]) > 0.02 * S) continue; if (o.c.p >= SURE) { at.length = 0; break; } if (at.every((h) => dist(h, o.h) > 0.1 * S)) at.push(o.h); }
    if (at.length > 2 && !(c.p > 0.1 && there?.(k, c))) out.add(c);
  }
  if (out.size) for (const e of E) if (e?.eye) e.cand = e.cand.filter((c) => !out.has(c));
}

/**
 * Another golfer behind, on the next mat, whose club is named as surely as ours: from one look to the next the head is well away from where it was, while our own shaft is still seen where it pointed, and
 * none is seen that leads to the new place. Marks what was named there (c.other: it is not our club) and leaves the shaft in the look (rays).
 * @param E the looks, rays(k): the lines from the hands in frame k that may be the shaft, S: the golfer's height, fs: frames a second  @returns how many were marked
 */
export function notOurs(E, rays, S, fs) {
  let last = null, m = 0; const D = Math.PI / 180, apart = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / D;
  for (let k = 0; k < E.length; k++) {
    const e = E[k], c = e?.eye ? e.cand[0] : null; if (!c) continue; const l = dist([c.x, c.y], e.hands), u = [(c.x - e.hands[0]) / (l || 1), (c.y - e.hands[1]) / (l || 1)], dt = last ? (k - last.k) / fs : 1, near = 12 + 200 * dt;
    if (!last || dt > 0.15) { last = c.p >= SURE && l > 0.15 * S ? { k, u } : null; continue; }
    if (c.p >= SURE && apart(u, last.u) > Math.max(20, near)) {
      const R = rays(k) || [], ours = R.filter((r) => r.p >= 0.9 && apart(r.u, last.u) < near).sort((a, b) => b.p - a.p)[0];
      if (ours && !R.some((r) => apart(r.u, u) < 10)) { c.other = true; e.rays = R; last = { k, u: ours.u }; m++; continue; }
    }
    const r = c.p >= SURE ? null : (e.rays || []).filter((r) => r.p >= 0.9 && apart(r.u, last.u) < near)[0]; if (r) last = { k, u: r.u }; else if (c.p >= SURE) last = l > 0.15 * S ? { k, u } : null;
  }
  return m;
}

/**
 * The shadow of the club on the grass: on the way back it leaves the clubhead, stays below it and goes along the ground, black and sharp, and once the head is before the legs or points at the phone
 * the shadow is all that is named. Something that was seen beside the head is not the head later on: from where the two part it is followed, and marked (c.other) for as long as it is there.
 * @param E the looks, S: the golfer's height, fs: frames a second  @returns how many were marked
 */
export function itsShadow(E, S, fs) {
  const gone = 0.06 * fs, near = (a, b) => dist([a.x, a.y], [b.x, b.y]) / S, by = (o, c, k) => (o && Math.abs(k - o.k) <= gone ? near(o, c) / (0.03 + (2 * Math.abs(k - o.k)) / fs) : 9); // (on the way back they go five metres a second at the most)
  const both = (C, head, dark, k) => { let h = null, d = null; for (const c of C) { const a = by(head, c, k), b = by(dark, c, k); if (a < Math.min(1, b)) { if (!h || c.p - a > h.p - by(head, h, k)) h = c; } else if (b < 1 && (!d || c.p - b > d.p - by(dark, d, k))) d = c; } return [h, d]; }; // each the likeliest within its reach
  let head = null, dark = null, m = 0; const mark = (C, d, h) => { m++; for (const c of C) if (c === d || (c !== h && near(c, d) < 0.05)) c.other = true; };
  for (let k = 0; k < E.length; k++) {
    if (!E[k]?.eye) continue; const C = E[k].cand; if (head && k - head.k > 2 * gone) head = null; if (dark && k - dark.k > gone) dark = null;
    let [h, d] = both(C, head, dark, k);
    if (h) head = { k, x: h.x, y: h.y, sure: head.sure + (h.p >= SURE) }; else if (!head && !dark && C[0]?.p >= SURE) { h = C[0]; head = { k, x: h.x, y: h.y, sure: 1 }; }
    if (dark && (d ? h && (d.y <= h.y || (d.p >= 0.5 && !dark.known)) : C.length === 1 && h && near(h, dark) < 0.06)) dark = null; // it is over the head, or they are together again
    else if (d) { const n = dark.n + (h?.p >= 0.5); dark = { k, x: d.x, y: d.y, n, known: dark.known || (h && near(h, d) > (n >= 3 ? 0.12 : n === 2 ? 0.15 : 9)) }; if (dark.known) mark(C, d, h); }
    else if (!dark && h?.p >= 0.5 && head.sure >= 3) { const c = C.find((c) => c !== h && c.p < 0.5 && c.y > h.y && near(c, h) < 0.16); if (c) dark = { k, x: c.x, y: c.y, n: 1, known: false }; }
  }
  // The other way round: the shadow is what is named first and the head is found later. Back from where the head is sure and something lower is named beside it, to where the two lay together at the ball
  for (let k1 = E.length - 1; k1 > 0; k1--) {
    const e = E[k1]; if (!e?.eye || !(e.cand[0]?.p >= SURE)) continue; const c = e.cand.find((c) => c !== e.cand[0] && c.p < 0.5 && !c.other && c.y > e.cand[0].y + 0.05 * S && near(c, e.cand[0]) < 0.35); if (!c) continue;
    const way = [{ k: k1, c, h: e.cand[0] }]; head = { k: k1, x: e.cand[0].x, y: e.cand[0].y }; dark = { k: k1, x: c.x, y: c.y }; let rest = null, led = 0;
    for (let k = k1 - 1; k >= 0 && dark.k - k <= gone; k--) {
      if (!E[k]?.eye) continue; const [h, d] = both(E[k].cand, head, dark, k); if (h) head = { k, x: h.x, y: h.y }; if (!d) { if (h?.p >= SURE && near(h, dark) < 0.08) { rest = dark; break; } continue; } if (h && d.y <= h.y) break; if (d.p >= SURE) led++;
      const still = way.filter((w) => w.k - k <= 0.12 * fs); way.push({ k, c: d, h }); dark = { k, x: d.x, y: d.y }; if (way[0].k - k > 0.12 * fs && still.length >= 4 && still.every((w) => near(w.c, d) < 0.015)) { rest = d; break; } // here it lies at the ball, with the club
    }
    if (!rest || !led || near(rest, c) < 0.1 || way.filter((w) => w.h?.p >= 0.5 && w.c.p < 0.5).length < 3) continue; for (const w of way) if (near(w.c, rest) > 0.04) mark(E[w.k].cand, w.c, w.h); k1 = way[way.length - 1].k;
  }
  return m;
}

/**
 * The head as it is in the picture before or after: the network is shown those too, and where the club goes far from one to the next and is a blur or hidden in between, it now and then names where it was or
 * will be. It cannot be in one place in two pictures and half a golfer's height on in the third. What is named there without being sure is as good as not named.
 * @param E the looks, S: the golfer's height, fs: frames a second  @returns how many were marked
 */
export function notYet(E, S, fs) {
  let m = 0; const lim = Math.max(3, 0.05 * fs), sure = (k) => (E[k]?.eye && E[k].cand[0]?.p >= SURE ? E[k].cand[0] : null);
  for (let k = 1; k < E.length - 1; k++) {
    if (!E[k]?.eye || sure(k)) continue; let i = k - 1, j = k + 1; while (i > 0 && k - i < lim && !sure(i)) i--; while (j < E.length - 1 && j - k < lim && !sure(j)) j++;
    const a = sure(i), b = sure(j), way = a && b ? dist([a.x, a.y], [b.x, b.y]) / S : 0; if (way < 0.6) continue;
    for (const c of E[k].cand) for (const [o, part] of [[a, (k - i) / (j - i)], [b, (j - k) / (j - i)]]) if (!c.other && way * part > 0.25 && dist([c.x, c.y], [o.x, o.y]) < 0.04 * S) { c.other = true; m++; }
  }
  return m;
}

/**
 * A picture shown several times on end that was looked at in a later showing only (in slow motion every few are): what was seen in it holds from the first showing on, not from where the look happened to
 * fall, else the club is drawn on its way there in the pictures before. E: the looks, twice: per frame whether it is the picture before over again
 */
export function fromTheFirst(E, twice) {
  for (let a = 0, b; a < E.length; a = b + 1) {
    b = a; while (twice[b + 1]) b++; if (b === a || !E[a] || E[a].eye) continue;
    let e = null; for (let k = a + 1; k <= b; k++) if (E[k]?.eye && !((e?.cand[0]?.p ?? -1) >= (E[k].cand[0]?.p ?? 0))) e = E[k]; if (e) E[a] = { ...e, hands: E[a].hands, cand: e.cand.map((c) => ({ ...c })), again: false };
  }
}

/** the pictures not looked at in which the club goes on: between two looks a tenth of the golfer's height or more apart, or one of which is not sure of the head while the hands move; and how sure a look there has to be to count */
function passedOver(E, H, S, fs) {
  const out = []; let a = -1;
  for (let k = 0; k < E.length; k++) {
    if (!E[k]?.eye) continue; const A = a >= 0 ? E[a].cand[0] : null, B = E[k].cand[0];
    if (a >= 0 && k - a > 1 && (Math.min(A?.p || 0, B?.p || 0) < 0.6 ? (dist(H[a], H[k]) / S / (k - a)) * fs > 0.2 : dist([A.x, A.y], [B.x, B.y]) > 0.1 * S)) for (let j = a + 1; j < k; j++) if (E[j]?.skip) out.push([j, Math.max(0.3, Math.min(0.6, Math.max(A?.p || 0, B?.p || 0)))]);
    a = k;
  }
  return out;
}

/**
 * The place most of some frames agree on: lists of { x, y, p, w }, one a frame; r: how near counts as the same. p: how much of the frames' certainty lies there.
 * w: how much a sighting weighs, when that is not p
 */
function agree(lists, r) {
  const all = lists.flat(); let best = null;
  for (const c of all) { let s = 0, x = 0, y = 0, q = 0; for (const p of all) { const u = dist([p.x, p.y], [c.x, c.y]) / r; if (u < 1) { const f = 1 - u * u, w = (p.w ?? p.p) * f; s += w; x += w * p.x; y += w * p.y; q += p.p * f; } } if (!best || s > best.s) best = { s, x: x / s, y: y / s, q }; }
  return best && { x: best.x, y: best.y, p: best.q / lists.length };
}

/**
 * The last frame in which the club still lies behind the ball. It starts back before the hands do, by which address was found: by eye it had left by then in
 * 15 of 33 real swings from behind and in 9 of 19 face on, by up to 0.35 s.
 * @param E from look, k0: address by the hands, S: the golfer's height in pixels, view: 'fo' or 'dtl'
 */
export function lastAtRest(E, k0, fs, S, view = 'fo') {
  const k = lastLow(E, k0, fs, S), m = 1.75 / S, behind = view === 'dtl', at = (j) => { if (!E[j]?.eye) return undefined; const c = E[j].cand[0]; return c?.p > 0.25 ? [c.x * m, -c.y * m] : null; };
  // from where it is well on its way back to where it left the place it lay in: what comes straight at the phone hardly moves in the picture at first
  const h = at(k) || at(k + 1) || at(k - 1); if (!h) return k;
  let on = k; while (on < E.length && !(Math.hypot((at(on)?.[0] ?? h[0]) - h[0], (at(on)?.[1] ?? h[1]) - h[1]) > 0.35)) on++; if (on >= E.length) return k;
  const r = leavesRest(at, on, fs, { behind, grain: m, forward: (p) => p[behind ? 1 : 0] }); return r ? Math.min(k, Math.max(0, Math.floor(r.k))) : k;
}

/** The same from the sure sightings alone, by where the club last lay low; k0 when there are too few of them. (Gone by over 7 cm at k0 in 15 of 48 real clips) */
function lastLow(E, k0, fs, S) {
  const sure = (from, to) => { const C = []; for (let k = Math.max(0, Math.floor(from)); k <= to && k < E.length; k++) { const c = E[k]?.eye && E[k].cand[0]; if (c?.p > 0.85) C.push([k, c.x, c.y]); } return C; };
  // on the ground: a club held up in front of the golfer is still too (from behind, one that goes back along the ground comes nearer, up to 0.18 lower in the picture)
  const was = sure(k0 - 1.5 * fs, k0), floor = Math.max(...was.map((c) => c[2])) - 0.28 * S, low = was.filter((c) => c[2] > floor);
  // in the air by the frame given (the wrists take it back while the hands hardly move, or the film is sped up there): then where it last lay low, however long ago
  const now = sure(k0, k0 + Math.max(2, 0.07 * fs))[0], up = !!now && now[2] < floor, C = up ? low : low.filter((c) => c[0] >= Math.floor(k0 - 0.7 * fs));
  let rest = null; for (const a of C) { const near = C.filter((b) => dist([a[1], a[2]], [b[1], b[2]]) < 0.02 * S); if (!rest || near.length > rest.length) rest = near; }
  if (!rest || (!up && (rest.length < 4 || rest[rest.length - 1][0] - rest[0][0] < 0.1 * fs))) return k0;
  const m = [1, 2].map((i) => rest.map((c) => c[i]).sort((x, y) => x - y)[rest.length >> 1]), off = C.map((c) => dist([c[1], c[2]], m) / S); let i = C.length - 1; while (off[i] >= 0.025) i--;
  if (up) return C[i][0];
  // it goes on from there: a waggle comes back
  for (let j = i + 2; j < C.length; j++) if (off[j] < off[j - 1] - 0.01) return k0;
  return i < C.length - 1 && k0 - C[i][0] <= 0.35 * fs ? C[i][0] : k0;
}

/**
 * The club as it lies behind the ball, from the frames round address in which the hands are still.
 * @param E from look, H: the hands, k0: the address frame, S: the golfer's height
 * @returns { grip, head, hosel: [x, y] or null, conf: 0 to 1, L: from the hands to the head } or null when no club was seen there
 */
export function clubAtAddress(E, H, k0, fs, S) {
  let near = []; const h0 = H[k0]; if (!h0) return null;
  for (const still of [0.025, 0.06]) { near = []; for (const st of [-1, 1]) for (let k = st < 0 ? k0 : k0 + 1; k >= 0 && k < E.length && Math.abs(k - k0) <= 0.5 * fs; k += st) { if (!H[k] || dist(H[k], h0) > still * S) break; if (E[k]?.eye) near.push(k <= k0 ? { ...E[k], cand: E[k].cand.map((c) => ({ ...c, w: c.p / (1.03 - Math.min(1, c.p)) })) } : E[k]); } if (near.length >= 4) break; }
  // how long the club gets on screen in the swing, where it was seen for sure: at the ball it is a little shorter than that
  const far = E.map((e, k) => (e?.eye && H[k] && e.cand[0]?.p > 0.8 ? dist([e.cand[0].x, e.cand[0].y], H[k]) : 0)).filter((l) => l > 0).sort((a, b) => a - b), most = far.length >= 12 ? far[Math.floor(0.92 * (far.length - 1))] : 0, fits = (l) => (most ? Math.max(0.1, Math.exp(-0.5 * (Math.max(0, Math.abs(l / most - 0.87) - 0.1) / 0.1) ** 2)) : 1);
  if (!near.length) { let b = null; E.forEach((e, k) => { if (e?.eye && (b === null || Math.abs(k - k0) < Math.abs(b - k0))) b = k; }); if (b === null) return null; near.push(E[b]); }
  // a club at the ball: its head lies below the hands, a third to three quarters of the golfer's height away
  let late = false; const low = (e) => e.cand.filter((p) => { const l = dist([p.x, p.y], h0) / S; return p.y > h0[1] + 0.1 * S && l > 0.27 && l < 0.85; }).map((p) => { const f = fits(dist([p.x, p.y], h0)); return { ...p, p: p.p * f, ...(p.w ? { w: p.w * f } : null) }; });
  let head = agree(near.map(low), 0.05 * S);
  // a black one can be lost in its own shadow until it moves (1 of 175 clips): then where it is first seen for sure, as it starts back
  if (!(head?.p > 0.03)) { const e = E.find((e, k) => k > k0 && k - k0 <= 0.25 * fs && e?.eye && low(e).some((p) => p.p > 0.8)); if (!e) return null; near = [e]; head = agree(near.map(low), 0.05 * S); late = true; }
  const butt = agree(near.map((e) => e.butt.filter((p) => dist([p.x, p.y], h0) < 0.2 * S)), 0.04 * S), hosel = agree(near.map((e) => e.hosel.filter((p) => dist([p.x, p.y], [head.x, head.y]) < 0.12 * S)), 0.04 * S);
  const L = dist([head.x, head.y], h0), u = [(head.x - h0[0]) / L, (head.y - h0[1]) / L];
  return { grip: butt?.p > 0.15 ? [butt.x, butt.y] : [h0[0] - 0.05 * S * u[0], h0[1] - 0.05 * S * u[1]], head: [head.x, head.y], hosel: hosel?.p > 0.1 ? [hosel.x, hosel.y] : null, conf: late ? 0.1 : Math.min(1, head.p), L, frames: near.length };
}

/**
 * Hands that lie beside the shaft: they hold it, so where the straight line of it is clear in the picture, look after look, and passes them by more than a wrist's width, they are on that line and not
 * where the arms were read. In the finish the golfer hides them, or the club does. (31 December, 59 real films: there 1 look in 5 with a clear shaft had them 9 cm or more beside it)
 * @param H the hands per frame, E: the looks with their lines (shaft), S: the golfer's height, fs: frames a second  @returns per frame where they are instead, or null
 */
export function handsOnShaft(H, E, S, fs) {
  const n = H.length, free = 0.05 * S, near = Math.max(1, 0.05 * fs), far = 0.12 * fs, mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
  const off = E.map((e, k) => { // the way from the hands to the line, all but the wrist's width
    const c = e?.eye ? e.cand[0] : null, s = c?.p > 0.3 && H[k] ? e.shaft?.find((s) => !s.out && s.q >= 0.5 && s.head[0] === c.x && s.head[1] === c.y) : null; if (!s) return null;
    const l = dist(s.grip, s.neck); if (!(l > 0)) return null; const v = [-(s.grip[1] - s.neck[1]) / l, (s.grip[0] - s.neck[0]) / l], d = (s.neck[0] - H[k][0]) * v[0] + (s.neck[1] - H[k][1]) * v[1], m = Math.sign(d) * Math.max(0, Math.abs(d) - free); return [v[0] * m, v[1] * m];
  });
  const by = off.map((o, k) => { if (!o) return null; const V = []; for (let j = Math.ceil(k - near); j <= k + near; j++) if (off[j]) V.push(off[j]); return V.length < 2 ? [0, 0] : [0, 1].map((c) => mid(V.map((v) => v[c]))); }), at = by.map((o, k) => (o ? k : -1)).filter((k) => k >= 0), out = new Array(n).fill(null);
  for (let k = 0, i = 0; k < n; k++) {
    while (i < at.length && at[i] < k) i++; const b = at[i], a = b === k ? k : at[i - 1], A = a === undefined ? Infinity : k - a, B = b === undefined ? Infinity : b - k; if (!H[k] || Math.min(A, B) >= far) continue;
    const u = A + B > 0 ? A / (A + B) : 0, w = A + B <= far ? [1 - u, u] : [Math.max(0, 1 - A / far), Math.max(0, 1 - B / far)], z = [0, 1].map((c) => (w[0] ? w[0] * by[a][c] : 0) + (w[1] ? w[1] * by[b][c] : 0)); if (Math.hypot(...z) > 0.004 * S) out[k] = [H[k][0] + z[0], H[k][1] + z[1]];
  }
  return out;
}

/**
 * Where the hands are by the club: a little down the shaft from its end, as far as the body model has them on this grip.
 * @param H the hands by the body model alone, per frame; arms: where they were seen up close (armeye.js handsSeen)
 * @returns { H: the hands per frame, M: per frame what the club says of them, [x, y, how likely] each, or null }
 */
export function handsOnClub(lm, E, H, fs, S, arms = null) {
  // A clubhead beside the hands, as the club points down the lens, is taken for the dark end of the grip as well: near the top, in 18 of 57 films from behind. Both wrists
  // read on the one grip say better then where the hands are. (Lost behind the golfer's back they lie apart, and there the end of the grip is right: it stays. So does one the
  // finder is twice as sure of as of the head: of 150 such marks judged by eye that spares 30 of the 63 that were right and 4 of the 73 that were not)
  const held = (k) => { const f = lm[k]; return !!f?.[15] && !!f[16] && dist(f[15], f[16]) < 0.1 * S; };
  const n = E.length, P = (p) => [p.x, p.y], ends = (e, k) => { const c = e.cand[0], ok = c && c.p > 0.2; return e.butt.filter((b) => b.p > 0.15 && !(ok && c.p > 0.5 * b.p && dist(P(b), P(c)) < 0.06 * S && held(k))).map((b) => { const l = ok ? dist(P(b), P(c)) : 0; return { b: P(b), p: b.p * (ok ? 1 : 0.7), l, u: l > 0.03 * S ? [(c.x - b.x) / l, (c.y - b.y) / l] : null }; }); };
  const seen = E.map((e, k) => (e?.eye ? ends(e, k) : null)), long = [], down = [];
  seen.forEach((s, k) => { const z = s?.[0]; if (!z?.u || z.p < 0.6 || z.l < 0.35 * S || !H[k]) return; long.push(z.l); const v = [H[k][0] - z.b[0], H[k][1] - z.b[1]]; if (Math.hypot(...v) < 0.08 * S) down.push((v[0] * z.u[0] + v[1] * z.u[1]) / S); });
  const mid = (v, d) => (v.length > 4 ? v.sort((a, b) => a - b)[v.length >> 1] : d), L = mid(long, 0.5 * S), sH = Math.max(0.01, Math.min(0.06, mid(down, 0.025))) * S;
  const M = seen.map((s) => (s?.length ? s.map((z) => { const g = z.u ? sH * Math.min(1, z.l / (0.6 * L)) : 0; return [z.b[0] + (z.u ? z.u[0] * g : 0), z.b[1] + (z.u ? z.u[1] * g : 0), Math.min(0.99, z.p)]; }) : null));
  // (the frames in between that were not looked at know nothing of the club: they follow from those that were)
  const R = steadyHands(lm.map((f, k) => (E[k]?.skip ? null : f)), fs, { S, more: M, arms: arms && arms.map((a, k) => (E[k]?.skip ? null : a)) }), out = R.map((r) => r && r.p.slice()), on = R.map((r) => r?.by === 'club');
  // where the club's end was not seen the hands stay beside the body's reading the way they did just before and after, so that nothing jumps
  const off = R.map((r, k) => (on[k] && H[k] ? [r.p[0] - H[k][0], r.p[1] - H[k][1]] : null)), far = 0.12 * fs; let a = -1;
  for (let k = 0, b = 0; k < n; k++) {
    if (on[k]) { a = k; continue; } if (!R[k]) continue; if (b <= k) { b = k + 1; while (b < n && !on[b]) b++; }
    const A = a >= 0 ? k - a : Infinity, B = b < n ? b - k : Infinity; if (A === Infinity && B === Infinity) break;
    // beside wrists that are read, all the way across, if it was the same before as after (sure ends hidden on 88 films: near the top the hands then come out a sixth to a half nearer)
    if (H[k] && held(k) && off[a] && off[b] && A + B <= 0.5 * fs && dist(off[a], off[b]) < 0.06 * S && Math.max(Math.hypot(...off[a]), Math.hypot(...off[b])) < 0.12 * S) { const u = A / (A + B); out[k] = [0, 1].map((c) => H[k][c] + off[a][c] * (1 - u) + off[b][c] * u); continue; }
    if (A + B <= far) { const u = A / (A + B); out[k] = [0, 1].map((c) => R[a].p[c] * (1 - u) + R[b].p[c] * u); continue; }
    const near = (i, d) => (off[i] && Math.hypot(...off[i]) < 0.12 * S ? Math.max(0, 1 - d / far) : 0), wa = near(a, A), wb = near(b, B), w = Math.max(1, wa + wb);
    if (H[k] && dist(H[k], out[k]) < 0.02 * S) out[k] = [0, 1].map((c) => out[k][c] + (wa * (off[a]?.[c] || 0) + wb * (off[b]?.[c] || 0)) / w);
  }
  for (let k = 0, l = -1; k <= n; k++) { if (k < n && !out[k]) continue; for (let j = l + 1; j < k; j++) if (H[j]) { const u = (j - l) / (k - l); out[j] = l < 0 ? (k < n ? out[k].slice() : H[j]) : k < n ? [0, 1].map((c) => out[l][c] * (1 - u) + out[k][c] * u) : out[l].slice(); } l = k; }
  return { H: out, M };
}
