// The clubhead found in the picture itself (src/engine/clubhead.js): a shaft with its head against the edge of a shirt.
import { HeadField, headEvidence, handsHigh, localRange, TH, RN, NF, RMIN, RSTEP } from '../src/engine/clubhead.js';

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

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('all passed');
