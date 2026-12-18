// The motion-capture demo swing as an analysis result (two-view), for checking the fixed swing offline.
import fs from 'node:fs';
import { computeSwingMetrics } from '../../src/engine/metrics.js';
import { diagnose } from '../../src/engine/diagnose.js';

const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function demoResult() {
  const d = JSON.parse(fs.readFileSync(new URL('../../assets/demo-swing.json', import.meta.url), 'utf8'));
  const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
  const v3 = (o) => [q[o] * d.scale, q[o + 1] * d.scale, q[o + 2] * d.scale];
  const frames = [], club3d = [], t = [];
  for (let k = 0; k < d.frames; k++) {
    const o = k * d.stride, lm = [];
    for (let j = 0; j < 33; j++) lm.push([...v3(o + j * 3), 1]);
    const butt = v3(o + 99), head = v3(o + 102), face0 = v3(o + 108);
    const axis = norm(sub(butt, head));
    const face = norm(sub(face0, axis.map((c) => c * dot(face0, axis))));
    const toe = cross(axis, face);
    frames.push(lm);
    club3d.push({ grip: butt, head, axis, face, toe, len: Math.hypot(...sub(butt, head)), conf: 1 });
    t.push(k / d.fps);
  }
  const P = {};
  for (const [id, k] of Object.entries(d.P)) P[id] = { k, t: t[k] };
  return { kind: 'swing', hand: 'right', club: '7i', heightM: 1.78, fused: { mode: 'two-view', t, frames }, club3d, P, fps: d.fps };
}

export function analyse(R) {
  const ctx = { t: R.fused.t, frames: R.fused.frames, mode: 'two-view', P: R.P, takeaway: { k: R.P.P1.k + 10, t: R.fused.t[R.P.P1.k + 10] }, clubTop: null, club3: R.club3d, hand: R.hand, club: R.club, fo: null, dtl: null };
  const m = computeSwingMetrics(ctx);
  R.metrics = m.metrics; R.sequence = m.sequence; R.build = undefined;
  return diagnose(R);
}
