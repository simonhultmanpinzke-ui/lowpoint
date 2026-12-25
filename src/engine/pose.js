// On-device body tracking (MediaPipe Pose Landmarker, 33 points with 3D world coordinates).
import { FilesetResolver, PoseLandmarker } from '../../vendor/mediapipe/vision_bundle.mjs';

import { LM, N_LM } from './landmarks.js';
export { LM, N_LM };

import { isMobile } from '../util/device.js';
export { isMobile };

// what this phone or browser cannot do, as against what is wrong with the clip
const fail = (text) => Object.assign(new Error(text), { code: 'device' });
let shared = null; // { landmarker, model, delegate }
let tsCounter = 0;

async function create(model, delegate) {
  const wasmBase = new URL('mp/wasm', document.baseURI).href;
  if (typeof WebAssembly === 'undefined') throw fail('This browser cannot run the body model. Update iOS, or analyse on a computer.');
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  if (String(fileset.wasmLoaderPath || '').includes('_nosimd')) throw fail('This browser is too old for the body model. Update iOS, or analyse on a computer.');
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL(`models/pose_${model}.wasm`, document.baseURI).href, delegate },
    runningMode: 'VIDEO',
    numPoses: isMobile ? 1 : 2,
    minPoseDetectionConfidence: 0.45,
    minPosePresenceConfidence: 0.45,
    minTrackingConfidence: 0.45,
    outputSegmentationMasks: false,
  });
}

/** Load (or reuse) the landmarker. model: 'heavy' | 'full'. */
export async function loadPose(model = 'heavy', onStatus = () => {}) {
  if (shared && shared.model === model) return shared;
  if (shared) { try { shared.landmarker.close(); } catch {} shared = null; }
  onStatus(model === 'heavy' ? 'Loading the precise body model (31 MB, first time only)…' : 'Loading the body model…');
  if (isMobile) {
    // the vision runtime needs a WebGL context even on the CPU: say so instead of freezing
    const c = document.createElement('canvas');
    let gl = null;
    try { gl = c.getContext('webgl2') || c.getContext('webgl'); } catch {}
    if (!gl) throw fail('This phone browser has WebGL switched off, which the body model needs. Try Safari, or analyse on a computer.');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  // GPU first on computers; phones use the CPU (steadier memory); a test harness may ask for the CPU
  let landmarker, delegate = (isMobile || globalThis.__poseDelegate === 'CPU') ? 'CPU' : 'GPU';
  try {
    landmarker = await create(model, delegate);
  } catch (e) {
    if (delegate === 'CPU') throw fail('The body model could not start on this browser. ' + (e?.message || 'Try analysing on a computer.'));
    delegate = 'CPU';
    landmarker = await create(model, 'CPU');
  }
  shared = { landmarker, model, delegate };
  return shared;
}

/** Start a fresh tracking sequence (call before each clip pass). */
export function resetTracking() {
  // VIDEO mode only needs strictly increasing timestamps; a jump of a few seconds makes it re-detect.
  tsCounter += 5000;
}

/**
 * Detect the golfer in an image source.
 * @param src canvas/video/ImageBitmap
 * @param prefer [x,y] normalized point the golfer's hip centre should be closest to (the last one), or
 *   { hands: [x,y] } for where the golfer's hands are (the marked grip) before the track starts
 * @param box [x0, y0, x1, y1] the part of the picture to look at, normalized (all of it when not given); the same one through a clip
 * @returns null | { lm: number[33][4] (x,y normalized, z, visibility), world: number[33][3] }
 */
export function detectPose(src, prefer = null, stepMs = 4, box = null) {
  if (!shared) throw new Error('Pose model not loaded');
  if (box) return detectIn(src, prefer, stepMs, box);
  tsCounter += Math.max(1, Math.round(stepMs));
  let res;
  try { res = shared.landmarker.detectForVideo(src, tsCounter); } catch (e) {
    if (!isMobile) throw e;
    try { shared.landmarker.close(); } catch {}
    shared = null;
    throw fail('The body model could not read this video on this phone. Try a short H.264 clip (Settings, Camera, Formats, Most Compatible) or analyse on a computer.');
  }
  if (!res || !res.landmarks || !res.landmarks.length) return null;
  let best = 0;
  if (res.landmarks.length > 1) {
    let bestScore = -Infinity;
    res.landmarks.forEach((lm, k) => {
      const ys = lm.map((p) => p.y), xs = lm.map((p) => p.x);
      const size = (Math.max(...ys) - Math.min(...ys)) * (Math.max(...xs) - Math.min(...xs));
      // the golfer is the person the track has been following (hip centre), or, before it starts, the one
      // holding the club where it was marked (wrists); a bigger person walking past does not take over
      let d = 0;
      if (prefer && prefer.hands) d = Math.hypot((lm[15].x + lm[16].x) / 2 - prefer.hands[0], (lm[15].y + lm[16].y) / 2 - prefer.hands[1]);
      else if (prefer) d = Math.hypot((lm[23].x + lm[24].x) / 2 - prefer[0], (lm[23].y + lm[24].y) / 2 - prefer[1]);
      const score = size * 4 - d * 6;
      if (score > bestScore) { bestScore = score; best = k; }
    });
  }
  const lm = res.landmarks[best].map((p) => [p.x, p.y, p.z, p.visibility ?? 1]);
  const world = res.worldLandmarks[best].map((p) => [p.x, p.y, p.z]);
  return { lm, world };
}

let part = null;
/** the golfer in one part of the picture, in places of the whole */
function detectIn(src, prefer, stepMs, [x0, y0, x1, y1]) {
  const W = src.width, H = src.height, w = Math.round((x1 - x0) * W), h = Math.round((y1 - y0) * H), to = (p) => p && [(p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)];
  part ||= document.createElement('canvas'); if (part.width !== w || part.height !== h) { part.width = w; part.height = h; }
  part.getContext('2d', { willReadFrequently: true }).drawImage(src, Math.round(x0 * W), Math.round(y0 * H), w, h, 0, 0, w, h);
  const r = detectPose(part, prefer && (prefer.hands ? { hands: to(prefer.hands) } : to(prefer)), stepMs);
  return r && { lm: r.lm.map((p) => [x0 + p[0] * (x1 - x0), y0 + p[1] * (y1 - y0), p[2] * (x1 - x0), p[3]]), world: r.world };
}
