// The club found in the pictures (src/engine/clubnet.js, clubeye.js), the hands on it (hands.js) and a phone that moves (steady.js).
import { clubSeenPath } from '../src/engine/smooth.js';
import { readFileSync } from 'node:fs';
import { cutter, lookFor, makeNet, peaks } from '../src/engine/clubnet.js';
import { ClubEye, clubAtAddress, dropScenery, fromTheFirst, handsOnClub, handsOnShaft, itsShadow, lastAtRest, notOurs, notYet, shownAgain } from '../src/engine/clubeye.js';
import { flying, headPath, oneWitness, outline } from '../src/engine/clubhead.js';
import { bodyPx, steadyHands } from '../src/engine/hands.js';
import { cameraPath, toFrame } from '../src/engine/steady.js';

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };
const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646)(7), D2R = Math.PI / 180;

// ---------- a drawn golfer: 240 pixels tall, hands at the waist, the club at any angle ----------
const W = 400, H = 400, S = 240, FEET = [200, 340];
const scene = (() => { // soft, uneven light and a horizon
  const g = new Float32Array(W * H), wave = Array.from({ length: 24 }, () => [rnd() * 0.09, rnd() * 0.09, rnd() * 6.3, 3 + 5 * rnd()]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = y > 260 ? 105 : 165; for (const [a, b, c, h] of wave) v += h * Math.sin(a * x + b * y + c); g[y * W + x] = v; }
  return g;
})();
function draw(hands, th, { club = true } = {}) {
  const g = Float32Array.from(scene), line = (a, b, r, v) => { const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0]) + r + 1)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1]) + r + 1)), dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)), d = Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy), w = Math.max(0, Math.min(1, r + 0.5 - d)); g[y * W + x] = g[y * W + x] * (1 - w) + v * w; } };
  const hip = [200, 215], neck = [204, 130]; line(hip, [190, 278], 11, 60); line([190, 278], [186, 336], 8, 60); line(hip, [212, 278], 11, 55); line([212, 278], [216, 336], 8, 55); line(hip, neck, 17, 200); line([206, 108], [206, 108], 14, 150); line(neck, hands, 7, 190);
  const head = [hands[0] + 0.52 * S * Math.cos(th), hands[1] + 0.52 * S * Math.sin(th)];
  if (club) { line([hands[0] - 10 * Math.cos(th), hands[1] - 10 * Math.sin(th)], [hands[0] + 0.2 * S * Math.cos(th), hands[1] + 0.2 * S * Math.sin(th)], 1.6, 30); line(hands, head, 0.9, 235); line([head[0] - 4, head[1]], [head[0] + 4, head[1] + 1], 4, 240); }
  return { g: Uint8Array.from(g, (v) => Math.max(1, Math.min(255, v + 4 * (rnd() - 0.5)))), head };
}
{
  const net = await makeNet(readFileSync(new URL('../models/club.wasm', import.meta.url))), cut = cutter(W, H, net.n), off = [], sure = [];
  const bare = Uint8Array.from(scene, (v) => Math.max(1, v)), at = (i) => [[232 - 30 * Math.cos(i / 3), 214 - 16 * i], (50 - 34 * i) * D2R];
  for (let i = 0; i < 6; i++) { const P = [i, i - 0.3, i + 0.3].map((j) => draw(...at(j))), h = at(i)[0], L = lookFor(net, cut, [...P.map((p) => p.g), bare], h[0], h[1], S), p = peaks(L, L.head)[0]; off.push(p ? Math.hypot(p.x - P[0].head[0], p.y - P[0].head[1]) / S : 9); sure.push(p?.p || 0); }
  check(off.filter((d) => d < 0.05).length >= 5, `the clubhead of a drawn golfer is found (off by ${off.map((d) => (100 * d).toFixed(1)).join(', ')} % of the height, sure ${sure.map((p) => p.toFixed(2)).join(', ')})`);
  const h = at(1)[0], L = lookFor(net, cut, [draw(h, 0, { club: false }).g, draw(h, 0, { club: false }).g, draw(h, 0, { club: false }).g, bare], h[0], h[1], S), none = peaks(L, L.head)[0]?.p || 0;
  check(none < 0.5, `with no club there it is not sure of one (${none.toFixed(2)})`);
  // a film that opens on a black picture: what is laid beside the first ones shows nothing of the scene
  const K = [1, 2, 3].map((i) => { const P = [i, i + 0.3].map((j) => draw(...at(j))), c = at(i)[0], L = lookFor(net, cut, [P[0].g, new Uint8Array(W * H).fill(1), P[1].g, bare], c[0], c[1], S), p = peaks(L, L.head)[0]; return p ? Math.hypot(p.x - P[0].head[0], p.y - P[0].head[1]) / S : 9; });
  check(K.every((d) => d < 0.05), `a black picture beside a frame does not blind it (off by ${K.map((d) => (100 * d).toFixed(1)).join(', ')} % of the height)`);
  const all = [L.head, L.hosel, L.butt].every((m) => Math.abs(m.p.reduce((a, b) => a + b, 0) + m.off - 1) < 1e-3); check(all, 'what it says of every place adds up to one');
}

{ // the pictures laid beside a frame to see what moves: a few before and after it, in slow motion
  const eye = (G) => { const e = new ClubEye({ W, H, S }); for (const g of G) e.keep(g); return e; }, club = (k) => draw([232 - 2 * k, 214 - 3 * k], (50 - 6 * k) * D2R).g, n = 16, F = Array.from({ length: n }, (_, k) => club(k)), which = (e, k, d) => e.G.indexOf(e.beside(k, d));
  // lamps go on and off a hundred times a second, film at 240: every other picture is a tenth darker, near the lamp more than that; of two lamps one goes on as the other goes off
  for (const [lit, what] of [[(x) => 0.94 - 0.12 * x, 'under a lamp that flickers'], [(x) => 1.1 - 0.2 * x, 'between two, one on when the other is off']]) {
    const e = eye(F.map((g, k) => (k % 2 ? g.map((v, i) => Math.max(1, Math.min(255, v * lit((i % W) / W)))) : g))), odd = []; for (let k = 5; k < n - 5; k++) for (const d of [-5, 5]) { const j = which(e, k, d); odd.push((j - k) % 2 !== 0 || Math.abs(j - k) < 4 || Math.sign(j - k) !== Math.sign(d)); }
    check(!odd.some(Boolean), `${what} a frame is laid beside one in the same light (${odd.filter(Boolean).length} of ${odd.length} are not)`);
  }
  // a film of 60 pictures a second brought to 120 shows each of them twice: the copy shows nothing that moves
  const twice = eye(F.map((_, k) => F[k >> 1])), one = eye(F), other = [twice, one].map((e) => { let c = 0; for (let k = 3; k < n - 3; k++) for (const d of [-3, 3]) if (e.beside(k, d) !== e.G[k + d]) c++; return c; });
  check(!other[0] && !other[1], `in steady light it is the picture asked for, never a nearer one that looks more like it (${other.join(' and ')} are not)`);
}

{ // the ball lies there all the time, the clubhead comes to it: what is new at a place, against the scene while the hands were up
  const spot = [330, 300], put = (g, r, v) => { const o = Uint8Array.from(g); for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) o[(spot[1] + y) * W + spot[0] + x] = v; return o; }, n = 24, up = (k) => k >= 6 && k < 16, h = (k) => (up(k) ? [240, 140] : [230, 216]);
  const e = new ClubEye({ W, H, S }), H0 = Array.from({ length: n }, (_, k) => h(k)), lm = H0.map(() => { const f = Array.from({ length: 33 }, () => [200, 200, 0, 1]); for (const j of [11, 12]) f[j] = [204, 134, 0, 1]; for (const j of [23, 24]) f[j] = [200, 215, 0, 1]; return f; });
  for (let k = 0; k < n; k++) { const g = put(draw(h(k), 0, { club: false }).g, 3, 250); e.keep(k === 20 || k < 5 ? put(g, 7, 40) : g); } const u = e.lawn(lm, H0, 30), at = { x: spot[0] + 0.5, y: spot[1] + 0.5 };
  check(u?.to === 16 && e.differs(18, at, u.plate) < 6 && e.differs(20, at, u.plate) > 9, `where the ball lies nothing is new (${u && e.differs(18, at, u.plate)} greys), until the clubhead is there (${u && e.differs(20, at, u.plate)})`);
  check(e.lawn(lm, H0.map(() => [230, 216]), 30) === null, 'hands that never go up leave nothing to hold it against');
}

{ // slow motion: where the hands stand nearly still and the club goes round fast, or is not found, the pictures between two looks are looked at too
  const fs = 240, n = 160, e = new ClubEye({ W, H, S }), blank = draw([240, 140], 0, { club: false }).g, done = new Set(), lost = (k) => k >= 120 && k <= 128; for (let k = 0; k < n; k++) e.keep(blank);
  const hand = (k) => [220 + 0.3 * k, 140], a = (k) => (k < 60 ? 0 : k > 80 ? 2.4 : 0.12 * (k - 60)), lm = Array.from({ length: n }, (_, k) => { const h = hand(k), f = Array.from({ length: 33 }, () => [200, 200, 0, 1]); for (const j of [11, 12]) f[j] = [204, 134, 0, 1]; for (const j of [23, 24]) f[j] = [200, 215, 0, 1]; for (const j of [15, 16]) f[j] = [...h, 0, 1]; for (const j of [25, 26]) f[j] = [200, 269, 0, 1]; for (const j of [27, 28]) f[j] = [200, 323, 0, 1]; return f; });
  e.see = (net, k, c) => { done.add(k); const h = hand(k), x = h[0] + 0.5 * S * Math.cos(a(k)), y = h[1] + 0.5 * S * Math.sin(a(k)); return { hands: c, eye: true, cand: [{ x, y, p: lost(k) ? (k === 125 ? 0.8 : 0.3) : 0.97 }], butt: [], hosel: [], out: null }; };
  const E = await e.look(null, lm, fs), part = (from, to) => { let m = 0; for (let k = from; k <= to; k++) if (done.has(k)) m++; return m / (to - from + 1); };
  check(part(62, 78) === 1, `slow motion: the club goes round while the hands stand still, every picture of that is looked at (${Math.round(100 * part(62, 78))} %)`);
  check(part(120, 128) === 1, `and so is every picture where the club is not found (${Math.round(100 * part(120, 128))} %)`);
  check(E[125].eye && !E[122].eye && !E[127].eye, 'but only the one that finds it there counts, not those that are no surer than the looks round them');
  check(part(5, 55) < 0.3 && part(85, 112) < 0.3, `where nothing much goes on sixty a second are enough (${Math.round(100 * part(5, 55))} and ${Math.round(100 * part(85, 112))} %)`);
}

{ // a golfer on the mat behind swings too: for a tenth of a second that club is named, as surely as ours, while our shaft still points where it did (r239)
  const S0 = 240, HD = [200, 100], u = (d) => [Math.cos(d * D2R), Math.sin(d * D2R)], at = (d, r, p) => ({ x: HD[0] + r * u(d)[0], y: HD[1] + r * u(d)[1], p }), ray = (d, p = 0.97) => ({ from: HD, u: u(d), to: 80, q: 1.7, p });
  const ours = (k) => -17 + 0.4 * k, make = (theirs) => Array.from({ length: 30 }, (_, k) => (k % 2 ? { hands: HD, skip: true, cand: [] } : { hands: HD, eye: true, cand: k >= 12 && k < 20 ? theirs(k) : [at(ours(k), 130, 0.97)] }));
  let asked = 0; const E1 = make(() => [at(26, 105, 0.97), at(ours(12), 130, 0.05)]), was = notOurs(E1, (k) => { asked++; return [ray(ours(k) + 2)]; }, S0, 120), hit = E1.filter((e) => e.cand[0]?.other).length;
  check(was === 4 && hit === 4 && E1.every((e, k) => k % 2 || (k >= 12 && k < 20) === !!e.cand[0].other), `another golfer's club is known by our own shaft, which is still where it was (${hit} of 4 looks, ${asked} asked for the shaft)`);
  const E2 = make(() => [at(26, 105, 0.97)]), gone = notOurs(E2, () => [], S0, 120); check(gone === 0, 'where our shaft is not seen any more nothing is taken away');
  const E3 = make((k) => [at(26 + k, 130, 0.97)]), swung = notOurs(E3, (k) => [ray(k < 20 ? 26 + k : ours(k))], S0, 120); check(swung === 0, 'nor where the shaft has gone there as well: that is our club, and it was fast');
  const E4 = make((k) => [at(26, 130, 0.97)]), both = notOurs(E4, (k) => [ray(26), ray(ours(k))], S0, 120); check(both === 0, 'nor where there is a line to the new place too');
  const E5 = Array.from({ length: 40 }, (_, k) => ({ hands: HD, eye: true, cand: [at(-160 + 9 * k, 130, 0.97)] })), fast = notOurs(E5, (k) => [ray(-160 + 9 * k)], S0, 240); check(fast === 0, 'and the club on its way down is left alone');
}

{ // the club goes back and up, its shadow along the grass: at first the finder names both, then the shadow alone (a film of 480 pictures a second: the line went along the grass for a tenth of a second)
  const S0 = 650, fs = 240, n = 70, u = (k) => Math.max(0, k - 12) / 58, club = (k) => [370 - 130 * u(k), 740 - 330 * u(k)], shade = (k) => [368 - 140 * u(k), 775 + 20 * u(k)];
  const look = (k, pc, ps) => ({ eye: true, hands: [240, 465], cand: [[club(k), pc], [shade(k), ps]].filter(([, p]) => p > 0).map(([[x, y], p]) => ({ x, y, p })).sort((a, b) => b.p - a.p) }), film = (f) => Array.from({ length: n }, (_, k) => (k % 2 ? { skip: true, hands: [240, 465], cand: [] } : look(k, ...f(k))));
  const E = film((k) => (k < 12 ? [0.96, 0] : k < 34 ? [0.7, 0.28] : k < 44 ? [0.13, 0.85] : k < 60 ? [0, 0.96] : [0.95, 0.03])), m = itsShadow(E, S0, fs), named = E.filter((e, k) => e.eye && k >= 34 && k < 60);
  check(m >= named.length && named.every((e) => e.cand[0].other), `the shadow of the club is known by having been seen beside the clubhead (${named.filter((e) => e.cand[0].other).length} of ${named.length} looks)`);
  check(E.every((e, k) => !e.eye || e.cand.every((c) => !c.other || Math.abs(c.y - shade(k)[1]) < 1)), 'and the clubhead is never taken for it');
  // the other way round: the shadow alone is named first, the head only later
  const R = film((k) => (k < 12 ? [0.97, 0] : k < 34 ? [0.03, 0.95] : k < 46 ? [0.92, 0.07] : [0.97, 0])), r = itsShadow(R, S0, fs), first = R.filter((e, k) => e.eye && k >= 24 && k < 34);
  check(r > 0 && first.every((e) => e.cand.find((c) => c.p === 0.95).other) && R.every((e, k) => e.cand.every((c) => !c.other || Math.abs(c.y - shade(k)[1]) < 1)), 'nor does it help the shadow to be named first, with the clubhead found only later');
  { // a picture 30 times a second: two looks and the shadow is a hand's length off, and it is known by then
    const Q = Array.from({ length: 14 }, (_, k) => ({ eye: true, hands: [240, 465], cand: [{ x: 370 - 20 * Math.max(0, k - 5), y: 740 - 45 * Math.max(0, k - 5), p: k < 8 ? 0.97 : 0.1 }, ...(k > 5 ? [{ x: 368 - 24 * (k - 5), y: 775, p: k < 8 ? 0.2 : 0.9 }] : [])] })); itsShadow(Q, S0, 30);
    check(Q[8].cand[1].other && Q[9].cand[1].other && !Q.some((e) => e.cand[0].other), 'where two looks have to do, the shadow is known as soon as it is well away from the clubhead');
  }
  const M = film((k) => [0.97, k === 40 ? 0.02 : 0]); check(itsShadow(M, S0, fs) === 0, 'one faint sight of something below the clubhead takes nothing away');
  const W = film((k) => { const up = 12 + 20 * Math.sin((Math.PI * k) / n); return k < 12 || k > 58 ? [0.95, 0] : [0.6 + up / 100, 0.1]; }).map((e, k) => ({ ...e, cand: e.cand.map((c) => ({ ...c, x: 370, y: c.p > 0.5 ? 740 - 40 * Math.sin((Math.PI * k) / n) : 770 })) }));
  check(itsShadow(W, S0, fs) === 0, 'a waggle, the club lifted a little and put down again, leaves everything as it is');
  const B = film((k) => (k < 12 ? [0.96, 0] : [0.7, 0.28])).map((e, k) => ({ ...e, cand: e.cand.map((c) => (c.p < 0.5 ? { ...c, y: club(k)[1] - 60 } : c)) })); check(itsShadow(B, S0, fs) === 0, 'nor is something above the clubhead its shadow');
}

{ // the network is shown the pictures before and after too: where the club goes far between them it now and then names where it was, or will be
  const S0 = 240, at = (x, p) => ({ x, y: 100, p }), film = (mid) => [at(100, 0.97), at(100, 0.97), mid, at(320, 0.97), at(330, 0.97)].map((c) => ({ eye: true, hands: [200, 200], cand: [c] })), other = (mid) => { const E = film(mid); return [notYet(E, S0, 30), E.map((e) => !!e.cand[0].other)]; };
  check(other(at(102, 0.6))[0] === 1 && other(at(102, 0.6))[1][2] && other(at(318, 0.6))[1][2], 'where the head was in the picture before, or is in the one after, is not where it is in between');
  check(other(at(210, 0.6))[0] === 0 && other(at(102, 0.95))[0] === 0, 'a place on the way is left alone, and so is one it is sure of');
  const still = [100, 100, 101, 103, 104].map((x, k) => ({ eye: true, hands: [200, 200], cand: [at(x, k === 2 ? 0.6 : 0.97)] })); check(notYet(still, S0, 30) === 0, 'nor does a club that hardly moves lose anything');
}

{ // named in one place look after look and never for sure: one witness. The head held still in the finish, seen ever less well, is another matter (31 December, r045 and r195)
  const L0 = 200, film = (f, n, every = 1) => { const E = Array.from({ length: n * every }, (_, k) => (k % every ? { skip: true, cand: [] } : { eye: true, cand: f(k / every).map(([x, y, p]) => ({ x, y, p })) })), looks = E.map((e, k) => (e.eye ? k : -1)).filter((k) => k >= 0); return (i, fs, j = 0) => oneWitness(E, looks, i, E[looks[i]].cand[j], L0, fs); };
  const cap = film((k) => [[300 + (k % 2), 90, 0.5]], 20), brief = film((k) => (k === 9 || k === 10 ? [[300, 90, 0.5]] : []), 20); check(cap(10, 60) < 0.25 && brief(9, 60) > 0.95, `a cap taken for the clubhead in twenty looks on end counts little in each (${cap(10, 60).toFixed(2)}), one named for a moment in full (${brief(9, 60).toFixed(2)})`);
  const held = film((k) => [[300, 90 + 0.8 * k, Math.max(0.3, 0.97 - 0.05 * k)], [400, 300, 0.2]], 24), drift = film((k) => [[300, 90 + 9 * k, k ? 0.6 : 0.97]], 5); check(held(22, 60) === 1 && held(22, 60, 1) < 0.25, `the head held in the finish, once seen for sure, keeps its say while it sinks and fades (${held(22, 60).toFixed(2)}), what stands beside it does not (${held(22, 60, 1).toFixed(2)})`);
  check(drift(4, 30) === 1, 'in film of 30 pictures a second it may sink further from one to the next');
}

{ // the hands hold the shaft: where it is plain to see and passes them by, look after look, they are on it (in the finish the golfer hides them)
  const S0 = 240, n = 40, H0 = Array.from({ length: n }, () => [200, 100]), line = (d, q = 0.8) => ({ head: [320, 100 + d], grip: [200, 100 + d], neck: [320, 100 + d], q }), E = (f) => H0.map((h, k) => (k % 2 ? { hands: h, skip: true, cand: [] } : { hands: h, eye: true, cand: [{ x: 320, y: 100 + (f(k)?.d ?? 0), p: 0.97 }], shaft: f(k) ? [line(f(k).d, f(k).q)] : [] }));
  const A = handsOnShaft(H0, E((k) => (k >= 10 && k < 30 ? { d: 30 } : { d: 5 })), S0, 60); check(A[20] && A[21] && Math.abs(A[20][1] - 118) < 0.5 && Math.abs(A[21][1] - 118) < 0.5 && Math.abs(A[20][0] - 200) < 0.5, `hands 22 cm beside the shaft are put by it, in the pictures not looked at too (${A[20]?.[1].toFixed(1)}, ${A[21]?.[1].toFixed(1)}; the shaft at 130)`);
  check(!A[2] && !A[38], 'where they are on it to within a wrist they stay'); check(handsOnShaft(H0, E((k) => (k === 20 ? { d: 30 } : { d: 5 })), S0, 60).every((h) => !h), 'and one look alone moves nothing');
  check(handsOnShaft(H0, E((k) => ({ d: 30, q: 0.4 })), S0, 60).every((h) => !h), 'nor does a line that is hardly there');
}

{ // a sign in the background lights up again and again, the club goes by
  const n = 40, H0 = Array.from({ length: n }, (_, k) => [200 + 4 * k, 200 - 3 * k]), club = (k) => ({ x: 200 + 9 * k, y: 300 - 5 * k, p: k % 5 ? 0.6 : 0.95 }), sign = (p) => ({ x: 330 + rnd(), y: 120 + rnd(), p });
  const E = H0.map((h, k) => ({ eye: true, hands: h, cand: k % 4 === 0 ? [sign(0.4), club(k)] : [club(k)] })); dropScenery(E, H0, S);
  check(E.every((e, k) => e.cand.length === 1 && e.cand[0].x === club(k).x), 'a thing in the background that looks like a clubhead is taken out, the club stays');
  const F = H0.map((h, k) => ({ eye: true, hands: h, cand: k % 4 === 0 ? [sign(k === 20 ? 0.97 : 0.4)] : [] })); dropScenery(F, H0, S);
  check(F.filter((e) => e.cand.length).length === 10, 'a place where the clubhead was plain to see once is kept');
}

{ // over the shoulder the club comes to rest, and what goes by what moves loses it there (31 December, r145): it is followed by what it looks like
  const n = 44, fs = 30, rest = 32, h = [215, 150], ang = (k) => (k < rest ? -170 + 7.5 * k : 70 + 0.2 * (k - rest)) * D2R, F = Array.from({ length: n }, (_, k) => draw(h, ang(k))), at = (k) => F[k].head, e = new ClubEye({ W, H, S }), odd = (k) => ({ x: 60 + 5 * (k % 7), y: 90 + 9 * (k % 5), p: 0.3 }); F.forEach((f, k) => e.keep(k === 38 ? f.g.map((v, i) => 90 + (i % 50)) : f.g)); // (one of them spoilt)
  const film = (named) => F.map((_, k) => ({ eye: true, hands: h, cand: [...(named(k) ? [{ x: at(k)[0], y: at(k)[1], p: named(k) }] : []), odd(k)].sort((a, b) => b.p - a.p) })), there = (k, c) => e.shows(k, c, 0.03 * S) && e.differs(k, c) >= 12, off = (E, k) => { const c = E[k].cand[0]; return Math.hypot(c.x - at(k)[0], c.y - at(k)[1]) / S; };
  const faint = (k) => (k <= rest + 2 ? 0.97 : k === 37 || k === 40 ? 0.2 : 0), A = film(faint); e.stillThere(A, fs, there); check(A.slice(rest + 3).every((x, i) => x.cand[0].p >= 0.9 && off(A, rest + 3 + i) < 0.02), `seen as it comes to rest and hardly again: it is still there ${((n - 1 - rest - 2) / fs).toFixed(2)} s on (off by ${(100 * off(A, n - 1)).toFixed(1)} % of the height)`);
  const N = film((k) => (k <= rest + 2 ? 0.97 : 0)); check(e.stillThere(N, fs, there) === 0, 'not when nothing names it there any more: turf, or a mark on the grass, stays where it is too'); const V = film(faint); for (let k = 41; k < n; k++) V[k].cand.unshift({ x: 90, y: 300, p: 0.6 }); e.stillThere(V, fs, there); check(off(V, 40) < 0.02 && V[42].cand[0].x === 90, 'nor on from where something else is named instead');
  const often = (p) => (k) => ([33, 35, 36, 39, 43].includes(k) ? p : 0), B = film(often(0.8)); e.stillThere(B, fs, there); check([34, 37, 38, 41].every((k) => B[k].cand[0].p >= 0.9 && off(B, k) < 0.02), 'never seen for sure, but named again and again in one place where the scene shows nothing: that is it, in between too');
  const onIt = film(often(0.8)).map((x, k) => ({ ...x, hands: at(k) })); check(e.stillThere(onIt, fs, there) === 0, 'on the hands it is the glove');
  const C = film((k) => ([33, 43].includes(k) ? 0.8 : 0)); check(e.stillThere(C, fs, there) === 0, 'named there twice is not enough'); const D = film((k) => (k === 14 || k === 15 ? 0.97 : 0)), v = new ClubEye({ W, H, S }), dot = at(15).map(Math.round);
  for (let k = 0; k < n; k++) { const g = F[k].g.slice(); if (k >= 6 && k < 22) for (let y = -5; y <= 5; y++) for (let x = -7; x <= 7; x++) g[(dot[1] + y) * W + dot[0] + x] = 238; v.keep(g); } check(v.stillThere(D, fs, there) === 0, 'a club that flies by a light thing is not taken to have been there before, or to stay');
  const K = film(often(0.8)); check(e.stillThere(K, fs, () => false) === 0, 'and what is part of the scene, or of the golfer, is not taken for it however often it is named');
}

{ // the club held still in the finish while the arms are read somewhere else (1 January, r145, in front of a crowd): its shaft, added up over the pictures, says where the hands are
  const n = 44, fs = 30, rest = 32, h = [215, 150], ang = (k) => (k < rest ? -170 + 7.5 * k : 70) * D2R, F = Array.from({ length: n }, (_, k) => draw(h, ang(k))), e = new ClubEye({ W, H, S }); F.forEach((f) => e.keep(f.g)); const wrong = [h[0] - 42, h[1] + 16], off = (p) => Math.hypot(p[0] - h[0], p[1] - h[1]) / S;
  const go = (bad, shaft = []) => { const E = F.map((f, k) => ({ eye: true, hands: bad(k) ? wrong : h, cand: [{ x: f.head[0], y: f.head[1], p: 0.95 }], shaft })), g = { H: E.map((x) => x.hands.slice()), M: new Array(n).fill(null) }; return { E, g, m: e.atRest(E, g, fs) }; };
  const A = go((k) => k > rest + 2); check(A.g.H.slice(rest).every((p) => off(p) < 0.03) && A.E[n - 1].shaft.length === 1 && A.E[n - 1].hands === A.g.H[n - 1], `hands read ${(100 * off(wrong)).toFixed(0)} % of the height away are put back on the club (${(100 * Math.max(...A.g.H.slice(rest).map(off))).toFixed(1)} % off)`);
  const B = go(() => false); check(B.m === 0 && B.g.H.every((p) => off(p) === 0), 'hands on it stay as they are'); check(go((k) => k > rest + 2, [{ q: 1 }]).m === 0, 'and where the shaft was found in each picture there is nothing to add up');
  const C = new ClubEye({ W, H, S }), none = F.map((_, k) => draw(h, ang(k), { club: false })); none.forEach((f) => C.keep(f.g)); const E = F.map((f) => ({ eye: true, hands: wrong, cand: [{ x: f.head[0], y: f.head[1], p: 0.95 }], shaft: [] })), g = { H: E.map(() => wrong.slice()), M: new Array(n).fill(null) }; check(C.atRest(E, g, fs) === 0, 'where no shaft is to be seen nothing is moved');
}

{ // the hands misread now here, now there while the club is held still: it is no part of the scene, and stays
  const H0 = Array.from({ length: 12 }, (_, k) => [[200, 150], [280, 210], [150, 260]][k % 3]), film = () => H0.map((h) => ({ eye: true, hands: h, cand: [{ x: 330, y: 120, p: 0.7 }] })), A = film(), B = film(); dropScenery(A, H0, S, () => true); dropScenery(B, H0, S, () => false);
  check(A.every((e) => e.cand.length === 1) && B.every((e) => !e.cand.length), 'what is there and not in the scene without the golfer is not taken out of it');
}

{ // a black clubhead lost in its own shadow behind the ball is only seen when it starts back, and the hands are misread for a moment there
  const n = 60, fs = 120, H0 = Array.from({ length: n }, (_, k) => [300, k >= 8 && k < 20 ? 324 : 300]), head = (k) => { const a = (94 + 0.05 * Math.max(0, k - 14) ** 2) * D2R; return { x: 300 + 124 * Math.cos(a), y: 300 + 124 * Math.sin(a), p: 0.95 }; };
  const film = (seen) => H0.map((h, k) => ({ eye: true, hands: h, cand: k < seen ? [{ x: 305, y: 180, p: 0.4 }, { x: 292, y: 345, p: 0.17 }] : [head(k)], butt: [{ x: 301, y: 288, p: 0.6 }], hosel: [] })), at = clubAtAddress(film(16), H0, 2, fs, S), ball = head(0);
  check(at && Math.hypot(at.head[0] - ball.x, at.head[1] - ball.y) < 0.02 * S && at.conf <= 0.1, `a clubhead that cannot be seen at address is taken from where it starts back (${at ? `off by ${((100 * Math.hypot(at.head[0] - ball.x, at.head[1] - ball.y)) / S).toFixed(1)} % of the height` : 'not found'})`);
  check(clubAtAddress(film(50), H0, 2, fs, S) === null, 'one that is seen only much later says nothing of address');
}

{ // the clubhead starts back a moment before the hands do, by which address was found
  const fs = 60, n = 60, k0 = 40, gone = (k, k1) => Math.max(0, k - k1), film = (x) => Array.from({ length: n }, (_, k) => ({ eye: true, hands: [300, 300], cand: [{ x: 300 + x(k) + 0.5 * (rnd() - 0.5), y: 424 + 0.5 * (rnd() - 0.5), p: 0.96 }], butt: [], hosel: [] }));
  const at = lastAtRest(film((k) => -0.9 * gone(k, 30) ** 2), k0, fs, S); check(at >= 27 && at <= 30, `address is one of the last frames in which the club still lies behind the ball (${at}, it leaves after 30, the hands after ${k0})`);
  check(lastAtRest(film(() => 0), k0, fs, S) === k0, 'a club that lies still up to there changes nothing');
  check(lastAtRest(film((k) => (k > 22 && k < 34 ? -30 * Math.sin((Math.PI * (k - 22)) / 12) : 0)), k0, fs, S) === k0, 'nor does a waggle that comes back to the ball');
  const F = film((k) => -0.9 * gone(k, 30) ** 2); F.forEach((e) => { e.cand[0].p = 0.6; }); const dim = lastAtRest(F, k0, fs, S); check(dim >= 27 && dim <= 30, `one that was seen dimly all along is known by where it lay still (${dim})`);
  F.forEach((e) => { e.cand[0].x += 12 * (rnd() - 0.5); e.cand[0].y += 12 * (rnd() - 0.5); }); check(lastAtRest(F, k0, fs, S) === k0, 'but not when the dim sightings are here and there');
  // from behind it comes straight at the phone first: 15 cm down in the picture in a quarter of a second, and only then up and away
  const down = Array.from({ length: n }, (_, k) => { const u = Math.max(0, k - 30) / fs, c = S / 1.75, v = Math.max(0, u - 0.27); return { eye: true, hands: [300, 300], cand: [{ x: 360 - 9 * c * v * v, y: 424 + 0.15 * c * Math.sin((Math.PI / 2) * Math.min(1, u / 0.27)) ** 2 - 14 * c * v * v, p: 0.96 }], butt: [], hosel: [] }; });
  const beh = lastAtRest(down, k0, fs, S, 'dtl'); check(beh >= 27 && beh <= 31, `from behind too, where it hardly moves in the picture at first (${beh}, it leaves after 30)`);
  const half = down.map((e, k) => (k % 2 ? { hands: e.hands, skip: true, cand: [] } : e)), two = lastAtRest(half, k0, fs, S, 'dtl'); check(two >= 27 && two <= 31, `and where only every other picture was looked at (${two})`);
}

{ // the hands hardly move while the wrists take the club back: by the frame they gave as address the club is in the air (3 of 175 real clips)
  const n = 40, film = (at) => Array.from({ length: n }, (_, k) => { const [x, y, p = 0.98] = at(k); return { eye: true, hands: [300, 300], cand: p ? [{ x: 300 + x * S, y: 300 + y * S, p }] : [], butt: [], hosel: [] }; });
  const back = (k, k1, v) => { const a = Math.max(0, k - k1) * v; return [0.4 + 0.25 * a, 0.55 - 0.9 * Math.sin(Math.max(0, a - 0.35)), a > 0.45 && a < 0.9 ? 0.55 : 0.98]; };
  const slow = lastAtRest(film((k) => back(k, 2, 0.08)), 14, 30, S); check(slow <= 3, `then address is where it last lay on the ground, half a second before (frame ${slow}, it leaves after 2, the hands after 14)`);
  const sped = lastAtRest(film((k) => (k === 1 ? [0, 0, 0] : back(k, 0, 0.22))), 6, 480, S); check(sped === 0, `and in a film that opens as it leaves, the first picture (${sped})`);
  const nearer = lastAtRest(film((k) => [0.4 + 0.004 * k, 0.55 + 0.0035 * Math.max(0, k - 5) ** 2]), 12, 30, S); check(nearer >= 5 && nearer <= 8, `from behind the club comes nearer and lower in the picture as it goes back: that is still the ground (${nearer}, it leaves after 5)`);
  check(lastAtRest(film((k) => (k < 8 ? [0.5, -0.4] : [0.4, 0.55])), 14, 30, S) === 14, 'a club held up in front and then put down is at the ball where it is put down, not where it was held');
}

{ // a golfer who stands still: the network takes a place by the other foot for the head in most of the pictures, and is sure of the club once it moves. The hands are read a little to and fro
  const fs = 60, n = 70, k0 = 30, L = 124, H0 = Array.from({ length: n }, (_, k) => (k <= k0 ? [300 + (k === k0 ? 0 : 7 * Math.sin(2.1 * k)), 300 + (k === k0 ? 0 : 3 * Math.cos(k))] : [300 - 1.2 * (k - k0), 300 - 0.03 * (k - k0) ** 2])), ball = [285, 300 + L * 0.99], wrong = [352, 300 + L * 0.95];
  const E = H0.map((h, k) => { const a = 97 * D2R + 0.0009 * Math.max(0, k - k0) ** 2; return { eye: true, hands: h, butt: [], hosel: [], cand: k > k0 - 4 ? [{ x: h[0] + L * Math.cos(a), y: h[1] + L * Math.sin(a), p: 0.97 }] : k % 5 ? [{ x: wrong[0], y: wrong[1], p: 0.45 }] : [{ x: ball[0], y: ball[1], p: 0.5 }] }; });
  const at = clubAtAddress(E, H0, k0, fs, S), P = { P1: k0, P2: 60, P3: 75, P4: 90, P5: 100, P6: 104, P7: 107, P8: 110, P9: 116, P10: 140 };
  check(Math.hypot(at.head[0] - ball[0], at.head[1] - ball[1]) < 0.03 * S, 'a few sure sights of the club at address weigh more than many unsure ones of something else');
  const R = headPath(E, { view: 'fo', dir: 1, W: 600, H: 600, L: at.L, s: at.L / 0.95, fs, seedK: k0, mark: at.head, sure: Math.min(1, at.conf / 0.3), kImp: 107, P, club: '7i', edge: (k, x, y) => Math.min(x, y, 600 - x, 600 - y) }), far = R.path.slice(0, k0 + 1).map((p) => Math.hypot(p.x - ball[0], p.y - ball[1]) / S);
  check(Math.max(...far) < 0.06, `while the hands stand still the club stays where it lies (off by ${(100 * Math.max(...far)).toFixed(1)} % of the height at the most)`);
}

{ // filmed from behind, the club at the top points away from the lens and goes out of sight behind the golfer. The network then names a sleeve, or an edge in the trees, and is not sure of it
  const fs = 60, n = 150, L = 124, s = L / 0.95, Wd = 540, Hd = 720, Dc = Hd / s, P = { P1: 10, P2: 34, P3: 44, P4: 66, P5: 84, P6: 90, P7: 95, P8: 100, P9: 108, P10: 140 };
  const mix = (keys) => (k) => { let i = 0; while (i < keys.length - 2 && k >= keys[i + 1][0]) i++; const [ka, a] = keys[i], [kb, b] = keys[i + 1], u = Math.max(0, Math.min(1, (k - ka) / (kb - ka))), q = u * u * (3 - 2 * u); return a.map((v, c) => v + (b[c] - v) * q); }, unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const hand = mix([[10, [285, 330]], [34, [262, 322]], [44, [240, 268]], [66, [222, 214]], [84, [238, 262]], [95, [290, 326]], [108, [250, 262]], [140, [236, 222]]]), way = mix([[10, [0.02, 0.62, -0.78]], [34, [-1, 0.03, 0]], [44, [-0.35, -0.42, 0.84]], [55, [0.72, -0.2, 0.62]], [66, [0.97, 0.12, -0.2]], [76, [0.6, -0.33, 0.7]], [84, [-0.3, -0.5, 0.8]], [90, [-1, -0.03, 0]], [95, [0.02, 0.62, -0.78]], [100, [1, 0, 0]], [108, [0.45, -0.35, 0.82]], [140, [-0.88, 0.15, -0.35]]]);
  const put = (h, d) => { const q1 = Dc / (Dc + 0.95 * d[0]), x = Wd / 2 + (h[0] - Wd / 2 + d[1] * L) * q1, y = Hd / 2 + (h[1] - Hd / 2 - d[2] * L) * q1; return [x, y]; };
  const lm = (k) => { const f = Array.from({ length: 33 }, () => [0, 0, 0, 1]), h = hand(k), at = (j, x, y) => { f[j] = [x, y, 0, 1]; }; at(0, 292, 236); at(7, 278, 232); at(8, 276, 234); at(11, 268, 262); at(12, 254, 258); at(13, (268 + h[0]) / 2 + 4, (262 + h[1]) / 2 + 6); at(14, 206, 262); at(15, h[0] + 2, h[1]); at(16, h[0] - 2, h[1] + 2); at(23, 232, 330); at(24, 226, 330); at(25, 252, 384); at(26, 246, 384); at(27, 246, 440); at(28, 240, 440); at(31, 268, 446); at(32, 262, 446); return f; };
  const gone = (k) => k >= 58 && k <= 74, film = (named) => Array.from({ length: n }, (_, k) => { const h = hand(k), [x, y] = put(h, unit(way(k))); return { eye: true, hands: h, butt: [], hosel: [], body: outline(lm(k), S), cand: gone(k) ? [named(k)] : [{ x, y, p: 0.97 }] }; });
  const go = (named) => headPath(film(named), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: put(hand(10), unit(way(10))), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path, off = (R, at) => R.map((p, k) => (gone(k) && k > 59 && k < 73 ? Math.hypot(p.x - at(k)[0], p.y - at(k)[1]) / S : null)).filter((v) => v !== null), true2 = (k) => put(hand(k), unit(way(k)));
  // (how far the club dips while it is out of sight nobody can tell from the pictures: a quarter of the height is what is asked)
  const sleeve = [206, 262], edge = [172, 168], A = go(() => ({ x: sleeve[0] + rnd(), y: sleeve[1] + rnd(), p: 0.6, bare: 80 })), B = go(() => ({ x: edge[0] + rnd(), y: edge[1] + rnd(), p: 0.4, bare: 3 }));
  check(Math.min(...off(A, () => sleeve)) > 0.08 && Math.max(...off(A, true2)) < 0.25, `the club goes out of sight at the top: it is not drawn on the sleeve the network took for it (nearest ${(100 * Math.min(...off(A, () => sleeve))).toFixed(0)} % of the height from it, off by ${(100 * Math.max(...off(A, true2))).toFixed(0)} at the most)`);
  check(Math.min(...off(B, () => edge)) > 0.12 && Math.max(...off(B, true2)) < 0.25, `nor on an edge in the background where nothing has changed (nearest ${(100 * Math.min(...off(B, () => edge))).toFixed(0)} % from it, off by ${(100 * Math.max(...off(B, true2))).toFixed(0)} at the most)`);
  const C = go((k) => { const [x, y] = true2(k); return { x, y, p: 0.95, bare: 40 }; }); check(Math.max(...off(C, true2)) < 0.03, `a clubhead that is plain to see there is drawn where it is (off by ${(100 * Math.max(...off(C, true2))).toFixed(1)} %)`);
  // one that goes out of sight at speed and comes back at speed has been somewhere in between
  const dip = (k) => { const b = 0.1 - 0.002 * (k - 66) ** 2, u = -0.16 + 0.0045 * (k - 66) ** 2; return [Math.sqrt(1 - b * b - u * u), b, u]; }, way3 = (k) => (k >= 53 && k <= 79 ? dip(k) : k < 53 ? unit(mix([[10, [0.02, 0.62, -0.78]], [34, [-1, 0.03, 0]], [44, [-0.35, -0.42, 0.84]], [53, dip(53)]])(k)) : unit(mix([[79, dip(79)], [84, [-0.3, -0.5, 0.8]], [90, [-1, -0.03, 0]], [95, [0.02, 0.62, -0.78]], [100, [1, 0, 0]], [108, [0.45, -0.35, 0.82]], [140, [-0.88, 0.15, -0.35]]])(k))), at3 = (k) => put(hand(k), way3(k));
  const E3 = film(() => ({ x: 0, y: 0, p: 0 })).map((e, k) => { const [x, y] = at3(k); return { ...e, cand: k >= 59 && k <= 73 ? [] : [{ x, y, p: 0.97 }] }; }), D = headPath(E3, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: at3(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path, worst = Math.max(...off(D, at3));
  check(worst < 0.06, `a club that goes out of sight at speed and comes back at speed is carried on in between (off by ${(100 * worst).toFixed(1)} % of the height at the most)`);
  // at 30 pictures a second: a bird in the sky, named for the clubhead in one picture between two that see the club. No club goes there and straight back
  const aside = (k, t) => { const h = hand(k), q = true2(k), c = Math.cos(t * D2R), z = Math.sin(t * D2R), x = q[0] - h[0], y = q[1] - h[1]; return { x: h[0] + x * c - y * z, y: h[1] + x * z + y * c }; };
  const E4 = film((k) => { const [x, y] = true2(k); return { x, y, p: 0.97 }; }); E4[118].cand = [{ ...aside(118, 50), p: 0.82 }]; for (const j of [116, 120]) E4[j].cand[0].p = 0.8;
  const half = Object.fromEntries(Object.entries(P).map(([p, k]) => [p, k / 2])), F = headPath(E4.filter((_, k) => k % 2 === 0), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs: 30, seedK: 5, mark: true2(10), sure: 1, kImp: 47.5, P: half, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path, far = (k) => Math.hypot(F[k / 2].x - true2(k)[0], F[k / 2].y - true2(k)[1]) / S;
  check(far(118) < 0.04 && !F[59].seen, `a bird in the sky beside the golfer, named for the clubhead in one picture, is not taken for it (off by ${(100 * far(118)).toFixed(1)} % of the height)`);
  // on the way down at 30 pictures a second the club points at the phone and is not seen; the ball lies where it lay all the time, and is named for the head. (What is new there tells the two apart)
  const lies = [true2(10)[0] + 8, true2(10)[1] + 3], ball = (news) => { const E = film(() => null).map((e, k) => { const [x, y] = true2(k); return { ...e, cand: k === 92 ? [{ x: lies[0], y: lies[1], p: 0.6, news }] : [{ x, y, p: 0.97 }] }; }); const q = headPath(E.filter((_, k) => k % 2 === 0), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs: 30, seedK: 5, mark: true2(10), sure: 1, kImp: 47.5, P: half, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path[46]; return Math.hypot(q.x - lies[0], q.y - lies[1]) / S; };
  check(ball(3) > 0.1 && ball(40) < 0.02, `the ball itself is not taken for the clubhead on its way down (${(100 * ball(3)).toFixed(0)} % of the height from it), a head beside it is (${(100 * ball(40)).toFixed(0)})`);
  // after the hit the ball (or a piece of turf) flies off, away from the phone: ever slower on the picture, on one straight line from where it lay. The club is a blur or hidden, and the network names what flies
  // (a real club does not come to rest half way round: between the hit and P9 it goes evenly here)
  const even = (k) => { const [a, b] = k > 95 && k < 100 ? [95, 100] : k > 100 && k < 108 ? [100, 108] : [k, k + 1], u = (k - a) / (b - a); return a + (b - a) * (0.5 - Math.sin(Math.asin(1 - 2 * u) / 3)); }, true4 = (k) => true2(even(k)), film4 = (cand) => Array.from({ length: n }, (_, k) => ({ eye: true, hands: hand(even(k)), butt: [], hosel: [], body: outline(lm(even(k)), S), cand: cand(k, ...true4(k)) }));
  const away = Object.fromEntries([0.3, 0.42, 0.45, 0.92, 0.93, 0.87, 0.82].map((p, i) => { const t = (i + 1.6) / fs, r = (1.1 * S * t) / (0.09 + t); return [97 + i, { x: lies[0] - 0.3 * r, y: lies[1] - 0.95 * r, p }]; })), flown = (seen) => headPath(film4((k, x, y) => [...(away[k] ? [away[k]] : []), ...(k >= 97 && k <= 104 ? (seen ? [{ x, y, p: 0.6 * (1 - (away[k]?.p || 0)) }] : []) : [{ x, y, p: 0.97 }])].sort((p, q) => q.p - p.p)), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: true2(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path;
  const F1 = flown(false), F2 = flown(true), onBall = (R) => Math.min(...Object.entries(away).map(([k, b]) => (+k > 99 ? Math.hypot(R[k].x - b.x, R[k].y - b.y) / S : 1))), offClub = (R) => Math.max(...Object.keys(away).map((k) => Math.hypot(R[k].x - true4(+k)[0], R[k].y - true4(+k)[1]) / S));
  check(onBall(F1) > 0.05 && offClub(F2) < 0.05, `the ball in flight is not taken for the clubhead (nearest ${(100 * onBall(F1)).toFixed(0)} % of the height from it); the club beside it is, faint as it is (off by ${(100 * offClub(F2)).toFixed(1)} at the most)`);
  { const flies = (led) => [...flying(film4((k) => (away[k] ? [{ ...away[k], led }] : [])), { view: 'dtl', s, fs, seedK: 10, mark: true2(10), kImp: 95, P }).values()].filter((v) => v > 0.5).length; check(flies(0.1) > 4 && flies(0.97) === 0, `what goes the same way with a shaft leading to it is no ball (${flies(0.1)} places without)`); }
  // just after the hit turf beside the clubhead is named as surely as the head can be, and the head only just: the shaft tells which of them it is
  { const turf = (shaft) => { const E = film4((k, x, y) => { const h = hand(even(k)), l = Math.hypot(x - h[0], y - h[1]) || 1; return k > 95 && k <= 98 ? [{ x: x + ((y - h[1]) / l) * 0.07 * S, y: y - ((x - h[0]) / l) * 0.07 * S, p: 0.94 }, { x, y, p: 0.05 }] : [{ x, y, p: 0.97 }]; }).map((e, k) => (shaft ? { ...e, shaft: [{ head: true4(k), grip: hand(even(k)), neck: true4(k), q: 0.9 }] } : e)); const R = headPath(E, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: true2(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path; return Math.max(...[96, 97, 98].map((k) => Math.hypot(R[k].x - true4(k)[0], R[k].y - true4(k)[1]) / S)); };
    check(turf(true) < 0.025 && turf(false) > 0.05, `turf beside the clubhead just after the hit is not taken for it where the shaft is seen (off by ${(100 * turf(true)).toFixed(1)} % of the height, ${(100 * turf(false)).toFixed(1)} without)`); }
  // a club seen all the way through there stays what it is
  const F3 = headPath(film4((k, x, y) => [{ x, y, p: k > 95 && k < 106 ? 0.9 : 0.97 }]), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: true2(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path; check(offClub(F3) < 0.02, `and a club seen on its way through stays where it is (off by ${(100 * offClub(F3)).toFixed(1)} %)`);
  // while the golfer stands still, the club does too: a shoe, or a letter on a sign, that is named for the head in one picture, or for a while as much as the head itself, does not have it jump there and back
  { const more = 24, all = n + more, at = (k) => Math.max(0, Math.min(n - 1, k - more)), Pm = Object.fromEntries(Object.entries(P).map(([p, k]) => [p, k + more])), shoe = [true2(10)[0] - 40, true2(10)[1] - 14], sign = [150, 420], half = (k) => k / 2;
    const film6 = Array.from({ length: all }, (_, k) => { const h = hand(at(k)), [x, y] = true2(at(k)), odd = k === 14 ? [shoe, 0.91, 0] : k >= 164 && k <= 172 ? [sign, [0.06, 0.41, 0.49, 0.63, 0.55][(k - 164) >> 1], [0.78, 0.4, 0.26, 0.16, 0.18][(k - 164) >> 1]] : null; return { eye: true, hands: h, butt: [], hosel: [], body: outline(lm(at(k)), S), cand: odd ? [{ x: odd[0][0], y: odd[0][1], p: odd[1] }, { x, y, p: odd[2] }] : [{ x, y, p: k < 34 ? 0.5 : 0.7 }] }; }).filter((_, k) => k % 2 === 0);
    const R = headPath(film6, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs: 30, seedK: 17, mark: true2(10), sure: 1, kImp: half(95 + more), P: Object.fromEntries(Object.entries(Pm).map(([p, k]) => [p, half(k)])), club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path, far = (k) => Math.hypot(R[k].x - true2(at(2 * k))[0], R[k].y - true2(at(2 * k))[1]) / S;
    check(far(7) < 0.03 && Math.max(...[82, 83, 84, 85, 86].map(far)) < 0.03, `while the golfer stands still the club does not jump to a shoe named in one picture (off by ${(100 * far(7)).toFixed(1)} % of the height), nor at the finish to a sign (${(100 * Math.max(...[82, 83, 84, 85, 86].map(far))).toFixed(1)})`); }
  // framed tightly, the ball at the edge of the picture: half way back the club points at the phone, its head a blur in front of the hands. The network does not see it and names the
  // edge for want of anything better, with an eighth to a quarter of its certainty; the rest lies all over the picture (30 December, a film of Simon's: the club swung out to the right there)
  const right = 345, atPhone = (k) => k >= 31 && k <= 36, spread = Array.from({ length: 36 }, () => 0.005), tight = (named) => { const E = film(() => null).map((e, k) => { const h = hand(k), [x, y] = true2(k); return { ...e, body: null, out: null, ...(atPhone(k) ? named(k, h) : { cand: [{ x, y, p: 0.97 }] }) }; });
    return headPath(E, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: true2(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, right - x, Hd - y) }).path; };
  const worst2 = (R) => Math.max(...R.map((p, k) => (atPhone(k) ? Math.hypot(p.x - true2(k)[0], p.y - true2(k)[1]) / L : 0)));
  for (const p of [0.12, 0.25]) { const w = worst2(tight((k, h) => ({ cand: [{ x: right - 3 + rnd(), y: h[1] - 25 - 5 * (k - 31) + rnd(), p }], out: spread }))); check(w < 0.15, `lost in front of the hands as it points at the phone, the club goes through them, not round by the edge that was named with ${p} (off by ${w.toFixed(2)} of its length at the most)`); }
  // the same in slow motion, 240 a second: for a twentieth of a second the finder names bare ground by the golfer's shoes, picture after picture, hardly sure of it. A dozen pictures of the same
  // moment are one witness, not a dozen (30 December, the same film: the club hung down again half way back and jumped up from there)
  const shoes = [274, 322 + 1.2 * L], often = [0.19, 0.11, 0.24, 0.3, 0.25, 0.14], blind = (k) => k > 31 && k < 34.2;
  const E5 = Array.from({ length: 4 * n }, (_, i) => { const k = i / 4, [x, y] = true2(k); return { eye: true, hands: hand(k), butt: [], hosel: [], body: null, cand: blind(k) ? [{ x: shoes[0] + rnd(), y: shoes[1] + rnd(), p: often[i % 6] }] : [{ x, y, p: 0.97 }] }; });
  const slow = headPath(E5, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs: 240, seedK: 40, mark: true2(10), sure: 1, kImp: 380, P: Object.fromEntries(Object.entries(P).map(([p, k]) => [p, 4 * k])), club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path;
  const w5 = Math.max(...slow.map((p, i) => (blind(i / 4) ? Math.hypot(p.x - true2(i / 4)[0], p.y - true2(i / 4)[1]) / L : 0))); check(w5 < 0.15, `nor, in slow motion, down to a place on the ground that it named without being sure in a dozen pictures on end (off by ${w5.toFixed(2)} at the most)`);
  // slower still, 480 a second, most pictures are not looked at. Where every other look is only fairly sure of the head, and the sure ones fall between the steps the path takes, the club is
  // seen all the same, in the looks and in the pictures between them
  const E6 = Array.from({ length: 8 * n }, (_, i) => { const k = i / 8, [x, y] = true2(k), look = i % 8 === 0 || i % 8 === 3; return { eye: look, skip: !look, hands: hand(k), butt: [], hosel: [], body: null, cand: look ? [{ x, y, p: i % 8 === 0 && atPhone(k) ? 0.6 : 0.97 }] : [] }; });
  const most = headPath(E6, { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs: 480, seedK: 80, mark: true2(10), sure: 1, kImp: 760, P: Object.fromEntries(Object.entries(P).map(([p, k]) => [p, 8 * k])), club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path.map((p, i) => ({ ...p, i })).filter((p) => atPhone(p.i / 8));
  const lost = most.filter((p) => !p.seen).length, w6 = Math.max(...most.map((p) => Math.hypot(p.x - true2(p.i / 8)[0], p.y - true2(p.i / 8)[1]) / L)); check(lost === 0 && w6 < 0.03, `in slow motion the club stays seen between two looks that saw it, wherever they fall (${lost} of ${most.length} pictures lost, off by ${w6.toFixed(2)} at the most)`);
  // on the way down the head is a blur and named nowhere, while the club still points up, later than usual. Its shaft is there for all to see (shaftline.js), and the club is drawn on it. (31 December: a
  // golfer at a range, 30 pictures a second, was given a club that hung down while the shaft stood up over the shoulder)
  const late = mix([[76, [0.6, -0.33, 0.7]], [82, [-0.25, -0.5, 0.83]], [91, [-0.3, -0.42, 0.86]], [95, [0.02, 0.62, -0.78]]]), way7 = (k) => unit(k >= 76 && k <= 95 ? late(k) : way(k)), at7 = (k) => put(hand(k), way7(k)), blur = (k) => k >= 80 && k <= 93;
  const E7 = (seen) => film(() => null).map((e, k) => { const h = hand(k), [x, y] = at7(k), l = Math.hypot(x - h[0], y - h[1]); return { ...e, body: null, cand: blur(k) ? [] : [{ x, y, p: 0.97 }], ...(blur(k) && seen && l > 0.2 * S ? { rays: [{ from: h, u: [(x - h[0]) / l, (y - h[1]) / l], to: 0.7 * l, q: 1, p: 0.96 }] } : null) }; });
  const go7 = (seen) => headPath(E7(seen), { view: 'dtl', dir: 1, W: Wd, H: Hd, L, s, fs, seedK: 10, mark: at7(10), sure: 1, kImp: 95, P, club: '7i', edge: (k, x, y) => Math.min(x, y, Wd - x, Hd - y) }).path, turn7 = (R) => Math.max(...R.map((p, k) => { if (!(k >= 82 && k <= 90)) return 0; const h = hand(k), q = at7(k), a = Math.atan2(p.y - h[1], p.x - h[0]) - Math.atan2(q[1] - h[1], q[0] - h[0]); return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / D2R; })), R7 = go7(true);
  const short = Math.min(...R7.map((p, k) => (k >= 82 && k <= 90 ? Math.hypot(p.x - hand(k)[0], p.y - hand(k)[1]) / Math.hypot(at7(k)[0] - hand(k)[0], at7(k)[1] - hand(k)[1]) : 1)));
  check(turn7(R7) < 4 && short > 0.65 && turn7(go7(false)) > 40 && R7.slice(82, 91).every((p) => p.ray && !p.seen), `where only the shaft is seen the club is drawn on it (${turn7(R7).toFixed(1)} degrees off at the most, ${turn7(go7(false)).toFixed(0)} without), at least as far out as it is seen to go (${short.toFixed(2)})`);
}

{ // a film brought from 25 pictures a second to 30 shows every sixth one twice
  const shot = (k) => draw([232 - 30 * Math.cos(k / 3), 214 - 5 * k], (50 - 14 * k) * D2R).g, film = [], twice = [];
  for (let k = 0; k < 24; k++) { film.push(shot(k)); twice.push(false); if (k % 5 === 4) { film.push(film[film.length - 1].map((v) => Math.max(1, v - (rnd() < 0.1 ? 1 : 0)))); twice.push(true); } }
  check(shownAgain(film).every((v, k) => v === twice[k]), 'a picture that is shown twice is known by it');
  check(!shownAgain(Array.from({ length: 24 }, () => shot(0))).some(Boolean), 'a golfer who stands still is not a picture shown twice');
  { const four = Array.from({ length: 24 }, (_, k) => shot(k >> 2)); check(shownAgain(four).every((v, k) => v === k % 4 > 0), 'nor are the first and the last pictures of a film missed that are shown four times'); }
  { // lamps that go on and off: every other picture is a tenth darker, and here and there two on end are in the same light. The club went on all the same
    const lit = [1, 0.9, 1, 0.9, 0.9, 1, 0.9, 1, 1, 0.9, 1, 0.9, 1, 1, 0.9, 1, 0.9, 1, 0.9, 0.9, 1, 0.9, 1, 0.9], dark = lit.map((l, k) => shot(k / 3).map((v) => Math.max(1, Math.round(v * l))));
    check(shownAgain(dark).some(Boolean) && !shownAgain(dark, W).some(Boolean), 'two pictures in the same light, between others in another, are not one shown twice: the club is in another place');
    check(shownAgain(film, W).every((v, k) => v === twice[k]), 'and those that are shown twice are still known');
  }
  // four showings of each picture, of which the last is the one looked at: what was seen there holds from the first on, and a look at the first stays as it is
  const L4 = Array.from({ length: 12 }, (_, k) => (k % 4 === 3 || k === 4 ? { hands: [k, 0], eye: true, cand: [{ x: 10 * k, y: 0, p: k === 4 ? 0.3 : 0.9 }] } : { hands: [k, 0], skip: true, cand: [] })); fromTheFirst(L4, L4.map((_, k) => k % 4 > 0));
  check(L4[0].eye && L4[0].cand[0].x === 30 && L4[0].hands[0] === 0 && !L4[0].again && L4[8].cand[0].x === 110 && L4[4].cand[0].x === 40 && L4[1].skip, 'what is seen in a later showing of a picture holds from its first showing on');
}

// ---------- the hands ----------
{
  const n = 60, fs = 60, way = (k) => [300 + 90 * Math.sin(k / 12), 300 - 70 * Math.cos(k / 12)], lost = (k) => k >= 20 && k < 26;
  const lm = Array.from({ length: n }, (_, k) => { const f = Array.from({ length: 33 }, () => [0, 0, 0, 1]), h = way(k), leg = (hip, knee, ankle, x) => { f[hip] = [x, 300, 0, 1]; f[knee] = [x, 354, 0, 1]; f[ankle] = [x, 408, 0, 1]; }; leg(23, 25, 27, 320); leg(24, 26, 28, 300); f[15] = [h[0] - 4, h[1], 0, 0.9]; f[16] = lost(k) ? [300, 300, 0, 0.6] : [h[0] + 4, h[1], 0, 0.9]; return f; });
  const R = steadyHands(lm, fs), off = R.map((r, k) => Math.hypot(r.p[0] - way(k)[0], r.p[1] - way(k)[1]) / bodyPx(lm)); check(Math.max(...off) < 0.03, `one wrist dropped onto the hip for a tenth of a second does not pull the hands along (${(100 * Math.max(...off)).toFixed(1)} % of the height)`);
}

// ---------- the club pointing down the lens: its head beside the hands on the picture, and the end of its grip marked on the head ----------
{
  // near the top, filmed from behind: the wrists go up and over, the head comes down past the glove. The end of the grip lies 25 px from the wrists
  const fs = 60, n = 40, S = 520, wrists = (k) => [100 + 0.6 * k, 300 - 40 * Math.sin((Math.PI * k) / n)], end = (k) => { const w = wrists(k); return [w[0] - 12, w[1] - 22]; }, head = (k) => { const g = end(k); return [g[0] - 60 + 3.6 * k, g[1] - 190 + 7.6 * Math.min(k, 40 - k) * 1.15]; };
  const lm = (lost) => Array.from({ length: n }, (_, k) => { const f = Array.from({ length: 33 }, () => [250, 500, 0, 1]), w = wrists(k), put = (j, x, y, v = 1) => { f[j] = [x, y, 0, v]; }; put(23, 230, 520); put(24, 250, 520); put(25, 230, 640); put(26, 250, 640); put(27, 230, 754); put(28, 250, 754); put(15, w[0] + 9, w[1] - 6, 0.7); put(16, w[0] - 9, w[1] + 6, 0.95); if (lost?.(k)) { put(15, 300, 380, 0.5); put(16, 210, 400, 0.6); } return f; });
  const film = (mixed) => Array.from({ length: n }, (_, k) => { const g = end(k), h = head(k), b = mixed(k) ? [h[0] + 4, h[1] + 3] : g; return { eye: true, hands: wrists(k), cand: [{ x: h[0], y: h[1], p: 0.97 }], butt: [{ x: b[0], y: b[1], p: 0.9 }, { x: g[0] + 14, y: g[1] + 20, p: 0.05 }], hosel: [] }; });
  const at = (lm, E) => handsOnClub(lm, E, steadyHands(lm, fs, { S }).map((r) => r && r.p), fs, S).H, was = at(lm(), film(() => false)), off = (H, from = 0, to = n) => Math.max(...H.slice(from, to).map((h, i) => Math.hypot(h[0] - was[from + i][0], h[1] - was[from + i][1]))) / S;
  const near = Math.min(...Array.from({ length: n }, (_, k) => Math.hypot(head(k)[0] - end(k)[0], head(k)[1] - end(k)[1]))) / S; check(near < 0.06 && near > 0.01, `(the head goes by the hands at ${(100 * near).toFixed(1)} % of the height)`);
  const H = at(lm(), film((k) => k >= 14 && k < 24)); check(off(H) < 0.02, `a grip end marked on the clubhead does not take the hands there (off by ${(100 * off(H)).toFixed(1)} % of the height at the most)`);
  const G = at(lm(), film((k) => k >= 10 && k < 32)); check(off(G) < 0.02, `nor when it stays there for a third of a second (${(100 * off(G)).toFixed(1)} %)`);
  // behind the golfer's back both wrists are lost, here and there on the body: then the club's own end is all there is, beside its head or not
  const gone = (k) => k >= 14 && k < 24, L = at(lm(gone), film(() => false)); check(off(L) < 0.02, `with both wrists lost the grip end still says where the hands are, beside the clubhead too (off by ${(100 * off(L)).toFixed(1)} %)`);
}

// ---------- the club as it is going to be drawn, held against the pictures once more ----------
{
  const n = 30, h = [160, 150], ang = (k) => (30 + 3 * k) * D2R, F = Array.from({ length: n }, (_, k) => draw(h, ang(k))), e = new ClubEye({ W, H, S }); F.forEach((f) => e.keep(f.g)); const seen = new Array(n).fill(true);
  // the drawn shaft, turned about the head until its other end lies `cm` beside the hands; how far that end is from the shaft in the picture
  const D = (cm) => F.map((f, k) => { const a = ang(k), x = (cm(k) / 178) * S; return { grip: [h[0] - Math.sin(a) * x, h[1] + Math.cos(a) * x], hands: h.slice(), head: f.head.slice(), neck: f.head.slice() }; }), off = (d, k) => (Math.abs(-(d.grip[0] - h[0]) * Math.sin(ang(k)) + (d.grip[1] - h[1]) * Math.cos(ang(k))) / S) * 178, worst = (R, ks = R.map((_, k) => k)) => Math.max(...ks.map((k) => off(R[k], k)));
  const R = e.layOn(D(() => 6), seen, 30); const miss = R.map((_, k) => off(R[k], k)).sort((x, y) => x - y), most = miss[Math.floor(0.8 * n)];
  // (two of the kept picture's pixels are 1.5 cm: in 4 of the 30 the line ends just beside the grip, known and let be)
  check(most < 0.5 && worst(R) < 2 && R.every((d, k) => d.laid && d.head[0] === F[k].head[0]), `a shaft drawn 6 cm beside the one in the picture is laid on it, the head that was found stays (4 in 5 within ${most.toFixed(1)} cm, the worst ${worst(R).toFixed(1)})`);
  const ok = D(() => 0), same = e.layOn(ok, seen, 30); check(same.every((d, k) => !d.laid && d.grip[0] === ok[k].grip[0]), 'one that lies on it is left alone');
  const one = e.layOn(D((k) => (k === 15 ? 6 : 0)), seen, 240); check(off(one[15], 15) > 3 && worst(one, [12, 13, 17, 18]) < 1, 'in slow motion one picture by itself does not make the club jump');
  const E = new ClubEye({ W, H, S }); F.forEach((_, k) => E.keep(draw(h, ang(k), { club: false }).g)); const none = D(() => 6); check(E.layOn(none, seen, 30) === none, 'where no shaft is to be seen nothing is moved');
  const far = e.layOn(D(() => 6).map((d, k) => ({ ...d, head: [d.head[0] + 4, d.head[1]], neck: null })), new Array(n).fill(false), 30); check(far.some((d) => d.laid) && clubSeenPath(far.map((d) => ({ ...d, seen: false, conf: 0.1 })), far, { view: 'dtl' }).filter(Boolean).length > 0, 'and a club whose head was not found counts as seen where its shaft is');
}

// ---------- a phone held in the hand ----------
{
  const w = 240, h = 320, n = 24, base = new Float32Array((w + 80) * (h + 80)), bw = w + 80; for (let i = 0; i < 700; i++) { const x = Math.floor(rnd() * (bw - 12)), y = Math.floor(rnd() * (h + 66)), a = 3 + Math.floor(rnd() * 9), b = 3 + Math.floor(rnd() * 9), v = 40 + 180 * rnd(); for (let q = y; q < y + b; q++) for (let p = x; p < x + a; p++) base[q * bw + p] = v; }
  for (let i = 0; i < 3; i++) { const c = base.slice(); for (let y = 1; y < h + 79; y++) for (let x = 1; x < bw - 1; x++) { const j = y * bw + x; base[j] = (c[j] * 4 + (c[j - 1] + c[j + 1] + c[j - bw] + c[j + bw]) * 2 + c[j - bw - 1] + c[j - bw + 1] + c[j + bw - 1] + c[j + bw + 1]) / 16; } } // no lens draws an edge as sharp as that
  const film = (move) => Array.from({ length: n }, (_, k) => { const [dx, dy] = move(k), g = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x + 40 + dx, v = y + 40 + dy, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, i = b * bw + a; g[y * w + x] = Math.max(1, (base[i] * (1 - s) + base[i + 1] * s) * (1 - t) + (base[i + bw] * (1 - s) + base[i + bw + 1] * s) * t); } return g; });
  const stand = (move) => Array.from({ length: n }, (_, k) => { const [dx, dy] = move(k), f = Array.from({ length: 33 }, () => [120 - dx, 120 - dy, 0, 1]), put = (j, x, y) => { f[j] = [x - dx, y - dy, 0, 1]; }; put(0, 120, 60); put(11, 132, 95); put(12, 108, 95); put(13, 134, 125); put(14, 106, 125); put(15, 122, 150); put(16, 118, 150); put(23, 128, 155); put(24, 112, 155); put(25, 129, 205); put(26, 111, 205); put(27, 130, 255); put(28, 110, 255); put(29, 131, 260); put(30, 109, 260); put(31, 134, 263); put(32, 106, 263); return f; });
  const drift = (k) => [0.6 * k, 5 * Math.sin(k / 8)], cam = await cameraPath(film(drift), w, h, stand(drift), 210, 0, 60); let off = 9; if (cam) off = Math.max(...cam.map((M, k) => { const p = toFrame(M, 120, 255), [dx, dy] = drift(k); return Math.hypot(p[0] - (120 - dx), p[1] - (255 - dy)); }));
  check(off < 0.6, `a phone that wanders ${Math.hypot(...drift(n - 1)).toFixed(0)} pixels is followed (off by ${off.toFixed(2)} pixels at the most)`);
  check((await cameraPath(film(() => [0, 0]), w, h, stand(() => [0, 0]), 210, 0, 60)) === null, 'a phone on a stand is left alone');
}

console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
