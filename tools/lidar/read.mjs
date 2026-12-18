// Reads a LiDAR test take recorded by the iPhone app (ios/App/App/LidarCapturePlugin.swift).
// A take folder holds video.mp4, depth.lpd and meta.json. depth.lpd is one record per camera frame:
// time, flags, depth size, camera intrinsics and pose, then the compressed depth (f16 metres) and confidence.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync, inflateSync } from 'node:zlib';

const REC = 120; // record header bytes

/** half-float (IEEE 754 binary16) to number, through a 64k table */
const HALF = (() => {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    t[h] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return t;
})();

function inflate(buf) {
  try { return inflateRawSync(buf); } catch { return inflateSync(buf); } // Apple's zlib is raw DEFLATE; accept a zlib header too
}

/**
 * @returns {{ meta, imageW, imageH, frames: Array<{ t, inVideo, w, h, K, T, depth(): {d: Float32Array, c: Uint8Array} | null }> }}
 * K is the 3x3 intrinsics for imageW x imageH, column-major; T the 4x4 camera pose, column-major.
 */
export function readTake(dir) {
  let meta = {};
  try { meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')); } catch { /* meta is written last; a cut take has none */ }
  return { meta, ...readDepthFile(join(dir, 'depth.lpd')) };
}

export function readDepthFile(path) {
  const buf = readFileSync(path);
  if (buf.toString('latin1', 0, 4) !== 'LPLD') throw new Error(`${path}: not a LiDAR depth file`);
  const version = buf.readUInt32LE(4);
  if (version !== 1) throw new Error(`${path}: depth file version ${version} is not supported`);
  const imageW = buf.readUInt32LE(8), imageH = buf.readUInt32LE(12);
  const frames = [];
  let o = 16, cut = false;
  while (o + REC <= buf.length) {
    const t = buf.readDoubleLE(o), flags = buf[o + 8];
    const w = buf.readUInt16LE(o + 10), h = buf.readUInt16LE(o + 12), n = buf.readUInt32LE(o + 16);
    if (o + REC + n > buf.length) { cut = true; break; }
    const K = [], T = [];
    for (let i = 0; i < 9; i++) K.push(buf.readFloatLE(o + 20 + i * 4));
    for (let i = 0; i < 16; i++) T.push(buf.readFloatLE(o + 56 + i * 4));
    const payload = n ? buf.subarray(o + REC, o + REC + n) : null;
    let cache;
    frames.push({
      t, inVideo: !!(flags & 1), hasDepth: !!(flags & 2) && !!payload, w, h, K, T,
      depth() {
        if (!payload) return null;
        if (cache) return cache;
        const raw = inflate(payload);
        if (raw.length !== w * h * 3) throw new Error(`depth frame at ${t.toFixed(3)} s has ${raw.length} bytes, expected ${w * h * 3}`);
        const d = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) d[i] = HALF[raw[2 * i] | (raw[2 * i + 1] << 8)];
        cache = { d, c: new Uint8Array(raw.buffer, raw.byteOffset + w * h * 2, w * h) };
        return cache;
      },
      drop() { cache = undefined; },
    });
    o += REC + n;
  }
  return { imageW, imageH, frames, cut };
}

/**
 * Display coordinates (0..1, as the video plays upright) to sensor coordinates (0..1, how the depth map is stored).
 * orientation is the screen orientation the take was filmed in (meta.orientation).
 */
export function displayToSensor(u, v, orientation) {
  switch (orientation) {
    case 'portrait': return [v, 1 - u];
    case 'portraitUpsideDown': return [1 - v, u];
    case 'landscapeLeft': return [1 - u, 1 - v];
    default: return [u, v]; // landscapeRight: the sensor's own orientation
  }
}
export const ORIENTATIONS = ['portrait', 'landscapeRight', 'landscapeLeft', 'portraitUpsideDown'];

/**
 * Depth (m) at sensor coordinates (0..1), from the pixels around it that the LiDAR is at least
 * `minConf` sure of. Leans to the near side, so a joint on the body's edge reads the body, not the wall.
 */
export function sampleDepth(frame, su, sv, { r = 2, minConf = 1, q = 0.3 } = {}) {
  const D = frame.depth();
  if (!D) return null;
  const { w, h } = frame;
  const x0 = Math.round(su * w - 0.5), y0 = Math.round(sv * h - 0.5);
  const vals = [];
  for (let y = y0 - r; y <= y0 + r; y++) {
    if (y < 0 || y >= h) continue;
    for (let x = x0 - r; x <= x0 + r; x++) {
      if (x < 0 || x >= w) continue;
      const i = y * w + x, d = D.d[i];
      if (D.c[i] >= minConf && d > 0.1 && Number.isFinite(d)) vals.push(d);
    }
  }
  if (vals.length < 3) return null;
  vals.sort((a, b) => a - b);
  return vals[Math.min(vals.length - 1, Math.floor(vals.length * q))];
}

/** Camera-space point (m) from sensor coordinates and depth, with the frame's intrinsics (x right, y down, z forward). */
export function unproject(frame, su, sv, d, imageW, imageH) {
  const [fx, , , , fy, , cx, cy] = frame.K; // column-major: K[0]=fx, K[4]=fy, K[6]=cx, K[7]=cy
  const px = su * imageW, py = sv * imageH;
  return [((px - cx) / fx) * d, ((py - cy) / fy) * d, d];
}

/** Nearest depth record to a video time (s), within half a frame. */
export function frameAt(frames, t, fps = 60) {
  let lo = 0, hi = frames.length - 1;
  if (hi < 0) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (frames[m].t <= t) lo = m; else hi = m; }
  const f = Math.abs(frames[lo].t - t) <= Math.abs(frames[hi].t - t) ? frames[lo] : frames[hi];
  return Math.abs(f.t - t) <= 0.6 / fps ? f : null;
}
