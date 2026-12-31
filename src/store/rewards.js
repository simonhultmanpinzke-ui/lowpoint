// Swing score, levels, badges and the practice plan. Everything here is derived from the analysis or from
// what the golfer has done in the app; nothing is invented.
import { W, addXp, awardBadge, touchStreak, lessons } from './wallet.js';
import { scoreDiagnosis } from '../engine/score.js';

/**
 * Swing (or putting) score, 0–100, from engine/score.js: each metric against its tour range for the club,
 * with room for video error, weighted by importance and confidence, less a little for each coached fault.
 * Returns { score, inRange, measured, faults, lost, band }.
 */
export function swingScore(diag, kind = 'swing') {
  const r = scoreDiagnosis(diag, kind);
  return { score: r.score, inRange: r.inRange, measured: r.measured, faults: r.faults, lost: r.lost, band: r.band };
}

export const scoreWord = (s) => (s >= 90 ? 'Tour quality' : s >= 80 ? 'Very solid' : s >= 70 ? 'Good foundation' : s >= 60 ? 'Plenty to gain' : 'Big gains ahead');

// ---------------------------------------------------------------------------------------------
// levels

export const LEVELS = [
  ['First tee', 0], ['Range regular', 150], ['Club player', 400], ['Single figures', 800],
  ['Scratch', 1400], ['Plus handicap', 2200], ['Tour card', 3200],
];
export function levelFor(xp = W().xp || 0) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][1]) i++;
  const [name, from] = LEVELS[i];
  const next = LEVELS[i + 1] || null;
  const progress = next ? (xp - from) / (next[1] - from) : 1;
  return { i, name, from, next: next ? { name: next[0], at: next[1] } : null, progress, xp };
}

export const XP = { snapshot: 40, lesson: 100, indepth: 150, drill: 15, practice: 30, streakDay: 10, better: 50 };

// ---------------------------------------------------------------------------------------------
// badges

export const BADGES = {
  'first-lesson': { name: 'First lesson', how: 'Analyse your first swing or stroke' },
  'first-indepth': { name: 'Deep dive', how: 'Open your first in-depth lesson' },
  'both-cameras': { name: 'Both angles', how: 'Film face on and down the line together' },
  'on-the-green': { name: 'On the green', how: 'Analyse a putting stroke' },
  'score-80': { name: 'Eighty club', how: 'Reach a swing score of 80' },
  'better': { name: 'Getting better', how: 'Beat your score on a re-check' },
  'streak-3': { name: 'Three in a row', how: 'Practise three days running' },
  'streak-7': { name: 'Full week', how: 'Practise seven days running' },
  'drills-10': { name: 'Ten drills', how: 'Tick off ten drills in your plan' },
};

/**
 * Award what a new lesson earns. Returns a list of events for the celebration:
 * { type: 'xp', n } | { type: 'level', name } | { type: 'badge', id, name } | { type: 'streak', n }.
 */
export function rewardLesson(lesson, { tier, views = [], better = false } = {}) {
  const ev = [];
  const before = levelFor().i;
  const n = XP[tier] || XP.snapshot;
  addXp(n);
  ev.push({ type: 'xp', n });
  const st = touchStreak();
  if (st) { addXp(XP.streakDay); ev.push({ type: 'xp', n: XP.streakDay, why: 'streak' }, { type: 'streak', n: st }); }
  if (better) { addXp(XP.better); ev.push({ type: 'xp', n: XP.better, why: 'better' }); }
  const give = (id) => { if (awardBadge(id)) ev.push({ type: 'badge', id, name: BADGES[id].name }); };
  if (lessons().length >= 1) give('first-lesson');
  if (tier === 'indepth') give('first-indepth');
  if (views.includes('fo') && views.includes('dtl')) give('both-cameras');
  if (lesson.kind === 'putt') give('on-the-green');
  if ((lesson.score || 0) >= 80) give('score-80');
  if (better) give('better');
  if (st >= 3) give('streak-3');
  if (st >= 7) give('streak-7');
  const after = levelFor();
  if (after.i > before) ev.push({ type: 'level', name: after.name });
  return ev;
}

/** Award a session of practice mode, five balls or more. */
export function rewardPractice(balls) {
  if (!(balls >= 5)) return []; const ev = [], before = levelFor().i; addXp(XP.practice); ev.push({ type: 'xp', n: XP.practice });
  const st = touchStreak(); if (st) { addXp(XP.streakDay); ev.push({ type: 'xp', n: XP.streakDay, why: 'streak' }, { type: 'streak', n: st }); }
  if (st >= 3 && awardBadge('streak-3')) ev.push({ type: 'badge', id: 'streak-3', name: BADGES['streak-3'].name }); if (st >= 7 && awardBadge('streak-7')) ev.push({ type: 'badge', id: 'streak-7', name: BADGES['streak-7'].name });
  const after = levelFor(); if (after.i > before) ev.push({ type: 'level', name: after.name }); return ev;
}

/** Award a ticked drill. */
export function rewardDrill() {
  const ev = [];
  const before = levelFor().i;
  addXp(XP.drill);
  ev.push({ type: 'xp', n: XP.drill });
  const st = touchStreak();
  if (st) { addXp(XP.streakDay); ev.push({ type: 'xp', n: XP.streakDay, why: 'streak' }, { type: 'streak', n: st }); }
  if (Object.keys(W().drills).length >= 10 && awardBadge('drills-10')) ev.push({ type: 'badge', id: 'drills-10', name: BADGES['drills-10'].name });
  if (st >= 3 && awardBadge('streak-3')) ev.push({ type: 'badge', id: 'streak-3', name: BADGES['streak-3'].name });
  if (st >= 7 && awardBadge('streak-7')) ev.push({ type: 'badge', id: 'streak-7', name: BADGES['streak-7'].name });
  const after = levelFor();
  if (after.i > before) ev.push({ type: 'level', name: after.name });
  return ev;
}

// ---------------------------------------------------------------------------------------------
// practice plan

/**
 * A two-week plan built from the lesson's fixes: week one works on the first fix, week two adds the next ones.
 * Days 7 and 14 are filming days so progress can be measured. Returns [{ day, kind, items: [{ title, detail }] }].
 */
export function practicePlan(fixes) {
  const f = (fixes || []).filter((x) => x && x.drill).slice(0, 3);
  if (!f.length) return [];
  // reps and which drill it is travel with the item, so a plan can show each drill once and the days as reps
  const item = (x, reps) => ({ title: x.title, detail: `${x.drill}${reps ? ` (${reps})` : ''}`, reps, fix: f.indexOf(x) });
  const plan = [];
  for (let day = 1; day <= 14; day++) {
    if (day === 7 || day === 14) {
      plan.push({ day, kind: 'film', items: [{ title: day === 7 ? 'Film a check swing' : 'Film your re-check', detail: day === 7 ? 'Same camera spots as your lesson. Watch it next to the lesson video and look for the first fix.' : 'Upload it as your free re-check to see what changed.' }] });
      continue;
    }
    if (day === 4 || day === 11) { plan.push({ day, kind: 'rest', items: [{ title: 'Rest day', detail: 'Rehearse the feel of your first fix for two minutes, no ball.' }] }); continue; }
    const wk2 = day > 7;
    const items = [];
    if (!wk2) {
      items.push(item(f[0], day <= 3 ? '3 sets of 10, slow' : '3 sets of 10, building to half speed'));
      if (f[1] && day % 2 === 0) items.push(item(f[1], '2 sets of 8'));
    } else {
      items.push(item(f[0], '1 set of 10 to start, full speed'));
      if (f[1]) items.push(item(f[1], '3 sets of 10'));
      if (f[2] && day % 2 === 1) items.push(item(f[2], '2 sets of 8'));
    }
    plan.push({ day, kind: 'practice', items });
  }
  return plan;
}
