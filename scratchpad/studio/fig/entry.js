// the figure on a bare stage, from a kept analysis
import * as THREE from 'three';
import { Figure } from '../../../src/ui/figure.js';
const dec = (s) => JSON.parse(s, (k, v) => (v === '__NaN' ? NaN : v === '__Inf' ? Infinity : v === '__-Inf' ? -Infinity : v));
window.__go = async (name, W = 700, H = 900) => {
  const R = dec(await (await fetch('results/' + name + '.json')).text()); window.R = R;
  const hs = R.hand === 'left' ? -1 : 1, g = (p) => new THREE.Vector3(p[0], p[2], p[1] * hs);
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.innerHTML = ''; document.body.append(r.domElement); r.domElement.style.cssText = `width:${W}px;height:${H}px`;
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#050506');
  sc.add(new THREE.HemisphereLight(0xffffff, 0x55565c, 1.5)); const dl = new THREE.DirectionalLight(0xffffff, 1.7); dl.position.set(1.4, 4, 3 * hs); dl.castShadow = true; dl.shadow.mapSize.set(2048, 2048); Object.assign(dl.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 10 }); dl.shadow.bias = -0.0006; dl.shadow.normalBias = 0.01; sc.add(dl);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ color: '#3a3a3d', roughness: 1 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; sc.add(fl);
  const fig = new Figure({ toThree: g, heightM: R.heightM, hand: R.hand }); fig.setMotion(R.fused.frames, R.club3d, (R.fused.t.length - 1) / (R.fused.t.at(-1) - R.fused.t[0]), R.P); sc.add(fig.group);
  const cam = new THREE.PerspectiveCamera(28, W / H, 0.05, 50);
  const club = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), new THREE.MeshStandardMaterial({ color: '#bbb' })); sc.add(club);
  window.__shot = (P, view) => { const k = typeof P === 'string' ? R.P[P].k : P; fig.update(k); const t = new THREE.Vector3(0, 0.9, 0.15 * hs); if (view === 'fo') cam.position.set(0, 1.1, t.z + 4.4 * hs); else if (view === 'dtl') cam.position.set(-4.4, 1.1, t.z); else if (view === 'back') cam.position.set(0, 1.1, t.z - 4.4 * hs); else if (view.startsWith('hands')) { const c = R.club3d[k], a = g(c.grip), b = g(c.head); t.copy(a).lerp(b, 0.12); const o = { handsf: [0, 0.1, 1], handsd: [-1, 0.1, 0.05], handsu: [0, 1, 0.2], handsb: [0.1, 0.1, -1] }[view]; cam.position.set(t.x + o[0] * 1.1, t.y + o[1] * 1.1, t.z + o[2] * 1.1 * hs); }
      else if (view === 'head') { t.copy(g(R.fused.frames[k][0])); cam.position.set(t.x - 0.6, t.y + 0.1, t.z + 1.1 * hs); } else if (view === 'feet') { t.copy(g(R.fused.frames[k][27])); t.y = 0.08; cam.position.set(t.x - 0.7, 0.5, t.z + 1.2 * hs); }
      else cam.position.set(-3, 1.6, t.z + 3 * hs); cam.lookAt(t);
    const c = R.club3d?.[k]; if (c) { const a = g(c.grip), b = g(c.head), d = b.clone().sub(a); club.position.copy(a).addScaledVector(d, 0.5); club.scale.y = d.length(); club.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); } r.render(sc, cam); return r.domElement.toDataURL('image/png'); };
  return Object.fromEntries(Object.entries(R.P).map(([a, b]) => [a, b.k]));
};
