// The checker (src/engine/odd.js): what jumps is flagged and put right, and a golfer's own fast moves are left alone.
import { checkBody, checkClub, whatWasOdd } from '../src/engine/odd.js';
import { LM } from '../src/engine/landmarks.js';
import { golfTurns } from '../src/util/math.js';

let bad = 0; const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); if (!c) bad++; };
const d = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), S = 400, cm = 178 / S;

// a swing from behind the hands: back in 0.75 s, a moment at the top, down in 0.25 s (the head past 40 m/s), through and round; a clubhead 1.1 m from the hands
const turnAt = (t) => { const e = (x) => x * x * (3 - 2 * x); if (t < 0) return 0; if (t < 0.75) return -4.2 * e(t / 0.75); if (t < 0.8) return -4.2; if (t < 1.05) return -4.2 + 4.2 * ((t - 0.8) / 0.25) ** 2; const u = (t - 1.05) / 0.6; return u < 1 ? 33.6 * 0.6 * (u - u * u + (u * u * u) / 3) : 33.6 * 0.2; };
function swing(fs, rest = 0.3, end = 0.7) {
  const n = Math.round((rest + 1.05 + end) * fs), club = [], clubDisp = [], said = [], truth = [];
  for (let k = 0; k < n; k++) {
    const a = turnAt(k / fs - rest), h = [300 + 25 * Math.sin(a * 0.45), 300 - 30 * (1 - Math.cos(a * 0.45))], q = [h[0] + (110 / cm) * Math.sin(-a), h[1] + (110 / cm) * Math.cos(a)];
    truth.push(q); club.push({ head: q.slice(), grip: h, seen: true }); clubDisp.push({ hands: h, grip: h, head: q.slice() }); said.push({ cand: [[...q, 0.97]], rays: [] });
  }
  return { tr: { club, clubDisp, cam: null, W: 900, H: 900 }, said, truth, fs, at: (t) => Math.round((rest + t) * fs) };
}
const check = (s) => checkClub(s.tr, s.said, S, s.fs, cm), put = (s, k, by, p) => { const q = [s.truth[k][0] + by[0] / cm, s.truth[k][1] + by[1] / cm]; s.tr.clubDisp[k].head = q; s.said[k] = { cand: p ? [[...q, p]] : [], rays: [] }; };

for (const fs of [30, 60, 120, 240]) {
  const s = swing(fs); ok(check(s).length === 0, `${fs} a second: nothing is flagged in a swing tracked right`);
  s.said.forEach((e, k) => { if (k % 3 === 1) e.cand = []; }); ok(check(s).length === 0, `${fs} a second: nor where the finder saw nothing in every third picture of it`);
}
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.1); const f = check(s); ok(f.length === 1 && f[0].a === k && f[0].b === k && d(s.tr.clubDisp[k].head, s.truth[k]) * cm < 6, 'a club that jumps 45 cm and back is flagged and put where it goes by'); ok(s.tr.club[k].mended && !s.tr.club[k].lost, '... and is still drawn'); }
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.3); s.said[k].cand.push([...s.truth[k], 0.5]); check(s); ok(d(s.tr.clubDisp[k].head, s.truth[k]) < 1e-6, 'when the finder is surer of the place where it goes by, that is where it is put'); }
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.3); s.said[k].cand.push([...s.truth[k], 0.1]); ok(check(s)[0].did === 'out' && s.tr.club[k].lost, 'when it is surer of the jump, but not sure, the club is left out'); }
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.6); const was = s.tr.clubDisp[k].head; ok(check(s)[0].did === 'kept' && s.tr.clubDisp[k].head === was && !s.tr.club[k].lost, 'and when it is sure enough of the jump, it is flagged and stays: the golfer may have done that'); }
{ const s = swing(30), k = s.at(0.3), o = s.truth[k], h = s.tr.clubDisp[k].hands || [o[0] - 50, o[1]]; s.tr.clubDisp[k].hands = h; s.tr.W = o[0] - Math.abs(o[0] - h[0]) * 0.02; s.tr.clubDisp[k].head = [h[0] + 1.4 * (o[0] - h[0]), h[1] + 1.4 * (o[1] - h[1])]; s.said[k].cand = [[...o, 0.9]]; const was = s.tr.clubDisp[k].head; check(s); ok(s.tr.clubDisp[k].head === was, 'a head outside the picture is not pulled in to where the shaft leaves it'); }
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.98); ok(check(s).length === 0, 'a jump the finder is as sure of as of what is round it is the golfer: left as it is'); }
{ const s = swing(120), k = s.at(-0.2); for (let j = 0; j < 7; j++) put(s, k + j, [30, -25], 0.96); const f = check(s); ok(f.length === 1 && [0, 3, 6].every((j) => d(s.tr.clubDisp[k + j].head, s.truth[k + j]) * cm < 1), 'at address the club does not jump to a shoe and back in a twentieth of a second, however sure the finder was'); }
{ const s = swing(30), k = s.at(0.98); put(s, k, [-120, -90], 0.1); const f = check(s); ok(f.length === 1 && f[0].did === 'out' && s.tr.club[k].lost, 'on the way down, where nobody can tell where it was, it is left out'); }
{ const s = swing(30), k = s.at(0.3); put(s, k, [-35, 30], 0.3); s.tr.club[k + 1].again = true; s.tr.clubDisp[k + 1].head = s.tr.clubDisp[k].head; s.said[k + 1] = { skip: true }; ok(check(s).length === 1, 'a picture that is the one before over again does not hide a jump'); ok(s.tr.club[k].lost || d(s.tr.clubDisp[k + 1].head, s.truth[k + 1]) * cm < 15, '... and goes along with what was put right'); }

// the body: an elbow and both wrists on the same swing, a knee that hardly moves, in metres
const js = [LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lknee], body = (fs) => Array.from({ length: Math.round(2 * fs) }, (_, k) => { const a = turnAt(k / fs - 0.3) * 0.45, w = [0.55 * Math.sin(a), 0.2, 1.35 - 0.6 * Math.cos(a)], e = [0.3 * Math.sin(a), 0.1, 1.35 - 0.3 * Math.cos(a)]; return [e, [e[0] - 0.1, e[1], e[2]], w, [w[0] + 0.05, w[1], w[2]], [0.1 + 0.03 * Math.sin(a), 0, 0.5]].map((p) => [...p, 0.9]); });
for (const fs of [30, 60, 240]) ok(checkBody(body(fs), js, 100, fs, { dims: 3 }).length === 0, `${fs} a second: nothing is flagged in a body tracked right`);
const jump = (fs, k) => { const b = body(fs); b[k][0] = [b[k][0][0] + 0.16, b[k][0][1] - 0.12, b[k][0][2], 0.9]; return b; };
{ const k = 24, b = jump(60, k), t = body(60), f = checkBody(b, js, 100, 60, { dims: 3 }); ok(f.length === 1 && f[0].j === LM.lel && f[0].a === k && f[0].b === k, 'an elbow that jumps 20 cm and back is flagged, and nothing else'); ok(d(b[k][0].slice(0, 3), t[k][0].slice(0, 3)) < 0.02 && b[k][0][3] === 0.9, '... and put back to within 2 cm'); }
ok(checkBody(jump(30, 12), js, 100, 30, { dims: 3 }).length === 0, '... but not with 30 pictures a second, where an arm can go there and back between two of them');
{ const feet = (up) => Array.from({ length: 120 }, (_, k) => { const on = k === 60 || k === 61; return [[0, 0, on && up ? 0.3 : 0.1, 0.9], [-0.05, 0, on ? 0.22 : 0.02, 0.9]]; }), look = (up) => checkBody(feet(up), [LM.lank, LM.lheel], 100, 60, { dims: 3 }); ok(look(false).length === 0, 'a heel that lifts by itself is the golfer'); ok(look(true).length === 2, '... one that jumps together with its ankle is not'); }
{ const b = body(60), t = body(60); for (const k of [100, 101]) b[k][4] = [0.35, 0, 0.5, 0.9]; const f = checkBody(b, js, 100, 60, { dims: 3 }); ok(f.length === 1 && f[0].j === LM.lknee && d(b[100][4].slice(0, 3), t[100][4].slice(0, 3)) < 0.01, 'a knee that swaps places for two pictures is put back'); }

// the chest turning on past 200 degrees open
{ const t = golfTurns([-150, -180, -199, -205, -221, -199, -180]); ok(t.every((x, i) => !i || Math.abs(x - t[i - 1]) < 31), 'a chest that turns past 200 degrees open does not read 160 closed in the next picture'); ok(golfTurns([362, 365])[0] === 2, '... and a turn counted once round too many is still put right'); }

ok(whatWasOdd([]) === null, 'nothing is said where nothing was flagged');
ok(whatWasOdd([{ what: 'club', did: 'kept' }]) === null, 'nor of a jump that may have been the golfer');
ok(whatWasOdd([{ what: 'club', did: 'moved' }, { what: 'body', j: LM.lel }]) === 'The tracking of the club and an elbow jumped for a moment, faster than a golfer can move, and was put right.', 'what was put right is said in a sentence');
ok(/left out there/.test(whatWasOdd([{ what: 'club', did: 'out' }])) && !/put right/.test(whatWasOdd([{ what: 'club', did: 'out' }])), 'and what was left out');
if (bad) { console.error(`${bad} failed`); process.exit(1); }
