// The skeleton drawn on the video (src/engine/onpicture.js): the solved body put back on the picture, and pulled to the body model's
// dots only where those are right.
import { DRAWN, bodyOnPicture, fitCamera, holding } from '../src/engine/onpicture.js';
import { bodyAt, drawnJoint } from '../src/ui/overlay.js';

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };

// a golfer of 1.80 m who turns a full turn back and through while the hands go round, in metres: across to the target, toward the ball, up
const N = 200, fs = 100, W = 720, H = 1280, D2R = Math.PI / 180;
const golfer = Array.from({ length: N }, (_, k) => {
  const u = k / (N - 1), turn = (u < 0.5 ? -90 * Math.sin(Math.PI * u) : -90 + 190 * (u - 0.5) * 2) * D2R, f = Array.from({ length: 33 }, () => [0, 0, 1, 1]);
  const pair = (l, r, half, z, y, a) => { f[l] = [half * Math.cos(a), y - half * Math.sin(a), z, 1]; f[r] = [-half * Math.cos(a), y + half * Math.sin(a), z, 1]; };
  pair(11, 12, 0.19, 1.42, 0.3, turn); pair(23, 24, 0.12, 0.95, 0, turn * 0.5); pair(25, 26, 0.16, 0.5, 0.1, 0); pair(27, 28, 0.2, 0.09, 0, 0); pair(29, 30, 0.2, 0.03, -0.06, 0); pair(31, 32, 0.22, 0.03, 0.18, 0);
  const h = [0.55 * Math.sin(turn), 0.35 * Math.cos(turn) + 0.1, 0.95 + 0.5 * (1 - Math.cos(turn))];
  f[15] = [...h, 1]; f[16] = [h[0] - 0.03, h[1] + 0.05, h[2] - 0.05, 1];
  for (const [e, s, w] of [[13, 11, 15], [14, 12, 16]]) f[e] = [0, 1, 2].map((c) => (f[s][c] + f[w][c]) / 2 - (c === 2 ? 0.05 : 0)).concat(1);
  return f;
});
// a camera with its own distance, aim and a little roll
const film = (view, dir, dist = 4.2, px = 330, aim = [0.05, 0.9], roll = 0.8 * D2R) => {
  const put = (q) => { const fo = view === 'fo', u = dir * (fo ? q[0] : q[1]) - aim[0], w = q[2] - aim[1], g = (px * dist) / (dist + (fo ? -q[1] : q[0])), a = u * g, b = -w * g; return [W / 2 + a * Math.cos(roll) - b * Math.sin(roll), H / 2 + a * Math.sin(roll) + b * Math.cos(roll)]; };
  return { put, true: golfer.map((f) => f.map(put)), px };
};
const cm = (p, q, px) => (Math.hypot(p[0] - q[0], p[1] - q[1]) / px) * 100;

for (const [view, dir] of [['fo', 1], ['dtl', 1], ['dtl', -1]]) {
  const C = film(view, dir), name = `${view === 'fo' ? 'face on' : 'from behind'}${dir < 0 ? ', the ball on the left' : ''}`;
  // the dots: right, but for a shoulder that goes up behind the neck for a fifth of a second, a hip that slips down as the swing starts, a
  // knee and an elbow the body model loses sight of now and then, and arms it swaps from left to right in the finish
  const other = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15 };
  const lm = C.true.map((f, k) => f.map((_, j) => {
    const p = f[k >= 160 ? other[j] ?? j : j], [x, y] = p;
    if (j === 12 && k >= 120 && k < 140) return [x, y - 0.25 * C.px, 0, 0.6];
    if (j === 24) return [x, y + 0.07 * C.px * Math.min(1, Math.max(0, (k - 10) / 20)), 0, 0.99];
    return [x, y, 0, j === 25 || j === 13 ? (k % 7 < 3 ? 0.05 : 0.3) : 0.95];
  }));
  const cal = { s: C.px * 1.05, x0: W / 2 + 6, groundY: H / 2 + 0.9 * C.px, dir, heightM: 1.8 }, v = { view, fs, addrK: 0, t: lm.map((_, k) => k / fs), cal, tr: { W, H, lm } };
  const { p } = fitCamera(golfer, lm, { view, W, H, cal });
  check(Math.abs(p[0] / C.px - 1) < 0.03, `${name}: the camera is found from the arms and legs (${(100 * (p[0] / C.px - 1)).toFixed(1)}% off in size)`);
  const out = bodyOnPicture(v, { F: golfer, heightM: 1.8 }), off = (j, a = 0, b = N) => { const i = DRAWN.indexOf(j); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, cm(out[k][i], C.true[k][j], C.px)); return m; };
  check(off(12, 118, 142) < 4, `${name}: a shoulder dot 25 cm too high is not followed (${off(12, 118, 142).toFixed(1)} cm)`);
  check(off(24) < 4, `${name}: a hip that slips 7 cm is held (${off(24).toFixed(1)} cm)`);
  check(Math.max(off(11, 165), off(12, 165), off(13, 165), off(14, 165)) < 5, `${name}: arms swapped in the finish are put back (${Math.max(off(11, 165), off(12, 165), off(13, 165), off(14, 165)).toFixed(1)} cm)`);
  check(DRAWN.every((_, i) => out.every((f) => f[i].every(Number.isFinite))), `${name}: every joint has a place in every frame`);
  // a lost knee must not jump: its steps from frame to frame stay as small as the real one's
  const i = DRAWN.indexOf(25), step = (P) => { let m = 0; for (let k = 2; k < N; k++) m = Math.max(m, Math.hypot(P(k)[0] - 2 * P(k - 1)[0] + P(k - 2)[0], P(k)[1] - 2 * P(k - 1)[1] + P(k - 2)[1])); return m; };
  check(step((k) => out[k][i]) < step((k) => C.true[k][25]) + 0.5, `${name}: a knee that is lost now and then is drawn without jumps`);
}

for (const view of ['fo', 'dtl']) { // the trail leg swings out after the hit and the solved body leaves it standing (r124): it is drawn where it is seen. A foot that is named on somebody else beside the golfer is not
  const C = film(view, 1), cal = { s: C.px, x0: W / 2, groundY: H / 2 + 0.9 * C.px, dir: 1, heightM: 1.8 }, i = [26, 28].map((j) => DRAWN.indexOf(j)), w = (k) => Math.max(0, Math.min(1, (k - 150) / 20));
  const go = (dx, dy) => { const lm = C.true.map((f, k) => f.map((p, j) => { const g = j === 26 ? 0.45 : j === 28 || j === 30 || j === 32 ? 1 : 0; return [p[0] + g * w(k) * dx * C.px, p[1] + g * w(k) * dy * C.px, 0, 0.95]; })), v = { view, fs, addrK: 0, t: lm.map((_, k) => k / fs), cal, tr: { W, H, lm } }; return { lm, out: bodyOnPicture(v, { F: golfer, heightM: 1.8 }) }; };
  const kick = go(-0.45, -0.12), e = cm(kick.out[190][i[1]], kick.lm[190][28], C.px); check(e < 12, `${view}: a leg that swings out 47 cm is followed (${e.toFixed(1)} cm from where it is seen)`);
  const lost = go(-0.5, -0.75), z = cm(lost.out[190][i[1]], C.true[190][28], C.px); check(z < 25, `${view}: a foot named at the height of the hip beside the golfer is not (${z.toFixed(1)} cm from the real one, the name 90)`);
}

{ // both hands hold the club: a wrist read at the clubhead and one at the belt are drawn on the grip, the elbows an arm's length from there (1 January, r024)
  const H = 400, row = DRAWN.map(() => [0, 0]); [[100, 100], [140, 100], [90, 160], [150, 160], [260, 60], [128, 206]].forEach((p, i) => { row[i] = p; }); const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), at = [130, 210], club = [{ hands: at }], o = holding([row], club, H)[0];
  check(d(o[4], at) < 0.0561 * H && o[5] === row[5] && o[3] === row[3], 'a wrist read at the clubhead is put on the grip, one that is there stays');
  check(d(o[2], o[0]) < 0.196 * H && d(o[2], o[4]) < 0.17 * H, `its elbow lies an arm's length from the shoulder and the wrist (${d(o[2], o[0]).toFixed(0)} and ${d(o[2], o[4]).toFixed(0)} of ${H} pixels)`);
  check(holding([row], [null], H)[0] === row && holding([row], null, H)[0] === row, 'where no club is drawn nothing is moved');
}

{ // what the overlay draws from: the solved joints, seen or not, and without them the dots as before
  const lm = [Array.from({ length: 33 }, (_, j) => [j, j, 0, 0.05])], d = [DRAWN.map((j) => [100 + j, 200 + j])];
  const f = bodyAt({ lm, bodyDisp: d }, 0), g = bodyAt({ lm, shDisp: { 0: { 11: [7, 8, 0, 0.9] } } }, 0);
  check(f[25][0] === 125 && f[25][1] === 225 && f[25][3] > 0.5 && f[7][0] === 7, 'the drawing takes the solved joints and always shows them');
  check(g[11][0] === 7 && g[25][3] === 0.05, 'a swing saved before keeps its dots');
  // a knee seen two frames in three, an elbow one in three: the one is drawn throughout, the other not at all, neither blinks
  const old = { lm: Array.from({ length: 30 }, (_, k) => Array.from({ length: 33 }, (_, j) => [0, 0, 0, j === 25 ? (k % 3 ? 0.6 : 0.05) : j === 13 ? (k % 3 ? 0.05 : 0.6) : 0.9])) }, all = (j) => new Set(old.lm.map((_, k) => drawnJoint(old, k, j)));
  check(all(25).size === 1 && all(25).has(true) && all(13).size === 1 && all(13).has(false), 'without a solved body no arm or leg blinks');
}

console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
