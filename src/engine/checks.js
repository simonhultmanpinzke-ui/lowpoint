// The key checks: four things every swing lesson reads out, whatever else it coaches. Head movement;
// movement toward or away from the ball and the target (early extension, sway, shift); arm structure (a
// tucked trail elbow, arm depth at the top, straight or bent arms); and rotation (how far the hips and chest
// turn, and when). Each check says what was measured, how it compares with the tour, and, where this
// video cannot see it, which camera would.
import { refFor } from '../data/reference.js';
import { isNum } from '../util/math.js';
import { personalRef } from './build.js';
import { judge, SCORE_MIN_CONF } from './score.js';

/** Status of one check, from best to worst; `unseen` is a check this video cannot make. */
export const CHECK_STATUS = {
  good: { text: 'Good', rank: 0 },
  watch: { text: 'Watch', rank: 1 },
  off: { text: 'Work on it', rank: 2 },
  unseen: { text: 'Not seen', rank: -1 },
};
const LEVEL = ['good', 'watch', 'off'];

const NEEDS = {
  fo: 'Needs the face-on video.',
  dtl: 'Needs the down-the-line video.',
  both: 'Needs both videos (face on and down the line).',
};

const abs = (v, d = 1) => {
  const x = Math.abs(v);
  return x < 0.5 * 10 ** -d ? '0' : x.toFixed(d);
};
const inch = (v) => `${abs(v)} in`;
const deg = (v) => `${abs(v, 0)}°`;
const signed = (v, unit, d = 1) => {
  if (!isNum(v)) return '—';
  const a = abs(v, d);
  return `${a === '0' ? '' : v > 0 ? '+' : '\u2212'}${a}${unit === '°' ? '°' : unit ? ' ' + unit : ''}`;
};

/**
 * The key checks for a swing analysis.
 * @param result the analysis result (metrics, fused mode, views, sequence, club, build)
 * @param findings the lesson's findings, so a check names the fix that covers it
 * @returns {{ groups: Array<{ id, title, question, status, items: Array }>, views: string[] }}
 */
export function keyChecks(result, findings = []) {
  if (!result || result.kind !== 'swing') return null;
  const M = result.metrics || {};
  const views = Object.keys(result.views || {});
  const two = result.fused?.mode === 'two-view';
  const hasFO = two || views.includes('fo') || result.fused?.mode === 'face-on only';
  const hasDTL = two || views.includes('dtl') || result.fused?.mode === 'down-the-line only';
  const found = new Set((findings || []).map((f) => f.id));

  const g = (id, P) => M[id]?.values?.[P] || null;
  const refOf = (id, P) => personalRef(refFor(id, P, result.club), result.build, id, P)?.tour || null;
  // 0 tour level, 1 close, 2 off; null without a value or a range
  const lv = (id, P) => {
    const x = g(id, P), rf = refOf(id, P);
    return x && rf ? judge(x.v, rf, id) : null;
  };
  const range = (id, P, unit) => {
    const rf = refOf(id, P);
    if (!rf) return null;
    const d = unit === 'in' ? 1 : 0;
    // a range that never goes below zero (an elbow bend, a turn) reads without signs
    const f = (v) => (rf.lo >= 0 ? `${abs(v, d)}${unit === '°' ? '°' : ' ' + unit}` : signed(v, unit, d));
    return `Tour ${f(rf.lo)} to ${f(rf.hi)}`;
  };
  // which side of the range a value is on, once the camera's error is allowed for: -1 below, 0 in, 1 above
  const side = (id, P) => {
    const x = g(id, P), rf = refOf(id, P), l = lv(id, P);
    if (!x || !rf || !l) return 0;
    return x.v < rf.lo ? -1 : x.v > rf.hi ? 1 : 0;
  };
  const sure = (...xs) => xs.filter(Boolean).every((x) => (x.conf ?? 0.6) >= SCORE_MIN_CONF);

  /**
   * One check. `levels` are the 0/1/2 judgements it rests on (the worst counts); `rough` caps it at Watch
   * (a one-camera estimate, or a pattern that many good players have); `finding` names the fix that
   * covers it, which makes a check at least Watch and, when the fix is the lesson's, Work on it.
   */
  const cams = { fo: hasFO, dtl: hasDTL, both: two, any: true };
  const item = ({ id, label, needs, ok, levels = [], text, value, ref, P, rough = false, cap = null, finding = null }) => {
    if (!cams[needs]) return { id, label, status: 'unseen', text: NEEDS[needs], needs, P: null };
    if (!ok) return { id, label, status: 'unseen', text: 'The tracking could not measure this on this video.', needs, P: null };
    const ls = levels.filter((x) => x != null);
    if (!ls.length && !finding) return { id, label, status: 'unseen', text: 'The tracking could not measure this on this video.', needs, P: null };
    let level = ls.length ? Math.max(...ls) : 0;
    const fixed = finding && found.has(finding);
    if (fixed) level = Math.max(level, 2);
    if (rough || cap === 'watch') level = Math.min(level, 1);
    return { id, label, status: LEVEL[level], text, value, ref, P, rough, finding: fixed ? finding : null, needs };
  };

  // ---------------------------------------------------------------- head
  const head = [];
  // top and impact in one short value: "−1.4 → −1.9 in"
  const both = (a, b) => (a && b ? `${signed(a.v, '')} → ${signed(b.v, 'in')}` : a ? `${signed(a.v, 'in')} top` : b ? `${signed(b.v, 'in')} impact` : '');
  // the position a check shows: the worse of the two it reads
  const worseP = (id) => ((lv(id, 'P7') ?? -1) > (lv(id, 'P4') ?? -1) ? 'P7' : 'P4');
  {
    const a = g('headSway', 'P4'), b = g('headSway', 'P7');
    const sa = side('headSway', 'P4'), sb = side('headSway', 'P7');
    const parts = [];
    if (a) parts.push(sa > 0 ? `Going back your head moves ${a.v > 0 ? `${inch(a.v)} toward the target, so you lean onto your lead side at the top (a reverse pivot)` : `only ${inch(a.v)} away from the target`}.` : sa < 0 ? `Going back your head slides ${inch(a.v)} away from the target, past the trail foot.` : `Going back your head drifts ${inch(a.v)} ${a.v < 0 ? 'away from' : 'toward'} the target, as the chest turns over the trail leg.`);
    if (b) parts.push(sb > 0 ? `At impact it is ${inch(b.v)} ahead of where it started: the upper body gets in front of the ball.` : sb < 0 ? `At impact it is still ${inch(b.v)} behind where it started, hanging back.` : `At impact it is ${Math.abs(b.v) < 0.3 ? 'back where it started' : `${inch(b.v)} ${b.v < 0 ? 'behind' : 'ahead of'} where it started`}, behind the ball.`);
    head.push(item({ id: 'head-side', label: 'Side to side', needs: 'fo', ok: !!(a || b), levels: [lv('headSway', 'P4'), lv('headSway', 'P7')], text: parts.join(' '),
      value: both(a, b), ref: range('headSway', 'P4', 'in'), P: worseP('headSway'), rough: !sure(a, b), finding: a?.v > 1 ? 'reverse-pivot' : null }));
  }
  {
    const a = g('headLift', 'P4'), b = g('headLift', 'P7');
    const sb = side('headLift', 'P7');
    const way = (v) => (Math.abs(v) < 0.3 ? 'stays level' : v > 0 ? `rises ${inch(v)}` : `drops ${inch(v)}`);
    let text = a ? `Going back your head ${way(a.v)}. ` : '';
    if (b) text += sb > 0 ? `By impact it is ${inch(b.v)} ${b.v > 0 ? 'higher' : 'lower'} than at address: standing up pulls the chest off the ball and the arms have to reach for it.` : sb < 0 ? `By impact it has dropped ${inch(b.v)}, more than most, so the low point can move behind the ball.` : `By impact it is ${Math.abs(b.v) < 0.3 ? 'level with address' : `${inch(b.v)} ${b.v > 0 ? 'higher' : 'lower'} than at address`}, keeping your height through the ball.`;
    head.push(item({ id: 'head-up', label: 'Up and down', needs: 'any', ok: !!(a || b), levels: [lv('headLift', 'P4'), lv('headLift', 'P7')], text: text.trim(),
      value: both(a, b), ref: range('headLift', 'P7', 'in'), P: worseP('headLift'), rough: !sure(a, b), finding: 'loses-posture' }));
  }
  {
    const a = g('headThrust', 'P4'), b = g('headThrust', 'P7');
    const bad = (lv('headThrust', 'P4') ?? 0) >= 1 || (lv('headThrust', 'P7') ?? 0) >= 1;
    const way = (v) => (Math.abs(v) < 0.3 ? 'holds its distance from the ball' : `moves ${inch(v)} ${v > 0 ? 'toward' : 'away from'} the ball`);
    const text = `${a ? `Going back your head ${way(a.v)}` : ''}${a && b ? ', and by impact it ' : b ? 'By impact your head ' : ''}${b ? way(b.v) : ''}. ${bad ? 'Moving in and out changes the distance to the ball, which the hands then have to make up.' : 'Your posture holds its distance from the ball.'}`;
    head.push(item({ id: 'head-depth', label: 'Toward the ball', needs: 'dtl', ok: !!(a || b), levels: [lv('headThrust', 'P4'), lv('headThrust', 'P7')], text,
      value: both(a, b), ref: range('headThrust', 'P7', 'in'), P: worseP('headThrust'), rough: !sure(a, b) }));
  }

  // ---------------------------------------------------------------- toward the ball and the target
  const body = [];
  {
    const t7 = g('pelvisThrust', 'P7'), s1 = g('spineDTL', 'P1'), s7 = g('spineDTL', 'P7');
    const loss = s1 && s7 ? s1.v - s7.v : NaN;
    // tour players lose about 5° of posture by impact (40° to 35°); each estimate is good to about 4°, so
    // the early-extension finding's own 10° is the limit
    const lossLevel = isNum(loss) ? (loss <= 10 ? 0 : loss <= 14 ? 1 : 2) : null;
    const parts = [];
    if (t7) parts.push(Math.abs(t7.v) < 0.5 ? 'your hips hold their distance from the ball' : `your hips are ${inch(t7.v)} ${t7.v > 0 ? 'closer to' : 'further from'} the ball than at address`);
    if (isNum(loss)) parts.push(loss > 1 ? `your spine angle straightens by ${abs(loss, 0)}°` : 'your spine angle holds');
    const bad = (lv('pelvisThrust', 'P7') ?? 0) >= 1 || (lossLevel ?? 0) >= 1 || found.has('early-extension');
    const text = `At impact ${parts.join(' and ')}. ${bad ? 'Hips moving in toward the ball while the body stands up is early extension: the arms lose their room and the hands have to save the strike.' : 'Both are inside the tour range, so the arms keep their room to swing through: no early extension.'}`;
    body.push(item({ id: 'early-extension', label: 'Early extension', needs: 'dtl', ok: !!(t7 || isNum(loss)), levels: [lv('pelvisThrust', 'P7'), lossLevel], text,
      value: [t7 && signed(t7.v, 'in'), isNum(loss) && `−${abs(Math.max(0, loss), 0)}°`].filter(Boolean).join(', '), ref: range('pelvisThrust', 'P7', 'in'), P: 'P7',
      rough: !sure(t7, s7), finding: 'early-extension' }));
  }
  {
    const a = g('pelvisSway', 'P4');
    const sd = side('pelvisSway', 'P4');
    const text = a ? `At the top your hips have moved ${inch(a.v)} ${a.v < 0 ? 'away from' : 'toward'} the target. ${sd < 0 ? 'That is a sway: the bottom of the swing moves back with them, so you have to slide back to find the ball.' : sd > 0 ? 'Hips moving toward the target going back usually go with the upper body leaning the other way.' : 'The turn happens around your trail hip, not past it.'}` : '';
    body.push(item({ id: 'sway', label: 'Sway going back', needs: 'fo', ok: !!a, levels: [lv('pelvisSway', 'P4')], text, value: a ? signed(a.v, 'in') : '', ref: range('pelvisSway', 'P4', 'in'), P: 'P4', rough: !sure(a), finding: 'sway' }));
  }
  {
    const a = g('pelvisSway', 'P7'), c = g('com', 'P7');
    const sd = side('pelvisSway', 'P7');
    const text = a ? `At impact your hips are ${inch(a.v)} ${a.v >= 0 ? 'toward' : 'away from'} the target from address${c ? (c.v <= 5 ? ', with your weight still over the trail foot' : c.v >= 95 ? ', with your weight over the lead foot' : `, with about ${Math.round(c.v)}% of your weight toward the lead foot`) : ''}. ${sd < 0 ? 'Not shifting forward leaves the low point of the swing behind the ball.' : sd > 0 ? 'A big slide forward can leave the hips sliding instead of turning.' : 'That puts the low point of the swing ahead of the ball.'}` : '';
    body.push(item({ id: 'shift', label: 'Shift to the target', needs: 'fo', ok: !!a, levels: [lv('pelvisSway', 'P7'), lv('com', 'P7')], text, value: a ? signed(a.v, 'in') : '', ref: range('pelvisSway', 'P7', 'in'), P: 'P7', rough: !sure(a), finding: 'hang-back' }));
  }

  // ---------------------------------------------------------------- arm structure
  const arms = [];
  {
    const a = g('trailElbowTop', 'P4');
    const sd = side('trailElbowTop', 'P4');
    const text = a ? (sd > 0
      ? `At the top your trail elbow points behind you (${deg(a.v)} from straight down): a flying elbow. Many good players swing like this, but it makes it harder to start down from the inside, so watch it if you come over the top.`
      : `At the top your trail elbow points ${sd < 0 ? 'down and in toward the ball' : 'at the ground'} (${deg(a.v)} from straight down): tucked in front of your body.`) : '';
    arms.push(item({ id: 'trail-elbow-top', label: 'Trail arm tucked at the top', needs: 'dtl', ok: !!a, levels: [lv('trailElbowTop', 'P4')], text, value: a ? `${deg(a.v)} ${a.v >= 0 ? 'behind' : 'forward'}` : '', ref: 'Tour: points at the ground', P: 'P4', cap: 'watch', rough: !sure(a) }));
  }
  {
    const a = g('trailElbowP6', 'P6');
    const sd = side('trailElbowP6', 'P6');
    const text = a ? `Coming down, your trail elbow is ${inch(a.v)} ${a.v >= 0 ? 'in front of' : 'behind'} your trail hip with the shaft parallel. ${sd < 0 ? 'Behind the hip the arms get stuck behind the body and the hands have to flip the face.' : sd > 0 ? 'Well out in front of the hip, the arms are moving away from the body, often with an over-the-top move.' : 'It works down in front of the hip, tucked, so the club drops in behind your hands.'}` : '';
    arms.push(item({ id: 'trail-elbow-down', label: 'Trail elbow coming down', needs: 'dtl', ok: !!a, levels: [lv('trailElbowP6', 'P6')], text, value: a ? signed(a.v, 'in') : '', ref: range('trailElbowP6', 'P6', 'in'), P: 'P6', rough: !sure(a), finding: 'stuck-under' }));
  }
  {
    const a = g('handsHeelTop', 'P4');
    const sd = side('handsHeelTop', 'P4');
    const text = a ? (sd > 0
      ? `At the top your hands are ${inch(a.v)} out past a line straight up from your heels, toward the ball. Hands out there have little depth, which tends to throw the club over the top.`
      : sd < 0 ? `At the top your hands are ${inch(a.v)} behind the line straight up from your heels. That is very deep: the club can get stuck behind you coming down.`
        : `At the top your hands are ${Math.abs(a.v) < 0.5 ? 'right on' : `${inch(a.v)} ${a.v > 0 ? 'in front of' : 'behind'}`} the line straight up from your heels: good depth.`) : '';
    arms.push(item({ id: 'arm-depth', label: 'Arm depth at the top', needs: 'dtl', ok: !!a, levels: [lv('handsHeelTop', 'P4')], text, value: a ? `${signed(a.v, 'in')} from heels` : '', ref: 'On the heel line or a little behind it', P: 'P4', rough: !sure(a), finding: sd > 0 ? 'over-the-top' : sd < 0 ? 'stuck-under' : null }));
  }
  // straight or bent: the 3D angles with both cameras, the angle as seen with one (a straight arm always
  // looks straight, so a bend seen from one camera is real, if not its size)
  const elbow = (id, P) => (two ? { x: g(id, P), id, rough: false } : { x: g(id + '2D', P), id: id + '2D', rough: true });
  const ONE_CAM = ' Seen from one camera, so the size is a guide.';
  {
    const { x, id, rough } = elbow('leadElbow', 'P4');
    const sd = side(id, 'P4');
    const text = x ? (sd > 0 ? `Your lead arm bends ${deg(x.v)} at the top. A bending lead arm shortens the swing and makes the strike depend on timing.` : (x.v < 25 ? `Your lead arm stays ${x.v < 15 ? 'straight' : 'nearly straight'} at the top (${deg(x.v)} of bend), which keeps the swing wide.` : `Your lead arm keeps ${deg(x.v)} of bend at the top, within the range for your build, so the swing keeps its width.`)) + (rough ? ONE_CAM : '') : '';
    arms.push(item({ id: 'lead-arm', label: 'Lead arm at the top', needs: 'any', ok: !!x, levels: [lv(id, 'P4')], text, value: x ? `${deg(x.v)} bend` : '', ref: range(id, 'P4', '°'), P: 'P4', rough: rough || !sure(x), finding: 'lead-arm-top' }));
  }
  {
    const { x, id, rough } = elbow('trailElbow', 'P4');
    const sd = side(id, 'P4');
    const text = x ? (sd < 0 ? `Your trail arm only folds ${deg(x.v)} at the top: a short, narrow backswing for the arms.` : sd > 0 ? `Your trail arm folds ${deg(x.v)} at the top, past a right angle: the arms collapse and the swing gets long.` : `Your trail arm folds ${deg(x.v)} at the top${Math.abs(x.v - 92) <= 15 ? ', about a right angle, as it should' : ', close to the right angle tour players reach'}.`) + (rough ? ONE_CAM : '') : '';
    arms.push(item({ id: 'trail-arm', label: 'Trail arm fold at the top', needs: 'any', ok: !!x, levels: [lv(id, 'P4')], text, value: x ? `${deg(x.v)} fold` : '', ref: range(id, 'P4', '°'), P: 'P4', rough: rough || !sure(x) }));
  }
  {
    const { x, id, rough } = elbow('leadElbow', 'P8');
    const sd = side(id, 'P8');
    const text = x ? (sd > 0 ? `After impact your lead elbow folds ${deg(x.v)} with the shaft parallel: the body stops turning and the arms keep going (a chicken wing).` : `After impact both arms extend past the ball (lead elbow ${deg(x.v)} with the shaft parallel).`) + (rough ? ONE_CAM : '') : '';
    // after impact the lead arm points down the line at a down-the-line camera: only face on or both cameras see it
    arms.push(item({ id: 'extension', label: 'Arms after impact', needs: two || hasFO ? 'any' : 'fo', ok: !!x, levels: [lv(id, 'P8')], text, value: x ? `${deg(x.v)} bend` : '', ref: range(id, 'P8', '°'), P: 'P8', rough: rough || !sure(x), finding: 'chicken-wing' }));
  }

  // ---------------------------------------------------------------- rotation
  const rot = [];
  // the 3D turn with both cameras; with the face-on camera alone, the turn from how narrow the hips and
  // shoulders look (a rough guide); from down the line alone the turn cannot be seen
  const turn = (id, foId, P) => (two ? { x: g(id, P), id, rough: false } : { x: g(foId, P), id: foId, rough: true });
  const FO_ONLY = ' Measured from the face-on video alone, so it is a guide.';
  {
    const { x, id, rough } = turn('pelvisRot', 'pelvisTurnFO', 'P4');
    const sd = side(id, 'P4');
    const text = x ? `At the top your hips have turned ${deg(x.v)}${sd < 0 ? ', too little. A stiff lower body leaves the arms to do the work of the backswing.' : sd > 0 ? ', more than most. Turning the hips this far gives away the stretch between hips and chest that powers the downswing.' : ': enough to load the trail side while the chest winds up against it.'}${rough ? FO_ONLY : ''}` : '';
    rot.push(item({ id: 'hip-turn', label: 'Hip turn at the top', needs: 'fo', ok: !!x, cap: sd > 0 ? 'watch' : null, levels: [lv(id, 'P4')], text, value: x ? deg(x.v) : '', ref: range(id, 'P4', '°'), P: 'P4', rough: rough || !sure(x) }));
  }
  {
    const { x, id, rough } = turn('thoraxRot', 'thoraxTurnFO', 'P4');
    const sd = side(id, 'P4');
    const text = x ? `At the top your chest has turned ${deg(x.v)}${sd < 0 ? ', too little. A short turn leaves the arms to make up the length of the swing, which costs speed and pulls them out of sync with the body.' : sd > 0 ? ', more than most. A big turn is fine while the lead arm stays straight and the head stays put.' : ': your back faces the target, as it should.'}${rough ? FO_ONLY : ''}` : '';
    rot.push(item({ id: 'chest-turn', label: 'Chest turn at the top', needs: 'fo', ok: !!x, cap: sd > 0 ? 'watch' : null, levels: [lv(id, 'P4')], text, value: x ? deg(x.v) : '', ref: range(id, 'P4', '°'), P: 'P4', rough: rough || !sure(x), finding: 'restricted-turn' }));
  }
  const openRange = (rf) => (rf ? `Tour ${abs(-rf.hi, 0)}° to ${abs(-rf.lo, 0)}° open` : null);
  const openWord = (v) => (v <= 0 ? `${deg(v)} open` : `${deg(v)} closed`);
  {
    const { x, id, rough } = turn('pelvisRot', 'pelvisTurnFO', 'P7');
    // more closed than the range (a higher number) is late; more open is early
    const sd = side(id, 'P7');
    const text = x ? `At impact your hips are ${x.v > 0 ? 'still ' : ''}${openWord(x.v)}${sd > 0 ? '. Hips that are late to open leave the arms and hands to square the face on their own.' : sd < 0 ? ', more than most. That is fine as long as the chest does not open with them.' : ', leading the chest into the ball, as they should.'}${rough ? FO_ONLY : ''}` : '';
    rot.push(item({ id: 'hips-impact', label: 'Hips at impact', needs: 'fo', ok: !!x, cap: sd < 0 ? 'watch' : null, levels: [lv(id, 'P7')], text, value: x ? openWord(x.v) : '', ref: openRange(refOf(id, 'P7')), P: 'P7', rough: rough || !sure(x), finding: 'pelvis-impact' }));
  }
  {
    // the chest at impact needs the true 3D turn: from one camera forward and side bend narrow the shoulder
    // line as much as the turn does
    const x = two ? g('thoraxRot', 'P7') : null;
    const sd = side('thoraxRot', 'P7');
    const text = x ? `At impact your chest is ${openWord(x.v)}${sd < 0 ? ': it opens early, which pulls the club across the ball (out to in).' : sd > 0 ? ': it is late to turn, so the arms have to catch up and the hands flip the face.' : ', just open with the hips further open: the turn is on time.'}` : '';
    rot.push(item({ id: 'chest-impact', label: 'Chest at impact', needs: 'both', ok: !!x, levels: [lv('thoraxRot', 'P7')], text, value: x ? openWord(x.v) : '', ref: openRange(refOf('thoraxRot', 'P7')), P: 'P7', rough: !sure(x) }));
  }
  {
    const id = two ? 'transitionLead' : 'transitionFO';
    const x = g(id, 'P4');
    const sd = side(id, 'P4');
    const order = two && result.sequence?.order?.length >= 3 ? result.sequence.order : null;
    const want = ['pelvis', 'thorax', 'arm', 'club'].filter((w) => order?.includes(w));
    const inOrder = order ? order.every((s, i) => s === want[i]) : null;
    const name = { pelvis: 'hips', thorax: 'chest', arm: 'arms', club: 'club' };
    let text = '';
    if (x) {
      const when = Math.abs(x.v) < 10 ? 'right at the top' : `${Math.round(Math.abs(x.v))} ms ${x.v < 0 ? 'before' : 'after'} the top`;
      text = sd > 0 ? `Your hips start back ${when}, so the arms and shoulders start the downswing: the turn is late.`
        : sd < 0 ? `Your hips start back ${when}, early enough to cut the backswing short.`
          : `Your hips start back ${when}: the lower body leads the downswing, as it should.`;
    }
    if (order) text += ` ${x ? 'Speed' : 'Your speed'} peaks run ${order.map((s) => name[s]).join(', ')}${inOrder ? ', the order good swings have.' : '; good swings go hips, chest, arms, club.'}`;
    if (!two && x) text += ' Timed from the face-on video alone, so it is a guide.';
    rot.push(item({ id: 'turn-timing', label: 'Turn timing', needs: 'fo', ok: !!(x || order), levels: [x ? lv(id, 'P4') : null, inOrder === false ? 1 : inOrder ? 0 : null], text: text.trim(),
      value: x ? `${signed(Math.round(x.v), 'ms', 0)}` : order ? (inOrder ? 'in order' : 'out of order') : '', ref: range(id, 'P4', 'ms'), P: 'P4', rough: !two || !sure(x), finding: 'sequence' }));
  }

  const group = (id, title, question, items) => {
    const seen = items.filter((i) => i.status !== 'unseen');
    const worst = seen.reduce((w, i) => Math.max(w, CHECK_STATUS[i.status].rank), -1);
    return { id, title, question, items, status: worst < 0 ? 'unseen' : LEVEL[worst], seen: seen.length };
  };
  return {
    two,
    groups: [
      group('head', 'Head', 'Does your head stay steady?', head),
      group('body', 'Toward the ball and target', 'Do your hips stay back and shift forward?', body),
      group('arms', 'Arm structure', 'Tucked, deep enough, straight where they should be?', arms),
      group('rotation', 'Rotation', 'Enough turn, and on time?', rot),
    ],
  };
}
