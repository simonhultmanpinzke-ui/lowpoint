// Runs in the browser for make.mjs: poses the dressed golfer (dress.js), reads the picture back as codes and traces every area (trace.js).
import * as THREE from 'three';
import { build, AREAS } from './dress.js';
import { Figure } from '../../src/ui/figure.js';
import { blur, outlines, area, simplify } from './trace.js';

const SIZE = 1300, SPAN = 2.95;                     // pixels across, and metres across at the golfer
const LAYERS = ['shoe', 'pants', 'pantsL', 'shirt', 'shirtL', 'skin', 'skinL', 'glove', 'cap', 'capL']; // drawn in this order; L: the part in the light
const V = (...a) => new THREE.Vector3(...a);

window.start = async () => {
  THREE.ColorManagement.enabled = false;
  const B = await build(), r = new THREE.WebGLRenderer({ antialias: false, alpha: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setSize(SIZE, SIZE);
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE), px = new Uint8Array(SIZE * SIZE * 4), cam = new THREE.PerspectiveCamera(12, 1, 0.1, 60);
  for (const [k, a] of Object.entries(AREAS)) if (a < 9) { B.uni.uCol.value[a * 2].setRGB((a * 10) / 255, 0, 0); B.uni.uCol.value[a * 2 + 1].setRGB((a * 10 + 5) / 255, 0, 0); }
  const codeMat = (a) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((a * 10) / 255, 0, 0), side: THREE.DoubleSide }), mS = codeMat(AREAS.shaft), mH = codeMat(AREAS.head);
  B.built.group.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); o.material = o.geometry.boundingBox.max.y > 0.3 ? mS : mH; } });
  B.scene.add(B.built.group);

  // ---- the poses: the swing itself, and the way back from the finish to the ball: the arms come down in front, the club with them
  const F = B.F, C = B.club, lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), un = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, sm = (u) => u * u * (3 - 2 * u);
  const BACK = { from: 205, to: 197, n: 26 }, A = B.D.P.P1, back = [];
  for (let i = 0; i <= BACK.n; i++) {
    const u = i / BACK.n, w = sm(u), k = Math.round(BACK.from + (BACK.to - BACK.from) * u), lm = F[k].lm.map((p, j) => lerp(p, F[A].lm[j], w)), a0 = V(...C[k].ax), a1 = V(...C[A].ax), t0 = V(...C[k].toe), t1 = V(...C[A].toe);
    const q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(a0, a1), w), ax = a0.clone().applyQuaternion(q), toe = t0.clone().applyQuaternion(q).lerp(t1, w); toe.addScaledVector(ax, -toe.dot(ax)).normalize();
    const grip = lerp(C[k].grip, C[A].grip, w), face = ax.clone().cross(toe).multiplyScalar(1); if (face.dot(V(...lerp(C[k].face, C[A].face, w))) < 0) face.negate();
    back.push({ lm, c: { grip, head: grip.map((v, j) => v - ax.toArray()[j] * B.len), ax: ax.toArray(), toe: toe.toArray(), face: face.toArray() } });
  }
  const body2 = new Figure({ hand: 'right', heightM: 1.8, toThree: B.g, bands: false }); body2.setMotion(back.map((b) => b.lm), back.map((b) => b.c), 120, null);

  const look = (az, el) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180, d = SPAN / 2 / Math.tan((6 * Math.PI) / 180), t = V(0, 0.95, 0.25); cam.position.set(t.x - Math.sin(a) * Math.cos(e) * d, t.y + Math.sin(e) * d, t.z + Math.cos(a) * Math.cos(e) * d); cam.lookAt(t); cam.updateMatrixWorld(); };
  const flatPt = (p) => { const q = B.g(p).project(cam); return [((q.x + 1) / 2) * SIZE, ((1 - q.y) / 2) * SIZE]; };
  const read = () => { r.setRenderTarget(target); r.setClearColor(0, 1); r.render(B.scene, cam); r.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, px); r.setRenderTarget(null); const out = new Uint8Array(SIZE * SIZE); for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = px[4 * ((SIZE - 1 - y) * SIZE + x)]; return out; };

  /** one picture: { areas: [[loop, ...] per layer], club: { butt, neck, seen: [[a, b], ...], head: [loop] } } */
  const picture = (which, k) => {
    let c;
    if (which === 'swing') { B.body.update(k); c = C[k]; } else { body2.update(k); c = back[k].c; B.body.bones.forEach((b, i) => b.matrixWorld.copy(body2.bones[i].matrixWorld)); }
    const m = new THREE.Matrix4().makeBasis(B.g(c.toe), B.g(c.ax), B.g(c.face)); m.setPosition(B.g(c.head).addScaledVector(B.g(c.ax), -0.0104)); B.built.group.matrix.copy(m); B.built.group.updateMatrixWorld(true);
    B.built.group.visible = false; const code = read(); B.built.group.visible = true; const both = read();
    // the box round the golfer
    let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (code[y * SIZE + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 -= 8; y0 -= 8; x1 += 8; y1 += 8; const w = x1 - x0 + 1, h = y1 - y0 + 1, at = (x, y) => code[(y + y0) * SIZE + x + x0];
    const kind = new Uint8Array(w * h), lit = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = at(x, y); if (!v) continue; const a = Math.floor(v / 10 + 0.01); kind[y * w + x] = a === AREAS.belt ? AREAS.shirt : a; lit[y * w + x] = v % 10 === 0 ? 1 : 0; }
    const place = (n) => LAYERS.indexOf(n), later = (n) => { const i = place(n); return new Set(LAYERS.slice(i + 1).filter((q) => !q.endsWith('L')).map((q) => AREAS[q])); };
    const areas = LAYERS.map((n) => {
      const L = n.endsWith('L'), base = L ? n.slice(0, -1) : n, a = AREAS[base], over = later(L ? base : n), f = new Float32Array(w * h);
      for (let i = 0; i < f.length; i++) f[i] = kind[i] === a && (!L || lit[i]) ? 1 : 0;
      // it goes on a little under what is drawn over it, so no seam shows between two areas
      const wide = blur(f, w, h, 3, 1); for (let i = 0; i < f.length; i++) if (!f[i] && over.has(kind[i]) && wide[i] > 0.02) f[i] = 1;
      return outlines(blur(f, w, h, L ? 3 : 1, L ? 3 : 2), w, h).filter((p) => Math.abs(area(p)) > (L ? 90 : 26)).map((p) => simplify(p, 0.95).map(([x, y]) => [x + x0, y + y0]));
    });
    // the club: where the shaft can be seen past the body, and the outline of its head
    const butt = flatPt(c.grip.map((v, i) => v + c.ax[i] * 0.002)), neck = flatPt(c.head.map((v, i) => v + c.ax[i] * 0.03)), N = 160, vis = []; let open = -1;
    for (let i = 0; i <= N; i++) { const x = butt[0] + ((neck[0] - butt[0]) * i) / N, y = butt[1] + ((neck[1] - butt[1]) * i) / N; let on = false; for (let dy = -2; dy <= 2 && !on; dy++) for (let dx = -2; dx <= 2 && !on; dx++) { const v = both[Math.round(y + dy) * SIZE + Math.round(x + dx)]; if (v === AREAS.shaft * 10 || v === AREAS.head * 10) on = true; } if (on && open < 0) open = i; if ((!on || i === N) && open >= 0) { if (i - open > 2) vis.push([open / N, i / N]); open = -1; } }
    const hf = new Float32Array(SIZE * 1); let hx0 = SIZE, hy0 = SIZE, hx1 = 0, hy1 = 0; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (both[y * SIZE + x] === AREAS.head * 10) { hx0 = Math.min(hx0, x); hx1 = Math.max(hx1, x); hy0 = Math.min(hy0, y); hy1 = Math.max(hy1, y); }
    let head = []; if (hx1 > hx0) { hx0 -= 6; hy0 -= 6; const W = hx1 - hx0 + 7, H = hy1 - hy0 + 7, f = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = both[(y + hy0) * SIZE + x + hx0] === AREAS.head * 10 ? 1 : 0; head = outlines(blur(f, W, H, 1, 1), W, H).filter((p) => Math.abs(area(p)) > 12).map((p) => simplify(p, 0.5).map(([x, y]) => [x + hx0, y + hy0])); }
    return { areas, club: { butt, neck, seen: vis, head } };
  };
  look(32, 5);
  window.frames = (list) => list.map(([w, k]) => picture(w, k));
  window.side = () => { look(90, 4); const p = picture('swing', A), ball = flatPt(B.D.ball); look(32, 5); return { p, ball, hands: flatPt([0, 1, 2].map((i) => (F[A].lm[15][i] + F[A].lm[16][i]) / 2)), hands3: null }; };
  // the clubhead's middle and a point halfway down the shaft at every frame of the capture, for the streak behind the club
  const mid = C.map((c) => flatPt(c.head.map((v, i) => v + c.toe[i] * 0.035))), half = C.map((c) => flatPt(c.head.map((v, i) => v + c.ax[i] * B.len * 0.5)));
  return { P: B.D.P, n: F.length, back: back.length, layers: LAYERS, size: SIZE, scale: SIZE / SPAN, ball: flatPt(B.D.ball), mid, half };
};
