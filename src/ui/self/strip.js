// The film strip: the whole clip as small pictures, with the playhead on it. Drag anywhere to go there; the two ends can be pulled in
// to play only that part, round and round. Positions stand on it as little flags: a tap goes there, a drag puts one right.
import { h } from '../dom.js';
import { VideoSource } from '../../engine/video.js';
import { density } from '../../util/device.js';
import { play, haptic } from '../sound.js';
import { notch, still } from '../feel.js';

const MAIN = new Set(['P1', 'P4', 'P7', 'P10']);

/**
 * @param o { duration(), time(), seek(t, phase): phase 'start' | 'move' | 'end', onPart(a, b, byApp): the part to play, onFlag(id): go there, onFlagMove(id, t, done) }
 * quiet: the flags are only dots on its edge (their names stand somewhere else)
 * @returns { el, load(file, frame(u): the frame of the file at 0..1 of the strip), paint(), part, setPart(a, b), flags(list), scan(u), dispose }
 */
export function createStrip({ duration, time, seek, onPart = () => {}, onFlag = () => {}, onFlagMove = () => {}, quiet = false }) {
  const cv = h('canvas', { 'aria-hidden': 'true' }), shadeA = h('i', { class: 'sf-shade a' }), shadeB = h('i', { class: 'sf-shade b' }), frame = h('i', { class: 'sf-part', 'aria-hidden': 'true' });
  const head = h('i', { class: 'sf-head', 'aria-hidden': 'true' }), clock = h('b', { class: 'sf-headt num', 'aria-hidden': 'true' }), beam = h('i', { class: 'sf-beam', 'aria-hidden': 'true' }), flagsEl = h('div', { class: 'sf-flags' });
  const endA = h('button', { type: 'button', class: 'sf-end a', 'aria-label': 'Where playing starts' }, h('i')), endB = h('button', { type: 'button', class: 'sf-end b', 'aria-label': 'Where playing stops' }, h('i'));
  const film = h('div', { class: 'sf-film', role: 'slider', tabindex: '0', 'aria-label': 'Position in the video' }, cv, shadeA, shadeB, beam, frame, head), el = h('div', { class: 'sf-strip' + (quiet ? ' quiet' : '') }, flagsEl, film, endA, endB, clock);
  let part = [0, 1], src = null, job = 0, pics = [], list = [], g = null;
  const u = () => { const d = duration(); return d ? Math.max(0, Math.min(1, time() / d)) : 0; };
  const at = (e) => { const r = film.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))); };

  // ---------- going there
  film.addEventListener('pointerdown', (e) => { if (e.button || !duration()) return; e.preventDefault(); try { film.setPointerCapture(e.pointerId); } catch { /* ignore */ } g = { id: e.pointerId, last: null }; el.classList.add('on'); haptic('light'); seek(at(e) * duration(), 'start'); near(e); });
  film.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return; near(e); });
  // close to a flag the playhead falls onto it, with a click
  const near = (e) => { const d = duration(), w = film.clientWidth || 1, x = at(e), f = list.reduce((b, q) => { const px = Math.abs(q.t / d - x) * w; return px < 7 && (!b || px < b.px) ? { q, px } : b; }, null), id = f?.q.id || null; if (id && id !== g.last) notch('snap', 0); g.last = id; seek(f ? f.q.t : x * d, 'move'); };
  const up = (e) => { if (!g || e.pointerId !== g.id) return; g = null; el.classList.remove('on'); seek(null, 'end'); };
  film.addEventListener('pointerup', up); film.addEventListener('pointercancel', up);
  film.addEventListener('keydown', (e) => { const d = { ArrowRight: 0.02, ArrowLeft: -0.02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); seek(Math.max(0, Math.min(1, u() + d)) * duration(), 'end'); } });

  // ---------- the part that plays
  const pull = (btn, i) => {
    let on = null;
    btn.addEventListener('pointerdown', (e) => { if (!duration()) return; cancelAnimationFrame(slide); e.preventDefault(); e.stopPropagation(); btn.setPointerCapture?.(e.pointerId); on = e.pointerId; el.classList.add('trim'); haptic('light'); });
    btn.addEventListener('pointermove', (e) => {
      if (on !== e.pointerId) return; const d = duration(), min = Math.min(0.5, 0.12 / d); let x = at(e); const f = list.find((q) => Math.abs(q.t / d - x) * film.clientWidth < 6), was = part[i]; if (f) x = f.t / d;
      x = i ? Math.max(part[0] + min, x) : Math.min(part[1] - min, x); if (x < 0.012) x = 0; if (x > 0.988) x = 1; if (x === was) return; if (f || x === 0 || x === 1) notch('snap', 60); part = i ? [part[0], x] : [x, part[1]]; lay(); onPart(...part.map((q) => q * d)); seek(x * d, 'move');
    });
    for (const ev of ['pointerup', 'pointercancel']) btn.addEventListener(ev, (e) => { if (on !== e.pointerId) return; on = null; el.classList.remove('trim'); seek(null, 'end'); });
    btn.addEventListener('dblclick', () => setPart(0, 1));
    btn.addEventListener('keydown', (e) => { const d = { ArrowRight: 0.01, ArrowLeft: -0.01 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const x = Math.max(0, Math.min(1, part[i] + d)); if (i ? x > part[0] + 0.02 : x < part[1] - 0.02) { part = i ? [part[0], x] : [x, part[1]]; lay(); onPart(...part.map((q) => q * duration())); } });
  };
  pull(endA, 0); pull(endB, 1);
  const lay = () => { el.style.setProperty('--a', part[0]); el.style.setProperty('--b', part[1]); el.classList.toggle('cut', part[0] > 0 || part[1] < 1); };
  let slide = 0;
  const setPart = (a, b, { glide = false, byApp = false } = {}) => {
    cancelAnimationFrame(slide); const told = () => onPart(part[0] * duration(), part[1] * duration(), byApp); if (!glide || still()) { part = [a, b]; lay(); told(); return; }
    const [a0, b0] = part, t0 = performance.now(), go = (now) => { const u = Math.max(0, Math.min(1, (now - t0) / 620)), e = 1 - (1 - u) ** 4; part = [a0 + (a - a0) * e, b0 + (b - b0) * e]; lay(); told(); if (u < 1) slide = requestAnimationFrame(go); }; slide = requestAnimationFrame(go);
  };

  // ---------- the flags
  function flags(next) {
    list = next.slice().sort((a, b) => a.t - b.t); const d = duration() || 1, W = film.clientWidth || 340;
    if (quiet) { flagsEl.replaceChildren(...list.map((q) => h('i', { class: 'sf-dot', style: { left: `${(q.t / d) * 100}%`, '--c': q.color || null } }))); return; }
    // names that would lie on each other: address, top, impact and finish always stand there, pushed apart; the golfer's own marks and the others where there is room, else only their dot
    const wide = (q) => q.name.length * 6.6 + 9, edge = (x, w) => Math.max(w / 2 - 9, Math.min(W - w / 2 + 9, x)), spot = list.map((q) => edge((q.t / d) * W, wide(q))), main = list.map((_, i) => i).filter((i) => MAIN.has(list[i].id)), told = [...main], gap = (i, k) => (wide(list[i]) + wide(list[k])) / 2;
    for (let n = 0; n < 12; n++) for (let m = 1; m < main.length; m++) { const i = main[m - 1], k = main[m], lack = gap(i, k) - (spot[k] - spot[i]); if (lack > 0) { spot[i] = edge(spot[i] - lack / 2, wide(list[i])); spot[k] = edge(spot[k] + lack / 2, wide(list[k])); } }
    list.map((_, i) => i).filter((i) => !main.includes(i)).sort((a, b) => (list[a].mine ? 0 : 1) - (list[b].mine ? 0 : 1) || a - b).forEach((i) => { if (told.every((k) => Math.abs(spot[k] - spot[i]) >= gap(i, k))) told.push(i); });
    flagsEl.replaceChildren(...list.map((q, i) => {
      const x = (q.t / d) * W, bare = !told.includes(i), b = h('button', { type: 'button', class: 'sf-flag' + (bare ? ' bare' : '') + (MAIN.has(q.id) || q.mine ? ' main' : '') + (q.fresh ? ' fresh' : ''), style: { left: `${(q.t / d) * 100}%`, '--c': q.color || null, '--dx': `${(spot[i] - x).toFixed(1)}px` }, 'aria-label': `Go to ${q.long || q.name}` }, h('span', {}, q.name));
      let p = null; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture?.(e.pointerId); p = { x: e.clientX, on: false }; });
      b.addEventListener('pointermove', (e) => { if (!p) return; if (!p.on && Math.abs(e.clientX - p.x) > 8) { p.on = true; b.classList.add('drag'); haptic('medium'); } if (p.on) { q.t = at(e) * d; b.style.left = `${(q.t / d) * 100}%`; onFlagMove(q.id, q.t, false); } });
      b.addEventListener('pointerup', () => { const was = p; p = null; b.classList.remove('drag'); if (!was) return; if (was.on) onFlagMove(q.id, q.t, true); else { play('snap'); haptic('select'); onFlag(q.id); } }); b.addEventListener('pointercancel', () => { p = null; });
      b.addEventListener('click', (e) => { if (!e.detail) onFlag(q.id); }); return b;
    }));
  }

  // ---------- the pictures
  function draw() {
    const W = cv.clientWidth, H = cv.clientHeight, d = Math.min(3, density()); if (!W || !H) return; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); if (!pics.length) return; const w = W / pics.length;
    // a picture not read yet borrows the nearest one before it, darker
    let lastPic = null; pics.forEach((p, i) => { const im = p || lastPic; if (p) lastPic = p; if (!im) return; c.globalAlpha = p ? 1 : 0.25; const k = Math.max(w / im.width, H / im.height), sw = w / k, sh = H / k; c.drawImage(im, (im.width - sw) / 2, Math.max(0, (im.height - sh) * 0.4), sw, sh, i * w, 0, w + 0.6, H); }); c.globalAlpha = 1;
  }
  async function load(file, frame = null) {
    const my = ++job; src?.dispose(); src = null; pics = []; if (!frame) { part = [0, 1]; list = []; flagsEl.replaceChildren(); lay(); } draw(); if (!file) return;
    const S = new VideoSource(file); src = S; try { await S.open(); } catch { return; } if (my !== job) return S.dispose();
    const H = cv.clientHeight || 40, W = cv.clientWidth || 340, asp = S.width / S.height, n = Math.max(6, Math.min(16, Math.round(W / Math.max(24, H * Math.min(asp, 0.8))))), hh = Math.round(H * 2), ww = Math.round(hh * asp); pics = new Array(n).fill(null);
    // the ends and the middle first, then what lies between: the strip looks whole almost at once
    const order = [...Array(n).keys()].sort((a, b) => (a % 4 ? 1 : 0) - (b % 4 ? 1 : 0) || a - b);
    for (const i of order) { const c = document.createElement('canvas'); c.width = ww; c.height = hh; try { await S.drawFrame(frame ? Math.min(S.frameCount - 1, frame((i + 0.5) / n)) : Math.round(((i + 0.5) / n) * (S.frameCount - 1)), c.getContext('2d'), ww, hh); } catch { break; } if (my !== job) break; pics[i] = c; draw(); await new Promise((r) => setTimeout(r, 0)); }
    if (src === S) { src = null; } S.dispose();
  }
  function paint() { const x = u(); el.style.setProperty('--u', x.toFixed(5)); if (el.classList.contains('on') || el.classList.contains('trim')) { const t = time(); clock.textContent = t.toFixed(2); } film.setAttribute('aria-valuenow', String(Math.round(x * 100))); }
  const ro = new ResizeObserver(() => { draw(); flags(list); }); ro.observe(film); lay();
  return { el, load, paint, flags, setPart, get part() { return part.map((q) => q * duration()); }, get cut() { return part[0] > 0 || part[1] < 1; }, scan: (x) => { el.classList.toggle('scan', x != null); if (x != null) el.style.setProperty('--s', x); }, dispose: () => { job++; cancelAnimationFrame(slide); src?.dispose(); ro.disconnect(); } };
}
