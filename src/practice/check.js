// One ball looked at: from the clip of a swing to the few numbers that are being worked on, with the picture that shows it. The analysis is the lesson's own
// (engine/analysis.js), asked for some sixty frames instead of all of them (engine/quick.js).
import { VideoSource } from '../engine/video.js';
import { openView, processSession } from '../engine/analysis.js';
import { notWhole, quickLooks } from '../engine/quick.js';
import { frameMotion } from '../engine/swingdetect.js';

/** The clip's clock can be up to a few tenths off the camera's: the moment the picture moves the most, looked for again in the clip itself */
async function settle(src, at) {
  const w = 60, h = Math.max(8, Math.round((60 * src.height) / src.width)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  const T = src.times, near = (t) => { let a = 0, b = T.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (T[m] <= t) a = m; else b = m - 1; } return a; }, st = Math.max(1, Math.round(src.fileFps / 30)); let prev = null, best = { e: 0, t: at.hit };
  for (let i = near(Math.max(0, at.hit - 0.45)), end = near(at.hit + 0.45); i <= end; i += st) {
    await src.drawFrame(i, g, w, h); const px = g.getImageData(0, 0, w, h).data, y = new Uint8Array(w * h); for (let k = 0, j = 0; j < y.length; k += 4, j++) y[j] = (px[k] * 77 + px[k + 1] * 151 + px[k + 2] * 28) >> 8;
    const m = frameMotion(y, prev, w, h); if (prev && m.e > best.e) best = { e: m.e, t: T[i] }; prev = y;
  }
  return { start: at.start + best.t - at.hit, hit: best.t };
}

/**
 * @param blob the clip @param o { view, hand, heightM, club, items: what to tell (fixes.js), at: { start, hit } seconds in the clip where the camera heard the
 *   swing, null for a video that was chosen: the swing is then looked for first, which takes longer; exact: the clip's clock is the camera's; signal, onProgress(0..1), onStage(words) }
 * @returns { vals: { fix id: number }, pics: { fix id: canvas }, why: null or 'swing', still: the hands never went up and down, so it was no swing at all }
 */
export async function checkSwing(blob, o) {
  const file = blob instanceof File ? blob : new File([blob], 'swing.mp4', { type: blob.type || 'video/mp4' }), told = o.at && await look(file, o);
  // a moment that turns out to be no swing: the clip is gone through once from end to end, and only then is it called nothing
  if (told && !told.why) return told; if (told) o.onStage?.('Looking for the swing'); const again = await look(file, { ...o, at: null }); if (again.why) again.still = !!told?.still && again.still !== false; return again;
}

async function look(file, { view, hand, heightM, club, items, at = null, exact = false, signal, onProgress = () => {}, onStage = () => {} }) {
  const follow = items.some((it) => it.club), from = at ? 0.08 : 0.3; let src = null, vs = null, scale = 1, times;
  try {
    if (at) { src = new VideoSource(file); await src.open(); times = src.times; at = exact ? at : await settle(src, at); }
    else {
      onStage('Looking for the swing'); vs = await openView(file, view, { kind: 'swing', captureFps: 'auto', signal, onProgress: (f) => onProgress(f * from) }); src = vs.src; scale = vs.timeScale; times = src.times.map((t) => t * scale);
      const low = vs.scan.drop?.low; at = { start: times[vs.scan.takeaway] ?? 0, hit: times[low ?? Math.round(vs.scan.takeaway + (vs.scan.end - vs.scan.takeaway) * 0.7)] ?? 0 };
    }
    onProgress(from); onStage(follow ? 'Checking, the club too' : 'Checking');
    const fps = src.fileFps / scale, q = quickLooks({ times, fps }, at), v = { view, file, src, scan: vs?.scan || { samples: [], drop: null, from: 0, takeaway: q.address, address: q.address }, window: q.window, addressFrame: q.address, timeScale: scale, seed: null };
    const R = await processSession({ kind: 'swing', hand, heightM, club, sameMoment: false, views: { [view]: v }, quick: { every: q.every, look: q.look, down: q.down, club: follow } }, { signal, onProgress: (f) => onProgress(from + (0.94 - from) * f) });
    const no = notWhole(R, view); if (no) return { vals: {}, pics: {}, why: 'swing', still: no === 'hands' }; const vals = {}, pics = {};
    for (const it of items) for (const [m, P] of it.at) { const x = R.metrics[m]?.values?.[P]; if (x && Number.isFinite(x.v) && x.conf >= (it.rough ? 0.12 : 0.28)) { vals[it.id] = x.v; it.seenAt = P; break; } }
    for (const it of items) if (vals[it.id] !== undefined) pics[it.id] = await picture(R, view, it, it.seenAt).catch(() => null);
    onProgress(1); return { vals, pics, why: null };
  } catch (e) {
    if (e?.name === 'AbortError') throw e; if (/swing|golfer|motion/i.test(e?.message || '')) return { vals: {}, pics: {}, why: 'swing' }; throw e;
  } finally { src?.dispose(); }
}

const TALL = 420, INK = '#FFFFFF', NOW = '#EF6B3E';
/** The moment that counts, with where it was at address as a dashed line and where it is now as a full one */
async function picture(R, view, it, P) {
  const V = R.views[view], tr = V?.tr, e = R.P[P], a = R.P.P1; if (!tr || !e) return null; const src = V.vs.src, k = Math.round(e.k), f = tr.lm[k], z = tr.lm[a ? Math.round(a.k) : V.addrK] || tr.lm[V.addrK]; if (!f) return null;
  const all = [f, z].filter(Boolean).flatMap((l) => [0, 11, 12, 15, 16, 23, 24, 27, 28].map((i) => l[i])), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), tall = Math.max(...ys) - Math.min(...ys);
  // cut to the golfer, three by four
  let H = Math.min(tr.H, tall * 1.42), W = Math.min(tr.W, H * 0.75); H = Math.min(H, W / 0.75); const cx = (Math.max(...xs) + Math.min(...xs)) / 2, x = Math.max(0, Math.min(tr.W - W, cx - W / 2)), y = Math.max(0, Math.min(tr.H - H, Math.max(...ys) + tall * 0.1 - H)), q = TALL / H, c = document.createElement('canvas'); c.width = Math.round(W * q); c.height = TALL; const g = c.getContext('2d');
  await src.exclusive(async () => { await src.seekFrame(tr.idx[k]); const s = tr.scale; g.drawImage(src.video, x / s, y / s, W / s, H / s, 0, 0, c.width, c.height); });
  const at = (p) => [(p[0] - x) * q, (p[1] - y) * q], m = (l, i, j) => at([(l[i][0] + l[j][0]) / 2, (l[i][1] + l[j][1]) / 2]), S = tall * q, line = (a1, b1, ink, dash) => { g.setLineDash(dash ? [9, 8] : []); g.lineCap = 'round'; for (const [w2, col] of [[7, 'rgba(18,17,15,0.45)'], [3.5, ink]]) { g.lineWidth = w2; g.strokeStyle = col; g.beginPath(); g.moveTo(...a1); g.lineTo(...b1); g.stroke(); } g.setLineDash([]); };
  const spot = (p, r, ink) => { for (const [w2, col] of [[7, 'rgba(18,17,15,0.45)'], [4, ink]]) { g.lineWidth = w2; g.strokeStyle = col; g.beginPath(); g.arc(...p, r, 0, 7); g.stroke(); } };
  const upright = (l, i, j, r) => { if (!z) return; const p = m(l, i, j), o = m(z, i, j); line([o[0], o[1] - S * 0.2], [o[0], o[1] + S * 0.2], INK, true); line([p[0], p[1] - S * 0.13], [p[0], p[1] + S * 0.13], NOW); spot(p, r, NOW); };
  const lead = R.hand === 'left' ? [12, 14, 16] : [11, 13, 15], back = R.hand === 'left' ? [11, 13, 15] : [12, 14, 16];
  if (it.mark === 'hip') { if (/Rot/.test(it.at[0][0])) line(at(f[23]), at(f[24]), NOW); else upright(f, 23, 24, S * 0.045); }
  else if (it.mark === 'head') { if (it.at[0][0] === 'headLift' && z) { const p = m(f, 7, 8), o = m(z, 7, 8), r = S * 0.075; line([o[0] - S * 0.24, o[1]], [o[0] + S * 0.24, o[1]], INK, true); line([p[0] - S * 0.15, p[1]], [p[0] + S * 0.15, p[1]], NOW); spot(p, r, NOW); } else upright(f, 7, 8, S * 0.075); }
  else if (it.mark === 'shoulders') line(at(f[11]), at(f[12]), NOW);
  else if (it.mark === 'arm') { const A = it.id === 'flying-elbow' ? back : lead; line(at(f[A[0]]), at(f[A[1]]), NOW); line(at(f[A[1]]), at(f[A[2]]), NOW); }
  else if (it.mark === 'back') line(m(f, 23, 24), m(f, 11, 12), NOW);
  else if (it.mark === 'hands') spot(m(f, 15, 16), S * 0.045, NOW);
  return c;
}
