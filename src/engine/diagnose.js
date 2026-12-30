// Turns measurements into ranked coaching findings: what is happening, why it matters, what to do.
// Every finding cites the numbers it rests on and carries the confidence of the weakest of them.
import { refFor, puttRefFor, clubCategory, TRACKMAN_TOUR } from '../data/reference.js';
import { isNum } from '../util/math.js';
import { judge } from './score.js';
import { measureBuild, personalRef, buildShift } from './build.js';

/** Status of one value against a reference range: 0 inside, 1 just outside, 2 well outside. */
export function grade(v, ref) {
  if (!ref || !isNum(v)) return { level: -1, dev: 0 };
  const half = Math.max(1e-6, (ref.hi - ref.lo) / 2);
  if (v >= ref.lo && v <= ref.hi) return { level: 0, dev: 0 };
  const d = v < ref.lo ? (v - ref.lo) / half : (v - ref.hi) / half;
  return { level: Math.abs(d) < 0.6 ? 1 : 2, dev: d };
}

/** Below this confidence a finding is shown as unconfirmed instead of as a priority. */
export const CONFIRM_CONF = 0.45;
const fmt = (v, d = 1) => (isNum(v) ? (Math.abs(v) < 0.5 * 10 ** -d ? '0' : v.toFixed(d).replace(/^-/, '\u2212')) : '—');
const sgn = (v, d = 1) => (isNum(v) ? (v > 0 ? '+' : '') + fmt(v, d) : '—');

function val(M, id, P) { const m = M[id]; const x = m && m.values[P]; return x ? x : null; }

/** Build the comparison table (every metric × position) with references. */
export function scoreTable(result) {
  const rows = [];
  const M = result.metrics;
  for (const id of Object.keys(M)) {
    const m = M[id];
    for (const P of Object.keys(m.values)) {
      const x = m.values[P];
      const ref = result.kind === 'swing' ? personalRef(refFor(id, P, result.club), result.build, id, P) : puttRefFor(id, P);
      const g = grade(x.v, ref && ref.tour);
      // the status allows for what video can measure, as the score does: a value within the camera's
      // error of the range is not flagged
      const lv = result.kind === 'swing' ? judge(x.v, ref && ref.tour, id) : null;
      if (lv != null) g.level = lv;
      rows.push({ id, P, label: m.label, group: m.group, unit: m.unit, v: x.v, conf: x.conf, ref, ...g });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Full swing

/**
 * How far one value sits outside its tour range for this golfer (the range moved for their build):
 * { v, conf, ref, level, dev, flag, sev }. `level` is the score's judgement (0 inside, 1 just outside, 2 well
 * outside, allowing for what video can measure) and `dev` the distance past the range in half-ranges (negative
 * below). `flag` needs both to say outside, so a value within a camera's error of the range is not coached;
 * `sev` is the finding's weight, 0.45 to 2 by how far out it is. Null without a value or a range.
 */
function outside(g, R, id, P) {
  const x = g(id, P);
  const ref = x ? personalRef(refFor(id, P, R.club), R.build, id, P)?.tour : null;
  if (!x || !ref) return null;
  const lv = judge(x.v, ref, id);
  const level = lv == null ? 0 : lv, dev = grade(x.v, ref).dev;
  const flag = level >= 1 && Math.abs(dev) >= 0.6;
  return { v: x.v, conf: x.conf, ref, level, dev, flag, sev: Math.min(2, (level >= 2 ? 0.8 : 0.45) + 0.5 * Math.min(Math.abs(dev), 2)), P };
}
// How far outside its own way up the clubhead has to come down to be over the top, inches: past every one of 23 tour players filmed from behind (3 at the most), and past 12 of 28 amateurs
const OUTSIDE = 4.5;
const worstOf = (...qs) => qs.filter((q) => q && q.flag).reduce((m, q) => (!m || q.sev > m.sev ? q : m), null);

const SWING_RULES = [
  {
    id: 'early-extension',
    title: 'Hips move toward the ball in the downswing (early extension)',
    area: 'Body',
    test: (g) => {
      const t7 = g('pelvisThrust', 'P7'), sp1 = g('spineDTL', 'P1'), sp7 = g('spineDTL', 'P7'), hr = g('handleRise', 'P7');
      const loss = sp1 && sp7 ? sp1.v - sp7.v : NaN;
      let score = 0; const ev = [];
      // each threshold sits half a video tolerance past the tour limit (as the score does): the spine
      // loss is the difference of two camera estimates good to about 4° each, so its margin is 3°; tour
      // players lose about 5° on average (40° at address to 35° at impact)
      if (t7 && t7.v > 3) { score += Math.min(2, (t7.v - 3) / 1.5 + 0.8); ev.push(['pelvisThrust', 'P7']); }
      if (loss > 10) { score += Math.min(2, (loss - 10) / 4 + 0.8); ev.push(['spineDTL', 'P1'], ['spineDTL', 'P7']); }
      if (hr && hr.v > 4.1) { score += 0.6; ev.push(['handleRise', 'P7']); }
      return score > 0.7 ? { score, ev, extra: { loss } } : null;
    },
    what: (g, x) => `From address to impact your pelvis moves ${fmt(g('pelvisThrust', 'P7')?.v)} in toward the ball${isNum(x.loss) ? ` and your spine angle (down the line) straightens by ${fmt(x.loss, 0)}°` : ''}. Tour players keep the pelvis within about 2.5 in of its address depth and lose only a few degrees of posture before impact.`,
    why: 'When the hips push toward the ball there is no room left for the arms and club. To avoid hitting the ground, the body stands up and the hands rise, so the club comes in either on its toe or with the face being flipped closed by the hands.',
    effect: 'Typical results: blocks right and quick hooks from a flipped face, thin and toe strikes, inconsistent contact under pressure.',
    cause: 'Often a reaction to a steep downswing or to a lack of hip mobility; also a trail foot that releases early (heel up long before impact).',
    fix: 'Keep the trail hip pocket back as you start down, and let the lead hip move back and up, not forward. The belt buckle should turn to the target with the seat staying near its address line.',
    drill: 'Chair or alignment-rod drill: set a chair just touching your seat at address. Make slow swings where your lead glute stays on the chair through impact. Progress to half speed, then full.',
    feel: 'Seat stays back, chest stays over the ball.',
    model: 'The classic model keeps its seat on the address line well past impact; the power model moves down and back in transition before posting up.',
  },
  {
    id: 'over-the-top',
    title: 'Club and hands start down outside the backswing (over the top)',
    area: 'Plane',
    test: (g) => {
      let score = 0; const ev = [];
      const hd = g('headPathP6', 'P6'), hp = g('handPathP5', 'P5'), hh = g('p6HeadVsHands', 'P6'), cp = g('clubPath', 'P7'), told = hd && hd.conf >= CONFIRM_CONF;
      // What tells is the clubhead: coming down well outside its own way up. Where the shaft points at P5, asked here before, reads the same for tour players as
      // for amateurs. Outside its way up and yet behind the hands, the club was taken away far inside and comes down from there: that is not over the top
      if (told) {
        if (hd.v < OUTSIDE || (hh && hh.v < -3)) return null;
        score += Math.min(2, (hd.v - OUTSIDE) / 4 + 1); ev.push(['headPathP6', 'P6']);
      }
      // next to it only what is sure enough itself; without it (the way up is not in the clip) all there is. Wrists blur by an inch or more at downswing speed, so only a clear loop counts
      const says = (x) => x && (!told || x.conf >= CONFIRM_CONF);
      if (says(hp) && hp.v > 1.5) { score += Math.min(2, (hp.v - 1.5) / 1.5 + 0.6); ev.push(['handPathP5', 'P5']); }
      if (says(hh) && hh.v > 2.5) { score += 0.8; ev.push(['p6HeadVsHands', 'P6']); }
      if (says(cp) && cp.v < -3) { score += Math.min(1.5, (-cp.v - 3) / 2 + 0.5); ev.push(['clubPath', 'P7']); }
      return score > 0.9 ? { score, ev } : null;
    },
    what: (g) => {
      const parts = [], hd = g('headPathP6', 'P6'), hp = g('handPathP5', 'P5'), hh = g('p6HeadVsHands', 'P6'), cp = g('clubPath', 'P7'), says = (x) => x && (!hd || x.conf >= CONFIRM_CONF);
      if (hd) parts.push(`coming down, the clubhead is ${fmt(Math.abs(hd.v), 0)} in ${hd.v > 0 ? 'outside' : 'inside'} where it was at the same height going back`);
      if (says(hp)) parts.push(`at P5 your hands are ${fmt(Math.abs(hp.v))} in ${hp.v > 0 ? 'outside' : 'inside'} where they were at the same height going back`);
      if (says(hh)) parts.push(`at P6 the clubhead is ${fmt(Math.abs(hh.v))} in ${hh.v > 0 ? 'outside' : 'behind'} the hands`);
      if (says(cp)) parts.push(`the estimated path at impact is ${fmt(Math.abs(cp.v))}° ${cp.v > 0 ? 'in-to-out' : 'out-to-in'}`);
      return `Down the line, ${parts.join(', ')}. Tour players bring the clubhead down on its way up or a few inches inside it, with the hands dropping slightly inside the backswing.`;
    },
    why: 'The downswing is being started by the shoulders and arms instead of the lower body. The club is thrown outward and steepens, so it has to travel across the ball from outside to in.',
    effect: 'Pulls and slices with the longer clubs, pull-draws or divots that point left with irons, glancing contact and lost distance.',
    cause: 'Upper-body-first transition; trail elbow staying behind the body; often a club that was laid off or an open face at the top that the player is subconsciously steering.',
    fix: 'Start down with the lower body: a small shift to the lead foot and a turn of the pelvis while the back stays toward the target for a moment. Let the trail elbow work down in front of the trail hip, which drops the club behind the hands.',
    drill: 'Pump drill: swing to the top, pump down to P5 with the hands dropping inside and the clubhead behind the hands, back to the top, then swing through. Put a headcover just outside and behind the ball: a steep path hits it.',
    feel: 'Back to the target a beat longer; hands fall before they move toward the ball.',
    model: 'Both models shallow the shaft: at P5 the power model’s shaft points about 5 in inside the ball, the classic model’s about 4 in.',
  },
  {
    id: 'stuck-under',
    title: 'Club drops too far behind you (stuck / under the plane)',
    area: 'Plane',
    test: (g) => {
      let score = 0; const ev = [];
      const sp = g('shaftPointsP5', 'P5'), hh = g('p6HeadVsHands', 'P6'), te = g('trailElbowP6', 'P6'), cp = g('clubPath', 'P7');
      if (sp && sp.v < -12) { score += Math.min(2, (-12 - sp.v) / 5 + 0.6); ev.push(['shaftPointsP5', 'P5']); }
      if (hh && hh.v < -5) { score += 0.8; ev.push(['p6HeadVsHands', 'P6']); }
      if (te && te.v < 0) { score += 0.7; ev.push(['trailElbowP6', 'P6']); }
      if (cp && cp.v > 5) { score += Math.min(1.5, (cp.v - 5) / 2 + 0.5); ev.push(['clubPath', 'P7']); }
      return score > 1 ? { score, ev } : null;
    },
    what: (g) => `In the downswing the club works well behind your hands${g('shaftPointsP5', 'P5') ? `: at P5 the shaft points ${fmt(Math.abs(g('shaftPointsP5', 'P5').v))} in inside the ball` : ''}${g('trailElbowP6', 'P6') ? `, and the trail elbow is ${fmt(Math.abs(g('trailElbowP6', 'P6').v))} in ${g('trailElbowP6', 'P6').v >= 0 ? 'in front of' : 'behind'} the trail hip at P6` : ''}.`,
    why: 'When the club gets too far behind the body, the body has to stop rotating to let the arms catch up, and the hands have to flip the face closed.',
    effect: 'Blocks to the right, then hooks when the hands over-react; fat shots when the club reaches the ground early.',
    cause: 'Too much lateral slide in transition, a trail shoulder that drops, or the arms getting too deep at the top.',
    fix: 'Keep the trail elbow in front of the trail hip and keep rotating the chest through impact so the arms stay in front of you.',
    drill: 'Feet-together swings at 70%: they kill the slide and force rotation. Then a "split-hands" drill to feel the trail arm in front of the body.',
    feel: 'Chest keeps turning; hands stay in front of the sternum.',
    model: 'In the classic model the hands stay in front of the chest throughout; the clubhead is barely behind the hands at P6.',
  },
  {
    id: 'sway',
    title: 'Lateral sway away from the target in the backswing',
    area: 'Body',
    test: (g) => {
      const ps = g('pelvisSway', 'P4'), hs = g('headSway', 'P4');
      let score = 0; const ev = [];
      if (ps && ps.v < -2) { score += Math.min(2, (-2 - ps.v) / 1.5 + 0.8); ev.push(['pelvisSway', 'P4']); }
      if (hs && hs.v < -3.5) { score += Math.min(1.5, (-3.5 - hs.v) / 1.5 + 0.6); ev.push(['headSway', 'P4']); }
      return score > 0.7 ? { score, ev } : null;
    },
    what: (g) => `At the top your pelvis has moved ${fmt(Math.abs(g('pelvisSway', 'P4')?.v ?? NaN))} in away from the target${g('headSway', 'P4') ? ` and your head ${fmt(Math.abs(g('headSway', 'P4').v))} in` : ''}. Tour pelvises move less than 2 in at the top; the turn happens around the trail hip, not past it.`,
    why: 'A slide moves the bottom of the swing back. To strike the ball you then have to slide back the same amount at exactly the right time, which rarely happens.',
    effect: 'Fat and thin strikes, weak pushes, loss of power because the turn is replaced by a shift.',
    cause: 'Trail knee straightening or bowing out, or trying to "load" by moving the body instead of turning.',
    fix: 'Turn the trail hip pocket back behind you while the trail knee keeps its flex and stays inside the trail foot.',
    drill: 'Place an alignment rod vertically just outside the trail hip at address. Make backswings where the hip turns away from the rod rather than bumping it.',
    feel: 'Trail hip turns behind you; weight stays on the inside of the trail foot.',
    model: 'The classic model’s pelvis barely drifts at the top (well under an inch); the power model also turns in a small circle.',
  },
  {
    id: 'hang-back',
    title: 'Not enough shift to the lead side through impact',
    area: 'Body',
    test: (g, R) => {
      const ps = g('pelvisSway', 'P7'), com = g('com', 'P7');
      // a driver is hit from further back in the stance than an iron, so it asks for less shift
      const psLo = (refFor('pelvisSway', 'P7', R.club)?.tour?.lo ?? 2.8) - 0.8, comLo = refFor('com', 'P7', R.club)?.tour?.lo ?? 52;
      let score = 0; const ev = [];
      if (ps && ps.v < psLo) { score += Math.min(2, (psLo - ps.v) / 1.2 + 0.7); ev.push(['pelvisSway', 'P7']); }
      if (com && com.v < comLo) { score += Math.min(1.5, (comLo - com.v) / 8 + 0.5); ev.push(['com', 'P7']); }
      return score > 0.8 ? { score, ev, extra: { tour: refFor('pelvisSway', 'P7', R.club)?.tour?.mean ?? 3.9 } } : null;
    },
    what: (g, x) => `At impact your pelvis is only ${fmt(g('pelvisSway', 'P7')?.v)} in toward the target from address${g('com', 'P7') ? `, with the body's centre of mass about ${fmt(g('com', 'P7').v, 0)}% of the way to the lead foot` : ''}. Tour players arrive about ${fmt(x.tour ?? 3.9, 1)} in forward with most of their mass toward the lead side.`,
    why: 'If the pelvis does not move forward, the club reaches the ground too early. The hands then have to flip to make contact.',
    effect: 'Fat or thin iron shots, high weak flight, ground before ball.',
    cause: 'Reverse pivot at the top, fear of hitting it fat, or a downswing that starts by turning in place.',
    fix: 'Start the downswing with a small bump of the lead hip toward the target, then turn. Finish with almost all of your weight on the lead foot and the trail toe just touching.',
    drill: 'Step drill: start with feet together, step toward the target with the lead foot as the club reaches the top, then swing. Hold the finish for 3 seconds.',
    feel: 'Lead hip moves toward the target before it turns.',
    model: 'The power model’s pelvis is well forward at impact (about 4–5 in) with the lead leg posting up.',
  },
  {
    id: 'restricted-turn',
    title: 'Short shoulder turn',
    area: 'Rotation',
    test: (g, R) => {
      // from one camera the turn comes from how narrow the shoulders look face on (a guide); with both, the 3D turn
      const id = R.two ? 'thoraxRot' : (g('thoraxTurnFO', 'P4') ? 'thoraxTurnFO' : 'thoraxRot');
      const t4 = g(id, 'P4');
      // face on alone, the body model holds the shoulder line too wide at the top: a full turn can read as
      // 55-60° (motion capture and drawn test swings, 2026-12-17). Only a line that barely narrowed counts.
      const limit = id === 'thoraxTurnFO' ? 55 : 78;
      if (!t4 || t4.v >= limit) return null;
      return { score: Math.min(2.5, (limit - t4.v) / 8 + 0.8) * (id === 'thoraxTurnFO' ? 0.85 : 1), ev: [[id, 'P4'], ...(R.two ? [['pelvisRot', 'P4']] : [['pelvisTurnFO', 'P4'], ['pelvisRot', 'P4']]), ['xFactor', 'P4']], extra: { id, v: t4.v, pelvis: g(R.two ? 'pelvisRot' : 'pelvisTurnFO', 'P4')?.v ?? g('pelvisRot', 'P4')?.v } };
    },
    what: (g, x) => `Your chest turns ${fmt(x.v, 0)}° at the top${isNum(x.pelvis) ? ` (pelvis ${fmt(x.pelvis, 0)}°)` : ''}. Tour players average about 92°, the most powerful turners well over 100°.${x.id === 'thoraxTurnFO' ? ' Measured from the face-on video alone, so it is a guide: a down-the-line video gives the exact turn.' : ''}`,
    why: 'A short turn leaves the arms to make up the length of the swing, which pulls them out of sync with the body and reduces speed.',
    effect: 'Lost clubhead speed; arms-dominated swings that tend to come over the top.',
    cause: 'Limited thoracic mobility, a pelvis that is held too still, or arms that stop when they reach the top.',
    fix: 'Let the pelvis turn about 45° and keep turning the chest until your back faces the target. Lead heel can lift slightly if mobility is limited.',
    drill: 'Cross-arm turns: hold a club across your chest in posture and turn until the shaft points at the ball line behind you. 10 slow reps before practice.',
    feel: 'Back to the target, lead shoulder under the chin.',
    model: 'The classic model turns the chest about 98° at the top over roughly 47° of pelvis.',
  },
  {
    id: 'casting',
    title: 'Losing wrist hinge early (casting)',
    area: 'Arms & wrists',
    test: (g, R) => {
      let score = 0; const ev = [];
      const a5 = g('armShaft', 'P5'), a6 = g('armShaft', 'P6'), sl = g('shaftLean', 'P7'), ha = g('handsAhead', 'P7');
      if (a5 && a5.v > 105) { score += Math.min(2, (a5.v - 105) / 10 + 0.6); ev.push(['armShaft', 'P5']); }
      if (a6 && a6.v > 128) { score += Math.min(2, (a6.v - 128) / 10 + 0.6); ev.push(['armShaft', 'P6']); }
      // forward lean at impact is judged against the club: little with a fairway wood, most with a wedge
      const slMin = (refFor('shaftLean', 'P7', R.club)?.tour?.lo ?? 6) - 3, haMin = (refFor('handsAhead', 'P7', R.club)?.tour?.lo ?? 3) - 1.5;
      if (sl && R.cat !== 'driver' && sl.v < slMin) { score += Math.min(1.5, (slMin - sl.v) / 3 + 0.5); ev.push(['shaftLean', 'P7']); }
      if (ha && R.cat !== 'driver' && ha.v < haMin) { score += 0.6; ev.push(['handsAhead', 'P7']); }
      return score > 0.8 ? { score, ev } : null;
    },
    what: (g) => {
      const p = [];
      if (g('armShaft', 'P5')) p.push(`at P5 the angle between your lead arm and the shaft is ${fmt(g('armShaft', 'P5').v, 0)}° (tour about 85°)`);
      if (g('armShaft', 'P6')) p.push(`at P6 it is ${fmt(g('armShaft', 'P6').v, 0)}° (tour about 105°)`);
      if (g('shaftLean', 'P7')) p.push(`at impact the shaft leans ${fmt(g('shaftLean', 'P7').v, 0)}° ${g('shaftLean', 'P7').v >= 0 ? 'forward' : 'backward'} (tour irons about 10° forward)`);
      return p.length ? p.join('; ').replace(/^./, (c) => c.toUpperCase()) + '.' : 'The wrist hinge is released early.';
    },
    why: 'The angle stored between the lead arm and the shaft is speed waiting to be used at the bottom. Releasing it from the top spends that speed before the ball and adds loft.',
    effect: 'High, weak iron shots, fat and thin contact, loss of compression and distance.',
    cause: 'Usually a lack of pelvis rotation and forward shift: the hands throw the club to give it speed the body did not provide.',
    fix: 'Keep rotating the body through impact so the hands arrive in front of the ball. The lead wrist should be flat or slightly bowed at impact.',
    drill: 'Impact bag or towel drill: hit a folded towel 4 in behind the ball. Only a shallow, hands-forward strike misses the towel.',
    feel: 'Handle leads, clubhead last.',
    model: 'The power model keeps about 80° between lead arm and shaft at P5, more hinge than average.',
  },
  {
    id: 'lead-arm-top',
    title: 'Lead arm bends at the top',
    area: 'Arms & wrists',
    test: (g, R) => {
      // from one camera the angle is read as the camera sees it: a straight arm always looks straight, so a bend
      // that shows is real, if not its size
      const id = R.two ? 'leadElbow' : (g('leadElbow2D', 'P4') ? 'leadElbow2D' : 'leadElbow');
      // an arm that is already bent at address (the golfer's build) is judged from where it starts
      const e = g(id, 'P4'), lim = 28 + (buildShift(R.build, 'leadElbow', 'P4')?.d || 0);
      if (!e || e.v <= lim) return null;
      return { score: Math.min(2, (e.v - lim) / 10 + 0.6) * (id === 'leadElbow2D' ? 0.85 : 1), ev: [[id, 'P4']], extra: { id, v: e.v } };
    },
    what: (g, x) => `Your lead elbow is bent ${fmt(x.v, 0)}° at the top. Tour players keep it nearly straight (about 12°).${x.id === 'leadElbow2D' ? ' Seen from one camera, so the size is a guide.' : ''}`,
    why: 'A bending lead arm shortens the radius of the swing and makes the length of the arm at impact depend on timing.',
    effect: 'Inconsistent strike height (thin/fat), less width and speed.',
    cause: 'Over-swinging past the body’s turn, or a grip that is too tight in the trail hand.',
    fix: 'Stop the backswing when the lead arm wants to bend. Width matters more than length.',
    drill: 'Three-quarter swings holding a towel under the lead armpit; keep the lead arm long without locking it.',
    feel: 'Push the hands away from the trail shoulder at the top.',
    model: 'Both model swings show a straight, wide lead arm at P4.',
  },
  {
    id: 'chicken-wing',
    title: 'Lead elbow folds after impact',
    area: 'Arms & wrists',
    test: (g, R) => {
      const id = R.two ? 'leadElbow' : (g('leadElbow2D', 'P8') ? 'leadElbow2D' : 'leadElbow');
      const e = g(id, 'P8'), lim = 45 + (buildShift(R.build, 'leadElbow', 'P8')?.d || 0);
      if (!e || e.v <= lim) return null;
      return { score: Math.min(2, (e.v - lim) / 12 + 0.6) * (id === 'leadElbow2D' ? 0.85 : 1), ev: [[id, 'P8']], extra: { id, v: e.v } };
    },
    what: (g, x) => `With the shaft parallel after impact (P8) your lead elbow is bent ${fmt(x.v, 0)}°. Tour arms are still extending at this point.${x.id === 'leadElbow2D' ? ' Seen from one camera, so the size is a guide.' : ''}`,
    why: 'The lead arm folds when the body stops turning and the arms keep going, or when the player holds the face open.',
    effect: 'Weak fades and slices, loss of distance.',
    cause: 'Body rotation stalls through impact; the hands try to steer the face.',
    fix: 'Keep the chest turning to the target so both arms extend through P8.',
    drill: 'Hit half shots with the trail hand only; the arm must release and extend to hit it solid.',
    feel: 'Both arms long past the ball.',
    model: 'At P8 both models have both arms extended with the shaft in line with the lead arm.',
  },
  {
    id: 'loses-posture',
    title: 'Head and chest rise before impact',
    area: 'Body',
    test: (g) => {
      const hl = g('headLift', 'P7'), b1 = g('thoraxBend', 'P1'), b7 = g('thoraxBend', 'P7');
      let score = 0; const ev = [];
      if (hl && hl.v > 1.5) { score += Math.min(2, (hl.v - 1.5) / 1.2 + 0.6); ev.push(['headLift', 'P7']); }
      if (b1 && b7 && b1.v - b7.v > 14) { score += 0.8; ev.push(['thoraxBend', 'P1'], ['thoraxBend', 'P7']); }
      return score > 0.8 ? { score, ev } : null;
    },
    what: (g) => `At impact your head is ${fmt(g('headLift', 'P7')?.v)} in higher than at address. Tour heads are usually level or about an inch lower at impact.`,
    why: 'Rising changes the distance between your shoulders and the ball. The arms then have to reach for it.',
    effect: 'Thin and toe strikes, blocks.',
    cause: 'Often linked to early extension, or to a fast, steep downswing that leaves no room.',
    fix: 'Keep your chest over the ball and let the hips, not the shoulders, lift as the lead leg straightens after impact.',
    drill: 'Set your head against a soft object (a friend’s hand or a padded pole) in front of you and make slow swings keeping contact through impact.',
    feel: 'Chest covers the ball.',
    model: 'The power model actually drops the head 2–3 in by impact; the classic model stays close to level.',
  },
  {
    id: 'tempo',
    title: 'Tempo out of proportion',
    area: 'Tempo',
    test: (g) => {
      const t = g('tempoRatio', 'P7');
      if (!t) return null;
      if (t.v < 2.4) return { score: Math.min(2, (2.4 - t.v) / 0.3 + 0.5), ev: [['tempoRatio', 'P7'], ['backswingTime', 'P4'], ['downswingTime', 'P7']], extra: { quick: true } };
      if (t.v > 3.8) return { score: Math.min(2, (t.v - 3.8) / 0.4 + 0.5), ev: [['tempoRatio', 'P7'], ['backswingTime', 'P4'], ['downswingTime', 'P7']], extra: { quick: false } };
      return null;
    },
    what: (g, x) => `${g('backswingTime', 'P4') && g('downswingTime', 'P7') ? `Your backswing takes ${fmt(g('backswingTime', 'P4').v, 2)} s and the downswing ${fmt(g('downswingTime', 'P7').v, 2)} s, a ratio of` : 'Your backswing against your downswing is'} ${fmt(g('tempoRatio', 'P7')?.v)}:1. Most tour players are close to 3:1 regardless of swing speed.${x.quick ? ' Your backswing is rushed relative to your downswing.' : ' Your backswing is long relative to your downswing.'}`,
    why: 'A consistent 3:1 rhythm lets the body sequence properly; a rushed backswing usually means the transition starts with the arms.',
    effect: 'Timing-dependent strike and direction.',
    cause: 'Tension, or trying to generate speed from the top.',
    fix: 'Rehearse to a 3:1 count. Let the backswing finish before the downswing starts.',
    drill: 'Hit balls to a 3:1 metronome (for example 27 frames back, 9 down at 30 fps; or Tour Tempo tones).',
    feel: '“One-two-three … four.”',
    model: 'Both model swings run almost exactly 3:1.',
  },
  {
    id: 'sequence',
    title: 'Kinematic sequence out of order',
    area: 'Tempo',
    test: (g, R) => {
      const seq = R.sequence;
      if (!seq || !seq.order || seq.order.length < 3) return null;
      const want = ['pelvis', 'thorax', 'arm', 'club'].filter((s) => seq.order.includes(s));
      const bad = seq.order.some((s, i) => s !== want[i]);
      if (!bad) return null;
      return { score: 1.2, ev: [['seqPelvisPeak', 'P7'], ['seqThoraxPeak', 'P7'], ['seqArmPeak', 'P7']], extra: { order: seq.order } };
    },
    what: (g, x) => `Your segments reach peak speed in this order: ${x.order.join(' → ')}. Efficient swings go pelvis → chest → arm → club, each one faster than the last.`,
    why: 'When a later segment peaks too early, speed is lost instead of being passed on, and the club arrives out of position.',
    effect: 'Lost speed, and timing-dependent face control.',
    cause: 'Starting the downswing with the upper body or arms.',
    fix: 'Feel the pelvis start the downswing while the chest is still finishing the backswing.',
    drill: 'Step-through drill and medicine-ball throws from the trail side, starting each rep with the lead knee and hip.',
    feel: 'Lower body leads; arms are passengers until late.',
    model: 'Tour sequence: pelvis peaks around 520°/s, chest 760°/s, lead arm 1050°/s, club over 2000°/s, in that order.',
  },
  {
    id: 'pelvis-impact',
    title: 'Pelvis not open enough at impact',
    area: 'Rotation',
    test: (g, R) => {
      const p = g('pelvisRot', 'P7');
      const lim = (refFor('pelvisRot', 'P7', R.club)?.tour?.hi ?? -31) + 5;
      if (!p || p.v < lim) return null;
      return { score: Math.min(2, (p.v - lim) / 8 + 0.7), ev: [['pelvisRot', 'P7'], ['thoraxRot', 'P7']], extra: { tour: -(refFor('pelvisRot', 'P7', R.club)?.tour?.mean ?? -40) } };
    },
    what: (g, x) => `At impact your pelvis is ${fmt(Math.abs(g('pelvisRot', 'P7')?.v), 0)}° ${g('pelvisRot', 'P7')?.v <= 0 ? 'open' : 'closed'}. Tour players are about ${fmt(x.tour ?? 40, 0)}° open with this club (the power model around 50°).`,
    why: 'Without the pelvis leading, the arms and hands have to square the face on their own, which makes the strike timing-dependent.',
    effect: 'Hooks and blocks from a flipping release; reduced speed.',
    cause: 'Hanging back on the trail side, or a pelvis that slides instead of turning.',
    fix: 'Shift then turn: lead hip moves toward the target, then turns back behind you.',
    drill: 'Hold the finish with the belt buckle facing left of the target for three seconds after every shot.',
    feel: 'Hips open, chest just open, hands in front.',
    model: 'The power model is the reference for open hips at impact: about 50° open with the shoulder line about 12° open.',
  },
  {
    id: 'reverse-pivot',
    title: 'Upper body leans toward the target at the top (reverse pivot)',
    area: 'Body',
    test: (g) => {
      const hs = g('headSway', 'P4'), ts = g('thoraxSway', 'P4'), com = g('com', 'P4');
      let score = 0; const ev = [];
      if (hs && hs.v > 1) { score += Math.min(2, hs.v / 1.2 + 0.4); ev.push(['headSway', 'P4']); }
      if (ts && ts.v > 0.5) { score += 0.6; ev.push(['thoraxSway', 'P4']); }
      if (com && com.v > 55) { score += 0.6; ev.push(['com', 'P4']); }
      return score > 0.8 ? { score, ev } : null;
    },
    what: (g) => `At the top your head has moved ${fmt(g('headSway', 'P4')?.v)} in toward the target. Tour heads move slightly away from the target (about 1.5 in) as the chest turns over the trail leg.`,
    why: 'Leaning toward the target at the top means you have to move back away from it in the downswing, which is the opposite of what the swing needs.',
    effect: 'Steep, out-to-in swings, pulls and slices, fat shots.',
    cause: 'Trying to keep the head perfectly still while turning, or straightening the trail leg.',
    fix: 'Let the chest move over the trail leg as you turn. The head may drift an inch or two away from the target.',
    drill: 'Make backswings with a club across your shoulders: the trail shoulder should end over the trail heel.',
    feel: 'Turn behind the ball.',
    model: 'Both models’ chests move over the trail leg at the top.',
  },
  {
    id: 'top-position',
    title: 'Shaft direction at the top',
    area: 'Plane',
    test: (g) => {
      const a = g('topShaftAim', 'P4');
      if (!a || Math.abs(a.v) < 15) return null;
      return { score: Math.min(1.8, (Math.abs(a.v) - 15) / 8 + 0.6), ev: [['topShaftAim', 'P4']], extra: { across: a.v > 0 } };
    },
    what: (g, x) => `At the top the shaft points ${fmt(Math.abs(g('topShaftAim', 'P4')?.v), 0)}° ${x.across ? 'across the line (to the right of the target for a right-hander)' : 'laid off (left of the target for a right-hander)'}.`,
    why: (x) => (x.across ? 'Across the line usually comes from the arms swinging too deep and steep at the top; from there the club tends to come from the inside and the face has to be timed.' : 'Laid off at the top usually means the arms are too flat or the wrists cupped; the shaft then tends to be thrown outward and steep in transition.'),
    effect: (x) => (x.across ? 'Blocks and hooks, or pushes if the face does not catch up.' : 'Over-the-top moves, pulls and slices.'),
    cause: 'Arm and wrist structure at the top.',
    fix: 'Aim for the shaft roughly parallel to the target line at the top, with a flat lead wrist.',
    drill: 'Mirror checks at the top: stop with the club parallel to the target line and the lead wrist flat. 10 reps between shots.',
    feel: 'Hands above the trail shoulder, shaft over the trail shoulder pointing at the target.',
    model: 'The classic model is the benchmark: shaft parallel to the target line with a flat lead wrist.',
  },
  {
    id: 'head-depth',
    title: (x) => (x.toward ? 'Head moves in toward the ball' : 'Head moves away from the ball'),
    area: 'Body',
    test: (g, R) => {
      const a = outside(g, R, 'headThrust', 'P4'), b = outside(g, R, 'headThrust', 'P7');
      // the head point is the middle of the ears and nose, which a turning head and a bobbing body both move
      // by an inch or two: only a clear move in or out counts
      const w = worstOf(a && a.level >= 2 ? a : null, b && b.level >= 2 ? b : null);
      if (!w) return null;
      return { score: w.sev, ev: [['headThrust', w.P], ['headThrust', w.P === 'P4' ? 'P7' : 'P4']], extra: { toward: w.dev > 0, v: w.v, at: w.P, lo: w.ref.lo, hi: w.ref.hi } };
    },
    what: (g, x) => `Down the line, your head is ${fmt(Math.abs(x.v))} in ${x.v >= 0 ? 'closer to' : 'further from'} the ball than at address ${x.at === 'P4' ? 'at the top' : 'at impact'}. Tour heads stay within about an inch and a half of their address depth.`,
    why: (x) => (x.toward ? 'A head that moves in with the chest shortens the distance to the ball, so the arms have no room and the hands have to adjust at the last moment.' : 'A head that moves back from the ball means the chest has stood up or fallen back, so the hands have to reach for the ball.'),
    effect: (x) => (x.toward ? 'Toe and heel strikes, jammed shots, and blocks.' : 'Thin strikes and shots out of the heel.'),
    cause: (x) => (x.toward ? 'Often early extension of the hips, or a chest that tips over the ball to find it.' : 'Standing up out of the posture, or the hips pushing the body back.'),
    fix: 'Keep your chest at the same distance from the ball while the shoulders turn under it; let the arms swing around, not the head.',
    drill: 'Set a club or a chair behind your head in a down-the-line mirror or phone video, and make slow swings that keep your head the same distance from it.',
    feel: 'Head stays at the same depth.',
  },
  {
    id: 'arm-depth',
    title: (x) => (x.shallow ? 'Hands out in front of you at the top' : 'Hands too deep behind you at the top'),
    area: 'Arms & wrists',
    test: (g, R) => {
      const q = outside(g, R, 'handsHeelTop', 'P4');
      if (!q || !q.flag) return null;
      return { score: q.sev, ev: [['handsHeelTop', 'P4']], extra: { shallow: q.dev > 0, v: q.v, lo: q.ref.lo, hi: q.ref.hi } };
    },
    what: (g, x) => (x.shallow
      ? `Down the line, at the top your hands are ${fmt(x.v)} in out past a line straight up from your heels, toward the ball. Good depth keeps them within about ${fmt(x.hi, 0)} in of that line.`
      : `Down the line, at the top your hands are ${fmt(Math.abs(x.v))} in behind a line straight up from your heels. Good depth keeps them within about ${fmt(-x.lo, 0)} in of that line.`),
    why: (x) => (x.shallow ? 'Hands out in front of the body at the top leave the club steep. To reach the ball it has to go over the top, or the arms are pulled in against the body at the last moment.' : 'Hands tucked far behind the line leave the club behind you. It then has to come down from the inside, so the arms stall or the hands flip to catch up.'),
    effect: (x) => (x.shallow ? 'Pulls and slices, thin and fat strikes, and a narrow arc.' : 'Blocks and hooks, and fat shots from a club that gets stuck.'),
    cause: (x) => (x.shallow ? 'Lifting the arms in the backswing instead of turning the shoulders under them, or a chest that does not turn fully.' : 'Wrapping the arms around the back instead of letting the chest carry them, or a trail elbow that pulls behind you.'),
    fix: (x) => (x.shallow ? 'Turn the chest until the lead shoulder is under your chin and let the arms follow it back and around, so the hands finish over your trail side, not out in front.' : 'Keep the arms in front of the chest at the top: turn the chest, let the trail elbow fold toward the ground and do not wrap the arms behind you.'),
    drill: 'Draw a line straight up from your heels on a down-the-line video. Make slow backswings, stop at the top and check where the hands are against that line. Change the turn first and check again.',
    feel: (x) => (x.shallow ? 'Hands over the back foot.' : 'Hands in front of the trail shoulder.'),
  },
  {
    id: 'flying-elbow',
    title: 'Trail elbow flies out at the top',
    area: 'Arms & wrists',
    test: (g, R) => {
      const q = outside(g, R, 'trailElbowTop', 'P4');
      // many good players swing this way: it counts for little unless it is clear, and never as a priority on its own
      if (!q || !q.flag || q.dev < 0) return null;
      return { score: Math.min(1.1, q.sev * 0.7), ev: [['trailElbowTop', 'P4']], extra: { v: q.v } };
    },
    what: (g, x) => `Down the line, at the top your folded trail elbow points ${fmt(x.v, 0)}° behind you from straight down. On most golfers it points at the ground.`,
    why: 'With the elbow out and behind the body the trail arm has to come back in before the club can drop, so it is harder to start down from the inside. Many good players swing this way: it is a problem only if the club comes over the top or the strike depends on timing.',
    effect: 'Over-the-top pulls and slices, or timing-dependent strikes.',
    cause: 'Often a stiff shoulder or upper back, or a trail arm that lifts instead of folding.',
    fix: 'Fold the trail arm so the elbow points down toward the ground at the top, in front of the trail side of your chest.',
    drill: 'Half swings with a towel held lightly between the trail elbow and your side. Let it fall only after the top.',
    feel: 'Trail elbow points at the ground.',
    model: 'Most golfers, tour players included, fold the trail elbow to point at the ground at the top.',
  },
  {
    id: 'hip-turn',
    title: (x) => (x.little ? 'Hips barely turn going back' : 'Hips turn too far going back'),
    area: 'Rotation',
    test: (g, R) => {
      const id = R.two ? 'pelvisRot' : (g('pelvisTurnFO', 'P4') ? 'pelvisTurnFO' : 'pelvisRot');
      const q = outside(g, R, id, 'P4');
      if (!q || !q.flag) return null;
      const little = q.dev < 0;
      // hips that turn a little too far are a smaller fault than hips that hold still
      const sc = little ? q.sev : Math.min(1.1, q.sev * 0.7);
      return { score: sc * (id === 'pelvisTurnFO' ? 0.85 : 1), ev: [[id, 'P4'], [R.two ? 'thoraxRot' : 'thoraxTurnFO', 'P4'], ['xFactor', 'P4']], extra: { id, little, v: q.v, lo: q.ref.lo, hi: q.ref.hi } };
    },
    what: (g, x) => `At the top your hips have turned ${fmt(x.v, 0)}°. Tour players turn them about ${fmt(x.lo, 0)}° to ${fmt(x.hi, 0)}°.${x.id === 'pelvisTurnFO' ? ' Measured from the face-on video alone, so it is a guide: a down-the-line video gives the exact turn.' : ''}`,
    why: (x) => (x.little ? 'A lower body that holds still leaves the arms and shoulders to make the whole backswing, which pulls them out of sync with the body and leaves nothing to push against.' : 'Hips that turn as far as the chest give away the stretch between them, where much of the downswing speed comes from, and they tend to slide rather than turn on the way down.'),
    effect: (x) => (x.little ? 'Lost speed, and arm-driven swings that come over the top.' : 'Lost speed and timing-dependent strikes.'),
    cause: (x) => (x.little ? 'Stiff hips, a trail leg that locks straight, or a stance that is too wide.' : 'Trying to turn bigger by freeing the hips instead of the chest, or a trail knee that straightens.'),
    fix: (x) => (x.little ? 'Keep the trail knee flexed and let the trail hip turn back behind you, about 45°, while the chest keeps going.' : 'Keep the trail knee flexed and let the chest turn against the hips: the hips turn about 45°, the chest nearly twice that.'),
    drill: (x) => (x.little ? 'Hold a club across your hips and turn it back until it points about 45° behind the target line, keeping the trail knee flexed. 10 slow reps before practice.' : 'Hold a club across your hips and stop its turn at about 45°. Turn the chest on from there. 10 slow reps before practice.'),
    feel: (x) => (x.little ? 'Trail hip pocket moves back behind you.' : 'Hips turn about half as far as the chest.'),
    model: 'Tour players turn the pelvis about 46° at the top (the power model 50°, the classic model 47°).',
  },
  {
    id: 'chest-impact',
    title: (x) => (x.early ? 'Chest opens too early' : 'Chest is late to turn through impact'),
    area: 'Rotation',
    test: (g, R) => {
      const q = outside(g, R, 'thoraxRot', 'P7');
      // only with both cameras: from one, bend and side bend narrow the shoulder line as much as the turn does
      if (!R.two || !q || !q.flag) return null;
      return { score: q.sev, ev: [['thoraxRot', 'P7'], ['pelvisRot', 'P7']], extra: { early: q.dev < 0, v: q.v, lo: q.ref.lo, hi: q.ref.hi } };
    },
    what: (g, x) => `At impact your shoulder line is ${fmt(Math.abs(x.v), 0)}° ${x.v <= 0 ? 'open' : 'closed'}. On tour it is between ${x.hi > 0 ? 'about square' : `${fmt(-x.hi, 0)}°`} and ${fmt(-x.lo, 0)}° open with this club, with the hips well ahead of it.`,
    why: (x) => (x.early ? 'The shoulders have already turned toward the target before the club arrives, so the club is pulled across the ball from outside to in.' : 'A chest that is still closed at impact leaves the arms to catch up, so the hands have to flip the face closed.'),
    effect: (x) => (x.early ? 'Pulls and slices, weak glancing contact.' : 'Hooks and blocks, and timing-dependent strikes.'),
    cause: (x) => (x.early ? 'Starting the downswing with the shoulders, or a lower body that stalls so the chest takes over.' : 'A trail shoulder that stays back, or hanging back on the trail side.'),
    fix: (x) => (x.early ? 'Let the hips lead and keep the chest closed a beat longer: it should still look toward the ball when the hips are well open.' : 'Keep turning the chest toward the target through impact, with the hips already open ahead of it.'),
    drill: (x) => (x.early ? 'Slow swings pausing at P6 (shaft parallel in the downswing) with the chest still facing the ball and the belt buckle already left of the target.' : 'Half shots that finish with the chest facing the target and the trail shoulder under the chin.'),
    feel: (x) => (x.early ? 'Hips first, chest a beat later.' : 'Chest keeps turning to face the target.'),
    model: 'The power model\'s shoulder line is about 12° open at impact with the pelvis about 50° open: the shoulders trail the hips by some 38°.',
  },
  {
    id: 'late-hips',
    title: (x) => (x.early ? 'Hips start down before the top' : 'Hips start down late'),
    area: 'Tempo',
    test: (g, R) => {
      const id = R.two ? 'transitionLead' : 'transitionFO';
      const t = g(id, 'P4');
      if (!t) return null;
      // timing from video is good to about 40 ms: the limits sit well outside the tour range of -90 to 0 ms
      const late = t.v > 60, early = t.v < -180;
      if (!late && !early) return null;
      const sc = late ? Math.min(2, 0.7 + (t.v - 60) / 70) : Math.min(1, 0.5 + (-180 - t.v) / 150);
      return { score: sc * (id === 'transitionFO' ? 0.85 : 1), ev: [[id, 'P4']], extra: { early, v: t.v, rough: id === 'transitionFO' } };
    },
    what: (g, x) => `Your hips start turning back toward the target ${fmt(Math.abs(x.v), 0)} ms ${x.v >= 0 ? 'after' : 'before'} the top of the swing. Tour players start them about 40 ms before the club gets to the top.${x.rough ? ' Timed from the face-on video alone, so it is a guide.' : ''}`,
    why: (x) => (x.early ? 'Hips that start back before the backswing is finished cut the swing short and leave the arms and club behind, so the upper body has to rush to catch up.' : 'When the hips wait, the shoulders and arms start the downswing, so the club is thrown outward and steepens, and the body then has to catch up.'),
    effect: (x) => (x.early ? 'Short, rushed backswings and timing-dependent strikes.' : 'Over-the-top pulls and slices, and lost speed.'),
    cause: (x) => (x.early ? 'Tension, or a backswing that is rushed.' : 'An upper body in a hurry from the top, or hips that have no room to turn.'),
    fix: (x) => (x.early ? 'Finish the backswing, then start down: let the arms reach the top while the hips are still turning back.' : 'Start down with the lower body: a small shift to the lead foot while the arms are still finishing the backswing.'),
    drill: 'Step drill: start with feet together, step toward the target with the lead foot as the club reaches the top, then swing.',
    feel: (x) => (x.early ? 'Top first, then the hips.' : 'Lower body starts, arms follow.'),
    model: 'Tour hips start turning back before the club reaches the top, by about 40 ms on average.',
  },
  {
    // Address checks, as one finding naming the check furthest from the tour range. Each is changed
    // before the club moves, which is why a set-up fault counts as a quick fix.
    id: 'setup',
    title: (g, x) => setupText(x, 'title'),
    area: 'Set-up',
    test: (g, R) => {
      let best = null;
      for (const id of Object.keys(SETUP)) {
        const x = g(id, 'P1');
        if (!x || x.conf < 0.5) continue;
        const ref = refFor(id, 'P1', R.club)?.tour;
        const gr = grade(x.v, ref);
        if (gr.level < 2 || judge(x.v, ref, id) < 2) continue;
        if (!best || Math.abs(gr.dev) > Math.abs(best.dev)) best = { id, v: x.v, dev: gr.dev, ref };
      }
      if (!best) return null;
      return { score: Math.min(1.6, 0.6 + Math.abs(best.dev) * 0.35), ev: [[best.id, 'P1']], extra: best };
    },
    what: (g, x) => setupText(x, 'what'),
    why: (x) => setupText(x, 'why'),
    effect: (x) => setupText(x, 'effect'),
    cause: 'Set-up habits drift without a reference, and every swing after builds on them.',
    fix: (x) => setupText(x, 'fix'),
    drill: (x) => setupText(x, 'drill'),
    feel: (x) => setupText(x, 'feel'),
    model: 'Both models set up the same way every time.',
  },
];

const mid = (r) => (isNum(r.mean) ? r.mean : (r.lo + r.hi) / 2);
/** One part of a set-up check's advice: written as fixed text, or as a function of the measurement. */
const setupText = (x, part) => { const t = SETUP[x.id][part]; return typeof t === 'function' ? t(x) : t; };
const SETUP = {
  ballPos: {
    title: (x) => (x.dev < 0 ? 'Ball too far back in your stance' : 'Ball too far forward in your stance'),
    what: (x) => `At address the ball sits ${fmt(x.v, 0)}% of the way from your trail ankle to your lead ankle. With this club most tour players have it at ${fmt(x.ref.lo, 0)} to ${fmt(x.ref.hi, 0)}%.`,
    why: (x) => (x.dev < 0 ? 'The club reaches a ball that sits back early in its arc, while it is still travelling down and out, so the strike is steep and the ball tends to start right of target (for a right-hander).' : 'The club reaches a ball that sits forward late in its arc, after it has started back up and in, so thin strikes and pulls are common.'),
    effect: (x) => (x.dev < 0 ? 'Low pushes and deep divots.' : 'Thin strikes and pulls, or fat shots when the body hangs back to reach it.'),
    fix: (x) => `Move the ball ${x.dev < 0 ? 'toward your lead foot' : 'back toward the centre'} until it sits about ${fmt(mid(x.ref), 0)}% of the way across your stance.`,
    drill: 'Lay one club along your toes and a second at right angles through the ball. Check the gap before every shot this week.',
    feel: 'Same ball spot, every swing.',
  },
  stanceRatio: {
    title: (x) => (x.dev < 0 ? 'Stance too narrow' : 'Stance too wide'),
    what: (x) => `Your ankles are ${fmt(x.v, 2)} times your shoulder width apart. With this club most tour players stand ${fmt(x.ref.lo, 2)} to ${fmt(x.ref.hi, 2)} times.`,
    why: (x) => (x.dev < 0 ? 'A narrow base gives the turn little to push against, so balance goes first when you swing hard.' : 'A wide base blocks the hip turn going back and the shift to the lead side coming down.'),
    effect: (x) => (x.dev < 0 ? 'Lost balance and a weak finish at speed.' : 'Short turn, sway and hanging back.'),
    fix: (x) => `${x.dev < 0 ? 'Widen' : 'Narrow'} your stance to about ${fmt(mid(x.ref), 1)} times your shoulder width, measured at the ankles.`,
    drill: 'Two alignment sticks on the ground at the right width. Set your feet against them for every practice ball.',
    feel: 'Balanced and ready to turn.',
  },
  spineDTL: {
    title: (x) => (x.dev < 0 ? 'Standing too upright at address' : 'Bending over too much at address'),
    what: (x) => `Seen down the line, your back leans ${fmt(x.v, 0)}° from vertical at address. Tour players lean ${fmt(x.ref.lo, 0)}° to ${fmt(x.ref.hi, 0)}°.`,
    why: (x) => (x.dev < 0 ? 'Standing tall flattens the swing and leaves the arms little room, so the club goes around you and has to be thrown back onto line.' : 'Bending over steepens the swing and is hard to hold, so the chest tends to rise through impact.'),
    effect: (x) => (x.dev < 0 ? 'Flat, around-the-body swings and heel strikes.' : 'Steep strikes, and standing up through the ball.'),
    fix: 'Hinge from the hips with a straight back until your arms hang under your shoulders, then flex the knees a little.',
    drill: 'Hold a club down your spine, touching your head, upper back and tailbone. Hinge forward until the club leans about 40°, keeping all three points on it.',
    feel: 'Tall back, hinged hips.',
  },
  armHang: {
    title: (x) => (x.dev > 0 ? 'Reaching for the ball at address' : 'Hands crowded close to your body'),
    what: (x) => `Your hands sit ${fmt(Math.abs(x.v), 1)} in ${x.v >= 0 ? 'out from' : 'in from'} your trail shoulder at address. Tour players let them hang almost straight down, ${fmt(x.ref.lo, 1)} to ${fmt(x.ref.hi, 1)} in out.`,
    why: (x) => (x.dev > 0 ? 'Reaching puts the weight on the toes and the arms under tension, so the club comes off line as soon as it moves.' : 'Crowded hands leave no room for the arms to swing down, so the body stands up or stalls to make space.'),
    effect: (x) => (x.dev > 0 ? 'Toe strikes and shanks, and balance lost toward the ball.' : 'Heel strikes and blocks.'),
    fix: 'Let your arms hang straight down from your shoulders, then move your feet to the ball. Do not move the ball to your hands.',
    drill: 'Set up, let go of the club with the trail hand and let that arm hang. Where it hangs is where the grip goes.',
    feel: 'Arms hanging, weight over the laces.',
  },
};

// ---------------------------------------------------------------------------------------------
// Putting

const PUTT_RULES = [
  {
    id: 'tilt-back-turn-through',
    title: 'Shoulders tilt going back and turn coming through',
    area: 'Shoulders',
    test: (g) => {
      const b = g('shoulderPlaneBack', 'stroke'), f = g('shoulderPlaneFwd', 'stroke'), d = g('shoulderPlaneDiff', 'stroke');
      if (!b || !f) return null;
      if (b.v > 4 && f.v < -4 && d.v < -9) return { score: Math.min(3, (-d.v - 9) / 6 + 1.4), ev: [['shoulderPlaneBack', 'stroke'], ['shoulderPlaneFwd', 'stroke'], ['shoulderPlaneDiff', 'stroke'], ['spineAngle', 'address'], ['pathImpact', 'impact'], ['faceToPath', 'impact']] };
      return null;
    },
    what: (g) => {
      const b = g('shoulderPlaneBack', 'stroke'), f = g('shoulderPlaneFwd', 'stroke'), sp = g('spineAngle', 'address');
      return `Your spine is bent ${fmt(sp?.v, 0)}° forward, so a pure rock would move your trail shoulder on a line ${fmt(sp?.v, 0)}° above horizontal (seen down the line). Going back it moves ${fmt(b.v, 0)}° steeper than that, so mostly tilt. Coming through it moves ${fmt(Math.abs(f.v), 0)}° flatter, so mostly turn. The stroke changes planes by ${fmt(Math.abs(g('shoulderPlaneDiff', 'stroke').v), 0)}° between the two halves.`;
    },
    why: 'The putter follows the shoulders. Tilting in the backstroke swings the putter straight back and slightly up, on or outside the line. Turning more through impact swings it around you to the left. Together they trace an out-to-in path, and since the face does not close as fast as the path moves left, the face is open to the path at impact.',
    effect: 'Putts that cut: they start slightly right of the face line or come off the face with a glancing, off-line roll, and you see an out-to-in path on a stroke analyser. Under pressure players often compensate with the hands, which adds a second error.',
    cause: 'Usually posture: standing too tall lets the shoulders turn level; or a feeling of "straight back" that turns into a tilt.',
    fix: 'Rock the shoulders on one plane, perpendicular to your spine, in both directions. The trail shoulder should go up and back the same way it comes down and through.',
    drill: 'Hold a shaft across your chest, under the armpits, in putting posture. Rock so that the shaft’s ends point at the ball line on the ground both going back and coming through. Then make strokes with an alignment rod along the ball line and a second rod parallel inside it: the putter should not touch either.',
    feel: 'Lead shoulder goes down going back; trail shoulder goes down, not around, coming through.',
    model: 'Both model strokes: shoulders rock perpendicular to the spine with the same plane both ways.',
  },
  {
    id: 'turn-back-tilt-through',
    title: 'Shoulders turn going back and tilt coming through',
    area: 'Shoulders',
    test: (g) => {
      const b = g('shoulderPlaneBack', 'stroke'), f = g('shoulderPlaneFwd', 'stroke'), d = g('shoulderPlaneDiff', 'stroke');
      if (!b || !f) return null;
      if (b.v < -4 && f.v > 4 && d.v > 9) return { score: Math.min(3, (d.v - 9) / 6 + 1.4), ev: [['shoulderPlaneBack', 'stroke'], ['shoulderPlaneFwd', 'stroke'], ['shoulderPlaneDiff', 'stroke'], ['spineAngle', 'address'], ['pathImpact', 'impact']] };
      return null;
    },
    what: (g) => `Going back your trail shoulder moves ${fmt(Math.abs(g('shoulderPlaneBack', 'stroke').v), 0)}° flatter than a pure rock for your posture (mostly turn); coming through it moves ${fmt(g('shoulderPlaneFwd', 'stroke').v, 0)}° steeper (mostly tilt).`,
    why: 'Turning back takes the putter inside; tilting through sends it up and out to the right. The result is an in-to-out path through impact.',
    effect: 'Pushes, or pulls when the hands close the face to save it.',
    cause: 'Trying to swing on an arc with the arms, then guiding the putter down the line.',
    fix: 'Match the backstroke to the forward stroke: one rock, perpendicular to your spine, both ways.',
    drill: 'Shaft-across-the-chest rocks, then strokes between two rods as above.',
    feel: 'Back and through on the same tilt.',
    model: 'The arc model’s stroke is a gentle arc produced by one consistent shoulder plane.',
  },
  {
    id: 'plane-both',
    title: 'Shoulder plane off for your posture',
    area: 'Shoulders',
    test: (g) => {
      const b = g('shoulderPlaneBack', 'stroke'), f = g('shoulderPlaneFwd', 'stroke');
      if (!b || !f) return null;
      if (Math.sign(b.v) === Math.sign(f.v) && Math.min(Math.abs(b.v), Math.abs(f.v)) > 8) return { score: Math.min(2, (Math.min(Math.abs(b.v), Math.abs(f.v)) - 8) / 6 + 0.8), ev: [['shoulderPlaneBack', 'stroke'], ['shoulderPlaneFwd', 'stroke'], ['spineAngle', 'address']], extra: { steep: b.v > 0 } };
      return null;
    },
    what: (g, x) => `Both halves of the stroke are ${x.steep ? 'steeper' : 'flatter'} than a rock perpendicular to your spine (${fmt(g('shoulderPlaneBack', 'stroke').v, 0)}° back, ${fmt(g('shoulderPlaneFwd', 'stroke').v, 0)}° through).`,
    why: (x) => (x.steep ? 'Too much tilt makes the putter move straight back and through and rise steeply, which forces the hands to rotate the face to square it.' : 'Too much turn makes the putter swing around you on a strong arc, so the face opens and closes a lot and timing decides the start line.'),
    effect: 'Start-line inconsistency that depends on timing.',
    cause: (x) => (x.steep ? 'Very upright posture with arms hanging behind the shoulders, or a "pendulum" feel produced by lifting the shoulders.' : 'Standing tall or turning the shoulders level like a full swing.'),
    fix: 'Rock perpendicular to the spine; check it with a shaft across the chest pointing at the ball line.',
    drill: 'Shaft-across-the-chest rocks, 20 each side, before every practice session.',
    feel: 'Shoulders rock like a see-saw tilted with your spine.',
    model: 'Tour putters rock within about 7° of perpendicular in both halves.',
  },
  {
    id: 'face-impact',
    title: 'Face not square at impact',
    area: 'Face',
    test: (g) => { const f = g('faceImpact', 'impact'); if (!f || Math.abs(f.v) <= 1.2) return null; return { score: Math.min(3, (Math.abs(f.v) - 1.2) / 0.8 + 1), ev: [['faceImpact', 'impact'], ['faceAim', 'address'], ['faceRotBack', 'top'], ['startLine', 'impact']] }; },
    what: (g) => `At impact the face is ${fmt(Math.abs(g('faceImpact', 'impact').v))}° ${g('faceImpact', 'impact').v > 0 ? 'open' : 'closed'} (at address it aimed ${sgn(g('faceAim', 'address')?.v)}°). The face decides roughly 80–90% of the start direction; tour players are within about 1°.`,
    why: 'A 1° face error misses the hole from about 9 feet on a straight putt.',
    effect: (g, x) => (g('faceImpact', 'impact').v > 0 ? 'Putts start right of where you aimed.' : 'Putts start left of where you aimed.'),
    cause: 'Either aim at address, or face rotation during the stroke not matching the arc.',
    fix: 'First fix the aim (address). Then a stroke where the face rotates only with the arc.',
    drill: 'Gate drill: two tees just wider than the putter head and a coin 2 ft ahead on your line. Roll 20 putts over the coin.',
    feel: 'Face looks at the target through impact.',
    model: 'Tour face angle at impact: 0° ± 1°.',
  },
  {
    id: 'path',
    title: 'Path across the line at impact',
    area: 'Path',
    test: (g) => { const p = g('pathImpact', 'impact'); if (!p || (p.v > -2 && p.v < 3)) return null; return { score: Math.min(2.5, (p.v < 0 ? (-2 - p.v) : (p.v - 3)) / 1.5 + 0.9), ev: [['pathImpact', 'impact'], ['faceToPath', 'impact'], ['pathBack', 'top']], extra: { out: p.v < 0 } }; },
    what: (g, x) => `The putter travels ${fmt(Math.abs(g('pathImpact', 'impact').v))}° ${x.out ? 'out-to-in' : 'in-to-out'} through impact${g('faceToPath', 'impact') ? `, with the face ${fmt(Math.abs(g('faceToPath', 'impact').v))}° ${g('faceToPath', 'impact').v > 0 ? 'open' : 'closed'} to that path` : ''}.`,
    why: 'Path matters less than face for the start line, but a path across the line puts sidespin and skid on the ball and makes the face harder to control.',
    effect: (g, x) => (x.out ? 'Cut putts that wobble off line; misses that start right then drift.' : 'Pushed putts; hooked roll.'),
    cause: 'Usually the shoulders (see the shoulder plane finding) or arms that move independently of them.',
    fix: 'Let the shoulders set the path: one rock perpendicular to the spine.',
    drill: 'Rails drill: two rods or two rows of tees along the ball line, just wider than the putter.',
    feel: 'Putter swings on the arc your shoulders create.',
    model: 'Tour paths at impact: within about 2° either side of the target line.',
  },
  {
    id: 'tempo-putt',
    title: 'Putting rhythm',
    area: 'Rhythm',
    test: (g) => { const t = g('tempoRatio', 'stroke'); if (!t || (t.v >= 1.7 && t.v <= 2.4)) return null; return { score: Math.min(2, Math.abs(t.v - 2) / 0.4 + 0.5), ev: [['tempoRatio', 'stroke'], ['backTime', 'stroke'], ['fwdTime', 'stroke'], ['lengthRatio', 'stroke']], extra: { quick: t.v < 1.7 } }; },
    what: (g, x) => `Backstroke ${fmt(g('backTime', 'stroke')?.v, 2)} s, forward stroke ${fmt(g('fwdTime', 'stroke')?.v, 2)} s: ${fmt(g('tempoRatio', 'stroke').v)}:1. Tour putters stay close to 2:1 for every length.${x.quick ? ' The forward stroke is slow relative to the backstroke — a sign of decelerating.' : ' The forward stroke is quick relative to the backstroke — a hit rather than a stroke.'}`,
    why: 'A constant rhythm lets the length of the backstroke control distance. When the ratio changes, distance control depends on how hard you hit.',
    effect: 'Poor speed control, especially on long putts.',
    cause: 'Taking the putter back too far and slowing down, or too short and jabbing.',
    fix: 'Keep the 2:1 rhythm and change only the backstroke length for distance.',
    drill: 'Putt to a metronome at about 76–80 bpm: back on one beat, impact on the next.',
    feel: 'Swing, don’t hit.',
    model: 'Both model strokes are very close to 2:1.',
  },
  {
    id: 'decel',
    title: 'Follow-through shorter than backstroke',
    area: 'Rhythm',
    test: (g) => { const l = g('lengthRatio', 'stroke'); if (!l || l.v >= 0.92) return null; return { score: Math.min(2, (0.92 - l.v) / 0.15 + 0.7), ev: [['lengthRatio', 'stroke'], ['backLength', 'stroke']] }; },
    what: (g) => `The follow-through is ${fmt(g('lengthRatio', 'stroke').v, 2)}× the backstroke length. Tour strokes are slightly longer through than back (about 1.15×).`,
    why: 'A short follow-through almost always means the putter was slowing down at impact.',
    effect: 'Short putts, face that wobbles open or closed at impact.',
    cause: 'A backstroke that is too long for the putt.',
    fix: 'Shorten the backstroke and accelerate gently to a longer finish.',
    drill: 'Place a tee 4 in behind the putter and another 6 in ahead: the backstroke stops at the first and the putter must reach the second.',
    feel: 'Short back, longer through.',
    model: 'Tour average: through about 1.15× back.',
  },
  {
    id: 'wrists',
    title: 'Wrists change angle during the stroke',
    area: 'Arms & wrists',
    test: (g) => {
      const w = g('wristBreak', 'impact'), b = g('wristBackstroke', 'top');
      let score = 0; const ev = [];
      if (w && Math.abs(w.v) > 3) { score += Math.min(2, (Math.abs(w.v) - 3) / 2 + 0.8); ev.push(['wristBreak', 'impact']); }
      if (b && Math.abs(b.v) > 3.5) { score += 0.8; ev.push(['wristBackstroke', 'top']); }
      if (g('shaftLeanImpact', 'impact')) ev.push(['shaftLeanImpact', 'impact'], ['shaftLeanAddr', 'address']);
      return score > 0.8 ? { score, ev } : null;
    },
    what: (g) => `Face on, the angle between your lead forearm and the shaft changes by ${sgn(g('wristBackstroke', 'top')?.v, 0)}° going back and ${sgn(g('wristBreak', 'impact')?.v, 0)}° by impact. Tour putters keep it within about 2–3°.`,
    why: 'Any change in wrist angle changes loft and face angle at impact, so the stroke needs perfect timing.',
    effect: 'Inconsistent launch and speed, and start-line errors.',
    cause: 'Grip pressure too light in the trail hand, or a stroke driven by the hands instead of the shoulders.',
    fix: 'Keep the triangle of the arms and the putter shaft fixed; move it with the shoulders.',
    drill: 'Putt with a second short shaft or a pencil taped along the grip and resting against the lead forearm; it must not leave the arm.',
    feel: 'Quiet hands, shoulders move.',
    model: 'Power model: almost no wrist change through impact.',
  },
  {
    id: 'head',
    title: 'Head moves during the stroke',
    area: 'Stability',
    test: (g) => {
      const l = g('headLateral', 'impact'), v = g('headVertical', 'impact'), d = g('headDepth', 'impact');
      const m = (x) => (x ? Math.max(Math.abs(x.v), Math.abs(x.max || 0)) : 0);
      const worst = Math.max(m(l), m(v), m(d));
      if (worst <= 0.35) return null;
      return { score: Math.min(2, (worst - 0.35) / 0.3 + 0.7), ev: [['headLateral', 'impact'], ['headVertical', 'impact'], ['headDepth', 'impact'], ['pelvisSway', 'impact']].filter(([id, P]) => g(id, P)) };
    },
    what: (g) => {
      const p = [];
      const l = g('headLateral', 'impact'); if (l) p.push(`${fmt(Math.abs(l.max || l.v), 2)} in side to side`);
      const v = g('headVertical', 'impact'); if (v) p.push(`${fmt(Math.abs(v.max || v.v), 2)} in up or down`);
      const d = g('headDepth', 'impact'); if (d) p.push(`${fmt(Math.abs(d.max || d.v), 2)} in toward or away from the ball`);
      return `Your head moves up to ${p.join(', ')} before impact. Tour heads stay within about 0.2 in.`;
    },
    why: 'The head is the centre of the stroke. When it moves, the arc moves, and the face and strike move with it.',
    effect: 'Off-centre strikes and pulls (head turning to look early) or pushes.',
    cause: 'Looking at the hole early, or the body following the putter.',
    fix: 'Keep your eyes on the back of the ball until well after it has gone.',
    drill: 'Listen, don’t look: hold your head still and hear the ball drop on short putts. Put a coin under the ball and look at it after impact.',
    feel: 'Still head, still knees.',
    model: 'The power model keeps the head still until the ball was well on its way.',
  },
  {
    id: 'strike',
    title: 'Off-centre strike',
    area: 'Strike',
    test: (g) => { const o = g('impactOffset', 'impact'); if (!o || Math.abs(o.v) <= 0.25) return null; return { score: Math.min(2, (Math.abs(o.v) - 0.25) / 0.2 + 0.7), ev: [['impactOffset', 'impact'], ['eyesInside', 'address']] }; },
    what: (g) => `The ball meets the face about ${fmt(Math.abs(g('impactOffset', 'impact').v), 2)} in toward the ${g('impactOffset', 'impact').v > 0 ? 'toe' : 'heel'}.`,
    why: 'Off-centre strikes lose ball speed (about 5–10% at half an inch) and twist the face.',
    effect: 'Short putts and start-line errors.',
    cause: 'Set-up distance from the ball, or the body moving during the stroke.',
    fix: 'Check your eye line and the distance from the ball at address.',
    drill: 'Two tees either side of the sweet spot, just wider than the ball.',
    feel: 'Centre of the face to the back of the ball.',
    model: 'Tour strikes are within about 0.2 in of centre.',
  },
  {
    id: 'setup-eyes',
    title: 'Eyes not over the ball line',
    area: 'Set-up',
    test: (g) => { const e = g('eyesInside', 'address'); if (!e || (e.v >= -0.3 && e.v <= 1.6)) return null; return { score: Math.min(1.6, Math.abs(e.v > 1.6 ? e.v - 1.6 : -0.3 - e.v) / 0.6 + 0.6), ev: [['eyesInside', 'address'], ['forearmShaft', 'address'], ['spineAngle', 'address']], extra: { outside: e.v < -0.3 } }; },
    what: (g, x) => `At address your eyes are ${fmt(Math.abs(g('eyesInside', 'address').v))} in ${x.outside ? 'outside' : 'inside'} the ball line. Most tour players have their eyes on the line or just inside it.`,
    why: (x) => (x.outside ? 'Eyes outside the line make the target appear further left (right-hander), and encourage an out-to-in stroke.' : 'Eyes well inside the line make the target appear further right and encourage aiming right with an in-to-out path.'),
    effect: 'Aim and start-line errors that feel straight to you.',
    cause: 'Standing too close or too far, or too much or too little forward bend.',
    fix: 'Adjust your distance from the ball until a ball dropped from the bridge of your nose lands on or just inside the ball.',
    drill: 'Mirror on the ground under your eyes at address.',
    feel: 'Eyes over the line, arms hanging.',
    model: 'Arc model: eyes just inside the ball, arms hanging naturally.',
  },
];

// ---------------------------------------------------------------------------------------------

/** Ball-flight interpretation from launch-monitor data (D-plane). */
export function ballFlight(lm, club) {
  if (!lm) return null;
  const face = lm.faceAngle, path = lm.clubPath;
  const out = [];
  if (isNum(face) && isNum(path)) {
    const ftp = face - path;
    const startWeight = clubCategory(club) === 'driver' ? 0.85 : clubCategory(club) === 'wedge' ? 0.7 : 0.75;
    const start = startWeight * face + (1 - startWeight) * path;
    const dir = (v) => (Math.abs(v) < 0.5 ? 'on line' : `${Math.abs(v).toFixed(1)}° ${v > 0 ? 'right' : 'left'}`);
    const curve = Math.abs(ftp) < 1 ? 'almost straight' : ftp > 0 ? (ftp > 4 ? 'a slice' : 'a fade') : (ftp < -4 ? 'a hook' : 'a draw');
    out.push({ k: 'start', text: `Expected start: about ${dir(start)} (face ${face.toFixed(1)}°, path ${path.toFixed(1)}°).` });
    out.push({ k: 'curve', text: `Face to path ${ftp > 0 ? '+' : ''}${ftp.toFixed(1)}°: ${curve}${clubCategory(club) === 'driver' ? '' : ' (less curve with shorter clubs and more spin)'}.` });
  }
  const tm = TRACKMAN_TOUR[club === 'driver' ? 'driver' : /^(3w|5w)/.test(club || '') ? '3w' : (club || '7i')] || TRACKMAN_TOUR['7i'];
  if (isNum(lm.attackAngle) && tm) out.push({ k: 'attack', text: `Attack angle ${lm.attackAngle.toFixed(1)}° vs tour ${tm.attack}°.` });
  if (isNum(lm.clubSpeed) && isNum(lm.ballSpeed)) out.push({ k: 'smash', text: `Smash factor ${(lm.ballSpeed / lm.clubSpeed).toFixed(2)} vs tour ${tm.smash}.` });
  if (isNum(lm.spin) && tm) out.push({ k: 'spin', text: `Spin ${Math.round(lm.spin)} rpm vs tour ${tm.spin}.` });
  if (isNum(lm.launch) && tm) out.push({ k: 'launch', text: `Launch ${lm.launch.toFixed(1)}° vs tour ${tm.launch}°.` });
  return { lines: out, tour: tm };
}

/**
 * @returns { findings:[...], strengths:[...], table }
 */
export function diagnose(result, launch = null) {
  const M = result.metrics;
  // the golfer's build moves a few tour ranges (plane, posture, lead arm); see build.js
  if (result.kind === 'swing' && result.build === undefined) {
    try { result.build = measureBuild(result); } catch { result.build = null; }
  }
  const g = (id, P) => val(M, id, P);
  // `two`: both cameras saw the swing, so turn and elbow angles are measured in 3D; with one camera the turn
  // comes from the face-on picture (see metrics.js) and is held to a lower weight
  const R = { cat: clubCategory(result.club), sequence: result.sequence, club: result.club, build: result.build, two: result.fused?.mode === 'two-view' && !result.composite };
  // launch-monitor values override the video estimates of the same thing
  if (launch && result.kind === 'swing') {
    const lmMap = { clubPath: 'clubPath', attackAngle: 'attackAngle', clubSpeed: 'clubSpeed' };
    for (const [k, id] of Object.entries(lmMap)) {
      if (isNum(launch[k])) {
        if (!M[id]) M[id] = { id, label: id, values: {} };
        M[id].values.P7 = { v: launch[k], conf: 1, source: 'launch monitor', video: M[id].values.P7?.v };
      }
    }
  }
  if (launch && result.kind === 'putt') {
    for (const [k, id] of Object.entries({ faceImpact: 'faceImpact', pathImpact: 'pathImpact' })) {
      if (isNum(launch[k])) { if (!M[id]) M[id] = { id, values: {} }; M[id].values.impact = { v: launch[k], conf: 1, source: 'launch monitor' }; }
    }
    if (isNum(launch.faceImpact) && isNum(launch.pathImpact)) {
      if (!M.faceToPath) M.faceToPath = { id: 'faceToPath', values: {} };
      M.faceToPath.values.impact = { v: launch.faceImpact - launch.pathImpact, conf: 1, source: 'launch monitor' };
    }
  }
  const rules = result.kind === 'swing' ? SWING_RULES : PUTT_RULES;
  const findings = [];
  for (const rule of rules) {
    let hit = null;
    try { hit = rule.test(g, R); } catch { hit = null; }
    if (!hit) continue;
    // one rule that cannot word its finding is left out; it must never stop the rest of the lesson
    try {
      const ev = hit.ev.filter(([id, P]) => g(id, P)).map(([id, P]) => {
        const x = g(id, P);
        const ref = result.kind === 'swing' ? personalRef(refFor(id, P, result.club), result.build, id, P) : puttRefFor(id, P);
        return { id, P, label: M[id]?.label || id, unit: M[id]?.unit || '', v: x.v, conf: x.conf, source: x.source, ref };
      });
      // A fault needs a number outside what the camera can tell from the tour: when every value the
      // finding cites has a tour range and sits within the video's error of it, it is not coached.
      if (result.kind === 'swing' && ev.length && ev.every((e) => e.ref?.tour && judge(e.v, e.ref.tour, e.id) === 0)) continue;
      // a swing finding is only as sure as the least sure number it cites
      const conf = ev.length ? Math.min(...(result.kind === 'swing' ? ev : ev.slice(0, 2)).map((e) => e.conf)) : 0.5;
      const x = hit.extra || {};
      const call = (f) => (typeof f === 'function' ? f(g, x) : f);
      const callX = (f) => (typeof f === 'function' ? (f.length >= 2 ? f(g, x) : f(x)) : f);
      findings.push({
        id: rule.id, title: callX(rule.title), area: rule.area, effort: effortOf(rule),
        score: hit.score * (0.55 + 0.45 * conf), rawScore: hit.score, confidence: conf,
        what: call(rule.what), why: callX(rule.why), effect: callX(rule.effect), cause: callX(rule.cause),
        fix: callX(rule.fix), drill: callX(rule.drill), feel: callX(rule.feel), model: rule.model, evidence: ev,
      });
    } catch (e) {
      console.warn(`diagnose: rule ${rule.id} skipped`, e);
    }
  }
  if (result.kind === 'swing') weighEvidence(findings, g);
  findings.sort((a, b) => b.score - a.score);
  // A pattern resting on numbers this video cannot pin down (rotation from one down-the-line camera,
  // a hidden wrist) is not coached on. It is listed apart, as something to confirm with another angle.
  const unconfirmed = findings.filter((f) => f.confidence < CONFIRM_CONF);
  const confirmed = findings.filter((f) => f.confidence >= CONFIRM_CONF);
  // strengths: metrics inside the tour range at key positions with decent confidence, impact and the top first. Standing square at
  // address is no strength, and the body points hardly tell it
  const table = scoreTable(result);
  const swing = result.kind === 'swing', keyPos = swing ? ['P7', 'P4', 'P6', 'P1'] : ['address', 'top', 'impact', 'stroke'], still = ['pelvisRot', 'thoraxRot', 'xFactor'];
  const strengths = table.filter((r) => r.level === 0 && r.conf >= 0.55 && keyPos.includes(r.P) && !(r.P === 'P1' && still.includes(r.id)));
  if (swing) strengths.sort((a, b) => keyPos.indexOf(a.P) - keyPos.indexOf(b.P));
  strengths.splice(12);
  const { focus, later } = pickFocus(confirmed);
  return { findings: confirmed, focus, later, unconfirmed, strengths, table, flight: launch && result.kind === 'swing' ? ballFlight(launch, result.club) : null };
}

// ---------------------------------------------------------------------------------------------
// What one lesson coaches

/**
 * Fixes that are a set-up change or a single feel, which can work on the next ball. Every other fix
 * retrains a movement and takes weeks of practice.
 */
export const QUICK_FIXES = new Set(['setup', 'sway', 'restricted-turn', 'lead-arm-top', 'tempo', 'reverse-pivot',
  'tempo-putt', 'decel', 'wrists', 'head', 'strike', 'setup-eyes']);
export const effortOf = (f) => (QUICK_FIXES.has(f.id) ? 'quick' : 'change');

/**
 * Pick what this lesson works on, from findings ranked most important first. A golfer can take on one
 * movement change at a time, so the budget is three: a change costs two and a quick fix one. That gives
 * one change, a change with one quick fix, or up to three quick fixes. The most important finding is
 * always in; a later one must be at least `floor` of its weight to make the cut. The rest wait for the
 * next lesson. Returns { focus, later }, both in rank order.
 */
export function pickFocus(findings, { budget = 3, max = 3, floor = 0.35 } = {}) {
  const cost = (f) => (effortOf(f) === 'quick' ? 1 : 2);
  const focus = [];
  let used = 0;
  for (const f of findings) {
    if (focus.length >= max || (focus.length && f.score < findings[0].score * floor)) break;
    if (focus.length && used + cost(f) > budget) continue;
    focus.push(f);
    used += cost(f);
  }
  return { focus, later: findings.filter((f) => !focus.includes(f)) };
}

export { fmt, sgn };

const POS_NAME = { P1: 'address', P2: 'the takeaway', P3: 'lead arm parallel on the way back', P4: 'the top', P5: 'lead arm parallel on the way down', P6: 'shaft parallel before impact', P7: 'impact', P8: 'shaft parallel after impact' };
const fmtNum = (v, unit) => `${Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10}${unit === '°' ? '°' : unit ? ' ' + unit : ''}`;

/**
 * Weigh each swing finding on its evidence before ranking: a pattern needs its own key number (early
 * extension the pelvis moving toward the ball, sway the pelvis moving back), out-to-in and in-to-out
 * cannot both be called when the club path does not pick one, and need two signs or the clubhead's own way up and down, and a launch-monitor path that says the
 * opposite holds it back. Findings backed by two numbers rank a little above single ones. Each gets a
 * retest: the number to beat, three shots, same club and camera, kept only if the strike improves.
 */
export function weighEvidence(findings, g) {
  const outside = findings.find((f) => f.id === 'over-the-top'), inside = findings.find((f) => f.id === 'stuck-under');
  const path = g('clubPath', 'P7');
  for (const f of findings) {
    const ids = new Set(f.evidence.map((e) => e.id));
    if (!ids.size || (f.id === 'sequence' && ids.size < 3)) f.confidence = 0;
    if (f === outside || f === inside) {
      // the clubhead's own way up and down says it by itself, and a path the video can hardly tell does not outweigh it
      const key = ids.has('headPathP6'), against = path && (!key || path.conf >= CONFIRM_CONF) && (f === outside ? path.v > 2 : path.v < -2);
      if (against || (outside && inside && (!path || Math.abs(path.v) <= 2)) || (!key && ids.size < 2)) f.confidence = Math.min(0.35, f.confidence);
    }
    if (f.id === 'early-extension' && !ids.has('pelvisThrust')) f.confidence = Math.min(0.35, f.confidence);
    if (f.id === 'sway' && !ids.has('pelvisSway')) f.confidence = Math.min(0.35, f.confidence);
    f.score = f.rawScore * (0.55 + 0.45 * f.confidence) * (ids.size > 1 ? 1.12 : 1);
    const key = f.evidence.find((e) => e.ref?.tour && (e.v < e.ref.tour.lo || e.v > e.ref.tour.hi)) || f.evidence[0];
    if (!key) continue;
    const r = key.ref?.tour, base = fmtNum(key.v, key.unit);
    const aim = r && key.v < r.lo ? 'higher' : r && key.v > r.hi ? 'lower' : null;
    f.retest = `At ${POS_NAME[key.P] || key.P}, ${String(key.label).toLowerCase()} was ${base}${key.source === 'launch monitor' ? ' on the launch monitor' : ''}. `
      + 'Make three slow rehearsals, then film three shots with the same club and camera. '
      + (aim ? `Look for a ${aim} reading than ${base} on at least two of them. ` : 'Compare this reading on your best strike and your miss. ')
      + 'Keep the change only if your contact or ball flight gets better.';
  }
}
