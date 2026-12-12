// Offline look at the fixed swing: the motion-capture demo as a two-camera lesson, one fix at a time.
import { Viewer3D } from '../../../src/ui/viewer3d.js';
import { idealSwing } from '../../../src/engine/ideal.js';

const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

async function demo() {
  const d = await (await fetch('demo-swing.json')).json();
  const bin = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0));
  const q = new Int16Array(bin.buffer);
  const v3 = (o) => [q[o] * d.scale, q[o + 1] * d.scale, q[o + 2] * d.scale];
  const frames = [], club3d = [], t = [];
  for (let k = 0; k < d.frames; k++) {
    const o = k * d.stride, lm = [];
    for (let j = 0; j < 33; j++) lm.push([...v3(o + j * 3), 1]);
    const butt = v3(o + 99), head = v3(o + 102), f0 = v3(o + 108), axis = norm(sub(butt, head));
    const face = norm(sub(f0, axis.map((c) => c * dot(f0, axis))));
    frames.push(lm); club3d.push({ grip: butt, head, axis, face, toe: cross(axis, face), len: Math.hypot(...sub(butt, head)), conf: 1 }); t.push(k / d.fps);
  }
  const P = Object.fromEntries(Object.entries(d.P).map(([id, k]) => [id, { k, t: t[k] }]));
  return { kind: 'swing', hand: 'right', club: '7i', heightM: 1.78, fused: { mode: 'two-view', t, frames }, club3d, P };
}

(async () => {
  const u = new URLSearchParams(location.search);
  const R = await demo();
  const box = document.getElementById('v');
  const viewer = new Viewer3D(box, { hand: 'right', kind: 'swing', heightM: 1.78 });
  viewer.setData(R);
  viewer.setLayers({ body: true, skeleton: u.get('skel') === '1', club: true, plane: u.get('plane') === '1', hands: true, clubPath: true, torso: false });
  const ids = (u.get('fix') || 'sway').split(',');
  const extra = u.get('extra') ? JSON.parse(u.get('extra')) : undefined;
  const I = idealSwing(R, ids.map((id) => ({ id, title: id, extra })));
  viewer.setIdeal(I);
  viewer.setCompare(u.get('mode') || 'both');
  const a = I.applied[0];
  viewer.setPreset(u.get('cam') || a?.cam || 'dtl');
  const at = u.get('at') || a?.at || 'P4';
  viewer.setFrame(R.P[at] ? R.P[at].k : +at);
  document.getElementById('cap').textContent = I.applied.map((x) => `${x.at} · ${x.label}`).join('\n') + (I.notShown.length ? '\n' + I.notShown.map((x) => x.id + ': ' + x.why).join('\n') : '');
  window.__v = viewer; window.__I = I; window.__R = R; window.__ready = true;
})().catch((e) => { document.body.append(String(e.stack || e)); window.__err = String(e); });
