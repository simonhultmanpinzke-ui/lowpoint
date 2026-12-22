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
  { t: -0.2, a: (hw) => hw + 0.035, b: 0.075, c: 'pants' },
  { t: -0.12, a: (hw) => hw + 0.07, b: 0.105, c: 'pants' },
  { t: 0.02, a: (hw) => hw + 0.085, b: 0.122, c: 'pants' },
  // the belt: three close rings so trousers, belt and shirt meet at clean lines
  { t: 0.07, a: (hw) => hw + 0.083, b: 0.121, c: 'belt' },
  { t: 0.1, a: (hw) => hw + 0.082, b: 0.12, c: 'belt' },
  { t: 0.104, a: (hw) => hw + 0.084, b: 0.121, c: 'shirt' },
  { t: 0.2, a: (hw) => hw + 0.07, b: 0.114, c: 'shirt' },
  { t: 0.4, a: () => 0.142, b: 0.1 },
  { t: 0.6, a: () => 0.158, b: 0.112 },
  { t: 0.78, a: (hw, sw) => sw * 0.86, b: 0.124 },
  { t: 0.9, a: (hw, sw) => sw * 0.95, b: 0.118 },
  // over the shoulder joints and up the slope of the trapezius to the collar, so the shoulders and the
  // upper back are part of the body rather than the arms standing up out of it
  { t: 1.0, a: (hw, sw) => sw + 0.012, b: 0.104 },
  { t: 1.06, a: (hw, sw) => sw * 0.8, b: 0.09 },
  { t: 1.1, a: () => 0.084, b: 0.073, c: 'collar' },
  { t: 1.14, a: () => 0.066, b: 0.061, c: 'collar' },
  { t: 1.16, a: () => 0.06, b: 0.056, c: 'skin' },
];
const SEG = 28;

export class Mannequin {
  /**
   * @param o { hand, heightM, toThree(p) -> THREE.Vector3 (golf -> three), color, outfit }
   * outfit (optional): { shirt, pants, belt, skin, cap, glove, shoe } colours. With it the figure is dressed
   * as a golfer (polo with short sleeves, trousers, belt, cap, a glove on the lead hand); without it, it is
   * the plain one-colour scan figure the lesson uses.
   */
  constructor(o) {
    this.S = sides(o.hand || 'right');
    this.g = o.toThree;
    this.k = (o.heightM || 1.78) / 1.78;
    this.group = new THREE.Group();
    // o.material: one material for every part (the see-through fixed swing); the caller owns it
    this.mat = o.material || new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || '#d9d3c7'), roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide });
    this.matDark = o.material || new THREE.MeshStandardMaterial({ color: new THREE.Color(o.shoe || '#2a2f2c'), roughness: 0.5, metalness: 0.05 });
    this.parts = [];
    const fit = o.material ? null : o.outfit;
    this.mats = o.material ? [] : [this.mat, this.matDark];
    const cloth = (col, rough = 0.8) => { const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: rough, metalness: 0 }); this.mats.push(m); return m; };
    // dressed: the torso is coloured per ring (shirt, belt, trousers); each part gets its own material
    const M = fit ? {
      torso: (() => { const m = cloth('#ffffff', 0.78); m.vertexColors = true; return m; })(),
      shirt: cloth(fit.shirt, 0.78), pants: cloth(fit.pants, 0.85), skin: cloth(fit.skin, 0.6),
      glove: cloth(fit.glove || '#ffffff', 0.7), cap: cloth(fit.cap || '#ffffff', 0.72),
    } : { torso: this.mat, shirt: this.mat, pants: this.mat, skin: this.mat, glove: this.mat, cap: this.mat };
    this.M = M;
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
    if (fit) {
      const col = new Float32Array(nV * 3), C = { shirt: fit.shirt, collar: fit.shirt, belt: fit.belt || '#2a2522', pants: fit.pants, skin: fit.skin };
      const cc = new THREE.Color();
      // Color.set already brings the sRGB hex into three's linear working space (converting it a second time
      // made the trousers on the seat darker than the legs)
      RINGS.forEach((R, r) => { cc.set(C[R.c || 'shirt']); for (let i = 0; i < SEG; i++) col.set([cc.r, cc.g, cc.b], (r * SEG + i) * 3); });
      cc.set(fit.pants); col.set([cc.r, cc.g, cc.b], bot * 3);
      cc.set(fit.skin); col.set([cc.r, cc.g, cc.b], top * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    this.torso = this.mesh(geo, M.torso);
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
    ].map(([a, b, r0, r1], i) => ({ a, b, m: this.mesh(tube(fit && i >= 4 ? r0 * 1.12 : r0, fit && i >= 4 ? r1 * (i >= 6 ? 1.35 : 1.15) : r1), i < 4 ? M.skin : M.pants) }));
    this.sphere = new THREE.SphereGeometry(1, 24, 16);
    const ball = (j, r, m) => ({ j, r: r * this.k, m: this.mesh(this.sphere, m) });
    this.balls = [
      ball(S.leadSh, fit ? 0.064 : 0.056, M.shirt), ball(S.trailSh, fit ? 0.064 : 0.056, M.shirt), ball(S.leadEl, 0.039, M.skin), ball(S.trailEl, 0.039, M.skin),
      ball(S.leadWr, 0.028, M.skin), ball(S.trailWr, 0.028, M.skin), ball(S.leadKnee, fit ? 0.061 : 0.055, M.pants), ball(S.trailKnee, fit ? 0.061 : 0.055, M.pants),
      ball(S.leadAnk, fit ? 0.045 : 0.034, M.pants), ball(S.trailAnk, fit ? 0.045 : 0.034, M.pants),
    ];
    if(o.analysis){
      const red=cloth('#257de0'),blue=cloth('#ee7fac');
      this.balls.push(ball(S.leadHip,.064,red),ball(S.trailHip,.064,blue));
      this.balls.forEach(({m},i)=>{m.material=i%2?blue:red;});
      this.analysis=true;
    }
    // short polo sleeves over the upper arm, a little looser than the arm
    this.sleeves = fit ? [[S.leadSh, S.leadEl], [S.trailSh, S.trailEl]].map(([a, b]) => ({ a, b, m: this.mesh(tube(0.066, 0.056), M.shirt) })) : [];
    this.neck = this.mesh(tube(0.056, 0.05), M.skin);
    this.head = this.mesh(this.sphere, M.skin);
    this.hands = [S.leadWr, S.trailWr].map((wr, i) => ({ wr, idx: i ? S.trailIndex : S.leadIndex, pk: i ? S.trailPinky : S.leadPinky, m: this.mesh(this.sphere, i ? M.skin : M.glove) }));
    // a structured cap, in the head's own unit space (the head is a scaled sphere): a crown over the top
    // half and a curved peak out over the face
    if (fit) {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.09, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), M.cap);
      crown.position.set(0, 0.12, -0.04); crown.rotation.x = -0.18;
      const shape = new THREE.Shape();
      shape.moveTo(-0.92, 0); shape.absellipse(0, 0, 0.92, 1.0, Math.PI, 0, true); shape.lineTo(-0.92, 0);
      const peakG = new THREE.ShapeGeometry(shape, 16);
      peakG.rotateX(Math.PI / 2); // into the head's horizontal plane, pointing along +z (the nose)
      const peak = new THREE.Mesh(peakG, M.cap);
      peak.material.side = THREE.DoubleSide;
      peak.position.set(0, 0.2, 0.62); peak.rotation.x = 0.22; peak.scale.set(1.05, 1, 0.9);
      const button = new THREE.Mesh(this.sphere, M.cap);
      button.scale.set(0.08, 0.06, 0.07); button.position.set(0, 1.2, -0.12);
      for (const c of [crown, peak, button]) { c.castShadow = true; this.head.add(c); }
      this.capParts = [crown, peak, button];
    }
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
    for (const m of this.mats) {
      m.transparent = on; m.opacity = on ? 0.3 : 1; m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }

  set visible(v) { this.group.visible = v; }
  showJoints(on){
    if(!this.analysis)return;
    for(const b of this.balls){
      if(!b.side)b.side=b.m.material;
      b.m.material=on?b.side:this.mat;
    }
  }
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
    if (this.front === undefined) {
      this.front = V().crossVectors(u, hipAx).dot(noseDir) >= 0 ? 1 : -1;
      // The rings run from L towards F, so with F on this side the triangles were built facing inwards:
      // turn them round, or the near half of the body is culled and the far half shows its inside.
      if (this.front === 1) {
        const ix = this.torso.geometry.index;
        for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); }
        ix.needsUpdate = true;
      }
    }
    RINGS.forEach((R, r) => {
      const s = Math.min(1, Math.max(0, (R.t - 0.05) / 0.85));
      const w = s * s * (3 - 2 * s);
      L.copy(hipAx).multiplyScalar(1 - w).addScaledVector(shAx, w);
      L.addScaledVector(u, -L.dot(u)).normalize();
      F.crossVectors(u, L).normalize().multiplyScalar(this.front);
      c.copy(hc).addScaledVector(u, R.t * Ls);
      // a little forward curve: belly and chest in front of the joint line, the seat behind
      const fwd = R.t <= 0.02 ? -0.012 : R.t < 0.2 ? -0.012 + (0.024 * (R.t - 0.02)) / 0.18 : R.t < 0.7 ? 0.012 : 0.02; // smooth, so the belt rings don't step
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
      const r=this.analysis ? .91:1;
      l.m.scale.set(r, Math.max(1e-4, len), r);
      l.m.quaternion.setFromUnitVectors(up, d.normalize());
    }
    for (const b of this.balls) { b.m.position.copy(g(b.j)); b.m.scale.setScalar(b.r*(this.analysis?1.09:1)); }
    for (const l of this.sleeves) {
      const A = g(l.a), B = g(l.b);
      d.subVectors(B, A);
      const len = d.length();
      l.m.position.copy(A).addScaledVector(d, -0.08);
      l.m.scale.set(1, Math.max(1e-4, len * 0.58), 1);
      l.m.quaternion.setFromUnitVectors(up, d.normalize());
    }
    // ---- neck and head
    const neckBase = V().copy(hc).addScaledVector(u, 1.08 * Ls);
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
      if(this.analysis && g(S.leadWr).distanceTo(g(S.trailWr))<.2*k)
        tip.copy(g(S.leadWr)).lerp(g(S.trailWr),.5);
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
    for (const l of [...this.limbs, ...this.sleeves]) l.m.geometry.dispose();
    for (const c of this.capParts || []) if (c.geometry !== this.sphere) c.geometry.dispose();
    this.neck.geometry.dispose();
    this.sphere.dispose();
    for (const m of this.mats) m.dispose();
    this.group.removeFromParent();
  }
}
