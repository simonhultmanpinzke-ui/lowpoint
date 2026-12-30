// Pictures of the golfer's own clips, for every list of them: a still that is there at once the second time, and plays while a finger or a
// pointer rests on it. One set() per screen; dispose() lets go of the videos.
import { h } from './dom.js';
import { clipBlob, keepStill, openStills } from '../store/library.js';

const stills = new Map(); // clip id -> a small picture of it
let kept = null; // those of earlier days, read once
export const startOf = (c) => (c.recorded ? (c.swingAt || 0) + 0.6 : 0.1);

export function clipPics() {
  const urls = new Map(), vids = new Set(); let gone = false;
  kept ||= openStills().then((l) => { for (const [id, u] of l) if (!stills.has(id)) stills.set(id, u); });
  const url = async (id, blob = null) => { if (urls.has(id)) return urls.get(id); const b = blob || await clipBlob(id); if (!b || gone) return null; const u = URL.createObjectURL(b); urls.set(id, u); return u; };
  /** a video element that shows clip c, muted. Where there is a picture of the clip the video itself is only opened when it is asked for: v.ready */
  const of = (c, cls = 'lib-thumb', { now = false } = {}) => {
    const v = h('video', { class: cls, muted: true, playsinline: true, preload: 'metadata', loop: true, poster: stills.get(c.id) || null, 'aria-hidden': 'true' }); v.muted = true; vids.add(v); let got = null;
    const load = () => (got ||= url(c.id, c.blob).then((u) => { if (u && !gone) v.src = `${u}#t=${startOf(c)}`; })); // (a video told to play before it has a source forgets it)
    Object.defineProperty(v, 'ready', { get: load });
    v.addEventListener('loadeddata', () => { if (stills.has(c.id)) return; try { const k = Math.min(1, 420 / Math.max(v.videoWidth, v.videoHeight)), cv = document.createElement('canvas'); cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); const u = cv.toDataURL('image/jpeg', 0.72); stills.set(c.id, u); if (c.id) keepStill(c.id, u); } catch { /* the video itself will do */ } }, { once: true });
    if (now) load(); else if (!stills.has(c.id)) kept.then(() => { if (gone) return; if (stills.has(c.id)) v.poster = stills.get(c.id); else load(); });
    return v;
  };
  return { of, url, still: (id) => stills.get(id) || null, dispose() { gone = true; for (const v of vids) { v.pause(); v.removeAttribute('src'); v.load(); } vids.clear(); for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); } };
}

/** The clip comes alive while a pointer rests on `b`, or a finger is held on it: sliding the finger sideways then goes through the swing. A held press is not a tap. */
export function alive(b, vids, { onHold = () => {} } = {}) {
  let t = 0, held = false, x0 = 0, at0 = 0; const V = () => [].concat(typeof vids === 'function' ? vids() : vids);
  const on = () => { b.classList.add('alive'); for (const v of V()) if (v.ready) v.ready.then(() => { if (b.classList.contains('alive')) v.play().catch(() => {}); }); else v.play().catch(() => {}); }, off = () => { clearTimeout(t); t = 0; b.classList.remove('alive', 'held'); for (const v of V()) v.pause(); };
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
  b.addEventListener('pointerdown', (e) => { held = false; x0 = e.clientX; if (e.pointerType !== 'mouse') t = setTimeout(() => { held = true; b.classList.add('held'); onHold(); on(); at0 = V()[0]?.currentTime || 0; }, 220); });
  b.addEventListener('pointermove', (e) => { if (!held) { if (t && Math.abs(e.clientX - x0) > 9) { clearTimeout(t); t = 0; } return; } const d = e.clientX - x0; if (Math.abs(d) < 12) return; for (const v of V()) if (v.duration) { v.pause(); const n = v.duration; v.currentTime = (((at0 + (d / (b.offsetWidth * 1.4)) * n) % n) + n) % n; } });
  for (const ev of ['pointerleave', 'pointerup', 'pointercancel']) b.addEventListener(ev, off);
  b.addEventListener('contextmenu', (e) => { if (held) e.preventDefault(); });
  b.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
