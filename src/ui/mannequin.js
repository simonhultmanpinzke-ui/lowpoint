// A body built around the dots, in the manner of a 3D golf scan: a smooth figure that moves exactly
// with the tracked joints. It is an estimate of shape, not a measurement: the joints come from the
// video, the volumes around them from typical proportions scaled to the golfer's height.
//
// The torso is lofted between the hip line and the shoulder line, so it twists the way the golfer's
// trunk does (the turn of the chest against the hips reads at a glance). Limbs are tapered tubes with
// rounded joints; head, hands and feet are shaped solids oriented by their landmarks.
import * as THREE from 'three';
import { LM } from '../engine/landmarks.js';
import { sides } from '../engine/geometry.js';

const V = () => new THREE.Vector3();

// torso cross-sections from below the pelvis (t < 0) to the base of the neck (t > 1), t along the
// hips-to-shoulders line. a: half width, b: half depth (metres at 1.78 m), the half widths partly from
// the golfer's own hip and shoulder spacing.
const RINGS = [
  { t: -0.2, a: (hw) => hw + 0.035, b: 0.075 },
  { t: -0.12, a: (hw) => hw + 0.07, b: 0.105 },
  { t: 0.02, a: (hw) => hw + 0.085, b: 0.122 },
  { t: 0.2, a: (hw) => hw + 0.065, b: 0.112 },
  { t: 0.4, a: () => 0.142, b: 0.1 },
  { t: 0.6, a: () => 0.158, b: 0.112 },
  { t: 0.78, a: (hw, sw) => sw * 0.86, b: 0.124 },
  { t: 0.92, a: (hw, sw) => sw * 0.9, b: 0.112 },
  { t: 1.02, a: (hw, sw) => sw * 0.72, b: 0.09 },
  { t: 1.1, a: () => 0.064, b: 0.058 },
];
const SEG = 28;

export class Mannequin {
  /**
   * @param o { hand, heightM, toThree(p) -> THREE.Vector3 (golf -> three), color }
   */
  constructor(o) {
    this.S = sides(o.hand || 'right');
    this.g = o.toThree;
    this.k = (o.heightM || 1.78) / 1.78;
    this.group = new THREE.Group();
    this.mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || '#d9d3c7'), roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide });
    this.matDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.shoe || '#2a2f2c'), roughness: 0.5, metalness: 0.05 });
    this.parts = [];
    // torso
    const nV = RINGS.length * SEG + 2;
    const pos = new Float32Array(nV * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const idx = [];
    for (let r = 0; r < RINGS.length - 1; r++) {
      for (let s = 0; s < SEG; s++) {
        const a = r * SEG + s, b = r * SEG + ((s + 1) % SEG), c = (r + 1) * SEG + s, d = (r + 1) * SEG + ((s + 1) % SEG);
        idx.push(a, c, b, b, c, d);
      }
    }
    const bot = RINGS.length * SEG, top = bot + 1, last = (RINGS.length - 1) * SEG;
    for (let s = 0; s < SEG; s++) { idx.push(bot, s, (s + 1) % SEG); idx.push(top, last + ((s + 1) % SEG), last + s); }
    geo.setIndex(idx);
    this.torso = this.mesh(geo, this.mat);
    // limbs: tapered tubes (unit length along +Y), with a sphere at each joint
    const tube = (r0, r1) => {
      const g = new THREE.CylinderGeometry(r1 * this.k, r0 * this.k, 1, 20, 1, true);
      g.translate(0, 0.5, 0);
      return g;
    };
    const S = this.S;
    this.limbs = [
      [S.leadSh, S.leadEl, 0.05, 0.039], [S.trailSh, S.trailEl, 0.05, 0.039],
      [S.leadEl, S.leadWr, 0.038, 0.027], [S.trailEl, S.trailWr, 0.038, 0.027],
      [S.leadHip, S.leadKnee, 0.083, 0.054], [S.trailHip, S.trailKnee, 0.083, 0.054],
      [S.leadKnee, S.leadAnk, 0.052, 0.033], [S.trailKnee, S.trailAnk, 0.052, 0.033],
    ].map(([a, b, r0, r1]) => ({ a, b, m: this.mesh(tube(r0, r1), this.mat) }));
    this.sphere = new THREE.SphereGeometry(1, 24, 16);
    const ball = (j, r) => ({ j, r: r * this.k, m: this.mesh(this.sphere, this.mat) });
    this.balls = [
      ball(S.leadSh, 0.056), ball(S.trailSh, 0.056), ball(S.leadEl, 0.039), ball(S.trailEl, 0.039),
      ball(S.leadWr, 0.028), ball(S.trailWr, 0.028), ball(S.leadKnee, 0.055), ball(S.trailKnee, 0.055),
      ball(S.leadAnk, 0.034), ball(S.trailAnk, 0.034),
    ];
    this.neck = this.mesh(tube(0.056, 0.05), this.mat);
    this.head = this.mesh(this.sphere, this.mat);
    this.hands = [S.leadWr, S.trailWr].map((wr, i) => ({ wr, idx: i ? S.trailIndex : S.leadIndex, pk: i ? S.trailPinky : S.leadPinky, m: this.mesh(this.sphere, this.mat) }));
    this.feet = [[S.leadHeel, S.leadToe, S.leadAnk], [S.trailHeel, S.trailToe, S.trailAnk]].map(([h, t, a]) => ({ h, t, a, m: this.mesh(this.sphere, this.matDark) }));
  }

  mesh(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = false;
    this.group.add(m);
    this.parts.push(m);
    return m;
  }

  /** see-through, so a skeleton drawn inside shows (x-ray), or solid */
  setXray(on) {
    for (const m of [this.mat, this.matDark]) {
      m.transparent = on; m.opacity = on ? 0.3 : 1; m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }

  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }

  /** f: 33 landmarks in golf coordinates (metres) */
  update(f) {
    const g = (j) => this.g(f[j]);
    const S = this.S, k = this.k;
    // ---- torso
    const lh = g(S.leadHip), th = g(S.trailHip), ls = g(S.leadSh), ts = g(S.trailSh);
    const hc = V().addVectors(lh, th).multiplyScalar(0.5), sc = V().addVectors(ls, ts).multiplyScalar(0.5);
    const u = V().subVectors(sc, hc); const Ls = u.length(); u.normalize();
    const hipAx = V().subVectors(lh, th), shAx = V().subVectors(ls, ts);
    const hw = hipAx.length() / 2, sw = shAx.length() / 2;
    hipAx.normalize(); shAx.normalize();
    const ears = V().addVectors(g(LM.lear), g(LM.rear)).multiplyScalar(0.5);
    const noseDir = V().subVectors(g(LM.nose), ears);
    const pos = this.torso.geometry.attributes.position;
    const L = V(), F = V(), c = V(), p = V();
    // which way is front for this mapping (it can mirror): the side the face is on, fixed once
    if (this.front === undefined) this.front = V().crossVectors(u, hipAx).dot(noseDir) >= 0 ? 1 : -1;
    RINGS.forEach((R, r) => {
      const s = Math.min(1, Math.max(0, (R.t - 0.05) / 0.85));
      const w = s * s * (3 - 2 * s);
      L.copy(hipAx).multiplyScalar(1 - w).addScaledVector(shAx, w);
      L.addScaledVector(u, -L.dot(u)).normalize();
      F.crossVectors(u, L).normalize().multiplyScalar(this.front);
      c.copy(hc).addScaledVector(u, R.t * Ls);
      // a little forward curve: belly and chest in front of the joint line, the seat behind
      const fwd = R.t < 0.1 ? -0.012 : R.t < 0.7 ? 0.012 : 0.02;
      c.addScaledVector(F, fwd * k);
      // widths taken from the golfer's own joints are already theirs; the fixed ones scale with height
      const a = R.a.length ? R.a(hw, sw) : R.a() * k, b = R.b * k;
      for (let i = 0; i < SEG; i++) {
        const ang = (i / SEG) * Math.PI * 2;
        // superellipse-ish: fuller than an ellipse across the back and chest
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const ex = Math.sign(ca) * Math.abs(ca) ** 0.8, ey = Math.sign(sa) * Math.abs(sa) ** 0.9;
        p.copy(c).addScaledVector(L, a * ex).addScaledVector(F, b * ey);
        pos.setXYZ(r * SEG + i, p.x, p.y, p.z);
      }
    });
    const first = RINGS[0], lastR = RINGS[RINGS.length - 1];
    c.copy(hc).addScaledVector(u, (first.t - 0.025) * Ls);
    pos.setXYZ(RINGS.length * SEG, c.x, c.y, c.z);
    c.copy(hc).addScaledVector(u, (lastR.t + 0.01) * Ls);
    pos.setXYZ(RINGS.length * SEG + 1, c.x, c.y, c.z);
    pos.needsUpdate = true;
    this.torso.geometry.computeVertexNormals();
    this.torso.geometry.computeBoundingSphere();
    // ---- limbs and joints
    const up = new THREE.Vector3(0, 1, 0), d = V();
    for (const l of this.limbs) {
      const A = g(l.a), B = g(l.b);
      d.subVectors(B, A);
      const len = d.length();
      l.m.position.copy(A);
      l.m.scale.set(1, Math.max(1e-4, len), 1);
      l.m.quaternion.setFromUnitVectors(up, d.normalize());
    }
    for (const b of this.balls) { b.m.position.copy(g(b.j)); b.m.scale.setScalar(b.r); }
    // ---- neck and head
    const neckBase = V().copy(hc).addScaledVector(u, 1.06 * Ls);
    const headC = V().copy(ears).multiplyScalar(0.8).addScaledVector(g(LM.nose), 0.2);
    const top = V().copy(headC).addScaledVector(u, 0.0);
    d.subVectors(top, neckBase);
    const nl = d.length();
    this.neck.position.copy(neckBase);
    this.neck.scale.set(1, Math.max(1e-4, nl * 0.85), 1);
    this.neck.quaternion.setFromUnitVectors(up, d.clone().normalize());
    // head: ellipsoid, long axis front-to-back along the nose, tall along the neck
    const hUp = d.normalize();
    const hFw = V().copy(noseDir).addScaledVector(hUp, -noseDir.dot(hUp));
    if (hFw.lengthSq() < 1e-8) hFw.copy(F);
    hFw.normalize();
    const hSide = V().crossVectors(hUp, hFw).normalize();
    const m = new THREE.Matrix4().makeBasis(hSide, hUp, hFw);
    this.head.quaternion.setFromRotationMatrix(m);
    this.head.position.copy(headC).addScaledVector(hUp, 0.035 * k).addScaledVector(hFw, -0.005 * k);
    this.head.scale.set(0.079 * k, 0.112 * k, 0.098 * k);
    // ---- hands: flattened solids from the wrist towards the knuckles
    for (const h of this.hands) {
      const W = g(h.wr), I = g(h.idx), P = g(h.pk);
      const tip = V().addVectors(I, P).multiplyScalar(0.5);
      const along = V().subVectors(tip, W);
      if (along.lengthSq() < 1e-8) along.set(0, -1, 0);
      along.normalize();
      const across = V().subVectors(I, P);
      across.addScaledVector(along, -across.dot(along));
      if (across.lengthSq() < 1e-8) across.set(1, 0, 0);
      across.normalize();
      const thick = V().crossVectors(along, across).normalize();
      h.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, thick));
      h.m.position.copy(W).addScaledVector(along, 0.055 * k);
      h.m.scale.set(0.043 * k, 0.07 * k, 0.026 * k);
    }
    // ---- feet: shoes from heel to toe
    for (const ft of this.feet) {
      const Hh = g(ft.h), T = g(ft.t), A = g(ft.a);
      const along = V().subVectors(T, Hh);
      const len = along.length();
      along.normalize();
      const vert = V().subVectors(A, Hh);
      vert.addScaledVector(along, -vert.dot(along));
      if (vert.lengthSq() < 1e-8) vert.set(0, 1, 0);
      vert.normalize();
      const side = V().crossVectors(along, vert).normalize();
      ft.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, vert, along));
      ft.m.position.copy(Hh).addScaledVector(along, len * 0.5).addScaledVector(vert, 0.01 * k);
      ft.m.scale.set(0.05 * k, 0.042 * k, len * 0.5 + 0.035 * k);
    }
  }

  dispose() {
    this.torso.geometry.dispose();
    for (const l of this.limbs) l.m.geometry.dispose();
    this.neck.geometry.dispose();
    this.sphere.dispose();
    this.mat.dispose(); this.matDark.dispose();
    this.group.removeFromParent();
  }
}
