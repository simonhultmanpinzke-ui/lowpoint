// The clubhead found in the picture itself (src/engine/clubhead.js): a shaft with its head against the edge of a shirt, and the line
// that is drawn through what was found.
import { clubFromPath, HeadField, headEvidence, headPath, handsHigh, leaps, localRange, offShaft, outline, outOfPicture, overTheGrip, smoothHeads, TH, RN, NF, RMIN, RSTEP } from '../src/engine/clubhead.js';

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };

// A golfer at the top of the backswing seen from behind. The shirt fills the picture to the right of a line that runs down from the
// hands; it has moved a few pixels since the scene was taken, so its edge is new, long and straight, as a shaft is.
const W = 540, H = 960, L = 224, hands = [300, 300], D2R = Math.PI / 180, EDGE = 112, CLUB = 40, REACH = 0.62;
const lm = Array.from({ length: 33 }, () => [300, 400, 0, 1]);
for (const [j, x, y] of [[0, 372, 392], [7, 350, 372], [8, 352, 376], [11, 330, 372], [12, 300, 366], [13, 262, 338], [14, 352, 330], [15, 300, 302], [16, 300, 298], [23, 262, 560], [24, 300, 562], [25, 280, 690], [26, 310, 690], [27, 262, 820], [28, 300, 822], [29, 255, 835], [30, 292, 836], [31, 300, 840], [32, 338, 842]]) lm[j] = [x, y, 0, 1];
const noise = (x, y) => ((x * 7 + y * 13) % 5) - 2, side = (x, y, off) => (x - hands[0] - off) * Math.sin(EDGE * D2R) - (y - hands[1]) * Math.cos(EDGE * D2R);
const picture = (off, club) => {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = (y > hands[1] && side(x, y, off) > 0 ? 118 : 62) + noise(x, y);
  if (club) {
    const c = Math.cos(CLUB * D2R), s = Math.sin(CLUB * D2R), dot = (x, y, r, v) => { for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) g[Math.round(y + j) * W + Math.round(x + i)] = v; };
    for (let r = 6; r < REACH * L; r += 0.5) dot(hands[0] + c * r, hands[1] + s * r, 1.3, 205);
    dot(hands[0] + c * REACH * L, hands[1] + s * REACH * L, 8, 215);
  }
  return g;
};
const plate = Float32Array.from(picture(7, false)), hf = new HeadField(W, H, localRange(plate, W, H, 2));
const look = (g) => { hf.load(hf.prepare(g), null, null, 0, L); hf.body(lm, 520); return hf.score(hands, L, lm); };
const at = (deg, reach) => (Math.round(deg / 3) % TH) * RN + Math.round((reach - RMIN) / RSTEP), most = (F, i, j) => { let m = 0; for (const t of [-1, 0, 1]) for (const r of [-1, 0, 1]) m = Math.max(m, F[(i + t * RN + r) * NF + j]); return m; };

{
  const { F } = look(picture(0, true)), club = at(CLUB, REACH), edge = at(EDGE, REACH);
  check(most(F, edge, 2) > 0.7, `the moved edge of a shirt is a long new line (${most(F, edge, 2).toFixed(2)} of it)`);
  check(most(F, club, 19) > 0.8 && most(F, club, 21) > 0.8, `a shaft is a ridge the whole way, all of it lighter (${most(F, club, 19).toFixed(2)}, ${most(F, club, 21).toFixed(2)})`);
  check(most(F, edge, 19) < 0.35, `the edge of the shirt is not (${most(F, edge, 19).toFixed(2)})`);
  const e = headEvidence(F, 0, true, handsHigh(lm)); let b = 0; for (let i = 1; i < e.lp.length; i++) if (e.lp[i] > e.lp[b]) b = i;
  const th = Math.floor(b / RN) * 3 * D2R, r = RMIN + (b % RN) * RSTEP, off = Math.hypot(Math.cos(th) * r - Math.cos(CLUB * D2R) * REACH, Math.sin(th) * r - Math.sin(CLUB * D2R) * REACH);
  check(off < 0.09, `the likeliest place is the clubhead, not the end of the shirt (${(off * 100).toFixed(0)}% of the club away)`);
}
{
  const e = headEvidence(look(picture(7, false)).F, 0, true, handsHigh(lm)); let m = -Infinity; for (const v of e.lp) m = Math.max(m, v);
  check(e.none > -0.05 && m < -4, `with nothing new in the picture the clubhead is nowhere to be seen (${Math.exp(e.none).toFixed(3)})`);
}
check(Math.abs(handsHigh(lm) - (561 - 300) / (561 - 369)) < 1e-6, 'how high the hands are goes by the hips and the shoulders');

// The way through the swing, from behind: for a third of a second at the top the golfer hides the clubhead, and a fold of the shirt
// looks like one. The club points away from the lens there, so what is seen on the golfer cannot be its head.
{
  const P = { P1: 6, P2: 30, P3: 38, P4: 52, P5: 62, P6: 67, P7: 71, P8: 75, P9: 79, P10: 100 }, n = 105, fold = [306, 398], from = 42, to = 61, o = { view: 'dtl', dir: 1, W, H, L, s: 230, fs: 60, seedK: 2, mark: [462, 689], kImp: 71, P, club: '7i', handDepth: null, fore: null, pin: null };
  const ease = (k, a, b) => { const u = Math.max(0, Math.min(1, (k - a) / (b - a))); return u * u * (3 - 2 * u); }, up = (k) => ease(k, 6, 40) - ease(k, 60, 71) + ease(k, 71, 90), at2 = (k) => [340 + (hands[0] - 340) * up(k), 500 + (hands[1] - 500) * up(k)];
  const empty = (body) => Array.from({ length: n }, (_, k) => ({ hands: at2(k), lp: new Float32Array(TH * RN).fill(-12), none: -0.05, cand: [], body })), way = headPath(empty(null), o), real = (k) => way.proj(k, way.guide(k));
  const show = (e, p, v) => { for (let t = 0; t < TH; t++) for (let r = 0; r < RN; r++) { const R = (RMIN + r * RSTEP) * L, d = Math.hypot(e.hands[0] + Math.cos(t * 3 * D2R) * R - p[0], e.hands[1] + Math.sin(t * 3 * D2R) * R - p[1]) / L, i = t * RN + r; if (d < 0.12) e.lp[i] = Math.max(e.lp[i], v - (d / 0.05) ** 2); } e.cand.push({ x: p[0], y: p[1], lp: v, fill: 0.6, a: 0, b: 0, lq: 0, line: 0 }); };
  const run = (body) => { const E = empty(body); E.forEach((e, k) => (k >= from && k < to ? show(e, fold, 0.6) : show(e, real(k), 2.5))); return headPath(E, o).path; }, atFold = (p) => p.seen && Math.hypot(p.x - fold[0], p.y - fold[1]) < 10;
  const blind = run(null), knows = run(outline(lm, 520)), top = (R) => R.slice(from, to).filter(atFold).length, rest = knows.filter((p, k) => (k < from - 2 || k >= to + 2) && k >= P.P1 && Math.hypot(p.x - real(k)[0], p.y - real(k)[1]) < 12 && p.seen).length;
  check(top(blind) > 10, `a fold of the shirt can pass for the clubhead at the top (${top(blind)} of ${to - from} frames when nothing is known of the golfer)`);
  check(top(knows) === 0, `but not on the golfer, with the club pointing away (${top(knows)} frames)`);
  check(rest > 70, `and the rest of the swing is followed as before (${rest} of 76 frames)`);
}

// The drawn line: the club goes back, turns and comes through the ball, read a few pixels off in every frame.
{
  const R = 230, swing = (fs) => { // back in three quarters of a second, down in 0.3, 34 radians a second at the ball, and out of speed after it
    const n = Math.round(1.7 * fs), hit = Math.round(1.05 * fs), at = (t) => { const u = Math.min(1, t / 0.75); return t <= 0.75 ? -4.2 * (u * u * (3 - 2 * u)) : t <= 1.05 ? -4.2 + 4.2 * ((t - 0.75) / 0.3) ** 2.4 : 33.6 * 0.12 * (1 - Math.exp(-(t - 1.05) / 0.12)); };
    const hands = (k) => [300 + 30 * Math.sin(k / fs * 3), 300 - 40 * Math.cos(k / fs * 2.5)], head = (k) => { const a = 1.45 - at(k / fs), h = hands(k), r = R * (0.75 + 0.25 * Math.cos(2.2 * a)); return [h[0] + Math.cos(a) * r, h[1] + Math.sin(a) * r]; };
    return { n, hit, hands, head };
  };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2, off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const read = (S, wrong = () => null) => Array.from({ length: S.n }, (_, k) => { const h = S.hands(k), p = wrong(k) || S.head(k).map((v) => v + 3.5 * rnd()); return { hands: h, grip: h, head: p, seen: true, conf: 0.8 }; });
  const bend = (P) => { const E = [P[0]]; for (const p of P) if (off(p, E[E.length - 1]) >= 6) E.push(p); let s = 0; for (let i = 1; i < E.length - 1; i++) { const a = [E[i][0] - E[i - 1][0], E[i][1] - E[i - 1][1]], b = [E[i + 1][0] - E[i][0], E[i + 1][1] - E[i][1]]; s += Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) / D2R; } return s; };
  const S = swing(240), club = read(S), drawn = smoothHeads(club, 240, { anchors: [0], hit: S.hit }), upTo = (f) => Array.from({ length: S.n - 30 }, (_, k) => f(k));
  const e = upTo((k) => off(drawn[k].head, S.head(k))), t = bend(upTo(S.head)), raw = bend(upTo((k) => club[k].head)), line = bend(upTo((k) => drawn[k].head));
  check(Math.max(...e) < 5, `in slow motion the line stays on the club, at the ball too (at most ${Math.max(...e).toFixed(1)} pixels off, of a club of ${R})`);
  check(line - t < 0.12 * (raw - t), `and it is smooth: it bends ${(line - t).toFixed(0)} degrees more than the real one, the readings ${(raw - t).toFixed(0)}`);
  // seven frames at the top where the finder took a sleeve for the club
  const top = Math.round(0.75 * 240), bad = (k) => (Math.abs(k - top) <= 3 ? [S.head(top)[0] + 45, S.head(top)[1] + 30] : null), w = smoothHeads(read(S, bad), 240, { anchors: [0], hit: S.hit });
  let m = 0; for (let k = top - 12; k <= top + 12; k++) m = Math.max(m, off(w[k].head, S.head(k))); check(m < 6, `a wrong find for a few frames is left out (${m.toFixed(1)} pixels off, the find was 54)`);
  // on the way back it points at the phone for a twentieth of a second and is not seen: the tracker has the way it went there, and the line keeps to it as it does to what was seen
  for (const fs of [60, 240]) { const Q = swing(fs), a = Math.round(0.3 * fs), b = Math.round(0.36 * fs), lost = read(Q).map((c, k) => (k >= a && k <= b ? { ...c, head: Q.head(k), seen: false, conf: 0, way: true } : c)), l = smoothHeads(lost, fs, { anchors: [0], hit: Q.hit }); let far = 0; for (let k = a; k <= b; k++) far = Math.max(far, off(l[k].head, Q.head(k))); check(far < 4, `where the club was lost for a moment the line keeps to the way it went, ${fs} a second (${far.toFixed(1)} pixels off at the most)`); }
  { // a club that turns short, found in plain sight in every picture, on its shaft: the curve gives way there. A shoe named five pictures long, a leap away, it does not go to
    const n = 200, H = [300, 300], pt = (a) => [H[0] + R * Math.cos(a), H[1] + R * Math.sin(a)], film = (at, q, wrong = () => null) => Array.from({ length: n }, (_, k) => { const p = wrong(k) || pt(at(k)); return { hands: H, grip: H, head: p, seen: true, conf: 0.8, line: { grip: H, neck: p, q } }; });
    const most = (at, ...a) => { const l = smoothHeads(film(at, ...a), 240, { anchors: [0] }); let m = 0; for (let k = 90; k < 120; k++) m = Math.max(m, off(l[k].head, pt(at(k)))); return m; }, turns = (k) => 1.2 + 0.09 * (30 - Math.abs(30 - Math.min(60, Math.max(0, k - 70)))), goes = (k) => 1.2 + 0.02 * k;
    const clear = most(turns, 1), faint = most(turns, 0.3), shoe = [pt(goes(100))[0] + 90, pt(goes(100))[1] - 27], leap = most(goes, 1, (k) => (k >= 100 && k < 105 ? shoe : null));
    check(clear < 0.3 * faint && clear < 0.03 * R, `in slow motion the line gives way where a club in plain sight turns short (${clear.toFixed(1)} pixels off, ${faint.toFixed(1)} where the shaft was not clear)`);
    check(leap < 0.03 * R, `and does not go after a shoe (${leap.toFixed(1)} pixels off, it lies ${off(shoe, pt(goes(100))).toFixed(0)} away)`);
  }
  const F = swing(60), c60 = read(F), d60 = smoothHeads(c60, 60, { anchors: [0], hit: F.hit }); let same = 0; for (let k = F.hit - 4; k <= F.hit + 4; k++) same = Math.max(same, off(d60[k].head, c60[k].head));
  check(same < 1e-6, 'in an ordinary film the club stands where it was found while it is fast');
  // the shaft runs beside the middle of the hands, now on one side of it and now on the other as the club comes round: it is drawn where it was found
  const beside = c60.map((c, k) => { const o = [c.head[0] - c.hands[0], c.head[1] - c.hands[1]], m = Math.hypot(...o), v = [-o[1] / m, o[0] / m], a = 12 * Math.sin(k), b = 7 * Math.cos(1.7 * k); return { ...c, hands: [c.hands[0] + 6 * rnd(), c.hands[1] + 6 * rnd()], line: { grip: [c.hands[0] + a * v[0], c.hands[1] + a * v[1]], neck: [c.head[0] + b * v[0], c.head[1] + b * v[1]], q: 1 } }; }), db = smoothHeads(beside, 60, { anchors: [0], hit: F.hit });
  let wide = 0; for (let k = F.hit - 4; k <= F.hit + 4; k++) { const { grip: g, neck: h } = db[k], l = off(g, h); for (const p of [beside[k].line.grip, beside[k].line.neck]) wide = Math.max(wide, Math.abs((p[0] - g[0]) * (h[1] - g[1]) - (p[1] - g[1]) * (h[0] - g[0])) / l); }
  check(wide < 1.5, `and the shaft is drawn on the line it was found on (${wide.toFixed(1)} pixels beside it at the most)`);
  // a film brought to another rate shows some pictures again: the club stands still in those and is drawn where it stands, and in the ones after them it is where it is seen
  for (const [name, of, from, k0] of [['filmed at 60 and shown at 240', 60, (k) => Math.floor(k / 4), (k) => k % 4 > 0], ['filmed at 200 and shown at 240', 200, (k) => k - Math.floor(k / 6), (k) => k % 6 === 0 && k > 0], ['one picture in six lost and the one before in its place', 240, (k) => (k % 6 === 5 ? k - 1 : k), (k) => k % 6 === 5]]) {
    const Q = swing(of), n = Array.from({ length: 2000 }, (_, k) => k).findIndex((k) => from(k) >= Q.n - 30 * (of / 240)), shown = Array.from({ length: n }, (_, k) => k), c = read({ n, hands: (k) => Q.hands(from(k)), head: (k) => Q.head(from(k)) }).map((x, k) => (k0(k) ? { ...x, again: true } : x)), h = shown.findIndex((k) => from(k) === Q.hit), l = smoothHeads(c, 240, { anchors: [0], hit: h });
    const m = Math.max(...shown.map((k) => off(l[k].head, Q.head(from(k))))); let moves = 0; for (const k of shown) if (k0(k)) moves = Math.max(moves, off(l[k].head, l[k - 1].head)); check(m < 9 && moves < 1e-9, `${name}: the club is drawn where the picture has it (at most ${m.toFixed(1)} pixels off, and ${moves.toFixed(1)} on from one picture to the same one again)`);
  }
}

// A clubhead that leaves the picture is a guess, and the golfer is told: by where it is in the picture as it was filmed, not in the steadied one.
{
  const at = (x, y) => ({ head: [x, y] }), tr = { W: 400, H: 800, club: [at(390, 700), at(410, 500), at(200, -5), at(200, 300), null] };
  const a = outOfPicture(tr, 0, 4); check(Math.abs(a.share - 0.4) < 1e-9 && !a.address, `the share of the swing the clubhead is outside the picture (${a.share}, of five frames two)`);
  const b = outOfPicture({ ...tr, cam: tr.club.map(() => ({ a: 1, b: 0, x: 20, y: 0 })) }, 0, 3); check(b.address && b.share === 0.75, `with a phone that moved, by the picture itself (${b.share}, and at address)`);
}

// From behind the trail forearm lies over the top of the grip on the way down to the ball. Its end is then named beside the shaft, toward the golfer; the wrists, carried on into the palms, lie on it.
{
  const S = 400, n = 30, P = { P5: 4, P6: 12, P7: 20, P8: 24 }, on = [300, 300], r = Math.SQRT1_2, end = [500, 500], beside = [on[0] - 10 * r, on[1] + 10 * r];
  const f = Array.from({ length: 33 }, () => [0, 0, 0, 1]); f[15] = [300, 300 - 0.048 * S, 0, 1]; f[13] = [300, 180, 0, 1]; f[16] = [300, 300 - 0.022 * S, 0, 1]; f[14] = [300, 190, 0, 1];
  const all = (v) => Array.from({ length: n }, () => v), R = { path: all({ x: end[0], y: end[1], seen: true, conf: 1, d: [0, r, -r] }), hands: all(beside) }, E = all({ eye: true, butt: [{ x: beside[0] - 9 * r, y: beside[1] - 9 * r, p: 0.95 }], hosel: [{ x: 490, y: 494, p: 0.9 }] });
  const { club } = clubFromPath({}, R, E, S, Math.hypot(end[0] - beside[0], end[1] - beside[1]), overTheGrip(all(f), P, S, 'right')), off = (p) => Math.abs((p[0] - on[0]) * r - (p[1] - on[1]) * r);
  check(off(club[16].hands) < 4.5 && off(club[16].line.grip) < 4.5, `where the trail arm hides the end of the grip the club starts nearer the real shaft (${off(club[16].hands).toFixed(1)} pixels beside it, found at 10)`);
  check([0, 9, 21, 29].every((k) => Math.abs(off(club[k].hands) - 10) < 1e-6) && club.every((c) => c.head[0] === end[0] && c.head[1] === end[1]), 'before and after that it stays where it was found, and the head always does');
}

// The end of the shaft named somewhere on the grip instead of by the head: the line drawn is not laid through it (31 December, r074: in the finish it ended beside the clubhead).
{
  const S = 400, L0 = 200, end = [500, 300], hands = [310, 296], n = 9, all = (v) => Array.from({ length: n }, () => v), with_ = (o) => clubFromPath({}, { path: all({ x: end[0], y: end[1], seen: true, conf: 1, d: [0, 1, 0] }), hands: all(hands) }, all({ eye: true, butt: [{ x: 296, y: 299, p: 0.9 }], hosel: [{ ...o, p: 0.9 }] }), S, L0).club[4];
  const good = with_({ x: 488, y: 304 }), stray = with_({ x: 340, y: 270 }); check(!!good.line && Math.hypot(good.line.neck[0] - end[0], good.line.neck[1] - end[1]) < 0.03 * S && !stray.line, 'a neck that lies by the hands is no end for the shaft, one by the head is');
}

// Just after the hit a piece of turf, or the ball, beside the clubhead is named as surely as the head: it is not on the shaft.
{
  const S = 400, grip = [200, 200], u = [0.6, 0.8], on = (l, d, p) => ({ x: grip[0] + u[0] * l - u[1] * d, y: grip[1] + u[1] * l + u[0] * d, p }), shaft = { head: [0, 0], grip, neck: [grip[0] + u[0] * 180, grip[1] + u[1] * 180], q: 0.8 }, cand = [on(190, -22, 0.97), on(195, -8, 0.05), on(195, 14, 0.02)];
  const a = offShaft({ cand, shaft: [shaft] }, S), b = offShaft({ cand, shaft: [], rays: [{ from: grip, u, to: 150, q: 1, p: 0.97 }] }, S);
  check([a, b].every((r) => r.of[0] === 1 && r.of[1] === 0 && r.of[2] === 0) && a.rays[0].p > 0.9 && a.rays[0].to < 180 && b.rays[0].to === 150, 'what lies further beside the shaft than a head can is not it, the shaft being told by its own line or by one from the hands');
  check(offShaft({ cand, shaft: [], rays: [{ from: grip, u: [1, 0], to: 150, q: 1.2, p: 0.97 }] }, S).of.every((v) => v === 0), 'a line drawn on the film that points somewhere else does not count for the shaft');
  check(offShaft({ cand: [{ x: 260, y: 90, p: 0.9 }], shaft: [shaft] }, S).of[0] === 0, 'above the hands there is no turf yet');
  check(offShaft({ cand, shaft: [{ ...shaft, q: 0.5 }], rays: [{ from: grip, u, to: 150, q: 1, p: 0.8 }] }, S) === null && offShaft({ cand, shaft: [{ ...shaft, out: true }] }, S) === null && offShaft({ cand }, S) === null, 'where no shaft is clear to see nothing is said');
}

// The clubhead is outside the picture and its shaft is not: the club is drawn on that line, not where the head was guessed to be (31 December, r107: 18 cm beside a shaft in plain sight).
{
  const S = 400, L0 = 200, hands = [300, 300], D = Math.PI / 180, to = (a, l) => [300 + l * Math.cos(a * D), 300 + l * Math.sin(a * D)], n = 9, all = (v) => Array.from({ length: n }, () => v), ray = (a, p) => ({ from: hands, u: [Math.cos(a * D), Math.sin(a * D)], to: 90, q: 1, p }), [x, y] = to(-136, 210);
  const with_ = (e, p = {}) => clubFromPath({}, { path: all({ x, y, seen: true, cut: true, conf: 1, d: [0, 1, 0], ...p }), hands: all(hands) }, all({ eye: true, butt: [], hosel: [], ...e }), S, L0).club[4], way = (c) => Math.atan2(c.head[1] - 300, c.head[0] - 300) / D;
  const a = with_({ rays: [ray(-121, 0.97)] }), b = with_({ shaft: [{ out: true, head: [0, 0], grip: to(-121, 20), neck: to(-121, 95), q: 0.6 }] });
  check([a, b].every((c) => Math.abs(way(c) + 121) < 0.01 && Math.abs(Math.hypot(c.head[0] - 300, c.head[1] - 300) - 210) < 0.01 && c.line), 'a head off the picture lies on the shaft that is seen, as far out as before');
  check(Math.abs(way(with_({ rays: [ray(-90, 0.97)] })) + 136) < 0.01 && Math.abs(way(with_({ rays: [ray(-121, 0.8)] })) + 136) < 0.01, 'a line that goes another way, or is only perhaps a shaft, changes nothing');
  check(Math.abs(way(with_({ rays: [ray(-130, 0.97)], shaft: [{ head: [0, 0], grip: to(-134, 20), neck: to(-134, 95), q: 0.5 }] })) + 130) < 0.01, 'of two lines the clearer one counts');
  check(Math.abs(way(with_({ rays: [ray(-121, 0.97)] }, { cut: false })) + 136) < 0.01, 'a head in the picture stays where it was found');
}

// A head found in plain sight is drawn there, also where the pictures before it are one picture shown again with the club coming straight at the camera (1 January, r133: drawn 8 cm short of its end).
{
  const hands = [300, 300], far = (k) => { const a = (-113 + 2 * (k - 12)) * Math.PI / 180; return [300 + 220 * Math.cos(a), 300 + 220 * Math.sin(a)]; }, n = 24, line = (k) => ({ grip: hands, neck: far(k), q: 1 });
  const film = (plain) => Array.from({ length: n }, (_, k) => ({ hands, grip: [300, 310], d: [0, 1, 0], seen: true, ...(k < 12 ? { head: [303, 311], conf: 0.5, line: null, ...(k > 9 ? { again: true } : null) } : { head: far(k), conf: plain ? 1 : 0.5, line: plain ? line(k) : null }) }));
  const most = (c) => { const d = smoothHeads(c, 30, { anchors: [0] }); let m = 0; for (let k = 12; k < n; k++) m = Math.max(m, Math.hypot(d[k].head[0] - c[k].head[0], d[k].head[1] - c[k].head[1])); return m; };
  const going = (deg, bow) => smoothHeads(Array.from({ length: n }, (_, k) => { const a = deg * k * Math.PI / 180, head = [300 + 220 * Math.cos(a), 300 + 220 * Math.sin(a)]; return { hands, grip: hands, head, d: [0, 1, 0], seen: true, conf: 1, line: { grip: hands, neck: head, q: 1, bow } }; }), 30, { anchors: [0] })[12], out = ({ grip: g, neck: n, mid: c }) => (-(n[1] - g[1]) * (c[0] - (g[0] + n[0]) / 2) + (n[0] - g[0]) * (c[1] - (g[1] + n[1]) / 2)) / Math.hypot(n[0] - g[0], n[1] - g[1]);
  check(Math.abs(out(going(14, 6)) - 6) < 0.5 && Math.abs(out(going(14, -6)) + 6) < 0.5 && !going(14, 0).mid && !going(1, 6).mid, 'a shaft seen to bend as it goes is drawn through its middle, a straight one and one held still straight');
  check(most(film(true)) < 5, `a head in plain sight is drawn where it was found (${most(film(true)).toFixed(1)} px, ${most(film(false)).toFixed(1)} where it is not plain)`);
}

// ---------- out and back again in a picture or two, harder than a club can be pushed ----------
{
  // places of the head in the picture in hundredths of a club, as they were found in real films; p: how surely the head was named there, line: how surely the shaft was seen that way
  const at = (rows, step = 1) => rows.map(([x, y, p = 0, line = 0], i) => ({ k: i * step, x: x / 100, y: y / 100, hx: 0, hy: 0, p, line })), gone = (rows, fs) => leaps(at(rows), fs), go = (L) => JSON.stringify(L.map((l) => [l.a, l.b]));
  const logo = gone([[89, 179, 0.91], [88, 182, 0.59], [13, 184, 0.56], [66, 171, 0.99], [53, 160, 1]], 30), line = gone([[-77, -49, 0.3, 0.97], [-73, -47, 0, 0.88], [-41, -89, 0.23], [-42, -29, 0.25], [-40, -31, 0.23]], 30), two = gone([[-80, -47, 0, 0.9], [-77, -49, 0, 0.9], [-5, -8, 0.22], [2, 12, 0.21], [-70, -30, 0.13, 0.5], [-58, -25, 0.3, 0.5]], 30);
  check(go(logo) === '[[1,3]]' && Math.hypot(logo[0].at[0][0] - 0.81, logo[0].at[0][1] - 1.78) < 0.06, `a sign on the film named for the head between two pictures that saw it is passed by (r198: goes by ${logo[0]?.at[0].map((v) => v.toFixed(2))})`);
  check(go(line) === '[[1,3]]' && go(two) === '[[1,4]]', `so is what is named where the pictures on both sides have the club somewhere else, by its shaft or its head, one picture (r022) or two (r023)`);
  const on = (x, y) => leaps(at([[89, 179, 0.91], [88, 182, 0.59], [x, y, 0.65], [66, 171, 0.99], [53, 160, 1]]).map((n, i) => (i === 2 ? { ...n, own: 0.7 } : { ...n, own: 0 })), 30);
  check(go(on(13, 184)) === '[]' && go(on(40, 240)) === '[[1,3]]', 'a head at the end of its own shaft stays where it was found, what lies further out on that line, as the ball does just after the hit, is passed by');
  const hit = gone([[-48, 20, 0.6, 0.97], [-35, 60, 0.9], [26, 102, 0.69, 0.82], [70, 40, 0.5], [80, -30, 0.9]], 30), sure = gone([[89, 179, 0.91], [88, 182, 0.59], [13, 184, 0.95], [66, 171, 0.99], [53, 160, 1]], 30), lost = gone([[-20, 60], [-40, 62, 0.02], [10, 90, 0.41], [-44, 66, 0.33], [-50, 68, 0.35]], 30);
  check(go(hit) === '[]' && go(sure) === '[]' && go(lost) === '[]', 'the club on its way through the ball is no leap, a head in plain sight stays, and so does one with nothing surer beside it');
  const seen = at([[-77, -49, 0.3, 0.97], [-73, -47, 0, 0.97], [-41, -89, 0.23, 0.97], [-42, -29, 0.25, 0.97], [-40, -31, 0.23, 0.97]]), slow = at(Array.from({ length: 30 }, (_, i) => [-80 + 0.5 * i + (i === 15 ? 3 : 0), -40, 0.5]));
  check(leaps(seen, 30).length === 0 && leaps(slow, 240).length === 0, 'nor is it taken from where its shaft is seen, or for a hair in slow motion');
}

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('all passed');
