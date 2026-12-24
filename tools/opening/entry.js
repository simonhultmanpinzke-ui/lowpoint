import { Golfer, decodeSwing } from './golfer.js';
import * as THREE from 'three';
window.__open = async (mesh, over = {}) => {
  const [H, S] = await Promise.all([fetch(mesh).then((r) => r.json()), fetch('/demo/swing.json').then((r) => r.json())]);
  const cfg = { view: 'fo', seed: 5, W: 540, H: 720, sky: 'blue', club: '7i', shirt: '#f2f2f0', pants: '#23262d', skin: '#c99b7c', cap: '#f4f4f2', grass: '#5f8038', clutter: false, dist: 4.4, fov: 32, camH: 1.1, yaw: 0, aimZ: 1.0, gen: true, way: true, hold: true, sunAz: 60, ...over };
  const G = (window.__g = new Golfer(H, decodeSwing(S), cfg)); const P = {}; for (const k in G.M.P) P[k] = G.gen.tOf(G.M.P[k]);
  return { P, T: G.gen.T, scale: G.scale, height: G.heightM, L: G.L, ball: G.ball0, miss: G.miss, bones: G.D.bones.map((b) => b.name), rest: G.poser.rest.map((v) => v.toArray()) };
};
window.__pic = (t) => { const G = window.__g; G.set(G.gen.at(t)); G.r.render(G.sc, G.cam); return G.cv.toDataURL('image/jpeg', 0.92); };
window.__pose = (t) => {
  const G = window.__g, x = G.gen.at(t), tr = G.set(x), p = G.poser, c = G.placeClub(poseAt2(G, x), x), T = p.pose(poseAt2(G, x).lm, { hold: { butt: g3(c.butt), dir: g3(c.axis).negate(), toe: g3(c.toe) } });
  return { q: T.q.map((q) => q.toArray()), p: T.p.map((v) => v.toArray()), club: G.club.matrix.toArray(), j: tr.joints, headC: tr.headC, short: { ...p.short } };
};
const g3 = (p) => new THREE.Vector3(p[0], p[2], p[1]);
import { poseAt } from './golfer.js';
const poseAt2 = (G, x) => poseAt(G.M, x);
window.__club = () => { const G = window.__g, out = []; G.club.updateMatrixWorld(true); for (const m of G.club.children) { if (!m.isMesh) continue; m.updateMatrix(); const g = m.geometry.clone().applyMatrix4(m.matrix), M = [].concat(m.material)[0]; out.push({ pos: Array.from(g.attributes.position.array), idx: g.index ? Array.from(g.index.array) : null, color: M.color ? M.color.getHexString() : 'ffffff', metal: M.metalness ?? 0, rough: M.roughness ?? 0.5, nMat: [].concat(m.material).length, name: m.name }); } return { parts: out, face: G.faceC.toArray(), headC: G.headC.toArray() }; };
