// Per-view processing: a fast scan to find the swing, then a dense pass with body + club tracking,
// then clean-up (left/right swap repair, zero-phase smoothing).
import { detectPose, resetTracking, LM } from './pose.js';
import { analysisSize } from './video.js';
import { BallSpot, toGray, sampler } from './club.js';
import { PutterTracker } from './putter.js';
import { shaftGeometry, shaftProfile, solveShaft, buildClub, armCapsules, inCaps, scenePlate, sceneCorrect } from './clubsolve.js';
import { HeadFinder, finderSize, golferPx, handsOf } from './clubhead.js';
import { shaftNear } from './clubmark.js';
import { sides } from './geometry.js';
import { medianFilter, lowpass, fillGaps, isNum, median } from '../util/math.js';
import { bodyPx, steadyHands, wristsTogether } from './hands.js';
import { handsSeen, lookAtArms } from './armeye.js';
import { lookAtJoints } from './joints.js';
import { ClubEye, clubAtAddress, lastAtRest } from './clubeye.js';
import { toSteady } from './steady.js';

const D2R = Math.PI / 180;

const yieldUI = () => new Promise((r) => setTimeout(r, 0));

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return { c, ctx };
}

/** What a clip can fail on, with a code the screen turns into words. */
export const clipError = (code, text) => Object.assign(new Error(text), { code });

/**
 * A clip no lesson can come from, told from the first look at it: nobody in it, or (for a full swing) hands that hardly leave
 * their place. The hands of a full swing travel about two lengths of the
 * upper body, those of a chip most of one; about a third of one is no swing.
 * A clip of someone standing still used to get a lesson and a score.
 */
export function clipProblem(samples, view, kind) {
  if (view === 'oh') return null;
  const seen = samples.filter((x) => x.lm);
  if (!seen.length || seen.length < 0.05 * samples.length) return 'no-golfer';
  if (kind !== 'swing') return null;
  const mid = (lm, a, b, c) => (lm[a][c] + lm[b][c]) / 2, torso = seen.map(({ lm }) => Math.hypot(mid(lm, 11, 12, 0) - mid(lm, 23, 24, 0), mid(lm, 11, 12, 1) - mid(lm, 23, 24, 1))).sort((x, y) => x - y)[seen.length >> 1] || 0.2;
  const far = [0, 1].map((c) => { const v = medianFilter(seen.map(({ lm }) => (mid(lm, 15, 16, c) - mid(lm, 23, 24, c)) / torso), 3); return Math.max(...v) - Math.min(...v); });
  return Math.hypot(...far) < 0.35 ? 'no-swing' : null;
}

/**
 * Which way round the golfer plays, off the quick look at a full swing: from behind, the side the toes and the face point to at
 * address; face on, the side the hands go to on the way to the top. A setting left on the wrong side made every number of the
 * lesson wrong. scan: from scanView. @returns 'right', 'left' or null (not clear)
 */
export function handSeen(scan, view, W = 1, H = 1) {
  const l = (scan?.samples || []).filter((x) => x.lm), mid = (v) => v.sort((a, b) => a - b)[v.length >> 1], m = (f, a, b, c) => (f[a][c] + f[b][c]) / 2; if (l.length < 8 || view === 'oh') return null;
  const torso = mid(l.map(({ lm }) => Math.hypot((m(lm, 11, 12, 0) - m(lm, 23, 24, 0)) * W, (m(lm, 11, 12, 1) - m(lm, 23, 24, 1)) * H))) / W, { address: a, top } = scan; let v = 0;
  if (view === 'dtl') {
    const near = l.filter((x) => Math.abs(x.i - a) <= 6 * Math.max(1, l[1].i - l[0].i)); if (near.length < 2) return null;
    const toes = mid(near.map(({ lm }) => m(lm, 31, 32, 0) - m(lm, 29, 30, 0))) / torso, face = mid(near.map(({ lm }) => lm[0][0] - m(lm, 23, 24, 0))) / torso; if (toes * face <= 0) return null; v = (toes + face) / 2;
  } else {
    if (!isNum(top) || !(top > a)) return null; const back = l.filter((x) => x.i > a + 0.4 * (top - a) && x.i <= top); if (back.length < 2) return null;
    v = -mid(back.map(({ lm }) => m(lm, 15, 16, 0) - m(lm, 23, 24, 0))) / torso;
  }
  return Math.abs(v) > 0.3 ? (v > 0 ? 'right' : 'left') : null;
}

/**
 * Fast scan of a whole clip at low resolution to find the motion and the address frame.
 * slow: how many times slower than life the file plays, when that is known.
 * @returns { samples:[{i, lm}], address:int, start:int, end:int, stride:int, slow: how many times slower it seems to play }
 */
export async function scanView(src, { view, kind = 'swing', slow = null, onProgress = () => {}, onFrame = null, signal, detect = detectPose } = {}) {
  const N = src.frameCount, usual = Math.max(1, Math.round(src.fileFps / 30));
  let stride = Math.max(usual, Math.ceil(N / 260));
  const { w, h } = analysisSize(src.width, src.height, 640);
  const { c, ctx } = makeCanvas(w, h);
  let box = null;
  const pass = async (from, to, stride, f0, f1) => {
    const samples = []; let prevGray = null, prevHip = null;
    resetTracking();
    for (let i = from; i < to; i += stride) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      await src.drawFrame(i, ctx, w, h);
      let pose = null;
      if (view !== 'oh') {
        pose = detect(c, prevHip, 1000 * stride / src.fileFps, box);
        if (pose) prevHip = [(pose.lm[23][0] + pose.lm[24][0]) / 2, (pose.lm[23][1] + pose.lm[24][1]) / 2];
      }
      // motion energy (used for the overhead view and as a backup)
      const g = toGray(ctx.getImageData(0, 0, w, h));
      let energy = 0;
      if (prevGray) { for (let p = 0; p < g.length; p += 7) energy += Math.abs(g[p] - prevGray[p]) > 18 ? 1 : 0; energy /= g.length / 7; }
      prevGray = g;
      samples.push({ i, lm: pose ? pose.lm : null, energy });
      if (onFrame) onFrame(c, w, h, pose ? pose.lm.map((p) => [p[0] * w, p[1] * h, p[2], p[3]]) : null);
      onProgress(Math.min(1, f0 + (f1 - f0) * ((i - from) / (to - from))));
      if (samples.length % 4 === 0) await yieldUI();
    }
    return samples;
  };
  const ratio = w / h, find = (S, st) => findSwing(S, view, src.fileFps / st, { kind, slow, ratio }), long = stride > 1.5 * usual;
  let samples = await pass(0, N, stride, 0, long ? 0.7 : 1);
  if (view !== 'oh') { box = groundOff(samples); if (box) samples = await pass(0, N, stride, 0.5, long ? 0.7 : 1); }
  const bad = clipProblem(samples, view, kind);
  if (bad) throw clipError(bad, bad === 'no-golfer' ? 'No golfer was found in this clip.' : 'Nothing in this clip moves like a swing.');
  let r = find(samples, stride);
  // A long clip is looked through in big steps, and a downswing at normal speed falls between two looks, or gets one or two, too few to tell how fast the film
  // plays: look again, closely, where the swing is, and wherever else the hands went up (of a practice swing and the shot, one alone may have shown its
  // fall). sec: a second of life in frames, no more of them than a fall this long can mean
  for (let t = 0; t < 2 && long; t++) {
    const d = r.drop, sec = d ? Math.min(src.fileFps * r.slow, Math.max(src.fileFps, 5 * (d.D + stride))) : 0, own = d && [Math.max(r.takeaway - 1.5 * sec, d.top - 4 * sec), Math.min(r.end + 0.5 * sec, d.low + 3 * sec)], seen = [];
    const up = t || (d && r.slow > 1 && d.D >= 6 * stride) ? [] : handsHigh(samples, ratio, src.fileFps).slice(-3).filter(([a, b]) => !(own && a + 2.5 * src.fileFps < own[1] && b - src.fileFps > own[0]));
    const parts = [...(own ? [own] : []), ...up].sort((x, y) => x[0] - y[0]).map(([a, b]) => [Math.max(0, Math.round(a)), Math.min(N, Math.round(b) + 1)]).map(([a, b]) => [a, b, Math.max(usual, Math.ceil((b - a) / 260))]).filter((x) => stride > 1.4 * x[2]);
    for (const [k, [a, b, s]] of parts.entries()) {
      const l = await pass(a, b, s, 0.7 + (0.3 * k) / parts.length, 0.7 + (0.3 * (k + 1)) / parts.length); if (l.length > 7) seen.push({ samples: l, stride: s, r: find(l, s) });
    }
    if (!seen.length) break;
    const w = (x) => x.r.drop?.w || 0, most = Math.max(...seen.map(w)); ({ samples, stride, r } = seen.filter((x) => w(x) >= 0.85 * most).at(-1)); // (of two alike, the last is the shot)
  }
  const short = kind === 'swing' && view !== 'oh' ? cutShort(samples, r.drop, ratio) : null;
  if (short) throw clipError(short, short === 'ends-early' ? 'The clip ends before the ball is hit.' : 'The clip starts when the swing is already under way.');
  return { ...r, samples, stride, w, h, box };
}

/**
 * On a sunny day the body model can take the golfer's shadow on the ground for the golfer: a body on its head, the feet of the two together. Then
 * the ground from the feet down is left out of what it is shown. @returns the part of the picture to look at, or null when all is well
 */
export function groundOff(samples) {
  const y = (f, a, b) => (f[a][1] + f[b][1]) / 2, l = samples.filter((x) => x.lm), down = l.filter(({ lm: f }) => y(f, 11, 12) > y(f, 23, 24) && y(f, 27, 28) < y(f, 23, 24)).map(({ lm: f }) => y(f, 23, 24)).sort((a, b) => a - b);
  return down.length >= 2 && down.length > 0.03 * l.length ? [0, 0, 1, Math.min(1, down[down.length >> 1] + 0.03)] : null;
}

/** A clip that stops with the hands still up at the top, or starts with them there: 'ends-early', 'starts-late' or null. drop: from handsDrop */
export function cutShort(samples, drop, ratio = 1) {
  if (drop) return drop.late ? 'starts-late' : null;
  const up = handsUp(samples, ratio).filter(isNum); if (up.length < 8) return null;
  const k = up.indexOf(Math.max(...up)), rise = up[k] - Math.min(...up.slice(0, k + 1)); return rise > 1 && up[k] - Math.min(...up.slice(k)) < 0.4 * rise ? 'ends-early' : null;
}

/** how high the hands are held above the hips in each look, in lengths of the upper body, up is up. ratio: the picture's width to its height, rate: looks a second */
function handsUp(samples, ratio = 1, rate = 30) {
  const F = samples.map(({ lm }) => lm && lm.map((p) => p && [p[0] * ratio, p[1], p[2], p[3]])), mid = (f, a, b, c) => (f[a][c] + f[b][c]) / 2, tall = F.map((f) => (f ? Math.hypot(mid(f, 11, 12, 0) - mid(f, 23, 24, 0), mid(f, 11, 12, 1) - mid(f, 23, 24, 1)) : NaN)), l = tall.filter(isNum).sort((x, y) => x - y), torso = l[l.length >> 1] || 0.2;
  // (a reading in which the body shrinks to nothing is no reading; where the two wrists are apart, the one that goes as hands go)
  const H = steadyHands(F.map((f, k) => (tall[k] >= 0.5 * torso ? f : null)), rate);
  return medianFilter(fillGaps(H.map((h, k) => (h ? (mid(F[k], 23, 24, 1) - h.p[1]) / torso : NaN))), 3);
}

/** Where in a scan the hands are up by the shoulders, with what comes before and after: [[from, to]...] in frames, for a film at normal speed */
function handsHigh(samples, ratio, fileFps) {
  const up = handsUp(samples, ratio), l = up.filter(isNum).sort((a, b) => a - b), low = l[Math.floor(l.length / 10)], high = l[l.length - 1], out = []; if (!(high - low > 0.7)) return out;
  samples.forEach(({ i }, k) => { if (!(up[k] > low + 0.55 * (high - low))) return; const p = out[out.length - 1]; if (p && i - p[1] < 2.5 * fileFps) p[1] = i; else out.push([i, i]); });
  return out.map(([a, b]) => [a - 2.5 * fileFps, Math.min(b, a + 5 * fileFps) + fileFps]);
}

/** Which shot of the film each look belongs to: where nearly all of the picture changes at once, another one begins (a title, an edited clip) */
function shots(samples) {
  let id = 0; return samples.map((x, k) => { if (k && x.energy > 0.2) { let m = 0.01; for (let j = Math.max(1, k - 4); j <= Math.min(samples.length - 1, k + 4); j++) if (j !== k) m = Math.max(m, samples[j].energy); if (x.energy > 4 * m) id++; } return id; });
}

/**
 * The downswing in a scan, whatever speed it plays at: the hands' long, fast fall from above the chest that ends at the ball. After the ball they
 * go up again, unless the clip stops there. A golfer who walks about, waggles or lets the club down after the finish makes no such fall.
 * ratio: the picture's width to its height, slow: how many times slower than life it may play, or a list of what it could be: how far the hands
 * can go between two looks depends on that too
 * @returns { from: the hands on their way up, top, near, low: about the ball (frames), depth, rise, D, U, T: frames the fall takes, the way up, and from
 *   there to the ball; late: the clip starts with the swing under way } or null (a chip, a putt, a clip that stops at the top)
 */
export function handsDrop(samples, fileFps = 30, { ratio = 1, slow = 1 } = {}) {
  if (samples.length < 8 || !samples.some((x) => x.lm)) return null;
  const all = [slow].flat().flatMap((t) => fallsAt(samples, fileFps, ratio, t)); if (!all.length) return null;
  // of two swings that look alike, the last is the shot: the practice swing comes before it. (Another one takes time to set up: what falls
  // right after the ball belongs to the same swing, a hand lost in the follow-through)
  const best = all.reduce((a, x) => (x.w > a.w ? x : a)), after = (x) => x.top > best.near && x.top - best.near < 5 * best.D;
  return all.filter((x) => x.w > 0.85 * best.w && !after(x)).reduce((a, x) => (x.low > a.low || (x.low === a.low && x.w > a.w) ? x : a));
}

/** every long fall of the hands in a scan of a film that plays slow times slower than life, and w: how much each looks like a downswing */
function fallsAt(samples, fileFps, ratio, slow) {
  const n = samples.length, one = samples[1].i - samples[0].i, up = handsUp(samples, ratio, (slow * fileFps) / one), at = (k) => samples[k].i, all = [], shot = shots(samples);
  for (let k = 1; k < n; k++) {
    if (!(up[k] < up[k - 1]) || (k < n - 1 && up[k] > up[k + 1])) continue; // the hands at their lowest
    let a = k, hi = up[k]; while (a > 0 && shot[a - 1] === shot[k] && up[a - 1] >= up[k] - 0.12) hi = Math.max(hi, up[--a]);
    let b = k, after = up[k]; while (b < n - 1 && shot[b + 1] === shot[k] && up[b + 1] >= up[k] - 0.12) after = Math.max(after, up[++b]);
    const d = hi - up[k], e = after - up[k]; if (d < 0.7) continue;
    let i = k; while (i > a && up[i] < hi - 0.15 * d) i--; let j = i; while (j < k && up[j] > hi - 0.85 * d) j++;
    if (one < 0.05 * fileFps && at(j) - at(i) < 0.055 * fileFps) continue; // no hands are that fast: the film jumps there
    let q = i; while (q > 0 && shot[q - 1] === shot[k] && up[q] > hi - 0.85 * d) q--; const rose = up[q] <= hi - 0.85 * d; let r = q; while (r < i && up[r] < hi - 0.15 * d) r++;
    // (a golfer who stops or pumps on the way down spends most of that time standing still: then by the last two thirds of the fall, which take 0.7 of it)
    let z = k; while (z > i && up[z] < hi - 0.35 * d) z--; const last = 1.43 * Math.max(one, at(j) - at(z)), all0 = at(j) - at(i), D = Math.max(1, all0 > 4 * last && all0 > last + 8 * one ? Math.round(last) : all0);
    const x = { from: at(q), top: at(i), near: at(j), low: at(k), depth: d, rise: e, D, U: rose ? at(r) - at(q) : null, T: rose ? at(k) - at(q) : null, late: !rose && up[q] > hi - 0.5 * d };
    // Past the ball the hands are up again by half of it in 1.25 times the time they took to come down (19 in 20 of 175 real swings: in under 2.4 times). A
    // golfer who stops at the ball and starts anew, or a film that is cut back to address, takes longer: that was not the shot
    let u = k; while (u < n && shot[u] === shot[k] && up[u] < up[k] + 0.5 * d) u++; const back = u < n && shot[u] === shot[k] ? (at(u) - at(j)) / Math.max(D, 0.12 * fileFps * slow) : 0;
    // (a fall in less time than life allows at this speed is a hand misread, on another golfer say, not a better swing)
    x.w = Math.min(d, e < 0.4 ? 0.5 * d : e) * Math.sqrt(d / Math.max(D, 0.12 * fileFps)) * (rose || up[q] <= hi - 0.5 * d ? 1 : 0.5) * Math.exp(-Math.max(0, dropOdds(x, fileFps, slow) - 0.7)) * Math.min(1, 2.4 / Math.max(back, 0.1)); all.push(x);
  }
  return all;
}

// files play four or eight times slower than life, hardly ever two or sixteen
const rarely = (times) => (times < 1.5 ? 0 : times < 3 ? 0.35 : times < 12 ? 0 : 0.35);
/**
 * How badly a playback speed fits a swing, going by how long the hands take up to the top and down to the ball in the file. In life (96
 * swings filmed at normal speed, tour players and beginners) the fall takes 0.15 s, the way up 0.31 and both with the turn between them
 * 0.77, give or take a third. drop: from handsDrop
 */
export function dropOdds(drop, fileFps, times) {
  // (a film that changes speed, or a golfer who stops at the top: then the two that agree, and where the way up and the fall do not, the fall, since the ball is what it is about)
  const f = (x, usual) => Math.log(Math.max(x, 0.5) / fileFps / usual), d = f(drop.D, 0.15), u = drop.U ? f(drop.U, 0.31) : d, t = drop.U ? f(drop.T, 0.77) : d, far = Math.abs(u - d) > 1.4, g = far ? d : Math.abs(t - u) > 1 && Math.abs(t - d) > 1 ? 0.64 * d + 0.36 * u : 0.37 * d + 0.21 * u + 0.42 * t;
  return Math.abs(g - Math.log(times)) + rarely(times);
}

/**
 * The swing in a scan of unknown speed. A file may play four or eight times slower than life, and what is a burst of motion, a
 * stop, a creep depends on that. Where the downswing is plain to see, it says how fast the file plays and where the swing is. Else (a
 * chip) the scan is read at each speed it could have, thirty looks a real second, and the speed at
 * which the downswing and the whole swing last as long as they do in life is the one. rate: samples a second of the file.
 */
export function findSwing(samples, view, rate, { kind = 'swing', slow = null, ratio = 1 } = {}) {
  if (view === 'oh' || kind === 'putt') return { ...findWindow(samples, view), slow: slow || 1 };
  const one = samples.length > 1 ? samples[1].i - samples[0].i : 1, tries = slow ? [slow] : [1, 2, 4, 8];
  const drop = handsDrop(samples, rate * one, { ratio, slow: tries });
  if (drop) {
    const shot = shots(samples), its = shot[samples.findIndex((x) => x.i === drop.low)]; samples = samples.filter((_, k) => shot[k] === its);
    const times = slow || [1, 2, 4, 8, 16].reduce((x, t) => (dropOdds(drop, rate * one, t) < dropOdds(drop, rate * one, x) ? t : x), 1); let m = Math.max(1, Math.round((rate * times) / 30)); while (m > 1 && samples.length / m < 24) m--;
    return { ...findWindow(m > 1 ? thin(samples, m) : samples, view, drop), slow: times, drop };
  }
  let best = null;
  for (const times of slow ? [slow] : [1, 2, 4, 8, 16]) {
    const m = Math.max(1, Math.round((rate * times) / 30)); if (best && m > 1 && samples.length / m < 24) break;
    const r = findWindow(m > 1 ? thin(samples, m) : samples, view);
    const err = slowOdds(times, (r.end - r.takeaway) / one / rate, r.downFrames > 0 ? r.downFrames / one / rate : null);
    if (!best || err < best.err) best = { ...r, slow: times, err };
  }
  const { err, ...r } = best;
  return r;
}

/**
 * How badly a playback speed fits a full swing: from the hands leaving the top to their lowest takes about 0.26 s in life for
 * nearly every golfer (tour players 0.2, slow amateurs 0.4), and the whole swing about 2 s.
 */
export function slowOdds(times, motionSec, downSec) {
  const off = (sec, usual) => Math.min(2, Math.abs(Math.log(sec / times / usual)));
  return rarely(times) + (downSec > 0 ? off(downSec, 0.26) : 0.4) + 0.5 * off(Math.max(0.01, motionSec), 2); // (the end of the swing is not sharp: the golfer goes on moving)
}

/** every m samples put together: the middle one of each reading */
function thin(samples, m) {
  const out = [], mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  for (let k = 0; k + m <= samples.length; k += m) {
    const g = samples.slice(k, k + m), has = g.filter((x) => x.lm), at = g[m >> 1];
    out.push({ i: at.i, energy: g.reduce((a, x) => a + x.energy, 0), lm: has.length ? has[0].lm.map((_, j) => (j < 33 ? [0, 1, 2, 3].map((c) => mid(has.map((x) => x.lm[j][c] ?? 0))) : null)) : null });
  }
  return out;
}

const REST = 6; // looks, thirty a real second: standing still at address, not turning round in a waggle
const AFTER = 48; // looks: the finish is held within this long after the ball
/** Find the main burst of hand motion relative to the hips, and the still address just before it. drop: the downswing, where it was found (handsDrop) */
export function findWindow(samples, view, drop = null) {
  const n = samples.length;
  const act = new Array(n).fill(0);
  // hands above the hips, in torso lengths of the clip (image y points down, so raised hands are negative)
  const lift = new Array(n).fill(NaN);
  const pos = new Array(n).fill(null);
  if (view !== 'oh') {
    // (a reading in which the body shrinks to nothing, or the hands that hold the club are far apart, is no reading)
    const tall = samples.map(({ lm }) => (lm ? Math.hypot((lm[11][0] + lm[12][0] - lm[23][0] - lm[24][0]) / 2, (lm[11][1] + lm[12][1] - lm[23][1] - lm[24][1]) / 2) : NaN)), usual = tall.filter(isNum).sort((x, y) => x - y), torso = usual[usual.length >> 1] || 0.2;
    let prev = null;
    for (let k = 0; k < n; k++) {
      const lm = samples[k].lm; act[k] = NaN;
      if (!lm || tall[k] < 0.5 * torso || Math.hypot(lm[15][0] - lm[16][0], lm[15][1] - lm[16][1]) > 0.6 * torso) continue;
      const p = [((lm[15][0] + lm[16][0]) / 2 - (lm[23][0] + lm[24][0]) / 2) / torso, ((lm[15][1] + lm[16][1]) / 2 - (lm[23][1] + lm[24][1]) / 2) / torso];
      act[k] = prev ? Math.hypot(p[0] - prev[0], p[1] - prev[1]) : 0; lift[k] = p[1]; pos[k] = prev = p;
    }
  } else {
    for (let k = 0; k < n; k++) act[k] = samples[k].energy;
  }
  const a = medianFilter(fillGaps(act.map((v) => (isNum(v) ? v : NaN))), 3);
  // the fastest moment, from places with their single jumps taken out: a reading that is off for one sample and back moves twice
  let fast = a;
  if (view !== 'oh') {
    const P = [0, 1].map((c) => medianFilter(fillGaps(pos.map((p) => (p ? p[c] : NaN))), 3)), v = P[0].map((x, k) => (k ? Math.hypot(x - P[0][k - 1], P[1][k] - P[1][k - 1]) : 0));
    if (v.some((x) => x > 0)) fast = medianFilter(v, 3);
  }
  const look = (f) => { let k = 0; while (k < n - 1 && samples[k + 1].i <= f) k++; return k; }, dA = drop ? look(drop.from) : 0, dB = drop ? look(drop.low) : n - 1;
  const peak = Math.max(...fast.slice(dA, dB + 1).filter(isNum));
  let pk = fast.indexOf(peak, dA);
  // largest cumulative burst
  const hi = peak * 0.12;
  let bestSum = -1, bS = pk, bE = pk;
  for (let k = 0; k < n; k++) {
    if (fast[k] < hi) continue;
    let e = k, sum = 0, gap = 0;
    while (e < n && gap <= 3) { if (fast[e] >= hi) { gap = 0; sum += fast[e]; } else gap++; e++; }
    e = e - gap - 1;
    if (sum > bestSum) { bestSum = sum; bS = k; bE = e; }
    k = e;
  }
  let s = drop ? dA : bS, e = drop ? dB : bE;
  const lo = peak * 0.035;
  // Walk back to the still address. The hands also stop for a moment at the top of the backswing, which
  // a slow-motion clip stretches over many frames; that stop has the hands above the middle of the
  // chest, and address never does, so a stop with raised hands is walked through.
  const raised = (k) => isNum(lift[k]) && lift[k] < -0.5;
  // (A film may show the way up, be cut back to address and show it again with the shot: no hands come down that far between two looks. It starts after that)
  let first = 0;
  if (drop) { const L = medianFilter(fillGaps(lift), 3), jump = Math.max(0.6, (1.75 * drop.depth * (samples[1].i - samples[0].i)) / Math.max(drop.D, 1)); for (let k = dA; k > 2 && !first; k--) if (L[k] - L[k - 1] > jump && L[k - 1] < -0.5 && L[k - 2] < -0.5 && L[k - 3] < -0.5) first = k; }
  while (s > first && (a[s - 1] > lo || raised(s - 1))) s--;
  // a slow-motion takeaway creeps: the hands leave address over many samples, each step under the
  // stillness line. Walk on back while they were still further from where the burst began (on their
  // way), and stop where they were holding still
  if (view !== 'oh' && pos[s]) {
    const px = medianFilter(fillGaps(pos.map((p) => (p ? p[0] : NaN))), 3), py = medianFilter(fillGaps(pos.map((p) => (p ? p[1] : NaN))), 3);
    let kk = s, miss = 0, dBest = 0;
    for (let k = s - 1; k >= first && pos[k]; k--) {
      const d = Math.hypot(px[k] - px[s], py[k] - py[s]);
      if (d > dBest + 0.006) { dBest = d; kk = k; miss = 0; } else if (++miss > 2) break;
    }
    s = kk;
  }
  while (e < n - 1 && a[e + 1] > lo && !(drop && e - dB >= AFTER)) e++;
  // address = stillest sample in the stretch before the takeaway
  let addr = Math.max(first, s - 1), best = Infinity;
  for (let k = Math.max(first, s - 12); k < s; k++) { const v = (a[k] || 0) + (a[k + 1] || 0); if (v < best) { best = v; addr = k; } }
  if (s - addr > 3) addr = s - 1;
  // A golfer who presses forward or waggles stops for a moment before the club goes back, with the club away from the ball. Address is
  // where they last stood still for a while: when that last stop is a short one and there is a real one within a second or so before it, that one
  const rest = (k) => { let i = k; while (i >= 0 && isNum(a[i]) && a[i] <= lo && !raised(i)) i--; return k - i; };
  if (view !== 'oh') {
    const last = rest(Math.max(0, s - 1));
    if (last < REST) for (let k = s - 1 - last; k > Math.max(first, s - 40); k--) { const r = rest(k); if (r >= REST && r >= 2 * last) { addr = k - Math.min(2, r >> 2); break; } if (r) k -= r - 1; }
  }
  // the downswing in file frames, for the playback speed: the lowest the hands get between two highs, the top and the finish, is
  // about impact. The hands may hang at the top for a while: the downswing starts where they last were about as high
  let downFrames = null, topAt = null;
  if (view !== 'oh') {
    const up = medianFilter(fillGaps(lift), 3), after = new Array(n).fill(Infinity); for (let k = Math.min(n - 1, e); k >= addr; k--) after[k] = Math.min(up[k], after[k + 1] ?? Infinity);
    let kLow = -1, deep = 0, high = Infinity, top = 0, best = -Infinity; for (let k = addr; k <= e; k++) { high = Math.min(high, up[k]); const v = up[k] - Math.max(high, after[k]); if (drop ? k === dB : v > 0.3 && v + up[k] > best) { best = v + up[k]; deep = drop ? up[k] - high : v; kLow = k; top = high; } }
    if (kLow > 0) { let kTop = kLow; while (kTop > addr && up[kTop] > top + 0.03 * deep) kTop--; topAt = samples[kTop].i; downFrames = samples[kLow].i - samples[kTop].i; }
  }
  return {
    address: samples[addr].i,
    takeaway: samples[Math.max(0, s)].i,
    start: samples[Math.max(0, addr - 3)].i,
    from: first ? samples[first].i : 0, // the film is cut here: what came before is of another moment
    end: samples[Math.min(n - 1, e + 4)].i,
    motionPeak: samples[pk].i,
    downFrames,
    top: topAt, // the frame the hands are highest before the downswing: where the club is marked at the top
  };
}

/**
 * Suggest the club line at address from the body: the shaft runs from the hands down to the ground,
 * on the side the golfer faces, so the search is only over lines that do that. Each candidate is scored
 * with the shaft detector's piecewise line contrast along its whole length (a phone clip's shaft is a
 * pixel or two wide and broken by compression and by the legs behind it), with the golfer's arms masked
 * and lines that lie along a leg (trouser edges) set aside.
 * @param f landmarks at address in analysis pixels ([x, y, z, visibility], MediaPipe order)
 * @param o { view: 'fo'|'dtl', hand: 'right'|'left', kind: 'swing'|'putt' }
 * @returns { grip, head, score, theta } in analysis pixels, or null
 */
export function suggestClub(gray, W, H, f, o = {}) {
  if (!f) return null;
  const S = sampler(gray, W, H);
  const P = (j) => f[j];
  const d = (a, b) => Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]);
  const vis = (j) => P(j)[3] ?? 1;
  // stature on screen, from the legs (segment lengths survive the knee flex) and the trunk
  const legs = (d(23, 25) + d(25, 27) + d(24, 26) + d(26, 28)) / 2;
  const mid = (a, b) => [(P(a)[0] + P(b)[0]) / 2, (P(a)[1] + P(b)[1]) / 2];
  const sh = mid(11, 12), hp = mid(23, 24);
  const stat = Math.max(legs / 0.49, Math.hypot(sh[0] - hp[0], sh[1] - hp[1]) / 0.3);
  if (!(stat > 20)) return null;
  // the grip: through the palms, a little past the wrists along the forearms
  const wl = Math.max(0.05, vis(15)), wr = Math.max(0.05, vis(16));
  const wrist = [(P(15)[0] * wl + P(16)[0] * wr) / (wl + wr), (P(15)[1] * wl + P(16)[1] * wr) / (wl + wr)];
  const elb = mid(13, 14);
  const fl = Math.hypot(wrist[0] - elb[0], wrist[1] - elb[1]) || 1;
  const G = [wrist[0] + ((wrist[0] - elb[0]) / fl) * 0.035 * stat, wrist[1] + ((wrist[1] - elb[1]) / fl) * 0.035 * stat];
  // the ground under the club: the feet's lowest points; face on the clubhead sits nearer the camera
  // than the feet (lower on screen), down the line about level with them
  const feet = Math.max(...[27, 28, 29, 30, 31, 32].map((j) => P(j)[1]));
  const band = o.view === 'fo' ? [feet - 0.05 * stat, feet + 0.12 * stat] : o.view === 'dtl' ? [feet - 0.14 * stat, feet + 0.07 * stat] : [feet - 0.14 * stat, feet + 0.12 * stat];
  // which way the golfer faces (down the line the club points that way from the hands)
  const ear = mid(7, 8), toe = mid(31, 32), heel = mid(29, 30);
  const faceX = 0.6 * Math.sign(P(0)[0] - ear[0]) + 0.4 * Math.sign(toe[0] - heel[0]);
  let lo = 15, hi = 165;
  if (o.view === 'fo') { lo = 55; hi = 125; } else if (o.view === 'dtl') { if (faceX > 0.15) { lo = 12; hi = 88; } else if (faceX < -0.15) { lo = 92; hi = 168; } }
  const caps = armCapsules(f);
  const legSegs = [[23, 25], [25, 27], [24, 26], [26, 28]].map(([a, b]) => [P(a), P(b)]);
  const w = Math.max(1.5, 0.006 * stat);
  const nSeg = 12;
  const score = (th, b) => {
    const c = Math.cos(th), s = Math.sin(th), nx = -s, ny = c;
    const ox = G[0] + nx * b, oy = G[1] + ny * b;
    const rEnd = ((band[0] + band[1]) / 2 - oy) / s;
    const r0 = 0.06 * stat;
    // hands to clubhead is about half the golfer's height (a putter or wedge less, a driver more)
    if (!(rEnd > 0.2 * stat && rEnd < 0.9 * stat)) return { v: -1 };
    let acc = 0, valid = 0;
    for (let g = 0; g < nSeg; g++) {
      let m = 0, l = 0, p = 0, n = 0, out = false;
      for (let q = 0; q < 4; q++) {
        const r = r0 + ((g * 4 + q) / (nSeg * 4 - 1)) * (rEnd - r0);
        const x = ox + c * r, y = oy + s * r;
        const vm = S(x, y), vl = S(x + nx * w, y + ny * w), vp = S(x - nx * w, y - ny * w);
        if (vm !== vm || vl !== vl || vp !== vp) { out = true; break; }
        if (inCaps(caps, x, y)) continue;
        m += vm; l += vl; p += vp; n++;
      }
      if (out || n < 3) continue;
      m /= n; l /= n; p /= n;
      acc += Math.max(0, Math.abs(m - (l + p) / 2) - 0.6 * Math.abs(l - p)); valid++;
    }
    let v = acc / Math.max(valid, nSeg * 0.5);
    // a line that lies along a leg is most likely a trouser edge
    for (const [A, B] of legSegs) {
      const ang = Math.abs(((Math.atan2(B[1] - A[1], B[0] - A[0]) - th + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const along = Math.min(ang, Math.PI - ang);
      if (along > 0.14) continue;
      const dist = (Q) => Math.abs((Q[0] - ox) * nx + (Q[1] - oy) * ny);
      if ((dist(A) + dist(B)) / 2 < 0.035 * stat) v *= 0.4;
    }
    return { v, rEnd, c, s, nx, ny, ox, oy };
  };
  let best = { v: -1 };
  const bMax = 0.05 * stat, bStep = Math.max(1, w * 0.8);
  for (let deg = lo; deg <= hi; deg += 1) {
    const th = deg * D2R;
    for (let b = -bMax; b <= bMax; b += bStep) {
      const r = score(th, b);
      if (r.v > best.v) best = { ...r, th, b };
    }
  }
  for (let deg = -0.8; deg <= 0.8; deg += 0.2) {
    const th = best.th + deg * D2R;
    for (let b = best.b - bStep; b <= best.b + bStep; b += bStep / 3) {
      const r = score(th, b);
      if (r.v > best.v) best = { ...r, th, b };
    }
  }
  if (!(best.v > 0)) return null;
  // where the line ends: the last strong piece inside the ground band, else the middle of the band
  const { c, s, nx, ny, ox, oy } = best;
  const rLo = (band[0] - oy) / s, rHi = (band[1] - oy) / s;
  let rHead = best.rEnd, lastStrong = -1;
  const step = Math.max(1, 0.01 * stat);
  for (let r = Math.max(0.3 * best.rEnd, 0.1 * stat); r <= rHi; r += step) {
    let m = 0, l = 0, p = 0, n = 0;
    for (let t = -1; t <= 1; t++) {
      const x = ox + c * (r + t * step / 2), y = oy + s * (r + t * step / 2);
      const vm = S(x, y), vl = S(x + nx * w, y + ny * w), vp = S(x - nx * w, y - ny * w);
      if (vm !== vm || vl !== vl || vp !== vp) continue;
      m += vm; l += vl; p += vp; n++;
    }
    if (!n) break;
    m /= n; l /= n; p /= n;
    if (Math.abs(m - (l + p) / 2) - 0.6 * Math.abs(l - p) > 0.5 * best.v) lastStrong = r;
  }
  if (lastStrong >= rLo && lastStrong <= rHi) rHead = lastStrong;
  const grip = [ox - c * 0.04 * stat, oy - s * 0.04 * stat];
  const head = [ox + c * rHead, oy + s * rHead];
  return { grip, head, score: best.v, theta: best.th / D2R };
}

/** The golfer's height on the picture w x h and the part of it the club can be in, off the quick look at the clip (scanView), or null */
function golferIn(scan, window, w, h) {
  const l = (scan?.samples || []).filter((x) => x.lm && x.i >= window.start && x.i <= window.end).map((x) => x.lm.map((p) => [p[0] * w, p[1] * h, p[2], p[3]])); if (l.length < 4) return null;
  const S = bodyPx(l), q = (a, u) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b[Math.round(u * (b.length - 1))]; }, X = l.flatMap((f) => [f[15][0], f[16][0]]), Y = l.flatMap((f) => [f[15][1], f[16][1]]);
  return S > 20 ? { S, box: [q(X, 0.02) - 0.95 * S, q(Y, 0.02) - 0.95 * S, q(X, 0.98) + 0.95 * S, q(Y, 0.98) + 0.95 * S] } : null;
}

/** The body between two looks at it: a smooth curve through the readings, joint by joint. Nothing is made up over more than a quarter of a second, or before the first look and after the last. */
export function fillBetween(lm, world, t) {
  const K = []; lm.forEach((f, k) => { if (f) K.push(k); });
  for (let q = 0; q + 1 < K.length; q++) {
    const a = K[q], b = K[q + 1], T = t[b] - t[a]; if (b - a < 2 || T > 0.25) continue; const z = K[q - 1] ?? a, y = K[q + 2] ?? b;
    for (const [L, vis] of [[lm, true], [world, false]]) {
      if (![z, a, b, y].every((k) => L[k])) continue;
      // how fast it goes at either end: from the reading before to the one after, as far as those are near enough to say
      const pace = (l, m, r, j, c) => { const u = t[m] - t[l], v = t[r] - t[m]; if (!(u > 0)) return v > 0 ? (L[r][j][c] - L[m][j][c]) / v : 0; if (!(v > 0)) return (L[m][j][c] - L[l][j][c]) / u; return ((L[m][j][c] - L[l][j][c]) / u * v + (L[r][j][c] - L[m][j][c]) / v * u) / (u + v); };
      const V = L[a].map((p, j) => [0, 1, 2].map((c) => [pace(z, a, b, j, c), pace(a, b, y, j, c)]));
      for (let k = a + 1; k < b; k++) {
        const u = (t[k] - t[a]) / T, u2 = u * u, u3 = u2 * u, A = 2 * u3 - 3 * u2 + 1, B = u3 - 2 * u2 + u, C = 3 * u2 - 2 * u3, D = u3 - u2;
        L[k] = L[a].map((p, j) => { const o = [0, 1, 2].map((c) => A * p[c] + B * T * V[j][c][0] + C * L[b][j][c] + D * T * V[j][c][1]); if (vis) o.push(Math.min(p[3], L[b][j][3])); return o; });
      }
    }
  }
}

/**
 * Dense pass over the window: body pose every frame, club or putter tracking when seeded.
 * @param seed { kind:'club'|'putter', ...points in SOURCE pixels, at frame seed.frame }
 * @param net the clubhead finder (clubnet.js), for a full swing: the club is then looked for in every frame and needs no marks. scan: from scanView; address: the frame before the swing starts
 * @param armNet the arm reader (armeye.js) and which way the golfer plays: the arms are then looked at up close as well; jointNet: and by a third (joints.js)
 * @param look (frame) => is the body model asked about it? The rest are filled in between the ones it was (a quick check: quick.js). Every frame when not given
 */
export async function trackView(src, { view, window, seed, maxSide = 1280, onProgress = () => {}, signal, every = 1, headFs = 0, onFrame = null, onClub = null, net = null, scan = null, address = null, look = null, armNet = null, jointNet = null, hand = 'right' }) {
  const { w, h, s } = analysisSize(src.width, src.height, maxSide);
  const { c, ctx } = makeCanvas(w, h);
  const i0 = Math.max(0, window.start), i1 = Math.min(src.frameCount - 1, window.end);
  const idx = [];
  for (let i = i0; i <= i1; i += every) idx.push(i);
  const lm = [], world = [], club = [], spot = [], prof = [];
  resetTracking();
  // a full swing: the club is found by looking at every picture afterwards (clubeye.js); while the clip is read, small copies are kept
  const near = net && headFs > 0 && idx.length >= 12 ? golferIn(scan, window, w, h) || { S: 0.6 * h, box: null } : null, eye = near && new ClubEye({ W: w, H: h, ...near }), tiny = eye && !eye.one ? makeCanvas(eye.w2, eye.h2) : null; if (tiny) tiny.ctx.imageSmoothingQuality = 'high';
  const own = eye && seed?.auto === false && seed.grip && seed.head ? seed : null; if (eye) seed = null; // the club as the golfer put it right by hand
  let prefer = seed && seed.grip && seed.kind !== 'putter-oh' ? { hands: [(seed.grip[0] * s) / w, (seed.grip[1] * s) / h] } : null, prevGray = null;
  const needGray = !!seed;
  const seedK = seed ? Math.max(0, idx.findIndex((i) => i >= seed.frame)) : -1;
  const isOH = seed?.kind === 'putter-oh';
  // the shaft (full swing and putting from the side): every frame is scored for every direction from
  // the hands and the whole clip is solved afterwards (clubsolve.js). Recent frames are kept, small,
  // to tell lines in the scene from the shaft.
  let shaft = null;
  const ring = [];
  // frames spread through the clip, for the scene without the club (scenePlate)
  const plateEvery = Math.max(1, Math.floor(idx.length / 21)), plate = [];
  // the marks: the top of the grip, the middle of the clubhead, and the end of the shaft (found beside the head when only the head is marked)
  const mk = seed && !isOH ? { grip: seed.grip.map((v) => v * s), head: seed.head.map((v) => v * s), end: seed.hosel ? seed.hosel.map((v) => v * s) : null } : null;
  // the clubhead finder (clubhead.js) looks at the same pictures, a little smaller. It needs two things first: the scene
  // without the golfer, from frames spread through the clip, and the club's length on screen at the marked frame
  let finder = null, small = null, heads = null;
  if (mk && headFs > 0 && idx.length >= 12) {
    const z = finderSize(w, h); small = z.W === w && z.H === h ? null : makeCanvas(z.W, z.H); if (small) small.ctx.imageSmoothingQuality = 'high';
    const grey = () => { if (!small) return toGray(ctx.getImageData(0, 0, w, h)); small.ctx.drawImage(c, 0, 0, z.W, z.H); return toGray(small.ctx.getImageData(0, 0, z.W, z.H)); };
    const P = []; for (let q = 0; q < 21; q++) { await src.drawFrame(idx[Math.floor(((q + 0.5) * idx.length) / 21)], ctx, w, h); P.push(new Uint8ClampedArray(grey())); if (q % 6 === 5) await yieldUI(); }
    await src.drawFrame(idx[seedK], ctx, w, h);
    const p0 = detectPose(c, prefer, 1000 * every / src.fileFps, scan?.box), g0 = grey(), q = z.W / w; resetTracking();
    if (p0) {
      const f = p0.lm.map((p) => [p[0] * z.W, p[1] * z.H, p[2], p[3]]), hd = handsOf(f), mark = mk.head.map((v) => v * q);
      const L = Math.hypot(mark[0] - hd[0], mark[1] - hd[1]);
      if (L > 40) {
        finder = new HeadFinder({ W: z.W, H: z.H, plate: P, L, fs: headFs, seedK, view });
        const m = finder.snap(g0, f, mark[0], mark[1]); finder.L = Math.hypot(m[0] - hd[0], m[1] - hd[1]);
        heads = { W: z.W, H: z.H, q: w / z.W, L: finder.L, mark: m, seedK, grey, S: golferPx(f, view) };
        if (!mk.end) { const e = shaftNear(g0, z.W, z.H, hd, m, heads.S, view); if (e) mk.end = e.map((v) => v / q); }
      }
    }
  }
  if (mk) {
    const { grip } = mk, head = mk.end || mk.head, L0 = Math.hypot(head[0] - grip[0], head[1] - grip[1]);
    shaft = { grip, head, L0, theta0: (Math.atan2(head[1] - grip[1], head[0] - grip[0]) * 180) / Math.PI, geo: shaftGeometry(L0) };
  }
  // the overhead putter tracker runs forward from the seed and backward over the frames before it
  const grays = new Map();
  let tracker = null, spotter = null, seenK = -1;
  for (let k = 0; k < idx.length; k++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const asked = !look || look(idx[k]);
    if (!asked && !eye) { lm.push(null); world.push(null); continue; }
    await src.drawFrame(idx[k], ctx, w, h);
    let pose = null;
    if (view !== 'oh' && asked) { pose = detectPose(c, prefer, (1000 * every * (k - seenK)) / src.fileFps, scan?.box); seenK = k; }
    if (pose) {
      prefer = [(pose.lm[23][0] + pose.lm[24][0]) / 2, (pose.lm[23][1] + pose.lm[24][1]) / 2];
      lm.push(pose.lm.map((p) => [p[0] * w, p[1] * h, p[2], p[3]]));
      world.push(pose.world);
    } else { lm.push(null); world.push(null); }
    if (eye) { if (tiny) { tiny.ctx.drawImage(c, 0, 0, eye.w2, eye.h2); eye.keep(toGray(tiny.ctx.getImageData(0, 0, eye.w2, eye.h2))); } else eye.keep(toGray(ctx.getImageData(0, 0, w, h))); }
    if (onFrame) onFrame(c, w, h, lm[k]); // to look at only: the picture and the points are the tracker's own
    if (needGray) {
      const g = toGray(ctx.getImageData(0, 0, w, h));
      if (k === seedK) {
        if (isOH) tracker = makeTracker(seed, s, w, h);
        else spotter = new BallSpot({ W: w, H: h, grip: seed.grip.map((v) => v * s), head: seed.head.map((v) => v * s) });
      }
      if (spotter) spot[k] = spotter.sample(g);
      if (shaft) {
        const hp = lm[k] ? handsPoint(lm[k]).p : null;
        prof[k] = hp ? shaftProfile(g, w, h, hp, shaft.geo, ring, armCapsules(lm[k])) : null;
        if (hp) { ring.unshift({ g: new Uint8ClampedArray(g), hands: hp }); if (ring.length > 40) ring.pop(); }
        if (k % plateEvery === plateEvery >> 1 && plate.length < 21) plate.push(new Uint8ClampedArray(g));
      }
      if (finder) finder.push(small ? heads.grey() : g, lm[k] ? lm[k].map((p) => [p[0] / heads.q, p[1] / heads.q, p[2], p[3]]) : null);
      if (isOH) {
        if (k <= seedK) grays.set(k, g);
        if (tracker && k >= seedK) club[k] = tracker.step(g, prevGray, null, 0);
      }
      prevGray = g;
    }
    onProgress(((eye ? 0.8 : 1) * (k + 1)) / idx.length);
    if (k % 3 === 0) await yieldUI();
  }
  if (look) fillBetween(lm, world, idx.map((i) => src.times[i]));
  if (eye && lm.some(Boolean)) {
    onClub?.(); // the body is read, now the club
    // a phone held in the hand moves too: that is taken out first, and everything from here on lies in the address picture (cam says where it is in the others)
    const k0 = Math.max(0, address == null ? 0 : idx.findIndex((i) => i >= address)), low = scan?.drop?.low, cam = await eye.steady(lm, headFs, k0, { until: isNum(low) ? idx.findIndex((i) => i >= low) + Math.round(0.03 * headFs) : Infinity, pause: yieldUI }), lay = (k, p) => (cam?.[k] ? toSteady(cam[k], p[0], p[1]) : p); if (cam) lm.forEach((f, k) => { if (f) lm[k] = f.map((p) => [...lay(k, p), p[2], p[3]]); });
    const arms = armNet ? { hand, S: bodyPx(lm) || eye.S } : null; if (arms) arms.E = await lookAtArms(eye, armNet, lm, { ...arms, fs: headFs, signal, pause: yieldUI, onProgress: (f) => onProgress(0.8 + (jointNet ? 0.04 : 0.08) * f) });
    // (for the arms as they are drawn: onpicture.js. The hands the club is looked for from stay with the first two)
    if (arms?.E && jointNet) arms.third = await lookAtJoints(eye, jointNet, lm, arms.E, { ...arms, fs: headFs, signal, pause: yieldUI, onProgress: (f) => onProgress(0.84 + 0.04 * f) });
    const held = arms?.E && handsSeen(lm, arms.E, { fs: headFs, S: arms.S, view, hand }); if (arms) arms.hands = held;
    const E = await eye.look(net, lm, headFs, { arms: held, signal, pause: yieldUI, onProgress: (f) => onProgress(arms ? 0.88 + 0.12 * f : 0.8 + 0.2 * f) }), H = eye.hands, px = (p, k = k0) => lay(k, p.map((v) => v * s)), kA = own ? k0 : lastAtRest(E, k0, headFs, eye.S, view);
    const at = own ? { grip: px(own.grip), head: px(own.head), hosel: null, conf: 1, L: Math.hypot(...px(own.head).map((v, c) => v - (H[k0] || px(own.grip))[c])) } : clubAtAddress(E, H, kA, headFs, eye.S);
    const kT = own?.top ? Math.max(0, idx.findIndex((i) => i >= own.top.frame)) : 0, top = own?.top?.grip && own.top.head ? { k: kT, grip: px(own.top.grip, kT), head: px(own.top.head, kT) } : null;
    const L = at?.L || 0.52 * eye.S, h0 = H[kA] || H.find(Boolean), grip = at?.grip || h0, head = at?.hosel || at?.head || [h0[0], h0[1] + L];
    heads = { W: w, H: h, q: 1, L, mark: at?.head || null, sure: at ? Math.min(1, at.conf / 0.3) : 0, seedK: kA, S: median(lm.slice(Math.max(0, kA - 5), kA + 6).filter(Boolean).map((f) => golferPx(f, view))) || eye.S, E, eye: true, at: eye, grip: eye.grip, own: !!own };
    shaft = { grip, head, L0: Math.hypot(head[0] - grip[0], head[1] - grip[1]), theta0: (Math.atan2(head[1] - grip[1], head[0] - grip[0]) * 180) / Math.PI };
    if (at) for (let k = 0; k < idx.length; k++) spot[k] = eye.patch(k, at.head, Math.max(8, 0.13 * Math.hypot(at.head[0] - grip[0], at.head[1] - grip[1])), 17);
    return { view, W: w, H: h, scale: s, idx, fileTimes: idx.map((i) => src.times[i]), lm, world, cam, raw: { lm: lm.map((f) => f && f.map((p) => p.slice())), world: world.map((f) => f && f.map((p) => p.slice())) }, heads, arms, club: null, spot: at ? spot : null, prof: null, shaft, seedK: kA, seedKind: 'club', pin: top, address: at };
  }
  if (isOH && tracker && seedK > 0) {
    const back = makeTracker(seed, s, w, h);
    let pg = null;
    for (let k = seedK; k >= 0; k--) {
      const g = grays.get(k);
      const r = back.step(g, pg, null, 0);
      if (k < seedK) club[k] = r;
      pg = g;
    }
  }
  if (shaft && plate.length >= 7) sceneCorrect(prof, scenePlate(plate), w, h, shaft.geo, (k) => armCapsules(lm[k]));
  if (finder) { heads.E = finder.finish(); heads.S = finder.S || heads.S; delete heads.grey; }
  plate.length = 0;
  grays.clear();
  ring.length = 0;
  if (shaft) delete shaft.geo;
  // the club marked at the top of the swing (optional): its frame in the track and its line in analysis pixels
  let pin = null;
  if (shaft && seed.top && seed.top.grip && seed.top.head && Number.isFinite(seed.top.frame)) {
    const k = idx.findIndex((i) => i >= seed.top.frame);
    const grip = seed.top.grip.map((v) => v * s), head = seed.top.head.map((v) => v * s);
    const L = Math.hypot(head[0] - grip[0], head[1] - grip[1]);
    if (k >= 0 && Number.isFinite(L) && L > 2) pin = { k, grip, head, theta: (Math.atan2(head[1] - grip[1], head[0] - grip[0]) * 180) / Math.PI, len: L / shaft.L0 };
  }
  return {
    view, W: w, H: h, scale: s, idx,
    fileTimes: idx.map((i) => src.times[i]),
    lm, world, raw: { lm: lm.map((f) => f && f.map((p) => p.slice())), world: world.map((f) => f && f.map((p) => p.slice())) }, heads, club: isOH ? club : null, spot: seed && !isOH ? spot : null, prof: shaft ? prof : null, shaft,
    seedK, seedKind: seed?.kind || null, pin,
  };
}

// When the shaft points towards the lens, the wrist centres can sit a
// full hand behind the grip. Use the paired index landmarks only where
// they agree. Preserve the solved far end and its original uncertainty.
export function refineShortGrip(club, lm, L0) {
  for (let k = 0; k < club.length; k++) {
    const c = club[k], f = lm[k];
    if (!c || c.pinned || !(c.len < .45) || !f) continue;
    const a = f[19], b = f[20];
    if (!(a?.[3] > .5 && b?.[3] > .5) ||
        Math.hypot(a[0]-b[0],a[1]-b[1]) > .08*L0) continue;
    const p = [(a[0]+b[0])/2,(a[1]+b[1])/2];
    const d = Math.hypot(p[0]-c.grip[0],p[1]-c.grip[1])/L0;
    if (!(d > 0 && d < .18)) continue;
    const w = Math.min(1, (.45-c.len)/.2, (.18-d)/.05);
    const grip = p.map((x,j)=>c.grip[j]+w*(x-c.grip[j]));
    const dx = c.head[0]-grip[0], dy = c.head[1]-grip[1];
    if (Math.hypot(dx,dy) < 2) continue;
    const angle = Math.atan2(dy,dx)*180/Math.PI;
    c.theta = angle + 360*Math.round((c.theta-angle)/360);
    c.len = Math.hypot(dx,dy)/L0;
    c.grip = grip;
    c.hands = grip.slice();
  }
}

/**
 * The shaft through the clip from the per-frame scores (after the body is smoothed, so the shaft hangs
 * from the same hands that are drawn). kImp: impact frame if already known, or -1.
 */
export function solveClubTrack(tr, { fs, mode = 'swing', kImp = -1, impTol = 40, hand = 'right' } = {}) {
  if (!tr.prof || !tr.shaft || !tr.lm.some(Boolean)) return tr;
  const S = sides(hand), lm = tr.lm;
  const xy = (f, j) => [f[j][0], f[j][1]];
  const mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
  // test hook: the solver's inputs, so a clip can be replayed outside the browser (scratchpad/r22/replay.mjs)
  if (globalThis.__lpKeepSolve) {
    globalThis.__lpSolveIn = JSON.stringify({ view: tr.view, seedK: tr.seedK, shaft: { ...tr.shaft, geo: undefined }, fs, mode, kImp, impTol, hand,
      lm: lm.map((f) => f && f.map((p) => p.slice(0, 4).map((v) => Math.round(v * 100) / 100))),
      prof: tr.prof.map((p) => p && { hands: p.hands, sc: Array.from(p.sc, (v) => Math.round(v * 1e4) / 1e4), off: Array.from(p.off, (v) => Math.round(v * 10) / 10), ext: Array.from(p.ext, (v) => Math.round(v * 10) / 10) }) });
  }
  const sol = solveShaft(tr.prof, {
    theta0: tr.shaft.theta0, seedK: tr.seedK, kImp, impTol, fs, view: tr.view, pin: mode === 'swing' ? tr.pin : null,
    arms: (k) => (lm[k] ? {
      leadFore: [xy(lm[k], S.leadEl), xy(lm[k], S.leadWr)],
      trailFore: [xy(lm[k], S.trailEl), xy(lm[k], S.trailWr)],
      leadArm: [xy(lm[k], S.leadSh), xy(lm[k], S.leadWr)],
      swing: [mid(lm[k], S.leadSh, S.trailSh), handsPoint(lm[k]).p],
      legs: [[xy(lm[k], 23), xy(lm[k], 25)], [xy(lm[k], 25), xy(lm[k], 27)], [xy(lm[k], 24), xy(lm[k], 26)], [xy(lm[k], 26), xy(lm[k], 28)]],
    } : null),
    L0: tr.shaft.L0,
  });
  const handsAt = (k) => (lm[k] ? handsPoint(lm[k]).p : null);
  const { grip, L0, theta0 } = tr.shaft;
  const hs = handsAt(tr.seedK) || tr.prof[tr.seedK]?.hands || grip;
  const u0 = [Math.cos((theta0 * Math.PI) / 180), Math.sin((theta0 * Math.PI) / 180)];
  const sH = Math.max(0, Math.min(0.35 * L0, (hs[0] - grip[0]) * u0[0] + (hs[1] - grip[1]) * u0[1]));
  tr.club = buildClub(tr.prof, sol, { L0, sH, fs, mode, hands: handsAt, view: tr.view, seedK: tr.seedK, theta0, kImp, pin: mode === 'swing' ? tr.pin : null });
  tr.clubL0 = L0;
  tr.wristsFixed = wristsToGrip(tr.lm, tr.club, S, L0, fs);
  // face on, the top of the grip is read off the hand dots (the drawn wrists), see gripToHands
  if (tr.view === 'fo' && mode === 'swing') tr.gripAnchored = gripToHands(tr.lm, tr.club, S, L0, { seedK: tr.seedK, grip0: grip });
  if (tr.view === 'dtl' && mode === 'swing') refineShortGrip(tr.club, lm, L0);
  tr.clubSolve = { theta: Array.from(sol.theta), q: Array.from(sol.q) };
  delete tr.prof; // large, and not needed once solved
  return tr;
}

/**
 * The hands hold the grip. In the blur of the downswing the body model can lose a wrist (most often the
 * trail one, dropped onto the hip) while the shaft is plain to see: where the shaft was clearly seen
 * and a wrist sits well off it, the wrist is brought onto the shaft at the spot along it where that
 * wrist usually sits in this clip. Frames where the wrist is near the grip are left alone; in between
 * the two are blended so nothing jumps. A frame where the shaft was a blur borrows the confidence of a
 * well-seen frame a few hundredths of a second away, fading with the distance: the shaft showing for one
 * frame in the middle of the downswing used to put the wrist on it for that frame alone, and the dot
 * jumped there and back. Returns how many wrist positions were moved.
 */
export function wristsToGrip(lm, club, S, L0, fs = 60) {
  const lim = 0.12 * L0, n = lm.length;
  let moved = 0;
  const cf = (c) => (c && c.hands && c.conf >= 0.35 ? Math.min(1, (c.conf - 0.35) / 0.25 + 0.4) : 0);
  const R = Math.max(2, Math.round(0.06 * (fs > 0 ? fs : 60)));
  const conf = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let best = cf(club[k]);
    for (let i = Math.max(0, k - R); i <= Math.min(n - 1, k + R); i++) if (i !== k) best = Math.max(best, cf(club[i]) * (1 - Math.abs(i - k) / (R + 1)));
    conf[k] = best;
  }
  for (const j of [S.leadWr, S.trailWr]) {
    // where along the shaft (from the hands point, towards the head) this wrist sits when it is on the grip
    const along = [];
    for (let k = 0; k < n; k++) {
      const c = club[k], f = lm[k];
      if (!c || !f || !c.hands || c.conf < 0.35) continue;
      const u = [c.head[0] - c.grip[0], c.head[1] - c.grip[1]], L = Math.hypot(u[0], u[1]);
      if (!(L > 1)) continue;
      const dx = f[j][0] - c.hands[0], dy = f[j][1] - c.hands[1];
      if (Math.hypot(dx, dy) < 0.6 * lim) along.push((dx * u[0] + dy * u[1]) / L);
    }
    if (along.length < 5) continue;
    along.sort((a, b) => a - b);
    const a0 = along[along.length >> 1];
    for (let k = 0; k < n; k++) {
      const c = club[k], f = lm[k];
      if (!c || !f || !c.hands || !(conf[k] > 0)) continue;
      const u = [c.head[0] - c.grip[0], c.head[1] - c.grip[1]], L = Math.hypot(u[0], u[1]);
      if (!(L > 1)) continue;
      const d = Math.hypot(f[j][0] - c.hands[0], f[j][1] - c.hands[1]);
      const w = Math.max(0, Math.min(1, (d - 0.6 * lim) / (0.4 * lim))) * conf[k];
      if (!(w > 0)) continue;
      const tx = c.hands[0] + (u[0] / L) * a0, ty = c.hands[1] + (u[1] / L) * a0;
      f[j][0] += w * (tx - f[j][0]); f[j][1] += w * (ty - f[j][1]);
      moved++;
    }
  }
  return moved;
}

/**
 * Face on, the top of the grip is placed from the hand dots. Both hands hold the grip with the lead hand
 * on top, so the club hangs from the dots: the shaft runs through the middle of the two wrists, and the
 * top of the grip sits just past the lead wrist, by as much as it did in the frame where the golfer
 * marked it. The shaft's solved direction and on-screen length are kept. The sideways offset the shaft
 * detector measured is kept only where the shaft was plainly seen, and then only within a few
 * centimetres of the dots: in the blur of the downswing it was carried over from frames before and left
 * the grip a little off the hands. A wrist the body model lost (far from the other, much less visible)
 * is left out. Returns how many frames were placed.
 */
export function gripToHands(lm, club, S, L0, { seedK = 0, grip0 = null } = {}) {
  const n = Math.min(lm.length, club.length);
  if (!(L0 > 1) || !n) return 0;
  const fin = (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const dirOf = (c) => {
    const d = sub(c.head, c.grip), L = Math.hypot(d[0], d[1]);
    return L > 1 ? { u: [d[0] / L, d[1] / L], L } : null;
  };
  // the dots to hang the club from in frame k: { H (between the hands), A (the lead wrist, or where it
  // would be from the trail one) }
  let gap = 0.06 * L0; // lead to trail wrist along the shaft (px), from the marked frame below
  const handsAt = (k, u) => {
    const f = lm[k];
    if (!f) return null;
    const a = f[S.leadWr], b = f[S.trailWr];
    const okA = fin(a), okB = fin(b);
    if (!okA && !okB) return null;
    const va = okA ? a[3] ?? 1 : 0, vb = okB ? b[3] ?? 1 : 0;
    if (okA && okB && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.22 * L0) return { H: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], A: [a[0], a[1]] };
    // one wrist is off on its own: keep the one the body model was surer of
    if (okA && (!okB || va >= 0.6 * vb)) return { H: [a[0] + (u[0] * gap) / 2, a[1] + (u[1] * gap) / 2], A: [a[0], a[1]] };
    return { H: [b[0] - (u[0] * gap) / 2, b[1] - (u[1] * gap) / 2], A: [b[0] - u[0] * gap, b[1] - u[1] * gap] };
  };
  // how far past the lead wrist the top of the grip was marked (along the shaft), and the hands' spread
  const k0 = Math.max(0, Math.min(n - 1, seedK | 0));
  let m = 0.03 * L0;
  const c0 = club[k0], f0 = lm[k0], d0 = c0 && fin(c0.grip) && fin(c0.head) ? dirOf(c0) : null;
  if (d0 && f0 && fin(f0[S.leadWr]) && fin(f0[S.trailWr])) {
    const g = dot(sub(f0[S.trailWr], f0[S.leadWr]), d0.u);
    if (g > 0 && g < 0.15 * L0) gap = g;
  }
  if (d0 && f0 && fin(f0[S.leadWr])) m = dot(sub(f0[S.leadWr], fin(grip0) ? grip0 : c0.grip), d0.u);
  m = Math.max(-0.02 * L0, Math.min(0.08 * L0, m));
  let placed = 0;
  for (let k = 0; k < n; k++) {
    const c = club[k];
    if (!c || c.pinned || !fin(c.grip) || !fin(c.head)) continue;
    const d = dirOf(c);
    if (!d) continue;
    const hp = handsAt(k, d.u);
    if (!hp) continue;
    const { u, L } = d, nn = [-u[1], u[0]];
    // where the solved line passed the hands, held close to the dots; nearer still where it was faint
    const seen = Math.max(0, Math.min(1, ((c.conf ?? 0) - 0.2) / 0.4));
    const lim = (0.008 + 0.017 * seen) * L0;
    const ref = fin(c.hands) ? c.hands : c.grip;
    const b = Math.max(-lim, Math.min(lim, dot(sub(ref, hp.H), nn)));
    const O = [hp.H[0] + nn[0] * b, hp.H[1] + nn[1] * b];
    const along = dot(sub(hp.A, O), u) - m;
    c.grip = [O[0] + u[0] * along, O[1] + u[1] * along];
    c.head = [c.grip[0] + u[0] * L, c.grip[1] + u[1] * L];
    // When the wrists overlap or cross, the lead dot can be on the
    // head side of the hands. The butt must still extend behind them.
    // Infer a conservative overhang from the address wrist spacing,
    // tapering in with wrist uncertainty. Do not move the solved hosel.
    const a=lm[k][S.leadWr], bWr=lm[k][S.trailWr];
    if (k !== k0 && fin(a) && fin(bWr) && Math.hypot(...sub(a,bWr)) < .22*L0) {
      const weak = Math.max(0,Math.min(1,(.6-Math.min(a[3]??1,bWr[3]??1))/.3));
      const shoulder = lm[k][S.leadSh];
      const raised = fin(shoulder) ? Math.max(0,Math.min(1,(shoulder[1]-O[1])/(.15*L0))) : 0;
      const behind = Math.min(.05*L, Math.max(.03*L, gap/2));
      const extra = weak * raised * seen * Math.min(.1*L0, Math.max(0, along + behind));
      if (extra > 0) {
        c.grip = c.grip.map((v,j)=>v-u[j]*extra);
        c.buttExtension = extra;
        c.len = (L+extra)/L0;
      }
    }
    c.hands = O;
    placed++;
  }
  return placed;
}

function handsPoint(f) {
  const a = f[LM.lwr], b = f[LM.rwr];
  const va = a[3], vb = b[3];
  const wa = Math.max(0.05, va), wb = Math.max(0.05, vb);
  return { p: [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)], conf: Math.max(va, vb) };
}

function makeTracker(seed, s, w, h) {
  return new PutterTracker({ W: w, H: h, heel: seed.heel.map((v) => v * s), toe: seed.toe.map((v) => v * s), ball: seed.ball.map((v) => v * s) });
}

// ---------- clean-up ----------

const ARM_PAIRS = [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22]];
const LEG_PAIRS = [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];

function groupCost(a, b, pairs, swap) {
  let s = 0;
  for (const [l, r] of pairs) {
    const al = a[l], ar = a[r], bl = swap ? b[r] : b[l], br = swap ? b[l] : b[r];
    s += Math.hypot(al[0] - bl[0], al[1] - bl[1]) + Math.hypot(ar[0] - br[0], ar[1] - br[1]);
  }
  return s;
}

// Look for a pair that reversed while the corresponding elbows or knees
// continued on the same side. Require a second reversal closing the run.
export function repairDetachedPairs(lm, world, fs) {
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const cost=(a,b,j,cross)=>dist(a[j],b[j+Number(cross)])+dist(a[j+1],b[j+Number(!cross)]);
  for (const j of [11,23]) {
    let start=null;
    for(let k=1;k<lm.length;k++){
      const a=lm[k-1], b=lm[k];
      if(![a,b].every(f=>[j,j+1].every(i=>f[i]?.[3]>=.5))) { start=null; continue; }
      if(!(cost(a,b,j,true)<.4*cost(a,b,j,false))) continue;
      if(cost(a,b,j+2,true)<.6*cost(a,b,j+2,false)) { start=null;continue; }
      if(start!==null && k-start<=fs*.25) {
        let direct=0, flipped=0,seen=0;
        for(let i=start;i<k;i++){
          const f=lm[i];
          for(const side of [0,1]) {
            if(!(f[j+2+side]?.[3]>=.5)) continue;
            direct+=dist(f[j+side],f[j+2+side]);
            flipped+=dist(f[j+1-side],f[j+2+side]);
            seen++;
          }
        }
        if(seen>=(k-start)*.5 && flipped<direct*.85) {
          for(let i=start;i<k;i++) for(const f of [lm[i],world[i]]) if(f) [f[j],f[j+1]]=[f[j+1],f[j]];
          start=null;
          continue;
        }
      }
      start=k;
    }
  }
}

/** Repair sudden left/right swaps of arms or legs (a known failure in side views). */
export function repairSwaps(lm, world) {
  for (let k = 1; k < lm.length; k++) {
    if (!lm[k] || !lm[k - 1]) continue;
    for (const pairs of [ARM_PAIRS, LEG_PAIRS]) {
      const keep = groupCost(lm[k - 1], lm[k], pairs, false);
      const swp = groupCost(lm[k - 1], lm[k], pairs, true);
      if (swp < keep * 0.45) {
        // Fingers and toes may reverse together behind the body. If
        // every distal pair is lost, require the two well-observed
        // proximal pairs to support changing the entire limb identity.
        const prev=lm[k-1],next=lm[k],core=pairs.slice(0,2);
        const reliable=(f,i)=>Number.isFinite(f[i]?.[3])&&f[i][3]>=.5&&f[i][3]<=1;
        const lost=(f,i)=>!Number.isFinite(f[i]?.[3])||f[i][3]<=.15||f[i][3]>1;
        if(core.every(pair=>pair.every(i=>reliable(prev,i)&&reliable(next,i)))&&
           pairs.slice(2).every(pair=>pair.every(i=>lost(prev,i)||lost(next,i)))&&
           groupCost(prev,next,core,true)>=groupCost(prev,next,core,false))continue;
        for (const [l, r] of pairs) {
          [lm[k][l], lm[k][r]] = [lm[k][r], lm[k][l]];
          if (world[k]) [world[k][l], world[k][r]] = [world[k][r], world[k][l]];
        }
      }
    }
  }
}

/**
 * From the front a golfer's feet stand side by side and never change places, but the body model may give one leg the other's name from somewhere in the swing on, and in slow motion the two
 * glide over to each other in a tenth of a second, with no jump for the check above to see. Each ankle is held against where the two stood while the club went back: where they are nearer to each
 * other's place the legs are named back, and on the way over they are taken from the pictures before and after. Returns how many pictures were named back
 */
export function legsKeepSides(lm, world, fs) {
  const n = lm.length, S = bodyPx(lm), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s[s.length >> 1]; }, sure = (f) => Math.min(f[27][3], f[28][3]) >= 0.5;
  const early = lm.slice(0, Math.max(3, Math.round(0.4 * n))).filter(sure), [A, B] = [27, 28].map((j) => [0, 1].map((c) => mid(early.map((f) => f[j][c])))), sep = early.length > 2 ? d(A, B) : 0;
  if (!(sep > 0.1 * S)) return 0; // (side by side enough to be told apart)
  const own = lm.map((f) => (sure(f) ? (d(f[27], B) + d(f[28], A) - d(f[27], A) - d(f[28], B)) / (2 * sep) : NaN)), over = new Uint8Array(n); // 1: each on its own place, -1: on the other's
  for (let k = 0, st = 0; k < n; k++) { if (own[k] < -0.25) st = 1; else if (own[k] > 0.25) st = 0; over[k] = st; }
  let m = 0; const reach = Math.max(1, Math.round(0.12 * fs)), put = (f, a, b) => { if (f?.[a] && f[b]) [f[a], f[b]] = [f[b], f[a]]; };
  for (let a = 0; a < n; a++) {
    if (!over[a]) continue; let b = a; while (b + 1 < n && over[b + 1]) b++;
    let as = 0, not = 0; for (let k = a; k <= b; k++) { const f = lm[k]; for (const j of [25, 27, 29, 31]) { put(f, j, j + 1); put(world[k], j, j + 1); } as += d(f[23], f[25]) + d(f[24], f[26]); not += d(f[24], f[25]) + d(f[23], f[26]); m++; }
    const hips = not < as; if (hips) for (let k = a; k <= b; k++) { put(lm[k], 23, 24); put(world[k], 23, 24); }
    // on the way over they are nobody's
    for (const at of [a, b + 1]) {
      if (at <= 0 || at >= n) continue; let i = at - 1, k = at; while (i > 0 && at - i < reach && !(Math.abs(own[i]) > 0.8)) i--; while (k < n - 1 && k - at < reach && !(Math.abs(own[k]) > 0.8)) k++;
      for (let q = i + 1; q < k; q++) for (const F of [lm, world]) for (let j = hips ? 23 : 25; j <= 32; j++) { const x = F[i]?.[j], y = F[k]?.[j]; if (x && y && F[q]?.[j]) F[q][j] = x.map((v, c) => v + ((y[c] - v) * (q - i)) / (k - i)); }
    }
    a = b;
  }
  return m;
}

/**
 * From behind the golfer has their back to the phone once they are through the ball, left-handed or right-handed: the left hip is the one on the left, and a hip line that has opened does not
 * close again in a tenth of a second. Where the body model says it does, it has taken the back for the front, and the names are put back until it comes to its senses; the legs, which it may
 * trade on their own, each go by the side the feet stood on just before. Returns how many pictures were named back
 */
export function finishKeepsSides(lm, world, fs) {
  const n = lm.length, S = bodyPx(lm), reach = Math.max(2, Math.round(0.12 * fs)), wide = (f, j) => f[j + 1][0] - f[j][0], hand = (k) => [0, 1].map((c) => { const v = []; for (let q = Math.max(0, k - 2); q <= Math.min(n - 1, k + 2); q++) v.push(lm[q][15][c] + lm[q][16][c]); return v.sort((x, y) => x - y)[v.length >> 1] / 2; });
  if (n < 5) return 0; const span = lm.map((f) => Math.abs(wide(f, 23))).sort((a, b) => a - b)[Math.floor(0.9 * n)], TF = 0.023 * S, TH = Math.max(TF, 0.35 * span); // (this far apart a pair can be told: the hips a third of the way round)
  let hit = 1, best = -1; const by = Math.max(1, Math.round(0.02 * fs)), at = lm.map((_, k) => hand(k)); for (let k = by; k < n - by; k++) { const a = at[k - by], b = at[k + by], v = Math.hypot(a[0] - b[0], a[1] - b[1]); if (v > best) { best = v; hit = k; } }
  const put = (k, js) => { for (const F of [lm, world]) for (const j of js) if (F[k]?.[j] && F[k][j + 1]) [F[k][j], F[k][j + 1]] = [F[k][j + 1], F[k][j]]; };
  const between = (i, k, js) => { for (let q = i + 1; q < k; q++) for (const F of [lm, world]) for (const s of js) for (const j of [s, s + 1]) { const x = F[i]?.[j], y = F[k]?.[j]; if (x && y && F[q]?.[j]) F[q][j] = x.map((v, c) => v + ((y[c] - v) * (q - i)) / (k - i)); } };
  // the picture near q, looking back (-1) or ahead (1), from where the pair is no longer coming apart: the end of the way over
  // a pair (told by its first joint j) that lay one way round at i and lies the other way round in a run of pictures: named back there, and on the way over taken from the pictures before and after
  const back = (j, js, side, i, end, T) => { let m = 0, was = i; const full = (q, d) => { for (let u = 0; u < reach && lm[q + d] && Math.abs(wide(lm[q + d], j)) > Math.abs(wide(lm[q], j)) + 0.002 * S; u++) q += d; return q; }; for (let k = i + 1; k <= end; k++) { const w = side * wide(lm[k], j); if (w > T) { was = k; continue; } if (w >= -T) continue; let b = k, last = k; while (b < end && !(side * wide(lm[b + 1], j) > T)) { b++; if (side * wide(lm[b], j) < -T) last = b; } if (b === end) last = b; for (let q = k; q <= last; q++) { put(q, js); m++; } if (k - was <= reach) between(full(was, -1), full(k, 1), js); if (last < b && b < n - 1) between(full(last, -1), full(b + 1, 1), js); k = was = b; } return m; };
  let m = 0;
  for (let k = hit, open = -1; k < n; k++) {
    const w = wide(lm[k], 23); if (w > TH) { open = k; continue; } if (!(w < -TH && open >= 0 && k - open <= Math.max(2, Math.round(0.1 * fs)))) continue;
    const feet = lm.slice(Math.max(hit, open - reach), open + 1).map((f) => wide(f, 27)).sort((a, b) => a - b), side = feet[feet.length >> 1]; m = Math.max(1, back(23, [23], 1, open, n - 1, TH)); if (Math.abs(side) > TF) m = Math.max(m, back(27, [25, 27, 29, 31], Math.sign(side), open, n - 1, TF)); break;
  }
  return m;
}

/**
 * Shoulders (and hips) on their own: at the top of the backswing the two dots sit almost on top of each other
 * and the model hands them back the wrong way round, sometimes for a long stretch and without a jump big enough
 * for the whole-arm check above. Each frame is either as read or swapped; the cheapest path through the swing is
 * taken, where a frame costs how far the pair moved from the frame before, and calling a frame swapped costs
 * more the further apart its two dots are. Frame 0, at address, is as read.
 */
export function repairPairSwaps(lm, world, pair = [11, 12], useDepth = false) {
  const n = lm.length;
  if (n < 3) return 0;
  const [l, r] = pair;
  // A non-finite coordinate would poison both DP states for the
  // remainder of the swing. Restart after a missing pair.
  const valid=f=>[l,r].every(j=>Number.isFinite(f?.[j]?.[0])&&Number.isFinite(f[j][1]));
  if(!lm.every(valid)){
    let count=0,start=0;
    for(let i=0;i<=n;i++)if(i===n||!valid(lm[i])){
      // After a single missing pair the first reacquired frame can
      // itself be swapped. Check both flanks before anchoring the DP.
      if(start>=2&&i-start>=3&&valid(lm[start-2])){
        const rows=[start-2,start,start+1,start+2].map(k=>lm[k]);
        const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
        const span=Math.min(...rows.map(f=>d(f[l],f[r])));
        const stable=span>0&&rows.every(f=>Math.min(f[l][3],f[r][3])>=.5);
        if(stable&&rows.every((f,k)=>k===1||
          (d(f[l],rows[1][r])<.4*span&&d(f[r],rows[1][l])<.4*span))){
          for(const row of [lm[start],world[start]])if(row)[row[l],row[r]]=[row[r],row[l]];
          count++;
        }
      }
      if(i-start>=3)count+=repairPairSwaps(lm.slice(start,i),world.slice(start,i),pair,useDepth);
      start=i+1;
    }
    return count;
  }
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // a swapped reading is only believable while the two dots are close together: the further apart, the dearer
  // Coincident detections carry no left/right evidence. Skip a single
  // collapsed pair for identity assignment only, keeping its raw slots.
  const keep=[];

  for(let k=0;k<n;k++){
    const f=lm[k];
    if(k>0&&k<n-1&&keep.at(-1)===k-1&&Math.min(f[l][3],f[r][3])<.3&&
       [lm[k-1],lm[k+1]].every(q=>Math.min(q[l][3],q[r][3])>.5&&
         d(f[l],f[r])<.1*d(q[l],q[r])))continue;
    keep.push(k);
  }
  if(keep.length<n)return repairPairSwaps(keep.map(k=>lm[k]),keep.map(k=>world[k]),pair,useDepth);
  const unary = (k, st) => (st ? 0.05 * d(lm[k][l], lm[k][r]) : 0);
  const get = (k, st) => (st ? [lm[k][r], lm[k][l]] : [lm[k][l], lm[k][r]]);
  // A pair can cross on screen while the nearer side remains nearer.
  // Penalize a sudden depth reversal when both frames clearly separate
  // the joints. Scale the cost to the image, never add metres to pixels.
  const widths = lm.map(f => d(f[l],f[r])).filter(Number.isFinite).sort((a,b)=>a-b);
  const width = widths[Math.floor(.85 * widths.length)] || 0;
  const uncertain=new Uint8Array(n);
  const collapsed=f=>Math.min(f[l][3],f[r][3])<.3&&d(f[l],f[r])<.1*width;
  for(let i=1;i<n;i++)if(collapsed(lm[i])&&collapsed(lm[i-1]))
    uncertain.fill(1,Math.max(1,i-3),Math.min(n,i+4));
  const depth = useDepth ? lm.map((f,k) => {
    const a=world[k]?.[l], b=world[k]?.[r];
    if (!a || !b || Math.min(f[l][3],f[r][3]) < .5) return 0;
    const z=a[2]-b[2];
    return Math.abs(z) > .09 && Math.abs(z) > Math.hypot(a[0]-b[0],a[1]-b[1])*.6 ? Math.sign(z) : 0;
  }) : null;
  const cost = [[0, Infinity]], back = [[0, 0]];
  for (let k = 1; k < n; k++) {
    cost.push([0, 0]); back.push([0, 0]);
    for (const st of [0, 1]) {
      const [a, b] = get(k, st);
      let best = Infinity, arg = 0;
      for (const pv of [0, 1]) {
        if (!Number.isFinite(cost[k - 1][pv])) continue;
        const [pa, pb] = get(k - 1, pv);
        const reversal = useDepth && depth[k] * depth[k-1] * (st === pv ? 1 : -1) < 0;
        // Reduce identity evidence at a narrow crossing if this sequence
        // has occlusions. Keep reliable depth order even at overlap.
        const factor=uncertain[k]&&width>0?Math.min(1,Math.min(d(a,b),d(pa,pb))/(.6*width)):1;
        const c = cost[k - 1][pv] + factor*d(a, pa) + factor*d(b, pb) + (reversal ? .5 * width : 0);
        if (c < best) { best = c; arg = pv; }
      }
      cost[k][st] = best + unary(k, st); back[k][st] = arg;
    }
  }
  let st = cost[n - 1][1] < cost[n - 1][0] ? 1 : 0, fixed = 0;
  for (let k = n - 1; k >= 1; k--) {
    const prev = back[k][st];
    if (st) {
      [lm[k][l], lm[k][r]] = [lm[k][r], lm[k][l]];
      if (world[k]) [world[k][l], world[k][r]] = [world[k][r], world[k][l]];
      fixed++;
    }
    st = prev;
  }
  return fixed;
}

/**
 * Frames where the body model loses the arms. From the top of the backswing into the downswing the arms
 * cross the chest, blur, and hide each other, and for a few frames the model scatters the upper body: a
 * forearm a quarter of its length, the wrists a forearm apart though both hands hold the club, the two
 * shoulders snapped together and apart again. Those frames cannot be smoothed into sense, so they are
 * found by what no arm can do and the shoulders, elbows, wrists and hands are rebuilt across them from
 * the good frames either side (the wrists are then set on the grip by wristsToGrip where the shaft shows).
 * A stretch longer than 0.4 s is left alone: that is not a slip, and there is nothing sound to join.
 * Returns the frames rebuilt.
 */
export function repairArms(lm, world, fs = 30, keepHands = false) {
  const n = lm.length;
  if (n < 8) return [];
  const d = (f, a, b) => Math.hypot(f[a][0] - f[b][0], f[a][1] - f[b][1]);
  const q = (v, p) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN; };
  const BONES = [[11, 13], [12, 14], [13, 15], [14, 16]];
  const ref = BONES.map(([a, b]) => q(lm.map((f) => d(f, a, b)), 0.75));
  const sep = lm.map((f) => d(f, 15, 16)), sepMed = q(sep, 0.5), fore = Math.max(ref[2], ref[3]);
  const sw = lm.map((f) => d(f, 11, 12)), D = Math.max(2, Math.round(0.2 * fs));
  // the shoulder line at its widest in this view (square to the camera), standing in for its real width
  const swMax = q(sw, 0.9);
  const bad = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    // both hands are on the grip
    if (sep[k] > Math.max(2.5 * sepMed, 0.6 * fore)) bad[k] = 1;
    // the shoulder line snapping together and apart again. The turn does narrow it, and fast: down the line
    // it is a sliver at address and again at impact, face on at the top. But turning, it narrows by degrees;
    // a reading that drops more than half the line's full width below the frames a step or two either side
    // and comes straight back is no turn (2026-12-17 scoreboard: the old test, half of the widest within a
    // fifth of a second, rebuilt the arms through every down-the-line impact)
    let a = 0, b = 0;
    for (let j = 1; j <= 2; j++) { if (k - j >= 0) a = Math.max(a, sw[k - j]); if (k + j < n) b = Math.max(b, sw[k + j]); }
    if (k > 0 && k < n - 1 && sw[k] < 0.5 * Math.min(a, b) && Math.min(a, b) - sw[k] > 0.5 * swMax) bad[k] = 1;
  }
  // a bone under 0.4 of its usual length on screen: pointing at the lens it can get there, but only by
  // degrees, so a short stretch counts only where it snaps to or from a sound frame. How far a real arm's
  // length on screen can change between frames grows with the time between them: down the line at 30 fps
  // the lead arm swinging through the line of sight goes from a stub to most of its length in a frame or two
  // (2026-12-17 scoreboard), so the snap is measured against 0.3 of the bone at 60 fps and more at fewer frames
  const bad0 = Uint8Array.from(bad), snapT = 0.3 * Math.min(2.3, Math.max(1, 60 / fs));
  for (let i = 0; i < BONES.length; i++) {
    const len = lm.map((f) => d(f, BONES[i][0], BONES[i][1])), short = (k) => len[k] < 0.4 * ref[i];
    const snap = (k, j) => j >= 0 && j < n && !bad0[j] && !short(j) && len[j] - len[k] > snapT * ref[i];
    for (let a = 0; a < n; a++) {
      if (!short(a)) continue;
      let b = a;
      while (b + 1 < n && short(b + 1)) b++;
      if (b - a < D * 2 && (snap(a, a - 1) || snap(b, b + 1))) for (let k = a; k <= b; k++) bad[k] = 1;
      a = b;
    }
  }
  // one sound-looking frame inside a bad stretch is part of it, and so is the frame either side
  for (let k = 1; k < n - 1; k++) if (!bad[k] && bad[k - 1] && bad[k + 1]) bad[k] = 2;
  const grown = Uint8Array.from(bad);
  for (let k = 0; k < n; k++) if (bad[k]) { if (k > 0) grown[k - 1] = 1; if (k < n - 1) grown[k + 1] = 1; }
  const JOINTS = keepHands ? [11, 12, 13, 14] : [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22], maxRun = Math.max(2, Math.round(0.4 * fs)), fixed = [];
  for (let a = 1; a < n - 1; a++) {
    if (!grown[a]) continue;
    let b = a;
    while (b + 1 < n && grown[b + 1]) b++;
    if (b < n - 1 && b - a + 1 <= maxRun) {
      const A = lm[a - 1], B = lm[b + 1], wA = world[a - 1], wB = world[b + 1];
      for (let k = a; k <= b; k++) {
        const t = (k - a + 1) / (b - a + 2), e = t * t * (3 - 2 * t);
        for (const j of JOINTS) {
          lm[k][j] = [A[j][0] + (B[j][0] - A[j][0]) * e, A[j][1] + (B[j][1] - A[j][1]) * e, A[j][2] + (B[j][2] - A[j][2]) * e, Math.min(0.3, lm[k][j][3])];
          if (world[k] && wA && wB) world[k][j] = [0, 1, 2].map((c) => wA[j][c] + (wB[j][c] - wA[j][c]) * e);
        }
        fixed.push(k);
      }
    }
    a = b;
  }
  return fixed;
}

/**
 * Single-joint slips: a point that jumps away and straight back (a reversal no body makes, while fast
 * sustained motion like the hands in the downswing is kept), or a point the model is unsure of, is
 * bridged from its neighbours when the gap is short (up to 0.075 s). Longer gaps keep the raw point:
 * repairArms and the smoothing deal with those. Returns how many points were bridged.
 */
export function repairJoints(lm, world, fs = 30) {
  const n = lm.length;
  if (n < 3) return 0;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const spans = lm.map((f) => dist(f[11], f[23])).filter(Number.isFinite).sort((a, b) => a - b);
  const span = spans[spans.length >> 1] || 0.25;
  const maxGap = Math.max(1, Math.round(0.075 * fs));
  let bridged = 0;
  for (let j = 0; j < 33; j++) {
    const thr = span * (j >= 13 && j <= 22 ? 0.33 : 0.17) * Math.max(1, 45 / fs);
    const good = lm.map((f, k) => {
      const p = f[j];
      if (!p || !(p[3] >= 0.32) || !p.slice(0, 3).every(Number.isFinite)) return false;
      const a = lm[k - 1]?.[j], b = lm[k + 1]?.[j];
      return !(a && b && Math.min(dist(a, p), dist(p, b)) > thr + 1.35 * dist(a, b));
    });
    // A pose detector can stick to the wrong feature for several frames.
    // Require two abrupt, opposing jumps, a quiet opposite joint and a
    // return close to the entry point. Leave sustained turns untouched.
    if ([11, 12, 23, 24].includes(j)) {
      const mate = j % 2 ? j + 1 : j - 1;
      for (let a = 1; a < n - 2; a++) {
        const L = lm[a - 1][j], A = lm[a][j];
        if (!good[a - 1] || !good[a] || dist(L, A) <= thr) continue;
        for (let r = a + 2; r <= Math.min(n - 1, a + maxGap); r++) {
          const R = lm[r][j], B = lm[r - 1][j];
          if (!good[r] || !good[r - 1] || dist(B, R) <= thr) continue;
          if (dist(L, R) > thr * .6 || dist(A, B) > thr * .6) break;
          let isolated = true;
          for (let k = a; k <= r; k++) {
            const m = lm[k][mate], prev = lm[k - 1][mate];
            if (m[3] < .32 || prev[3] < .32 || dist(m, prev) > thr * .5 ||
                (k < r && (!good[k] || dist(lm[k][j], A) > thr * .6))) isolated = false;
          }
          if (isolated) good.fill(false, a, r);
          break;
        }
      }
    }
    for (let a = 0; a < n; a++) {
      if (good[a]) continue;
      let b = a;
      while (b + 1 < n && !good[b + 1]) b++;
      if (a > 0 && b < n - 1 && b - a + 1 <= maxGap) {
        const L = a - 1, R = b + 1;
        for (let k = a; k <= b; k++) {
          const w = (k - L) / (R - L);
          lm[k][j] = [0, 1, 2].map((c) => lm[L][j][c] * (1 - w) + lm[R][j][c] * w).concat(Math.min(0.3, lm[k][j][3] || 0));
          if (world[k] && world[L] && world[R]) world[k][j] = [0, 1, 2].map((c) => world[L][j][c] * (1 - w) + world[R][j][c] * w);
          bridged++;
        }
      }
      a = b;
    }
  }
  return bridged;
}

/**
 * Smooth the body series (and the overhead putter). fs = real-time sample rate (Hz).
 * Body landmarks 9 Hz, hands/arms 14 Hz (full swing); putting uses lower cut-offs. The shaft is solved
 * afterwards from the smoothed hands: solveClubTrack.
 */
export function smoothTrack(tr, fs, mode = 'swing') {
  const n = tr.lm.length;
  const J = 33;
  const fill = (arr) => {
    // replace null frames by nearest valid
    let last = arr.find((f) => f);
    return Array.from(arr, f => f ? (last = f) : last);
  };
  if (tr.lm.some((f) => f)) {
    // Give each frame its own slots before relabelling. A held pose is a
    // placeholder, never a detection. Let repairJoints bridge short holes.
    const lmF = fill(tr.lm).map((f, k) => tr.lm[k] ? f.slice() : f.map(p => p && [p[0], p[1], p[2], 0]));
    // Missing depth must never inherit confidence from a fresh image.
    const wF = Array.from({length:n},(_,k)=>tr.world?.[k]?.slice()??[]);
    // Handle a partial pose before any left/right costs or filters.
    // Use finite samples only as numerical placeholders. Preserve the
    // raw arrays and give the missing observation zero confidence.
    const finite3=p=>Number.isFinite(p?.[0])&&Number.isFinite(p[1])&&Number.isFinite(p[2]);
    for(let j=0;j<J;j++){
      const valid=k=>finite3(lmF[k][j])&&finite3(wF[k]?.[j]);
      let prev=-1,next=0;
      for(let k=0;k<n;k++){
        if(valid(k)){
          const p=lmF[k][j];
          if(!(Number.isFinite(p[3])&&p[3]>=0&&p[3]<=1))lmF[k][j]=[p[0],p[1],p[2],0];
          prev=k;continue;
        }
        if(next<=k){next=k+1;while(next<n&&!valid(next))next++;}
        const use=prev<0||next<n&&next-k<k-prev?next:prev;
        const p=finite3(lmF[k][j]) ? lmF[k][j] : lmF[use]?.[j]??[0,0,0];
        lmF[k][j]=[p[0],p[1],p[2],0];
        wF[k][j]=wF[use]?.[j]?.slice()??[0,0,0];
      }
    }
    if (mode === "swing" && tr.view === 'dtl') repairDetachedPairs(lmF,wF,fs);
    repairSwaps(lmF, wF);
    if (mode === 'swing' && tr.view === 'fo') tr.legsKept = legsKeepSides(lmF, wF, fs);
    // Before filling gaps, rescue paired observations that exchanged sides
    // for a single frame. Require both neighbours to agree on each label.
    for(const j of [11,23]) for(let k=1;k+1<n;k++){
      const a=lmF[k-1],m=lmF[k],b=lmF[k+1];
      const d=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
      const near=(i,o)=>Math.max(d(m[i],a[o]),d(m[i],b[o]));
      const span=Math.min(...[a,m,b].map(f=>d(f[j],f[j+1])));
      if(![a,m,b].every(f=>Math.min(f[j][3],f[j+1][3])>=.5)) continue;
      if(Math.max(near(j,j+1),near(j+1,j))<.25*span){
        for(const row of [lmF[k],wF[k]]) if(row) [row[j],row[j+1]]=[row[j+1],row[j]];
      }
    }
    tr.jointsBridged = repairJoints(lmF, wF, fs);
    tr.shoulderSwaps = repairPairSwaps(lmF, wF, [11, 12], tr.view === 'fo');
    tr.hipSwaps = repairPairSwaps(lmF, wF, [23, 24], tr.view === 'fo' || (tr.view === 'dtl' && mode === 'swing'));
    if (mode === 'swing' && tr.view === 'dtl') tr.legsKept = finishKeepsSides(lmF, wF, fs);
    // both hands hold the club: a wrist that was lost goes back beside the other before the arms are looked at
    if (mode === 'swing') tr.wristsJoined = wristsTogether(lmF, wF, fs, undefined, tr.heads?.grip, undefined, tr.arms?.hands).moved;
    tr.armsRebuilt = repairArms(lmF, wF, fs, mode === 'swing').length;
    const fast = new Set([13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
    const fcBody = mode === 'putt' ? 5 : 9, fcFast = mode === 'putt' ? 7 : 14;
    // single slipped readings go by a median over a thirtieth of a second at most. In an ordinary film that is one frame: the hands are down
    // at the ball for one or two frames only, and a median of five took them half way up to the chest there
    const steady = (a) => { const w = fs < 45 ? 1 : fs < 90 ? 3 : 5; return w > 1 ? medianFilter(a, w) : a; };
    const out = Array.from({ length: n }, () => new Array(J));
    const wout = Array.from({ length: n }, () => new Array(J));
    for (let j = 0; j < J; j++) {
      const fc = fast.has(j) ? fcFast : fcBody;
      const xs = lowpass(steady(lmF.map((f) => f[j][0])), fc, fs);
      const ys = lowpass(steady(lmF.map((f) => f[j][1])), fc, fs);
      const vs = lmF.map((f) => f[j][3]);
      const wx = lowpass(steady(wF.map((f) => f[j][0])), fc, fs);
      const wy = lowpass(steady(wF.map((f) => f[j][1])), fc, fs);
      const wz = lowpass(steady(wF.map((f) => f[j][2])), fc, fs);
      for (let k = 0; k < n; k++) { out[k][j] = [xs[k], ys[k], lmF[k][j][2], vs[k]]; wout[k][j] = [wx[k], wy[k], wz[k]]; }
    }
    tr.lmRaw = tr.lm; tr.lm = out; tr.world = wout;
  }
  if (tr.club && tr.seedKind === 'putter-oh') {
    const keys = ['heel', 'toe', 'ball'];
    const sm = {};
    for (const key of keys) {
      sm[key] = [0, 1].map((c) => lowpass(fillGaps(tr.club.map((p) => (p && p[key] ? p[key][c] : NaN))), key === 'ball' ? 40 : 18, fs));
    }
    tr.clubRaw = tr.club;
    tr.club = tr.club.map((p, k) => ({
      heel: [sm.heel[0][k], sm.heel[1][k]], toe: [sm.toe[0][k], sm.toe[1][k]], ball: [sm.ball[0][k], sm.ball[1][k]],
      ballMoved: p ? p.ballMoved : false, conf: p ? p.conf : 0,
    }));
  }
  return tr;
}
