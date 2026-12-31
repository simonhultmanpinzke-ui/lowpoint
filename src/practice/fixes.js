// What can be practised ball by ball: for each fix of a lesson the one number that tells whether it was in, from which side the phone sees that number,
// whether the club has to be followed for it, and what to think of while swinging. Only sums and words here, no page.
//
// The numbers, their tour ranges and what the camera can be trusted with are those of the lesson (reference.js, score.js), so "in" means the same in
// both. A fix is only here when one phone sees it well enough in the quick check (engine/quick.js); held against the full analysis of 22 swings.
import { refFor } from '../data/reference.js';
import { tolFor } from '../engine/score.js';

/**
 * name: what the golfer wants, as said on the lane. at: the numbers that can tell, the first that is there counts. views: the sides it shows from, best
 * first. see: why from there. club: the club has to be followed (slower). turn: shown the other way round (open is minus in the engine). side: what
 * below and above nought are called. miss: the end it is mostly missed at. mark: what is drawn on the picture. feel: what the live tone listens to in a slow rehearsal (place.js).
 * cues: pictures to swing with, about what lies outside the body, which are learnt faster than orders to a joint. When one does not take, the next is tried.
 */
export const FIXES = {
  'early-extension': { name: 'Hips stay back', miss: 'hi', at: [['pelvisThrust', 'P7']], views: ['dtl'], see: 'Only from behind your hands does it show how close your hips come to the ball.', side: ['back', 'toward the ball'], mark: 'hip', feel: { of: 'hipX', to: 'ball', lo: -5, hi: 2.5 },
    cues: ['Back pockets stay on the wall', 'Leave room for your hands', 'Belt buckle turns, never comes closer'] },
  'loses-posture': { name: 'Head stays level', miss: 'hi', at: [['headLift', 'P7']], views: ['dtl', 'fo'], see: 'How high your head is shows from either side.', side: ['down', 'up'], mark: 'head', feel: { of: 'headY', to: 'up', lo: -4, hi: 1 },
    cues: ['Swing under a low ceiling', 'Keep looking where the ball was', 'Shirt buttons point at the ball for longer'] },
  'head-depth': { name: 'Head keeps its distance', at: [['headThrust', 'P7'], ['headThrust', 'P4']], views: ['dtl'], see: 'Only from behind your hands does it show how far your head is from the ball.', side: ['away from the ball', 'toward the ball'], mark: 'head', feel: { of: 'headX', to: 'ball', lo: -2, hi: 2 },
    cues: ['Your cap brushes the same bit of wall', 'Weight in the middle of your shoes', 'Swing round your nose'] },
  sway: { name: 'Turn, don’t slide', miss: 'lo', at: [['pelvisSway', 'P4']], views: ['fo'], see: 'A slide to the side only shows from the front.', side: ['away from the target', 'toward the target'], mark: 'hip', feel: { of: 'hipX', to: 'target', lo: -1.8, hi: 9, when: 'back' },
    cues: ['Turn inside a barrel', 'Your back pocket goes behind you, not sideways', 'Leave the wall beside your hip alone'] },
  'reverse-pivot': { name: 'Head behind the ball', miss: 'hi', at: [['headSway', 'P4']], views: ['fo'], see: 'Whether your head stays behind the ball shows from the front.', side: ['behind', 'toward the target'], mark: 'head', feel: { of: 'headX', to: 'target', lo: -4, hi: 0.4, when: 'back' },
    cues: ['Look at the back of the ball', 'Load the inside of your back shoe', 'Shirt buttons over your back knee'] },
  'hang-back': { name: 'Onto the front foot', miss: 'lo', at: [['pelvisSway', 'P7']], views: ['fo'], see: 'How far you move onto your front foot only shows from the front.', side: ['away from the target', 'toward the target'], mark: 'hip',
    cues: ['Step on a bug with your front heel', 'Bump the door shut, then turn', 'Finish so you could lift your back foot'] },
  'restricted-turn': { name: 'Full shoulder turn', miss: 'lo', at: [['thoraxRot', 'P4']], views: ['dtl', 'fo'], see: 'Your shoulder turn shows best from behind your hands.', mark: 'shoulders',
    cues: ['Show the target your back', 'Shoulder under your chin', 'Zip points behind the ball'] },
  'hip-turn': { name: 'Hip turn', at: [['pelvisRot', 'P4']], views: ['fo', 'dtl'], see: 'Your hip turn shows from either side.', mark: 'hip',
    cues: ['Back pocket to the wall behind you', 'Belt buckle points at your back toe', 'Let your front heel feel light'] },
  'pelvis-impact': { name: 'Hips open at the ball', miss: 'hi', at: [['pelvisRot', 'P7']], club: true, turn: true, views: ['dtl', 'fo'], see: 'How far your hips have opened shows from either side.', side: ['closed', 'open'], mark: 'hip',
    cues: ['Belt buckle beats the club to the target', 'Front pocket pulls back and away', 'Show the target your buckle first'] },
  'chest-impact': { name: 'Chest at the ball', at: [['thoraxRot', 'P7']], club: true, turn: true, views: ['dtl', 'fo'], see: 'Where your chest points at the ball shows from either side.', side: ['closed', 'open'], mark: 'shoulders',
    cues: ['Shirt logo looks at the ball', 'Chest and club arrive together', 'Cover the ball with your chest'] },
  'over-the-top': { name: 'Club from the inside', miss: 'hi', at: [['headPathP6', 'P6']], club: true, views: ['dtl'], see: 'Only from behind your hands does it show which way the club comes down.', side: ['inside', 'outside'],
    cues: ['Miss a headcover just outside the ball', 'Swing out to right field', 'Back to the target a beat longer'], left: { 1: 'Swing out to left field' } },
  'stuck-under': { name: 'Club in front of you', miss: 'lo', at: [['p6HeadVsHands', 'P6']], club: true, views: ['dtl'], see: 'Only from behind your hands does it show how far behind you the club is.', side: ['behind your hands', 'outside your hands'],
    cues: ['Keep the club outside your hands', 'Chest and hands go together', 'Brush the grass in front of the ball'] },
  casting: { name: 'Hold the angle', miss: 'hi', at: [['armShaft', 'P6'], ['armShaft', 'P5']], club: true, views: ['fo'], see: 'The angle between your arm and the club only shows from the front.',
    cues: ['Pull the rope down, then let go', 'The grip gets to the ball first', 'Miss a towel a hand behind the ball'] },
  'lead-arm-top': { name: 'Wide arms at the top', miss: 'hi', at: [['leadElbow2D', 'P4'], ['leadElbow', 'P4']], views: ['fo'], see: 'A bend in your front arm shows from the front.', rough: true, mark: 'arm',
    cues: ['Push the grip away from you', 'Stop when your arm wants to bend', 'Reach for the far wall'] },
  'chicken-wing': { name: 'Long arms past the ball', miss: 'hi', at: [['leadElbow2D', 'P8'], ['leadElbow', 'P8']], club: true, views: ['fo'], see: 'Your arms past the ball show from the front.', rough: true, mark: 'arm',
    cues: ['Shake hands with the target', 'Throw the clubhead down the line', 'Both arms long until the club points away'] },
  tempo: { name: 'Tempo', at: [['tempoRatio', 'P7']], club: true, views: ['fo', 'dtl'], see: 'Your tempo shows from either side.', beat: true,
    cues: ['One and two and… hit', 'Slow up, pause, go', 'Same speed back as a practice swing'] },
  'top-position': { name: 'Club on line at the top', at: [['topShaftAim', 'P4']], club: true, views: ['dtl'], see: 'Where the club points at the top shows from behind your hands.', side: ['left of the line', 'right of the line'],
    cues: ['Point the club at the target up there', 'Hold a tray at the top', 'Shaft over your back shoulder'] },
  'flying-elbow': { name: 'Elbow down at the top', miss: 'hi', at: [['trailElbowTop', 'P4']], views: ['dtl'], see: 'Your back elbow shows from behind your hands.', mark: 'arm',
    cues: ['Hold a tray at the top', 'Elbow points at the ground', 'Keep the glove under your arm'] },
  'late-hips': { name: 'Hips start it', miss: 'hi', at: [['transitionFO', 'P4']], club: true, views: ['fo'], see: 'What starts the way down shows from the front.', side: ['before the top', 'after the top'], mark: 'hip',
    cues: ['Step, then swing', 'Front heel down before your hands', 'Hips go while your hands still finish'] },
  'arm-depth': { name: 'Hands over your heels', at: [['handsHeelTop', 'P4']], views: ['dtl'], see: 'How deep your hands are at the top shows from behind your hands.', rough: true, side: ['behind', 'in front'], mark: 'hands',
    cues: ['Hands high above your back shoulder', 'Lift the bag onto the shelf', 'Hands stop over your heels'] },
  // the set-up of a lesson is one of these
  stance: { name: 'Stance width', at: [['stanceRatio', 'P1']], views: ['fo'], see: 'How wide you stand shows from the front.', cues: ['Feet under your shoulders', 'Set your feet to two sticks', 'Walk in the same way every time'] },
  posture: { name: 'Bend at address', at: [['spineDTL', 'P1']], views: ['dtl'], see: 'How far you bend over shows from behind your hands.', mark: 'back', cues: ['Push your pockets back to the wall', 'Let your arms hang', 'Chest over your toes'] },
  reach: { name: 'Arms hang at address', at: [['armHang', 'P1']], views: ['dtl'], see: 'How far you reach shows from behind your hands.', side: ['inside', 'outside'], mark: 'hands', cues: ['Let your arms hang', 'A hand’s width from your belt', 'Drop the club, pick it up where it falls'] },
};
const SETUP = { stanceRatio: 'stance', spineDTL: 'posture', armHang: 'reach' };
/** What a golfer without a lesson can pick from, by what the ball does */
export const PICKS = [
  ['Thin and fat shots', ['hang-back', 'sway', 'loses-posture', 'early-extension']],
  ['Slices and pulls', ['over-the-top', 'chest-impact', 'pelvis-impact']],
  ['More distance', ['restricted-turn', 'casting', 'late-hips', 'lead-arm-top']],
  ['The same swing every time', ['tempo', 'head-depth', 'reverse-pivot', 'top-position']],
  ['Address', ['stance', 'posture', 'reach']],
];
export const SIDES = { dtl: 'behind your hands', fo: 'in front of you' };
export const MAX = 3;
const isNum = Number.isFinite;

/** One fix, ready to be worked on. fix: as a lesson keeps it ({ id, title, ev, P }), or just an id. null when one phone cannot tell it ball by ball */
export function item(fix, { club = '7i', left = false } = {}) {
  const f = typeof fix === 'string' ? { id: fix } : fix, id = f.id === 'setup' ? SETUP[f.ev?.[0]?.id] : f.id, F = FIXES[id]; if (!F) return null;
  // the place the lesson found it in, when the fix can be told in more than one
  const ev = (f.ev || []).filter((e) => isNum(e.v)), hit = F.at.map(([m, P]) => ev.find((e) => e.id === m && e.P === P)).find(Boolean) || null;
  const alt = hit ? F.at.filter(([m, P]) => m === hit.id && P === hit.P || P === hit.P) : F.at, at = alt.length ? alt : F.at, ref = hit?.ref || refFor(at[0][0], at[0][1], club)?.tour; if (!ref) return null;
  const cues = F.cues.map((c, i) => (left && F.left?.[i]) || c);
  return { id, name: F.name, title: f.title || null, drill: f.drill || null, at, P: at[0][1], unit: UNIT[at[0][0]] ?? '°', tol: tolFor(at[0][0]) ?? 1, tour: { lo: ref.lo, hi: ref.hi }, base: hit ? hit.v : null, views: F.views, see: F.see, club: !!F.club, turn: !!F.turn, side: F.side || null, miss: F.miss || null, mark: F.mark || null, feel: F.feel || null, beat: !!F.beat, rough: !!F.rough, cues };
}
const UNIT = { pelvisThrust: 'in', headLift: 'in', headThrust: 'in', pelvisSway: 'in', headSway: 'in', headPathP6: 'in', p6HeadVsHands: 'in', handsHeelTop: 'in', armHang: 'in', tempoRatio: ': 1', transitionFO: 'ms', stanceRatio: '×' };

/**
 * Where to put the phone. The first fix weighs the most, then whichever side shows more of them; what does not show from there waits for a second round.
 * @returns { view, why, now: [items], later: [items] }
 */
export function angleFor(items, view = null) {
  if (!items.length) return { view: view || 'dtl', why: '', now: [], later: [] };
  const w = (v) => items.reduce((s, it, i) => s + (it.views.includes(v) ? 1 / (i + 1) + (it.views[0] === v ? 0.05 / (i + 1) : 0) : 0), 0);
  const v = view || (w('fo') > w('dtl') ? 'fo' : 'dtl'), now = items.filter((it) => it.views.includes(v)), only = now.find((it) => it.views.length === 1) || now[0];
  return { view: v, best: w('fo') > w('dtl') ? 'fo' : 'dtl', why: only ? only.see : 'None of what you picked shows from here.', now, later: items.filter((it) => !it.views.includes(v)) };
}

/** 0 in, 1 close, 2 out */
export function level(v, r, tol) { if (!isNum(v)) return null; const e = v < r.lo ? r.lo - v : v > r.hi ? v - r.hi : 0; return e <= 1e-9 ? 0 : e <= 0.75 * tol ? 1 : 2; }
/** Which end of the range a number is past: 'lo', 'hi' or null */
export const past = (v, r) => (v < r.lo ? 'lo' : v > r.hi ? 'hi' : null);

/**
 * The way from where the golfer is to the tour: a target that can be met today comes first, and three in a row bring the next. One or two steps before
 * the tour range itself when it is far off, none when it is near. The tour range is let out by half of what the camera can be wrong, as the score does
 * (score.js credit), and that is what is shown and said: a number that counts as in is never past the target the golfer reads.
 */
export function ladder(it, base = it.base) {
  const { tour, tol } = it, end = { lo: tour.lo - 0.5 * tol, hi: tour.hi + 0.5 * tol }, s = isNum(base) && level(base, end, tol) ? past(base, end) : null; if (!s) return [end];
  const edge = end[s], gap = base - edge, n = Math.abs(gap) > 3.5 * tol ? 2 : Math.abs(gap) > 1.25 * tol ? 1 : 0;
  return [...Array.from({ length: n }, (_, i) => ({ ...end, [s]: edge + gap * (n === 2 ? [0.6, 0.25][i] : 0.45) })), end];
}
