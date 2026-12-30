// The golfer's body through the clip, found on the phone while the video can already be used: a first quick look at thirty or so frames, then the ones
// between them, again and again, so what is drawn gets closer to every frame the longer it runs. The same looks tell where the swing's positions are.
import { VideoSource, analysisSize } from '../../engine/video.js';
import { loadPose, detectPose, resetTracking } from '../../engine/pose.js';
import { findSwing } from '../../engine/track.js';
import { findStrike } from './ball.js';

const mid = (f, a, b, c) => (f[a][c] + f[b][c]) / 2;

/** The body between two frames it was found in: along the straight line, joint by joint. */
export function between(known, i, most = 12) {
  const a = known.get(i); if (a) return a; let lo = i, hi = i; while (lo >= i - most && !known.get(lo)) lo--; while (hi <= i + most && !known.get(hi)) hi++;
  const A = known.get(lo), B = known.get(hi); if (!A || !B) return null; const u = (i - lo) / (hi - lo); return A.map((p, j) => [p[0] + (B[j][0] - p[0]) * u, p[1] + (B[j][1] - p[1]) * u]);
}

const NAMES = { P1: 'Address', P3: 'Arms level, going back', P4: 'Top', P5: 'Arms level, coming down', P7: 'Impact', P9: 'Arms level, going through', P10: 'Finish' };
export const placeName = (id) => NAMES[id] || { P2: 'Shaft level, going back', P6: 'Shaft level, coming down', P8: 'Shaft level, going through' }[id] || id;

/**
 * The positions the body alone tells: address, the top, impact and the finish, and where the hands pass the height of the shoulders. samples: [{ i, lm, energy }]
 * @returns [{ id, i }] in order, or [] when there is no swing in it
 */
export function placesIn(samples, fps, ratio) {
  if (samples.filter((x) => x.lm).length < 12) return []; let r; try { r = findSwing(samples, 'fo', fps / (samples[1].i - samples[0].i), { kind: 'swing', ratio }); } catch { return []; } const d = r?.drop; if (!d) return [];
  const S = samples.filter((x) => x.lm), hands = ({ lm }) => mid(lm, 15, 16, 1), up = (x) => mid(x.lm, 11, 12, 1) - hands(x), part = (a, b) => S.filter((x) => x.i >= a && x.i <= b);
  const back = part(d.from, d.near), top = back.reduce((m, x) => (!m || up(x) > up(m) ? x : m), null), hit = d.low, out = [{ id: 'P1', i: r.address }], cross = (L, dir) => { for (let k = 1; k < L.length; k++) { const a = up(L[k - 1]), b = up(L[k]); if ((dir > 0 ? a < 0 && b >= 0 : a >= 0 && b < 0)) return Math.round(L[k - 1].i + ((L[k].i - L[k - 1].i) * -a) / (b - a || 1)); } return null; };
  if (!top) return []; const p3 = cross(part(r.address, top.i), 1), p5 = cross(part(top.i, hit), -1), p9 = cross(part(hit, r.end), 1);
  if (p3 != null) out.push({ id: 'P3', i: p3 }); out.push({ id: 'P4', i: top.i }); if (p5 != null) out.push({ id: 'P5', i: p5 }); out.push({ id: 'P7', i: hit }); if (p9 != null) out.push({ id: 'P9', i: p9 }); if (r.end > hit) out.push({ id: 'P10', i: r.end });
  return out.filter((x, k) => !k || x.i > out[k - 1].i);
}

/**
 * Look through a clip. onFound(i): a body for frame i, onPlaces(list): the positions (once, or again when they got better), onProgress(0..1), onSay(text)
 * @returns { known: Map frame -> 33 joints, run(), stop(), done }
 */
export function createBody(file, { onFound = () => {}, onPlaces = () => {}, onProgress = () => {}, onSay = () => {} } = {}) {
  const known = new Map(); let off = false, state = 'new', src = null, strike = null; // strike: the last frame the ball lies on, once it is looked for (or false)
  async function run(rest = () => false) {
    if (state !== 'new') return; state = 'busy';
    try {
      onSay('Getting ready to find you…'); await loadPose('heavy', () => {}); if (off) return; src = new VideoSource(file); await src.open(); if (off) return;
      const N = src.frameCount, { w, h } = analysisSize(src.width, src.height, 640), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }), tiny = document.createElement('canvas'); tiny.width = 48; tiny.height = Math.max(8, Math.round((48 * h) / w)); const tg = tiny.getContext('2d', { willReadFrequently: true });
      const samples = new Map(); let step = 1; while (N / step > 44) step *= 2; const first = step; let total = 0, count = 0; for (let q = first; q >= 1 && N / q <= 260; q /= 2) total = Math.ceil(N / q); total ||= Math.ceil(N / first);
      onSay('Finding you in every frame…');
      for (let q = first; q >= 1; q /= 2) {
        if (q !== first && N / q > 260) break; let hip = null, before = null; resetTracking();
        for (let i = 0; i < N; i += q) {
          if (off) return; while (rest() && !off) await new Promise((r) => setTimeout(r, 60)); // the golfer is moving through the video: out of the way
          if (samples.has(i)) { const o = samples.get(i).lm; if (o) hip = [mid(o, 23, 24, 0), mid(o, 23, 24, 1)]; continue; }
          await src.drawFrame(i, g, w, h); const r = detectPose(cv, hip, (1000 * q) / src.fileFps), lm = r ? r.lm : null; tg.drawImage(cv, 0, 0, tiny.width, tiny.height); const px = tg.getImageData(0, 0, tiny.width, tiny.height).data; let energy = 0; if (before) { for (let k = 0; k < px.length; k += 4) if (Math.abs(px[k] - before[k]) > 18) energy++; energy /= px.length / 4; } before = px;
          samples.set(i, { i, lm, energy }); if (lm) { hip = [mid(lm, 23, 24, 0), mid(lm, 23, 24, 1)]; known.set(i, lm.map((p) => [p[0], p[1], p[3]])); onFound(i); }
          onProgress(++count / total); await new Promise((r) => setTimeout(r, 0));
        }
        if (q === first && !known.size) { onSay('No golfer found in this video'); return; }
        if (N / q > 40 || q === 1) {
          const all = [...samples.values()].sort((a, b) => a.i - b.i), places = placesIn(all, src.fileFps, w / h), told = () => onPlaces(places.filter((x, k) => !k || x.i > places[k - 1].i).map((x) => ({ ...x, t: src.times[x.i] }))); if (!places.length) continue; if (strike === null) told();
          // the hands are lowest a moment before the club meets the ball: the ball itself says when
          const top = places.find((x) => x.id === 'P4'), hit = places.find((x) => x.id === 'P7'), body = top && between(known, top.i, 40); if (strike === null && hit && body) {
            const at = (j) => [body[j][0] * w, body[j][1] * h], tall = Math.abs((body[27][1] + body[28][1]) / 2 - (body[11][1] + body[12][1]) / 2) * h; strike = false; try { const r = await findStrike(async (i) => { while (rest() && !off) await new Promise((r) => setTimeout(r, 60)); await src.drawFrame(i, g, w, h); return g.getImageData(0, 0, w, h).data; }, { w, h, top: top.i, hit: hit.i, last: N - 1, floor: Math.min(at(25)[1], at(26)[1]), legs: [[25, 27], [26, 28], [29, 31], [30, 32]].map((q) => q.map(at)), r: 0.075 * tall }); if (r) strike = r.i; } catch { /* the hands have to do */ } if (off) return;
          }
          if (strike && hit && Math.abs(strike - hit.i) < 0.5 * Math.max(4, hit.i - top.i)) hit.i = strike; told();
        }
      }
    } catch (e) { onSay(e?.code === 'device' ? e.message : 'The body could not be read here'); console.warn('body', e); } finally { src?.dispose(); src = null; state = 'done'; onProgress(1); }
  }
  return { known, run, get busy() { return state === 'busy'; }, get done() { return state === 'done'; }, stop: () => { off = true; } };
}
