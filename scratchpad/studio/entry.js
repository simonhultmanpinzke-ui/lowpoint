// The app plus test hooks: keep a finished analysis as JSON, and open the lesson on it again without analysing.
import '../../src/main.js';
import { VideoSource } from '../../src/engine/video.js';
import { state } from '../../src/ui/app.js';
import { saveLesson } from '../../src/ui/reveal.js';
import { unlockLesson } from '../../src/store/wallet.js';
const enc = (o) => JSON.stringify(o, (k, v) => {
  if (typeof v === 'function') return undefined;
  if (typeof v === 'number' && !Number.isFinite(v)) return Number.isNaN(v) ? '__NaN' : v > 0 ? '__Inf' : '__-Inf';
  if (ArrayBuffer.isView(v)) return Array.from(v);
  return v;
});
const dec = (s) => JSON.parse(s, (k, v) => (v === '__NaN' ? NaN : v === '__Inf' ? Infinity : v === '__-Inf' ? -Infinity : v));
window.__dump = () => {
  const R = state.result, views = {};
  for (const [k, v] of Object.entries(R.views)) {
    const { vs, tmap, tr, lift, ...rest } = v, { raw, heads, lmRaw, ...tr2 } = tr;
    const M = R.views[R.master];
    views[k] = { ...rest, tr: tr2, tmapPts: tmap ? M.t.map((t) => [t, tmap(t)]) : null, vsInfo: { addressFrame: vs.addressFrame, timeScale: vs.timeScale, window: vs.window, timeGuessed: vs.timeGuessed } };
  }
  return enc({ ...R, views });
};
window.__load = async (json, clips, extra = {}) => {
  const R = dec(json);
  for (const [k, v] of Object.entries(R.views)) {
    const b = await (await fetch(clips[k])).blob(), src = new VideoSource(new File([b], k + '.mp4', { type: 'video/mp4' }));
    await src.open();
    v.vs = { src, ...v.vsInfo, view: k };
    if (v.tmapPts) { const P = v.tmapPts; v.tmap = (t) => { let lo = 0, hi = P.length - 1; if (t <= P[0][0]) return P[0][1] + t - P[0][0]; if (t >= P[hi][0]) return P[hi][1] + t - P[hi][0]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] <= t) lo = m; else hi = m; } const u = (t - P[lo][0]) / (P[hi][0] - P[lo][0]); return P[lo][1] + u * (P[hi][1] - P[lo][1]); }; } else v.tmap = null;
  }
  state.kind = R.kind; state.hand = R.hand; state.club = R.club; state.result = R; state.diag = null; state.ws = null; state.stills = null; state.briefing = null; Object.assign(state, extra); state.files = {};
  const rec = saveLesson(state); if (!extra.free) unlockLesson(rec.id, 'indepth', 'pro');
  return Object.keys(R.views);
};
window.__state = state;
