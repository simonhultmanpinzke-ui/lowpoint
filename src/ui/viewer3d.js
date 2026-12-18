// 3D skeleton viewer: fused body, club, swing plane and paths on a grid floor.
import { rigFrames } from '../engine/rig.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clubSpec } from '../engine/club3d.js';
import { buildClub } from './clubmodel.js';
import { sides } from '../engine/geometry.js';
import { LM } from '../engine/landmarks.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { Mannequin } from './mannequin.js';
import { robustSmooth, lambdaFor } from '../engine/smooth.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
// the fixed swing: see-through signal orange over the golfer's own; on its own, the figure takes a warm tint
const GHOST = '#FF5A1F', BODY = '#d9d3c7';
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const MAX_DIFF = 4; // difference lines drawn at once, the largest first

/** a joint dot: dark edge, side colour, white core (as on the video overlay) */
function dotTexture(fill) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(11, 11, 12, 0.72)'; g.beginPath(); g.arc(32, 32, 31, 0, 7); g.fill();
  g.fillStyle = fill; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(32, 32, 11, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Viewer3D {
  constructor(container, { hand = 'right', kind = 'swing', heightM = 1.78 } = {}) {
    this.el = container;
    this.heightM = heightM;
    this.hand = hand;
    this.kind = kind;
    this.hs = hand === 'left' ? -1 : 1;
    this.layers = { body: true, skeleton: true, club: true, plane: true, hands: true, clubPath: true, torso: false };
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
    } catch (e) {
      this.failed = true;
      container.append(Object.assign(document.createElement('div'), { className: 'fallback', textContent: '3D view needs WebGL, which this browser has turned off. Every measurement is still available below.' }));
      return;
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // studio reflections for the metal of the club (only the club's materials use it)
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    } catch { this.envMap = null; }
    container.prepend(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', '3D skeleton. Drag to orbit, scroll to zoom.');
    this.renderer.domElement.setAttribute('role', 'img');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.target.set(0, 0.85, 0.15 * this.hs);
    this.controls.addEventListener('change', () => this.render());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 1.5);
    dl.position.set(1.4, 4.2, 2.6 * this.hs);
    dl.castShadow = true;
    dl.shadow.mapSize.set(1024, 1024);
    Object.assign(dl.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 10 });
    dl.shadow.radius = 3;
    dl.shadow.bias = -0.0006;
    this.scene.add(dl);
    // a cool rim from behind so the body's outline reads against the dark stage
    const rim = new THREE.DirectionalLight(0xcfe8ff, 0.9);
    rim.position.set(-2.4, 2.6, -2.8 * this.hs);
    this.scene.add(rim);
    this.buildStatic();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.media = window.matchMedia('(prefers-color-scheme: dark)');
    this.onScheme = () => { this.applyColors(); this.render(); };
    this.media.addEventListener?.('change', this.onScheme);
    // the host can also set the theme on the root element
    this.themeObs = new MutationObserver(this.onScheme);
    this.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.setPreset(kind === 'putt' ? 'fo' : 'dtl');
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.controls.update()) this.render(); };
    loop();
  }

  g(p) { return new THREE.Vector3(p[0], p[2], p[1] * this.hs); } // golf → three

  buildStatic() {
    const S = this.scene;
    this.grid = new THREE.GridHelper(6, 24);
    S.add(this.grid);
    this.mat = {
      lead: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
      trail: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
      mid: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      club: new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 }),
      joint: new THREE.MeshStandardMaterial({ roughness: 0.5 }),
      torso: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
      plane: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
      ball: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    };
    this.lineMat = {
      hands: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95 }),
      handsFade: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.25 }),
      head: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 }),
      headFade: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.2 }),
      torsoEdge: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 }),
      planeEdge: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 }),
    };
    this.applyColors();
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
    cyl.translate(0, 0.5, 0);
    this.cyl = cyl;
    this.sph = new THREE.SphereGeometry(1, 16, 12);
    this.root = new THREE.Group();
    S.add(this.root);
    this.shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.32 }));
    this.shadowFloor.rotation.x = -Math.PI / 2;
    this.shadowFloor.position.y = 0.002;
    this.shadowFloor.receiveShadow = true;
    S.add(this.shadowFloor);
  }

  /** fat lines are sized in screen pixels: they need the canvas size */
  fatMats() { return [this.ovUnder?.material, this.ovLines?.material, this.dLines?.material, this.gLines?.material, ...(this.pathMats || [])].filter(Boolean); }

  applyColors() {
    const c = (n) => new THREE.Color(css(n));
    if (!this.mat) return;
    // a dark studio in both themes: chrome, the skeleton colours and the plane all read against it
    if (!this.bgTex) {
      const cv = document.createElement('canvas');
      cv.width = 4; cv.height = 256;
      const g = cv.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 0, 256);
      grd.addColorStop(0, css('--stage-top') || '#1F1F23');
      grd.addColorStop(1, css('--stage') || '#0B0B0C');
      g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
      this.bgTex = new THREE.CanvasTexture(cv);
      this.bgTex.colorSpace = THREE.SRGBColorSpace;
    }
    this.scene.background = this.bgTex;
    this.mat.lead.color = c('--lead');
    this.mat.trail.color = c('--trail');
    this.mat.mid.color = c('--stage-ink');
    this.mat.joint.color = c('--stage-ink');
    this.mat.club.color = c('--stage-ink-2');
    this.mat.torso.color = new THREE.Color('#f2a600');
    this.lineMat.torsoEdge.color = new THREE.Color('#d28e05');
    this.mat.plane.color = c('--plane');
    this.lineMat.planeEdge.color = c('--plane');
    this.lineMat.hands.color = c('--hand');
    this.lineMat.handsFade.color = c('--hand');
    this.lineMat.head.color = c('--stage-ink-2');
    this.lineMat.headFade.color = c('--stage-ink-2');
    const gc = c('--stage-grid'), gc2 = c('--stage-grid-2');
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid = new THREE.GridHelper(6, 24, gc, gc2);
      this.grid.material.transparent = true;
      this.grid.material.opacity = 0.85;
      this.scene.add(this.grid);
    }
  }

  setData(result) {
    if (this.failed) return;
    this.disposeGhost();
    this.compare = 'you';
    this.result = result;
    // drawn with steady limb lengths (engine/rig.js); the measured frames stay as they are
    this.F = this.F0 = rigFrames(result.fused.frames);
    this.club = this.C0 = result.club3d;
    const S = sides(this.hand);
    this.S = S;
    // the skeleton as on the video: dark-edged bones in the side colours and ringed joint dots, drawn on top
    const B = [];
    const side = (lead, trail) => { B.push([lead[0], lead[1], 'lead']); B.push([trail[0], trail[1], 'trail']); };
    side([S.leadSh, S.leadEl], [S.trailSh, S.trailEl]);
    side([S.leadEl, S.leadWr], [S.trailEl, S.trailWr]);
    side([S.leadHip, S.leadKnee], [S.trailHip, S.trailKnee]);
    side([S.leadKnee, S.leadAnk], [S.trailKnee, S.trailAnk]);
    side([S.leadAnk, S.leadToe], [S.trailAnk, S.trailToe]);
    side([S.leadSh, S.leadHip], [S.trailSh, S.trailHip]);
    B.push([LM.lsh, LM.rsh, 'mid']);
    B.push([LM.lhip, LM.rhip, 'mid']);
    B.push(['hipMid', 'shMid', 'mid']);
    B.push(['shMid', 'head', 'mid']);
    B.push(['grip', 'clubhead', 'club']);
    this.boneDefs = B;
    this.root.clear();
    this.disposeOverlay();
    const col = { lead: new THREE.Color(css('--lead')), trail: new THREE.Color(css('--trail')), mid: new THREE.Color('#ffffff'), club: new THREE.Color('#ffffff') };
    this.ovPos = new Float32Array(B.length * 6);
    const cols = [];
    for (const [, , m] of B) cols.push(col[m].r, col[m].g, col[m].b, col[m].r, col[m].g, col[m].b);
    const mkSeg = (width, color, opacity, vc) => {
      const geo = new LineSegmentsGeometry();
      geo.setPositions(this.ovPos);
      if (vc) geo.setColors(cols);
      const ln = new LineSegments2(geo, new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthTest: false, depthWrite: false, vertexColors: vc, worldUnits: false }));
      ln.frustumCulled = false;
      this.root.add(ln);
      return ln;
    };
    this.ovUnder = mkSeg(4.6, 0x0d1a13, 0.6, false); this.ovUnder.renderOrder = 20;
    this.ovLines = mkSeg(2.2, 0xffffff, 0.96, true); this.ovLines.renderOrder = 21;
    const J = { lead: [S.leadSh, S.leadEl, S.leadWr, S.leadHip, S.leadKnee, S.leadAnk], trail: [S.trailSh, S.trailEl, S.trailWr, S.trailHip, S.trailKnee, S.trailAnk], mid: ['head'], club: ['clubhead'] };
    this.dotSets = Object.entries(J).map(([k, ids]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ids.length * 3), 3));
      const tex = dotTexture(k === 'mid' ? '#ffffff' : k === 'club' ? css('--data-gold') : css('--' + k));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: k === 'club' ? 11 : 10, sizeAttenuation: false, map: tex, transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.02 }));
      pts.renderOrder = 22; pts.frustumCulled = false; pts.userData.kind = k;
      this.root.add(pts);
      return { ids, geo, pts, tex };
    });
    // the body: a scan-like figure built round the fused joints
    this.body?.dispose();
    this.body = new Mannequin({ hand: this.hand, heightM: this.result.heightM || this.heightM, toThree: (p) => this.g(p), color: '#d9d3c7', shoe: '#22282a' });
    if (this.envMap) { this.body.mat.envMap = this.envMap; this.body.mat.envMapIntensity = 0.3; }
    this.body.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.root.add(this.body.group);
    // torso box (shoulders to hips)
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    tg.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0]);
    this.torso = new THREE.Mesh(tg, this.mat.torso);
    this.root.add(this.torso);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    this.torsoEdges = new THREE.LineSegments(eg, this.lineMat.torsoEdge);
    this.root.add(this.torsoEdges);
    // club: a model of the club in use, held at the length fitted to this golfer
    this.disposeClub();
    const kA = this.kAddr();
    const c0 = this.club && (this.club[kA] || this.club.find(Boolean));
    if (c0) {
      const spec = clubSpec(result.club, result.kind);
      const built = buildClub(spec, c0.len || spec.len, this.envMap);
      this.clubObj = built.group;
      this.clubObj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.clubMats = built.materials;
      this.faceCenter = built.faceCenter;
      this.clubSpec = spec;
      this.root.add(this.clubObj);
    }
    // ball: in front of the middle of the face at address, resting on the ground
    let ballPos = [0.02, 0.62, 0.0213];
    if (c0 && c0.toe) {
      const fc = this.toGolf(c0, this.faceCenter);
      ballPos = [fc[0] + c0.face[0] * 0.0225, fc[1] + c0.face[1] * 0.0225, 0.0213];
    }
    this.ball = new THREE.Mesh(this.sph, this.mat.ball);
    this.ball.scale.setScalar(0.0213);
    this.ball.position.copy(this.g(ballPos));
    this.ballPos0 = ballPos;
    this.root.add(this.ball);
    this.buildPlane(c0, ballPos);
    this.buildPaths();
    const fc = this.F[kA];
    const hip = [(fc[LM.lhip][0] + fc[LM.rhip][0]) / 2, (fc[LM.lhip][1] + fc[LM.rhip][1]) / 2, 0.9];
    this.controls.target.copy(this.g([hip[0], (hip[1] + ballPos[1]) / 2, this.kind === 'putt' ? 0.55 : 0.9]));
    this.setPreset(this.preset || (this.kind === 'putt' ? 'fo' : 'dtl'));
    this.applyLayers();
    this.setFrame(kA);
  }

  kAddr() {
    const r = this.result;
    return r.kind === 'swing' ? r.P.P1.k : (r.phases?.address?.k ?? 0);
  }

  buildPlane(c0, ballPos) {
    if (this.planeMesh) { this.root.remove(this.planeMesh); this.root.remove(this.planeEdge); }
    if (!c0) return;
    // the shaft plane at address: contains the target line through the clubhead and the shaft
    const d = [c0.grip[0] - c0.head[0], c0.grip[1] - c0.head[1], c0.grip[2] - c0.head[2]];
    // remove the target-line component so the plane is hinged on the target line
    const dy = d[1], dz = d[2];
    const L = Math.hypot(dy, dz) || 1;
    const u = [0, dy / L, dz / L];
    const len = this.kind === 'putt' ? 1.0 : 2.3, half = this.kind === 'putt' ? 0.7 : 1.6;
    const o = [ballPos[0], c0.head[1], 0.001];
    const P = (a, b) => this.g([o[0] + a, o[1] + u[1] * b, o[2] + u[2] * b]);
    const pts = [P(-half, 0), P(half, 0), P(half, len), P(-half, len)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.planeMesh = new THREE.Mesh(geo, this.mat.plane);
    this.planeEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), this.lineMat.planeEdge);
    this.root.add(this.planeMesh, this.planeEdge);
    this.planeAngle = Math.atan2(u[2], u[1]) * 180 / Math.PI;
  }

  buildPaths() {
    for (const k of ['handLine', 'handLineFade', 'headLine', 'headLineFade', 'gHandLine', 'gHandLineFade', 'gHeadLine', 'gHeadLineFade']) if (this[k]) { this[k].geometry.dispose(); this[k].material.dispose(); this.root.remove(this[k]); this[k] = null; }
    this.pathMats = [];
    // the paths run from address to the finish (the waggle before and the settle after only scribble),
    // curved through the tracked points: at 30 fps a downswing is a handful of samples, and straight lines
    // between them draw corners the club never made
    const R = this.result, n = this.F.length;
    const k0 = Math.max(0, Math.min(n - 1, R.kind === 'swing' ? (R.P?.P1?.k ?? 0) : (R.phases?.address?.k ?? 0)));
    const kEnd = R.kind === 'swing' && Number.isFinite(R.P?.P10?.k) ? Math.min(n - 1, R.P.P10.k + 2) : n - 1;
    const SUB = 5;
    this.pathK0 = k0; this.pathSub = SUB; this.pathSegs = Math.max(0, (kEnd - k0) * SUB);
    // the tracked points are smoothed first (zero-phase, robust to tracking spikes), so the drawn path
    // follows the motion and not the jitter
    const ft = R.fused?.t || [];
    const fsr = ft.length > 1 ? (ft.length - 1) / (ft[ft.length - 1] - ft[0] || 1) : 60;
    const smoothPts = (pts, fc) => robustSmooth(pts.map((v) => (v ? [v.x, v.y, v.z] : null)), null, lambdaFor(fsr, fc), { anchors: [k0], floor: 0.002 })
      .map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = (pts) => {
      const seg = pts.slice(k0, kEnd + 1);
      if (seg.length < 3) return seg;
      const cr = new THREE.CatmullRomCurve3(seg, false, 'centripetal');
      const m = (seg.length - 1) * SUB, out = [];
      for (let i = 0; i <= m; i++) out.push(cr.getPoint(i / m));
      return out;
    };
    const mk = (raw, color, opacity, width) => {
      const pts = curve(raw);
      if (pts.length < 2) return null;
      const geo = new LineGeometry();
      geo.setPositions(pts.flatMap((v) => [v.x, v.y, v.z]));
      const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, worldUnits: false });
      this.pathMats.push(mat);
      const l = new Line2(geo, mat);
      l.frustumCulled = false;
      this.root.add(l);
      return l;
    };
    const S = this.S;
    const draw = (F, club, hc, tc) => {
      const out = {};
      const hands = F.map((f) => this.g([(f[S.leadWr][0] + f[S.trailWr][0]) / 2, (f[S.leadWr][1] + f[S.trailWr][1]) / 2, (f[S.leadWr][2] + f[S.trailWr][2]) / 2]));
      const handsS = smoothPts(hands, 3.5);
      out.handFade = mk(handsS, hc, 0.25, 1.5);
      out.hand = mk(handsS, hc, 0.95, 2.4);
      if (club && club.some(Boolean)) {
        // path of the middle of the clubface
        let last = null;
        const heads = club.map((c) => { if (c && c.toe) last = this.g(this.toGolf(c, this.faceCenter)); else if (c) last = this.g(c.head); return last; });
        const headsS = smoothPts(heads, 6);
        out.headFade = mk(headsS, tc, 0.22, 1.5);
        out.head = mk(headsS, tc, 0.95, 2.4);
        out.headPts = headsS;
      }
      return out;
    };
    const drop = (l) => { if (l) { l.geometry.dispose(); l.material.dispose(); this.root.remove(l); } };
    // with the fixed swing drawn over the golfer's, the golfer's own paths go grey and the fixed swing's are orange
    const both = this.compare === 'both' && this.ideal;
    const grey = new THREE.Color(css('--stage-ink-2'));
    const u = draw(this.F, this.club, both ? grey : new THREE.Color(css('--hand')), both ? grey : new THREE.Color(css('--tracer')));
    this.handLine = u.hand || null; this.handLineFade = u.handFade || null; this.headLine = u.head || null; this.headLineFade = u.headFade || null;
    if (both) {
      const gp = draw(this.ideal.frames, this.ideal.club3d, new THREE.Color(GHOST), new THREE.Color(GHOST));
      // the fixed club path only where the fix changes it: a body fix that leaves the club on the same path
      // would only lay a bright copy over the golfer's and hide the bodies
      let apart = 0;
      if (u.headPts && gp.headPts) for (let k = k0; k <= kEnd; k++) { const a = u.headPts[k], b = gp.headPts[k]; if (a && b) apart = Math.max(apart, a.distanceTo(b)); }
      if (apart < 0.04) { drop(gp.head); drop(gp.headFade); gp.head = gp.headFade = null; }
      this.gHeadLine = gp.head || null; this.gHeadLineFade = gp.headFade || null;
      // with two swings, only the club paths: four lines would hide the bodies
      for (const l of [this.handLine, this.handLineFade, gp.hand, gp.handFade]) drop(l);
      this.handLine = this.handLineFade = null;
    }
    this.resize();
  }

  setLayers(l) { Object.assign(this.layers, l); this.applyLayers(); if (this.k != null) this.setFrame(this.k); else this.render(); }
  applyLayers() {
    if (this.failed || !this.boneDefs) return;
    const L = this.layers;
    if (this.body) this.body.visible = L.body !== false;
    if (this.ovLines) { this.ovLines.visible = L.skeleton; this.ovUnder.visible = L.skeleton; }
    for (const d of this.dotSets || []) d.pts.visible = L.skeleton && (d.pts.userData.kind !== 'club' || L.club);
    if (this.torso) { this.torso.visible = L.torso; this.torsoEdges.visible = L.torso; }
    if (this.clubObj) this.clubObj.visible = L.club;
    if (this.planeMesh) { this.planeMesh.visible = L.plane; this.planeEdge.visible = L.plane; }
    for (const k of ['handLine', 'handLineFade', 'gHandLine', 'gHandLineFade']) if (this[k]) this[k].visible = L.hands;
    for (const k of ['headLine', 'headLineFade', 'gHeadLine', 'gHeadLineFade']) if (this[k]) this[k].visible = L.clubPath;
  }

  setFrame(k) {
    if (this.failed || !this.F) return;
    k = Math.max(0, Math.min(this.F.length - 1, Math.round(k)));
    this.k = k;
    const f = this.F[k];
    const S = this.S;
    const c = this.club && this.club[k];
    const cHead = c ? (c.toe && this.faceCenter ? this.toGolf(c, this.faceCenter) : c.head) : null;
    const mid = (i, j) => [(f[i][0] + f[j][0]) / 2, (f[i][1] + f[j][1]) / 2, (f[i][2] + f[j][2]) / 2];
    const pt = (id) => {
      if (id === 'shMid') return mid(LM.lsh, LM.rsh);
      if (id === 'hipMid') return mid(LM.lhip, LM.rhip);
      if (id === 'head') return this.headPoint(f);
      if (id === 'grip') return c && this.layers.club ? c.grip : f[S.leadWr];
      if (id === 'clubhead') return c && this.layers.club ? cHead : f[S.leadWr];
      return f[id];
    };
    this.boneDefs.forEach(([a, b], i) => {
      const A = this.g(pt(a)), Bv = this.g(pt(b));
      this.ovPos.set([A.x, A.y, A.z, Bv.x, Bv.y, Bv.z], i * 6);
    });
    this.ovUnder.geometry.setPositions(this.ovPos);
    this.ovLines.geometry.setPositions(this.ovPos);
    for (const d of this.dotSets) {
      const at = d.geo.attributes.position;
      d.ids.forEach((id, i) => { const v = this.g(pt(id)); at.setXYZ(i, v.x, v.y, v.z); });
      at.needsUpdate = true;
      if (d.pts.userData.kind === 'club') d.pts.visible = this.layers.skeleton && this.layers.club && !!c;
    }
    if (this.body) this.body.update(f);
    // torso box
    const ls = f[S.leadSh], ts = f[S.trailSh], lh = f[S.leadHip], th = f[S.trailHip];
    const fw = this.chestForward(f);
    const dpt = 0.07;
    const off = (p, s) => [p[0] + fw[0] * s, p[1] + fw[1] * s, p[2]];
    const corners = [off(ls, dpt), off(ts, dpt), off(th, dpt), off(lh, dpt), off(ls, -dpt), off(ts, -dpt), off(th, -dpt), off(lh, -dpt)].map((p) => this.g(p));
    const pos = this.torso.geometry.attributes.position;
    corners.forEach((v, i) => pos.setXYZ(i, v.x, v.y, v.z));
    pos.needsUpdate = true;
    this.torso.geometry.computeBoundingSphere();
    const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const ep = this.torsoEdges.geometry.attributes.position;
    E.forEach(([a, b], i) => { ep.setXYZ(2 * i, corners[a].x, corners[a].y, corners[a].z); ep.setXYZ(2 * i + 1, corners[b].x, corners[b].y, corners[b].z); });
    ep.needsUpdate = true;
    // club
    if (c && this.clubObj && c.toe) {
      // basis from the engine's toe, shaft and face directions; the golf → three mapping may mirror it,
      // which three.js handles when it draws
      this.clubObj.matrix.makeBasis(this.g(c.toe), this.g(c.axis), this.g(c.face)).setPosition(this.g(c.head));
      this.clubObj.matrixWorldNeedsUpdate = true;
      this.clubObj.visible = this.layers.club;
    } else if (this.clubObj) this.clubObj.visible = false;
    // the fixed swing on top, with lines from each part of the golfer to where the fix puts it
    this.updateGhost(k);
    // paths drawn up to the current frame, the rest faint
    const nSeg = Math.max(0, Math.min(this.pathSegs || 0, (k - (this.pathK0 || 0)) * (this.pathSub || 1)));
    for (const [ln, on] of [[this.handLine, this.layers.hands], [this.headLine, this.layers.clubPath], [this.gHandLine, this.layers.hands], [this.gHeadLine, this.layers.clubPath]]) {
      if (ln) { ln.geometry.instanceCount = nSeg; ln.visible = on && nSeg > 0; }
    }
    this.render();
  }

  /**
   * The fixed swing to compare with (engine/ideal.js: { frames, club3d, ball, applied }): see-through orange
   * on top of the golfer's own ('both'), or on its own instead of it ('fixed'). Call after setData.
   */
  setIdeal(I) {
    if (this.failed || !this.F0) return;
    this.disposeGhost();
    if (!I || !I.frames || I.frames.length !== this.F0.length) { this.setCompare('you'); return; }
    this.ideal = I;
    const col = new THREE.Color(GHOST);
    // drawn after the golfer: a depth pass first, so only the front of the see-through figure shows (no
    // limbs seen through limbs), pushed back a hair so it hides where it coincides with the golfer's own
    const off = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 };
    this.ghostMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.28, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false, ...off });
    this.ghostDepthMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, ...off });
    const figure = (mat, order) => {
      const m = new Mannequin({ hand: this.hand, heightM: this.result.heightM || this.heightM, toThree: (p) => this.g(p), material: mat });
      m.group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.renderOrder = order; } });
      m.visible = false;
      this.root.add(m.group);
      return m;
    };
    this.ghostDepth = figure(this.ghostDepthMat, 1);
    this.ghost = figure(this.ghostMat, 2);
    if (this.clubSpec && I.club3d) {
      const c0 = I.club3d[this.kAddr()] || I.club3d.find(Boolean);
      const built = buildClub(this.clubSpec, c0?.len || this.clubSpec.len, null);
      this.ghostClubMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.5, transparent: true, opacity: 0.7, depthWrite: false, ...off });
      built.group.traverse((o) => { if (o.isMesh) { o.material = this.ghostClubMat; o.castShadow = false; o.renderOrder = 2; } });
      for (const m of built.materials) m.dispose();
      this.ghostClub = built.group;
      this.ghostClub.visible = false;
      this.root.add(this.ghostClub);
    }
    if (I.ball && this.ballPos0) {
      this.ghostBallMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.4, transparent: true, opacity: 0.75, depthWrite: false });
      this.ghostBall = new THREE.Mesh(this.sph, this.ghostBallMat);
      this.ghostBall.scale.setScalar(0.0213);
      this.ghostBall.position.copy(this.g([this.ballPos0[0] + I.ball.dx, this.ballPos0[1], this.ballPos0[2]]));
      this.ghostBall.visible = false;
      this.root.add(this.ghostBall);
    }
    // the difference lines, on top of everything, each ending in a dot where the fix puts that part
    this.dPos = new Float32Array(MAX_DIFF * 6);
    const lg = new LineSegmentsGeometry();
    lg.setPositions(this.dPos);
    this.dLines = new LineSegments2(lg, new LineMaterial({ color: col, linewidth: 2.6, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, worldUnits: false }));
    this.dLines.renderOrder = 23; this.dLines.frustumCulled = false; this.dLines.visible = false;
    this.root.add(this.dLines);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DIFF * 3), 3));
    this.dDots = new THREE.Points(dg, new THREE.PointsMaterial({ size: 11, sizeAttenuation: false, map: dotTexture(GHOST), transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.02 }));
    this.dDots.renderOrder = 24; this.dDots.frustumCulled = false; this.dDots.visible = false;
    this.root.add(this.dDots);
    // a turn happens inside the body: the hip or shoulder line, yours in white and the fixed one in orange,
    // drawn long and on top
    const S = this.S;
    this.guides = [...new Set(I.applied.map((a) => a.guide).filter(Boolean))].map((gd) => (gd === 'hips' ? [S.leadHip, S.trailHip] : [S.leadSh, S.trailSh]));
    if (this.guides.length) {
      this.gPos = new Float32Array(this.guides.length * 12);
      const gg = new LineSegmentsGeometry();
      gg.setPositions(this.gPos);
      const white = new THREE.Color('#EDEDEF'), cols = [];
      for (let i = 0; i < this.guides.length; i++) cols.push(white.r, white.g, white.b, white.r, white.g, white.b, col.r, col.g, col.b, col.r, col.g, col.b);
      gg.setColors(cols);
      this.gLines = new LineSegments2(gg, new LineMaterial({ color: 0xffffff, vertexColors: true, linewidth: 3, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, worldUnits: false }));
      this.gLines.renderOrder = 22; this.gLines.frustumCulled = false; this.gLines.visible = false;
      this.root.add(this.gLines);
    }
    this.resize();
  }

  /** 'you' (the golfer's swing), 'both' (the fixed swing drawn over it) or 'fixed' (the fixed swing alone) */
  setCompare(mode) {
    if (this.failed || !this.F0) return;
    if (!this.ideal) mode = 'you';
    this.compare = mode;
    const fixed = mode === 'fixed';
    this.F = fixed ? this.ideal.frames : this.F0;
    this.club = fixed && this.ideal.club3d ? this.ideal.club3d : this.C0;
    // a ball-position fix moves the ball: shown as a second ball over the golfer's, or in its place
    if (this.ball && this.ballPos0) {
      const dx = fixed && this.ideal?.ball ? this.ideal.ball.dx : 0;
      this.ball.position.copy(this.g([this.ballPos0[0] + dx, this.ballPos0[1], this.ballPos0[2]]));
    }
    if (this.ghostBall) this.ghostBall.visible = mode === 'both';
    this.buildPaths();
    this.applyLayers();
    this.setFrame(this.k ?? this.kAddr());
  }

  /** the parts the difference lines join, in golf coordinates */
  markers(f, c) {
    if (!f) return {};
    const S = this.S;
    const o = {
      hips: mid3(f[S.leadHip], f[S.trailHip]), chest: mid3(f[S.leadSh], f[S.trailSh]), head: this.headPoint(f),
      hands: mid3(f[S.leadWr], f[S.trailWr]), leadEl: f[S.leadEl], trailEl: f[S.trailEl],
    };
    if (c) o.club = c.toe && this.faceCenter ? this.toGolf(c, this.faceCenter) : c.head;
    return o;
  }

  updateGhost(k) {
    if (!this.ghost) return;
    const G = this.ideal.frames[k], GC = this.ideal.club3d?.[k];
    const f = this.F0[k], c = this.C0?.[k];
    const a = this.markers(f, c), b = this.markers(G, GC);
    const diffs = [];
    let most = 0;
    for (const id of Object.keys(a)) {
      if (!b[id]) continue;
      const d = dist3(a[id], b[id]);
      most = Math.max(most, d);
      if (d > 0.03) diffs.push([d, a[id], b[id]]);
    }
    // nothing to show where the fixed swing is the golfer's own (it would only shimmer on the same surface)
    const show = this.compare === 'both' && most > 0.006;
    this.ghost.visible = this.ghostDepth.visible = show && this.layers.body !== false;
    if (this.ghost.visible) { this.ghost.update(G); this.ghostDepth.update(G); }
    if (this.ghostClub) {
      const on = show && this.layers.club && GC && GC.toe && (!c || dist3(GC.head, c.head) > 0.004 || dist3(GC.grip, c.grip) > 0.004);
      this.ghostClub.visible = !!on;
      if (on) { this.ghostClub.matrix.makeBasis(this.g(GC.toe), this.g(GC.axis), this.g(GC.face)).setPosition(this.g(GC.head)); this.ghostClub.matrixWorldNeedsUpdate = true; }
    }
    diffs.sort((x, y) => y[0] - x[0]);
    const m = show ? Math.min(diffs.length, MAX_DIFF) : 0;
    const dp = this.dDots.geometry.attributes.position;
    for (let i = 0; i < m; i++) {
      const A = this.g(diffs[i][1]), B = this.g(diffs[i][2]);
      this.dPos.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6);
      dp.setXYZ(i, B.x, B.y, B.z);
    }
    dp.needsUpdate = true;
    this.dDots.geometry.setDrawRange(0, m);
    this.dLines.geometry.setPositions(this.dPos);
    this.dLines.geometry.instanceCount = m;
    this.dLines.visible = this.dDots.visible = m > 0;
    if (this.gLines) {
      const line = (Q, [a, b], at) => {
        const c = mid3(Q[a], Q[b]), d = [Q[a][0] - Q[b][0], Q[a][1] - Q[b][1], Q[a][2] - Q[b][2]];
        const L = Math.hypot(...d) || 1, half = Math.max(0.3, L / 2 + 0.14);
        const A = this.g([c[0] + d[0] / L * half, c[1] + d[1] / L * half, c[2] + d[2] / L * half]), B = this.g([c[0] - d[0] / L * half, c[1] - d[1] / L * half, c[2] - d[2] / L * half]);
        this.gPos.set([A.x, A.y, A.z, B.x, B.y, B.z], at);
      };
      this.guides.forEach((gd, i) => { line(f, gd, i * 12); line(G, gd, i * 12 + 6); });
      this.gLines.geometry.setPositions(this.gPos);
      this.gLines.visible = this.compare === 'both';
    }
  }

  disposeGhost() {
    this.ghost?.dispose(); this.ghostDepth?.dispose();
    this.ghost = this.ghostDepth = null;
    if (this.ghostClub) { this.ghostClub.traverse((o) => o.geometry && o.geometry.dispose()); this.ghostClub.removeFromParent(); this.ghostClub = null; }
    if (this.dLines) { this.dLines.geometry.dispose(); this.dLines.material.dispose(); this.dLines.removeFromParent(); this.dLines = null; }
    if (this.dDots) { this.dDots.geometry.dispose(); this.dDots.material.map?.dispose(); this.dDots.material.dispose(); this.dDots.removeFromParent(); this.dDots = null; }
    if (this.gLines) { this.gLines.geometry.dispose(); this.gLines.material.dispose(); this.gLines.removeFromParent(); this.gLines = null; }
    this.guides = [];
    if (this.ghostBall) { this.ghostBall.removeFromParent(); this.ghostBall = null; }
    for (const m of [this.ghostMat, this.ghostDepthMat, this.ghostClubMat, this.ghostBallMat]) m?.dispose();
    this.ghostMat = this.ghostDepthMat = this.ghostClubMat = this.ghostBallMat = null;
    this.ideal = null;
  }

  /** A point given in the club's local frame (x toe, y up the shaft, z face) → golf coordinates. */
  toGolf(c, v) {
    return [0, 1, 2].map((i) => c.head[i] + c.toe[i] * v.x + c.axis[i] * v.y + c.face[i] * v.z);
  }

  disposeClub() {
    if (!this.clubObj) return;
    this.clubObj.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of this.clubMats || []) m.dispose();
    this.clubObj.removeFromParent();
    this.clubObj = null;
  }

  disposeOverlay() {
    for (const l of [this.ovUnder, this.ovLines]) if (l) { l.geometry.dispose(); l.material.dispose(); l.removeFromParent(); }
    for (const d of this.dotSets || []) { d.geo.dispose(); d.tex.dispose(); d.pts.material.dispose(); d.pts.removeFromParent(); }
    this.ovUnder = this.ovLines = null; this.dotSets = [];
  }

  headPoint(f) {
    const e = [(f[LM.lear][0] + f[LM.rear][0]) / 2, (f[LM.lear][1] + f[LM.rear][1]) / 2, (f[LM.lear][2] + f[LM.rear][2]) / 2];
    return [e[0] * 0.75 + f[LM.nose][0] * 0.25, e[1] * 0.75 + f[LM.nose][1] * 0.25, e[2] * 0.75 + f[LM.nose][2] * 0.25 + 0.02];
  }

  chestForward(f) {
    const S = this.S;
    const L = [f[S.leadSh][0] - f[S.trailSh][0], f[S.leadSh][1] - f[S.trailSh][1]];
    const n = Math.hypot(L[0], L[1]) || 1;
    return [-L[1] / n, L[0] / n];
  }

  setPreset(name) {
    if (this.failed) return;
    this.preset = name;
    const t = this.controls.target;
    const hs = this.hs;
    if (name === 'fo') { this.camera.up.set(0, 1, 0); this.camera.position.set(t.x, 1.05, t.z + 4.6 * hs); }
    else if (name === 'dtl') { this.camera.up.set(0, 1, 0); this.camera.position.set(t.x - 4.8, 1.15, t.z); }
    else if (name === 'top') { this.camera.up.set(0, 0, 1 * hs); this.camera.position.set(t.x, 5.6, t.z + 0.001); }
    else if (name === 'tgt') { this.camera.up.set(0, 1, 0); this.camera.position.set(t.x + 4.8, 1.15, t.z); }
    this.camera.lookAt(t);
    this.controls.update();
    this.render();
  }

  resize() {
    if (this.failed) return;
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    for (const m of this.fatMats()) m.resolution.set(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render() { if (!this.failed && this.renderer) this.renderer.render(this.scene, this.camera); }

  dispose() {
    if (this.failed) return;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.media.removeEventListener?.('change', this.onScheme);
    this.themeObs.disconnect();
    this.controls.dispose();
    this.disposeClub();
    this.disposeOverlay();
    this.disposeGhost();
    this.body?.dispose();
    this.envMap?.dispose();
    this.bgTex?.dispose();
    this.renderer.dispose();
  }
}
