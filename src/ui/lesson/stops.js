// The positions a lesson goes through, and how the numbers at each of them sit against the tour. The waiting screen, the lesson and the numbers
// all show the same row.
import { notInClip, POSITIONS, P_NAMES } from '../../engine/metrics.js';
import { PHASE_NAMES } from '../../engine/putting.js';
import { SCORE_MIN_CONF } from '../../engine/score.js';

/** [{ id, short, name, t }], a whole stroke last for a putt (it has no time of its own) */
export const swingStops = (R) => (R.kind === 'swing'
  ? POSITIONS.filter((P) => !notInClip(R.P).includes(P)).map((P) => ({ id: P, short: P, name: P_NAMES[P], t: R.P[P].t, est: !!R.P[P].estimated }))
  : [['address', 'Address'], ['top', 'Top'], ['impact', 'Impact'], ['finish', 'Finish']].filter(([id]) => R.phases[id]).map(([id, short]) => ({ id, short, name: PHASE_NAMES[id], t: R.phases[id].t })).concat([{ id: 'stroke', short: 'Stroke', name: 'Whole stroke', t: null }]));

/** [in the tour range, just outside, outside] at one position, of the numbers that are scored */
export const countsAt = (D, P) => { const n = [0, 0, 0]; for (const r of D.table) if (r.P === P && r.level >= 0 && r.conf >= SCORE_MIN_CONF && r.ref?.tour) n[Math.min(2, r.level)]++; return n; };
