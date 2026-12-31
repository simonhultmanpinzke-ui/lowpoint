// After the analysis: saving the lesson, the score unlock moment, and unlocking or buying the lesson.
import { h } from './dom.js';
import { scoreDial, celebrate, reduced, flame } from './sheet.js';
import { badgeCoin } from './badges.js';
import { openPlans } from './paywall.js';
import { saveClips, keepAnalysis } from '../store/library.js';
import { keepNumbers } from '../store/measures.js';
import { play, haptic } from './sound.js';
import { swingScore, rewardLesson, scoreWord } from '../store/rewards.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { freeUnlock, unlockLesson, lessonById, lessons, addLesson, updateLesson, isPro, W } from '../store/wallet.js';
import { diagnose } from '../engine/diagnose.js';
import { sinceLast } from '../engine/since.js';
import { PHASE_NAMES } from '../engine/putting.js';
import { swingFrames } from './lesson/frames.js';
import { swingStops } from './lesson/stops.js';

export const CLUB_LIST = [['driver', 'Driver'], ['3w', '3 wood'], ['5w', '5 wood'], ['hybrid', 'Hybrid'], ['4i', '4 iron'], ['5i', '5 iron'], ['6i', '6 iron'], ['7i', '7 iron'], ['8i', '8 iron'], ['9i', '9 iron'], ['pw', 'Pitching wedge'], ['gw', 'Gap wedge'], ['sw', 'Sand wedge'], ['lw', 'Lob wedge']];
const CLUB_NAMES = { driver: 'Driver', '3w': '3 wood', '5w': '5 wood', hybrid: 'Hybrid', pw: 'Pitching wedge', gw: 'Gap wedge', sw: 'Sand wedge', lw: 'Lob wedge' };
export const clubName = (c) => CLUB_NAMES[c] || (/^\di$/.test(c || '') ? `${c[0]} iron` : c || '');

/**
 * Save the analysed swing as a lesson (a free snapshot until it is unlocked). It keeps the focus the
 * lesson coaches (one to three fixes) and only a count of what else was seen, for the next lesson.
 */
export function saveLesson(state) {
  const R = state.result;
  if (!state.diag) state.diag = diagnose(R, R.launch);
  const rec = addLesson({ id: 'L' + Date.now().toString(36), kind: R.kind, views: Object.keys(R.views), ...lessonFields(R, state.diag), since: since(R, state.diag) });
  state.lessonId = rec.id;
  // the videos go in the library, on this device only, and the analysis with them: the lesson opens again as it is now
  saveClips(rec.id, state.files, { kind: rec.kind, at: rec.at, score: rec.score, shot: R.shot }); keepAnalysis(rec.id, R, state.diag); keepNumbers(rec, R, state.diag);
  return rec;
}

/**
 * How the last lesson's fixes stand in this swing, or null. Held against the last lesson hit with the same club and filmed
 * from the same sides, as another club has other ranges and one camera reads some numbers differently than two.
 */
function since(R, D, id = null) {
  const views = Object.keys(R.views).sort().join(), at = lessonById(id)?.at;
  const last = lessons().find((x) => x.id !== id && (!at || x.at < at) && x.kind === R.kind && (x.club || null) === (R.club || null) && [...(x.views || [])].sort().join() === views && sameScoring(x, { scoreV: SCORE_VERSION }) && x.fixes?.length);
  if (!last) return null;
  const list = sinceLast(last.fixes.slice(0, LESSON_TIERS[last.tier]?.fixes ?? 1), D.table);
  return list.length ? { id: last.id, at: last.at, score: last.score, list } : null;
}

/** The sample swing as a full lesson, which is not kept anywhere (sample.js). */
export function sampleLesson(state) {
  const R = state.result; state.diag = diagnose(R, R.launch);
  return { id: 'sample', kind: R.kind, at: Date.now(), tier: 'indepth', views: Object.keys(R.views), done: {}, ...lessonFields(R, state.diag) };
}

/**
 * Which way of scoring a lesson's score came from. 2: per-club tour ranges, one vote per measurement,
 * room for video error (round 9). Lessons saved before then have none, and are not compared with these.
 */
export const SCORE_VERSION = 2;
export const sameScoring = (a, b) => (a?.scoreV || 1) === (b?.scoreV || 1);

/** What a lesson keeps from its diagnosis: the club, the score and its breakdown, the focus. */
function lessonFields(R, D) {
  const sc = swingScore(D, R.kind);
  const fixes = D.focus.map((f) => ({
    id: f.id, title: f.title, area: f.area, effort: f.effort, what: f.what, fix: f.fix, drill: f.drill, feel: f.feel, retest: f.retest,
    P: f.evidence?.[0]?.P || null,
    ev: (f.evidence || []).slice(0, 3).map((e) => ({ id: e.id, label: e.label, P: e.P, v: e.v, unit: e.unit, ref: e.ref?.tour || null })),
  }));
  return {
    club: R.club || null, scoreV: SCORE_VERSION,
    score: sc.score, inRange: sc.inRange, measured: sc.measured, faults: sc.faults, lost: sc.lost, band: sc.band,
    fixes, later: D.later.length, laterAreas: [...new Set(D.later.map((f) => f.area))].slice(0, 4),
    strengths: D.strengths.slice(0, 4).map((s) => ({ label: s.label, P: s.P })),
  };
}

/**
 * The golfer says the swing was hit with another club: judge it again against that club's tour ranges
 * and keep the new score and focus on the saved lesson. The measurements themselves do not change.
 */
export function rescoreLesson(state, club) {
  const R = state.result;
  if (!R || R.club === club) return null;
  R.club = club;
  state.club = club;
  state.diag = diagnose(R, R.launch);
  state.briefing = null;
  state.stills = null;
  if (state.sample) { Object.assign(state.sample, lessonFields(R, state.diag)); return state.sample; }
  return state.lessonId ? rewrite(state) : null;
}

/** The same clips measured again, with the club put right by hand: the lesson they gave stays one lesson and takes the new numbers. */
export function remeasureLesson(state) {
  state.diag = diagnose(state.result, state.result.launch);
  return rewrite(state);
}
/** The saved lesson with what its analysis says now, and that analysis kept in place of the one before. Null when the lesson is gone. */
function rewrite({ lessonId: id, result: R, diag: D }) {
  const l = updateLesson(id, { ...lessonFields(R, D), since: since(R, D, id) }); if (l) { keepAnalysis(id, R, D); keepNumbers(l, R, D); }
  return l;
}

/** Two short sentences from the measurements: what to keep, and how to practise. */
export function coachNote(lesson) {
  const f = lesson.fixes || [];
  const s = lesson.strengths?.[0];
  if (!f.length) return 'Nothing measured sits far enough outside the tour range to call a fault. Film again from both angles to check the details.';
  const keep = s ? `Your ${s.label.toLowerCase()} at ${lesson.kind === 'swing' ? { P1: 'address', P4: 'the top', P7: 'impact' }[s.P] || s.P : (PHASE_NAMES[s.P] || s.P).toLowerCase()} is already tour level, so leave it alone. ` : '';
  const quick = f.every((x) => x.effort === 'quick');
  return keep + (quick
    ? `${f.length > 1 ? 'These are quick fixes' : 'This is a quick fix'}: put ${f.length > 1 ? 'them' : 'it'} in on your next range session, then film again from the same spots.`
    : 'Give the drills ten minutes a day this week, then film again from the same spots.');
}

/**
 * The best way to take this lesson up a tier without paying now. `want` is 'lesson' or 'indepth'.
 * Returns { source, tier, label } or null.
 */
export function bestUnlock(lesson, want = 'lesson') {
  if (isPro()) return { source: 'pro', tier: 'indepth', label: 'Included with Pro' };
  const c = W().credits;
  if (lesson.tier === 'lesson') {
    if (c.upgrade > 0) return { source: 'upgrade', tier: 'indepth', label: 'Your upgrade' };
    if (c.indepth > 0) return { source: 'credit-indepth', tier: 'indepth', label: `In-depth credit (${c.indepth} left)` };
    return null;
  }
  const u = freeUnlock(lesson.kind);
  if (!u) return null;
  if (want === 'indepth' && u.tier !== 'indepth') {
    if (c.indepth > 0) return { source: 'credit-indepth', tier: 'indepth', label: `In-depth credit (${c.indepth} left)` };
  }
  return u;
}

/** Apply an unlock, award the rewards and celebrate, or hand the rewards to `show`. Returns the updated lesson. */
export function applyUnlock(lesson, u, { views = [], delay = 450, quiet = false, show = null } = {}) {
  // only scores from the same way of scoring are compared
  const prev = u.recheckOf ? lessonById(u.recheckOf) : null;
  const prevScore = prev && sameScoring(prev, lesson) ? prev.score : null;
  const better = prevScore != null && lesson.score > prevScore;
  const l = unlockLesson(lesson.id, u.tier, u.source, u.recheckOf ? { recheckOf: u.recheckOf } : {});
  const ev = rewardLesson(l, { tier: u.tier, views, better });
  if (!quiet) { play('cup'); haptic('success'); }
  if (show) show(ev); else setTimeout(() => celebrate(ev, { title: LESSON_TIERS[u.tier].name + ' unlocked' }), reduced() ? 0 : delay);
  return l;
}

/**
 * Unlocks that need no choice from the golfer: the free first lesson, a re-check and Pro. Credits and a
 * member's monthly lessons are theirs to spend, so those wait for a tap.
 */
export const autoUnlock = (lesson) => {
  if (lesson.tier !== 'snapshot') return null;
  const u = bestUnlock(lesson, 'indepth');
  return u && ['free', 'recheck', 'pro'].includes(u.source) ? u : null;
};

/**
 * Buy what is needed to reach `want` for this lesson, then unlock. Resolves the updated lesson or null.
 */
export async function purchaseUnlock(lesson, want, opts = {}) {
  let u = bestUnlock(lesson, want);
  if (!u || (want === 'indepth' && u.tier !== 'indepth')) {
    // the one thing to buy is Pro, which opens every lesson in full
    const got = await openPlans({ reason: opts.reason || 'Pro opens every lesson in full.' });
    if (!got) return null;
    u = bestUnlock(lessonById(lesson.id), want) || bestUnlock(lessonById(lesson.id), 'lesson');
    if (!u) return null;
  }
  return applyUnlock(lessonById(lesson.id), u, opts);
}

// ---------------------------------------------------------------------------------------------

/** The picture a lesson is known by: the moment of impact, or the last position there is. */
const keyPicture = (R) => { const F = swingFrames(R, swingStops(R)); return F.of(F.ids.includes('P7') ? 'P7' : F.ids.includes('impact') ? 'impact' : F.ids.at(-1)); };
/** Where a square picture that fills a box lies against one that fills the screen: { x, y, k } */
const within = (r) => { const W = window.innerWidth, H = window.innerHeight; return { x: r.left + r.width / 2 - W / 2, y: r.top + r.height / 2 - H / 2, k: Math.max(r.width, r.height) / Math.max(W, H) }; };
const insetOf = (r, rad) => `inset(${r.top}px ${window.innerWidth - r.right}px ${window.innerHeight - r.bottom}px ${r.left}px round ${rad}px)`;

/**
 * The unlock moment: the score over the golfer's own swing, charging up and locking in, then flying with the picture into its place
 * on the lesson. Tap or press a key to skip ahead.
 */
export function renderReveal(root, state, { go }) {
  const lesson = lessonById(state.lessonId) || saveLesson(state);
  const views = Object.keys(state.result.views);
  const label = lesson.kind === 'swing' ? 'Swing score' : 'Putting score';
  const dial = scoreDial({ label });
  const sparks = h('div', { class: 'sparks', 'aria-hidden': 'true' });
  const wave = h('i', { class: 'wave', 'aria-hidden': 'true' });
  const core = h('div', { class: 'unlock-core' }, wave, dial.el, sparks);
  const cap = h('span', { class: 'unlock-lbl' }, label);
  // what the number means, and the last one to hold it against (only one scored the same way)
  const last = lessons().find((x) => x.id !== lesson.id && x.kind === lesson.kind && x.score != null && sameScoring(x, lesson));
  const word = h('div', { class: 'unlock-word' }, h('b', {}, lesson.band?.label || scoreWord(lesson.score)), last ? h('span', {}, `Last time ${last.score}`) : null);
  const say = h('div', { class: 'unlock-say' }, cap, word);
  // the picture the waiting screen ended on opens out to the whole screen and goes dark behind the number
  const pic = h('img', { class: 'unlock-pic', alt: '' }), bg = h('div', { class: 'unlock-bg', 'aria-hidden': 'true' }, pic, h('i', { class: 'unlock-shade' })), was = state.waitedIn; state.waitedIn = null;
  const pictured = keyPicture(state.result).then((p) => p && new Promise((res) => { pic.onload = pic.onerror = res; pic.src = p.url; })).then(() => { pic.classList.add('on'); if (!was || reduced() || !pic.naturalWidth) return; const o = { duration: 620, easing: 'cubic-bezier(.32,.72,.1,1)' }, a = within(was); pic.animate([{ transform: `translate(${a.x}px, ${a.y}px) scale(${a.k})` }, { transform: 'none' }], o); bg.animate([{ clipPath: insetOf(was, 0) }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], o); }).catch(() => {});
  // the count itself is not announced, only the result once it locks in
  const said = h('p', { class: 'sr-only', role: 'status' });
  const stage = h('main', { class: 'unlock' }, bg, h('div', { class: 'unlock-mid' }, core, say), said);
  root.append(stage);

  const calm = reduced();
  let phase = 'count', holdTimer = 0, left = false;
  const leave = () => {
    if (left) return;
    left = true;
    clearTimeout(holdTimer);
    stage.removeEventListener('pointerdown', onSkip);
    document.removeEventListener('keydown', onSkip, true);
    flyToLesson(stage, dial, { go, state, calm });
  };
  const onSkip = (e) => {
    if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return;
    if (phase === 'count') dial.skip();
    else leave();
  };
  stage.addEventListener('pointerdown', onSkip);
  document.addEventListener('keydown', onSkip, true);

  (async () => {
    await Promise.race([pictured, new Promise((r) => setTimeout(r, 500))]); await new Promise((r) => setTimeout(r, calm ? 0 : 420));
    stage.classList.add('charging');
    await dial.run(lesson.score, { ms: 2300 });
    phase = 'hold';
    // lock in: the strike, a pop, a shock ring and sparks
    stage.classList.add('is-locked');
    said.textContent = `${label}: ${lesson.score} out of 100. ${word.firstChild.textContent}`;
    play('strike');
    setTimeout(() => play('reveal'), calm ? 0 : 140);
    haptic('success');
    if (!calm) {
      dial.num.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 620, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      burst(sparks);
    }
    // the free first lesson, a re-check or Pro opens now; its rewards show once the score has landed
    const u = autoUnlock(lesson);
    let hold = calm ? 1400 : 2100;
    if (u) applyUnlock(lesson, u, { views, quiet: true, show: (ev) => { const n = showWon(say, ev, calm); if (n) { stage.classList.add('has-won'); said.textContent += '. ' + n.words; hold += n.ms; } } });
    holdTimer = setTimeout(leave, hold);
  })();
}

/**
 * What this lesson earned, under its score: the level, the points and the badges, one after the other. They used to
 * come as a card over the lesson, which hid the first fix while it was being read.
 */
function showWon(say, ev, calm) {
  const xp = ev.filter((e) => e.type === 'xp').reduce((a, e) => a + e.n, 0), level = ev.find((e) => e.type === 'level'), streak = ev.find((e) => e.type === 'streak');
  const badges = ev.filter((e) => e.type === 'badge').slice(0, 5);
  if (!xp) return null;
  const line = h('p', { class: 'won-line' }, level ? h('span', {}, 'New level ', h('b', {}, level.name)) : streak && streak.n > 1 ? h('span', { class: 'won-streak' }, flame(), `${streak.n}-day streak`) : null, h('b', { class: 'won-xp num' }, `+${xp} XP`));
  const coins = badges.map((b) => h('li', { class: 'got' }, badgeCoin(b.id), h('span', {}, b.name)));
  say.append(h('div', { class: 'unlock-won', 'aria-hidden': 'true' }, line, coins.length ? h('ul', { class: 'won-coins' }, coins) : null));
  if (!calm) {
    line.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 620, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    coins.forEach((c, i) => {
      const at = 860 + i * 170;
      c.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1.12)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 460, delay: at, easing: 'cubic-bezier(.34,1.4,.64,1)', fill: 'backwards' });
      setTimeout(() => { if (c.isConnected && !c.closest('.leaving')) { play('tick'); haptic('light'); } }, at + 120);
    });
  }
  return { words: [level ? `New level: ${level.name}.` : '', `${xp} points.`, badges.length ? `New badges: ${badges.map((b) => b.name).join(', ')}.` : ''].filter(Boolean).join(' '), ms: badges.length ? 900 + badges.length * 420 : 700 };
}

/** Gold, tracer and paper sparks thrown out from the rim of the dial. */
function burst(host) {
  const colors = ['var(--accent)', 'var(--tracer)', '#FAFAFA', 'var(--accent)'];
  const r = host.clientWidth / 2;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + Math.random() * 0.2;
    const d = r * (1.12 + Math.random() * 0.5);
    const sp = h('i', { style: { background: colors[i % colors.length] } });
    host.append(sp);
    sp.animate([
      { transform: `rotate(${a}rad) translateX(${r * 0.9}px) scaleX(1.6)`, opacity: 1 },
      { transform: `rotate(${a}rad) translateX(${d}px) scaleX(0.3)`, opacity: 0 },
    ], { duration: 650 + Math.random() * 450, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
  }
  setTimeout(() => host.replaceChildren(), 1300);
}

/**
 * Open the lesson under the unlock screen, then move the dial onto the lesson's own dial (a FLIP:
 * measure both, then animate the difference) while the dark screen fades away.
 */
function flyToLesson(stage, dial, { go, state, calm }) {
  state.revealFly = !calm;
  document.body.append(stage);
  stage.classList.add('leaving');
  go('workspace');
  const over = () => { state.revealFly = false; document.dispatchEvent(new CustomEvent('tourline:landed')); };
  // the lesson's own picture, with its words and its shade, comes through the one that has just landed on it
  const done = () => { over(); if (calm) { stage.remove(); return; } const f = stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-out', fill: 'forwards' }); f.onfinish = f.oncancel = () => stage.remove(); };
  if (calm) { done(); return; }
  // let the lesson page lay out and paint under the still-opaque stage before measuring the landing spot
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  frame().then(frame).then(() => new Promise((r) => setTimeout(r, 90))).then(() => {
    const target = document.querySelector('.score-strip .dial');
    // the swing opens first and has no dial on it: the score gives way to the picture
    if (!target) { done(); return; }
    land(stage, dial, target, done);
  });
}

function land(stage, dial, target, done) {
  const a = dial.el.getBoundingClientRect(), b = target.getBoundingClientRect(), hero = target.closest('.lh')?.querySelector('.lh-stage'), box = hero?.getBoundingClientRect(), pic = stage.querySelector('.unlock-pic'), bg = stage.querySelector('.unlock-bg');
  const sx = b.width / a.width, dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), o = { duration: 900, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' };
  stage.classList.add('flying');
  const fly = dial.el.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${sx})` }], o);
  // the picture closes down to the one on top of the lesson, the page comes into view around it
  if (box && pic.naturalWidth) { const w = within(box); pic.animate([{ transform: 'none' }, { transform: `translate(${w.x}px, ${w.y}px) scale(${w.k})` }], o); bg.animate([{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { clipPath: insetOf(box, 28) }], o); }
  else bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, delay: 300, easing: 'ease-out', fill: 'forwards' });
  fly.finished.then(done, done);
}
