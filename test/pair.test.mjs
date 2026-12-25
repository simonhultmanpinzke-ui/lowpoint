// Two phones on the same swing (src/engine/pair.js): placed to each other and their clocks matched from what both of them see.
import { LM } from '../src/engine/landmarks.js';
import { handsOfPair, offPicture, onPhone, pairPhones } from '../src/engine/pair.js';

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 + (seed = (seed * 16807) % 2147483647) / 2147483647 + (seed = (seed * 16807) % 2147483647) / 2147483647 - 1.5) * 2;
const D = 180 / Math.PI, len = 1.12, W = 720, H = 1280, T = 1.3;

// a golfer whose hands and club go back and through, at any moment t (seconds), in metres: to the target, toward the ball, up
const swing = (t) => {
  const u = Math.max(0, Math.min(1, t / T)), ph = u < 0.7 ? -Math.PI * 0.5 * (1 - Math.cos((Math.PI * u) / 0.7)) : -Math.PI + 2 * Math.PI * ((u - 0.7) / 0.3) ** 1.6, a = ph * 0.62, tilt = 0.75;
  const ring = (r, x) => [r * Math.sin(x), 0.1 + r * Math.cos(x) * Math.cos(tilt), 1.35 - r * Math.cos(x) * Math.sin(tilt)], hand = ring(0.62, a), d = [Math.sin(ph * 1.15), Math.cos(ph * 1.15) * Math.cos(0.95), -Math.cos(ph * 1.15) * Math.sin(0.95)], f = Array.from({ length: 33 }, () => [0, 0, 1, 1]), set = (j, p) => { f[j] = [...p, 1]; };
  const turn = a * 0.7, sh = (s) => [s * 0.19 * Math.cos(turn), 0.12 - s * 0.19 * Math.sin(turn), 1.42]; set(LM.lsh, sh(1)); set(LM.rsh, sh(-1)); set(LM.lwr, hand.map((v, c) => v + d[c] * -0.03)); set(LM.rwr, hand.map((v, c) => v + d[c] * 0.03));
  for (const [e, s, w] of [[LM.lel, LM.lsh, LM.lwr], [LM.rel, LM.rsh, LM.rwr]]) set(e, [0, 1, 2].map((c) => (f[s][c] + f[w][c]) / 2 - (c === 2 ? 0.07 : 0)));
  for (const [s, k, an] of [[1, LM.lknee, LM.lank], [-1, LM.rknee, LM.rank]]) { set(k, [s * 0.16 + 0.03 * Math.sin(ph), 0.12, 0.5]); set(an, [s * 0.2, 0, 0.09]); }
  return { f, hand, d, head: hand.map((v, c) => v + len * d[c]) };
};
// p as fitCamera has it: pixels a metre, distance, turned sideways, down, height, roll, how far round the golfer
const film = (view, p, fs, t0, noise) => {
  const n = Math.floor((T + 0.1) * fs), at = (q) => { const e = onPhone(p, q, view === 'fo', 1, W, H); return [e[0] + rnd() * noise * p[0], e[1] + rnd() * noise * p[0]]; }, S = Array.from({ length: n }, (_, i) => swing(t0 + i / fs));
  return { view, dir: 1, W, H, fs, t0, true: p, lm: S.map((s) => s.f.map((q) => [...at(q), 0, 0.95])), club: S.map((s) => ({ hands: at(s.hand), head: at(s.head), seen: true, conf: 1 })), S };
};

for (const [name, fo, dtl, off] of [
  ['phones 12 and 9 degrees out of line, clocks 6 ms apart', [230, 4.4, 0.05, 0.03, 1.3, 0.01, 0.21], [250, 5.1, -0.04, 0.02, 1.2, -0.01, -0.16], 0.006],
  ['one near and low, one far off, clocks 7 ms apart the other way', [260, 3.2, -0.03, -0.04, 0.9, 0, -0.14], [215, 5.6, 0.02, 0.05, 1.5, 0.01, 0.1], -0.007],
]) {
  const M = film('fo', fo, 120, 0, 0.012), O = film('dtl', dtl, 120, 0.003, 0.012), t = M.S.map((_, k) => k / 120), F = M.S.map((s) => s.f.map((q) => [q[0] + 0.015 * rnd(), q[1] + 0.015 * rnd(), q[2] + 0.015 * rnd(), 1]));
  // each phone as it would be taken to stand on its own: nearly straight on, at a usual distance; the second one's clock off by a little
  const own = (v) => [v.true[0] * 1.02, 3.9, 0, 0.02, 1.15, 0, v.true[6] * 0.4], at = (k) => (k / 120 - O.t0 - off) * O.fs, views = [{ ...M, phone: own(M), at: (k) => k }, { ...O, phone: own(O), at }];
  const R = pairPhones({ t, F, views, from: 2, to: t.length - 14, len });
  check(R && Math.abs(R.clock - off) < 0.001, `${name}: the clocks are matched to a millisecond (${R ? ((R.clock - off) * 1000).toFixed(2) : '-'} ms off)`);
  const rel = R ? (R.phones[0][6] - R.phones[1][6] - fo[6] + dtl[6]) * D : NaN; check(Math.abs(rel) < 4, `${name}: and the angle between them found (${rel.toFixed(1)} degrees off, ${((own(M)[6] - own(O)[6] - fo[6] + dtl[6]) * D).toFixed(1)} before)`);
  if (!R) continue;
  // with the phones right, the hands come out where they are though the golfer was read 5 cm off
  const right = [{ ...M, phone: fo, at: (k) => k }, { ...O, phone: dtl, at: (k) => (k / 120 - O.t0) * O.fs }], off5 = F.map((f) => f.map((q) => [q[0] + 0.04, q[1] - 0.03, q[2], 1])), hs = handsOfPair({ t, F: off5, views: right }), miss = hs.map((h, k) => Math.hypot(...h.map((x, c) => x - M.S[k].hand[c]))).slice(4, -14).sort((a, b) => a - b);
  check(miss[Math.floor(miss.length * 0.9)] < 0.035, `${name}: the hands from both pictures (9 in 10 within ${(miss[Math.floor(miss.length * 0.9)] * 100).toFixed(1)} cm, from 5 cm off)`);
  // the 3D clubhead against the two pictures, at the ball: right on them, and said when it is not
  const k7 = 140, ok = offPicture(M.S.map((s) => s.head), right, k7), wrong = offPicture(M.S.map((s) => [s.head[0], s.head[1] - 0.4, s.head[2]]), right, k7);
  check(ok.every((x) => x.miss < 0.05), `${name}: the true clubhead lands on both pictures`); check(wrong.find((x) => x.view === 'dtl').miss > 0.3, `${name}: one 40 cm too near the golfer is caught by the camera behind`);
  const out = offPicture(M.S.map((s) => s.head), right, 130); check(Number.isNaN(out[0].miss) && out[1].miss < 0.05, `${name}: a camera the clubhead has left the picture of has no say`);
}
// too little to go by: say so rather than guess
{ const M = film('fo', [230, 4, 0, 0, 1.1, 0, 0], 120, 0, 0.01), O = film('dtl', [230, 4, 0, 0, 1.1, 0, 0], 120, 0, 0.01); O.club.forEach((c) => { c.seen = false; }); check(pairPhones({ t: M.S.map((_, k) => k / 120), F: M.S.map((s) => s.f), views: [{ ...M, phone: M.true, at: (k) => k }, { ...O, phone: O.true, at: (k) => k }], from: 0, to: 150, len }) === null, 'without the clubhead in the second film the phones are left as they were'); }

console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
