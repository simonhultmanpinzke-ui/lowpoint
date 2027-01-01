// Runs a whole session: per-view tracking → smoothing → calibration → events → alignment → 3D fusion → metrics.
import { VideoSource, analysisSize } from './video.js';
import { loadPose, detectPose, resetTracking } from './pose.js';
import { clipError, dropOdds, handSeen, scanView, slowOdds, trackView, smoothTrack, solveClubTrack, suggestClub } from './track.js';
import { findClub, sceneFrames } from './clubmark.js';
import { toGray } from './club.js';
import { calibrateView, canonSeries, toCanon, sides, syncByVertical, fuse3D, fuseClub } from './geometry.js';
import { placeShouldersFO } from './shoulders.js';
import { detectSwingEvents, detectPuttEvents } from './events.js';
import { computeSwingMetrics, notInClip, POSITIONS } from './metrics.js';
import { computePuttMetrics, calibrateOverhead, measureBallRadius } from './putting.js';
import { median, isNum, nearestIndex, interpAt, lowpass, fillGaps } from '../util/math.js';
import { LM } from './landmarks.js';
import { clubSpec, displayClub3D } from './club3d.js';
import { clubIn3D, HELD, onGround } from './clubdirs.js';
import { smoothClub2D, robustSmooth, lambdaFor } from './smooth.js';
import { asShown, clubFromPath, finderSize, headPath, meetsBall, outOfPicture, overTheGrip, smoothHeads, takeHeads } from './clubhead.js';
import { loadArmNet, loadClubNet, loadJointNet, loadSecondNet } from './clubnet.js';
import { LIVE, liveSeries } from './live.js';
import { markLost, whatItSaid } from './clublost.js';
import { checkBody, checkClub, whatWasOdd } from './odd.js';
import { liftView, liftAt, solveBody } from './body3d.js';
import { lidarBody } from './lidar.js';
import { bodyOnPicture, DRAWN, offFilm, phoneOf, seenPhone } from './onpicture.js';
import { handsOfPair, offPicture, pairPhones } from './pair.js';
import { toFrame } from './steady.js';
import { comesDown, stillBefore } from './quick.js';

export const VIEW_NAMES = { fo: 'Face on', dtl: 'Down the line', oh: 'Overhead' };

// ---------------------------------------------------------------------------------------------
// Step 1: open + scan

/**
 * Real seconds per file second. Files at 100 fps or more are real time; slower files are slow-motion
 * exports. captureFps 'auto' (a swing): how many times the file is slowed down is read off the swing (slowOdds
 * in track.js), so a slow-motion file of unknown speed (a 120, 240 or 480 fps capture, or a screen
 * recording of one) still comes out in real seconds. downFileSec: the downswing's length in the file, if
 * the scan found it; drop: the hands' way up and down (handsDrop in track.js), which says more.
 */
export function guessTimeScale(fileFps, motionFileSec, kind, captureFps = 240, downFileSec = null, drop = null) {
  if (fileFps >= 100) return { scale: 1, reason: `file is ${Math.round(fileFps)} fps, real time` };
  if (captureFps === 'auto') {
    if (kind !== 'putt') {
      let best = null;
      for (const rate of [fileFps, 60, 120, 240, 480, 960]) {
        const times = Math.max(1, rate / fileFps), err = drop ? dropOdds(drop, fileFps, times) : slowOdds(times, motionFileSec, downFileSec);
        if (!best || err < best.err) best = { times, err };
      }
      const what = downFileSec > 0 ? `the downswing takes ${downFileSec.toFixed(1)} s in the file` : `the swing takes ${motionFileSec.toFixed(1)} s in the file`;
      return { scale: 1 / best.times, reason: best.times === 1 ? `${what}: normal speed` : `${what}: slowed down about ${Math.round(best.times)} times` };
    }
    captureFps = 240;
  }
  const slow = fileFps / captureFps;
  // a swing takes 0.9–2.5 s and a putt 0.6–2.0 s in real time
  const lo = kind === 'putt' ? 0.5 : 0.7, hi = kind === 'putt' ? 2.6 : 3.2;
  const asReal = motionFileSec, asSlow = motionFileSec * slow;
  const okReal = asReal >= lo && asReal <= hi, okSlow = asSlow >= lo * 0.6 && asSlow <= hi;
  if (okSlow && !okReal) return { scale: slow, reason: `motion lasts ${motionFileSec.toFixed(1)} s in the file: a ${captureFps} fps slow-motion export` };
  if (okReal && !okSlow) return { scale: 1, reason: `motion lasts ${motionFileSec.toFixed(1)} s: normal speed` };
  return { scale: slow, reason: `assumed ${captureFps} fps slow motion` };
}

/** a clip sent in as a putt that shows a full swing: both hands get above the shoulders, which no stroke does */
export function looksLikeSwing(scan) {
  let n = 0;
  for (const { i, lm } of scan?.samples || []) {
    if (!lm || i < (scan.address ?? 0) || i > (scan.end ?? Infinity)) continue;
    const sh = (lm[11][1] + lm[12][1]) / 2, hip = (lm[23][1] + lm[24][1]) / 2, up = sh - 0.05 * Math.abs(hip - sh);
    if (lm[15][1] < up && lm[16][1] < up) n++;
  }
  return n >= 3;
}

/** onOpen(src): the clip can be shown; onFrame: the pictures as they are looked through */
export async function openView(file, view, { kind, onProgress = () => {}, onOpen = null, onFrame = null, signal, captureFps = 240 } = {}) {
  const src = new VideoSource(file); let scan;
  try {
    await src.open(); await onOpen?.(src);
    await loadPose('heavy');
    scan = await scanView(src, { view, kind, slow: src.fileFps >= 100 ? 1 : null, onProgress, onFrame, signal });
  } catch (e) { src.dispose(); throw e; }
  const motionFileSec = Math.max(0.05, (src.times[scan.end] ?? 0) - (src.times[scan.takeaway] ?? 0));
  const downFileSec = scan.downFrames > 0 ? scan.downFrames / src.fileFps : null;
  const ts = guessTimeScale(src.fileFps, motionFileSec, kind, captureFps, downFileSec, scan.drop);
  // window: from a little before address, as the hands start later than the club, to the end of the motion
  const pre = Math.round(0.45 / ts.scale * src.fileFps);
  const window = { start: Math.max(scan.from || 0, scan.address - pre), end: scan.end };
  // a slow-motion clock read off the swing itself (not the file, not the golfer's pick) is a guess
  const vs = { view, file, src, scan, window, addressFrame: scan.address, timeScale: ts.scale, timeReason: ts.reason, timeGuessed: captureFps === 'auto' && ts.scale < 1, seed: null, lidar: file.lidar && ts.scale === 1 ? file.lidar : null }; // (lidar: what an iPhone Pro measured while it filmed, src/native/lidar.js)
  return vs;
}

/** Suggest the seed taps for a view at its address frame (club line, or putter/ball for overhead). The head tap is the middle of the clubhead. */
export async function suggestSeed(vs, kind, { hand = 'right', club, heightM } = {}) {
  const { src, view } = vs;
  const { w, h, s } = analysisSize(src.width, src.height, 1280);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  await src.drawFrame(vs.addressFrame, ctx, w, h);
  if (view === 'oh') {
    // centre of the frame as a starting point; the user places the taps
    vs.seed = { kind: 'putter-oh', frame: vs.addressFrame, heel: [src.width * 0.45, src.height * 0.55], toe: [src.width * 0.55, src.height * 0.55], ball: [src.width * 0.5, src.height * 0.45], aim: null };
    return vs.seed;
  }
  const smp = vs.scan.samples.reduce((b, x) => (x.lm && Math.abs(x.i - vs.addressFrame) < Math.abs((b?.i ?? 1e9) - vs.addressFrame) ? x : b), null);
  // the body at address, at full detail (the scan ran small and fast); near the golfer the scan found
  let lmN = null;
  try {
    resetTracking();
    const near = smp?.lm ? [(smp.lm[23][0] + smp.lm[24][0]) / 2, (smp.lm[23][1] + smp.lm[24][1]) / 2] : null;
    const pose = detectPose(c, near, 1000 / src.fileFps);
    if (pose) lmN = pose.lm;
  } catch { lmN = null; }
  if (!lmN && smp?.lm) lmN = smp.lm;
  let seed = null;
  if (lmN) {
    const f = lmN.map((p) => [p[0] * w, p[1] * h, p[2], p[3]]);
    const g = toGray(ctx.getImageData(0, 0, w, h));
    // a full swing takes the club away from the ball, so the scene without it is known: what is new at address is the club
    let got = null;
    if (kind === 'swing') try {
      const z = finderSize(w, h), c2 = document.createElement('canvas'); c2.width = z.W; c2.height = z.H;
      const x2 = c2.getContext('2d', { willReadFrequently: true }), grey = async (i) => { await src.drawFrame(i, x2, z.W, z.H); return new Uint8ClampedArray(toGray(x2.getImageData(0, 0, z.W, z.H))); };
      const P = []; for (const i of sceneFrames(vs.scan, src.frameCount)) P.push(await grey(i));
      const q = z.W / w, m = findClub(await grey(vs.addressFrame), P, z.W, z.H, f.map((p) => [p[0] * q, p[1] * q, p[2], p[3]]), { view, hand, club, heightM });
      if (m) got = { kind: 'club', frame: vs.addressFrame, grip: m.grip.map((v) => v / q / s), head: m.head.map((v) => v / q / s), hosel: m.hosel.map((v) => v / q / s), auto: true, conf: m.conf };
    } catch { got = null; }
    const sug = got ? null : suggestClub(g, w, h, f, { view, hand, kind });
    if (got) seed = got;
    else if (sug) seed = { kind: 'club', frame: vs.addressFrame, grip: sug.grip.map((v) => v / s), head: sug.head.map((v) => v / s), auto: true };
    else {
      const hands = [((f[15][0] + f[16][0]) / 2), ((f[15][1] + f[16][1]) / 2)];
      const bodyPx = Math.abs(((f[27][1] + f[28][1]) / 2 - f[0][1])) * 1.12;
      const side = hand === 'left' ? -1 : 1;
      seed = { kind: 'club', frame: vs.addressFrame, grip: hands.map((v) => v / s), head: [(hands[0] + (view === 'fo' ? 0 : side * 0.15 * bodyPx)) / s, (hands[1] + 0.35 * bodyPx) / s], auto: false };
    }
  }
  vs.seed = seed;
  return seed;
}

// ---------------------------------------------------------------------------------------------
// Step 2: process

function viewSeries(V, hand) {
  // golf-frame accessor for event detection, NaN on axes this camera cannot see
  const N = NaN;
  const P = V.view === 'fo' ? (q) => [q[0], N, q[1], q[2]] : (q) => [N, q[0], q[1], q[2]];
  const C = V.view === 'fo' ? (q) => [q[0], N, q[1]] : (q) => [N, q[0], q[1]];
  return {
    t: V.t,
    p: (k, j) => (V.canon ? P(V.canon[k][j]) : [N, N, N, 0]),
    club: (k) => (V.club && V.club[k] ? { grip: C(V.club[k].grip), head: C(V.club[k].head), conf: V.club[k].conf } : null),
    spot: V.tr?.spot ? (k) => V.tr.spot[k] || null : null,
    hit: V.headR?.kHit ?? null, // where the path of the clubhead goes by the ball, and when exactly between two frames
    meets: V.headR?.meets || null,
    drop: V.drop || null,
  };
}

function makeMap(knotsFrom, knotsTo) {
  // piecewise-linear, monotone map; slope 1 outside the knots
  const a = [], b = [];
  for (let i = 0; i < knotsFrom.length; i++) {
    if (!isNum(knotsFrom[i]) || !isNum(knotsTo[i])) continue;
    if (a.length && (knotsFrom[i] <= a[a.length - 1] || knotsTo[i] <= b[b.length - 1])) continue;
    a.push(knotsFrom[i]); b.push(knotsTo[i]);
  }
  if (a.length === 0) return (t) => t;
  if (a.length === 1) return (t) => t - a[0] + b[0];
  return (t) => {
    if (t <= a[0]) return b[0] + (t - a[0]);
    if (t >= a[a.length - 1]) return b[b.length - 1] + (t - a[a.length - 1]);
    let i = 1; while (a[i] < t) i++;
    const u = (t - a[i - 1]) / (a[i] - a[i - 1]);
    return b[i - 1] + (b[i] - b[i - 1]) * u;
  };
}

const yieldUI = () => new Promise((r) => setTimeout(r, 0));

/** when a position is reached, in frames with a fraction */
const between = (t, e) => { if (!isNum(e.t)) return e.k; let i = 0; while (i < t.length - 2 && t[i + 1] <= e.t) i++; const x = i + (e.t - t[i]) / (t[i + 1] - t[i] || 1); return Math.abs(x - e.k) <= 1 ? x : e.k; };

/** Solves the clubhead's path for one camera and puts it into its track. P: position -> frame. */
function followHeads(v, P, { club, heightM, hand }) {
  const { tr } = v, h = tr.heads;
  // how much nearer the lens than the feet the hands are, from the body in 3D
  const js = v.lift ? v.t.map((t) => liftAt(v.lift, t)) : null, depth = js && js.map((J) => ((v.view === 'fo' ? J[5][1] + J[6][1] : -(J[5][0] + J[6][0])) / 2 + (v.view === 'fo' ? J[0][1] : -J[0][0])) * heightM);
  // which way the lead forearm points, elbow to wrist: the club goes by it
  const fore = js && js.map((J) => { const d = J[5].map((x, c) => x - J[3][c]), l = Math.hypot(...d) || 1; return d.map((x) => x / l); });
  const pin = tr.pin ? { k: tr.pin.k, head: tr.pin.head.map((x) => x / h.q) } : null;
  // how far inside the picture as it was filmed a place is
  const edge = h.eye ? (k, x, y) => { const [a, b] = tr.cam?.[k] ? toFrame(tr.cam[k], x, y) : [x, y]; return Math.min(a, b, h.W - a, h.H - b); } : null;
  const opt = { edge, view: v.view, dir: v.cal.dir || 1, W: h.W, H: h.H, L: h.L, s: h.S / heightM, fs: v.fs, seedK: h.seedK, mark: h.mark, sure: h.sure, own: h.own, kImp: P.P7, P, Px: P.x || null, club, handDepth: depth, fore, pin, Lm: v.headR?.Lm };
  const R = headPath(h.E, opt);
  if (h.eye) clubFromPath(tr, R, h.E, h.S, h.L, v.view === 'dtl' ? overTheGrip(tr.lm, P, h.S, hand) : []); else takeHeads(tr, R, h.q);
  v.headR = { Lm: R.Lm, P, kHit: R.kHit, meets: (from, to, extra) => meetsBall(R, opt, from, to, extra) };
}

/** The club as each picture shows it by itself, before one swing is made of it: the likeliest head, seen or not; in between, as far round as time has gone */
function firstLook(E, lm) {
  const n = E.length, hands = E.map((e, k) => e?.hands || (lm[k] ? [(lm[k][15][0] + lm[k][16][0]) / 2, (lm[k][15][1] + lm[k][16][1]) / 2] : null)); for (let k = 1; k < n; k++) hands[k] ||= hands[k - 1]; for (let k = n - 2; k >= 0; k--) hands[k] ||= hands[k + 1];
  const off = E.map((e, k) => { const c = e?.eye && e.cand[0]; return c && c.p > 0.35 ? [c.x - hands[k][0], c.y - hands[k][1]] : null; }), path = new Array(n).fill(null); let a = -1;
  for (let k = 0; k < n; k++) { if (!off[k]) continue; path[k] = { x: hands[k][0] + off[k][0], y: hands[k][1] + off[k][1], seen: true, conf: E[k].cand[0].p };
    for (let j = a + 1; j < k; j++) { const u = a < 0 ? 1 : (j - a) / (k - a), A = off[a < 0 ? k : a], B = off[k]; path[j] = { x: hands[j][0] + A[0] * (1 - u) + B[0] * u, y: hands[j][1] + A[1] * (1 - u) + B[1] * u, seen: false, conf: 0.1 }; } a = k; }
  for (let j = a + 1; j < n; j++) path[j] = { x: hands[j][0] + (a < 0 ? 0 : off[a][0]), y: hands[j][1] + (a < 0 ? 1 : off[a][1]), seen: false, conf: 0.1 };
  return { path, hands };
}

/** The clubhead in 3D from the cameras that found it (clubdirs.js), or null. P: position -> { k } on the master clock. */
function headsIn3D(V, fused, P, { hand, club }) {
  const S = sides(hand), spec = clubSpec(club, 'swing'), views = clubViews(V, fused); if (!views) return null;
  const at = {}; for (const p of POSITIONS) if (P[p] && isNum(P[p].k) && !(P[p].estimated && /P[89]/.test(p))) at[p] = P[p].k; // (P8 and P9 of a clip that stops before them are only guessed)
  // when the ball was struck: to the moment where the clubhead's way past it says, half a frame before the first picture it is gone from, or only about
  const p7 = P.P7, x7 = p7 && isNum(p7.t) ? between(fused.t, p7) : NaN, hit = !isNum(x7) ? null : p7.exact ? { x: x7, off: 0.25 } : /^ball/.test(p7.method) ? { x: x7 - 0.5, off: 0.5 } : { x: x7, off: 1.5 };
  // when the pictures saw it leave the place it lay in
  const off = V[fused.base].events?.takeaway, go = off?.rest ? between(fused.t, off) : null;
  return clubIn3D({ views, t: fused.t, F: fused.frames, S, P: at, kA: V[fused.base].addrK, len: spec.len + 0.012, hit, go });
}

// how far the 3D clubhead may lie from the one in the video at impact, metres: about the width of a driver's head
const IMPACT_OFF = 0.12;

/**
 * The positions once more, from the golfer and the club in 3D: an arm or a shaft that points partly at the lens looks level in the picture
 * before or after it is. Changes ev where the 3D says so; the finish stays, and impact where the ball itself was seen to go.
 * @returns whether anything moved
 */
function positionsIn3D(ev, fused, heads, { hand, kA, drop }) {
  const F = fused.frames, was = ev.P, order = POSITIONS.slice(1, 9);
  const s = { t: fused.t, p: (k, j) => F[k][j], club: (k) => (heads.head[k] ? { head: heads.head[k], grip: heads.hands[k].map((h, c) => h - 0.1 * heads.d[k][c]), conf: Math.max(0.2, heads.conf[k]) } : null), hit: null, drop, axes: /^face-on/.test(fused.mode) ? [0, 2] : undefined };
  const now = detectSwingEvents(s, hand, kA), P = {}; if (Math.abs(now.P.P7.t - was.P7.t) > 0.05) return false; // another swing altogether
  for (const p of order) P[p] = now.P[p] && !now.P[p].estimated ? now.P[p] : was[p];
  if (/^ball/.test(was.P7.method) || was.P7.exact) P.P7 = was.P7;
  if (!(P.P9.k > P.P8.k)) for (const p of ['P8', 'P9']) P[p] = was[p]; // through the ball the club can be lost: that says nothing about the rest
  // (a picture that saw the club lie still and leave says when it set off; the 3D goes by its speed)
  const off = ev.takeaway.rest ? ev.takeaway : now.takeaway, row = [off, ...order.map((p) => P[p]), was.P10]; for (let i = 1; i < row.length; i++) if (!(row[i].k > row[i - 1].k)) return false;
  for (const p of order) was[p] = P[p]; ev.takeaway = off; if (now.clubTop) ev.clubTop = { ...now.clubTop, seen: ev.clubTop?.seen ?? true };
  return true;
}

/** the film, or the piece of it that this swing is in, opens with the club already on its way back: when the swing began is not in it */
const opensLate = (v) => v.tr.idx[0] <= (v.vs?.scan?.from || 0) && !v.events.takeaway.rest && v.events.takeaway.t - v.t[0] < 0.05;

/** What each camera that found the clubhead has of it, on the master clock, and where that camera stood. */
function clubViews(V, fused) {
  const keys = [fused.base, fused.base === 'fo' ? 'dtl' : 'fo'].filter((key) => V[key]?.tr?.headCentred);
  if (!keys.includes(fused.base)) return null;
  return keys.map((key) => {
    const v = V[key], { tr, cal } = v, h = tr.heads;
    const at = key === fused.base ? (k) => k : (k) => { const tv = v.tmap ? v.tmap(fused.t[k]) : fused.t[k], j = Math.max(0, Math.min(v.t.length - 2, nearestIndex(v.t, tv) - (v.t[nearestIndex(v.t, tv)] > tv ? 1 : 0))); return j + (tv - v.t[j]) / (v.t[j + 1] - v.t[j] || 1); };
    // where that phone stood, from the golfer as solved: hardly ever exactly in line
    const lm = fused.frames.map((_, k) => tr.lm[Math.round(at(k))]), seen = seenPhone(v), phone = v.phone || phoneOf(fused.frames, lm, { view: key, W: tr.W, H: tr.H, cal, seen });
    // (a phone held in the hand shows a little of something else in every frame: `at` is where the head lies in the picture itself)
    // the club as it is drawn on the video: from one frame to the next the hands are read a few centimetres off, and in depth that is a lot more
    const club2d = tr.club.map((c, k) => { if (!c) return c; const d = tr.clubDisp?.[k], o = d?.hands ? { ...c, hands: d.hands, head: d.head } : c; return tr.cam ? { ...o, at: toFrame(tr.cam[k], o.head[0], o.head[1]) } : o; });
    return { view: key, club: club2d, lm: tr.lm, fs: v.fs, L: h.L * h.q, W: tr.W, H: tr.H, s: cal.s, dir: cal.dir, phone, seen, at };
  });
}

const DRAWN_IN_3D = Array.from({ length: 33 }, (_, i) => (DRAWN.includes(i) ? i : -1)), twice = (tr) => tr.club?.map((c) => !!c?.again) || null; // (which pictures are the one before over again)

/**
 * @param session { kind, hand, heightM, club, sameMoment, views:{fo,dtl,oh}, cams }
 *   quick: { every, look, down, club } only some of the frames are looked at, and the club only when asked for (quick.js)
 * @param hooks { onStage(name, viewKey), onProgress(frac), onFrame(canvas, w, h, points), signal }
 */
export async function processSession(session, { onStage = () => {}, onProgress = () => {}, onFrame = null, signal } = {}) {
  const kind = session.kind;
  const keys = ['fo', 'dtl', 'oh'].filter((k) => session.views[k]);
  const notes = [];
  // the side the golfer plays from is plain to see in a full swing; what was picked holds only where it is not
  const told = session.hand || 'right', sees = kind === 'swing' ? [...new Set(keys.map((k) => { const { scan, src } = session.views[k]; return handSeen(scan, k, src.width, src.height); }).filter(Boolean))] : [], hand = sees.length === 1 ? sees[0] : told;
  if (hand !== told) notes.push(`This is a ${hand}-handed swing, so it is measured as one (${told}-handed was picked).`);
  const profile = { hand, heightM: session.heightM || 1.78 };
  onStage('Loading the body model');
  await loadPose('heavy', () => {});
  const Q = session.quick || null, clubNet = kind === 'swing' && (!Q || Q.club) ? await loadClubNet() : null, armNet = clubNet && !Q ? await loadArmNet() : null, jointNet = armNet ? await loadJointNet() : null; if (clubNet) clubNet.second = await loadSecondNet();
  // without the network the club is followed from where it lies at address
  if (kind === 'swing' && !clubNet && !Q) for (const key of keys) { const vs = session.views[key]; if (!vs.seed) await suggestSeed(vs, kind, { hand, club: session.club, heightM: profile.heightM }); }
  const V = {}, odd = []; // odd: what the checker found, and what it did about it
  let done = 0;
  for (const key of keys) {
    const vs = session.views[key];
    onStage('Tracking', key);
    const tr = await trackView(vs.src, {
      view: key, window: vs.window, seed: vs.seed, signal, headFs: kind === 'swing' ? vs.src.fileFps / vs.timeScale / (Q?.every || 1) : 0, every: Q?.every || 1, look: Q?.look || null,
      onProgress: (f) => onProgress((done + f) / keys.length),
      onFrame, onClub: () => onStage('Following the club', key), net: key === 'oh' ? null : clubNet, armNet: key === 'oh' ? null : armNet, jointNet: key === 'oh' ? null : jointNet, hand, scan: vs.scan, address: vs.addressFrame,
    });
    done++;
    // real time, sample rate
    const tFile = tr.fileTimes;
    const t = tFile.map((x) => (x - tFile[0]) * vs.timeScale);
    const dts = []; for (let k = 1; k < t.length; k++) dts.push(t[k] - t[k - 1]);
    const fs = 1 / (median(dts) || 1 / 240);
    smoothTrack(tr, fs, kind === 'putt' ? 'putt' : 'swing');
    if (Q && kind === 'swing') vs.addressFrame = tr.idx[stillBefore(tr.lm, nearestIndex(tr.idx, vs.addressFrame), fs)];
    if (tr.heads?.eye) vs.addressFrame = tr.idx[tr.seedK]; // the club says when it leaves the ball (clubeye.js lastAtRest)
    const addrK = Math.max(0, nearestIndex(tr.idx, vs.addressFrame));
    const v = { view: key, tr, t, fs, addrK, vs, timeScale: vs.timeScale }, dr = vs.scan?.drop; if (dr && kind === 'swing') v.drop = { top: nearestIndex(tr.idx, dr.top), low: nearestIndex(tr.idx, dr.low) }; if (Q?.down) v.drop = comesDown(tr.lm, tr.idx, Q.down);
    if (key === 'oh') {
      const C = tr.club;
      if (!C) throw new Error('The overhead view needs the putter and ball marked.');
      // scale from the ball's size at the seed frame
      const { w, h, s } = analysisSize(vs.src.width, vs.src.height, 1280);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      await vs.src.drawFrame(vs.seed.frame, ctx, w, h);
      const g = toGray(ctx.getImageData(0, 0, w, h));
      const seedPx = { heel: vs.seed.heel.map((x) => x * s), toe: vs.seed.toe.map((x) => x * s), ball: vs.seed.ball.map((x) => x * s), aim: vs.seed.aim ? vs.seed.aim.map((x) => x * s) : null };
      const faceLen = Math.hypot(seedPx.toe[0] - seedPx.heel[0], seedPx.toe[1] - seedPx.heel[1]);
      const br = measureBallRadius(g, w, h, seedPx.ball[0], seedPx.ball[1], faceLen * 0.2);
      const cal = calibrateOverhead(tr, seedPx, br ? br.r : null);
      if (!br) notes.push('Overhead: the ball edge was not clear, so scale comes from the putter face width you marked.');
      v.cal = cal;
      v.ohc = C.map((p) => ({ heel: cal.to(p.heel), toe: cal.to(p.toe), ball: cal.to(p.ball), ballMoved: p.ballMoved, conf: p.conf }));
    } else {
      if (!tr.lm.some(Boolean)) throw clipError('no-golfer', `${VIEW_NAMES[key]}: no golfer was found in this clip.`);
      const cal = calibrateView(tr, addrK, profile);
      v.cal = cal;
      v.canon = canonSeries(tr, cal);
      v.world = tr.world;
      let kImp = -1;
      if (tr.shaft) {
        // the shaft is solved over the whole clip; a first impact from the ball and the hands anchors it
        let impTol = 50;
        if (kind === 'swing') {
          try {
            const pre = detectSwingEvents(viewSeries(v, hand), hand, addrK);
            kImp = pre.P.P7.k;
            if (/ball/.test(pre.P.P7.method)) impTol = 35;
          } catch { kImp = -1; }
        }
        if (tr.heads?.eye) { tr.clubL0 = tr.shaft.L0; tr.club = clubFromPath({}, firstLook(tr.heads.E, tr.lm), tr.heads.E, tr.heads.S, tr.heads.L).club; } // where it was plain to see: enough to tell the positions by
        else solveClubTrack(tr, { fs, mode: kind === 'putt' ? 'putt' : 'swing', kImp, impTol, hand });
        // (the drawn club path passes through the ball there: engine/smooth.js clubSeenPath)
        tr.kImp = kImp;
        // wrists the body model lost and the shaft put back on the grip: measure from the corrected ones
        if (tr.wristsFixed) v.canon = canonSeries(tr, cal);
      }
      const canonClub = () => tr.club.map((c) => ({ grip: toCanon(cal, c.grip[0], c.grip[1]), head: toCanon(cal, c.head[0], c.head[1]), conf: c.conf }));
      if (tr.club) v.club = canonClub();
      // the golfer in 3D from this camera alone (body3d.js), read from the body model's untouched readings
      if (kind === 'swing') { v.lift = liftView(v, hand); v.heightM = profile.heightM; }
      // the clubhead itself, found in the pictures: from here on it is the end of the club (clubhead.js)
      if (kind === 'swing' && tr.heads && tr.club) {
        try {
          // the positions steer it, and it finds the positions better than the shaft did: once more from its own
          const keep = tr.club.map((c) => c && { ...c }), atOf = () => { const P = detectSwingEvents(viewSeries(v, hand), hand, addrK).P, o = {}; for (const p of POSITIONS) if (P[p] && isNum(P[p].k)) o[p] = P[p].k; Object.defineProperty(o, 'x', { value: Object.fromEntries(Object.keys(o).map((p) => [p, between(v.t, P[p])])) }); return o; };
          for (let pass = 0, at = atOf(); pass < 3; pass++) {
            tr.club = keep.map((c) => c && { ...c }); followHeads(v, at, { club: session.club, heightM: profile.heightM, hand }); v.club = canonClub();
            const next = atOf(), off = Math.max(...['P4', 'P6', 'P7', 'P8', 'P9'].map((p) => Math.abs((next[p] ?? 0) - (at[p] ?? 0))));
            at = next; if (off <= Math.max(1, fs / 60)) break;
          }
          if (tr.heads.eye) tr.heads.said = whatItSaid(tr.heads.E);
          delete tr.heads.E; // large, and not needed once solved
        } catch (e) { console.warn('clubhead', e); }
      }
      // the club and hands as drawn on this video: smoothed so the paths follow the motion, not the jitter
      // (held exactly as tracked at address and at impact, where it matters most)
      if (tr.club) tr.clubDisp = tr.headCentred ? smoothHeads(tr.club, fs, { anchors: [addrK], hit: kImp >= 0 ? kImp : null }) : smoothClub2D(tr.club, fs, { anchors: kImp >= 0 ? [addrK, kImp] : [addrK] });
      // (and held against the pictures once more, which are not needed after that)
      if (tr.headCentred && tr.heads?.at) tr.clubDisp = tr.heads.at.layOn(tr.clubDisp, tr.club.map((c) => !!c?.seen), fs);
      if (tr.heads?.said) {
        markLost(tr, tr.heads.said, tr.heads.S, fs); // (left out where nobody can tell)
        odd.push(...checkClub(tr, tr.heads.said, tr.heads.S, fs, 100 / cal.s).map((f) => ({ ...f, view: key, what: 'club' }))); delete tr.heads.said; // (and put right where it jumps: odd.js)
      }
      if (tr.heads) delete tr.heads.at;
      tr.handDisp = smoothHands2D(tr, hand, fs);
    }
    V[key] = v;
    await yieldUI();
  }

  // ---------- per-view events ----------
  onStage('Finding the positions');
  for (const key of keys) {
    const v = V[key];
    if (kind === 'swing') {
      const ev = detectSwingEvents(viewSeries(v, hand), hand, v.addrK);
      v.events = ev;
      // face on, the body model keeps the shoulders on their address sides of the picture though a full turn
      // crosses them: put the labels right (src/engine/shoulders.js), then measure from the new shoulders
      if (key === 'fo') {
        v.tr.shouldersRelabelled = placeShouldersFO(v.tr, hand, v.addrK, ev, v.fs);
        if (v.tr.shouldersRelabelled) v.canon = canonSeries(v.tr, v.cal);
      }
      // the skeleton as it is drawn on this video: the golfer solved from this camera, put back on the picture
      try {
        v.tr.bodyDisp = asShown(bodyOnPicture(v, { hand, heightM: profile.heightM }), v.tr.club);
        if (v.tr.bodyDisp) odd.push(...checkBody(v.tr.bodyDisp, DRAWN, 100 / v.cal.s, v.fs, { same: twice(v.tr) }).map((f) => ({ ...f, view: key, what: 'body' })));
      } catch (e) { console.warn('skeleton', e); }
    } else {
      const s = viewSeries(v, hand);
      if (key === 'oh') {
        s.putterX = (k) => (v.ohc[k].heel[0] + v.ohc[k].toe[0]) / 2;
        s.ballMoved = (k) => v.ohc[k].ballMoved;
        // ball centre is the origin: the face (through heel and toe) touches the ball one radius behind it
        s.contact = (k) => (v.ohc[k].heel[0] + v.ohc[k].toe[0]) / 2 + 0.021335;
        s.p = () => [NaN, NaN, NaN, 0];
      } else if (key === 'fo') {
        if (v.club) s.putterX = (k) => v.club[k].head[0];
      } else {
        // down the line cannot see the stroke direction: use the shoulders' rock (trail up = back)
        const S = sides(hand);
        s.putterX = (k) => -5 * (v.canon[k][S.trailSh][1] - v.canon[k][S.leadSh][1]);
      }
      v.events = detectPuttEvents(s, hand, v.addrK);
    }
  }
  // anchor each view's clock at its impact
  for (const key of keys) {
    const v = V[key];
    const tImp = kind === 'swing' ? v.events.P.P7.t : v.events.phases.impact.t;
    v.t = v.t.map((x) => x - tImp);
    const shift = (o) => { if (o && isNum(o.t)) o.t -= tImp; };
    if (kind === 'swing') { for (const P of POSITIONS) shift(v.events.P[P]); shift(v.events.takeaway); shift(v.events.clubTop); } else for (const ph of Object.values(v.events.phases)) shift(ph);
  }

  // ---------- align other views to the master ----------
  const master = kind === 'swing' ? (V.fo ? 'fo' : 'dtl') : (V.fo ? 'fo' : V.dtl ? 'dtl' : 'oh');
  const M = V[master];
  const evTimes = (v) => (kind === 'swing'
    ? [v.events.P.P1.t, v.events.takeaway.t, ...POSITIONS.slice(1).map((P) => (v.events.P[P].estimated ? NaN : v.events.P[P].t))]
    : ['address', 'start', 'top', 'impact', 'finish'].map((p) => v.events.phases[p].t));
  for (const key of keys) {
    const v = V[key];
    if (key === master) { v.tmap = null; continue; }
    if (session.sameMoment && key !== 'oh' && M.view !== 'oh') {
      // same swing from two cameras: a pure time offset found from motion both cameras see
      const sig = (w) => {
        const S = sides(hand);
        if (kind === 'swing') return w.canon.map((f) => (f[S.leadWr][1] + f[S.trailWr][1]) / 2);
        return w.canon.map((f) => f[S.trailSh][1] - f[S.leadSh][1]);
      };
      const r = syncByVertical(M.t, sig(M), v.t, sig(v), 0, kind === 'swing' ? 0.12 : 0.2, 0.0005);
      v.tmap = (t) => t + r.offset;
      v.sync = { method: 'offset', offset: r.offset, err: r.err };
    } else {
      const a = evTimes(M), b = evTimes(v);
      v.tmap = makeMap(a, b);
      v.sync = { method: 'positions' };
    }
  }
  onProgress(1);

  // ---------- 3D fusion on the master clock ----------
  onStage('Building the 3D model');
  const pack = (v) => (v && v.canon ? { t: v.t, canon: v.canon, world: v.world, club: v.club } : null);
  const fo = pack(V.fo), dtl = pack(V.dtl);
  const cams = session.cams || {};
  let fused = null, club3 = null;
  if (fo || dtl) {
    const base = fo || dtl;
    const mapD = fo && dtl ? V.dtl.tmap : 0;
    fused = fuse3D(fo, dtl, mapD, cams);
    if (fo && dtl && fo.club && dtl.club) club3 = fuseClub(fo, dtl, mapD, cams);
    fused.base = base === fo ? 'fo' : 'dtl';
    // the golfer as one body with bones that keep their length (body3d.js), in place of the raw readings
    if (kind === 'swing') {
      const maps = {}; for (const key of ['fo', 'dtl']) if (V[key] && key !== fused.base) maps[key] = V[key].tmap;
      const body = (o) => { const base = fused.read || fused.frames, J = solveBody(V, { t: fused.t, maps, hand, heightM: profile.heightM, kA: V[fused.base].addrK, base, ...o }); if (J) { fused.read = base; fused.frames = J; fused.solved = true; } return J; };
      const first = body(); let deep = null;
      // one phone: the body model reads where a joint is in the picture better than the network does, so the golfer is put back on the film and made one body again
      if (fused.solved && !(V.fo && V.dtl)) try { const film = offFilm(V[fused.base], fused.frames, { heightM: profile.heightM, hand }), v = V[fused.base]; if (v.vs.lidar) { deep = await lidarBody(v.vs.lidar, v, first, { heightM: profile.heightM, hand }); if (deep) { v.lidar = deep.length; notes.push('Your phone’s LiDAR measured how far away you were, and the 3D golfer stands by it where you were still.'); } else notes.push('Your phone’s LiDAR could not measure you in this swing, so the 3D golfer is made from the video alone. Film from 2 to 4 m away.'); } body({ film, deep }); } catch (e) { console.warn('onto the film', e); }
      // two phones on the same swing: where they stood to each other, and their clocks to the millisecond (pair.js)
      const other = fused.base === 'fo' ? 'dtl' : 'fo', B = V[other], at = V[fused.base].events.P;
      if (fused.solved && B?.sync?.method === 'offset') {
        try {
          const views = clubViews(V, fused), pair = views?.length === 2 ? pairPhones({ t: fused.t, F: fused.frames, views, from: V[fused.base].addrK, to: Math.min(fused.t.length - 1, at.P10?.k ?? fused.t.length - 1), len: clubSpec(session.club, 'swing').len + 0.012 - HELD }) : null;
          if (pair) {
            B.sync.offset += pair.clock; B.sync.paired = pair.heads; B.tmap = (t) => t + B.sync.offset; maps[other] = B.tmap;
            const again = fuse3D(fo, dtl, V.dtl.tmap, cams); again.base = fused.base; fused = again; if (club3) club3 = fuseClub(fo, dtl, V.dtl.tmap, cams);
            V[views[0].view].phone = pair.phones[0]; V[views[1].view].phone = pair.phones[1];
            if (body()) {
              // the hands from both pictures; then, with the club solved from them, from the clubhead as well: one stiff thing held in both hands
              const F = fused.frames, v2 = clubViews(V, fused), o = { t: fused.t, F, views: v2 }; body({ mids: handsOfPair(o) });
              const club = headsIn3D(V, fused, at, { hand, club: session.club }); if (club) body({ mids: handsOfPair({ ...o, club }) });
            }
          }
        } catch (e) { console.warn('two phones', e); }
      }
    }
  }

  // a joint that jumps and comes back in the solved golfer: put right before anything is measured from it
  // (held against where the picture has it)
  if (fused?.solved) {
    const { tr, cal, fs } = V[fused.base], seen = (k, j) => { const q = tr.bodyDisp?.[k]?.[DRAWN.indexOf(j)]; return q && Number.isFinite(q[0]) ? toCanon(cal, q[0], q[1]).map((x) => 100 * x) : null; };
    odd.push(...checkBody(fused.frames, DRAWN_IN_3D, 100, fs, { dims: 3, same: twice(tr), seen, plane: fused.base === 'fo' ? [0, 2] : [1, 2] }).map((f) => ({ ...f, view: '3d', what: 'body' })));
  }

  // the club in 3D: the middle of its head as the cameras found it, or the shaft's direction where they did not
  const evs = fused ? V[fused.base].events : null, Pk = evs?.P;
  let heads3 = null;
  if (kind === 'swing' && fused?.solved) {
    try {
      heads3 = headsIn3D(V, fused, Pk, { hand, club: session.club });
      if (heads3 && positionsIn3D(evs, fused, heads3, { hand, kA: V[fused.base].addrK, drop: V[fused.base].drop })) heads3 = headsIn3D(V, fused, Pk, { hand, club: session.club });
    } catch (e) { console.warn('club in 3D', e); }
  }
  // does the clubhead in 3D land on the clubhead in both videos at impact? If not, that is said, not hidden
  let apart = null;
  if (heads3 && isNum(Pk?.P7?.k) && fused.mode === 'two-view') { const views = clubViews(V, fused); if (views?.length === 2) apart = offPicture(heads3.head, views, Pk.P7.k); }
  // the club the numbers are read from; the one that is drawn lies on the ground besides
  const drawn = (solved) => displayClub3D({ fused, V, hand, kind, clubKey: session.club, club3, P: Pk, phases: evs?.phases, solved }), club3d = fused ? drawn(heads3) : null;

  // ---------- metrics ----------
  onStage('Measuring');
  let result;
  if (kind === 'swing') {
    const MV = V[fused.base];
    const ctx = {
      t: fused.t, frames: fused.frames, mode: fused.mode, P: MV.events.P, takeaway: MV.events.takeaway, clubTop: MV.events.clubTop, clockGuessed: !!MV.vs?.timeGuessed, opensLate: opensLate(MV),
      fo: V.fo ? { t: V.fo.t, canon: V.fo.canon, club: V.fo.club, tmap: fused.base === 'fo' ? null : V.fo.tmap } : null,
      dtl: V.dtl ? { t: V.dtl.t, canon: V.dtl.canon, club: V.dtl.club, tmap: fused.base === 'dtl' ? null : V.dtl.tmap } : null,
      club3, hand, club: session.club, solved: !!fused.solved, club3d: heads3 ? club3d : null,
    };
    const m = computeSwingMetrics(ctx);
    result = { metrics: m.metrics, sequence: m.sequence, series: m.series, strike: m.strike, P: MV.events.P, takeaway: MV.events.takeaway, clubTop: MV.events.clubTop };
    // a number that jumps just where it is read for the table: what it goes by there (odd.js)
    const live = liveSeries({ ...result, kind, hand, club: session.club, fused, club3d, views: V });
    for (const f of live?.odd || []) {
      odd.push({ ...f, what: 'number', label: LIVE[f.id].label });
      for (const [p, at] of Object.entries(MV.events.P)) { const row = result.metrics[LIVE[f.id].ref]?.values?.[p]; if (row && isNum(row.v) && isNum(at.k) && at.k > f.a - 1 && at.k < f.b + 1) { const k = Math.round(at.k); if (isNum(live.m[f.id][k])) row.v = live.m[f.id][k]; } }
    }
  } else {
    const pv = {};
    for (const key of keys) {
      const v = V[key];
      pv[key] = { view: key, t: v.t, canon: v.canon, club: v.club, phases: v.events.phases, ohc: v.ohc, cal: v.cal, tmapFromFo: key === 'dtl' && V.fo ? v.tmap : null };
    }
    const f = fused ? { ...fused, phases: V[fused.base].events.phases } : null;
    const m = computePuttMetrics(pv, f, hand, profile);
    result = { metrics: m.metrics, series: m.series, phases: f ? f.phases : V[master].events.phases };
  }

  // ---------- quality notes ----------
  for (const key of keys) {
    const v = V[key];
    if (v.club) {
      const lowConf = v.club.filter((c) => c.conf < 0.12).length / v.club.length;
      if (lowConf > 0.35) notes.push(`${VIEW_NAMES[key]}: the shaft was hard to see in ${Math.round(lowConf * 100)}% of frames (blur or background). Club numbers from this view are less certain.`);
    }
    if (v.tr.lm && v.tr.lmRaw) {
      const vis = median(v.tr.lmRaw.filter(Boolean).map((f) => Math.min(f[15][3], f[16][3])));
      if (vis < 0.5) notes.push(`${VIEW_NAMES[key]}: the hands were often hidden from the body tracker.`);
    }
    if (kind === 'swing' && v.club) {
      // outside the picture the clubhead is a guess, and the golfer can do something about it the next time
      const o = outOfPicture(v.tr, v.events.P.P1.k, v.events.P.P10.k);
      if (o.address) notes.push(`${VIEW_NAMES[key]}: the clubhead was outside the picture at address, so what is measured from there is less certain.`);
      if (o.share > 0.1) notes.push(`${VIEW_NAMES[key]}: the clubhead was outside the picture for ${Math.round(o.share * 100)}% of the swing. There it is a guess, drawn paler. Film from further back to get the whole club in.`);
    }
    if (v.fs < 100) notes.push(`${VIEW_NAMES[key]}: only ${Math.round(v.fs)} frames per real second; fast events (impact, club speed) are less precise.`);
  }
  if (kind === 'swing') {
    if (opensLate(V[master])) notes.push('The clip opens too close to the start of the backswing, or after it, so how long the backswing took is a guess and the tempo is not judged. Start filming a moment earlier.');
    const gone = notInClip(V[master].events.P); if (gone.length) notes.push(`The hands do not come to rest in the clip, so ${gone.includes('P8') ? 'nothing after the ball is measured' : 'the finish is not measured'}. Hold the phone still and let it run until the swing is over.`);
  }
  if (kind === 'swing' && keys.some((key) => V[key].vs?.timeGuessed)) {
    notes.push('The clip plays in slow motion at an unknown speed, so its real speed was estimated from the swing. Swing times, tempo and speeds are shown but not scored. To have them scored, set Recorded at when you import the clip.');
  }
  if (apart) {
    const off = apart.filter((x) => x.miss > IMPACT_OFF).map((x) => VIEW_NAMES[x.view].toLowerCase()), blind = apart.filter((x) => !isNum(x.miss)).map((x) => VIEW_NAMES[x.view].toLowerCase());
    if (off.length) notes.push(`At impact the 3D clubhead and the ${off.join(' and ')} video do not agree, so the club path is an estimate. Look at the impact frame in the video before trusting it.`);
    else if (blind.length) notes.push(`The clubhead was not seen ${blind.join(' or ')} at impact, so its 3D position there is an estimate.`);
  }
  const checked = whatWasOdd(odd); if (checked) notes.push(checked);
  if (fused && fused.mode !== 'two-view') notes.push(`Only ${fused.mode.replace(' only', '')} was available: depth comes from ${V[fused.base]?.lidar ? 'your phone’s LiDAR where you were still, and from the body model’s estimate in between' : "the body model's estimate"}, so rotation numbers are approximate.`);

  return {
    kind, hand, club: session.club, heightM: profile.heightM, sameMoment: !!session.sameMoment, master, views: V, fused, club3d: heads3 ? drawn(onGround(heads3, Pk.P1.k)) : club3d, apart, ...result, notes, odd,
    createdAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------------------------
// Frames for the visual review

/** JPEG blobs of each view at the key positions, cropped around the golfer. */
export async function keyFrames(result, { maxSide = 900 } = {}) {
  const out = [];
  const want = result.kind === 'swing' ? ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P10'] : ['address', 'top', 'impact', 'finish'];
  for (const key of Object.keys(result.views)) {
    const v = result.views[key];
    const src = v.vs.src;
    const crop = golferCrop(v, src);
    for (const name of want) {
      const e = result.kind === 'swing' ? v.events.P[name] : v.events.phases[name];
      if (!e) continue;
      const frame = v.tr.idx[Math.max(0, Math.min(v.tr.idx.length - 1, e.k))];
      const blob = await src.frameBlob(frame, maxSide, crop, 0.85);
      out.push({ view: key, pos: name, frame, blob });
    }
  }
  return out;
}

function golferCrop(v, src) {
  if (v.view === 'oh' || !v.tr.lm) return null;
  const s = v.tr.scale;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const at = (k, p) => (v.tr.cam ? toFrame(v.tr.cam[k], p[0], p[1]) : p);
  for (const [k, f] of v.tr.lm.entries()) {
    if (!f) continue;
    for (const q of f) { if (q[3] < 0.3) continue; const p = at(k, q); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  }
  if (v.club) for (const [k, c] of v.tr.club.entries()) { if (!c || c.conf < 0.2) continue; for (const q of [c.grip, c.head]) { const p = at(k, q); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } }
  if (!isFinite(x0)) return null;
  const pad = 0.12 * (y1 - y0);
  x0 = Math.max(0, (x0 - pad) / s); y0 = Math.max(0, (y0 - pad) / s); x1 = Math.min(src.width, (x1 + pad) / s); y1 = Math.min(src.height, (y1 + pad) / s);
  return [x0, y0, x1 - x0, y1 - y0];
}

export { lowpass, fillGaps, LM };

/** The hands on screen (midpoint of the wrists), smoothed for drawing; used where the club was not tracked. */
function smoothHands2D(tr, hand, fs) {
  const S = sides(hand);
  const pts = tr.lm.map((f) => (f ? [(f[S.leadWr][0] + f[S.trailWr][0]) / 2, (f[S.leadWr][1] + f[S.trailWr][1]) / 2] : null));
  const conf = tr.lm.map((f) => (f ? Math.max(0.05, Math.min(f[S.leadWr][3] ?? 1, f[S.trailWr][3] ?? 1)) : 0));
  return robustSmooth(pts, conf, lambdaFor(fs, 3.5), { floor: 1 });
}
