// The golfer as a figure: one smooth mannequin (CC0 mesh, tools/figure) bent to the solved joints, so shoulders,
// elbows, hips and knees sit exactly where the 3D body has them. Bands in the side colours mark the joints.
//
// The joints say where each bone runs but not how it is rolled about itself. That comes from the elbow and knee
// planes and, for the hands, from the shaft they hold; near a straight arm the plane is unclear, so those directions
// are worked out for the whole swing at once and smoothed, weighted by how clear they were.
import * as THREE from 'three';
import { FIGURE } from './figuremesh.js';
import { lambdaFor, whittaker } from '../engine/smooth.js';
import { LOOK } from './look.js';

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
let shared = null;
/** the mesh, unpacked once: rest positions and normals, weights, joints */
function mesh() {
  if (shared) return shared;
  const F = FIGURE, q = new Uint16Array(bytes(F.pos)), pos = new Float32Array(F.n * 3);
  for (let i = 0; i < F.n; i++) for (let c = 0; c < 3; c++) pos[3 * i + c] = F.lo[c] + ((F.hi[c] - F.lo[c]) * q[3 * i + c]) / 65535;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(F.tri)), 1));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(F.nrm)), 3, true)); // from the fine mesh, so it shades smoothly
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(F.j)), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(F.w)), 4, true));
  const rest = {}, idx = {};
  F.bones.forEach((b, i) => { rest[b.name] = new THREE.Vector3(...b.head); idx[b.name] = i; });
  for (const [k, v] of Object.entries(F.extra)) rest[k] = new THREE.Vector3(...v);
  const lo = F.lo[1], hi = F.hi[1];
  return (shared = { g, rest, idx, names: F.bones.map((b) => b.name), lo, hi });
}

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
/** a frame from a main direction and a second one roughly across it */
function frame(main, second, out = new THREE.Matrix4()) {
  const y = main.clone().normalize(), x = second.clone().addScaledVector(y, -second.dot(y));
  if (x.lengthSq() < 1e-12) x.set(1, 0, 0).addScaledVector(y, -y.x);
  x.normalize();
  return out.makeBasis(x, y, V3().crossVectors(x, y));
}
const turn = (from, to) => new THREE.Quaternion().setFromRotationMatrix(to.clone().multiply(from.clone().transpose()));

// the coloured bands: joint, the two ends its bone runs between, half width and reach (metres on the rest mesh)
const BANDS = [
  ['Arm', 'Shoulder', 'ForeArm', 0.05, 0.085, 1], ['ForeArm', 'Arm', 'Hand', 0.019, 0.075, 0], ['Hand', 'ForeArm', 'Hand', 0.013, 0.05, 0],
  ['UpLeg', 'UpLeg', 'Leg', 0.024, 0.118, 2], ['Leg', 'UpLeg', 'Foot', 0.02, 0.1, 0], ['Foot', 'Leg', 'Foot', 0.017, 0.075, 0],
];

export class Figure {
  /** @param o { toThree(p), heightM, hand, lead, trail (colours), color, roughness, bands, material, before: a material drawn first with the same pose } */
  constructor(o) {
    this.o = o; this.g = o.toThree; this.M = mesh(); this.group = new THREE.Group();
    const { rest } = this.M;
    this.k = (o.heightM || 1.78) / (this.M.hi - this.M.lo);
    this.bones = this.M.names.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    this.skel = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    this.mat = o.material || new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || '#dcdcdf'), roughness: o.roughness ?? 0.66, metalness: 0 });
    if (!o.material && o.bands !== false) this.paint(this.mat);
    this.mesh = new THREE.SkinnedMesh(this.M.g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.bind(this.skel, new THREE.Matrix4());
    this.group.add(this.mesh);
    if (o.before) { const m = (this.first = new THREE.SkinnedMesh(this.M.g, o.before)); m.frustumCulled = false; m.renderOrder = -1; m.bind(this.skel, new THREE.Matrix4()); this.group.add(m); }
    // the middle of the hip joints and of the shoulder joints at rest
    this.hip0 = mid(rest.LeftUpLeg, rest.RightUpLeg); this.sh0 = mid(rest.LeftArm, rest.RightArm);
    this.head0 = rest.Head;
  }

  /** bands in the side colours, painted per pixel on the rest pose so their edges stay clean */
  paint(mat) {
    const { rest } = this.M, left = this.o.hand === 'left', C = [], A = [], K = [];
    for (const side of ['Left', 'Right']) {
      const col = new THREE.Color((side === 'Left') !== left ? this.o.lead || LOOK.leadBand : this.o.trail || LOOK.trailBand);
      for (const [j, a, b, half, reach, kind] of BANDS) {
        const J = rest[side + j].clone(), P = rest[side + a], N = j === 'Hand' ? mid(rest[side + 'Index1'], rest[side + 'Pinky1']) : j === 'Foot' ? null : rest[side + b];
        const ax = N ? N.clone().sub(j === a ? J : P).normalize() : V3(0, 1, 0);
        if (kind === 2) J.addScaledVector(ax, 0.035);
        C.push(new THREE.Vector4(J.x, J.y, J.z, half)); A.push(new THREE.Vector4(ax.x, ax.y, ax.z, reach)); K.push(new THREE.Vector4(col.r, col.g, col.b, kind));
      }
    }
    const n = C.length;
    this.bandOn = { value: 1 };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uC: { value: C }, uA: { value: A }, uK: { value: K }, uBand: this.bandOn });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; uniform vec4 uC[${n}]; uniform vec4 uA[${n}]; uniform vec4 uK[${n}]; uniform float uBand;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float bandM = 0.0; vec3 bandC = vec3(0.0);
          for (int i = 0; i < ${n}; i++) {
            vec3 q = vRest - uC[i].xyz; float al = dot(q, uA[i].xyz), r = length(q - al * uA[i].xyz);
            float d = uK[i].w == 1.0 ? length(q) - uC[i].w * 1.32 : max(abs(al) - uC[i].w, r - uA[i].w);
            float aa = max(fwidth(d), 1e-5), m = 1.0 - smoothstep(-aa, aa, d);
            if (m > bandM) { bandM = m; bandC = uK[i].rgb; }
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, bandC, bandM * uBand);`);
    };
    mat.customProgramCacheKey = () => 'figure-bands-' + n;
  }

  /**
   * The whole swing at once: which way elbows, knees, hands and head face in every frame.
   * @param F [k][33] landmarks in golf coordinates. @param club [k] { grip, head } or null. @param fs frames a second
   */
  setMotion(F, club = null, fs = 120, P = null) {
    const n = F.length, g = this.g;
    this.F = F; this.club = club; this.fs = fs; this.P = P;
    const pt = (k, j) => g(F[k][j]);
    const smooth = (vec, w, fc) => { // vectors with a weight per frame -> smooth unit vectors
      const lam = lambdaFor(fs, fc), ww = Float64Array.from(w, (x) => x + 1e-4), out = Array.from({ length: n }, () => V3());
      if (n < 8) return vec.map((v) => v.clone().normalize());
      for (const c of ['x', 'y', 'z']) { const s = whittaker(Float64Array.from(vec, (v) => v[c]), ww, lam); for (let k = 0; k < n; k++) out[k][c] = s[k]; }
      return out.map((v, k) => (v.lengthSq() > 1e-8 ? v.normalize() : vec[k].clone().normalize()));
    };
    const S = (this.dir = {});
    for (const [side, sh, el, wr, hp, kn, an, he, to, ix, pk] of [['Left', 11, 13, 15, 23, 25, 27, 29, 31, 19, 17], ['Right', 12, 14, 16, 24, 26, 28, 30, 32, 20, 18]]) {
      const en = [], ew = [], kp = [], kw = [], ft = [], fw = [], ha = [], hs = [], hw = [];
      let last = null;
      for (let k = 0; k < n; k++) {
        const A = pt(k, sh), E = pt(k, el), W = pt(k, wr), u = E.clone().sub(A).normalize(), v = W.clone().sub(E).normalize(), N = V3().crossVectors(u, v), l = N.length();
        const M = l > 1e-4 ? N.clone().divideScalar(l) : last ? last.clone() : V3(side === 'Left' ? 1 : -1, 0, 0);
        en.push(M); ew.push(Math.min(1, l * 2.2) ** 2); last = M;
        const Hp = pt(k, hp), Kn = pt(k, kn), An = pt(k, an), foot = pt(k, to).sub(pt(k, he)).setY(0).normalize(), ax = An.clone().sub(Hp).normalize(), off = Kn.clone().sub(Hp), o2 = off.addScaledVector(ax, -off.dot(ax)), ol = o2.length();
        const bend = ol > 1e-4 ? o2.clone().divideScalar(ol) : foot.clone(), q = Math.min(1, ol / 0.05);
        kp.push(bend.multiplyScalar(0.35 + 0.65 * q).addScaledVector(foot, 0.65 * (1 - q) + 0.15).normalize()); kw.push(1);
        ft.push(foot); fw.push(1);
        // hands without a club: along the forearm, fingers by the finger dots
        hs.push(pt(k, ix).sub(pt(k, pk)).normalize()); ha.push(mid(pt(k, ix), pt(k, pk)).sub(W).normalize().lerp(v, 0.4).normalize()); hw.push(1);
      }
      S[side] = { elbow: smooth(en, ew, 5), knee: smooth(kp, kw, 4), foot: smooth(ft, fw, 5), along: smooth(ha, hw, 7), across: smooth(hs, hw, 12) };
    }
    this.hold(n, smooth);
    const nose = [], ears = [];
    for (let k = 0; k < n; k++) { const e = mid(pt(k, 7), pt(k, 8)); nose.push(pt(k, 0).sub(e).normalize()); ears.push(pt(k, 7).sub(pt(k, 8)).normalize()); }
    const one = new Array(n).fill(1); S.nose = smooth(nose, one, 2.5); S.ears = smooth(ears, one, 2.5);
    // the golfer's own proportions, the same all swing
    const med = (f) => { const a = F.map(f).filter(Number.isFinite).sort((x, y) => x - y); return a[a.length >> 1] || 1; }, d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    this.hipW = med((f) => d3(f[23], f[24])); this.shW = med((f) => d3(f[11], f[12]));
  }

  /**
   * Both fists on the grip, fixed to the club as a golfer's are: the back of the lead hand and the trail palm look
   * where the clubface looks, the thumbs lie on the toe side of the shaft. How far the club is rolled about its
   * shaft comes from the forearms (they come in from under it) and the club's own face. The wrists then go where
   * those hands have them, and the elbows follow on the side they were measured, with the arm's own lengths.
   */
  hold(n, smooth) {
    const { rest: R } = this.M, k0 = this.k, g = this.g, left = this.o.hand === 'left', c0 = this.club, P = (k, j) => g(this.F[k][j]);
    this.arms = { Left: [], Right: [] }; this.toe = null; this.hands = { Left: [], Right: [] };
    if (c0?.some(Boolean)) {
      const toe = [], w = [], K = (p) => this.P?.[p]?.k, ramp = (k, a, b) => { const x = Math.max(0, Math.min(1, (k - a) / (b - a || 1))); return x * x * (3 - 2 * x); };
      // the face is modelled at address, shaft parallel and impact; over the top and in the finish only the arms know
      const keyed = (k) => (Number.isFinite(K('P7')) ? 0.25 + 2.6 * Math.max(1 - ramp(k, K('P2'), K('P3')), ramp(k, K('P5'), K('P6')) * (1 - ramp(k, K('P8'), K('P9')))) : 0.9);
      for (let k = 0; k < n; k++) {
        const c = c0[k]; if (!c) { toe.push(V3(0, 0, 1)); w.push(0); continue; }
        const G = g(c.grip), d = g(c.head).sub(G).normalize(), perp = (q) => q.addScaledVector(d, -q.dot(d)), un = V3();
        for (const [el, wr, a] of [[13, 15, left ? 0.6 : 1], [14, 16, left ? 1 : 0.6]]) un.addScaledVector(perp(P(k, wr).sub(P(k, el)).normalize()), a);
        un.addScaledVector(perp(G.clone().sub(mid(P(k, 15), P(k, 16)))), 6);
        const t = un.multiplyScalar(-1); if (c.toe) t.addScaledVector(g(c.toe), keyed(k));
        toe.push(t); w.push(Math.min(1, t.length()));
      }
      this.toe = smooth(toe, w, 5);
    }
    for (const [side, sh, el, wr] of [['Left', 11, 13, 15], ['Right', 12, 14, 16]]) {
      const lead = (side === 'Left') !== left, rH = R[side + 'Hand'], ac0 = R[side + 'Index1'].clone().sub(R[side + 'Pinky1']).normalize(), al0 = mid(R[side + 'Index1'], R[side + 'Pinky1']).sub(rH); al0.addScaledVector(ac0, -al0.dot(ac0)).normalize();
      const t0 = R[side + 'Grip'].clone().sub(rH), pl0 = t0.clone().addScaledVector(ac0, -t0.dot(ac0)).addScaledVector(al0, -t0.dot(al0)).normalize(), sh0 = al0.clone().multiplyScalar(Math.cos(1.08)).addScaledVector(ac0, Math.sin(1.08));
      for (let k = 0; k < n; k++) {
        const A = P(k, sh), E = P(k, el), W = P(k, wr), c = c0?.[k];
        if (!c) { this.arms[side].push([E, W]); this.hands[side].push(turn(frame(ac0, al0), frame(this.dir[side].across[k], this.dir[side].along[k]))); continue; }
        const G = g(c.grip), d = g(c.head).sub(G).normalize(), toe = this.toe[k].clone(); toe.addScaledVector(d, -toe.dot(d)).normalize();
        const face = V3().crossVectors(d, toe).multiplyScalar(left ? 1 : -1); // the way the face looks
        const palm = face.multiplyScalar(lead ? -1 : 1).applyAxisAngle(d, (lead ? 0.22 : 0.1) * (left ? -1 : 1));
        const q = turn(frame(sh0, pl0), frame(d, palm)), at = G.addScaledVector(d, lead ? 0.055 : 0.138);
        const w = at.sub(t0.clone().applyQuaternion(q).multiplyScalar(k0)), move = w.clone().sub(W), far = move.length();
        if (far > 0.1) w.copy(W).addScaledVector(move, 0.1 / far);
        // the elbow: the arm's own lengths, stretched only if the grip is out of reach
        let l1 = E.distanceTo(A), l2 = W.distanceTo(E); const r = w.clone().sub(A), D = r.length(), ov = Math.max(1, (D * 1.002) / (l1 + l2)); l1 *= ov; l2 *= ov; r.divideScalar(D);
        const x = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + D * D) / (2 * D))), hgt = Math.sqrt(Math.max(0, l1 * l1 - x * x)), o = E.clone().sub(A); o.addScaledVector(r, -o.dot(r));
        if (o.lengthSq() < 1e-6) o.set(0, -1, 0);
        this.arms[side].push([A.clone().addScaledVector(r, x).addScaledVector(o.normalize(), hgt), w]); this.hands[side].push(q);
      }
    }
  }

  /** pose at frame x (a fraction sits between two frames) */
  update(x) {
    const F = this.F, n = F.length, k0 = Math.max(0, Math.min(n - 1, Math.floor(x))), k1 = Math.min(n - 1, k0 + 1), u = Math.max(0, Math.min(1, x - k0));
    const { rest: R, idx } = this.M, k = this.k, g = this.g;
    const T = (j) => (u ? g(F[k0][j]).lerp(g(F[k1][j]), u) : g(F[k0][j]));
    const D = (a) => (u ? a[k0].clone().lerp(a[k1], u).normalize() : a[k0].clone());
    const set = (name, at, q, sc = null, from = null) => { // rest point -> pose point, turned, scaled along the rest axes given
      const m = this.bones[idx[name]].matrixWorld.makeRotationFromQuaternion(q).setPosition(at);
      if (sc) m.multiply(sc); else m.scale(V3(k, k, k));
      const h = from || R[name]; m.multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)); return m;
    };
    /** scale k everywhere, times s along the direction d */
    const along = (d, s) => { const e = k * (s - 1), a = [d.x, d.y, d.z], m = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[3 * i + j] = e * a[i] * a[j] + (i === j ? k : 0); return new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1); };
    const at = (name, p) => p.clone().applyMatrix4(this.bones[idx[name]].matrixWorld);
    // ---- trunk: the pelvis turns by the hip line, the chest by the shoulder line, the spine shares the twist
    const hipM = mid(T(23), T(24)), shM = mid(T(11), T(12)), latP = T(23).sub(T(24)).normalize(), latC = T(11).sub(T(12)).normalize();
    const trunk = shM.clone().sub(hipM), tl = trunk.length(), up = V3(0, 1, 0), X = V3(1, 0, 0), dir = trunk.clone().normalize();
    const lateral = (lat, u0) => { const xx = lat.clone().normalize(), y = u0.clone().addScaledVector(xx, -u0.dot(xx)).normalize(); return new THREE.Matrix4().makeBasis(xx, y, V3().crossVectors(xx, y)); };
    const qOf = (lat, u0) => new THREE.Quaternion().setFromRotationMatrix(lateral(lat, u0));
    const wide = Math.max(0.85, Math.min(1.2, this.hipW / (k * R.LeftUpLeg.distanceTo(R.RightUpLeg)))), broad = Math.max(0.88, Math.min(1.15, this.shW / (k * R.LeftArm.distanceTo(R.RightArm))));
    let aim = dir.clone(), sy = tl / (k * this.sh0.distanceTo(this.hip0)), qp, qc;
    const spine = [['Spine', 0.25], ['Spine1', 0.6], ['Spine2', 1]];
    const build = () => {
      qp = qOf(latP, aim.clone().multiplyScalar(0.55).addScaledVector(up, 0.45)); qc = qOf(latC, aim);
      set('Hips', hipM, qp, new THREE.Matrix4().makeScale(k * wide, k * (0.5 + 0.5 * sy), k), this.hip0);
      let prev = 'Hips';
      for (const [b, w] of spine) { const p = at(prev, R[b]), sx = wide + (broad - wide) * w; set(b, p, qp.clone().slerp(qc, w), new THREE.Matrix4().makeScale(k * sx, k * sy, k)); prev = b; }
      return at('Spine2', this.sh0);
    };
    for (let i = 0; i < 5; i++) { const got = build().sub(hipM), gl = got.length(); aim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(got.divideScalar(gl), dir)).normalize(); sy *= tl / gl; }
    const miss = shM.clone().sub(build()); // the last few millimetres, shared up the spine
    spine.forEach(([b, w]) => { const e = this.bones[idx[b]].matrixWorld.elements; e[12] += miss.x * w; e[13] += miss.y * w; e[14] += miss.z * w; });
    // ---- neck and head: looking where the face looks
    const nose = D(this.dir.nose), ears = D(this.dir.ears), qh = new THREE.Quaternion().setFromRotationMatrix((() => { const xx = ears.clone(), z = nose.clone().addScaledVector(xx, -nose.dot(xx)).normalize(), y = V3().crossVectors(z, xx); return new THREE.Matrix4().makeBasis(xx, y, z); })());
    // (the nose sits below the line of the ears: the head is level when the nose points a little down)
    qh.multiply(new THREE.Quaternion().setFromAxisAngle(X, -0.12));
    set('Neck', at('Spine2', R.Neck), qc.clone().slerp(qh, 0.4)); set('Head', at('Neck', R.Head), qh);
    // ---- arms and legs: each bone from joint to joint
    const bone = (name, a, b, r0, r1, n0, n1) => { const d0 = r1.clone().sub(r0), l0 = d0.length(), d1 = b.clone().sub(a), q = turn(frame(d0, n0), frame(d1, n1)); set(name, a, q, along(d0.divideScalar(l0), d1.length() / (k * l0))); return q; };
    for (const [side, sh, el, wr, hp, kn, an] of [['Left', 11, 13, 15, 23, 25, 27], ['Right', 12, 14, 16, 24, 26, 28]]) {
      const dd = this.dir[side], ar = this.arms[side], A = T(sh), E = u ? ar[k0][0].clone().lerp(ar[k1][0], u) : ar[k0][0].clone(), W = u ? ar[k0][1].clone().lerp(ar[k1][1], u) : ar[k0][1].clone(), rA = R[side + 'Arm'], rF = R[side + 'ForeArm'], rH = R[side + 'Hand'];
      // the collar bone reaches from the chest to the shoulder
      const c0 = R[side + 'Shoulder'], c1 = at('Spine2', c0), base = rA.clone().sub(c0), want = A.clone().sub(c1), b1 = base.clone().applyQuaternion(qc);
      set(side + 'Shoulder', c1, new THREE.Quaternion().setFromUnitVectors(b1.clone().normalize(), want.clone().normalize()).multiply(qc), along(base.clone().normalize(), want.length() / (k * base.length())));
      const n0 = V3().crossVectors(rF.clone().sub(rA), rH.clone().sub(rF)), nE = D(dd.elbow);
      bone(side + 'Arm', A, E, rA, rF, n0, nE);
      // the hand is fixed to the club; half of its roll is carried by the forearm
      const hq = this.hands[side], qH = u ? hq[k0].clone().slerp(hq[k1], u) : hq[k0].clone(), fo0 = rH.clone().sub(rF), fo1 = W.clone().sub(E), q0 = turn(frame(fo0, n0), frame(fo1, nE));
      const ax = fo1.clone().normalize(), rel = qH.clone().multiply(q0.clone().invert()), tw = 2 * Math.atan2(rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, rel.w), tn = Math.atan2(Math.sin(tw), Math.cos(tw));
      const qF = new THREE.Quaternion().setFromAxisAngle(ax, tn * 0.5).multiply(q0), l0 = fo0.length();
      set(side + 'ForeArm', E, qF, along(fo0.clone().divideScalar(l0), fo1.length() / (k * l0))); set(side + 'Hand', W, qH);
      const H = T(hp), K = T(kn), N = T(an), rU = R[side + 'UpLeg'], rL = R[side + 'Leg'], rN = R[side + 'Foot'], Z = V3(0, 0, 1), pole = D(dd.knee), ft = D(dd.foot);
      bone(side + 'UpLeg', H, K, rU, rL, Z, pole); bone(side + 'Leg', K, N, rL, rN, Z, pole);
      // the shoe: pointing where the toe is, flat unless the heel is up
      const toe = T(side === 'Left' ? 31 : 32), t0 = R[side + 'ToeBase'].clone().sub(rN), fl = Math.hypot(toe.x - N.x, toe.z - N.z) || 1, drop = (N.y - toe.y) / fl, drop0 = -t0.y / Math.hypot(t0.x, t0.z), pitch = Math.max(-0.1, Math.min(1.1, Math.atan(drop) - Math.atan(drop0)));
      const f3 = ft.clone().setY(0).normalize(), sideAx = V3().crossVectors(up, f3).normalize(), y0 = Math.atan2(t0.x, t0.z), qY = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(f3.x, f3.z) - y0), qN = new THREE.Quaternion().setFromAxisAngle(sideAx, pitch < 0.12 ? 0 : pitch).multiply(qY);
      set(side + 'Foot', N, qN); set(side + 'ToeBase', at(side + 'Foot', R[side + 'ToeBase']), pitch < 0.12 ? qN : new THREE.Quaternion().setFromAxisAngle(sideAx, pitch * 0.35).multiply(qY));
    }
  }

  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }

  dispose() { if (!this.o.material) this.mat.dispose(); this.skel.dispose(); this.group.removeFromParent(); }
}
