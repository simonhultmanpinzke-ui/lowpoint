// The 3D stage: a black studio with a grid floor, the golfer as a smooth figure or as a skeleton, gold lines through the
// shoulders and the hips, the club, the paths of the hands and of the middle of the clubhead, and the fixed swing over it.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { rigFrames } from '../engine/rig.js';
import { clubSpec, slerp } from '../engine/club3d.js';
import { sides } from '../engine/geometry.js';
import { LM } from '../engine/landmarks.js';
import { robustSmooth, lambdaFor, turnFrame } from '../engine/smooth.js';
import { buildClub } from './clubmodel.js';
import { Figure } from './figure.js';
import { Stickman } from './stickman.js';
import { LOOK } from './look.js';
import { density } from '../util/device.js';

// the fixed swing: see-through signal orange over the golfer's own; on its own, the figure itself moves the fixed way
export const GHOST = '#FF6A2B';
const MAX_DIFF = 4; // difference lines drawn at once, the largest first
const STAGE = '#050506', FLOOR = '#47474B', FOV = 28;
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const mix3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** the joints at a moment between two frames */
export function bodyAt(F, x) {
  const n = F.length, k = Math.max(0, Math.min(n - 1, Math.floor(x))), u = Math.max(0, Math.min(1, x - k)); if (u < 0.002 || k + 1 >= n) return F[k];
  const A = F[k], B = F[k + 1]; return A.map((p, j) => [p[0] + (B[j][0] - p[0]) * u, p[1] + (B[j][1] - p[1]) * u, p[2] + (B[j][2] - p[2]) * u, p[3]]);
}
/** the club at a moment between two frames: turned about the hands, not slid */
export function clubAt(C, x) {
  if (!C) return null;
  const n = C.length, k = Math.max(0, Math.min(n - 1, Math.floor(x))), u = Math.max(0, Math.min(1, x - k)), a = C[k], b = C[k + 1]; if (u < 0.002 || !a || !b) return a || (u > 0.5 ? b : null) || null;
  const axis = slerp(a.axis, b.axis, u), grip = mix3(a.grip, b.grip, u), L = a.len || dist3(a.grip, a.head), out = { ...a, axis, grip, head: [grip[0] - axis[0] * L, grip[1] - axis[1] * L, grip[2] - axis[2] * L] };
  if (a.toe && b.toe) { const t = slerp(a.toe, b.toe, u), d = t[0] * axis[0] + t[1] * axis[1] + t[2] * axis[2], q = [t[0] - axis[0] * d, t[1] - axis[1] * d, t[2] - axis[2] * d], l = Math.hypot(...q) || 1; out.toe = q.map((v) => v / l); out.face = cross3(out.toe, axis); }
  return out;
}

function dotTexture(fill) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(11, 11, 12, 0.72)'; g.beginPath(); g.arc(32, 32, 31, 0, 7); g.fill();
  g.fillStyle = fill; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(32, 32, 11, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The floor: half-metre squares, every other line stronger, fading into the dark. */
function floorMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: FLOOR });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDark = { value: new THREE.Color(STAGE) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFloor;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFloor; uniform vec3 uDark;
      float lines(vec2 uv, float w) { // lines of even width that thin out instead of flickering in the distance
        vec2 d = fwidth(uv), t = vec2(w), dr = clamp(t, d, vec2(0.5)), aa = d * 1.5, g = 1.0 - abs(fract(uv) * 2.0 - 1.0);
        vec2 l = smoothstep(dr + aa, dr - aa, g) * clamp(t / dr, 0.0, 1.0); l = mix(l, t, clamp(d * 2.0 - 1.0, 0.0, 1.0)); return mix(l.x, 1.0, l.y);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62), max(lines(vFloor.xz, 0.022) * 0.95, lines(vFloor.xz * 2.0, 0.018) * 0.42));`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uDark, smoothstep(3.6, 8.5, length(vFloor.xz)));`);
  };
  return m;
}

export class Viewer3D {
  constructor(container, { hand = 'right', kind = 'swing', heightM = 1.78 } = {}) {
    this.el = container; this.heightM = heightM; this.hand = hand; this.kind = kind; this.hs = hand === 'left' ? -1 : 1;
    this.layers = { lines: true, club: true, plane: false, hands: false, clubPath: true }; this.style = 'body'; this.pad = [0, 0]; this.compare = 'you';
    try { this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false }); } catch {
      this.failed = true;
      container.append(Object.assign(document.createElement('div'), { className: 'fallback', textContent: '3D needs WebGL, which this browser has turned off. Every number is still here.' }));
      return;
    }
    const r = this.renderer;
    r.setPixelRatio(Math.min(2.5, density())); r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    // studio reflections for the metal of the club (only the club's materials use it)
    try { const pm = new THREE.PMREMGenerator(r); this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); } catch { this.envMap = null; }
    container.prepend(r.domElement);
    r.domElement.setAttribute('role', 'img'); r.domElement.setAttribute('aria-label', 'The swing in 3D. Drag to look round it, pinch to come closer.');
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(STAGE);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
    this.controls = new OrbitControls(this.camera, r.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, enablePan: false, minDistance: 1.2, maxDistance: 14, maxPolarAngle: Math.PI * 0.497 });
    this.controls.target.set(0, 0.92, 0.2 * this.hs);
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.controls.addEventListener('start', () => { this.fly = null; this.preset = null; this.onOrbit?.(); });
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x4c4d55, 1.35));
    const dl = new THREE.DirectionalLight(0xffffff, 1.75); dl.position.set(1.4, 4.2, 3 * this.hs); dl.castShadow = true; dl.shadow.mapSize.set(2048, 2048);
    Object.assign(dl.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 10 }); dl.shadow.bias = -0.0006; dl.shadow.normalBias = 0.01; this.scene.add(dl);
    // a cool light from behind, so the outline stands off the black
    const rim = new THREE.DirectionalLight(0xbfd4ff, 0.85); rim.position.set(-2.4, 2.6, -2.8 * this.hs); this.scene.add(rim);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), floorMaterial()); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.cyl = new THREE.CylinderGeometry(1, 1, 1, 14).translate(0, 0.5, 0); this.sph = new THREE.SphereGeometry(1, 20, 14);
    this.mat = { ball: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), gold: new THREE.MeshBasicMaterial({ color: LOOK.gold }), plane: new THREE.MeshBasicMaterial({ color: LOOK.plane, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }) };
    this.lineMat = { planeEdge: new THREE.LineBasicMaterial({ color: LOOK.plane, transparent: true, opacity: 0.7 }) };
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(container);
    this.setPreset(kind === 'putt' ? 'fo' : 'dtl', false);
    const loop = () => { this.raf = requestAnimationFrame(loop); if (!r.domElement.isConnected) return; if (this.fly) this.flyStep(); this.controls.update(); if (this.dirty) this.render(); };
    loop();
  }

  g(p) { return new THREE.Vector3(p[0], p[2], p[1] * this.hs); } // golf → three

  /** fat lines are sized in screen pixels: they need the canvas size */
  fatMats() { return [this.dLines?.material, this.gLines?.material, ...(this.pathMats || [])].filter(Boolean); }

  setData(result) {
    if (this.failed) return;
    this.disposeGhost(); this.compare = 'you'; this.result = result;
    // a body solved as one has steady limbs already; other readings are drawn with steady limb lengths (engine/rig.js)
    this.F = this.F0 = result.fused.solved ? result.fused.frames : rigFrames(result.fused.frames);
    this.club = this.C0 = result.club3d; const S = (this.S = sides(this.hand)), t = result.fused.t; this.fs = t.length > 1 ? (t.length - 1) / (t[t.length - 1] - t[0] || 1) : 60;
    this.body?.dispose(); this.stick?.dispose(); this.disposeClub(); this.root.clear(); this.pathMats = [];
    const H = result.heightM || this.heightM, toThree = (p) => this.g(p);
    this.body = new Figure({ hand: this.hand, heightM: H, toThree }); this.body.setMotion(this.F, this.club, this.fs, result.P); this.root.add(this.body.group);
    this.stick = new Stickman({ toThree, S }); this.root.add(this.stick.group);
    this.rods = [[LM.lsh, LM.rsh], [LM.lhip, LM.rhip]].map((ids) => { const o = new THREE.Mesh(this.cyl, this.mat.gold); this.root.add(o); return { ids, o }; });
    const kA = this.kAddr(), c0 = this.club && (this.club[kA] || this.club.find(Boolean));
    if (c0) {
      const spec = clubSpec(result.club, result.kind), built = buildClub(spec, c0.len || spec.len, this.envMap);
      this.clubObj = built.group; this.clubObj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.clubMats = built.materials; this.faceCenter = built.faceCenter; this.headCenter = built.headCenter; this.clubSpec = spec; this.root.add(this.clubObj);
    }
    // the ball in front of the middle of the face at address, resting on the ground
    let ballPos = [0.02, 0.62, 0.0213];
    if (c0?.toe) { const fc = this.toGolf(c0, this.faceCenter); ballPos = [fc[0] + c0.face[0] * 0.0225, fc[1] + c0.face[1] * 0.0225, 0.0213]; }
    this.ball = new THREE.Mesh(this.sph, this.mat.ball); this.ball.scale.setScalar(0.0213); this.ball.castShadow = true; this.ball.position.copy(this.g(ballPos)); this.ballPos0 = ballPos; this.root.add(this.ball);
    this.buildPlane(c0, ballPos); this.buildPaths();
    const fa = this.F[kA]; this.centre = [(fa[LM.lank][0] + fa[LM.rank][0]) / 2, ((fa[LM.lhip][1] + fa[LM.rhip][1]) / 2 + ballPos[1]) / 2];
    this.setPreset(this.preset || (this.kind === 'putt' ? 'fo' : 'dtl'), false);
    this.applyLayers(); this.setFrame(kA);
  }

  kAddr() { const r = this.result; return r.kind === 'swing' ? r.P.P1.k : (r.phases?.address?.k ?? 0); }

  buildPlane(c0, ballPos) {
    if (!c0) return;
    // the shaft plane at address: contains the target line through the clubhead and the shaft
    const dy = c0.grip[1] - c0.head[1], dz = c0.grip[2] - c0.head[2], L = Math.hypot(dy, dz) || 1, u = [0, dy / L, dz / L], putt = this.kind === 'putt';
    const len = putt ? 1.0 : 2.3, half = putt ? 0.7 : 1.6, o = [ballPos[0], c0.head[1], 0.001], P = (a, b) => this.g([o[0] + a, o[1] + u[1] * b, o[2] + u[2] * b]), pts = [P(-half, 0), P(half, 0), P(half, len), P(-half, len)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts); geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.planeMesh = new THREE.Mesh(geo, this.mat.plane); this.planeEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), this.lineMat.planeEdge); this.root.add(this.planeMesh, this.planeEdge);
    this.planeAngle = (Math.atan2(u[2], u[1]) * 180) / Math.PI;
  }

  buildPaths() {
    for (const k of ['handLine', 'handLineFade', 'headLine', 'headLineFade', 'gHandLine', 'gHandLineFade', 'gHeadLine', 'gHeadLineFade']) if (this[k]) { this[k].geometry.dispose(); this[k].material.dispose(); this.root.remove(this[k]); this[k] = null; }
    this.pathMats = [];
    // from address to the finish (the waggle before and the settling after only scribble), curved through the tracked points: at 30
    // frames a second a downswing is a handful of samples, and straight lines between them draw corners the club never made
    const R = this.result, n = this.F.length, k0 = Math.max(0, Math.min(n - 1, R.kind === 'swing' ? (R.P?.P1?.k ?? 0) : (R.phases?.address?.k ?? 0)));
    const kEnd = R.kind === 'swing' && Number.isFinite(R.P?.P10?.k) ? Math.min(n - 1, R.P.P10.k + 2) : n - 1, SUB = 6;
    this.pathK0 = k0; this.pathSub = SUB; this.pathSegs = Math.max(0, (kEnd - k0) * SUB);
    const S = this.S, V = (v) => new THREE.Vector3(v[0], v[1], v[2]);
    const steady = (pts, fc) => robustSmooth(pts.map((v) => (v ? [v.x, v.y, v.z] : null)), null, lambdaFor(this.fs, fc), { anchors: [k0], floor: 0.002 }).map(V);
    const curve = (pts, Q) => {
      // the clubhead between two frames: the club turns about the hands
      const out = []; for (let k = k0; k < kEnd; k++) for (let i = 0; i < SUB; i++) out.push(Q(k + i / SUB)); out.push(Q(kEnd)); void pts; return out.filter(Boolean);
    };
    // one colour, or two that change where the club turns at the top
    const mk = (pts, color, opacity, width, turn = Infinity) => {
      if (pts.length < 2) return null;
      const two = Array.isArray(color), geo = new LineGeometry(); geo.setPositions(pts.flatMap((v) => [v.x, v.y, v.z]));
      if (two) { const [a, b] = color.map((c) => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; }), m = (turn - k0) * SUB; geo.setColors(pts.flatMap((_, i) => (i <= m ? a : b))); }
      const mat = new LineMaterial({ color: two ? 0xffffff : color, vertexColors: two, linewidth: width, transparent: true, opacity, depthWrite: false, worldUnits: false }); this.pathMats.push(mat);
      const l = new Line2(geo, mat); l.frustumCulled = false; this.root.add(l); return l;
    };
    const draw = (F, club, hc, tc) => {
      const out = {}, hands = steady(F.map((f) => this.g(mid3(f[S.leadWr], f[S.trailWr]))), 6), cr = new THREE.CatmullRomCurve3(hands, false, 'centripetal'), m = hands.length - 1;
      const mc = this.headCenter || this.faceCenter, at = (x) => { const c = clubAt(club, x); return c ? this.g(c.toe && mc ? this.toGolf(c, mc) : c.head) : null; }, has = club?.some(Boolean);
      if (has) out.headPts = club.map((_, k) => at(k));
      const kT = turnFrame((out.headPts || hands).map((v) => v && [v.x, v.y, v.z]), R.kind === 'swing' ? R.P?.P4?.k : R.phases?.top?.k, this.fs);
      const hp = curve(hands, (x) => cr.getPoint(Math.max(0, Math.min(1, x / m))));
      out.handFade = mk(hp, hc, 0.2, 1.4, kT); out.hand = mk(hp, hc, 0.95, 2, kT);
      if (has) { const hd = curve(null, at); out.headFade = mk(hd, tc, 0.24, 2, kT); out.head = mk(hd, tc, 0.98, 3.8, kT); }
      return out;
    };
    const drop = (l) => { if (l) { l.geometry.dispose(); l.material.dispose(); this.root.remove(l); } };
    // with the fixed swing drawn over the golfer's, the golfer's own paths go grey and the fixed swing's are orange
    const both = this.compare === 'both' && this.ideal, grey = '#A1A1A6', u = draw(this.F, this.club, both ? grey : [LOOK.hand, LOOK.handDown], both ? grey : [LOOK.club, LOOK.down]);
    this.handLine = u.hand || null; this.handLineFade = u.handFade || null; this.headLine = u.head || null; this.headLineFade = u.headFade || null;
    if (both) {
      const gp = draw(this.ideal.frames, this.ideal.club3d, GHOST, GHOST);
      // the fixed club path only where the fix changes it: a body fix that leaves the club on the same path would only lay a
      // bright copy over the golfer's and hide the bodies
      let apart = 0; if (u.headPts && gp.headPts) for (let k = k0; k <= kEnd; k++) { const a = u.headPts[k], b = gp.headPts[k]; if (a && b) apart = Math.max(apart, a.distanceTo(b)); }
      if (apart < 0.04) { drop(gp.head); drop(gp.headFade); gp.head = gp.headFade = null; }
      this.gHeadLine = gp.head || null; this.gHeadLineFade = gp.headFade || null;
      // with two swings, only the club paths: four lines would hide the bodies
      for (const l of [this.handLine, this.handLineFade, gp.hand, gp.handFade]) drop(l);
      this.handLine = this.handLineFade = null;
    }
    this.resize();
  }

  setLayers(l) { Object.assign(this.layers, l); this.applyLayers(); if (this.k != null) this.setFrame(this.k); }
  /** 'body' (the smooth figure), 'skeleton' or 'xray' (the skeleton inside a see-through figure) */
  setStyle(s) {
    if (this.failed) return; this.style = s;
    const m = this.body?.mat; if (m) { const x = s === 'xray'; m.transparent = x; m.opacity = x ? 0.3 : 1; m.depthWrite = !x; m.needsUpdate = true; this.body.mesh.castShadow = !x; this.body.mesh.renderOrder = x ? 3 : 0; }
    this.applyLayers(); if (this.k != null) this.setFrame(this.k);
  }

  applyLayers() {
    if (this.failed || !this.body) return;
    const L = this.layers;
    this.body.visible = this.style !== 'skeleton'; this.stick.visible = this.style !== 'body';
    for (const r of this.rods) r.o.visible = L.lines;
    if (this.clubObj) this.clubObj.visible = L.club;
    if (this.planeMesh) this.planeMesh.visible = this.planeEdge.visible = L.plane;
    for (const k of ['handLine', 'handLineFade', 'gHandLine', 'gHandLineFade']) if (this[k]) this[k].visible = L.hands;
    for (const k of ['headLine', 'headLineFade', 'gHeadLine', 'gHeadLineFade']) if (this[k]) this[k].visible = L.clubPath;
    this.dirty = true;
  }

  /** the swing at a frame; a fraction stands between two of them */
  setFrame(x) {
    if (this.failed || !this.F) return;
    x = Math.max(0, Math.min(this.F.length - 1, x)); this.k = x;
    const f = bodyAt(this.F, x), c = clubAt(this.club, x);
    if (this.body.visible) this.body.update(x);
    if (this.stick.visible) this.stick.update(f, c ? [0, 1, 2].map((i) => c.grip[i] - c.axis[i] * 0.09) : null);
    // the gold lines: through the joints and well past them on both sides
    for (const { ids: [a, b], o } of this.rods) { const A = this.g(f[a]), B = this.g(f[b]), d = A.clone().sub(B), l = d.length() || 1, half = l / 2 + 0.3; d.divideScalar(l); o.position.copy(A).add(B).multiplyScalar(0.5).addScaledVector(d, -half); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); o.scale.set(0.0072, 2 * half, 0.0072); }
    if (c && this.clubObj && c.toe) {
      // a basis from the engine's toe, shaft and face directions; golf → three may mirror it, which three.js handles when it draws
      this.clubObj.matrix.makeBasis(this.g(c.toe), this.g(c.axis), this.g(c.face)).setPosition(this.g(c.head)); this.clubObj.matrixWorldNeedsUpdate = true; this.clubObj.visible = this.layers.club;
    } else if (this.clubObj) this.clubObj.visible = false;
    this.placeBall(x); this.updateGhost(x);
    // the paths drawn up to this moment, the rest faint
    const seg = Math.max(0, Math.min(this.pathSegs || 0, Math.round((x - (this.pathK0 || 0)) * (this.pathSub || 1))));
    for (const [ln, on] of [[this.handLine, this.layers.hands], [this.headLine, this.layers.clubPath], [this.gHandLine, this.layers.hands], [this.gHeadLine, this.layers.clubPath]]) if (ln) { ln.geometry.instanceCount = seg; ln.visible = on && seg > 0; }
    this.dirty = true;
  }

  /** the ball stands until it is hit, then leaves */
  placeBall(x) {
    if (!this.ball || !this.ballPos0) return;
    const dx = this.compare === 'fixed' && this.ideal?.ball ? this.ideal.ball.dx : 0, k7 = this.kind === 'swing' ? this.result.strike?.x ?? this.result.P?.P7?.k : null, gone = Number.isFinite(k7) ? Math.max(0, (x - k7) / this.fs) : 0;
    this.ball.visible = gone * 55 < 9; this.ball.position.copy(this.g([this.ballPos0[0] + dx + gone * 55, this.ballPos0[1], this.ballPos0[2] + gone * 11]));
  }

  /**
   * The fixed swing to compare with (engine/ideal.js: { frames, club3d, ball, applied }): see-through orange on top of the golfer's
   * own ('both'), or on its own instead of it ('fixed'). Call after setData.
   */
  setIdeal(I) {
    if (this.failed || !this.F0) return;
    this.disposeGhost();
    if (!I || !I.frames || I.frames.length !== this.F0.length) { this.setCompare('you'); return; }
    this.ideal = I;
    const col = new THREE.Color(GHOST);
    // drawn after the golfer: a depth pass first, so only the front of the see-through figure shows (no limbs seen through limbs),
    // pushed back a hair so it hides where it coincides with the golfer's own
    const off = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 };
    this.ghostMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.28, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false, ...off });
    this.ghostDepthMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, ...off });
    this.ghost = new Figure({ hand: this.hand, heightM: this.result.heightM || this.heightM, toThree: (p) => this.g(p), material: this.ghostMat, before: this.ghostDepthMat });
    this.ghost.setMotion(I.frames, I.club3d, this.fs, this.result.P); this.ghost.mesh.castShadow = this.ghost.mesh.receiveShadow = false; this.ghost.mesh.renderOrder = 2; this.ghost.first.renderOrder = 1; this.ghost.visible = false; this.root.add(this.ghost.group);
    if (this.clubSpec && I.club3d) {
      const c0 = I.club3d[this.kAddr()] || I.club3d.find(Boolean), built = buildClub(this.clubSpec, c0?.len || this.clubSpec.len, null);
      this.ghostClubMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.5, transparent: true, opacity: 0.7, depthWrite: false, ...off });
      built.group.traverse((o) => { if (o.isMesh) { o.material = this.ghostClubMat; o.castShadow = false; o.renderOrder = 2; } });
      for (const m of built.materials) m.dispose();
      this.ghostClub = built.group; this.ghostClub.visible = false; this.root.add(this.ghostClub);
    }
    if (I.ball && this.ballPos0) {
      this.ghostBallMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.4, transparent: true, opacity: 0.75, depthWrite: false });
      this.ghostBall = new THREE.Mesh(this.sph, this.ghostBallMat); this.ghostBall.scale.setScalar(0.0213); this.ghostBall.position.copy(this.g([this.ballPos0[0] + I.ball.dx, this.ballPos0[1], this.ballPos0[2]])); this.ghostBall.visible = false; this.root.add(this.ghostBall);
    }
    // the difference lines, on top of everything, each ending in a dot where the fix puts that part
    this.dPos = new Float32Array(MAX_DIFF * 6);
    const lg = new LineSegmentsGeometry(); lg.setPositions(this.dPos);
    this.dLines = new LineSegments2(lg, new LineMaterial({ color: col, linewidth: 2.6, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, worldUnits: false }));
    this.dLines.renderOrder = 23; this.dLines.frustumCulled = false; this.dLines.visible = false; this.root.add(this.dLines);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DIFF * 3), 3));
    this.dDots = new THREE.Points(dg, new THREE.PointsMaterial({ size: 11, sizeAttenuation: false, map: dotTexture(GHOST), transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.02 }));
    this.dDots.renderOrder = 24; this.dDots.frustumCulled = false; this.dDots.visible = false; this.root.add(this.dDots);
    // a turn happens inside the body: the hip or shoulder line, yours in white and the fixed one in orange, drawn long and on top
    const S = this.S;
    this.guides = [...new Set((I.applied || []).map((a) => a.guide).filter(Boolean))].map((gd) => (gd === 'hips' ? [S.leadHip, S.trailHip] : [S.leadSh, S.trailSh]));
    if (this.guides.length) {
      this.gPos = new Float32Array(this.guides.length * 12);
      const gg = new LineSegmentsGeometry(); gg.setPositions(this.gPos);
      const white = new THREE.Color('#EDEDEF'), cols = []; for (let i = 0; i < this.guides.length; i++) cols.push(white.r, white.g, white.b, white.r, white.g, white.b, col.r, col.g, col.b, col.r, col.g, col.b);
      gg.setColors(cols);
      this.gLines = new LineSegments2(gg, new LineMaterial({ color: 0xffffff, vertexColors: true, linewidth: 3, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, worldUnits: false }));
      this.gLines.renderOrder = 22; this.gLines.frustumCulled = false; this.gLines.visible = false; this.root.add(this.gLines);
    }
    this.resize();
  }

  /** 'you' (the golfer's swing), 'both' (the fixed swing drawn over it) or 'fixed' (the fixed swing alone) */
  setCompare(mode) {
    if (this.failed || !this.F0) return;
    if (!this.ideal) mode = 'you';
    const was = this.F; this.compare = mode;
    const fixed = mode === 'fixed'; this.F = fixed ? this.ideal.frames : this.F0; this.club = fixed && this.ideal.club3d ? this.ideal.club3d : this.C0;
    if (this.F !== was) this.body.setMotion(this.F, this.club, this.fs, this.result.P);
    if (this.ghostBall) this.ghostBall.visible = mode === 'both';
    this.buildPaths(); this.applyLayers(); this.setFrame(this.k ?? this.kAddr());
  }

  /** the parts the difference lines join, in golf coordinates */
  markers(f, c) {
    if (!f) return {};
    const S = this.S, o = { hips: mid3(f[S.leadHip], f[S.trailHip]), chest: mid3(f[S.leadSh], f[S.trailSh]), head: this.headPoint(f), hands: mid3(f[S.leadWr], f[S.trailWr]), leadEl: f[S.leadEl], trailEl: f[S.trailEl] };
    if (c) o.club = c.toe && this.headCenter ? this.toGolf(c, this.headCenter) : c.head;
    return o;
  }

  updateGhost(x) {
    if (!this.ghost) return;
    const G = bodyAt(this.ideal.frames, x), GC = clubAt(this.ideal.club3d, x), f = bodyAt(this.F0, x), c = clubAt(this.C0, x), a = this.markers(f, c), b = this.markers(G, GC), diffs = [];
    let most = 0; for (const id of Object.keys(a)) { if (!b[id]) continue; const d = dist3(a[id], b[id]); most = Math.max(most, d); if (d > 0.03) diffs.push([d, a[id], b[id]]); }
    // nothing to show where the fixed swing is the golfer's own (it would only shimmer on the same surface)
    const show = this.compare === 'both' && most > 0.006;
    this.ghost.visible = show; if (show) this.ghost.update(x);
    if (this.ghostClub) {
      const on = show && this.layers.club && GC?.toe && (!c || dist3(GC.head, c.head) > 0.004 || dist3(GC.grip, c.grip) > 0.004); this.ghostClub.visible = !!on;
      if (on) { this.ghostClub.matrix.makeBasis(this.g(GC.toe), this.g(GC.axis), this.g(GC.face)).setPosition(this.g(GC.head)); this.ghostClub.matrixWorldNeedsUpdate = true; }
    }
    diffs.sort((p, q) => q[0] - p[0]);
    const m = show ? Math.min(diffs.length, MAX_DIFF) : 0, dp = this.dDots.geometry.attributes.position;
    for (let i = 0; i < m; i++) { const A = this.g(diffs[i][1]), B = this.g(diffs[i][2]); this.dPos.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6); dp.setXYZ(i, B.x, B.y, B.z); }
    dp.needsUpdate = true; this.dDots.geometry.setDrawRange(0, m); this.dLines.geometry.setPositions(this.dPos); this.dLines.geometry.instanceCount = m; this.dLines.visible = this.dDots.visible = m > 0;
    if (this.gLines) {
      const line = (Q, [i, j], at) => { const cc = mid3(Q[i], Q[j]), d = [Q[i][0] - Q[j][0], Q[i][1] - Q[j][1], Q[i][2] - Q[j][2]], L = Math.hypot(...d) || 1, half = Math.max(0.3, L / 2 + 0.14), A = this.g(cc.map((v, z) => v + (d[z] / L) * half)), B = this.g(cc.map((v, z) => v - (d[z] / L) * half)); this.gPos.set([A.x, A.y, A.z, B.x, B.y, B.z], at); };
      this.guides.forEach((gd, i) => { line(f, gd, i * 12); line(G, gd, i * 12 + 6); }); this.gLines.geometry.setPositions(this.gPos); this.gLines.visible = this.compare === 'both';
    }
  }

  disposeGhost() {
    this.ghost?.dispose(); this.ghost = null;
    if (this.ghostClub) { this.ghostClub.traverse((o) => o.geometry && o.geometry.dispose()); this.ghostClub.removeFromParent(); this.ghostClub = null; }
    for (const k of ['dLines', 'gLines', 'dDots']) if (this[k]) { this[k].geometry.dispose(); this[k].material.map?.dispose(); this[k].material.dispose(); this[k].removeFromParent(); this[k] = null; }
    this.guides = [];
    if (this.ghostBall) { this.ghostBall.removeFromParent(); this.ghostBall = null; }
    for (const m of [this.ghostMat, this.ghostDepthMat, this.ghostClubMat, this.ghostBallMat]) m?.dispose();
    this.ghostMat = this.ghostDepthMat = this.ghostClubMat = this.ghostBallMat = null; this.ideal = null;
  }

  /** A point given in the club's local frame (x toe, y up the shaft, z face) → golf coordinates. */
  toGolf(c, v) { return [0, 1, 2].map((i) => c.head[i] + c.toe[i] * v.x + c.axis[i] * v.y + c.face[i] * v.z); }

  disposeClub() {
    if (!this.clubObj) return;
    this.clubObj.traverse((o) => o.geometry && o.geometry.dispose()); for (const m of this.clubMats || []) m.dispose(); this.clubObj.removeFromParent(); this.clubObj = null;
  }

  headPoint(f) { const e = mid3(f[LM.lear], f[LM.rear]), q = f[LM.nose]; return [e[0] * 0.75 + q[0] * 0.25, e[1] * 0.75 + q[1] * 0.25, e[2] * 0.75 + q[2] * 0.25 + 0.02]; }

  /** where the camera stands for a preset: turn round the golfer and height (radians), how much has to fit (m) and what it looks at */
  spot(name) {
    const [x, y] = this.centre || [0, 0.35], putt = this.kind === 'putt', a = this.camera.aspect || 1, tan = Math.tan((FOV * Math.PI) / 360);
    const [az, el, tall, wide] = { fo: [0, 0.03, 2.42, 1.75], dtl: [-Math.PI / 2, 0.05, 2.42, 1.7], tgt: [Math.PI / 2, 0.05, 2.42, 1.7], top: [0, 1.53, 2.3, 2], back: [Math.PI, 0.05, 2.42, 1.75] }[name] || [0, 0.05, 2.42, 1.75];
    const room = 1 - Math.min(0.5, (this.pad[0] + this.pad[1]) / (this.el.clientHeight || 1)), far = Math.max(tall / 2 / tan, Math.min(tall, 1.92) / 2 / tan / room, wide / 2 / tan / a); // the golfer between the controls; the club's path may run under them
    return { az, el, far: far * (putt ? 0.92 : 1), at: this.g([x, name === 'top' ? 0.4 : y * 0.6, name === 'top' ? 0.9 : 0.93]) };
  }
  /** 'fo', 'dtl', 'top', 'tgt' (from the target) or 'back'; the camera glides there unless told not to */
  setPreset(name, glide = true) {
    if (this.failed) return;
    this.preset = name; this.onPreset?.(); const s = this.spot(name), hs = this.hs;
    const cur = this.camera.position.clone().sub(this.controls.target), r = cur.length() || 1, from = { az: Math.atan2(cur.x, cur.z * hs), el: Math.asin(Math.max(-1, Math.min(1, cur.y / r))), far: r, at: this.controls.target.clone() };
    let d = s.az - from.az; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); from.az = s.az - d;
    const still = !glide || matchMedia('(prefers-reduced-motion: reduce)').matches; this.fly = { from, to: s, t0: performance.now(), ms: still ? 0 : 520 }; if (still) this.flyStep();
  }
  flyStep() {
    const { from, to, t0, ms } = this.fly, x = ms ? Math.min(1, (performance.now() - t0) / ms) : 1, u = x * x * (3 - 2 * x), L = (a, b) => a + (b - a) * u, az = L(from.az, to.az), el = L(from.el, to.el), far = L(from.far, to.far);
    this.controls.target.lerpVectors(from.at, to.at, u); this.camera.position.copy(this.controls.target).add(new THREE.Vector3(Math.sin(az) * Math.cos(el) * far, Math.sin(el) * far, Math.cos(az) * Math.cos(el) * far * this.hs)); this.camera.lookAt(this.controls.target);
    if (x >= 1) this.fly = null; this.dirty = true;
  }

  /** room taken by controls over the top and the bottom of the picture (px): the golfer stands in the middle of the rest */
  setPad(top, bottom) { this.pad = [top, bottom]; this.resize(); }

  resize() {
    if (this.failed) return;
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    const d = Math.min(2.5, density()); if (d !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(d);
    this.renderer.setSize(w, h, false); for (const m of this.fatMats()) m.resolution.set(w, h);
    this.camera.aspect = w / h; const off = (this.pad[1] - this.pad[0]) / 2; if (off) this.camera.setViewOffset(w, h, 0, off, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix();
    if (this.preset) this.setPreset(this.preset, false);
    this.render();
  }

  render() { if (this.failed || !this.renderer) return; this.dirty = false; this.renderer.render(this.scene, this.camera); }
  /** the picture as it stands, on a canvas of its own */
  snapshot() { this.render(); const s = this.renderer.domElement, c = document.createElement('canvas'); c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); return c; }

  dispose() {
    if (this.failed) return;
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.controls.dispose(); this.disposeClub(); this.disposeGhost(); this.body?.dispose(); this.stick?.dispose(); this.envMap?.dispose();
    for (const m of [...Object.values(this.mat), ...Object.values(this.lineMat), this.floor.material]) m.dispose(); this.floor.geometry.dispose(); this.cyl.dispose(); this.sph.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
