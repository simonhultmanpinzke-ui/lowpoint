// What happened to the last lesson's fixes: the same measurement at the same position, then and now.
import { isNum } from '../util/math.js';
import { tolFor, SCORE_MIN_CONF } from './score.js';

/** how far outside the range a value sits; 0 inside */
const out = (v, r) => (v < r.lo ? r.lo - v : v > r.hi ? v - r.hi : 0);

/**
 * One line for each of the last lesson's fixes that this video could measure again.
 * how: 'in' (now in the tour range), 'closer', 'further', or 'same': two readings of an unchanged swing differ by about
 * 1.4 times what one reading is off by, so a smaller change than that is not called one.
 * @param fixes the earlier lesson's fixes (reveal.js lessonFields) @param table this swing's measurements (diagnose.js)
 */
export function sinceLast(fixes, table) {
  const seen = new Set(), list = [];
  for (const f of fixes || []) {
    const e = f?.ev?.[0]; if (!e || !isNum(e.v) || !e.ref || seen.has(e.id + e.P)) continue;
    const r = (table || []).find((x) => x.id === e.id && x.P === e.P); if (!r || !isNum(r.v) || (r.conf ?? 1) < SCORE_MIN_CONF) continue;
    seen.add(e.id + e.P);
    const ref = r.ref?.tour || e.ref, tol = tolFor(e.id) ?? (ref.hi - ref.lo) / 4, a = out(e.v, ref), b = out(r.v, ref);
    const how = Math.abs(r.v - e.v) < 1.4 * tol ? 'same' : b <= tol / 2 && a > tol / 2 ? 'in' : b < a ? 'closer' : b > a ? 'further' : 'same';
    list.push({ id: e.id, P: e.P, label: e.label, title: f.title, unit: e.unit, was: e.v, v: r.v, ref: { lo: ref.lo, hi: ref.hi }, how });
  }
  return list;
}
