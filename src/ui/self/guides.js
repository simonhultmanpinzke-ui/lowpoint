// The lines golfers check a swing against, put on by the app from how the golfer stood at address: from the side the line of the shaft and the
// line to the shoulders, the back of the hips and the head; from the front the head and both hips. They are drawings like any other: every one
// can be dragged, recoloured or taken off.
import { between } from './body.js';
import { placing } from './level.js';

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], BUTTER = '#F3EBB2', EMBER = '#FF6A35', BLUE = '#4CC9F0', VIOLET = '#9D99FF';

/**
 * @param o { known: Map frame -> 33 joints (0..1), club: Map frame -> clubhead or null, i: the address frame, view: 'dtl' | 'fo', w, h: the size of the picture, tilt: by how much it is put straight }
 * @returns [{ tool, color, w, pts, guide }] in 0..1, first the one that matters most; [] where the body is not known at address
 */
export function guidesFor({ known, club = null, i, view, w, h, tilt = 0 }) {
  const f = between(known, i, 60); if (!f) return []; const { px, n: N } = placing({ x: 0, y: 0, w, h }, tilt), J = f.map(px), sh = mid(J[11], J[12]), hp = mid(J[23], J[24]), feet = mid(J[27], J[28]), toes = mid(J[31], J[32]), hands = mid(J[15], J[16]);
  const back = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]); if (!(back > 4)) return []; const out = [], add = (id, tool, color, a, b) => out.push({ tool, color, w: 3.5, pts: [N(a), N(b)], guide: id });
  const ears = mid(J[7], J[8]), r = 0.24 * back, head = [(ears[0] + J[0][0]) / 2, (ears[1] + J[0][1]) / 2 - 0.02 * back], top = head[1] - 1.3 * r;
  if (view === 'fo') {
    const [a, b] = [J[23], J[24]].sort((p, q) => p[0] - q[0]), out2 = Math.max(0.6 * (b[0] - a[0]), 0.15 * back), hd = [ears[0], ears[1] - 0.05 * back]; add('head', 'circle', EMBER, hd, [hd[0] + 0.29 * back, hd[1]]);
    add('hipA', 'line', BLUE, [a[0] - out2, feet[1]], [a[0] - out2, sh[1]]); add('hipB', 'line', BLUE, [b[0] + out2, feet[1]], [b[0] + out2, sh[1]]); return out;
  }
  // the clubhead behind the ball, where it was seen; the shaft's line runs through the hands, on past the shoulders
  let c = null; if (club?.size) for (let d = 0; d <= 8 && !c; d++) c = club.get(i - d) || club.get(i + d) || null;
  const from = c && px(c), through = (p, y) => { const u = (y - from[1]) / (p[1] - from[1]); return [from[0] + (p[0] - from[0]) * u, y]; };
  if (from && from[1] - hands[1] > 0.3 * back) { add('shaft', 'line', BUTTER, from, through(hands, top)); add('shoulders', 'line', VIOLET, from, through(sh, top)); }
  const ahead = Math.sign((from ? from[0] : toes[0]) - hp[0]) || 1, x = hp[0] - ahead * 0.27 * back; add('hips', 'line', BLUE, [x, feet[1]], [x, sh[1]]); add('head', 'circle', EMBER, head, [head[0] + r, head[1]]); return out;
}
