// A club nobody can find in the picture is not drawn (src/engine/clublost.js).
import { markLost, whatItSaid } from '../src/engine/clublost.js';
import { clubSeenPath } from '../src/engine/smooth.js';

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };
const W = 400, H = 700, S = 400, FS = 30, N = 31;
// hands that stand still, a club that turns about them: 8 degrees a picture, or as much as way(k) says
const hands = [200, 350], head = (deg, l = 150) => [hands[0] + l * Math.cos((deg * Math.PI) / 180), hands[1] + l * Math.sin((deg * Math.PI) / 180)];
/** p(k): how sure the finder is, or null where it did not look; drawn(k): where the club is drawn; ray(k): a shaft seen that leads there */
const film = ({ p = () => 0.99, turn = (k) => 8 * k, drawn = (k) => head(turn(k)), named = drawn, ray = () => false, w = W } = {}) => {
  const ks = [...new Array(N).keys()], E = ks.map((k) => { const v = p(k); if (v === null) return { eye: false }; const q = named(k), l = Math.hypot(q[0] - hands[0], q[1] - hands[1]); return { eye: true, cand: [{ x: q[0], y: q[1], p: v }], rays: ray(k) ? [{ u: [(q[0] - hands[0]) / l, (q[1] - hands[1]) / l], p: 0.9 }] : [] }; });
  const tr = { W: w, H, club: ks.map((k) => ({ grip: hands, hands, head: drawn(k), seen: true, conf: 1 })), clubDisp: ks.map((k) => ({ grip: hands, hands, head: drawn(k) })) };
  markLost(tr, whatItSaid(E), S, FS); return { tr, out: ks.filter((k) => tr.club[k].lost) };
};
const is = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

check(!film().out.length, 'a club the finder is sure of is drawn in every picture');
check(is(film({ p: (k) => (k === 12 ? 0.4 : 0.99), drawn: (k) => (k === 12 ? [210, 640] : head(8 * k)) }).out, [12]), 'one it is not sure of, away from where the club goes by, is left out of that picture alone');
check(!film({ p: (k) => (k === 12 ? 0.3 : 0.99) }).out.length, 'not sure, but on the way between two pictures that are: drawn');
check(is(film({ p: (k) => (k >= 10 && k <= 18 ? 0.4 : 0.99) }).out, [10, 11, 12, 13, 14, 15, 16, 17, 18]), 'not sure for a third of a second while the club moves: left out all the while');
check(!film({ p: (k) => (k >= 10 && k <= 18 ? 0.55 : 0.99), ray: (k) => k >= 10 && k <= 18 }).out.length, 'half sure and at the end of a shaft that is seen: drawn');
check(!film({ p: (k) => (k < 12 ? 0.1 : 0.99), turn: (k) => 90 + 8 * Math.max(0, k - 14) }).out.length, 'a club that rests at address is drawn although it is only known once it is sure of it');
check(is(film({ p: (k) => (k === 14 ? 0.1 : 0.99), turn: (k) => 90 + 20 * Math.max(0, k - 14), drawn: (k) => head(k === 14 ? 90 : k < 14 ? 30 : 90 + 20 * (k - 14)) }).out, [14]), 'turf that lies still while the club has gone on is not the club');
check(!film({ p: (k) => (k % 3 ? null : 0.99) }).out.length, 'pictures that were not looked at, between two in which it is sure: drawn');
check(is(film({ p: (k) => (k % 3 ? null : k === 12 ? 0.1 : 0.99), turn: (k) => 24 * Math.floor(k / 3) + 8 * (k % 3), drawn: (k) => (k >= 10 && k <= 14 ? [20, 20] : head(8 * k)) }).out, [10, 11, 12, 13, 14]), 'and around one in which nobody can tell: left out');
check(!film({ p: () => 0.1, w: 150 }).out.length || film({ p: () => 0.1, w: 150 }).out.every((k) => head(8 * k)[0] <= 150), 'a head beyond the edge of the picture stays: its shaft says which way it is');
{
  // the way of the clubhead goes past a picture in which it is lost and does not turn aside for it
  const { tr } = film({ p: (k) => (k === 12 ? 0.4 : 0.99), drawn: (k) => (k === 12 ? [210, 640] : head(8 * k)) }), sp = clubSeenPath(tr.club, tr.clubDisp, { view: 'dtl' }), q = sp[12]?.head, m = head(96);
  check(!q || Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.05 * S, `the way of the clubhead passes a lost picture by (${q ? Math.hypot(q[0] - m[0], q[1] - m[1]).toFixed(1) : 'no point'} px beside the real way)`);
}
console.log(bad ? `${bad} failed` : 'all ok'); process.exit(bad ? 1 : 0);
