// Choosing a video: the golfer's own swings as pictures that come alive under the finger, the phone's photos, the camera, or the sample swing.
import { h, s } from '../dom.js';
import { play, haptic } from '../sound.js';
import { listClips, clipBlob, listSketches } from '../../store/library.js';
import { lessonById } from '../../store/wallet.js';
import { dateLang } from '../units.js';

const VIEW = { fo: 'Face on', dtl: 'Down the line', oh: 'Overhead' }, day = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' }); };
const ic = (d) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d }));
export const nameOf = (c) => `${day(c.at)}, ${(VIEW[c.view] || 'video').toLowerCase()}`;

/** The sample swing's clip from one side, as a clip of the library */
export async function sampleClip(view = 'dtl') { const r = await fetch(`demo/sample-${view}.mp4`); if (!r.ok) throw new Error('no sample'); return { id: null, name: 'Sample swing', view, sample: true, blob: new File([await r.blob()], `sample-${view}.mp4`, { type: 'video/mp4' }) }; }

/**
 * @param o { onPick({ id, lessonId, kept, view, name, blob, sample }), onFilm(): go and film one, or null, same: { label, act } a first tile of its own, or null }
 * @returns { el, dispose }
 */
export function clipTiles({ onPick, onFilm = null, same = null }) {
  const urls = [], grid = h('div', { class: 'sf-tiles' }), wait = h('p', { class: 'sf-tiles-note', hidden: true, role: 'alert' }); let gone = false;
  const input = h('input', { type: 'file', accept: 'video/*,.mov,.mp4,.m4v', hidden: true, onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick({ id: null, name: 'Your video', view: null, blob: f, fresh: true }); } });
  const big = (cls, icon, title, act) => h('button', { type: 'button', class: `sf-tile do ${cls}`, onclick: () => { play('tap'); haptic('light'); act(); } }, h('span', { class: 'sf-do-ic' }, icon), h('b', {}, title));
  const pick = (b, get) => async () => { play('tap'); haptic('light'); b().classList.add('busy'); try { const c = await get(); if (!gone) onPick(c); } catch { b().classList.remove('busy'); wait.textContent = 'This video could not be opened. Try another one.'; wait.hidden = false; } };
  const doing = [same ? big('same', ic('M5 6.5h6v11H5zM13 6.5h6v11h-6z'), same.label, same.act) : null, big('photos', ic('M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM4.5 16l4.2-4.4 3.3 3.3 2.6-2.5 5 4.8M15.6 9.2h.01'), 'From Photos', () => input.click()), onFilm ? big('film', ic('M4 8.5A2.5 2.5 0 0 1 6.500 6h6A2.500 2.500 0 0 1 15 8.500v7a2.500 2.500 0 0 1-2.500 2.500h-6A2.500 2.500 0 0 1 4 15.500zM15 11l5-3v8l-5-3'), 'Film one', onFilm) : null].filter(Boolean);
  const sample = () => { const v = h('video', { muted: true, playsinline: true, preload: 'metadata', loop: true, src: 'demo/sample-dtl.mp4#t=0.6', 'aria-hidden': 'true' }); v.muted = true; const b = h('button', { type: 'button', class: 'sf-tile', 'aria-label': 'Sample swing' }, v, h('span', { class: 'sf-tile-t' }, 'Sample swing')); b.addEventListener('click', pick(() => b, () => sampleClip('dtl'))); alive(b, v); return b; };
  // a finger or a pointer resting on a tile plays it
  const alive = (b, v) => { let t = 0; const on = () => { v.play().catch(() => {}); }, off = () => { clearTimeout(t); v.pause(); }; b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); }); b.addEventListener('pointerdown', () => { t = setTimeout(on, 160); }); for (const ev of ['pointerleave', 'pointerup', 'pointercancel']) b.addEventListener(ev, off); };
  grid.append(...doing);
  (async () => {
    const [clips, pads] = await Promise.all([listClips(), listSketches()]); if (gone) return; const drawn = new Map(pads.map((q) => [q.id, q])), last = (c) => drawn.get(c.id)?.at || c.at, order = clips.slice().sort((a, b) => (last(a) < last(b) ? 1 : -1));
    order.slice(0, 40).forEach((c, i) => {
      const pad = drawn.get(c.id), v = h('video', { muted: true, playsinline: true, preload: 'metadata', loop: true, 'aria-hidden': 'true' }); v.muted = true; const l = lessonById(c.lessonId), b = h('button', { type: 'button', class: 'sf-tile', style: { '--i': Math.min(i, 8) }, 'aria-label': `${nameOf(c)}${pad?.shapes?.length ? ', with your drawings' : ''}` }, v, pad?.thumb && pad.shapes?.length ? h('img', { src: pad.thumb, alt: '' }) : null, pad?.shapes?.length ? h('span', { class: 'sf-tile-n num' }, ic('M4.500 19.500l1-4L16.800 4.200a1.700 1.700 0 0 1 2.400 0l.6.6a1.700 1.700 0 0 1 0 2.400L8.500 18.500z'), String(pad.shapes.length)) : l?.score != null ? h('span', { class: 'sf-tile-n num sc' }, String(l.score)) : null, h('span', { class: 'sf-tile-t' }, nameOf(c)));
      clipBlob(c.id).then((bl) => { if (!bl || gone) return; const u = URL.createObjectURL(bl); urls.push(u); v.src = `${u}#t=${c.recorded ? (c.swingAt || 0) + 0.6 : 0.1}`; }); alive(b, v);
      b.addEventListener('click', pick(() => b, async () => { const blob = await clipBlob(c.id); if (!blob) throw new Error('gone'); return { id: c.id, lessonId: c.lessonId, kept: c.kept, view: c.view, name: nameOf(c), blob }; })); grid.append(b);
    }); grid.append(sample());
  })();
  return { el: h('div', { class: 'sf-clips' }, grid, wait, input), dispose: () => { gone = true; for (const v of grid.querySelectorAll('video')) { v.pause(); v.removeAttribute('src'); v.load(); } urls.forEach((u) => URL.revokeObjectURL(u)); } };
}
