// The top of a lesson: the golfer's own swing with the score on it. It plays through once as it opens, from address to finish, and stops where the
// first fix is; then a finger runs through it, on the picture or on the row of positions under it. A tap on the picture opens the swing there.
import { h, s } from '../dom.js';
import { play, haptic } from '../sound.js';
import { rubber, still } from '../feel.js';
import { swingFrames } from './frames.js';
import { createRail } from './rail.js';

/**
 * @param o { R, stops: [{ id, short, name, t, n }], start: id to stop at, dial, word, sub, open(id), may(): are the pictures allowed to use the video now, onAt(id): at another position,
 *            after: a Promise to wait for before it plays, quiet: no run through, small: the picture beside its name, without a score (the numbers) }
 * @returns { el, rail, frames, dispose }
 */
export function lessonHero({ R, stops, start, dial = null, word, sub, open, may, onAt = () => {}, quiet = false, small = false, after = null }) {
  const F = swingFrames(R, stops), shots = new Map(), pics = h('div', { class: 'lh-pics', 'aria-hidden': 'true' });
  const name = h('b', {}), note = h('span', {}), at = h('p', { class: 'lh-at' }, name, note), run = stops.filter((q) => F.ids.includes(q.id) || q.t == null), n = run.length, np = F.ids.length; // (a whole stroke, last in the row, has no picture of its own)
  let lit = null, i0 = -1, gone = false, busy = 0;
  const go = h('button', { type: 'button', class: 'lh-go' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M8.4 5.6v12.8a.9.9 0 0 0 1.37.77l10.3-6.4a.9.9 0 0 0 0-1.54L9.77 4.83a.9.9 0 0 0-1.37.77Z' })));
  const words = (i) => { const [, b, c] = run[i].n, all = run[i].n.reduce((a, v) => a + v, 0); return !all ? 'Nothing scored here' : c || b ? [c ? `${c} outside` : '', b ? `${b} just outside` : ''].filter(Boolean).join(', ') : 'All in the tour range'; };
  const put = (p) => { if (!p || p === lit) return; const im = shots.get(p); if (!im) return; shots.get(lit)?.classList.remove('on'); im.classList.add('on'); lit = p; };
  const have = (p) => { if (shots.has(p)) return; const im = h('img', { alt: '', src: p.url, decoding: 'sync', draggable: 'false' }); shots.set(p, im); pics.append(im); };
  const rail = createRail({
    stops: run, x: 0, label: 'Through the swing', say: (i) => `${run[i].name}, ${words(i)}`,
    onMove: (x) => { put(F.at(x)); const i = Math.max(0, Math.min(n - 1, Math.round(x))); if (i === i0) return; i0 = i; name.textContent = run[i].name; note.textContent = words(i); note.className = run[i].n[2] ? 'bad' : run[i].n[1] ? 'warn' : ''; go.setAttribute('aria-label', `Watch ${run[i].name}`); onAt(run[i].id); },
    onRest: () => { halt(); },
  });
  const stage = h('div', { class: 'lh-stage' }, pics, dial ? h('div', { class: 'lh-top' }, dial, h('div', { class: 'lh-word' }, word, sub)) : null, h('div', { class: 'lh-foot' }, at, go));
  const el = h('div', { class: 'lh' + (small ? ' small' : '') }, stage, rail.el);
  const halt = () => { cancelAnimationFrame(busy); busy = 0; }, home = Math.max(0, run.findIndex((q) => q.id === start));
  rail.el.addEventListener('pointerdown', halt, true);

  // the picture itself is a wheel too: a finger across it goes through the swing, a tap opens it
  let g = null; const watch = () => { play('tap'); haptic('select'); halt(); open(run[rail.at].id); };
  go.addEventListener('click', (e) => { e.stopPropagation(); watch(); });
  stage.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button')) return; g = { id: e.pointerId, x: e.clientX, y: e.clientY, from: rail.x, on: false }; });
  stage.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x; if (!g.on) { if (Math.abs(dx) < 7) return; g.on = true; halt(); try { stage.setPointerCapture(g.id); } catch { /* ignore */ } stage.classList.add('held'); }
    let x = g.from + (dx / stage.clientWidth) * n * 0.9; if (x < 0) x = rubber(x, 1.2); else if (x > n - 1) x = n - 1 + rubber(x - n + 1, 1.2); rail.to(x, { byHand: true });
  });
  const up = (e) => { if (!g || e.pointerId !== g.id) return; const was = g; g = null; stage.classList.remove('held'); if (was.on) rail.rest(Math.max(0, Math.min(n - 1, Math.round(rail.x)))); else if (e.type === 'pointerup' && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 8) watch(); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);

  // once through the swing when its pictures are there: on the way down it is as quick as it looks, the ends are slow
  const pass = () => {
    if (gone || quiet || still() || busy || g || rail.held) { if (!busy && !g && !rail.held) rail.to(home); return; }
    const t0 = performance.now(), ms = 1700; const step = (now) => { const u = Math.min(1, (now - t0) / ms); rail.to(u * (np - 1), { quick: true }); if (u < 1) busy = requestAnimationFrame(step); else { busy = 0; setTimeout(() => { if (!gone && !g && !rail.held) rail.to(home); }, 260); } }; busy = requestAnimationFrame(step);
  };
  for (const p of F.list) have(p);
  // (after the score has flown in, the run waits until it has landed: the picture under it stands still)
  let held = !!after; const passSoon = (ms) => { if (!held) setTimeout(pass, ms); }; after?.then(() => { held = false; if (passed && !gone) setTimeout(pass, 260); });
  let first = !F.list.length, passed = false; const off = F.on((p) => { have(p); if (first) { first = false; el.classList.add('ready'); } if (!quiet && !busy && !g && !rail.held && !passed && p.id) rail.to(p.x, { quick: true }); else put(F.at(rail.x)); if (!passed && F.list.filter((q) => q.id).length === np) { passed = true; if (!quiet) passSoon(380); } });
  if (F.list.length) { el.classList.add('ready'); if (after) { const i = run.findIndex((q) => q.id === 'P7' || q.id === 'impact'); rail.to(i < 0 ? home : i, { quick: true }); } else put(F.at(quiet ? home : 0)); } if (quiet) rail.to(home, { quick: true }); else if (F.list.filter((q) => q.id).length === np) { passed = true; passSoon(420); }
  const go2 = () => { if (!gone) F.run(() => !gone && may()); }; go2();
  return { el, rail, frames: F, more: go2, dispose() { gone = true; halt(); rail.stop(); off(); } };
}
