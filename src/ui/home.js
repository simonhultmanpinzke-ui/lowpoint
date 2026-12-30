// Home, progress and the legal pages.
import { clipPics } from './clippics.js';
import { openViewer, swingsOf } from './gallery.js';
import { dateLang } from './units.js';
import { h, s, fmtVal, fmtRange } from './dom.js';
import { reduced, flame, check, celebrate, scoreDial } from './sheet.js';
import { wordmark } from './intro.js';
import { openPlans } from './paywall.js';
import { listClips } from '../store/library.js';
import { play, haptic } from './sound.js';
import { coachNote, clubName } from './reveal.js';
import { lessons, liveStreak, W, activeSub, isPro, toggleDrill, todayKey } from '../store/wallet.js';
import { practicePlan, rewardDrill } from '../store/rewards.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { tourBand, moveBand } from './charts.js';

// a day on its own ("2026-12-19") is read as that day here, not as midnight in London the evening before
export const fmtDate = (iso) => new Date(/^\d{4}-\d\d-\d\d$/.test(iso) ? iso + 'T12:00' : iso).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });

// What Home says at each hour of the day (the screen itself: homescreen.js).
const GREET = [
  [0, 4, (n) => n ? ['Up late,', n, '?'] : ['Up', 'late', '?']],
  [5, 8, (n) => n ? ['Early start,', n, '.'] : ['Early', 'start', '.']],
  [9, 11, (n) => n ? ['Morning,', n, '.'] : ['Good', 'morning', '.']],
  [12, 13, (n) => n ? ['Lunch break,', n, '?'] : ['Lunch', 'break', '?']],
  [14, 17, (n) => n ? ['Afternoon,', n, '.'] : ['Good', 'afternoon', '.']],
  [18, 20, (n) => n ? ['Evening,', n, '.'] : ['Good', 'evening', '.']],
  [21, 23, (n) => n ? ['Up late,', n, '?'] : ['Late', 'session', '?']],
];
export function greeting(name, d = new Date()) {
  const hr = d.getHours();
  const [, , f] = GREET.find(([a, b]) => hr >= a && hr <= b);
  return f((name || '').trim());
}

export function homeHeader({ name, openMe, go }) {
  const st = liveStreak();
  const sub = activeSub();
  const initial = (name || '').trim().charAt(0).toUpperCase();
  return h('header', { class: 'home-hd' },
    h('span', { class: 'home-wm' }, wordmark()),
    h('div', { class: 'spacer' }),
    st ? h('button', { class: 'pill streak', onclick: () => go('progress'), 'aria-label': `${st}-day streak` }, flame(), h('span', { class: 'num' }, String(st))) : null,
    sub ? h('button', { class: 'pill tier ' + (isPro() ? 'pro' : 'member'), onclick: () => openPlans({ focus: isPro() ? 'pro' : 'member' }) }, isPro() ? 'Pro' : 'Member')
      : h('button', { class: 'pill plans', onclick: () => openPlans({ focus: 'lessons' }) }, 'Plans'),
    h('button', { class: 'avatar', onclick: openMe, 'aria-label': 'You: name, settings and plans' }, initial || s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 8.5, r: 3.8 }), s('path', { d: 'M4.5 20c1.2-4 4-5.6 7.5-5.6s6.3 1.6 7.5 5.6' }))),
    window.Capacitor?.isNativePlatform?.() ? null : h('claude-share', { class: 'cl-share' }));
}

/** the tab bar, docked to the bottom edge: Home, Lessons, Me. The selected tab's pill slides over from
 *  the tab you came from, so moving between sections feels like one bar, not a new page. */
const TAB_ORDER = ['home', 'library', 'plus', 'lessons', 'me'];
let lastTab = null;
export function tabBar(active, { go, openMe, plus }) {
  const ic = {
    library: [s('rect', { x: 4, y: 6, width: 16, height: 12, rx: 1.5 }), s('path', { class: 'ic-in', d: 'M10.5 9.8v4.4l3.8-2.2z' })],
    plus: [s('path', { d: 'M12 6v12M6 12h12' })],
    home: [s('path', { d: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z' })],
    lessons: [s('path', { d: 'M6 4h9l4 4v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z' }), s('path', { class: 'ic-in', d: 'M15 4v4h4M8.5 12.5h7M8.5 16h5' })],
    me: [s('circle', { cx: 12, cy: 8.4, r: 3.9 }), s('path', { d: 'M4.6 20c1.1-3.9 3.9-5.7 7.4-5.7s6.3 1.8 7.4 5.7z' })],
  };
  const idx = Math.max(0, TAB_ORDER.indexOf(active));
  const from = lastTab != null && lastTab !== idx && !reduced() ? lastTab : idx;
  lastTab = idx;
  const ind = h('span', { class: 'tab-ind', 'aria-hidden': 'true' });
  ind.style.setProperty('--i', from);
  // icons only: the name is the button's accessible label (and a tooltip on desktop)
  let dragged = false;
  const tab = (id, label, onclick) => {
    const b = h('button', { class: 'tab' + (id === 'plus' ? ' tab-plus' : '') + (active === id && from !== idx ? ' just' : ''), 'aria-current': active === id ? 'page' : null, 'aria-label': label, title: label },
      h('span', { class: 'tab-ic' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ...ic[id])));
    b.go = () => {
      if (active === id && id !== 'me' && id !== 'plus') { window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); return; }
      haptic('select');
      onclick();
    };
    b.addEventListener('click', () => { if (dragged) { dragged = false; return; } b.go(); });
    return b;
  };
  const tabs = [tab('home', 'Home', () => go('home')), tab('library', 'Library', () => go('library')), tab('plus', 'Film a swing', () => plus && plus()), tab('lessons', 'Lessons', () => go('progress')), tab('me', 'Me', openMe)];
  const inner = h('div', { class: 'tabbar-in' }, ind, ...tabs);
  const nav = h('nav', { class: 'tabbar', 'aria-label': 'Main' }, inner);
  // hold and slide along the bar: the marker follows the finger tab by tab, with a tick at each, and
  // letting go opens the tab under the finger
  let down = null, over = idx;
  // the bar stands on end with the phone on its side
  const tall = () => inner.offsetHeight > inner.offsetWidth, tabAt = (e) => { const r = inner.getBoundingClientRect(), u = tall() ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width; return Math.max(0, Math.min(tabs.length - 1, Math.floor(u * tabs.length))); };
  const mark = (i) => { tabs.forEach((t, k) => t.classList.toggle('hover', k === i && k !== idx)); ind.style.setProperty('--i', i); };
  inner.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; over = tabAt(e); dragged = false; });
  inner.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    if (!dragged && Math.abs(tall() ? e.clientY - down.y : e.clientX - down.x) > 8) { dragged = true; inner.classList.add('dragging'); try { inner.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    if (!dragged) return;
    const i = tabAt(e);
    if (i !== over) { over = i; haptic('select'); }
    mark(i);
  });
  const end = (e, commit) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    inner.classList.remove('dragging');
    if (!dragged) return;
    tabs.forEach((t) => t.classList.remove('hover'));
    if (commit && over !== idx) tabs[over].go();
    else ind.style.setProperty('--i', idx);
    // the click that follows a drag is swallowed in the button's handler; clear it if none comes
    setTimeout(() => { dragged = false; }, 0);
  };
  inner.addEventListener('pointerup', (e) => end(e, true));
  inner.addEventListener('pointercancel', (e) => end(e, false));
  // slide the pill from the last tab once the bar is on screen
  if (from !== idx) requestAnimationFrame(() => requestAnimationFrame(() => ind.style.setProperty('--i', idx)));
  return nav;
}

const DRILL_L = ['A', 'B', 'C'];

/**
 * The two-week plan, organised: each drill written out once, then the two weeks as short lists of which
 * drill to do and how many. Used by the lesson's Plan tab and by a saved lesson.
 */
export function planView(lesson, { drillsAbove = false } = {}) {
  const plan = practicePlan(lesson.fixes);
  if (!plan.length) return [h('p', { class: 'empty' }, 'Nothing to practise: no fault was clear enough to build a plan on.')];
  const fixes = (lesson.fixes || []).filter((x) => x && x.drill).slice(0, 3);
  const today = lesson.planStart ? Math.floor((Date.parse(todayKey()) - Date.parse(lesson.planStart)) / 864e5) + 1 : null;
  const drills = h('details', { class: 'disclose plan-drills' },
    h('summary', {}, fixes.length > 1 ? `All ${fixes.length} drills` : 'Your drill'),
    h('div', { class: 'pd-list' }, fixes.map((f, i) => {
      const feel = f.feel ? String(f.feel).replace(/^[“"]|[”"]$/g, '') : '';
      return h('article', { class: 'pd' }, h('span', { class: 'pd-l', 'aria-hidden': 'true' }, DRILL_L[i]),
        h('div', {}, h('h3', {}, f.title), h('p', {}, f.drill), feel ? h('p', { class: 'note' }, `Feel: “${feel}”`) : null));
    })));
  // fourteen days as two rows of seven, and only the picked one written out: one screen, not a page of fourteen cards
  const state = (d) => { const ks = d.items.map((_, i) => `${lesson.id}:${d.day}:${i}`), n = ks.filter((k) => W().drills[k]).length; return lesson.id === 'sample' || !n ? '' : n === ks.length ? 'done' : 'part'; };
  const start = plan.find((d) => d.day === today) || plan.find((d) => d.kind !== 'rest' && state(d) !== 'done') || plan[0];
  let sel = start.day;
  const about = { practice: 'practice', rest: 'rest', film: 'film a swing' };
  const card = h('div', { class: 'pl-day', 'aria-live': 'polite' }), grid = h('div', { class: 'pl-grid', role: 'group', 'aria-label': 'Days of the plan' });
  const btns = plan.map((d) => h('button', { type: 'button', class: `pl-d ${d.kind}`, onclick: () => { if (sel === d.day) return; sel = d.day; play('tap'); haptic('select'); draw(); } },
    h('b', { class: 'num' }, String(d.day)), h('i', { 'aria-hidden': 'true' })));
  const marks = () => plan.forEach((d, i) => { const b = btns[i], st = state(d); b.classList.toggle('done', st === 'done'); b.classList.toggle('part', st === 'part'); b.classList.toggle('today', d.day === today); b.setAttribute('aria-pressed', String(d.day === sel));
    b.setAttribute('aria-label', `Day ${d.day}, ${about[d.kind]}${d.day === today ? ', today' : ''}${st === 'done' ? ', done' : ''}`); });
  const draw = () => { marks(); card.replaceChildren(planDay(lesson, plan[sel - 1], { brief: drillsAbove, today: sel === today, onTick: marks })); };
  grid.append(...btns); draw();
  const key = h('p', { class: 'pl-key note' }, h('span', {}, h('i', { class: 'practice' }), 'Practice'), h('span', {}, h('i', { class: 'rest' }), 'Rest'), h('span', {}, h('i', { class: 'film' }), 'Film'));
  const cal = h('section', { class: 'pl-cal' }, grid, key, card);
  // where the drills are already written out on the page (a saved lesson's fix cards), the plan does not repeat them
  return drillsAbove ? [cal] : [cal, drills];
}

/** One day of the practice plan, with tick boxes that count toward the streak. */
export function planDay(lesson, d, { compact = false, title, brief = false, today = false, onTick } = {}) {
  const wrap = h('div', { class: 'planday' + (compact ? ' compact' : '') + (brief ? ' brief' : '') + (today ? ' is-today' : '') + (d.kind !== 'practice' ? ' ' + d.kind : '') });
  wrap.append(h('div', { class: 'planday-hd' }, h('b', {}, title || `Day ${d.day}`), today ? h('span', { class: 'chip today-chip' }, 'Today') : d.kind === 'film' ? h('span', { class: 'chip' }, 'Film day') : d.kind === 'rest' ? h('span', { class: 'chip' }, 'Rest') : null));
  d.items.forEach((it, i) => {
    const key = `${lesson.id}:${d.day}:${i}`;
    const shown = lesson.id === 'sample', done = () => (shown ? false : !!W().drills[key]); // the sample's plan is for looking at: its ticks are not kept
    const box = h('button', { class: 'tick' + (done() ? ' on' : ''), role: 'checkbox', 'aria-checked': String(done()), 'aria-label': `${it.title}: done` }, check());
    box.addEventListener('click', () => {
      const on = shown ? !box.classList.contains('on') : toggleDrill(key);
      box.classList.toggle('on', on);
      box.setAttribute('aria-checked', String(on));
      if (on) { box.classList.add('pop'); setTimeout(() => box.classList.remove('pop'), 500); if (!shown) celebrate(rewardDrill(), { title: 'Drill done' }); }
      else play('tap');
      onTick?.();
    });
    // in the organised plan a practice item names its drill and the reps; the drill itself is written out above
    const brieflyDrill = brief && d.kind === 'practice' && it.reps;
    const letter = brieflyDrill && Number.isInteger(it.fix) && it.fix >= 0 ? DRILL_L[it.fix] : null;
    wrap.append(h('div', { class: 'planitem' + (letter ? ' by-drill' : '') }, box, letter
      ? h('div', {}, h('div', { class: 'planitem-t' }, h('span', { class: 'pd-l sm', role: 'img', 'aria-label': `Drill ${letter}` }, letter), it.reps),
        h('div', { class: 'note pi-for' }, it.title))
      : h('div', {}, h('div', { class: 'planitem-t' }, it.title), h('div', { class: 'note' }, it.detail))));
  });
  return wrap;
}

const HOW = { in: 'In the tour range', closer: 'Closer', same: 'About the same', further: 'Further away' };
/** What became of the last lesson's fixes: the answer to two weeks of practice, first on the page. Null when there is nothing to hold it against. */
export function sinceCard(lesson) {
  const S = lesson?.since; if (!S?.list?.length) return null;
  const n = (k) => S.list.filter((x) => x.how === k).length, good = n('in') + n('closer'), all = S.list.length, one = all === 1;
  const title = n('in') && !n('further') ? (n('in') === all ? (one ? 'That fix is in' : 'Those fixes are in') : `${n('in') === 1 ? 'One fix is' : 'Two fixes are'} in`) : good && n('further') ? 'Some better, some worse' : good ? 'It’s moving the right way' : n('further') ? 'It drifted this time' : 'No clear change yet';
  const line = !good && !n('further') ? 'The difference is smaller than video can measure. Keep the drill going.' : !good ? 'Go back to the slow version of the drill before adding speed.' : null;
  return h('section', { class: 'since', 'aria-label': 'Since your last lesson' },
    h('div', { class: 'since-hd' }, h('span', { class: 'eyebrow' }, `Since ${fmtDate(S.at)}`), h('h2', {}, title), line ? h('p', { class: 'note' }, line) : null),
    h('ul', { class: 'since-l' }, S.list.map((x) => h('li', { class: x.how }, h('div', { class: 'sn-hd' }, h('b', {}, x.label), h('span', { class: 'sn-how' }, HOW[x.how])),
      h('div', { class: 'sn-v num' }, h('span', {}, fmtVal(x.was, x.unit)), s('svg', { viewBox: '0 0 18 10', 'aria-hidden': 'true' }, s('path', { d: 'M1 5h15M12 1l4 4-4 4' })), h('b', {}, fmtVal(x.v, x.unit))), moveBand(x)))));
}

/**
 * A saved lesson whose analysis is not on this phone: its summary, fixes and practice plan. (With the analysis here the whole swing opens instead: app.js openPast.)
 * measure(lesson): measures its videos again, where they are still here.
 */
export function lessonScreen(id, { topBar, go, measure = null }) {
  const l = lessons().find((x) => x.id === id);
  if (!l) { go('progress'); return []; }
  const T = LESSON_TIERS[l.tier];
  const dial = scoreDial({ label: l.kind === 'swing' ? 'Swing score' : 'Putting score' });
  dial.set(l.score);
  dial.el.setAttribute('aria-label', `Score ${l.score} out of 100`);
  const watch = h('div', { class: 'lesson-watch', hidden: true });
  const main = h('main', { class: 'page narrow lesson-page' },
    h('div', { class: 'lesson-hd' }, dial.el, h('div', {},
      h('span', { class: 'eyebrow' }, `${T.name} · ${fmtDate(l.at)}`),
      h('h1', {}, l.kind === 'swing' ? (clubName(l.club) ? `${clubName(l.club)} swing` : 'Swing') : 'Putting'),
      h('p', { class: 'muted' }, `${l.inRange} of ${l.measured} measurements in the tour range.`),
      watch)));
  const sn = sinceCard(l); if (sn) main.append(sn);
  const fixes = (l.fixes || []).slice(0, T.fixes);
  // the plan letters its drills in this order (the fixes that have one, up to three)
  const withDrill = (l.fixes || []).filter((x) => x && x.drill).slice(0, 3);
  // the same cards as the lesson, without the video still (the video stays on the device it was filmed on)
  if (fixes.length) main.append(h('div', { class: 'sec saved-sec' }, h('span', { class: 'sec-tab' }, h('b', {}, '01'), 'Your focus')));
  if (fixes.length) main.append(h('div', { class: 'fix-cards saved' }, fixes.map((f) => {
    const ev = f.ev?.[0];
    const quick = f.effort === 'quick';
    return h('article', { class: 'fix-card no-still' }, h('div', { class: 'fix-body' },
      h('div', { class: 'fix-meta' },
        f.effort ? h('span', { class: 'effort ' + (quick ? 'quick' : 'change') }, h('span', { class: 'bars', 'aria-hidden': 'true' }, h('i', { class: 'on' }), h('i', { class: quick ? '' : 'on' }), h('i')), quick ? 'Quick fix' : l.kind === 'swing' ? 'Swing change' : 'Stroke change') : null,
        h('span', { class: 'fix-area' }, f.area)),
      h('h3', { class: 'fix-title' }, f.title),
      ev?.ref ? h('div', { class: 'fix-gauge' }, h('div', { class: 'fg-hd' }, h('span', {}, ev.label), h('span', { class: 'num' }, h('b', {}, fmtVal(ev.v, ev.unit)), h('span', { class: 'muted' }, ` · tour ${fmtRange(ev.ref.lo, ev.ref.hi, ev.unit)}`))), tourBand({ v: ev.v, ref: ev.ref, unit: ev.unit, words: true })) : h('p', { class: 'small' }, f.what),
      T.drills && f.fix ? h('p', { class: 'fix-do' }, h('b', {}, 'Fix '), f.fix) : null,
      T.drills && f.drill ? h('div', { class: 'fix-drill' }, h('span', { class: 'eyebrow' }, T.plan && DRILL_L[withDrill.indexOf(f)] ? `Drill ${DRILL_L[withDrill.indexOf(f)]}` : 'Drill'), h('p', {}, f.drill), f.retest ? h('p', { class: 'note' }, f.retest) : null) : null));
  })));
  // the same order as the lesson: the fixes and the coach's word on them, the plan, then what waits
  if (T.coach) main.append(h('section', { class: 'coachnote' }, h('span', { class: 'eyebrow' }, 'Coach’s note'), h('p', {}, coachNote(l))));
  if (T.plan) {
    main.append(h('div', { class: 'sec saved-sec' }, h('span', { class: 'sec-tab' }, h('b', {}, fixes.length ? '02' : '01'), 'Your 2-week plan')), h('div', { class: 'plan-view' }, ...planView(l, { drillsAbove: true })));
  }
  if (l.later) main.append(h('p', { class: 'note', style: { marginTop: '20px' } }, `${l.later} more ${l.later === 1 ? 'pattern was' : 'patterns were'} saved for the next lesson.`));
  // the video is in the Library on the phone that analysed it; elsewhere the lesson shows its summary
  const vidNote = h('p', { class: 'note', style: { marginTop: '28px' } }, 'The video of this lesson is not on this phone, so only its summary and plan are here.');
  const actions = h('div', { class: 'row lesson-acts' }, h('button', { class: 'btn', onclick: () => go('progress') }, 'All lessons'));
  main.append(vidNote, actions);
  listClips().then((all) => {
    const mine = all.filter((c) => c.lessonId === l.id);
    if (!mine.length || !main.isConnected) return;
    // the video first: it is what a golfer opens an old lesson for
    vidNote.remove();
    const look = h('button', { class: 'btn sm', onclick: () => { const pics = clipPics(), g = swingsOf(mine)[0]; play('open'); openViewer([g], g, { pics, own: true, go: (s, a) => go(s, a) }).done.then(() => pics.dispose()); } }, mine.length > 1 ? 'Watch the videos' : 'Watch the video');
    if (!measure || !l.views?.length || !l.views.every((v) => mine.some((c) => c.view === v))) { watch.hidden = false; watch.append(look); return; }
    main.querySelector('.lesson-hd').after(h('section', { class: 'card pad lesson-open' },
      h('p', {}, `Your ${mine.length > 1 ? 'videos are' : 'video is'} still here. Measured again, about a minute, the whole ${l.kind === 'putt' ? 'stroke' : 'swing'} opens here from then on, in 3D and with every number. The score may move a little.`),
      h('div', { class: 'row' }, h('button', { class: 'btn sm primary', onclick: (e) => { e.currentTarget.disabled = true; measure(l); } }, 'Open it in full'), look)));
  });
  return [topBar(null, null, { back: { name: 'Lessons', go: () => go('progress') } }), main];
}

// ---------------------------------------------------------------------------------------------
// legal

export function legalScreen(which, { topBar, back }) {
  const doc = which === 'terms' ? TERMS : PRIVACY;
  const main = h('main', { class: 'page narrow legal' }, h('h1', {}, doc.title), h('p', { class: 'note' }, 'Last updated 9 December 2026'));
  for (const [hd, ...ps] of doc.sections) { main.append(h('h2', {}, hd)); for (const p of ps) main.append(h('p', {}, p)); }
  return [topBar(null, null, { back }), main];
}

const TERMS = {
  title: 'Terms of Use',
  sections: [
    ['The service', 'Lowpoint analyses golf swing and putting videos you choose and shows measurements, a score, suggested fixes, drills and practice plans. It is coaching information, not medical advice. Warm up, practise within your physical limits and stop if anything hurts.'],
    ['Accuracy', 'Measurements come from video and are estimates. Each value shows how confident the analysis is. Tour ranges and the model swing values are approximate and are used for comparison only. Lowpoint is not affiliated with or endorsed by any player.'],
    ['Free and Pro', 'Every upload gets a free quick check: your score, your biggest fault and one drill. Pro opens every lesson in full. The free re-check that comes with an in-depth lesson must be used within 14 days.'],
    ['Subscriptions', 'Pro is an auto-renewing subscription, monthly or yearly. Payment is charged to your Apple ID at confirmation of purchase, or when a free trial ends. A subscription renews automatically unless it is cancelled at least 24 hours before the end of the current period, and your account is charged for renewal within 24 hours before that. You can manage and cancel subscriptions in your Apple ID account settings. Any unused portion of a free trial is forfeited when you buy a subscription.', 'Pro includes unlimited in-depth lessons, the putting lab and launch-monitor data.'],
    ['Refunds', 'Purchases are processed by Apple. Refund requests are handled by Apple under its own terms.'],
    ['Your content', 'Your videos are yours. You give Lowpoint permission to process them only to provide the analysis you ask for.'],
    ['Apple’s standard terms', 'Your use of the app is also governed by Apple’s Licensed Application End User License Agreement.'],
  ],
};
const PRIVACY = {
  title: 'Privacy Policy',
  sections: [
    ['Your videos', 'Videos are analysed on your device and are not uploaded to Lowpoint’s servers. Each video you analyse is kept in your Library, on this device only, until you delete it there or delete the app. Lowpoint keeps your 30 most recent lessons’ videos.'],
    ['The coaching briefing', 'When you open the written briefing of an in-depth lesson, a small set of still frames from your video and the measurements are sent to Anthropic’s Claude model to write it. They are used to produce your briefing and are not used by Lowpoint for anything else.'],
    ['What is stored', 'Lowpoint keeps a summary of each lesson (date, score, fixes and practice plan), your level, streak, badges and which lessons and plans you have bought. This stays on your device and, where you are signed in, in your private account storage so it follows you between devices.'],
    ['Purchases', 'Payments are handled by Apple. Lowpoint never sees your card details; it receives only confirmation of what you bought.'],
    ['Camera and photos', 'Lowpoint asks for access to your camera to film a swing, and to your photo library to choose a video. You can change this at any time in Settings.'],
    ['No tracking', 'Lowpoint does not track you across other apps or websites and does not sell your data.'],
    ['Deleting your data', 'Deleting the app removes the data on your device. To remove data in your account storage, use “Delete lesson history” under You in the app.'],
  ],
};

// ---------------------------------------------------------------------------------------------
export const VIEW_ORDER = ['fo', 'dtl', 'oh'];
/** What a clip is called: the club it was hit with once a lesson knows it. */
export const clipTitle = (c, l) => (c.kind === 'putt' ? 'Putt' : clubName(l?.club) || 'Swing');

