// Checks that the torso's triangles face outwards, for the intro's mapping (mirrored) and the lesson's.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { Mannequin } from '../../src/ui/mannequin.js';
const d = JSON.parse(readFileSync('dist/demo/swing.json', 'utf8'));
const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
const frame = (k) => { const o = k * d.stride, lm = []; for (let j = 0; j < 33; j++) lm.push([q[o + j * 3] * d.scale, q[o + j * 3 + 1] * d.scale, q[o + j * 3 + 2] * d.scale]); return lm; };
const maps = { intro: (p) => new THREE.Vector3(p[0], p[2], p[1]), unmirrored: (p) => new THREE.Vector3(p[0], p[2], -p[1]) };
for (const [name, g] of Object.entries(maps)) {
  for (const dressed of [true, false]) {
    const m = new Mannequin({ hand: 'right', heightM: 1.8, toThree: g, outfit: dressed ? { shirt: '#fff', pants: '#ccb', skin: '#c96', belt: '#222' } : undefined });
    let out = 0, all = 0;
    for (const k of [0, Math.floor(d.frames / 3), Math.floor(d.frames / 2), d.frames - 1]) {
      m.update(frame(k));
      const geo = m.torso.geometry, P = geo.attributes.position, I = geo.index;
      const ctr = new THREE.Vector3(); for (let i = 0; i < P.count - 2; i++) ctr.add(new THREE.Vector3().fromBufferAttribute(P, i)); ctr.multiplyScalar(1 / (P.count - 2));
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let i = 0; i < I.count - 6 * 28; i += 3) { // the side walls, not the end caps
        a.fromBufferAttribute(P, I.getX(i)); b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2));
        const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        if (n.lengthSq() < 1e-14) continue;
        const mid = a.clone().add(b).add(c).multiplyScalar(1 / 3);
        all++; if (n.dot(mid.sub(ctr)) > 0) out++;
      }
    }
    console.log(name.padEnd(10), dressed ? 'dressed' : 'plain  ', `front ${m.front}`, `outward faces ${(100 * out / all).toFixed(1)}%`);
  }
}
