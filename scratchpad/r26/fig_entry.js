// Renders the intro's dressed figure alone from several sides, for checking its shape.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Mannequin } from '../../src/ui/mannequin.js';
import { loadDemoSwing, OUTFIT } from '../../src/ui/demo3d.js';
window.__render = async (frameIx, views) => {
  const D = await loadDemoSwing();
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(700, 700); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.append(r.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#222');
  const pm = new THREE.PMREMGenerator(r); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x1d4a33, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(1.6, 4.2, 3.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfe8ff, 1.2); rim.position.set(-2.5, 2.5, -3); scene.add(rim);
  const g = (p) => new THREE.Vector3(p[0], p[2], p[1]);
  const body = new Mannequin({ hand: 'right', heightM: 1.8, toThree: g, color: '#EEEFF2', shoe: '#F4F3EF', outfit: OUTFIT });
  for (const m of body.mats) { m.envMap = env; m.envMapIntensity = 0.3; }
  scene.add(body.group);
  const k = frameIx === 'top' ? D.P.P4 : frameIx === 'addr' ? D.P.P1 : D.P.P7;
  body.update(D.frames[Math.round(k)].lm);
  const box = new THREE.Box3().setFromObject(body.group), c = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
  const out = [];
  for (const [x, y, z] of views) {
    cam.position.set(c.x + x, c.y + y, c.z + z); cam.lookAt(c); r.render(scene, cam);
    out.push(r.domElement.toDataURL('image/png'));
  }
  return out;
};
