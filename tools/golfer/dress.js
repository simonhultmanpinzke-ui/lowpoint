// The golfer dressed (cap, polo, trousers, shoes, glove) and drawn in flat areas: one code per area, and a second one where the
// light does not reach. Used by page.js, which traces the areas into the shapes the app draws (src/ui/golfer.js).
import * as THREE from 'three';
import { Figure } from '../../src/ui/figure.js';
import { buildClub } from '../../src/ui/clubmodel.js';
import { clubSpec } from '../../src/engine/club3d.js';
import { loadDemoSwing } from '../../src/ui/demo3d.js';
import { reshapeSwing } from '../../src/ui/reshape.js';
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const AREAS = { shirt: 1, pants: 2, skin: 3, shoe: 4, cap: 5, glove: 6, belt: 7, shaft: 10, head: 11 };
export async function build() {
  const D = reshapeSwing(await loadDemoSwing()), F = D.frames, g = (p) => V(p[0], p[2], p[1]);
  const club = F.map((f) => { const ax = norm(sub(f.butt, f.head)), fc = norm(sub(f.face, ax.map((c) => c * dot(f.face, ax)))); return { grip: f.butt, head: f.head, toe: cross(ax, fc), face: fc, ax }; });
  const body = new Figure({ hand: 'right', heightM: 1.8, toThree: g, bands: false });
  body.setMotion(F.map((f) => f.lm), club, 120, Object.fromEntries(Object.entries(D.P).map(([a, b]) => [a, { k: b }])));
  // ---- the clothes: how far every point of the bare figure is pushed out, and which area it belongs to
  const G = body.mesh.geometry, R = body.M.rest, names = body.M.names, pos = G.attributes.position, nrm = G.attributes.normal, si = G.attributes.skinIndex, sw = G.attributes.skinWeight, n = pos.count;
  const type = new Float32Array(n), along = new Float32Array(n), out = new Float32Array(n * 3);
  const seg = (p, a, b) => { const d = b.clone().sub(a); return p.clone().sub(a).dot(d) / d.lengthSq(); };
  const HEM = 1.9, waist = (R.LeftUpLeg.y + R.RightUpLeg.y) / 2 + 0.095;
  const headBox = new THREE.Box3();
  for (let i = 0; i < n; i++) {
    let bi = 0, bw = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } }
    const nm = names[bi], p = V().fromBufferAttribute(pos, i), N = V().fromBufferAttribute(nrm, i).normalize(), side = nm.startsWith('Left') ? 'Left' : 'Right'; let push = 0, T = 0, s = 0;
    if (/Hand|Thumb|Index|Middle|Ring|Pinky/.test(nm)) { T = 1; s = 2.2; push = side === 'Left' ? 0.004 : 0.002; if (side === 'Left') s = 3.2; }
    else if (/ForeArm/.test(nm)) { T = 1; s = 1 + clamp(seg(p, R[side + 'ForeArm'], R[side + 'Hand'])); if (side === 'Left' && s > 1.93) s = 3; }
    else if (/(Left|Right)Arm/.test(nm)) { T = 1; s = clamp(seg(p, R[side + 'Arm'], R[side + 'ForeArm'])); push = 0.01 + 0.016 * sm(s, 0.1, 0.6); if (s > 0.62) push = 0; }
    else if (/UpLeg/.test(nm)) { s = clamp(seg(p, R[side + 'UpLeg'], R[side + 'Leg'])); push = 0.011 + 0.008 * sm(s, 0, 1); s = -1 - s; }
    else if (/(Left|Right)(Leg|Foot|Toe)/.test(nm)) { s = 1 + seg(p, R[side + 'Leg'], R[side + 'Foot']); push = s < HEM ? 0.019 + 0.02 * sm(s, 1.35, 1.88) : 0.011; s = -1 - Math.max(1, s); }
    else { // trunk, neck and head share one scale, the height over the waist: trousers, belt, shirt, and skin above a collar that is lower in front
      s = p.y - waist; const up = p.y - R.Neck.y + 0.45 * (p.z - R.Neck.z);
      if (/Head/.test(nm)) { headBox.expandByPoint(p); s = 9; } else if (/Neck/.test(nm) || up > -0.06) { s = 1 + up * 10; push = up < 0.03 ? 0.009 : 0; } else push = 0.012 + (s > 0 ? 0.008 * sm(s, 0.12, 0) : 0);
    }
    type[i] = T; along[i] = s; p.addScaledVector(N, push); out[3 * i] = p.x; out[3 * i + 1] = p.y; out[3 * i + 2] = p.z;
  }
  const geo = new THREE.BufferGeometry(); geo.setIndex(G.index); geo.setAttribute('position', new THREE.BufferAttribute(out, 3)); geo.setAttribute('skinIndex', si); geo.setAttribute('skinWeight', sw); geo.setAttribute('aT', new THREE.BufferAttribute(type, 1)); geo.setAttribute('aS', new THREE.BufferAttribute(along, 1)); geo.computeVertexNormals();
  // the cap: a dome over the skull and a peak forward
  const c = headBox.getCenter(V()), h = headBox.getSize(V()), hi = names.indexOf('Head'), capGeo = (geom) => { const m = geom.attributes.position.count, a = new Uint8Array(m * 4), w = new Float32Array(m * 4); for (let i = 0; i < m; i++) { a[4 * i] = hi; w[4 * i] = 1; } geom.setAttribute('skinIndex', new THREE.BufferAttribute(a, 4)); geom.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); geom.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(m).fill(9), 1)); geom.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(m), 1)); return geom; };
  const brow = c.y + h.y * 0.16, rx = h.x * 0.5 * 1.1, rz = h.z * 0.5 * 1.06, ry = headBox.max.y + 0.014 - brow;
  const dome = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(rx, ry, rz); dome.translate(c.x, brow, c.z);
  const L = 0.078, peak = new THREE.BufferGeometry(); { const P = [], I = [], M = 24; for (const dy of [0, -0.008]) for (let i = 0; i <= M; i++) { const a = -Math.PI * 0.42 + (i / M) * Math.PI * 0.84, e = Math.cos((i / M - 0.5) * Math.PI) ** 0.6; P.push(c.x + Math.sin(a) * rx * 0.97, brow + dy + 0.004, c.z + Math.cos(a) * rz * 0.97); P.push(c.x + Math.sin(a) * rx * 1.02, brow + dy - 0.022 * e, c.z + Math.cos(a) * rz * 0.97 + L * e); }
    const row = 2 * (M + 1); for (let q = 0; q < 2; q++) for (let i = 0; i < M; i++) { const o = q * row + 2 * i; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } for (let i = 0; i < M; i++) { const o = 2 * i + 1; I.push(o, o + row, o + 2, o + 2, o + row, o + row + 2); } peak.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); peak.setIndex(I); peak.computeVertexNormals(); }
  [dome, peak].forEach(capGeo);
  // ---- one flat colour per area and per light or shade; how it is coded is up to the caller
  const uni = { uCol: { value: Array.from({ length: 18 }, () => new THREE.Color()) }, uL: { value: V(0.5, 0.75, 0.45).normalize() }, uCut: { value: 0.12 } };
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: uni, vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    attribute float aT; attribute float aS; varying float vT; varying float vS; varying vec3 vN;
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      vT = aT; vS = aS; vN = objectNormal; gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0); }`,
    fragmentShader: `varying float vT; varying float vS; varying vec3 vN; uniform vec3 uCol[18]; uniform vec3 uL; uniform float uCut;
    void main() { int a = 1; float t = vT;
      if (t > 8.0) a = 5; else if (t > 0.5) a = vS < 0.58 ? 1 : vS > 2.5 ? 6 : 3;
      else a = vS < -2.9 ? 4 : vS < -0.022 ? 2 : vS < 0.012 ? 7 : vS < 1.3 ? 1 : 3;
      vec3 N = normalize(vN); float l = dot(N, uL); int sh = l < uCut ? 1 : 0;
      gl_FragColor = vec4(uCol[a * 2 + sh], 1.0); }` });
  const scene = new THREE.Scene(), all = [geo, dome, peak].map((q) => { const m = new THREE.SkinnedMesh(q, mat); m.frustumCulled = false; m.bind(body.skel, new THREE.Matrix4()); scene.add(m); return m; });
  body.mesh.geometry = geo; // (the figure only moves the bones)
  const c0 = club[D.P.P1], len = Math.hypot(...sub(c0.grip, c0.head)), built = buildClub(clubSpec('7i', 'swing'), len, null); built.group.matrixAutoUpdate = false;
    return { D, F, club, body, scene, uni, mat, all, built, g, len, waist };
}
