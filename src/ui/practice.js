// Practice: hit balls and hear after each one whether it was in. Three screens: what to work on and where the phone goes, the live one over the camera
// (recorder.js), and what it came to. The sums are in src/practice: fixes.js (what one phone can tell ball by ball), session.js (three in a row, which
// fix leads, what is said), place.js (does the phone stand right, the slow rehearsal), check.js (one clip to a few numbers), voice.js.
//
// The mark of these screens is the level: a track with the target in the middle of it. A ball leaves its dot there, and in a slow rehearsal the dot is live.
import { h, s } from './dom.js';
import { openSheet, celebrate, check } from './sheet.js';
import { play, haptic } from './sound.js';
import { still } from './feel.js';
import { rows, pickRow, flipRow } from './rows.js';
import { camView } from './camview.js';
import { recordScreen } from './recorder.js';
import { monitorRow, openMonitor, shotLine, nowWords, live as monitorLive } from './monitor.js';
import { say as inUnits, units } from './units.js';
import { monitor } from '../store/monitor.js';
import { lessons } from '../store/wallet.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { rewardPractice } from '../store/rewards.js';
import { PICKS, SIDES, MAX, item, angleFor } from '../practice/fixes.js';
import { createSession, read, whatNext, RUN } from '../practice/session.js';
import { stand, raised, createFeel, FIX_IT } from '../practice/place.js';
import { checkSwing } from '../practice/check.js';
import { speak, hush, wakeVoice, guide } from '../practice/voice.js';
import { book, keep, addSession, lastOf } from '../practice/book.js';

const T = (t) => inUnits(t), isNum = Number.isFinite, N = (t) => T(t).replace(/ in$/, '″'); // (a big "In" with "0.4 in" beside it reads as the same word twice)
const ic = (d, cls = '') => s('svg', { viewBox: '0 0 24 24', class: `pm-i ${cls}`, 'aria-hidden': 'true' }, s('path', { d }));
const PLUS = 'M12 5v14M5 12h14', VOICE = 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11', MUTE = 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5', TURN = 'M4 8h3l1.600-2.200h6.800L17 8h3v11H4zM9 13.500a3 3 0 0 1 5.200-2M15 12.500a3 3 0 0 1-5.200 2M14.200 9.600v1.900h-1.900M9.800 16.400v-1.900h1.900';
const btn = (cls, words, act, more = {}) => h('button', { type: 'button', class: cls, onclick: act, ...more }, words);
const quote = (t) => h('q', { class: 'pm-q' }, t);

// ------------------------------------------------------------------------------------------------ the level
/** A track with the target on it. show(goal, dots: [{ v, state }], v) draws it; live(v, goal, dev) is the bubble of a rehearsal */
function levelBar({ start = null } = {}) {
  const zone = h('i', { class: 'lv-zone' }), from = h('i', { class: 'lv-from', hidden: true }), dots = h('span', { class: 'lv-dots' }), el = h('span', { class: 'lv', 'aria-hidden': 'true' }, zone, from, dots); let lo = 0, hi = 1;
  const at = (v) => Math.max(2.5, Math.min(97.5, ((v - lo) / (hi - lo)) * 100)), put = (goal) => { zone.style.left = `${at(goal.lo)}%`; zone.style.right = `${100 - at(goal.hi)}%`; };
  return { el,
    show(goal, list = []) {
      const span = goal.hi - goal.lo, vs = [...list.map((d) => d.v), start].filter(isNum); lo = Math.min(goal.lo - span * 0.35, ...vs.map((v) => v - span * 0.12)); hi = Math.max(goal.hi + span * 0.35, ...vs.map((v) => v + span * 0.12)); put(goal); el.classList.remove('live');
      from.hidden = !isNum(start); if (isNum(start)) from.style.left = `${at(start)}%`;
      const D = list.filter((d) => isNum(d.v)).slice(-9); dots.replaceChildren(...D.map((d, i) => h('i', { class: `lv-d ${d.state}${i === D.length - 1 ? ' now' : ''}`, style: { left: `${at(d.v)}%`, '--o': 0.24 + 0.4 * (i / Math.max(1, D.length - 1)) } })));
    },
    live(v, goal, dev) { const span = goal.hi - goal.lo; if (!el.classList.contains('live')) { el.classList.add('live'); lo = goal.lo - span * 0.6; hi = goal.hi + span * 0.6; put(goal); from.hidden = true; dots.replaceChildren(h('i', { class: 'lv-d now bubble' })); } const b = dots.firstChild; b.style.left = `${at(v ?? (goal.lo + goal.hi) / 2)}%`; b.classList.toggle('off', dev > 0.02); },
  };
}

// ------------------------------------------------------------------------------------------------ what to work on
/** The fixes of the last swing lesson as far as it shows them, and which of them can be practised */
function fromLesson(club, left, id = null) {
  const L = lessons().find((l) => l.kind === 'swing' && l.fixes?.length && (!id || l.id === id)); if (!L) return { L: null, items: [], cannot: [] };
  const all = L.fixes.slice(0, LESSON_TIERS[L.tier]?.fixes ?? 1), items = [], cannot = []; for (const f of all) { const it = item(f, { club: L.club || club, left }); if (it) items.push(it); else cannot.push(f); } return { L, items, cannot };
}
/** where the golfer stands with it now: the last session when it is younger than the lesson */
const upToDate = (it, L) => { const p = lastOf(it.id); return p && isNum(p.v) && (!L || !isNum(it.base) || p.at > L.at) ? { ...it, base: p.v, since: p } : it; };

/** @param o { state, topBar, go, back, save, clubs, arg: { lesson, fix } } @returns { els, dispose } */
export function practiceScreen({ state, topBar, go, back, save, clubs, arg = {} }) {
  const B = book(), left = state.hand === 'left', got = fromLesson(state.club, left, arg.lesson), pool = new Map(got.items.map((it) => [it.id, upToDate(it, got.L)]));
  const more = (id) => { if (!pool.has(id)) { const it = item(id, { club: state.club, left }); if (it) pool.set(id, upToDate(it, null)); } return pool.get(id); };
  let picked = got.items.map((it) => it.id).slice(0, MAX), view = null; const cams = {};
  const rest = (ids) => ids.filter((id) => more(id)).slice(0, MAX);
  // a second round from the other side, one fix of a lesson, the same as last time: what was asked for comes before what the last lesson says
  if (arg.round) { picked = rest(arg.round); view = arg.view || null; } else if (arg.again && B.picks.length) picked = rest(B.picks); else if (arg.fix && more(arg.fix)) picked = [arg.fix, ...picked.filter((x) => x !== arg.fix)].slice(0, MAX); if (!picked.length) picked = rest(B.picks);
  const list = h('div', { class: 'pm-fixes' }), phone = h('section', { class: 'pm-phone', 'aria-labelledby': 'pm-ph' }), start = btn('btn primary large pm-go', 'Start', () => begin());
  const chosen = () => picked.map((id) => pool.get(id)), told = (it) => { const r = isNum(it.base) ? read(it, it.base) : null; return r ? T(`${it.since ? 'Last time' : 'In your lesson'}: ${r.n}${r.side ? ' ' + r.side : ''}`) : 'Your first ball shows where you start'; };
  const flip = (id) => { play('tap'); haptic('select'); if (picked.includes(id)) picked = picked.filter((x) => x !== id); else if (picked.length < MAX) picked.push(id); else { picked = [...picked.slice(1), id]; } if (!picked.length) view = null; draw(); };

  function drawFixes() {
    const ids = [...new Set([...got.items.map((it) => it.id), ...picked])], A = angleFor(chosen(), view);
    if (!ids.length) return list.replaceChildren(h('h2', {}, 'What do you want to work on?'), h('div', { class: 'pm-asks' }, PICKS.slice(0, 4).map(([name, set]) => btn('pm-ask', name, () => { play('tap'); haptic('select'); const a = angleFor(set.map(more), null); picked = a.now.slice(0, 2).map((it) => it.id); draw(); }))), btn('linkish pm-else', 'Choose it yourself', choose));
    list.replaceChildren(h('h2', {}, 'What you work on'), h('div', { class: 'pm-list' }, ids.map((id) => {
      const it = pool.get(id), on = picked.includes(id), wait = on && A.later.includes(it);
      return h('button', { type: 'button', class: 'pm-fix' + (on ? ' on' : ''), role: 'checkbox', 'aria-checked': String(on), onclick: () => flip(id) }, h('span', { class: 'pm-box' }, check()), h('span', { class: 'pm-fix-t' }, h('b', {}, it.name), h('small', {}, wait ? `Shows from ${SIDES[it.views[0]]}. In a second round.` : told(it))));
    }), btn('pm-fix pm-more', [h('span', { class: 'pm-box' }, ic(PLUS)), h('span', { class: 'pm-fix-t' }, h('b', {}, 'Something else'))], choose)),
    got.cannot.length && got.items.length ? h('p', { class: 'note' }, `${got.cannot[0].title} takes a full lesson to tell.`) : '', picked.length ? h('p', { class: 'note pm-only' }, picked.length === 1 ? 'Only this is measured, so the answer comes fast.' : `Only these ${picked.length} are measured, so the answer comes fast.`) : '');
  }
  function drawPhone() {
    const its = chosen(); phone.hidden = !its.length; start.disabled = !its.length; start.textContent = its.length ? 'Start' : 'Choose something first'; if (!its.length) return;
    const A = angleFor(its, view), v = A.view, cam = (cams[v] ||= camView(v, { left: () => left, ink: '#F2EDE3' })); for (const [k, c] of Object.entries(cams)) if (k !== v) c.stop();
    const seg = h('div', { class: 'seg pm-seg', role: 'group', 'aria-label': 'Where the phone stands' }, [['dtl', 'Behind your hands'], ['fo', 'In front of you']].map(([k, w]) => h('button', { type: 'button', 'aria-pressed': String(v === k), onclick: () => { if (v === k) return; view = k; play('tap'); haptic('select'); drawPhone(); drawFixes(); } }, w)));
    phone.replaceChildren(h('div', { class: 'pm-see' }, cam.el), h('div', { class: 'pm-ph-t' }, h('h2', { id: 'pm-ph' }, v === 'dtl' ? 'Phone behind your hands' : 'Phone in front of you'), h('p', {}, A.now.length ? A.why : 'Nothing you picked shows from here.'), h('p', { class: 'pm-how' }, v === 'dtl' ? 'Hip high, four steps back, pointing at the target.' : 'Hip high, four steps away, pointing at your belt.')), seg,
      A.later.length && A.now.length ? h('p', { class: 'pm-later' }, `${A.later.map((it) => it.name).join(' and ')}: after this, from ${SIDES[A.later[0].views[0]]}.`) : ''); cam.start(); start.disabled = !A.now.length;
  }
  const draw = () => { drawFixes(); drawPhone(); };
  function choose() {
    play('open'); const sh = openSheet({ title: 'Work on', label: 'What to work on' }); sh.el.classList.add('pm-sheet'); const paint = () => sh.body.replaceChildren(h('p', { class: 'note' }, `Up to ${MAX}. The first one leads.`), ...PICKS.map(([name, set]) => h('section', {}, h('h3', {}, name), rows(set.map((id) => { const it = more(id), i = picked.indexOf(id); return h('button', { type: 'button', class: 'rw pm-pick', 'aria-pressed': String(i >= 0), onclick: () => { flip(id); paint(); } }, h('span', { class: 'rw-n' }, h('b', {}, it.name), h('small', {}, `Phone ${SIDES[it.views[0]]}`)), h('span', { class: 'pm-box' }, i >= 0 ? h('b', { class: 'num' }, String(i + 1)) : '')); })))), btn('btn primary large', 'Done', () => { play('tap'); sh.close(); })); paint();
  }
  function begin() {
    const A = angleFor(chosen(), view); if (!A.now.length) return; wakeVoice(); play('tap'); haptic('medium'); keep({ picks: picked }); save();
    go('coach', { items: A.now, later: A.later, view: A.view });
  }
  const main = h('main', { class: 'page pm' }, h('header', { class: 'pm-hd' }, h('h1', {}, 'Practice'), h('p', {}, 'Hit balls. Hear after each one if it was in.')), h('div', { class: 'pm-a' }, list), h('div', { class: 'pm-b' }, phone,
    rows(pickRow('Club', { get: () => state.club, options: clubs.map(([v, l]) => [v, l]), set: (v) => { state.club = v; save(); } }), monitorRow({ sub: 'Ball numbers beside every swing' })),
    rows(pickRow('Voice', { get: () => B.voice, options: [['all', 'After every ball'], ['miss', 'Only when it is out'], ['off', 'Off']], set: (v) => keep({ voice: v }) }), flipRow('Feel it first', { get: () => B.feel, set: (v) => keep({ feel: v }), sub: 'Two slow swings with a tone that climbs when you leave the right place' }), flipRow('Call it first', { get: () => B.call, set: (v) => keep({ call: v }), sub: 'Say in or out before you are told. It trains your feel.' }))),
  h('div', { class: 'pm-bar' }, start)); draw();
  return { els: [topBar(null, null, { back: { name: 'Home', go: back } }), main], dispose() { for (const c of Object.values(cams)) c.dispose(); } };
}

// ------------------------------------------------------------------------------------------------ live
const SAMPLE = { dtl: { start: 1.1, hit: 1.833, exact: true, sample: true }, fo: { start: 0.933, hit: 1.8, exact: true, sample: true } }; // the swing the app ships with, as the swing finder hears it

/** @param o { state, go, plan: { items, later, view } } @returns { els, dispose } */
export function coachScreen({ state, go, plan }) {
  const { items, view } = plan, left = state.hand === 'left', heightM = state.heightCm / 100, B = book(), S = createSession({ items, view, best: B.cues }), pics = new Map(), mon = monitor();
  let phase = 'camera', rec = null, gone = false, busy = null, queue = [], last = null, said = 0, why = null, whySince = 0, okSince = 0, feel = null, tone = null, reps = 0, tries = 0, ask = null, hand = null, cam = null, frac = 0, slow = 0;
  const q = () => S.lead, tell = (t, kind = 'say') => { if (B.voice === 'off' || (B.voice === 'miss' && kind === 'in')) return; speak(t); };

  // ---- the panel under the picture
  const big = h('b', { class: 'co-big' }), num = h('span', { class: 'co-num num' }), sub = h('span', { class: 'co-sub' }), bar = h('i', { class: 'co-prog', 'aria-hidden': 'true' }), slab = h('div', { class: 'co-slab', role: 'status', 'aria-live': B.voice === 'off' ? 'polite' : 'off' }, h('div', { class: 'co-row' }, big, num), sub, bar), acts = h('div', { class: 'co-acts', hidden: true });
  const cue = h('p', { class: 'co-cue' }), lanesEl = h('div', { class: 'co-lanes' }), numbers = h('button', { type: 'button', class: 'co-mon', hidden: true, onclick: () => { rec?.hold(true); openMonitor().done.then(() => rec?.hold(false)); } }), count = h('span', { class: 'co-n' });
  const end = btn('co-b', 'Finish', () => finish()), slowly = btn('co-b', 'Slow swing', () => { play('tap'); if (phase === 'feel') toHit(); else toFeel(true); }), foot = h('div', { class: 'co-foot' }, end, count, slowly), el = h('div', { class: 'co' }, slab, acts, cue, lanesEl, numbers, foot);
  const lanes = S.list.map((l) => {
    const lv = levelBar({ start: l.it.base }), val = h('span', { class: 'ln-v num' }), pips = h('span', { class: 'ln-p', 'aria-hidden': 'true' }), row = h('button', { type: 'button', class: 'ln', onclick: () => { if (phase !== 'hit' || S.list.length < 2) return; play('tap'); haptic('select'); S.lead = l.it.id; draw(); } }, h('span', { class: 'ln-t' }, h('b', {}, l.it.name), pips, val), lv.el);
    return { l, lv, row, draw(fresh) {
      const d = l.hist.filter((e) => isNum(e.v)), e = d[d.length - 1], r = e ? read(l.it, e.v) : null; row.classList.toggle('lead', q() === l && !l.locked); row.classList.toggle('is-locked', l.locked); val.textContent = r ? T(r.n) : T(S.target(l).words.replace(/ toward the .*$| the top$/, '')); val.classList.toggle('aim', !r);
      pips.replaceChildren(...(l.locked ? [check()] : Array.from({ length: RUN }, (_, i) => h('i', { class: i < l.run ? 'on' : '' })))); lv.show(S.target(l), d); row.classList.toggle('fresh', !!fresh && !!e); row.setAttribute('aria-label', T(`${l.it.name}. ${l.locked ? 'Locked in' : `${l.run} of ${RUN} in a row. Target ${S.target(l).words}`}${r ? `. Last ball ${r.n} ${r.side}` : ''}`));
    } };
  }); lanesEl.append(...lanes.map((l) => l.row));
  const picBox = h('button', { type: 'button', class: 'co-pic', hidden: true, 'aria-label': 'The last ball, larger', onclick: () => showPic() }), askBox = h('div', { class: 'co-ask', hidden: true, role: 'group', 'aria-label': 'How did it feel?' });
  // the answer over the whole picture for two seconds: it can be read from the ball
  const shout = h('div', { class: 'co-shout', 'aria-hidden': 'true' }), call = (state, a, b) => { shout.dataset.s = state; shout.replaceChildren(h('b', { style: { '--n': Math.max(3, a.length) } }, a), b ? h('span', { class: 'num' }, b) : ''); shout.classList.remove('on'); void shout.offsetWidth; shout.classList.add('on'); }; shout.addEventListener('animationend', (e) => { if (e.target === shout) shout.classList.remove('on'); });
  // without a camera the last video stands where the live picture would: still while it is checked, then at half speed
  const reel = h('video', { class: 'co-reel', muted: true, playsinline: true, loop: true, preload: 'auto', hidden: true, 'aria-hidden': 'true' }); reel.muted = true;
  const corner = btn('rec-b co-voice', ic(B.voice === 'off' ? MUTE : VOICE), () => { keep({ voice: B.voice === 'off' ? 'all' : 'off' }); if (B.voice === 'off') hush(); else wakeVoice(); play('tap'); haptic('select'); corner.replaceChildren(ic(B.voice === 'off' ? MUTE : VOICE)); corner.setAttribute('aria-label', B.voice === 'off' ? 'Turn the voice on' : 'Turn the voice off'); }, { 'aria-label': B.voice === 'off' ? 'Turn the voice on' : 'Turn the voice off' });
  const turnCam = btn('rec-b co-turn', ic(TURN), () => { play('tap'); haptic('select'); rec?.flip(); }, { 'aria-label': 'Switch camera' });

  const put = (state, a, b = '', c = '') => { slab.dataset.s = state; if (big.textContent !== a) big.textContent = a; if (num.textContent !== b) num.textContent = b; if (sub.textContent !== c) sub.textContent = c; slab.classList.toggle('long', a.length > 9); };
  function draw(fresh = false) {
    for (const l of lanes) l.draw(fresh); const L = q(); if (rec) rec.root.dataset.co = phase; cue.replaceChildren(S.done() ? 'Keep it there' : S.cue()); cue.hidden = phase === 'place' || phase === 'camera'; el.dataset.p = phase; slowly.hidden = phase === 'place' || !L.it.feel || cam?.state === 'none' || S.done(); slowly.textContent = phase === 'feel' ? 'Skip' : 'Slow swing'; end.textContent = S.balls.length ? 'Finish' : 'Stop';
    count.textContent = S.balls.length ? `${S.balls.length} ${S.balls.length === 1 ? 'ball' : 'balls'}` : ''; drawMon();
  }
  function drawMon() {
    const st = mon.state, on = st.step !== 'none', b = S.balls[S.balls.length - 1], shot = queue[0]?.shot || busy?.shot || b?.shot || null; numbers.hidden = !on; if (!on) return;
    numbers.replaceChildren(...(shot ? [shotLine(shot, 3)] : [h('span', { class: 'rec-mon-now' }, nowWords(st))])); numbers.classList.toggle('off', !monitorLive()); numbers.setAttribute('aria-label', 'Launch monitor');
  }
  function idle() { const L = q(), g = S.target(); if (S.done()) return put('in', 'All in', '', 'Finish, or keep hitting to make sure it stays.'); put('ready', S.balls.length ? 'Next ball' : 'Just swing', '', T(`${L.it.name}: ${g.words}`)); }

  // ---- the phases: the phone is put right, a slow rehearsal, then balls
  function toPlace() { phase = 'place'; rec?.aim(null); why = null; okSince = 0; put('place', 'Step into the picture', '', 'I check where the phone stands.'); acts.hidden = false; acts.replaceChildren(btn('co-a', 'It stands right', () => { play('tap'); placed(); })); draw(); rec?.ghost(true); tell(view === 'dtl' ? 'Put the phone behind your hands, and step into the picture.' : 'Put the phone in front of you, and step into the picture.'); }
  function placed(sure = false) { if (phase !== 'place') return; rec?.ghost(false); if (sure) { play('cup'); haptic('success'); } if (B.feel && q().it.feel && slow <= 3 && (rec?.ready() ?? false)) toFeel(); else toHit(sure ? 'That is the spot.' : ''); }
  function toFeel(again = false) {
    const it = q().it; if (!it.feel) return; phase = 'feel'; reps = tries = 0; feel = null; acts.hidden = true; tone ||= B.voice === 'off' ? null : guide(); put('feel', 'Feel it first', '', 'Two slow swings, no ball. The tone climbs when you leave the right place.'); draw(); for (const l of lanes) if (l.l === q()) l.lv.live(null, it.feel, 0);
    tell(`${again ? '' : 'That is the spot. '}Two slow swings without a ball. ${S.cue()}.`);
  }
  function toHit(first = '') { tone?.stop(); tone = null; feel = null; phase = 'hit'; acts.hidden = true; idle(); draw(); const L = q(); if (first !== null) tell(`${first} ${S.balls.length ? '' : `${L.it.name}. `}${S.cue()}. Hit when you are ready.`.trim()); }

  function body(t, f, w, h2) {
    if (gone) return; const now = performance.now();
    if (phase === 'place') {
      const r = stand(f, { view, w, h: h2 }); if (r.from) rec?.aim(f); if (r.ok) { okSince ||= now; why = null; put('good', 'Good', '', 'Hold it there.'); if (now - okSince > 900) placed(true); return; }
      okSince = 0; if (r.why !== why) { why = r.why; whySince = now; } if (now - whySince < 600) return; const [a, b] = FIX_IT[r.why](view); put('place', a, '', b); if (now - whySince > 1800 && now - said > 6500) { said = now; tell(a); }
    } else if (phase === 'feel') {
      const it = q().it, lane = lanes.find((l) => l.l === q()); feel ||= createFeel({ spec: it.feel, left, heightM, w, h: h2 }); const r = feel.feed(t, f); lane.lv.live(r.v, it.feel, r.dev); tone?.set(r.at === 'move' && !r.quiet ? r.dev : null); slab.style.setProperty('--dev', r.dev.toFixed(2)); if (r.at === 'move' && slab.dataset.s !== 'feel') put('feel', 'Nice and slow', '', S.cue());
      if (r.ended) { tries++; tone?.set(null); if (r.ended.good) { reps++; play('check'); haptic('success'); } else { play('soft'); haptic('warning'); } if (reps >= 2 || tries >= 5) return toHit(reps >= 2 ? 'That is it. Now with a ball.' : 'Take that feeling to the ball.'); put(r.ended.good ? 'good' : 'out', r.ended.good ? 'That’s it' : 'Too far', r.ended.good ? '' : N(`${r.ended.worst.toFixed(1)} in`), r.ended.good ? 'One more, just as slow.' : 'Again, slower. Stop where the tone starts to climb.'); tell(r.ended.good ? 'That is it. One more.' : 'Too far. Again, slower.'); }
    } else if (ask) { const g = raised(f); hand = g && hand?.g === g ? { g, n: hand.n + 1 } : g ? { g, n: 1 } : null; if (hand?.n >= 3) answer(hand.g === 'right'); }
    // between balls: has the golfer moved along the mat
    else if (f && stand(f, { view, w, h: h2 }).ok) rec?.aim(f);
  }

  // ---- a ball
  function heard() { shout.classList.remove('on'); if (phase === 'place') { rec?.ghost(false); acts.hidden = true; } if (phase !== 'hit') { phase = 'hit'; tone?.stop(); tone = null; } hush(); picBox.hidden = true; put('check', 'Got it', '', ''); draw(); }
  function clip(c) {
    if (gone) return; if (phase !== 'hit') { phase = 'hit'; acts.hidden = cam?.state !== 'none'; draw(); }
    if (cam?.state === 'none' && c.url) { rec.ghost(false); reel.hidden = false; reel.src = `${c.url}#t=${Math.max(0.01, c.swing?.start || 0)}`; }
    c.felt = null; queue.push(c); if (B.call) c.call = new Promise((res) => { ask = { c, res }; }); if (B.call && !busy) openAsk(); while (queue.length > 3) queue.splice(1, 1); if (busy) put('check', 'Checking', '', waiting()); work();
  }
  function openAsk() { if (!ask) return; const my = ask; hand = null; askBox.hidden = false; askBox.replaceChildren(h('p', {}, 'How did it feel?'), h('div', {}, btn('co-in', 'In', () => answer(true)), btn('co-out', 'Out', () => answer(false))), h('small', {}, cam?.state === 'none' ? 'Say it before you see it.' : 'Or put a hand up: right for in, left for out.')); setTimeout(() => { if (ask === my && !gone) tell('In or out?'); }, 500); setTimeout(() => { if (ask === my) answer(null); }, 9000); }
  function answer(v) { if (!ask) return; const { c, res } = ask; ask = null; hand = null; c.felt = v; askBox.hidden = true; if (v != null) { play('tap'); haptic('medium'); } res(v); }
  const waiting = () => (queue.length ? `${queue.length} more ${queue.length === 1 ? 'ball' : 'balls'} waiting` : '');
  async function work() {
    if (busy || gone) return; const c = (busy = queue.shift()); if (!c) return; if (ask?.c === c && askBox.hidden) openAsk(); frac = 0; put('check', 'Checking', '', waiting()); el.style.setProperty('--f', '0'); const t0 = performance.now(), ctl = (busy.ctl = new AbortController()); let got;
    try { got = await (window.__lpCheck || checkSwing)(c.blob, { view, hand: state.hand, heightM, club: state.club, items, at: c.swing, exact: !!c.swing?.exact, signal: ctl.signal, onProgress: (f) => { frac = Math.max(frac, f); el.style.setProperty('--f', frac.toFixed(3)); }, onStage: (t) => { if (sub.textContent === '' || /^(Look|Check)/.test(sub.textContent)) sub.textContent = t === 'Checking' ? '' : t; } }); } catch (e) { if (gone || e?.name === 'AbortError') return; console.warn('practice check', e); got = { vals: {}, pics: {}, why: 'error' }; }
    if (gone) return; if (c.call) await c.call; if (gone) return; busy = null; c.took = (performance.now() - t0) / 1000; result(c, got); if (queue.length) setTimeout(work, still() ? 0 : 1400);
  }
  function result(c, got) {
    if (!reel.hidden) { reel.playbackRate = 0.5; reel.play().catch(() => {}); }
    if (got.why) { put('none', got.why === 'swing' ? 'No swing seen' : 'Not checked', '', got.why === 'swing' ? 'This one does not count.' : 'That video could not be read.'); if (!got.still) tell('I did not catch that one. It does not count.'); draw(); return; }
    const r = S.take({ vals: got.vals, felt: c.felt, shot: c.shot, at: c.at, meta: { key: c.key } }), n = r.ball.n, me = r.rows.find((x) => x.lead), it = items.find((x) => x.id === r.ball.lead), v = me.v == null ? null : read(it, me.v); c.n = n; last = { c, r, it }; pics.set(n, { got: got.pics, c });
    const ev = r.events.map((e) => e.kind), won = ev.includes('locked') || ev.includes('all') || ev.includes('step'); put(me.state, r.short, v ? N(v.n) : '', me.state === 'none' ? 'Keep your whole body in the picture.' : [v?.side, r.ball.felt == null ? null : (me.state === 'in') === r.ball.felt ? 'You felt it right' : 'Not how it felt'].filter(Boolean).join('. '));
    call(me.state, r.short, v ? N(v.n) : ''); if (!still()) { slab.classList.remove('pop'); void slab.offsetWidth; slab.classList.add('pop'); } if (won) { play(ev.includes('all') ? 'levelup' : 'unlock'); haptic('success'); } else if (me.state === 'in') { play('cup'); haptic('success'); } else if (me.state !== 'none') { play('soft'); haptic('light'); } setTimeout(() => { if (!gone) tell(r.say, me.state === 'in' && !won ? 'in' : 'say'); }, won ? 700 : 380);
    const p = got.pics[r.ball.lead] || Object.values(got.pics).find(Boolean); picBox.hidden = !p; if (p) { picBox.replaceChildren(p); p.className = ''; picBox.classList.remove('up'); void picBox.offsetWidth; picBox.classList.add('up'); } draw(true);
  }
  function showPic() {
    if (!last) return; play('open'); rec?.hold(true); const { c, r, it } = last, sh = openSheet({ title: `Ball ${r.ball.n}`, onClose: () => rec?.hold(false) }), v = h('video', { class: 'co-vid', src: c.url, muted: true, playsinline: true, loop: true, controls: false }); v.muted = true; v.playbackRate = 0.5; sh.el.classList.add('pm-sheet'); const p = pics.get(r.ball.n)?.got[it.id];
    sh.body.append(h('div', { class: 'co-two' }, p ? h('span', { class: 'co-still' }, copy(p)) : '', v), h('p', { class: 'note' }, p ? 'Dashed: where you started. Orange: at the moment that counts.' : 'At half speed.')); v.play().catch(() => {});
  }
  const copy = (p) => { const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; c.getContext('2d').drawImage(p, 0, 0); return c; };

  // ---- without a camera in the page (the preview inside Claude): the phone's own camera, a video, or the sample
  function noCamera(o) {
    cam = { state: 'none', ...o }; phase = 'hit'; const pick = h('input', { type: 'file', accept: 'video/*,.mov,.mp4,.m4v', hidden: true, onchange: () => { const f = pick.files[0]; pick.value = ''; if (f) o.add(f); } });
    const sample = async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await fetch(`demo/sample-${view}.mp4`); await o.add(new File([await r.blob()], 'sample.mp4', { type: 'video/mp4' }), SAMPLE[view]); } catch { put('none', 'Not opened', '', 'The sample could not be opened.'); } setTimeout(() => { b.disabled = false; }, 600); };
    acts.hidden = false; acts.replaceChildren(o.film ? btn('co-a go', 'Film a swing', () => { play('tap'); o.film(); }) : '', btn('co-a' + (o.film ? '' : ' go'), 'Choose a video', () => { play('tap'); pick.click(); }), btn('co-a', 'Use the sample', sample), pick, o.denied || o.preview ? '' : btn('co-a', 'Try the camera again', () => o.again())); put('ready', o.denied ? 'No camera' : 'One swing at a time', '', o.denied ? 'Allow the camera in Settings, Lowpoint, then come back.' : o.preview ? 'The live camera works in the iPhone app. Here, every video you add is one ball.' : o.title); draw(); phase = 'hit';
  }
  function finish() {
    play('tap'); if (!S.balls.length) return go('practice', { again: true }); hush(); const sum = S.sum(); if (!last?.c.swing?.sample || S.balls.some((b) => !pics.get(b.n)?.c.swing?.sample)) { addSession(sum, { view, club: state.club }); }
    go('coached', { sum, plan, pics, balls: S.balls, reward: S.balls.filter((b) => !pics.get(b.n)?.c.swing?.sample).length });
  }

  const coach = { view, el, over: [reel, turnCam, picBox, askBox, shout], corner, close: finish, wants: () => phase !== 'feel', heard, clip, body,
    shot: (c, g) => { if (c.n) S.shot(c.n, g); drawMon(); }, tick: null, line: () => (phase === 'place' ? 'Placing the phone' : phase === 'feel' ? 'Slow swings, no ball' : busy ? `Checking ball ${S.balls.length + 1}` : 'Ready, just swing'),
    // the body is looked at while something listens for it, never while a ball is being checked: both use the same model
    eyes: (moving, cost) => { if (busy) return 0; if (cost > 0.75) slow++; if (slow > 3 && (phase === 'place' || phase === 'feel')) { setTimeout(() => (phase === 'place' ? placed() : toHit('')), 0); return 0; } return phase === 'place' ? Math.max(0.2, cost * 1.2) : phase === 'feel' ? Math.max(0.06, cost * 1.15) : ask ? 0.2 : moving || cost > 0.4 ? 0 : 2.5; },
    camera(st, more) { if (gone) return; if (st === 'none') return noCamera(more); if (cam?.state === 'live') return; cam = { state: 'live' }; if (phase === 'camera' || !S.balls.length) toPlace(); } };
  put('ready', 'Opening the camera', '', ''); rec = recordScreen({ go, onAnalyse: () => {}, onImport: () => {}, left: () => left, coach }); draw(); const off = mon.on(() => { if (!gone) drawMon(); });
  if (/[?&]debug\b/.test(location.search)) window.__coach = { S, coach, get phase() { return phase; }, get busy() { return !!busy; }, get last() { return last; } }; // test hook
  return { els: rec.els, dispose() { gone = true; busy?.ctl?.abort(); off(); tone?.stop(); hush(); if (ask) { ask.res(null); ask = null; } rec.dispose(); } };
}

// ------------------------------------------------------------------------------------------------ what it came to
/** the balls of one fix, left to right, against its target */
function runChart(f, it) {
  const W = 320, H = 92, vs = f.hist.filter((e) => isNum(e.v)), span = f.goal.hi - f.goal.lo, lo = Math.min(f.goal.lo - span * 0.2, ...vs.map((e) => e.v)), hi = Math.max(f.goal.hi + span * 0.2, ...vs.map((e) => e.v)), n = Math.max(6, f.hist.length), x = (i) => 10 + ((W - 20) * (i + 0.5)) / n, y = (v) => 8 + (H - 16) * (1 - (v - lo) / (hi - lo));
  return s('svg', { class: 'ps-run', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': T(`${f.in} of ${f.seen} balls in, target ${f.words}`) }, s('rect', { class: 'ps-goal', x: 0, width: W, y: y(f.goal.hi), height: Math.max(2, y(f.goal.lo) - y(f.goal.hi)), rx: 9 }), f.hist.map((e, i) => (isNum(e.v) ? s('circle', { class: e.v >= f.goal.lo && e.v <= f.goal.hi ? 'in' : 'out', cx: x(i), cy: y(e.v), r: Math.min(6.5, (W / n) * 0.36), style: `--i:${i}` }) : null)));
}
const bigWords = (sum) => { const f = sum.fixes, all = f.every((x) => x.locked), s1 = f.reduce((a, x) => a + x.in, 0) / Math.max(1, f.reduce((a, x) => a + x.seen, 0)), closer = f.some((x) => x.k >= 2 && x.closer > 0.4 * (x.goal.hi - x.goal.lo) * 0.25); return sum.n < 4 ? 'A short one' : all ? 'All of it in' : f.some((x) => x.locked) ? 'One locked in' : s1 >= 0.6 ? 'It’s going in' : closer ? 'Getting closer' : 'Not there yet'; };

/** @param o { state, topBar, go, got: { sum, plan, pics, balls, reward }, analyse(blob, view, shot) } */
export function coachedScreen({ topBar, go, got, analyse }) {
  const { sum, plan, pics } = got, it = (id) => plan.items.find((x) => x.id === id), next = whatNext(sum, { later: plan.later, items: plan.items }), ends = [];
  const card = (f) => {
    const q = it(f.id), a = pics.get(1)?.got[f.id] && f.hist.length > 1 ? 1 : null, b = f.best, two = b && a && a !== b ? [[a, 'First'], [b, 'Best']] : b && pics.get(b)?.got[f.id] ? [[b, f.seen > 1 ? 'Best' : 'Your ball']] : [], r = (v) => T(read(q, v).n), was = read(q, f.first ?? 0), now = read(q, f.last ?? 0);
    return h('section', { class: 'ps-fix' }, h('div', { class: 'ps-hd' }, h('h2', {}, f.name), h('span', { class: 'ps-of num' }, f.locked ? h('i', { class: 'ps-lock' }, check()) : null, h('b', {}, String(f.in)), ` of ${f.seen}`, ' in')), f.seen > 2 ? runChart(f, q) : null,
      h('p', { class: 'ps-say' }, !f.seen ? 'The phone could not see this one.' : f.k >= 2 && was.side !== now.side && was.side && now.side ? T(`From ${was.n} ${was.side} to ${now.n} ${now.side}. `) : f.k >= 2 ? T(`From ${r(f.first)} to ${r(f.last)}${now.side ? ` ${now.side}` : ''}. `) : '', f.seen ? T(`Target ${f.words}.`) : ''),
      two.length ? h('div', { class: 'ps-pics' }, two.map(([n, w]) => { const p = pics.get(n)?.got[f.id]; if (!p) return null; const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; c.getContext('2d').drawImage(p, 0, 0); return h('figure', {}, c, h('figcaption', {}, w, h('span', { class: 'num' }, r(f.hist[n - 1]?.v)))); })) : null,
      f.cue ? h('p', { class: 'ps-cue' }, 'What worked: ', quote(f.cue.cue), T(` ${f.cue.in} of ${f.cue.of} balls in.`)) : null);
  };
  const D = sum.ball, m = units() === 'cm', dist = (v) => (m ? `${Math.round(v)} m` : `${Math.round(v * 1.0936)} yd`), speed = (v) => `${Math.round(v * 2.2369)} mph`, ball = D ? h('section', { class: 'ps-ball' }, h('h2', {}, 'What the ball did'), h('div', { class: 'ps-vs' }, [['In', D.in, D.nIn], ['Out', D.out, D.nOut]].map(([w, v, n]) => h('div', {}, h('span', {}, `${w}, ${n} balls`), h('b', { class: 'num' }, D.k === 'carry' ? dist(v) : D.k === 'side' ? `${v.toFixed(1)}°` : speed(v))))), h('p', {}, `${D.k === 'carry' ? 'Carry' : D.k === 'side' ? 'How far off line it started' : 'Ball speed'} with “${D.name}” in and out.`)) : null;
  const act = { side: () => go('practice', { round: plan.later.map((x) => x.id), view: next.view }), again: () => go('practice', { again: true }), slow: () => go('practice', { again: true }), lesson: () => { const best = pics.get(sum.fixes[0].best || got.balls.length)?.c; if (best && !best.swing?.sample) analyse(best.blob, plan.view, best.shot); else go('record'); } }[next.do];
  const main = h('main', { class: 'page ps' }, h('header', { class: 'ps-top' }, h('h1', {}, bigWords(sum)), h('p', {}, `${sum.n} ${sum.n === 1 ? 'ball' : 'balls'} from ${SIDES[plan.view]}`)), h('div', { class: 'ps-cards' }, sum.fixes.map(card), ball,
    sum.feel ? h('section', { class: 'ps-feel' }, h('b', { class: 'num' }, `${sum.feel.right} of ${sum.feel.of}`), h('p', {}, sum.feel.right / sum.feel.of >= 0.7 ? 'calls right. You feel what you do, so you can fix it on the course.' : 'calls right. What you feel is not what you do yet. That is worth training.')) : null),
  h('section', { class: 'ps-next' }, h('h2', {}, next.title), h('p', {}, next.text), h('div', {}, btn('btn primary large', { side: 'Next round', again: 'Go again', slow: 'Go again', lesson: 'Get the lesson' }[next.do], () => { play('tap'); act(); }), btn('btn large', 'Done', () => { play('tap'); go('home'); }))));
  const t = got.reward >= 5 && !got.paid ? setTimeout(() => { got.paid = true; celebrate(rewardPractice(got.reward), { title: 'Practice done' }); }, 900) : 0; ends.push(() => clearTimeout(t));
  return { els: [topBar(null, null, { back: { name: 'Home', go: () => go('home') } }), main], dispose: () => ends.forEach((f) => f()) };
}
