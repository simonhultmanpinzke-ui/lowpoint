// Pictures of one swing from start to finish, cut from the golfer's own video: one at every position and a few in between, so a finger can run
// through the swing on the lesson without the player. They are taken one by one while nobody waits, the positions first, and kept with the
// analysis for as long as the app has it.
import { toFrame } from '../../engine/steady.js';

const kept = new WeakMap(); // the analysis -> its pictures

/** What of the frame to show: the golfer and the club at every position, in a box of the shape asked for (width / height) */
function box(v, ks, src, shape) {
  const sc = v.tr.scale || v.tr.W / src.width; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (k, q) => { const [x, y] = toFrame(v.tr.cam?.[k], q[0], q[1]); if (!Number.isFinite(x + y)) return; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const k of ks) for (const q of v.tr.lm?.[k] || []) if ((q[3] ?? 1) > 0.3) add(k, q);
  const W = src.width, H = src.height; if (x1 <= x0) { x0 = 0; y0 = 0; x1 = W * sc; y1 = H * sc; }
  const body = y1 - y0; // the club swings above the head and past the feet: room for most of it, not for all of it
  x0 = (x0 - body * 0.16) / sc; x1 = (x1 + body * 0.16) / sc; y0 = (y0 - body * 0.2) / sc; y1 = (y1 + body * 0.1) / sc;
  let w = x1 - x0, h = y1 - y0; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; if (w / h < shape) w = h * shape; else h = w / shape;
  const q = Math.min(1, W / w, H / h); w *= q; h *= q;
  return [Math.max(0, Math.min(W - w, cx - w * 0.58)), Math.max(0, Math.min(H - h, cy - h / 2)), w, h]; // (a little to the right: the score stands on the left)
}

/**
 * @param R the analysis  @param stops [{ id }] the positions, in order
 * @returns { n, list: [{ x, url }] by x (0 = the first stop, n - 1 = the last), at(x): the nearest picture there is, on(f): f(picture) for every new one,
 *            of(id): Promise of a position's picture, run(may): takes what is missing while may() is true, done }
 */
export function swingFrames(R, stops, { shape = 1, side = 640 } = {}) {
  const had = kept.get(R); if (had) return had;
  const v = R.views[R.master] || Object.values(R.views)[0], src = v?.vs?.src, ev = (id) => (R.kind === 'swing' ? v.events?.P?.[id] : v.events?.phases?.[id]);
  const ids = stops.map((q) => q.id).filter((id) => v && Number.isFinite(ev(id)?.k)), n = ids.length, ks = ids.map((id) => Math.max(0, Math.min(v.tr.idx.length - 1, ev(id).k)));
  const list = [], subs = new Set(), wait = new Map(); let running = false, cut = null;
  const Ts = ids.map((id) => stops.find((q) => q.id === id).t), want = ks.map((k, i) => ({ x: i, k, id: ids[i], T: Ts[i] })); // then two pictures between every two positions, where the video has them
  for (let i = 0; i + 1 < n; i++) { const gap = ks[i + 1] - ks[i], m = Math.min(2, gap - 1); for (let j = 1; j <= m; j++) want.push({ x: i + j / (m + 1), k: Math.round(ks[i] + (gap * j) / (m + 1)), T: Ts[i] + ((Ts[i + 1] - Ts[i]) * j) / (m + 1) }); }
  const F = {
    ids, list, get n() { return n; }, get done() { return !want.length; },
    at(x) { let b = null, bd = Infinity; for (const p of list) { const d = Math.abs(p.x - x); if (d < bd) { bd = d; b = p; } } return b; },
    atTime(T) { let b = null, bd = Infinity; for (const p of list) { const d = Math.abs(p.T - T); if (d < bd) { bd = d; b = p; } } return b; },
    on(f) { subs.add(f); return () => subs.delete(f); },
    of(id) { const p = list.find((q) => q.id === id); if (p) return Promise.resolve(p); if (!ids.includes(id)) return Promise.resolve(null); return new Promise((res) => { if (!wait.has(id)) wait.set(id, []); wait.get(id).push(res); }); },
    async run(may = () => true) {
      if (running || !src) return; running = true; cut ||= box(v, ks, src, shape);
      try {
        while (want.length && may()) {
          const w = want[0], blob = await src.frameBlob(v.tr.idx[w.k], side, cut, 0.84); want.shift(); if (!blob) continue;
          const p = { ...w, url: URL.createObjectURL(blob) }; list.push(p); list.sort((a, b) => a.x - b.x); for (const f of subs) f(p); for (const f of wait.get(w.id) || []) f(p); wait.delete(w.id);
        }
      } catch { want.length = 0; for (const l of wait.values()) for (const f of l) f(null); wait.clear(); } // (the video went away: the lesson does without)
      running = false;
    },
  };
  kept.set(R, F); return F;
}
