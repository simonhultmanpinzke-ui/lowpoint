// The golfer's wallet and record: lesson credits, subscription, free first lesson, lesson history,
// streak, level and badges. Saved on the device at once and, inside claude.ai, also in the viewer's
// private storage so it follows them between visits.
import { byId, MEMBER_LESSONS_PER_MONTH, RECHECK_DAYS } from './catalog.js';

const KEY = 'tourline:wallet:v1';
const MAX_LESSONS = 40;

const fresh = () => ({
  v: 1, updatedAt: 0,
  freeLessonUsed: false,
  credits: { lesson: 0, indepth: 0, upgrade: 0 },
  sub: null, // { tier, period, productId, expires (ms), trial (bool) }
  allowance: { month: '', used: 0 },
  lessons: [], // newest first; summaries only, never video
  xp: 0,
  streak: { count: 0, last: '', best: 0 },
  badges: {}, // id -> ISO date
  drills: {}, // `${lessonId}:${day}:${i}` -> ISO date
  purchases: [], // { productId, at, txn, test }
});

// The low point is no longer measured (Simon, 2026-12-24: it was wrong), so lessons saved before that stop showing it too
const isLow = (x) => /^low point$/i.test(x?.label || '') || x?.id === 'lowPoint';
function withoutLowPoint(st) {
  for (const l of st.lessons || []) {
    for (const k of ['strengths', 'lost']) if (Array.isArray(l[k])) l[k] = l[k].filter((x) => !isLow(x));
    for (const f of l.fixes || []) if (Array.isArray(f.ev)) f.ev = f.ev.filter((x) => !isLow(x));
  }
  return st;
}

let state = fresh();
const subs = new Set();
let db = null, dbDoc = null, saveTimer = null;

try { const raw = localStorage.getItem(KEY); if (raw) state = withoutLowPoint({ ...fresh(), ...JSON.parse(raw) }); } catch { /* storage may be unavailable */ }

export const W = () => state;
export function onWallet(fn) { subs.add(fn); return () => subs.delete(fn); }
const emit = () => subs.forEach((f) => { try { f(state); } catch { /* ignore */ } });

function commit() {
  state.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  emit();
  if (dbDoc) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { dbDoc.set(JSON.parse(JSON.stringify(state))).catch(() => {}); }, 600);
  }
}

/** Connect to the viewer's private storage inside claude.ai, if offered. Safe to call once at start. */
export async function connectCloud() {
  try {
    if (!window.claude || typeof window.claude.use !== 'function') return;
    const [d, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!d || !user) return;
    const id = await user.id();
    if (!id) return;
    db = d;
    const doc = db.collection('data/users/' + id).doc('tourline');
    const snap = await Promise.race([doc.get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))]);
    // only a fresh answer from the server can be trusted; otherwise stay on this device for this visit
    if (!snap || snap.metadata?.fromCache) return;
    const remote = snap.exists ? snap.data() : null;
    dbDoc = doc; // saves start only after the read has answered
    if (remote && (remote.updatedAt || 0) > (state.updatedAt || 0)) {
      state = withoutLowPoint({ ...fresh(), ...JSON.parse(JSON.stringify(remote)) });
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
      emit();
      return;
    }
    if (state.updatedAt && (!remote || (remote.updatedAt || 0) < state.updatedAt)) doc.set(JSON.parse(JSON.stringify(state))).catch(() => {});
  } catch { dbDoc = null; }
}

// ---------------------------------------------------------------------------------------------
// subscription and credits

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
// A test-mode plan renews as an App Store one would: the yearly plan's 7-day trial turns into the paid year and each
// period renews, until the plan is cancelled (endTestSub). Only a real plan lapses on its date. (In the preview Simon's
// test Pro ran out with its trial on 2026-12-17, and Home's score chart turned into the dashed Pro outline.)
function renewTest() {
  const s = state.sub;
  if (!s || !s.test || !s.expires || s.expires > Date.now()) return;
  const ms = s.period === 'year' ? 365 * 864e5 : 31 * 864e5;
  while (s.expires <= Date.now()) s.expires += ms;
  s.trial = false;
}
export const activeSub = () => { renewTest(); return state.sub && (!state.sub.expires || state.sub.expires > Date.now()) ? state.sub : null; };
export const isPro = () => activeSub()?.tier === 'pro';
export const isMember = () => !!activeSub();
export function allowanceLeft() {
  const s = activeSub();
  if (!s) return 0;
  if (s.tier === 'pro') return Infinity;
  const used = state.allowance.month === monthKey() ? state.allowance.used : 0;
  return Math.max(0, MEMBER_LESSONS_PER_MONTH - used);
}

/** Record a completed purchase (from the App Store or test mode). */
export function grant(productId, { txn = null, expires = null, trial = false, test = false } = {}) {
  const p = byId(productId);
  if (!p) return false;
  if (txn && state.purchases.some((x) => x.txn === txn)) return false; // already delivered
  if (p.type === 'consumable') {
    for (const [k, n] of Object.entries(p.grants)) state.credits[k] = (state.credits[k] || 0) + n;
  } else {
    const ms = p.period === 'year' ? 365 * 864e5 : 31 * 864e5;
    state.sub = { tier: p.tier, period: p.period, productId: p.id, expires: expires || Date.now() + (trial ? p.trialDays * 864e5 : ms), trial, test };
  }
  state.purchases.unshift({ productId, at: new Date().toISOString(), txn, test });
  state.purchases = state.purchases.slice(0, 50);
  commit();
  return true;
}

/** Cancel a test-mode subscription (the App Store manages real ones). */
export function endTestSub() { if (state.sub?.test) { state.sub = null; commit(); } }

/** The App Store's view of current subscriptions replaces ours (called at launch and on restore). */
export function setEntitlements(list) {
  const best = (list || []).map((e) => ({ ...e, p: byId(e.productId) })).filter((e) => e.p && e.p.type === 'subscription')
    .sort((a, b) => (a.p.tier === 'pro' ? -1 : 1) - (b.p.tier === 'pro' ? -1 : 1))[0];
  state.sub = best ? { tier: best.p.tier, period: best.p.period, productId: best.p.id, expires: best.expires || null, trial: !!best.trial } : (state.sub?.test ? state.sub : null);
  commit();
}

/**
 * How the next lesson can be unlocked without paying now, best first.
 * Returns { source, tier, label } or null.
 */
export function freeUnlock(kind, opts = {}) {
  const s = activeSub();
  if (s?.tier === 'pro') return { source: 'pro', tier: 'indepth', label: 'Included with Pro' };
  const rc = recheckFor(kind);
  if (rc && opts.allowRecheck !== false) return { source: 'recheck', tier: 'lesson', label: 'Your free re-check', recheckOf: rc.id };
  if (!state.freeLessonUsed) return { source: 'free', tier: 'indepth', label: 'Your first lesson is on us' };
  if (state.credits.indepth > 0) return { source: 'credit-indepth', tier: 'indepth', label: `In-depth lesson credit (${state.credits.indepth} left)` };
  if (s && allowanceLeft() > 0) return { source: 'member', tier: 'lesson', label: `Member lesson (${allowanceLeft()} of ${MEMBER_LESSONS_PER_MONTH} left this month)` };
  if (state.credits.lesson > 0) return { source: 'credit-lesson', tier: 'lesson', label: `Lesson credit (${state.credits.lesson} left)` };
  return null;
}

function spend(source) {
  if (source === 'free') state.freeLessonUsed = true;
  else if (source === 'credit-indepth') state.credits.indepth = Math.max(0, state.credits.indepth - 1);
  else if (source === 'credit-lesson') state.credits.lesson = Math.max(0, state.credits.lesson - 1);
  else if (source === 'upgrade') state.credits.upgrade = Math.max(0, state.credits.upgrade - 1);
  else if (source === 'member') {
    const m = monthKey();
    if (state.allowance.month !== m) state.allowance = { month: m, used: 0 };
    state.allowance.used++;
  }
}

// ---------------------------------------------------------------------------------------------
// lessons

export const lessons = () => state.lessons;
export const todayKey = () => today();
export const lessonById = (id) => state.lessons.find((l) => l.id === id) || null;

export function recheckFor(kind) {
  const now = Date.now();
  return state.lessons.find((l) => l.kind === kind && l.tier === 'indepth' && l.recheckUntil && Date.parse(l.recheckUntil) > now && !l.recheckUsed) || null;
}

/** Save a new lesson as a free snapshot. */
export function addLesson(rec) {
  const l = { tier: 'snapshot', at: new Date().toISOString(), ...rec };
  state.lessons = [l, ...state.lessons.filter((x) => x.id !== l.id)].slice(0, MAX_LESSONS);
  commit();
  return l;
}

/** Unlock a lesson to a tier, spending the given source. Returns the updated lesson. */
export function unlockLesson(id, tier, source, extra = {}) {
  const l = lessonById(id);
  if (!l) return null;
  spend(source);
  l.tier = tier;
  l.unlockedBy = source;
  l.unlockedAt = new Date().toISOString();
  Object.assign(l, extra);
  if (tier === 'indepth') {
    l.recheckUntil = new Date(Date.now() + RECHECK_DAYS * 864e5).toISOString();
    l.planStart = l.planStart || new Date().toISOString().slice(0, 10);
  }
  if (source === 'recheck' && extra.recheckOf) { const o = lessonById(extra.recheckOf); if (o) o.recheckUsed = true; }
  commit();
  return l;
}

export function updateLesson(id, patch) {
  const l = lessonById(id);
  if (!l) return null;
  Object.assign(l, patch);
  commit();
  return l;
}

// ---------------------------------------------------------------------------------------------
// drills, streak, xp

// local calendar day, so a streak follows the golfer's own midnight
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Count today toward the streak. Returns the streak if it changed, else null. */
export function touchStreak() {
  const t = today();
  const s = state.streak;
  if (s.last === t) return null;
  s.count = s.last && dayDiff(s.last, t) === 1 ? s.count + 1 : 1;
  s.last = t;
  s.best = Math.max(s.best || 0, s.count);
  commit();
  return s.count;
}
/** A streak shows only while it is alive (practised today or yesterday). */
export function liveStreak() {
  const s = state.streak;
  if (!s.last) return 0;
  return dayDiff(s.last, today()) <= 1 ? s.count : 0;
}

export function addXp(n) { state.xp = (state.xp || 0) + n; commit(); return state.xp; }

export function toggleDrill(key) {
  if (state.drills[key]) { delete state.drills[key]; commit(); return false; }
  state.drills[key] = new Date().toISOString();
  commit();
  return true;
}

export function awardBadge(id) {
  if (state.badges[id]) return false;
  state.badges[id] = new Date().toISOString();
  commit();
  return true;
}

/** Delete the lesson history and practice ticks. Purchases, credits and the plan you are on are kept. */
export function clearHistory() { state.lessons = []; state.drills = {}; commit(); }

/** Testing aid for the web build: start over. */
export function resetWallet() { state = fresh(); commit(); }
