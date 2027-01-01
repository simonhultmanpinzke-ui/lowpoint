// A LiDAR take (ios/App/App/LidarCapturePlugin.swift has the layout of depth.lpd) as the analysis reads it (src/engine/lidar.js): every distance map
// upright as the video plays, with the camera's own numbers turned the same way. Maps are unpacked one by one, when they are asked for.

const REC = 120; // bytes of a record before its map

/** the camera's numbers and its straight up, from how the sensor lies to how the video plays */
export function upright(K, T, W, H, orientation) {
  const [fx, fy, cx, cy] = [K[0], K[4], K[6], K[7]], up = [T[1], T[5], T[9]]; // (T turns the camera's axes into the world's, where y is up)
  if (orientation === 'portrait') return { W: H, H: W, f: [fy, fx], c: [H - cy, cx], up: [up[1], -up[0], up[2]] };
  if (orientation === 'portraitUpsideDown') return { W: H, H: W, f: [fy, fx], c: [cy, W - cx], up: [-up[1], up[0], up[2]] };
  if (orientation === 'landscapeLeft') return { W, H, f: [fx, fy], c: [W - cx, H - cy], up: [-up[0], -up[1], up[2]] };
  return { W, H, f: [fx, fy], c: [cx, cy], up };
}
/** a map as the sensor has it, w x h, read upright: at(x, y) in metres, 0 where the LiDAR is not sure */
export function uprightMap(d, conf, w, h, orientation) {
  const turned = orientation === 'portrait' || orientation === 'portraitUpsideDown', W = turned ? h : w, H = turned ? w : h;
  const i = orientation === 'portrait' ? (x, y) => (h - 1 - x) * w + y : orientation === 'portraitUpsideDown' ? (x, y) => x * w + (w - 1 - y) : orientation === 'landscapeLeft' ? (x, y) => (h - 1 - y) * w + (w - 1 - x) : (x, y) => y * w + x;
  return { w: W, h: H, at: (x, y) => { const k = i(x, y); return conf[k] ? d[k] : 0; } };
}

const half = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1; return e === 31 ? NaN : e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24; };
async function inflate(bytes) {
  for (const kind of ['deflate-raw', 'deflate']) try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer()); } catch { /* Apple's zlib has no header; one with a header is read too */ }
  return null;
}

/**
 * @param buf the whole of depth.lpd, orientation: how the phone was held ('portrait', ...)
 * @returns { f, c, W, H, up, frames: [{ t, map() }] } for session.views[...].lidar, or null where it is no such file or holds no distances
 */
export function readLidarTake(buf, orientation = 'portrait') {
  const D = new DataView(buf), n = D.byteLength; if (n < 16 + REC || D.getUint32(0, false) !== 0x4c504c44 || D.getUint32(4, true) !== 1) return null;
  const W = D.getUint32(8, true), H = D.getUint32(12, true), frames = []; let o = 16, cam = null, ups = [];
  while (o + REC <= n) {
    const t = D.getFloat64(o, true), flags = D.getUint8(o + 8), w = D.getUint16(o + 10, true), h = D.getUint16(o + 12, true), size = D.getUint32(o + 16, true), at = o + REC; if (at + size > n) break; // (cut short)
    if (flags & 2 && size) {
      const F = (i, k) => Array.from({ length: k }, (_, j) => D.getFloat32(o + i + 4 * j, true)), c = upright(F(20, 9), F(56, 16), W, H, orientation); cam ||= c; ups.push(c.up);
      frames.push({ t, async map() { const raw = await inflate(new Uint8Array(buf, at, size)); if (!raw || raw.length !== w * h * 3) return null; const d = new Float32Array(w * h); for (let i = 0; i < d.length; i++) d[i] = half(raw[2 * i] | (raw[2 * i + 1] << 8)); return uprightMap(d, raw.subarray(w * h * 2), w, h, orientation); } });
    }
    o = at + size;
  }
  if (!frames.length) return null; const mid = [0, 1, 2].map((c) => ups.map((u) => u[c]).sort((a, b) => a - b)[ups.length >> 1]); // the phone stands still: what most of the take says is up
  return { ...cam, up: mid, frames };
}
