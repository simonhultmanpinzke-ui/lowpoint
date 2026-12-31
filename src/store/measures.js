// Every number an analysis gave, kept small beside the lesson (this phone only), so that Home can show one of them from swing to swing without opening
// the analyses again. A number is named 'kind|what|where': 'swing|thoraxRot|P4' is the chest turn at the top. src/ui/measure.js draws them.
import { SWING_METRICS, P_NAMES, POSITIONS, notInClip } from '../engine/metrics.js';
import { PUTT_METRICS, PUTT_PHASES, PHASE_NAMES } from '../engine/putting.js';
import { LIVE, PUTT_SET, liveSeries, liveSure } from '../engine/live.js';
import { SWING_REF, PUTT_REF } from '../data/reference.js';
import { SCORE_MIN_CONF } from '../engine/score.js';
import { sinceLast } from '../engine/since.js';
import { lessons, isPro, activeSub } from './wallet.js';
import { LESSON_TIERS } from './catalog.js';
import { shelved } from './library.js';

const KEY = 'tourline:measures', isNum = Number.isFinite;
const live = (id, group) => { const { label, unit, pos, neg, def, needs } = LIVE[id]; return { label, unit, pos, neg, def, needs, group }; };
const peak = (part) => ({ label: `${part} peak, when`, group: 'Sequence & tempo', unit: 'ms', pos: 'after impact', neg: 'before impact', needs: '3d', def: `When the ${part.toLowerCase()} turns fastest on the way down, from impact. Tour players peak pelvis, chest, lead arm, then club.` });
const whole = (what) => ({ score: { label: `${what} score`, group: 'Overall', unit: '', up: true, def: 'The score of the lesson, out of 100.' }, inRange: { label: 'In the tour range', group: 'Overall', unit: '%', up: true, def: 'How many of the numbers that were scored are inside the tour range.' } });
export const CATALOGUE = {
  swing: { ...whole('Swing'), ...SWING_METRICS, handSpeed: live('handSpeed', 'Club'), atPelvis: peak('Pelvis'), atThorax: peak('Chest'), atArm: peak('Lead arm'), atClub: peak('Club') },
  putt: { ...whole('Putt'), ...Object.fromEntries(PUTT_SET.map((id) => [id, live(id, 'Body through the stroke')])), ...PUTT_METRICS },
};
export const GROUPS = {
  swing: ['Overall', 'Rotation', 'Body motion', 'Posture', 'Head', 'Lower body', 'Arms & wrists', 'Club', 'Plane', 'Sequence & tempo', 'Setup'],
  putt: ['Overall', 'Face & path', 'Strike', 'Rhythm', 'Shoulders: tilt vs turn', 'Body through the stroke', 'Arms & wrists', 'Stability', 'Set-up'],
};
const PLACES = { swing: [...POSITIONS, 'all'], putt: [...PUTT_PHASES, 'all'] };
export const parse = (m) => { const [kind, id, P] = String(m || '').split('|'), d = CATALOGUE[kind]?.[id]; return d && PLACES[kind].includes(P) ? { m, kind, id, P, d } : null; };
export const placeName = (kind, P) => (P === 'all' ? '' : (kind === 'swing' ? P_NAMES : PHASE_NAMES)[P] || P);

/** All that an analysis measured: { 'thoraxRot|P4': [value, how sure, 0 in the tour range / 1 just outside / 2 outside / null, lo, hi] }. sc: { score, inRange, measured } */
export function numbersOf(R, D, sc = null) {
  const out = {}, put = (id, P, v, conf, level = null, ref = null) => { if (isNum(v)) out[`${id}|${P}`] = [+v.toFixed(2), +(conf ?? 0.6).toFixed(2), ref ? level : null, ...(ref ? [+ref.lo.toFixed(2), +ref.hi.toFixed(2)] : [])]; };
  if (isNum(sc?.score)) put('score', 'all', sc.score, 1); if (sc?.measured > 0) put('inRange', 'all', (100 * sc.inRange) / sc.measured, 1);
  for (const r of D?.table || []) if (CATALOGUE[R.kind][r.id]) put(r.id, r.P, r.v, r.conf, r.level, r.ref?.tour);
  const L = liveSeries(R), more = (id, P, k) => { if (!out[`${id}|${P}`] && isNum(k)) put(id, P, L.m[id]?.[Math.round(k)], liveSure(R, id) ? 0.6 : 0.4); };
  if (L && R.kind === 'swing') { const gone = notInClip(R.P); for (const P of POSITIONS) if (!gone.includes(P)) more('handSpeed', P, R.P?.[P]?.k); }
  if (L && R.kind === 'putt') for (const P of PUTT_PHASES) for (const id of PUTT_SET) more(id, P, R.phases?.[P]?.k);
  for (const [id, part] of [['atPelvis', 'pelvis'], ['atThorax', 'thorax'], ['atArm', 'arm'], ['atClub', 'club']]) put(id, 'P7', R.sequence?.peaks?.[part]?.tMs, 0.6);
  return out;
}
/** From a lesson whose analysis is no longer here: the few numbers its fixes were built on */
const fromFixes = (l) => { const out = isNum(l.score) ? { 'score|all': [l.score, 1, null] } : {}; if (l.measured > 0) out['inRange|all'] = [Math.round((100 * l.inRange) / l.measured), 1, null]; for (const f of l.fixes || []) for (const e of f.ev || []) if (isNum(e.v) && CATALOGUE[l.kind]?.[e.id]) out[`${e.id}|${e.P}`] = [+e.v.toFixed(2), 0.6, e.ref ? (e.v >= e.ref.lo && e.v <= e.ref.hi ? 0 : 1) : null, ...(e.ref ? [e.ref.lo, e.ref.hi] : [])]; return out; };

// ---------------------------------------------------------------------------------------------
// kept on the phone
let book = null;
const open = () => { if (!book) { try { book = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* storage may be unavailable */ } if (!book || typeof book !== 'object') book = {}; } return book; };
const write = () => { const here = new Set(lessons().map((l) => l.id)); for (const id of Object.keys(book)) if (!here.has(id)) delete book[id]; try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* ignore */ } };
export function keepNumbers(l, R, D) { try { open()[l.id] = numbersOf(R, D, l); write(); } catch (e) { console.warn('numbers not kept', e); } }
export function clearNumbers() { book = {}; try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

/** Lessons from before this was kept: read once out of their analyses, one after the other. Resolves to whether there was anything to read. */
let busy = null;
export function catchUp() {
  if (busy) return busy; const todo = lessons().filter((l) => !open()[l.id]); if (!todo.length) return Promise.resolve(false);
  busy = (async () => { for (const l of todo) { let got = null; try { const a = await shelved(l.id); if (a) got = numbersOf(a.R, a.D, l); } catch (e) { console.warn('numbers not read', e); } if (!open()[l.id]) book[l.id] = got || fromFixes(l); await new Promise((r) => setTimeout(r, 0)); } write(); return true; })().finally(() => { busy = null; });
  return busy;
}

// ---------------------------------------------------------------------------------------------
// one number over time
const FREE = { swing: ['pelvisRot', 'pelvisSway', 'score', 'inRange'], putt: ['headSway', 'shTilt', 'score', 'inRange'] };
/** the numbers belong to the lesson in full, but for the two the viewer shows anyway */
export const opened = (l, id) => isPro() || !!LESSON_TIERS[l.tier]?.positions || FREE[l.kind]?.includes(id);
const byClub = (kind, id, P) => { const r = (kind === 'swing' && SWING_REF[id]) || {}; return kind === 'swing' && ([r.club, r.byClub].some((c) => Object.values(c || {}).some((x) => x?.[P])) || ['Club', 'Plane', 'Setup'].includes(SWING_METRICS[id]?.group) || ['handSpeed', 'atClub', 'seqClubPeak'].includes(id)); };
const sides = (l) => [...(l.views || [])].sort().join();
/** Can the two be held against each other? Not another club where the club decides the number, not other cameras where they work it out from the body's shape, not another way of scoring. */
export function alike({ kind, id, P }, a, b) {
  const d = CATALOGUE[kind][id]; if (byClub(kind, id, P) && (a.club || '') !== (b.club || '')) return false;
  if (d.group === 'Overall') return (a.scoreV || 1) === (b.scoreV || 1); return !/^(3d|club3d)$/.test(d.needs || '') || sides(a) === sides(b);
}
/**
 * A number through the lessons: { all: every swing that has it, oldest first, line: those that can be compared with the newest, last, how: how the newest
 * stands to the one before ('in', 'still', 'closer', 'further', 'same', 'up', 'down') or null, locked: it was measured, in lessons not opened yet }
 */
export function follow(q) {
  const all = [], B = open(); let locked = false;
  for (const l of [...lessons()].reverse()) { const e = l.kind === q.kind && B[l.id]?.[`${q.id}|${q.P}`]; if (!e) continue; if (!opened(l, q.id)) { locked = true; continue; } all.push({ l, v: e[0], sure: e[1] >= SCORE_MIN_CONF, level: e[2], ref: isNum(e[3]) ? { lo: e[3], hi: e[4] } : null }); }
  const last = all[all.length - 1] || null; let line = last ? all.filter((x) => alike(q, x.l, last.l)) : []; if (q.id === 'score' && !activeSub()) line = line.slice(-1); // (the line of the score comes with a plan)
  const was = line[line.length - 2]; let how = null;
  if (was) { if (q.d.up) how = last.v > was.v ? 'up' : last.v < was.v ? 'down' : 'same'; else if (was.sure && last.sure && last.ref) how = sinceLast([{ ev: [{ id: q.id, P: q.P, label: '', v: was.v, unit: q.d.unit, ref: was.ref || last.ref }] }], [{ id: q.id, P: q.P, v: last.v, conf: 1, ref: { tour: last.ref } }])[0]?.how || null; if (how === 'closer' && last.level === 0) how = 'in'; if (how === 'same' && last.level === 0) how = 'still'; }
  return { all, line, last, was, how, locked };
}
/** All there is to choose from: [{ id, d, at: [{ P, v }] }] for each group. Measured ones with their newest value, the others where the tour was measured. */
export function choices(kind) {
  const seen = new Map(), B = open();
  for (const l of lessons()) if (l.kind === kind) for (const [k, e] of Object.entries(B[l.id] || {})) if (!seen.has(k)) seen.set(k, { v: e[0], locked: !opened(l, k.split('|')[0]) }); else if (seen.get(k).locked && opened(l, k.split('|')[0])) seen.set(k, { v: e[0], locked: false });
  const REF = kind === 'swing' ? SWING_REF : PUTT_REF, out = GROUPS[kind].map((name) => ({ name, list: [] }));
  for (const [id, d] of Object.entries(CATALOGUE[kind])) {
    const had = PLACES[kind].filter((P) => seen.has(`${id}|${P}`)), at = (had.length ? had : d.group === 'Overall' ? ['all'] : PLACES[kind].filter((P) => REF[id]?.byP?.[P])).map((P) => ({ P, m: `${kind}|${id}|${P}`, ...(seen.get(`${id}|${P}`) || { v: NaN, locked: false }) })); if (!at.length) continue;
    let g = out.find((x) => x.name === d.group); if (!g) out.push((g = { name: d.group || 'Other', list: [] })); g.list.push({ id, d, at });
  }
  return out.filter((g) => g.list.length);
}
