// The golfer as a skeleton: coloured bars between the joints, the torso as a sheet between shoulders and hips with its
// middle line dashed, a ball for the head and one for the hands.
import * as THREE from 'three';
import { LM } from '../engine/landmarks.js';
import { LOOK } from './look.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), N = 10, DASH = 11;

export class Stickman {
  /** @param o { toThree(p), S: sides(hand) } */
  constructor({ toThree, S }) {
    this.g = toThree; this.S = S; this.group = new THREE.Group();
    const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o });
    this.mats = { lead: mat(LOOK.lead), trail: mat(LOOK.trail), leadBar: mat(LOOK.leadBar), trailBar: mat(LOOK.trailBar), gold: mat(LOOK.gold), goldBar: mat(LOOK.goldBar), white: new THREE.MeshBasicMaterial({ color: '#ffffff' }), sheet: new THREE.MeshStandardMaterial({ color: LOOK.torso, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }) };
    this.cyl = new THREE.CylinderGeometry(1, 1, 1, 18).translate(0, 0.5, 0); this.sph = new THREE.SphereGeometry(1, 24, 18);
    const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };
    this.bars = []; this.balls = [];
    const bar = (a, b, m, r = 0.0185) => this.bars.push({ a, b, r, o: add(this.cyl, this.mats[m]) }), ball = (at, m, r) => this.balls.push({ at, r, o: add(this.sph, this.mats[m]) });
    // the gold frame of the torso first: collar bones up to the neck, the sides and the hips
    bar(S.leadSh, 'neck', 'goldBar', 0.014); bar(S.trailSh, 'neck', 'goldBar', 0.014); bar(S.leadSh, S.leadHip, 'goldBar', 0.014); bar(S.trailSh, S.trailHip, 'goldBar', 0.014); bar(S.leadHip, S.trailHip, 'goldBar', 0.014); bar('neck', 'head', 'goldBar', 0.014);
    for (const s of ['lead', 'trail']) { bar(S[s + 'Sh'], S[s + 'El'], s + 'Bar'); bar(S[s + 'El'], S[s + 'Wr'], s + 'Bar'); bar(S[s + 'Hip'], S[s + 'Knee'], s + 'Bar', 0.021); bar(S[s + 'Knee'], S[s + 'Ank'], s + 'Bar', 0.021); bar(S[s + 'Ank'], S[s + 'Toe'], s + 'Bar', 0.017); for (const j of ['Sh', 'El', 'Wr', 'Hip', 'Knee', 'Ank']) ball(S[s + j], s, 0.029); }
    ball('head', 'gold', 0.055); this.hands = add(this.sph, this.mats.gold);
    const t = new THREE.BufferGeometry(), idx = []; t.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * (N + 1) * 3), 3));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
    t.setIndex(idx); this.sheet = add(t, this.mats.sheet); this.sheet.frustumCulled = false; this.sheet.castShadow = true;
    this.dash = new THREE.InstancedMesh(this.cyl, this.mats.white, DASH); this.dash.frustumCulled = false; this.group.add(this.dash);
  }

  /** @param f [33] landmarks in golf coordinates @param hands point between the hands, golf coordinates */
  update(f, hands = null) {
    const g = this.g, S = this.S, mid = (a, b) => a.clone().add(b).multiplyScalar(0.5), P = (j) => g(f[j]);
    const sh = mid(P(LM.lsh), P(LM.rsh)), hip = mid(P(LM.lhip), P(LM.rhip)), ear = mid(P(LM.lear), P(LM.rear)), up = sh.clone().sub(hip).normalize();
    const neck = sh.clone().addScaledVector(up, 0.045).lerp(ear, 0.12), at = (id) => (id === 'neck' ? neck : id === 'head' ? ear : P(id));
    for (const { a, b, r, o } of this.bars) this.span(o, at(a), at(b), r);
    for (const { at: id, r, o } of this.balls) { o.position.copy(at(id)); o.scale.setScalar(r); }
    this.hands.position.copy(hands ? g(hands) : mid(P(S.leadWr), P(S.trailWr))); this.hands.scale.setScalar(0.042);
    const A = P(S.leadSh), B = P(S.trailSh), C = P(S.leadHip), D = P(S.trailHip), p = this.sheet.geometry.attributes.position, q = V3(), r = V3();
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { q.copy(A).lerp(C, i / N); r.copy(B).lerp(D, i / N); q.lerp(r, j / N); p.setXYZ(i * (N + 1) + j, q.x, q.y, q.z); }
    p.needsUpdate = true; this.sheet.geometry.computeVertexNormals();
    const m = new THREE.Matrix4(), d = hip.clone().sub(neck), l = d.length() / (2 * DASH - 1), qn = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
    for (let i = 0; i < DASH; i++) { m.compose(neck.clone().addScaledVector(d, (2 * i) / (2 * DASH - 1)), qn, V3(0.0052, l, 0.0052)); this.dash.setMatrixAt(i, m); }
    this.dash.instanceMatrix.needsUpdate = true;
  }

  span(o, a, b, r) { const d = b.clone().sub(a), l = d.length() || 1e-4; o.position.copy(a); o.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); o.scale.set(r, l, r); }
  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }
  dispose() { for (const m of Object.values(this.mats)) m.dispose(); this.cyl.dispose(); this.sph.dispose(); this.sheet.geometry.dispose(); this.dash.dispose(); this.group.removeFromParent(); }
}
