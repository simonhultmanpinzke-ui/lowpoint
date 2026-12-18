// The home screen's demo swing, in 3D. The motion is a real golfer's, from motion capture (CMU Graphics
// Lab Motion Capture Database, mocap.cs.cmu.edu), re-posed to a tour address and tempo, with a modelled
// 7-iron that meets the ball. It is drawn the way Lowpoint draws a lesson: a scan-like body, the joint
// dots and bones on top, and the clubhead's path as a tracer. Slow motion through impact, like 240 fps.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { Mannequin } from './mannequin.js';
import { buildClub } from './clubmodel.js';
import { clubSpec } from '../engine/club3d.js';
import { LM } from '../engine/landmarks.js';

const css = (name, fb) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
const POS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
const SOLE = 0.0104; // face-centre point on the shaft line -> the club model's origin, along the shaft
const BALL_R = 0.0213;

let cache = null;
/** the demo motion, decoded once: frames of { lm[33], butt, head, toe, face } in golf coordinates */
export function loadDemoSwing() {
  cache ||= fetch('demo/swing.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('demo ' + r.status)))).then(decode);
  cache.catch(() => { cache = null; });
  return cache;
}

function decode(d) {
  const bin = atob(d.data);
  const n = bin.length >> 1, q = new Int16Array(n);
  for (let i = 0; i < n; i++) q[i] = ((bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16) >> 16;
  const st = d.stride, sc = d.scale, frames = [];
  const v3 = (o) => [q[o] * sc, q[o + 1] * sc, q[o + 2] * sc];
  for (let k = 0; k < d.frames; k++) {
    const o = k * st, lm = [];
    for (let j = 0; j < 33; j++) lm.push(v3(o + j * 3));
    frames.push({ lm, butt: v3(o + 99), head: v3(o + 102), toe: v3(o + 105), face: v3(o + 108) });
  }
  return { fps: d.fps, P: d.P, ball: d.ball, len: d.len, frames, source: d.source };
}

const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** pose at a fractional frame: landmarks lerped, club frame re-orthonormalised */
function poseAt(D, x) {
  const F = D.frames, n = F.length;
  const k = Math.max(0, Math.min(n - 1, Math.floor(x))), k1 = Math.min(n - 1, k + 1), u = Math.max(0, Math.min(1, x - k));
  const A = F[k], B = F[k1];
  const lm = A.lm.map((p, j) => lerp3(p, B.lm[j], u));
  const butt = lerp3(A.butt, B.butt, u), head = lerp3(A.head, B.head, u);
  const axis = norm(sub(butt, head));
  let face = lerp3(A.face, B.face, u);
  face = norm(sub(face, axis.map((c) => c * dot(face, axis))));
  const toe = cross(axis, face);
  const origin = [head[0] - axis[0] * SOLE, head[1] - axis[1] * SOLE, head[2] - axis[2] * SOLE];
  return { lm, butt, head, origin, axis, face, toe };
}

// playback speed by frame: real time to the top, slow motion from the transition through impact
function speedProfile(P, n) {
  const knots = [[0, 1], [P.P4 - 12, 1], [P.P4 + 8, 0.55], [P.P6 - 5, 0.26], [P.P7 + 6, 0.26], [P.P9 + 8, 0.5], [P.P10 - 12, 0.95], [n - 1, 1]];
  return (f) => {
    for (let i = 1; i < knots.length; i++) {
      if (f <= knots[i][0]) { const [a, sa] = knots[i - 1], [b, sb] = knots[i]; return sa + (sb - sa) * ((f - a) / Math.max(1, b - a)); }
    }
    return 1;
  };
}

function dotTexture(fill) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(11, 11, 12, 0.7)'; g.beginPath(); g.arc(32, 32, 31, 0, 7); g.fill();
  g.fillStyle = fill; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(32, 32, 11, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Mount the demo into `el` (a positioned box). Resolves to { stop } once the first frame is drawn;
 * rejects when WebGL or the data is unavailable, so the caller can keep its 2D fallback.
 */
export const OUTFIT = { shirt: '#F3F2EE', pants: '#C8BC9E', belt: '#2B2420', skin: '#C68F6A', cap: '#F7F7F4', glove: '#FFFFFF' };

export async function mountDemoSwing(el, { still = false, onFirstFrame, onPos } = {}) {
  const D = await loadDemoSwing();
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) { throw new Error('webgl'); }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const cv = renderer.domElement;
  cv.className = 'demo3d';
  cv.setAttribute('aria-hidden', 'true');
  el.append(cv);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  const envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const g = (p) => new THREE.Vector3(p[0], p[2], p[1]); // golf -> three (right-handed golfer)

  // light: soft sky, a key from the front-left that throws the shadow, a cool rim from behind
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x1d4a33, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(1.6, 4.2, 3.2);
  key.target.position.set(0, 0, 0.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 10 });
  key.shadow.radius = 4;
  key.shadow.bias = -0.0005;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xcfe8ff, 1.2);
  rim.position.set(-2.5, 2.5, -3);
  scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: 0x06140d, opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // body
  // dressed as a golfer: white polo, stone trousers, white cap, glove and shoes (the same golfer as the
  // opening screen)
  const body = new Mannequin({ hand: 'right', heightM: 1.8, toThree: g, color: '#EEEFF2', shoe: '#F4F3EF', outfit: OUTFIT });
  for (const m of body.mats) { m.envMap = envMap; m.envMapIntensity = 0.3; }
  body.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(body.group);

  // club
  const spec = clubSpec('7i', 'swing');
  const p0 = poseAt(D, D.P.P1);
  const clubL = Math.hypot(...sub(p0.butt, p0.origin));
  const built = buildClub(spec, clubL, envMap);
  built.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(built.group);
  const placeClub = (p) => {
    built.group.matrix.makeBasis(g(p.toe), g(p.axis), g(p.face)).setPosition(g(p.origin));
    built.group.matrixWorldNeedsUpdate = true;
  };
  // the ball sits where the model's face centre is at impact
  const pImp = poseAt(D, D.P.P7);
  placeClub(pImp);
  built.group.updateMatrixWorld(true);
  const ball0 = (built.faceCenter ? new THREE.Vector3(...built.faceCenter) : new THREE.Vector3(0.035, 0.02, 0)).applyMatrix4(built.group.matrix);
  ball0.y = BALL_R;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, envMap, envMapIntensity: 0.6 }));
  ball.castShadow = true;
  scene.add(ball);

  // the dots and bones, on top of everything (as on the video)
  const C = { lead: css('--lead', '#257de0'), trail: css('--trail', '#ee7fac'), tracer: css('--tracer', '#FF4A1F'), white: '#ffffff' };
  const S = { lsh: 11, tsh: 12, lel: 13, tel: 14, lwr: 15, twr: 16, lhip: 23, thip: 24, lkn: 25, tkn: 26, lan: 27, tan: 28 };
  const bones = [
    ['lsh', 'tsh', 'white'], ['lhip', 'thip', 'white'], ['lsh', 'lhip', 'lead'], ['tsh', 'thip', 'trail'],
    ['lsh', 'lel', 'lead'], ['lel', 'lwr', 'lead'], ['tsh', 'tel', 'trail'], ['tel', 'twr', 'trail'],
    ['lhip', 'lkn', 'lead'], ['lkn', 'lan', 'lead'], ['thip', 'tkn', 'trail'], ['tkn', 'tan', 'trail'],
    ['midHip', 'midSh', 'white'], ['midSh', 'head', 'white'], ['butt', 'clubhead', 'white'],
  ];
  let clubNow = null;
  const ptOf = (lm, key) => {
    if (key === 'butt') return clubNow.butt;
    if (key === 'clubhead') { const v = faceWorld(clubNow); return [v.x, v.z, v.y]; }
    if (key === 'midHip') return lerp3(lm[23], lm[24], 0.5);
    if (key === 'midSh') return lerp3(lm[11], lm[12], 0.5);
    if (key === 'head') return lerp3(lerp3(lm[LM.lear], lm[LM.rear], 0.5), lm[LM.nose], 0.25);
    return lm[S[key]];
  };
  const segPos = new Float32Array(bones.length * 6);
  const segCol = [];
  for (const [, , c] of bones) { const col = new THREE.Color(C[c]); segCol.push(col.r, col.g, col.b, col.r, col.g, col.b); }
  const mkLines = (width, color, opacity, vertexColors) => {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(segPos);
    if (vertexColors) geo.setColors(segCol);
    const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthTest: false, depthWrite: false, vertexColors, worldUnits: false });
    const ln = new LineSegments2(geo, mat);
    ln.frustumCulled = false;
    return ln;
  };
  const under = mkLines(4.4, 0x0d1a13, 0.55, false); under.renderOrder = 10;
  const lines = mkLines(2, 0xffffff, 0.95, true); lines.renderOrder = 11;
  scene.add(under, lines);
  const dotSets = [
    { keys: ['lsh', 'lel', 'lwr', 'lhip', 'lkn', 'lan'], tex: dotTexture(C.lead) },
    { keys: ['tsh', 'tel', 'twr', 'thip', 'tkn', 'tan'], tex: dotTexture(C.trail) },
    { keys: ['head'], tex: dotTexture('#ffffff') },
    { keys: ['clubhead'], tex: dotTexture(css('--data-gold', '#FFD23F')), size: 10 },
  ].map((d) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(d.keys.length * 3), 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: d.size || 9, sizeAttenuation: false, map: d.tex, transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.02 }));
    pts.renderOrder = 12; pts.frustumCulled = false;
    scene.add(pts);
    return { ...d, geo, pts };
  });

  // clubhead tracer: a comet tail behind the face centre, from the top of the backswing on. Drawn as short
  // pieces whose opacity falls with age, so it fades over whatever is behind it (the word included).
  const fcLocal = built.faceCenter ? built.faceCenter.clone() : new THREE.Vector3(0.04, -0.015, -0.01);
  const mTmp = new THREE.Matrix4();
  const faceWorld = (p) => fcLocal.clone().applyMatrix4(mTmp.makeBasis(g(p.toe), g(p.axis), g(p.face)).setPosition(g(p.origin)));
  const pathFrom = D.P.P4, pathTo = Math.min(D.frames.length - 1, D.P.P10 + 30);
  const pathPts = [];
  for (let k = pathFrom; k <= pathTo; k++) pathPts.push(faceWorld(poseAt(D, k)));
  const CH = 16, CHN = 3; // pieces, frames per piece
  const pieces = [];
  for (let c = 0; c < CH; c++) {
    const geo = new LineGeometry();
    geo.setPositions(new Array((CHN + 2) * 3).fill(0));
    const mat = new LineMaterial({ color: new THREE.Color(C.tracer), linewidth: 2.6 - 1.2 * (c / CH), transparent: true, opacity: 0, depthTest: true, depthWrite: false, worldUnits: false });
    const ln = new Line2(geo, mat);
    ln.frustumCulled = false; ln.renderOrder = 5; ln.visible = false;
    scene.add(ln);
    pieces.push({ geo, mat, ln, a: 1 - c / CH });
  }
  const pathAt = (u) => { const i = Math.max(0, Math.min(pathPts.length - 1, Math.floor(u))), j = Math.min(pathPts.length - 1, i + 1); return pathPts[i].clone().lerp(pathPts[j], Math.max(0, Math.min(1, u - i))); };
  function drawTracer(x, o) {
    const cur = Math.min(x - pathFrom, pathPts.length - 1);
    pieces.forEach((pc, c) => {
      const hi = cur - c * CHN, lo = Math.max(0, hi - CHN);
      if (hi <= 0 || x < pathFrom) { pc.ln.visible = false; return; }
      const pts = [pathAt(lo)];
      for (let i = Math.floor(lo) + 1; i < hi; i++) pts.push(pathPts[i]);
      pts.push(pathAt(hi));
      while (pts.length < CHN + 2) pts.push(pts[pts.length - 1]);
      pc.geo.setPositions(pts.slice(0, CHN + 2).flatMap((v) => [v.x, v.y, v.z]));
      pc.mat.opacity = 0.95 * o * pc.a ** 1.6;
      pc.ln.visible = true;
    });
  }
  // ball flight streak after impact
  const flightGeo = new LineGeometry();
  flightGeo.setPositions([0, 0, 0, 0, 0, 0]);
  const flightMat = new LineMaterial({ color: new THREE.Color('#ffffff'), linewidth: 2, transparent: true, opacity: 0.85, depthTest: true, depthWrite: false, worldUnits: false });
  const flight = new Line2(flightGeo, flightMat);
  flight.frustumCulled = false;
  scene.add(flight);
  const launch = new THREE.Vector3(Math.cos(0.29), Math.sin(0.29), -0.03).normalize(); // 7-iron: ~17° up, straight
  const BALL_SPEED = 54; // m/s

  // camera: three-quarter view between face on and down the line, drifting slowly
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  const target = new THREE.Vector3(0.0, 1.06, 0.3);
  let W = 1, H = 1;
  const resize = () => {
    const r = el.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    for (const m of [under.material, lines.material, flightMat, ...pieces.map((pc) => pc.mat)]) m.resolution.set(W, H);
    // small doors get finer marks
    const small = H < 230;
    lines.material.linewidth = small ? 1.6 : 2; under.material.linewidth = small ? 3.6 : 4.4;
    for (const d of dotSets) d.pts.material.size = (d.size || 9) * (small ? 0.75 : 1);
    if (still) draw(stillFrame, 0);
  };
  const placeCamera = (tSec) => {
    const az = (24 + 10 * Math.sin((tSec / 22) * Math.PI * 2)) * Math.PI / 180; // from face on toward down the line
    const halfV = Math.tan((camera.fov / 2) * Math.PI / 180);
    const R = Math.max(1.2 / halfV, 0.78 / (halfV * camera.aspect));
    camera.position.set(target.x - Math.sin(az) * R, 1.35, target.z + Math.cos(az) * R);
    camera.lookAt(target);
  };

  const speed = speedProfile(D.P, D.frames.length);
  const f0 = Math.max(0, D.P.P1 - 20), fEnd = Math.min(D.frames.length - 1, D.P.P10 + 16);
  const stillFrame = D.P.P4;
  let f = f0, hold = 0, fade = 1, t0 = performance.now(), last = t0, raf = 0, running = false, first = true;

  function draw(x, tSec) {
    const p = poseAt(D, x);
    clubNow = p;
    body.update(p.lm);
    placeClub(p);
    // overlay
    bones.forEach(([a, b], i) => { const A = g(ptOf(p.lm, a)), B = g(ptOf(p.lm, b)); segPos.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6); });
    under.geometry.setPositions(segPos); lines.geometry.setPositions(segPos);
    for (const d of dotSets) {
      const a = d.geo.attributes.position;
      d.keys.forEach((key, i) => { const v = g(ptOf(p.lm, key)); a.setXYZ(i, v.x, v.y, v.z); });
      a.needsUpdate = true;
    }
    // ball: on the tee until impact, then away
    const dt = (x - D.P.P7) / D.fps;
    if (dt <= 0) { ball.position.copy(ball0); ball.visible = true; flight.visible = false; }
    else {
      const d = BALL_SPEED * dt;
      ball.position.copy(ball0).addScaledVector(launch, d);
      ball.visible = d < 6;
      const tail = Math.max(0, d - 2.2);
      const a = ball0.clone().addScaledVector(launch, tail), b = ball.position;
      flightGeo.setPositions([a.x, a.y, a.z, b.x, b.y, b.z]);
      flight.visible = d < 9;
      flightMat.opacity = 0.85 * Math.max(0, 1 - d / 9);
    }
    const o = fade;
    for (const m of body.mats) { m.opacity = o; m.transparent = o < 1; }
    for (const m of built.materials) { m.transparent = o < 1; m.opacity = o; }
    under.material.opacity = 0.55 * o; lines.material.opacity = 0.95 * o;
    drawTracer(x, o);
    for (const d of dotSets) d.pts.material.opacity = o;
    ball.material.opacity = o; ball.material.transparent = o < 1;
    ground.material.opacity = 0.38 * o;
    placeCamera(tSec);
    renderer.render(scene, camera);
    if (first) { first = false; onFirstFrame?.(); }
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const tSec = (now - t0) / 1000;
    if (hold > 0) {
      hold -= dt;
      if (hold < 0.4) fade = Math.max(0, hold / 0.4);
      if (hold <= 0) { f = f0; fade = 0; }
    } else {
      const was = f;
      f += dt * D.fps * speed(f);
      if (onPos) for (const id of POS) if (was < D.P[id] && f >= D.P[id]) onPos(id);
      if (f >= fEnd) { f = fEnd; hold = 1.5; }
      fade = Math.min(1, fade + dt / 0.35);
    }
    draw(f, tSec);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();
  const start = () => { if (running || still) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); };
  const pause = () => { running = false; cancelAnimationFrame(raf); };
  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible && !document.hidden ? start() : pause(); });
  io.observe(el);
  const onVis = () => (document.hidden || !visible ? pause() : start());
  document.addEventListener('visibilitychange', onVis);
  if (still) draw(stillFrame, 0); else start();

  return {
    stop() {
      pause(); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      body.dispose();
      for (const m of built.materials) m.dispose();
      for (const d of dotSets) { d.tex.dispose(); d.pts.material.dispose(); }
      for (const m of [under.material, lines.material, flightMat, ball.material, ground.material, ...pieces.map((pc) => pc.mat)]) m.dispose();
      envMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      cv.remove();
    },
  };
}
