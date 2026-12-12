// Minimal ISO-BMFF / QuickTime reader: finds the video track and returns exact frame presentation
// times (in seconds, on the same clock the <video> element uses), plus the container frame rate.
// Only the 'moov' box is read, so this is cheap even for large files.

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);

async function readBytes(file, start, len) {
  return new Uint8Array(await file.slice(start, start + len).arrayBuffer());
}

function u32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }
function i32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
function u64(b, o) { return u32(b, o) * 4294967296 + u32(b, o + 4); }
function type(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

async function findTopBox(file, name) {
  let off = 0;
  const size = file.size;
  while (off + 8 <= size) {
    const h = await readBytes(file, off, 16);
    let len = u32(h, 0);
    const t = type(h, 4);
    let hdr = 8;
    if (len === 1) { len = u64(h, 8); hdr = 16; } else if (len === 0) len = size - off;
    if (len < 8) return null;
    if (t === name) return { off, len, hdr };
    off += len;
  }
  return null;
}

function parseChildren(b, start, end, out) {
  let o = start;
  while (o + 8 <= end) {
    let len = u32(b, o);
    const t = type(b, o + 4);
    let hdr = 8;
    if (len === 1) { len = u64(b, o + 8); hdr = 16; } else if (len === 0) len = end - o;
    if (len < 8 || o + len > end) break;
    const box = { type: t, start: o + hdr, end: o + len, children: [] };
    if (CONTAINERS.has(t)) parseChildren(b, box.start, box.end, box.children);
    out.push(box);
    o += len;
  }
  return out;
}

const child = (box, t) => box.children.find((c) => c.type === t);

/**
 * @returns {Promise<null | {fps:number, times:number[], duration:number, width:number, height:number}>}
 */
export async function readVideoTiming(file) {
  try {
    const moov = await findTopBox(file, 'moov');
    if (!moov || moov.len > 64 * 1024 * 1024) return null;
    const b = await readBytes(file, moov.off, moov.len);
    const root = { children: parseChildren(b, moov.hdr, moov.len, []) };
    const traks = root.children.filter((c) => c.type === 'trak');
    for (const trak of traks) {
      const mdia = child(trak, 'mdia');
      if (!mdia) continue;
      const hdlr = child(mdia, 'hdlr');
      if (!hdlr || type(b, hdlr.start + 8) !== 'vide') continue;
      const mdhd = child(mdia, 'mdhd');
      const v = b[mdhd.start];
      const timescale = v === 1 ? u32(b, mdhd.start + 20) : u32(b, mdhd.start + 12);
      const stbl = child(child(mdia, 'minf'), 'stbl');
      const stts = child(stbl, 'stts');
      if (!stts || !timescale) continue;
      // decode times
      const n = u32(b, stts.start + 4);
      const dts = [];
      let t = 0, p = stts.start + 8;
      for (let i = 0; i < n; i++, p += 8) {
        const count = u32(b, p), delta = u32(b, p + 4);
        for (let k = 0; k < count; k++) { dts.push(t); t += delta; }
      }
      // composition offsets (B-frames)
      const ctts = child(stbl, 'ctts');
      const pts = dts.slice();
      if (ctts) {
        const ver = b[ctts.start];
        const m = u32(b, ctts.start + 4);
        let q = ctts.start + 8, s = 0;
        for (let i = 0; i < m; i++, q += 8) {
          const count = u32(b, q);
          const off = ver === 1 ? i32(b, q + 4) : u32(b, q + 4);
          for (let k = 0; k < count && s < pts.length; k++, s++) pts[s] += off;
        }
      }
      // edit list: shift by the first media_time
      let shift = 0;
      const edts = child(trak, 'edts');
      const elst = edts && child(edts, 'elst');
      if (elst) {
        const ver = b[elst.start];
        const cnt = u32(b, elst.start + 4);
        let q = elst.start + 8;
        for (let i = 0; i < cnt; i++) {
          const mediaTime = ver === 1 ? u64(b, q + 8) : i32(b, q + 4);
          q += ver === 1 ? 20 : 12;
          if (mediaTime >= 0 && mediaTime < 4294967295) { shift = mediaTime; break; }
        }
      }
      const times = pts.map((x) => (x - shift) / timescale).sort((a, c) => a - c).filter((x) => x >= -1e-6);
      if (times.length < 2) continue;
      const deltas = [];
      for (let i = 1; i < times.length; i++) deltas.push(times[i] - times[i - 1]);
      deltas.sort((a, c) => a - c);
      const md = deltas[deltas.length >> 1];
      // tkhd dimensions (16.16 fixed)
      const tkhd = child(trak, 'tkhd');
      let width = 0, height = 0;
      if (tkhd) {
        const tv = b[tkhd.start];
        const base = tkhd.start + (tv === 1 ? 88 : 76);
        width = u32(b, base) / 65536; height = u32(b, base + 4) / 65536;
      }
      return { fps: md > 0 ? 1 / md : 0, times, duration: times[times.length - 1] + md, width, height };
    }
    return null;
  } catch (e) {
    return null;
  }
}
