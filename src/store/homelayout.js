// What stands on Home and where: a grid of four columns that goes down as far as it needs to, as the iPhone's own Home Screen. Anything may stand
// anywhere, with room left open round it; what is dropped on something else makes that move over. Only sums here, no page: homegrid.js draws it.

export const COLS = 4;
const KEY = 'tourline:home', V = 2;

/** What can stand there. sizes: 'columns x rows', the first is the one it comes in. group 'icon': one of the small ones with its name under it. */
export const KINDS = {
  greet: { name: 'Greeting', about: 'Says hello by the time of day, with your name.', sizes: ['4x2', '4x1'] },
  score: { name: 'Swing score', about: 'Your score and the line of your last swings.', sizes: ['4x3', '4x2', '2x2'] },
  swing: { name: 'Swing', about: 'Analyse a swing.', sizes: ['4x2', '2x2'] },
  train: { name: 'Practice', about: 'Hit balls and hear after each one if it was in.', sizes: ['4x2', '2x2'] },
  putt: { name: 'Putt', about: 'Analyse a putt.', sizes: ['2x2', '4x2'] },
  self: { name: 'Self analysis', about: 'Draw on a video, measure it, compare two.', sizes: ['2x2', '4x2'] },
  next: { name: 'Work on this next', about: 'The first thing to fix, and the drill for it.', sizes: ['4x5', '4x2'] },
  swings: { name: 'Your last swings', about: 'The videos you filmed last.', sizes: ['4x4', '2x2'] },
  practice: { name: 'Your plan', about: 'Today in your two-week plan, to tick off.', sizes: ['4x2', '2x2'] },
  film: { name: 'Film', about: 'Straight to the camera.', sizes: ['2x2', '4x2'] },
  streak: { name: 'Streak', about: 'How many days in a row you have practised.', sizes: ['2x2'] },
  level: { name: 'Level', about: 'Your level and how far it is to the next.', sizes: ['2x2', '4x2'] },
  number: { name: 'Your numbers', about: 'Any number from your analyses, and how it changes from swing to swing.', sizes: ['2x2', '4x2'] },
  'i-swing': { name: 'Swing', group: 'icon', sizes: ['1x1'] },
  'i-train': { name: 'Practice', group: 'icon', sizes: ['1x1'] },
  'i-putt': { name: 'Putt', group: 'icon', sizes: ['1x1'] },
  'i-film': { name: 'Film', group: 'icon', sizes: ['1x1'] },
  'i-draw': { name: 'Draw', group: 'icon', sizes: ['1x1'] },
  'i-library': { name: 'Library', group: 'icon', sizes: ['1x1'] },
  'i-lessons': { name: 'Lessons', group: 'icon', sizes: ['1x1'] },
};
export const dims = (size) => size.split('x').map(Number);

const it = (id, t, x, y, s = KINDS[t].sizes[0]) => { const [w, h] = dims(s); return { id, t, s, x, y, w, h }; };
/** Home as it comes */
export const standard = () => [it('greet', 'greet', 0, 0), it('score', 'score', 0, 2), it('swing', 'swing', 0, 5), it('train', 'train', 0, 7), it('putt', 'putt', 0, 9), it('self', 'self', 2, 9), it('next', 'next', 0, 11), it('swings', 'swings', 0, 16)];

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const bottom = (items) => items.reduce((m, o) => Math.max(m, o.y + o.h), 0);
const byPlace = (a, b) => a.y - b.y || a.x - b.x;
const free = (items, me) => me.x >= 0 && me.y >= 0 && me.x + me.w <= COLS && !items.some((o) => o.id !== me.id && hit(me, o));
/** two columns wide stands left or right, a whole row is a whole row, one column stands anywhere */
const column = (fx, w) => (w >= COLS ? 0 : w === 2 ? (fx < 1 ? 0 : 2) : Math.max(0, Math.min(COLS - w, Math.round(fx))));
/** rows that hold nothing but `me` go when it goes */
const closed = (others, me) => (others.some((o) => o.y < me.y + me.h && o.y + o.h > me.y) ? others : others.map((o) => (o.y >= me.y + me.h ? { ...o, y: o.y - me.h } : o)));
/** everything that `me` stands on moves down, with its row and all that is under it */
function push(others, me) {
  let list = others;
  for (let n = 0; n < 60; n++) {
    const under = list.filter((o) => hit(me, o)); if (!under.length) break;
    const y = Math.min(...under.map((o) => o.y)), d = me.y + me.h - y; list = list.map((o) => (o.y >= y ? { ...o, y: o.y + d } : o));
  }
  return [...list, me].sort(byPlace);
}
/** the rows between two rows of things: nowhere there does one stand half above and half below */
const seams = (items) => { const out = []; for (let t = 0, end = bottom(items); t <= end; t++) if (!items.some((o) => o.y < t && t < o.y + o.h)) out.push(t); return out; };
const nearest = (list, v) => list.reduce((b, t) => (Math.abs(t - v) < Math.abs(b - v) ? t : b), list[0] ?? 0);

/**
 * `id` is let go of (or held) with its corner at column fx, row fy, both with fractions. Always reckoned from where everything stood when it was picked
 * up, so what moved over goes back when the finger moves on. Three cases, as on the iPhone: the place is open, it stands there; it is over one of its
 * own size, those between the two move along by one (whole rows do not, they go in between); otherwise the rows open up for it.
 */
export function place(items, id, fx, fy) {
  const was = items.find((o) => o.id === id); if (!was) return items;
  const others = items.filter((o) => o.id !== id), x = column(fx, was.w), y = Math.max(0, Math.min(bottom(others) + 1, Math.round(fy))), me = { ...was, x, y };
  if (free(others, me)) return [...others, me].sort(byPlace);
  const lap = (o) => Math.max(0, Math.min(me.x + me.w, o.x + o.w) - Math.max(me.x, o.x)) * Math.max(0, Math.min(me.y + me.h, o.y + o.h) - Math.max(me.y, o.y));
  const on = others.filter((o) => o.w === was.w && o.h === was.h).sort((a, b) => lap(b) - lap(a))[0];
  if (on && was.w < COLS && lap(on) * 2 >= was.w * was.h) {
    const seq = [...others.filter((o) => o.w === was.w && o.h === was.h), was].sort(byPlace), spots = seq.map((o) => [o.x, o.y]), a = seq.indexOf(was), b = seq.indexOf(on);
    seq.splice(a, 1); seq.splice(b, 0, was); const at = new Map(seq.map((o, i) => [o.id, spots[i]]));
    return items.map((o) => (at.has(o.id) ? { ...o, x: at.get(o.id)[0], y: at.get(o.id)[1] } : o)).sort(byPlace);
  }
  const base = closed(others, was), t = nearest(seams(base), fy); return push(base, { ...was, x, y: t });
}

/** Another size, from the same corner. What it no longer needs closes up again. */
export function resize(items, id, size) {
  const was = items.find((o) => o.id === id), [w, h] = dims(size); if (!was || was.s === size) return items;
  const me = { ...was, s: size, w, h, x: Math.min(was.x, COLS - w) }; let others = items.filter((o) => o.id !== id);
  if (h < was.h) { const gone = { ...was, y: was.y + h, h: was.h - h }; others = closed(others, gone); }
  return push(others, me);
}

/** Off Home. The rows it had to itself close. */
export const remove = (items, id) => { const was = items.find((o) => o.id === id); return was ? closed(items.filter((o) => o.id !== id), was) : items; };

/** Another number in the same place. m: which one (store/measures.js) */
export const swap = (items, id, m) => items.map((o) => (o.id === id ? { ...o, m } : o));

/** One more: in the first open place among the rows on the screen (from `row`, `seen` of them), else the rows open up for it there. */
export function add(items, t, size, row = 0, seen = 8, m = null) {
  const [w, h] = dims(size); let n = 1; while (items.some((o) => o.id === `${t}-${n}`)) n++; const me = { id: `${t}-${n}`, t, s: size, w, h, x: 0, y: 0, ...(m ? { m } : {}) };
  for (let y = row; y + h <= row + seen; y++) for (let x = 0; x + w <= COLS; x += w === 1 ? 1 : 2) { const m = { ...me, x, y }; if (free(items, m) && y < bottom(items)) return { items: [...items, m].sort(byPlace), id: me.id }; }
  return { items: push(items, { ...me, y: nearest(seams(items), row) }), id: me.id };
}

/**
 * On a phone on its side the same Home stands in two columns, page after page: each page is about nine rows, cut between two rows of things into a left
 * and a right half. Returns { at: { id: { page, side, x, y } }, pages: [[rows on the left, rows on the right]] }.
 */
export function spread(items, half = 5) {
  const cuts = seams(items), at = {}, pages = []; let i = 0;
  while (i < cuts.length - 1) {
    const rows = [0, 0];
    for (const side of [0, 1]) {
      if (i >= cuts.length - 1) break; const from = cuts[i]; let j = i + 1; while (j + 1 < cuts.length && cuts[j + 1] - from <= half) j++;
      for (const o of items) if (o.y >= from && o.y < cuts[j]) at[o.id] = { page: pages.length, side, x: o.x, y: o.y - from };
      rows[side] = cuts[j] - from; i = j;
    }
    pages.push(rows);
  }
  return { at, pages };
}

// ---------------------------------------------------------------------------------------------
// kept on the phone

/** what was read back is only used where it makes sense: known things in sizes they have, none on top of another */
export function sound(list) {
  if (!Array.isArray(list)) return null; let out = []; const ids = new Set();
  for (const o of list) {
    const k = KINDS[o?.t]; if (!k || typeof o.id !== 'string' || ids.has(o.id) || (o.t === 'number' && !/^(swing|putt)\|\w+\|\w+$/.test(o.m))) continue; ids.add(o.id);
    const s = k.sizes.includes(o.s) ? o.s : k.sizes[0], [w, h] = dims(s), x = Math.max(0, Math.min(COLS - w, Math.round(o.x) || 0)), y = Math.max(0, Math.min(400, Math.round(o.y) || 0)), me = { id: o.id, t: o.t, s, x, y, w, h, ...(o.t === 'number' ? { m: o.m } : {}) };
    out = out.some((p) => hit(p, me)) ? push(out, me) : [...out, me];
  }
  return out.sort(byPlace);
}
/** Practice came later than Home did: a Home kept from before gets it once, under Swing (else over the first of the others, else at the end). Taken off, it stays off. */
export function withPractice(items) {
  if (items.some((o) => o.t === 'train')) return items; const s = items.find((o) => o.t === 'swing'), o = s || items.filter((q) => q.t === 'self' || q.t === 'putt').sort(byPlace)[0], y = s ? s.y + s.h : o ? o.y : bottom(items);
  return push(items, it('train', 'train', 0, nearest(seams(items), y)));
}
export const TILES = ['colour', 'dark', 'clear', 'tinted'], WALLS = ['plain', 'fairway', 'green', 'dusk', 'dots', 'photo'];
export const plainStyle = () => ({ tiles: 'colour', hue: 28, wall: 'plain', blur: false });
export function openHome() {
  let got = null; try { got = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* storage may be unavailable, or what is there is not ours */ }
  const st = { ...plainStyle(), ...(got?.style || {}) }; if (!TILES.includes(st.tiles)) st.tiles = 'colour'; if (!WALLS.includes(st.wall)) st.wall = 'plain'; st.hue = Math.max(0, Math.min(360, Number(st.hue) || 0)); st.blur = !!st.blur;
  const kept = (got?.v === V || got?.v === 1) && sound(got.items); return { items: kept ? (got.v === 1 ? withPractice(kept) : kept) : standard(), style: st };
}
export function keepHome({ items, style }) { try { localStorage.setItem(KEY, JSON.stringify({ v: V, items: items.map(({ id, t, s, x, y, m }) => ({ id, t, s, x, y, m })), style })); } catch { /* ignore */ } }
