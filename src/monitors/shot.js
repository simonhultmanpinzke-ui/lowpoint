// One shot, whichever launch monitor saw it. Metres a second, degrees, metres; to the right of the target line is plus, for both hands:
// { n: its number, at: when (ms), ballSpeed, launch: how high it starts, side: which way it starts, spin: rpm, spinBy: 'measured' | 'estimated',
//   axis: which way the spin leans, carry, clubSpeed, path, face, attack, loft, strikeX: mm towards the toe }
// What was not measured is not there. The app's own names (importer.js, diagnose.js) are in mph and yards, and turned round for a left-hander.
import { carryOf } from './flight.js';
const MPH = 2.2369362921, YD = 1.0936132983, isNum = Number.isFinite;
const to = (v, d) => { const k = 10 ** d, r = Math.round(v * k) / k; return r === 0 ? 0 : r; }; // (never minus zero)

const MAP = {
  swing: [['clubSpeed', 'clubSpeed', MPH, 1], ['ballSpeed', 'ballSpeed', MPH, 1], ['clubPath', 'path', 'hand', 1], ['faceAngle', 'face', 'hand', 1], ['attackAngle', 'attack', 1, 1], ['dynamicLoft', 'loft', 1, 1], ['launch', 'launch', 1, 1], ['spin', 'spin', 1, 0], ['spinAxis', 'axis', 1, 1], ['carry', 'carry', YD, 0], ['impactOffset', 'strikeX', 1, 0]],
  putt: [['faceImpact', 'face', 'hand', 1], ['pathImpact', 'path', 'hand', 1], ['riseAngle', 'attack', 1, 1], ['dynamicLoft', 'loft', 1, 1], ['ballSpeed', 'ballSpeed', MPH, 1]],
};
/** The shot as the analysis takes it (state.launch, R.launch) */
export function launchOf(shot, { kind = 'swing', left = false } = {}) {
  const out = {}; for (const [k, from, q, d] of MAP[kind]) if (isNum(shot?.[from])) out[k] = to(shot[from] * (q === 'hand' ? (left ? -1 : 1) : q), d); return out;
}
const lr = (v, d = 1) => { const x = to(v, d); return x === 0 ? '0' : `${Math.abs(x).toFixed(d)} ${x > 0 ? 'R' : 'L'}`; };
/** The other way round: what an analysis was given (state.launch, R.launch), as a shot */
export function shotFrom(launch, { left = false } = {}) {
  const s = {}; for (const [k, from, q] of MAP.swing) if (isNum(launch?.[k])) s[from] = q === 'hand' ? launch[k] * (left ? -1 : 1) : launch[k] / q; return s;
}
/** The shot in words for the screen, most wanted first: [{ k, name, v, unit, guess: it was worked out, not measured }]. metres: the carry in metres, not yards */
export function figures(s, { metres = false } = {}) {
  const out = [], put = (k, name, v, unit, guess = false) => out.push({ k, name, v, unit, guess });
  if (isNum(s.ballSpeed)) put('ballSpeed', 'Ball speed', String(Math.round(s.ballSpeed * MPH)), 'mph'); const carry = isNum(s.carry) ? s.carry : carryOf(s); if (carry > 0) put('carry', 'Carry', String(Math.round(carry * (metres ? 1 : YD))), metres ? 'm' : 'yd', !isNum(s.carry));
  if (isNum(s.clubSpeed)) put('clubSpeed', 'Club speed', String(Math.round(s.clubSpeed * MPH)), 'mph'); if (isNum(s.ballSpeed) && s.clubSpeed > 0) put('smash', 'Smash', (s.ballSpeed / s.clubSpeed).toFixed(2), '');
  if (isNum(s.launch)) put('launch', 'Launch', to(s.launch, 1).toFixed(1), '°'); if (isNum(s.spin)) put('spin', 'Spin', String(Math.round(s.spin)), 'rpm', s.spinBy === 'estimated');
  if (isNum(s.side)) put('side', 'Starts', lr(s.side), '°'); if (isNum(s.axis)) put('axis', 'Spin axis', lr(s.axis), '°', s.spinBy === 'estimated');
  if (isNum(s.path)) put('path', 'Path', lr(s.path), '°'); if (isNum(s.face)) put('face', 'Face', lr(s.face), '°'); if (isNum(s.attack)) put('attack', 'Attack', to(s.attack, 1).toFixed(1), '°'); if (isNum(s.loft)) put('loft', 'Loft', to(s.loft, 1).toFixed(1), '°');
  return out;
}

const BEFORE = 300, AFTER = 6000; // ms: a shot is told up to this long after the swing is over
/** Which shot belongs to which swing: Map of swing → shot. swings: { from, to } on the same clock as the shots' `at` (ms). Of two for one swing, the first with a ball. */
export function pairUp(swings, shots) {
  const out = new Map(), S = [...swings].sort((a, b) => a.from - b.from);
  for (const s of [...shots].sort((a, b) => a.at - b.at)) { const q = S.filter((c) => c.from - BEFORE <= s.at).pop(); if (!q || s.at > q.to + AFTER) continue; const had = out.get(q); if (!had || (!(had.ballSpeed > 0) && s.ballSpeed > 0)) out.set(q, s); }
  return out;
}
