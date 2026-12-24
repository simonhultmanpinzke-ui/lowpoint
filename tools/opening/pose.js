// Poses the skinned human from the mocap swing. Three coordinates: X toward the target (golfer's left), Y up, Z toward the ball.
import * as THREE from 'three';
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const toT = (p) => new THREE.Vector3(p[0], p[2], p[1]);
export const toG = (v) => [v.x, v.z, v.y];

export function decode(H) {
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  return { n: H.n, pos: new Float32Array(bytes(H.pos)), idx: new Uint32Array(bytes(H.idx)), si: new Uint8Array(bytes(H.si)), sw: new Float32Array(bytes(H.sw)), bones: H.bones.map((b) => ({ ...b, head: V(b.head), tail: V(b.tail) })) };
}
/** orthonormal basis matrix from a primary direction and a secondary hint: columns (secondary', primary, cross) */
function basis(primary, hint) {
  const y = primary.clone().normalize();
  const x = hint.clone().addScaledVector(y, -hint.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z);
}
const rotTo = (restB, poseB) => new THREE.Quaternion().setFromRotationMatrix(poseB.clone().multiply(restB.clone().transpose()));

export class Poser {
  constructor(D, scale) {
    this.D = D; this.s = scale;
    this.B = Object.fromEntries(D.bones.map((b, i) => [b.name, i]));
    this.rest = D.bones.map((b) => b.head.clone().multiplyScalar(scale));
    const R = (n) => this.rest[this.B[n]];
    this.hipMid0 = R('LeftUpLeg').clone().add(R('RightUpLeg')).multiplyScalar(0.5);
    this.legLen = R('LeftUpLeg').distanceTo(R('LeftLeg')) + R('LeftLeg').distanceTo(R('LeftFoot'));
    this.armLen = R('LeftArm').distanceTo(R('LeftForeArm')) + R('LeftForeArm').distanceTo(R('LeftHand'));
    // rest face points: nose tip and ears
    const p = D.pos; let nose = null, le = null, re = null;
    const yH = R('Head').y / scale;
    for (let i = 0; i < D.n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      if (y < yH - 0.02 || y > yH + 0.14) continue;
      if (Math.abs(x) < 0.01 && (!nose || z > nose.z)) nose = new THREE.Vector3(x, y, z);
      if (!le || x > le.x) le = new THREE.Vector3(x, y, z);
      if (!re || x < re.x) re = new THREE.Vector3(x, y, z);
    }
    this.face0 = { nose, le, re };
    this.fists = this.makeFists();
    let lowest = 1e9; for (let i = 0; i < D.n; i++) lowest = Math.min(lowest, p[i * 3 + 1]); this.sole = lowest * scale;
  }
  /** Fingers closed round a grip, as the app's own figure has them (tools/figure/prep.py): each finger bone's turn and place in the hand at rest. */
  makeFists() {
    const B = this.B, rest = this.rest, s = this.s, out = {}, V0 = () => new THREE.Vector3();
    for (const side of ['Left', 'Right']) {
      const h = rest[B[side + 'Hand']], i1 = rest[B[side + 'HandIndex1']], p1 = rest[B[side + 'HandPinky1']], ac = i1.clone().sub(p1).normalize(), u = i1.clone().add(p1).multiplyScalar(0.5).sub(h); u.addScaledVector(ac, -u.dot(ac)).normalize();
      const mt = rest[B[side + 'HandMiddle3']].clone().sub(rest[B[side + 'HandMiddle1']]), palm = V0().crossVectors(ac, u); if (palm.dot(mt.clone().normalize().addScaledVector(u, -mt.dot(u) / mt.length())) < 0) palm.negate();
      const sgn = Math.sign(V0().crossVectors(ac, u).dot(palm)) || 1, bones = {}, ring = [];
      const about = (q, j) => new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(j.clone().sub(j.clone().applyQuaternion(q)));
      for (const fg of ['Index', 'Middle', 'Ring', 'Pinky']) {
        const T = new THREE.Matrix4(), f0 = rest[B[`${side}Hand${fg}2`]].clone().sub(rest[B[`${side}Hand${fg}1`]]), flat = u.clone().multiplyScalar(f0.length());
        for (let k = 1; k <= 3; k++) {
          const n = `${side}Hand${fg}${k}`; if (B[n] === undefined) break; const j = rest[B[n]], q = new THREE.Quaternion().setFromAxisAngle(ac, [1.18, 1.62, 1.05][k - 1] * sgn);
          if (k === 1) q.multiply(new THREE.Quaternion().setFromUnitVectors(f0.clone().normalize(), flat.clone().multiplyScalar(0.75).addScaledVector(f0, 0.25).normalize()));
          T.multiply(about(q, j)); bones[n] = T.clone(); if (fg === 'Middle') ring.push(j.clone().applyMatrix4(T));
        }
      }
      const grip = ring.reduce((a, b) => a.add(b), V0()).multiplyScalar(1 / ring.length), t1 = rest[B[side + 'HandThumb1']], t3 = rest[B[side + 'HandThumb3']];
      const want = grip.clone().addScaledVector(palm, 0.016 * s).addScaledVector(u, -0.012 * s).addScaledVector(ac, 0.045 * s).sub(t1), A = about(new THREE.Quaternion().setFromUnitVectors(t3.clone().sub(t1).normalize(), want.normalize()), t1);
      for (let k = 1; k <= 3; k++) if (B[`${side}HandThumb${k}`] !== undefined) bones[`${side}HandThumb${k}`] = A;
      // the shaft lies across the fingers: from the heel of the hand to the first joint of the forefinger
      const t0 = grip.clone().sub(h), al0 = u, pl0 = t0.clone().addScaledVector(ac, -t0.dot(ac)).addScaledVector(al0, -t0.dot(al0)).normalize(), sh0 = al0.clone().multiplyScalar(Math.cos(1.08)).addScaledVector(ac, Math.sin(1.08));
      out[side] = { bones, t0, pl0, sh0 };
    }
    return out;
  }
  /** where a hand is that holds the club: its turn, and the wrist's place. hold: { butt, dir (down the shaft), toe }, three coordinates */
  onGrip(side, hold) {
    const lead = side === 'Left', F = this.fists[side], d = hold.dir, toe = hold.toe.clone(); toe.addScaledVector(d, -toe.dot(d)).normalize();
    const palm = new THREE.Vector3().crossVectors(d, toe).multiplyScalar(lead ? 1 : -1).applyAxisAngle(d, lead ? 0.22 : 0.1), q = rotTo(basis(F.sh0, F.pl0), basis(d, palm));
    return { q, w: hold.butt.clone().addScaledVector(d, lead ? 0.055 : 0.138).sub(F.t0.clone().applyQuaternion(q)) };
  }
  /** lm: 33 mocap points (golf); returns { q: per-bone world quaternion, p: per-bone world head position, joints } */
  pose(lm, o = {}) {
    const B = this.B, n = this.D.bones.length, T = lm.map(toT), rest = this.rest;
    const q = Array.from({ length: n }, () => new THREE.Quaternion()), p = Array.from({ length: n }, () => new THREE.Vector3());
    const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
    const up = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
    const hipM = mid(T[23], T[24]), shM = mid(T[11], T[12]);
    const latP = T[23].clone().sub(T[24]).normalize(), latC = T[11].clone().sub(T[12]).normalize();
    const trunk = shM.clone().sub(hipM).normalize();
    const restB = basis(up, X);
    // bend the trunk so the drawn neck base lands on the mocap's shoulder middle direction
    let aim = trunk.clone();
    let qp, qc;
    const chain = ['Spine', 'Spine1', 'Spine2'], mix = [0.3, 0.65, 1];
    const setSpine = () => {
      const upP = trunk.clone().multiplyScalar(0.65).add(up.clone().multiplyScalar(0.35)); // the hips hinge with most of the lean
      // the pelvis turns by its hip line, the chest by its shoulder line
      qp = rotTo(restB, basisLat(latP, upP)); qc = rotTo(restB, basis(aim, latC));
      q[B.Hips].copy(qp);
      const off0 = rest[B.Hips].clone().sub(this.hipMid0);
      p[B.Hips].copy(hipM).add(off0.applyQuaternion(qp));
      let prev = B.Hips;
      chain.forEach((c, i) => {
        const b = B[c];
        p[b].copy(rest[b]).sub(rest[prev]).applyQuaternion(q[prev]).add(p[prev]);
        q[b].copy(qp).slerp(qc, mix[i]);
        prev = b;
      });
    };
    // (the chest stands along the trunk and its shoulder line is squared to that, not the other way round: held to the shoulder line
    // the trunk could not always be met, leaned further every time, and a third of the made-up golfers folded up. 2026-12-23)
    for (let it = 0; it < 4; it++) {
      setSpine();
      const s2 = B.Spine2, sh0 = mid(rest[B.LeftArm], rest[B.RightArm]);
      const got = sh0.clone().sub(rest[s2]).applyQuaternion(q[s2]).add(p[s2]);
      const err = new THREE.Quaternion().setFromUnitVectors(got.sub(hipM).normalize(), trunk);
      aim.applyQuaternion(err).normalize();
    }
    setSpine();
    const child = (c, par) => { p[B[c]].copy(rest[B[c]]).sub(rest[B[par]]).applyQuaternion(q[B[par]]).add(p[B[par]]); };
    // neck and head
    child('Neck', 'Spine2'); child('Head', 'Spine2');
    const f0 = this.face0, e0 = mid(f0.le, f0.re);
    const headB0 = basis(f0.nose.clone().sub(e0), f0.le.clone().sub(f0.re));
    const headB = basis(T[0].clone().sub(mid(T[7], T[8])), T[7].clone().sub(T[8]));
    const qh = rotTo(headB0, headB);
    q[B.Neck].copy(qc).slerp(qh, 0.4);
    child('Head', 'Neck'); q[B.Head].copy(qh);
    // arms
    for (const [side, sh, el, wr, ix, pk] of [['Left', 11, 13, 15, 19, 17], ['Right', 12, 14, 16, 20, 18]]) {
      const cl = B[side + 'Shoulder'], a = B[side + 'Arm'], f = B[side + 'ForeArm'], h = B[side + 'Hand'];
      child(side + 'Shoulder', 'Spine2');
      const cl0 = rest[a].clone().sub(rest[cl]), want = T[sh].clone().sub(p[cl]);
      const base = cl0.clone().applyQuaternion(qc);
      const dq = new THREE.Quaternion().setFromUnitVectors(base.clone().normalize(), base.clone().normalize().lerp(want.normalize(), o.clav ?? 0.8).normalize());
      q[cl].copy(dq).multiply(qc);
      child(side + 'Arm', side + 'Shoulder');
      const L1 = rest[f].distanceTo(rest[a]), L2 = rest[h].distanceTo(rest[f]);
      if (o.hold) { // the shoulder blade gives: a shoulder reaches after its hand before the arm goes straight
        const to = this.onGrip(side, o.hold).w.clone().sub(p[a]), r = to.length(), soft = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(0.42)), over = r - soft, give = over > -0.03 ? Math.min(0.075, 0.015 * Math.log(1 + Math.exp(over / 0.015))) : 0;
        if (give > 0) { const l = p[a].distanceTo(p[cl]), u0 = p[a].clone().sub(p[cl]).normalize(), u1 = p[a].clone().addScaledVector(to, give / r).sub(p[cl]).normalize(); q[cl].premultiply(new THREE.Quaternion().setFromUnitVectors(u0, u1)); p[a].copy(p[cl]).addScaledVector(u1, l); }
      }
      const held = o.hold ? this.onGrip(side, o.hold) : null, E = ik(p[a], held ? held.w : T[wr], L1, L2, T[el]);
      p[f].copy(E.mid); p[h].copy(E.end); if (held) (this.short = this.short || {})[side] = E.end.distanceTo(held.w);
      const up0 = rest[f].clone().sub(rest[a]), fo0 = rest[h].clone().sub(rest[f]), n0 = new THREE.Vector3().crossVectors(up0, fo0);
      const u1 = p[f].clone().sub(p[a]), f1 = p[h].clone().sub(p[f]), n1 = new THREE.Vector3().crossVectors(u1, f1);
      if (n1.length() < 1e-5) n1.copy(n0).applyQuaternion(qc);
      q[a].copy(rotTo(basis(up0, n0), basis(u1, n1)));
      // the hand: along wrist to knuckles, across index to pinky; the forearm's twist sits between elbow and hand
      const i0 = rest[B[side + 'HandIndex1']], k0 = rest[B[side + 'HandPinky1']];
      const hd0 = mid(i0, k0).sub(rest[h]), ac0 = i0.clone().sub(k0);
      const hd1 = mid(T[ix], T[pk]).sub(T[wr]), ac1 = T[ix].clone().sub(T[pk]);
      if (held) q[h].copy(held.q); else q[h].copy(rotTo(basis(hd0, ac0), basis(hd1, ac1)));
      const qf0 = rotTo(basis(fo0, n0), basis(f1, n1));
      // twist of the hand about the forearm, half of it carried by the forearm bone
      const rel = q[h].clone().multiply(qf0.clone().invert()), ax = f1.clone().normalize();
      const tw = 2 * Math.atan2(rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, rel.w);
      const twn = Math.atan2(Math.sin(tw), Math.cos(tw));
      q[f].copy(new THREE.Quaternion().setFromAxisAngle(ax, twn * 0.5)).multiply(qf0);
      if (held) { // closed round the shaft
        const e = new THREE.Vector3(), r = new THREE.Quaternion(), z = new THREE.Vector3();
        for (const [nm, M] of Object.entries(this.fists[side].bones)) { const b = B[nm]; M.decompose(e, r, z); q[b].copy(q[h]).multiply(r); p[b].copy(rest[b]).applyMatrix4(M).sub(rest[h]).applyQuaternion(q[h]).add(p[h]); }
        continue;
      }
      // fingers curled round the grip
      const curl = o.curl ?? 1.15, axis0 = ac0.clone().normalize();
      const midTip = rest[B[side + 'HandMiddle3']].clone().sub(rest[B[side + 'HandMiddle1']]).normalize(), hdn = hd0.clone().normalize();
      const palm = midTip.clone().addScaledVector(hdn, -midTip.dot(hdn));
      const sgn = Math.sign(new THREE.Vector3().crossVectors(axis0, hdn).dot(palm)) || 1;
      for (const fg of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
        let par = side + 'Hand', ang = 0;
        for (let i = 1; i <= 4; i++) {
          const nm = side + 'Hand' + fg + i;
          if (B[nm] === undefined) break;
          child(nm, par);
          ang += (fg === 'Thumb' ? 0.35 : curl * (i === 1 ? 0.85 : 1)) * sgn;
          q[B[nm]].copy(q[h]).multiply(new THREE.Quaternion().setFromAxisAngle(axis0, ang));
          par = nm;
        }
      }
    }
    // legs
    for (const [side, hp, kn, an, he, to] of [['Left', 23, 25, 27, 29, 31], ['Right', 24, 26, 28, 30, 32]]) {
      const a = B[side + 'UpLeg'], f = B[side + 'Leg'], h = B[side + 'Foot'], t = B[side + 'ToeBase'];
      child(side + 'UpLeg', 'Hips');
      const L1 = rest[f].distanceTo(rest[a]), L2 = rest[h].distanceTo(rest[f]);
      const E = ik(p[a], T[an], L1, L2, T[kn]);
      p[f].copy(E.mid); p[h].copy(E.end);
      const foot = T[to].clone().sub(T[he]);
      const pole = E.mid.clone().sub(mid(p[a], p[h])); if (pole.length() < 0.02) pole.copy(foot); else pole.normalize().multiplyScalar(0.7).add(foot.clone().normalize().multiplyScalar(0.3));
      const fwd0 = new THREE.Vector3(0, 0, 1);
      q[a].copy(rotTo(basis(rest[f].clone().sub(rest[a]), fwd0), basis(p[f].clone().sub(p[a]), pole)));
      q[f].copy(rotTo(basis(rest[h].clone().sub(rest[f]), fwd0), basis(p[h].clone().sub(p[f]), pole)));
      const ank = T[an].clone().sub(T[he]);
      const fb0 = basis(new THREE.Vector3(0, 0, 1), up), fb = basis(foot, ank.lengthSq() > 1e-6 ? ank : up);
      q[h].copy(rotTo(fb0, fb));
      if (o.hold) { // the shoe never goes into the ground: up on its toe the foot tips about the ball of the foot, and the toes stay flat on the grass
        const tp = () => rest[t].clone().sub(rest[h]).applyQuaternion(q[h]).add(p[h]).y, low = rest[t].y - this.sole, ax = new THREE.Vector3().crossVectors(up, foot.clone().setY(0)).normalize();
        for (let i = 0; i < 40 && tp() < low - 0.002; i++) q[h].premultiply(new THREE.Quaternion().setFromAxisAngle(ax, -0.03));
        child(side + 'ToeBase', side + 'Foot'); const flat = rotTo(fb0, basis(foot.clone().setY(0), up)); q[t].copy(q[h]).slerp(flat, 0.9);
        continue;
      }
      child(side + 'ToeBase', side + 'Foot'); q[t].copy(q[h]);
    }
    for (let i = 0; i < n; i++) if (p[i].lengthSq() === 0 && this.D.bones[i].parent >= 0) { const par = this.D.bones[i].parent; p[i].copy(rest[i]).sub(rest[par]).applyQuaternion(q[par]).add(p[par]); q[i].copy(q[par]); }
    return { q, p, qp, qc };
  }
}
function basisLat(lat, upHint) { // columns as basis(): x lateral, y up, z forward
  const x = lat.clone().normalize();
  const y = upHint.clone().addScaledVector(x, -upHint.dot(x)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z);
}
function ik(A, Tgt, L1, L2, pole) {
  const d = Tgt.clone().sub(A), dl = Math.min(L1 + L2 - 1e-4, Math.max(Math.abs(L1 - L2) + 1e-4, d.length()));
  const u = d.normalize(), x = (L1 * L1 - L2 * L2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
  const w = pole.clone().sub(A), nn = w.addScaledVector(u, -w.dot(u)).normalize();
  return { mid: A.clone().addScaledVector(u, x).addScaledVector(nn, h), end: A.clone().addScaledVector(u, dl) };
}
