// A practice session: what each ball says about the fixes in hand, what is said out loud after it, and what it all came to. Only sums and words, no page
// and no clock: the same balls always give the same session.
//
// One fix leads at a time: all of them are measured with every ball, but one is talked about, because a golfer can think of one thing. Three in a row
// takes its target a step nearer to the tour, and three in a row there locks it in and the next one leads. A locked one that slips twice in a row leads
// again. A picture to swing with that has not worked three times running makes way for another, and the one that worked best is kept for next time.
import { ladder, level, past } from './fixes.js';

export const RUN = 3;
const isNum = Number.isFinite, minus = (t) => t.replace('-', '−'), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const near0 = { in: 0.25, '°': 1.5, ms: 5 };
/** a number of a fix as the golfer reads it: { n: '3.2 in', side: 'toward the ball' } */
export function read(it, v) {
  if (!isNum(v)) return { n: '', side: '' }; const x = it.turn ? -v : v, u = it.unit;
  const num = (y) => (u === 'in' ? `${y.toFixed(1)} in` : u === '°' ? `${Math.round(y)}°` : u === 'ms' ? `${Math.round(y / 10) * 10} ms` : u === ': 1' ? `${y.toFixed(1)} : 1` : `${y.toFixed(2)}×`);
  if (!it.side) return { n: minus(num(x)), side: '' };
  return Math.abs(x) < near0[u] ? { n: u === 'in' ? '0 in' : u === '°' ? '0°' : '0 ms', side: '' } : { n: num(Math.abs(x)), side: it.side[x < 0 ? 0 : 1] };
}
const all = (it, v) => { const r = read(it, v); return r.side ? `${r.n} ${r.side}` : r.n; };
/** the target in words, from the end the golfer comes from: "under 2.5 in", "at least 31° open", "2.6 to 3.4 : 1" */
export function aim(it, r, end) {
  const from = end || it.miss, lo = it.turn ? -r.hi : r.lo, hi = it.turn ? -r.lo : r.hi, e = from && it.turn ? (from === 'lo' ? 'hi' : 'lo') : from, one = (x) => read({ ...it, turn: false }, x), bare = (x) => one(x).n.replace(/ (in|ms|: 1)$|[°×]$/, '');
  // a target that ends at about nought: "level or behind"
  if (it.side && e && Math.abs(e === 'hi' ? hi : lo) < near0[it.unit]) return `level or ${it.side[e === 'hi' ? 0 : 1]}`;
  if (e === 'hi') return hi > 0 || !it.side ? `under ${one(hi).n}` : `at least ${one(hi).n} ${it.side[0]}`;
  if (e === 'lo') return lo >= 0 || !it.side ? `at least ${one(lo).n}${it.side ? ` ${it.side[1]}` : ''}` : `under ${one(lo).n}`;
  if (it.side && lo < 0) return hi <= 0 ? `${bare(hi)} to ${one(lo).n} ${it.side[0]}` : `within ${one(Math.max(-lo, hi)).n}`;
  return `${bare(lo)} to ${one(hi).n}`;
}

/** @param o { items: fixes in rank order (fixes.js item), view, best: { id: which cue worked best before } } */
export function createSession({ items, view, best = {} }) {
  const list = items.map((it) => { const steps = ladder(it); return { it, steps, step: 0, end: isNum(it.base) ? past(it.base, steps[steps.length - 1]) : null, start: it.base, run: 0, locked: false, slips: 0, outs: 0, cue: it.cues[best[it.id]] ? best[it.id] : 0, tried: {}, hist: [] }; });
  const balls = []; let lead = 0;
  const at = (q) => q.steps[Math.min(q.step, q.steps.length - 1)], cueOf = (q) => q.it.cues[q.cue], next = () => list.findIndex((q) => !q.locked), last = (q) => [...q.hist].reverse().find((e) => isNum(e.v));

  /**
   * One ball. vals: { fix id: number }, what the quick check could read; felt: true, false or null, what the golfer said before seeing it.
   * @returns { ball, rows: [{ id, v, state, was, lead }], events, say, short }
   */
  function take({ vals = {}, felt = null, shot = null, at: when = null, meta = null } = {}) {
    const n = balls.length + 1, L = list[lead], events = [], rows = [];
    list.forEach((q, i) => {
      const v = isNum(vals[q.it.id]) ? vals[q.it.id] : null, was = last(q)?.v ?? q.start;
      // nothing known from a lesson: the first ball is where the golfer starts, and the way from there is laid out now
      if (v != null && !isNum(q.start)) { q.start = v; q.steps = ladder(q.it, v); q.end = past(v, q.steps[q.steps.length - 1]); if (i === lead) events.push({ kind: 'start', id: q.it.id }); }
      const lv = v == null ? null : level(v, at(q), q.it.tol), state = lv == null ? 'none' : ['in', 'close', 'out'][lv];
      q.hist.push({ n, v, state, cue: q.cue, step: q.step }); rows.push({ id: q.it.id, v, state, was, lead: i === lead });
      if (state === 'none') return;
      if (q.locked) { q.slips = state === 'out' ? q.slips + 1 : 0; return; }
      const T = (q.tried[q.cue] ||= { of: 0, in: 0 }); if (i === lead) { T.of++; if (state === 'in') T.in++; }
      if (state === 'in') { q.run++; q.outs = 0; } else if (state === 'out') { q.run = 0; q.outs++; } // a close one neither counts nor breaks the row
      if (q.run >= RUN) {
        q.run = 0;
        if (q.step < q.steps.length - 1) { q.step++; events.push({ kind: 'step', id: q.it.id, i }); } else { q.locked = true; q.slips = 0; events.push({ kind: 'locked', id: q.it.id, i }); }
      }
    });
    const mine = rows[lead], R = { ball: { n, vals, felt, shot, at: when, meta, rows: rows.map(({ id, v, state }) => ({ id, v, state })), lead: L.it.id }, rows, events };
    balls.push(R.ball);
    const slipped = list.findIndex((q) => q.locked && q.slips >= 2), was = lead; let turned = false;
    if (slipped >= 0) { const q = list[slipped]; q.locked = false; q.slips = 0; q.run = 0; q.outs = 0; lead = slipped; events.push({ kind: 'slipped', id: q.it.id }); }
    else if (L.locked) { const k = next(); if (k >= 0) lead = k; else if (events.some((e) => e.kind === 'locked')) events.push({ kind: 'all' }); }
    if (lead === was && !L.locked && L.outs >= RUN) { L.outs = 0; const k = other(L); if (k !== L.cue) { L.cue = k; turned = true; events.push({ kind: 'cue', id: L.it.id }); } }
    return Object.assign(R, words(L, mine, events, { felt, turned }));
  }
  /** the next picture to try: one not tried yet, else the one that has done best */
  const other = (q) => { const fresh = q.it.cues.findIndex((_, i) => !q.tried[i]); if (fresh >= 0) return fresh; const rate = (i) => (q.tried[i].in + 0.5) / (q.tried[i].of + 1); return q.it.cues.map((_, i) => i).filter((i) => i !== q.cue).sort((a, b) => rate(b) - rate(a))[0]; };

  // one thing after every ball, and the cue only when it is needed: what was right is said in three words
  function words(q, row, events, { felt, turned }) {
    const it = q.it, has = (k) => events.find((e) => e.kind === k && (k === 'all' || e.id === it.id)), v = all(it, row.v), now = list[lead], cue = cueOf(now);
    if (row.state === 'none') return { short: 'Not seen', say: 'I could not see that one. Keep your whole body in the picture.' };
    const call = felt == null ? '' : (row.state === 'in') === felt ? 'You felt it right. ' : felt ? 'It felt in, but it was not. ' : 'Better than it felt. ', back = events.find((e) => e.kind === 'slipped');
    if (back) return { short: row.state === 'in' ? 'In' : 'Out', say: `${name(back.id)} slipped twice. Back to that. ${cueOf(now)}.` };
    if (has('all')) return { short: 'All in', say: 'Three in a row, and that was the last one. Everything is in.' };
    if (has('locked')) return { short: 'Locked in', say: `${call}Three in a row. Locked in. Now ${low(now.it.name)}. ${cue}.` };
    if (has('step')) return { short: 'In', say: `${call}Three in a row. A little tighter now, ${aim(it, at(q), q.end)}.` };
    if (has('start') && row.state !== 'in') return { short: 'Your start', say: `You start at ${v}. Aim for ${aim(it, at(q), q.end)}. ${cue}.` };
    if (row.state === 'in') return { short: 'In', say: `${call}In. ${read(it, row.v).n}.${q.run === RUN - 1 ? ' One more for three in a row.' : ''}` };
    if (row.state === 'close') return { short: 'Close', say: `${call}Just out. ${cap(v)}.` };
    if (turned) return { short: 'Out', say: `${call}${cap(v)}. Try another picture. ${cue}.` };
    const off = (x) => (isNum(x) ? Math.max(0, at(q).lo - x, x - at(q).hi) : null), better = isNum(row.was) && off(row.was) - off(row.v) > 0.5 * it.tol, worse = isNum(row.was) && off(row.v) - off(row.was) > 0.5 * it.tol;
    return { short: 'Out', say: `${call}${better ? `Closer. ${cap(v)}` : cap(v)}. ${better && !worse ? 'Same again' : cue}.` };
  }
  const name = (id) => list.find((q) => q.it.id === id).it.name, low = (t) => t.charAt(0).toLowerCase() + t.slice(1);

  return {
    view, list, balls, take,
    get lead() { return list[lead]; }, set lead(id) { const k = list.findIndex((q) => q.it.id === id); if (k >= 0) { lead = k; list[k].outs = 0; } },
    cue: () => cueOf(list[lead]), target: (q = list[lead]) => ({ ...at(q), words: aim(q.it, at(q), q.end) }), done: () => list.every((q) => q.locked),
    /** ball numbers that arrived late, and a ball taken out */
    shot(n, s) { const b = balls[n - 1]; if (b) b.shot = s; }, sum: () => sumUp({ list, balls }),
  };
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
/** What it came to: { n, fixes: [...], feel, ball } */
export function sumUp({ list, balls }) {
  const fixes = list.map((q) => {
    // against the last target it had, so the first balls and the last are held to the same thing
    const goal = q.steps[Math.min(q.step, q.steps.length - 1)], seen = q.hist.filter((e) => isNum(e.v)), ok = seen.filter((e) => level(e.v, goal, q.it.tol) === 0), k = Math.min(5, Math.floor(seen.length / 2)), a = seen.slice(0, k), z = seen.slice(-k), out = (e) => Math.max(0, goal.lo - e.v, e.v - goal.hi), mid = (goal.lo + goal.hi) / 2;
    const best = [...seen].sort((x, y) => out(x) - out(y) || (q.end ? 0 : Math.abs(x.v - mid) - Math.abs(y.v - mid)) || y.n - x.n)[0], tried = Object.entries(q.tried).filter(([, t]) => t.of >= 3).map(([i, t]) => ({ i: +i, cue: q.it.cues[i], ...t, rate: t.in / t.of })).sort((x, y) => y.rate - x.rate);
    return { id: q.it.id, name: q.it.name, unit: q.it.unit, seen: seen.length, in: ok.length, goal, words: aim(q.it, goal, q.end), locked: q.locked, step: q.step, steps: q.steps.length, start: q.start, first: k ? mean(a.map((e) => e.v)) : null, last: k ? mean(z.map((e) => e.v)) : null, k,
      closer: k >= 2 ? mean(a.map(out)) - mean(z.map(out)) : 0, best: best ? best.n : null, cue: tried.length && tried[0].in ? tried[0] : null, hist: q.hist.map(({ n, v, state }) => ({ n, v, state })) };
  });
  const called = balls.filter((b) => b.felt != null).map((b) => ({ felt: b.felt, row: b.rows.find((r) => r.id === b.lead) })).filter((c) => c.row && c.row.state !== 'none'), right = called.filter((c) => c.felt === (c.row.state === 'in')).length;
  return { n: balls.length, fixes, feel: called.length ? { of: called.length, right } : null, ball: ballSays(list, balls) };
}
/** What the ball did when the fix was in against when it was not, for the fix with the clearest difference. At least four balls either way, and well past their own spread: with this few balls most differences are luck, and those are not told. */
export function ballSays(list, balls) {
  let out = null;
  for (const q of list) for (const [k, get, up] of [['carry', (s) => s.carry, 1], ['ballSpeed', (s) => s.ballSpeed, 1], ['side', (s) => (isNum(s.side) ? Math.abs(s.side) : NaN), -1]]) {
    const pick = (want) => balls.filter((b) => b.shot && isNum(get(b.shot))).filter((b) => { const r = b.rows.find((x) => x.id === q.it.id); return r && r.state !== 'none' && (r.state === 'in') === want; }).map((b) => get(b.shot));
    const a = pick(true), b = pick(false); if (a.length < 4 || b.length < 4) continue; const d = (mean(a) - mean(b)) * up, sd = (x) => Math.sqrt(mean(x.map((v) => (v - mean(x)) ** 2))), err = Math.sqrt(sd(a) ** 2 / a.length + sd(b) ** 2 / b.length) || 1e-6, z = d / err;
    if (z > 2.5 && (!out || z > out.z)) out = { id: q.it.id, name: q.it.name, k, in: mean(a), out: mean(b), nIn: a.length, nOut: b.length, z };
  }
  return out;
}
/** What to do next: { do: 'side' | 'lesson' | 'again' | 'slow', title, text, view? } */
export function whatNext(sum, { later = [], items = [] } = {}) {
  const open = sum.fixes.filter((f) => !f.locked), worst = [...open].sort((a, b) => a.in / (a.seen || 1) - b.in / (b.seen || 1))[0];
  if (later.length && (!open.length || sum.n >= 15)) { const v = later[0].views[0]; return { do: 'side', view: v, title: v === 'fo' ? 'Move the phone in front of you' : 'Move the phone behind your hands', text: `${later.map((q) => q.name).join(' and ')} ${later.length > 1 ? 'show' : 'shows'} from there.` }; }
  if (!open.length) return { do: 'lesson', title: 'Film a full lesson', text: 'Everything you worked on is in. See what it did to the whole swing.' };
  const drill = items.find((q) => q.id === worst.id)?.drill;
  if (worst.seen >= 5 && worst.in / worst.seen < 0.3) return { do: 'slow', title: 'Slow it down first', text: drill || `Ten slow swings without a ball for ${worst.name.toLowerCase()}, then try again.` };
  return { do: 'again', title: 'Same again next time', text: `${worst.name}: ${worst.in} of ${worst.seen} balls in. Little and often beats one long session.` };
}
