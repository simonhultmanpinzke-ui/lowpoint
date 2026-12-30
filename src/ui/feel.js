// How things move under the finger, everywhere the same: springs that carry on from the speed a finger let go at, numbers that
// roll, and holding a button down to do what cannot be undone. No screen brings springs of its own.
import { h, s } from './dom.js';
import { play, haptic } from './sound.js';

export const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A value on a spring. set(to) sends it there, jump(to) puts it there, v is its speed (a second).
 * k: how stiff, c: how damped (critical is 2 * sqrt(k)). onStep(x, done) is called on every frame it moves.
 */
export function spring(x = 0, { k = 320, c = 26, onStep = () => {} } = {}) {
  let to = x, v = 0, raf = 0, last = 0;
  const step = (now) => {
    let dt = Math.min(0.064, (now - last) / 1000 || 0.016); last = now;
    for (; dt > 0; dt -= 0.004) { const d = Math.min(0.004, dt); v += (-k * (x - to) - c * v) * d; x += v * d; } // (small steps: a stiff spring stays true on a slow frame)
    const done = Math.abs(x - to) < 0.001 * Math.max(1, Math.abs(to)) + 0.0005 && Math.abs(v) < 0.02 * Math.max(1, Math.abs(to)) + 0.002; if (done) { x = to; v = 0; raf = 0; }
    onStep(x, done); if (!done) raf = requestAnimationFrame(step);
  };
  const go = () => { if (still()) { x = to; v = 0; onStep(x, true); return; } if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  return {
    get x() { return x; }, get to() { return to; }, get moving() { return !!raf; },
    set(t, speed) { to = t; if (speed !== undefined) v = speed; go(); return this; },
    jump(t) { cancelAnimationFrame(raf); raf = 0; x = to = t; v = 0; onStep(x, true); return this; },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}

/** Past an end a thing still follows the finger, but less and less (iOS: 0.55 of the way at first). d: how far past, size: of the thing */
export const rubber = (d, size = 300) => (d === 0 ? 0 : Math.sign(d) * (1 - 1 / ((Math.abs(d) * 0.55) / size + 1)) * size);

/** Ticks no faster than an ear and a fingertip can follow. */
let lastTick = 0;
export function notch(sound = 'ratchet', gap = 26) { const now = performance.now(); if (now - lastTick < gap) return; lastTick = now; play(sound); haptic('select'); }

/**
 * A number whose digits roll like an odometer: each digit is a strip of ten that turns to its place, the last one first.
 * Returns { el, set(text, quick) }. Anything that is not a digit just stands there.
 */
export function rolling(text = '', { cls = '' } = {}) {
  const el = h('span', { class: 'roll ' + cls, role: 'text' }); let cells = [], now = null;
  const cell = (ch) => { if (!/\d/.test(ch)) return h('span', { class: 'roll-c' }, ch); const strip = h('span', { class: 'roll-s' }, Array.from({ length: 10 }, (_, i) => h('i', {}, String(i)))); return h('span', { class: 'roll-d' }, strip); };
  const set = (t, quick = false) => {
    t = String(t); if (t === now) return; el.setAttribute('aria-label', t);
    const same = now !== null && t.length === now.length && [...t].every((ch, i) => /\d/.test(ch) === /\d/.test(now[i]) && (/\d/.test(ch) || ch === now[i]));
    if (!same) { cells = [...t].map(cell); el.replaceChildren(...cells); }
    const put = () => [...t].forEach((ch, i) => { if (/\d/.test(ch)) cells[i].firstChild.style.transform = `translateY(${-ch * 10}%)`; });
    el.classList.toggle('quick', quick || still()); cells.forEach((c, i) => { if (c.firstChild?.style) c.firstChild.style.transitionDelay = quick ? '0ms' : `${(cells.length - 1 - i) * 45}ms`; });
    if (same || quick || still()) put(); else requestAnimationFrame(() => requestAnimationFrame(put));
    now = t;
  };
  set(text, true); return { el, set };
}

/**
 * A button that has to be held: it fills up under the finger and does what it says when it is full. A short tap says how it works.
 * With a keyboard or a screen reader a second press does it.
 */
export function holdButton(label, act, { cls = 'btn danger', ms = 900, hint = 'Hold to delete' } = {}) {
  const txt = h('span', { class: 'hold-t' }, label), el = h('button', { type: 'button', class: cls + ' hold', style: { '--hold': `${ms}ms` } }, h('i', { class: 'hold-f', 'aria-hidden': 'true' }), txt);
  let timer = 0, tick = 0, done = false, back = 0, asked = false, byHand = false;
  const stop = () => { clearTimeout(timer); clearInterval(tick); el.classList.remove('on'); };
  const say = (t) => { txt.textContent = t; clearTimeout(back); back = setTimeout(() => { txt.textContent = label; asked = false; }, 2200); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button || el.disabled) return; byHand = true; done = false; el.classList.add('on'); haptic('light'); try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    tick = setInterval(() => haptic('select'), 110); timer = setTimeout(() => { stop(); done = true; el.classList.add('full'); play('erase'); haptic('medium'); act(el); }, ms);
  });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { const was = el.classList.contains('on'); stop(); if (was && !done) { el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); say(hint); } setTimeout(() => { byHand = false; }, 0); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', () => { if (byHand || done) return; if (asked) { done = true; act(el); } else { say('Press again to confirm'); asked = true; } });
  return el;
}

/** A tick being drawn, for what is done. */
export const drawnTick = () => s('svg', { viewBox: '0 0 24 24', class: 'drawn-tick', 'aria-hidden': 'true' }, s('path', { d: 'M5 12.6l4.6 4.4L19 7.4', pathLength: 1 }));
