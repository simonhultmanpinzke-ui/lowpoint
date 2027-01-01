// A clip that has been analysed already: its body, its clubhead and its positions, laid on the frames of its file, so self analysis has them at once.
import { bodyAt, seenPath } from '../overlay.js';
import { toFrame } from '../../engine/steady.js';
import { notInClip } from '../../engine/metrics.js';

const along = (xs, ys, x) => { let a = 0, b = xs.length - 1; if (x <= xs[0]) return ys[0]; if (x >= xs[b]) return ys[b]; while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; } return ys[a] + ((ys[b] - ys[a]) * (x - xs[a])) / (xs[b] - xs[a] || 1); };

/** @returns { known: Map frame -> 33 joints (0..1), club: Map frame -> the clubhead (0..1), flags: [{ id, t }] with t in the file } */
export function fromAnalysis(R, view) {
  const v = R.views[view], tr = v?.tr; if (!tr?.lm || view === 'oh') return null; const times = v.vs.src.times, at = (k, x, y) => { const [a, b] = toFrame(tr.cam?.[k], x, y); return [a / tr.W, b / tr.H]; }, known = new Map(), club = new Map(), sp = tr.club ? seenPath(v) : null;
  tr.idx.forEach((f, k) => { const b = bodyAt(tr, k); if (b?.[11] && b[12] && b[23] && b[24]) known.set(f, b.map((p) => (p ? [...at(k, p[0], p[1]), 1] : [0, 0, 0]))); if (sp?.[k]?.head && !tr.club[k]?.lost) club.set(f, at(k, ...sp[k].head)); });
  const files = tr.idx.map((i) => times[i]), pos = R.kind === 'swing' ? Object.entries(R.P || {}).filter(([p, e]) => Number.isFinite(e?.t) && !notInClip(R.P).includes(p)) : [];
  const flags = pos.map(([id, e]) => ({ id, t: along(v.t, files, v.tmap ? v.tmap(e.t) : e.t) })).sort((a, b) => a.t - b.t);
  return { known, club, flags };
}
