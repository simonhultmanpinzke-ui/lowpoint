// A made-up golfer filmed in layers with exact truth: the golfer without the club, the club as the golfer hides it, and the
// shadow on the ground, each with its own coverage, so any scene can be put behind them afterwards (compose.py).
import * as THREE from 'three';
import '../../../scratchpad/human/golfer.js';
const r2 = (v) => Math.round(v * 100) / 100, SPX = 330; // the golfer's height in pixels
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const gz = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const NOISE = `
float hs(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*vn(p)+.25*vn(p*2.1+3.)+.125*vn(p*4.3+7.)+.0625*vn(p*8.7+11.); }`;
window.__layers = async (seed, view, over = {}) => {
  let s = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) % 2147483647 || 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, u = (a, b) => a + (b - a) * rnd(), pick = (a) => a[Math.floor(rnd() * a.length)]; for (let i = 0; i < 8; i++) rnd();
  const fps = pick([24, 25, 30, 30, 30, 30, 50, 60, 60, 60]), shutter = Math.min(1 / fps, pick([1 / 60, 1 / 100, 1 / 120, 1 / 240, 1 / 240, 1 / 500, 1 / 1000, 1 / 2000])), club = pick(['driver', 'driver', '3w', 'hybrid', '5i', '7i', '7i', '9i', 'pw', 'sw']), way = rnd() < 0.7, amt = way ? u(0.4, 1.1) : u(0.8, 1.6);
  const rc = rnd() < 0.65 ? u(0.002, 0.011) * pick([1, -1]) : 0, ax = rnd() < 0.6 ? 0 : 1; // seconds from one side of the picture to the other, and which way (0 across, 1 down)
  const m = await window.__gen(seed, view, { way, hold: way, amt, fast: false, clutter: false, club, W: 540, H: 960, sky: pick(['blue', 'cloudy', 'evening', 'indoor']), dist: u(2.4, 6.5), yaw: u(-18, 18), camH: u(0.4, 1.9), ...over }), G = window.__g, P = m.P, D = G.D, r = G.r, sc = G.sc, cam = G.cam;
  if (rnd() < 0.4) { // the club laid off, across the line, cast early or held long: turned about the hands, back to its place at the ball
    const F = G.M.frames, amp = u(6, 22) * Math.PI / 180, B = Array.from({ length: 4 }, () => [u(G.M.P.P1, F.length), u(12, 60), (rnd() - 0.5) * 2 * amp, rnd() * 6.2832]), c3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n3 = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
    F.forEach((q, k) => { const g = Math.min(1, Math.abs(k - G.M.P.P1) / 20) * Math.min(1, Math.abs(k - G.M.P.P7) / 9) * (k > G.M.P.P1 ? 1 : 0); if (!g) return; const d = n3(q.head.map((v, i) => v - q.butt[i])), e1 = n3(c3(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = c3(d, e1), h = q.lm[15].map((v, i) => (v + q.lm[16][i]) / 2); let a = 0, b = 0; for (const [c, w, z, f] of B) { const v = z * Math.exp(-(((k - c) / w) ** 2)) * g; a += v * Math.cos(f); b += v * Math.sin(f); }
      const th = Math.hypot(a, b); if (th < 1e-4) return; const ax3 = [0, 1, 2].map((i) => (e1[i] * a + e2[i] * b) / th), rot = (v) => { const co = Math.cos(th), si = Math.sin(th), dt = ax3[0] * v[0] + ax3[1] * v[1] + ax3[2] * v[2], x = c3(ax3, v); return v.map((w, i) => w * co + x[i] * si + ax3[i] * dt * (1 - co)); };
      for (const p of ['butt', 'head']) q[p] = rot(q[p].map((v, i) => v - h[i])).map((v, i) => v + h[i]); for (const p of ['toe', 'face']) if (q[p]) q[p] = rot(q[p]); }); }
  if (way) { // one whose arms cannot reach the club, or whose elbow flips over, is not filmed
    let far = 0, jump = 0, prev = null; const sub = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let x = 30; x < G.M.frames.length - 2; x += 2) { const Q = G.set(x).joints, S = G.poser.short; far = Math.max(far, S.Left, S.Right); if (prev) for (const k of ['lsh', 'rsh', 'lel', 'rel', 'lknee', 'rknee']) jump = Math.max(jump, sub(Q[k], prev[k])); prev = Q; }
    if (far > 0.08 || jump > 0.24) { r.dispose(); r.forceContextLoss(); return { bad: [far, jump] }; }
  }
  // the clothes: folds, and stripes, checks or prints
  const kind = pick([0, 0, 0, 1, 2, 3, 4]), freq = u(14, 60), fold = u(0, 1), col2 = new THREE.Color(pick(['#ffffff', '#101014', '#b03030', '#2c4a8c', '#c9a66b', '#3a7a4a'])), both = rnd() < 0.3;
  G.geo.setAttribute('restp', new THREE.BufferAttribute(G.rest, 3)); const cloth = new Float32Array(D.n), hip = D.bones.find((b) => b.name === 'Hips').head.y; for (let i = 0; i < D.n; i++) cloth[i] = G.off[i] >= 0.0119 ? (D.pos[i * 3 + 1] > hip + 0.08 ? 1 : 2) : 0; G.geo.setAttribute('cloth', new THREE.BufferAttribute(cloth, 1));
  G.body.material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 restp; attribute float cloth; varying vec3 vR; varying float vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = restp; vC = cloth;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; varying float vC;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vC > .5) { float on = (vC < 1.5 || ${both ? 'true' : 'false'}) ? 1. : 0.; vec3 c2 = vec3(${col2.r.toFixed(3)},${col2.g.toFixed(3)},${col2.b.toFixed(3)}); float q = 0.;
          ${['', `q = step(.5, fract(vR.y*${freq.toFixed(1)}));`, `q = step(.72, fract(vR.x*${freq.toFixed(1)}));`, `q = .5*step(.5, fract(vR.y*${freq.toFixed(1)})) + .5*step(.5, fract(vR.x*${freq.toFixed(1)}));`, `q = smoothstep(.5,.56,fbm(vR*${(freq / 3).toFixed(1)}));`][kind]}
          diffuseColor.rgb = mix(diffuseColor.rgb, c2, q*on); diffuseColor.rgb *= 1. + ${(0.5 * fold).toFixed(2)}*(fbm(vR*22.)-.47); } else diffuseColor.rgb *= 1. + .25*(fbm(vR*60.)-.47);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vC > .5) { float e=.004; vec3 q=vR*vec3(11.,7.,11.); float n0=fbm(q); vec3 gd=vec3(fbm(q+vec3(e*11.,0,0))-n0,fbm(q+vec3(0,e*7.,0))-n0,fbm(q+vec3(0,0,e*11.))-n0)/e; normal = normalize(normal + ${(0.09 * fold).toFixed(3)}*mat3(viewMatrix)*gd); }`);
  }; G.body.material.needsUpdate = true;
  // the club: steel or graphite, chrome or black irons, any colour of wood
  const parts = G.club.children, sh = pick(['steel', 'steel', 'black', 'black', 'white', 'grey', 'colour']), tone = new THREE.Color().setHSL(rnd(), u(0.3, 1), u(0.25, 0.6)), wood = /driver|w$|hybrid/.test(club);
  for (const o of parts) { const M = o.material; if (!M || !M.color) continue; o.material = M.clone(); }
  { const box = new THREE.Box3(); let long = null, lb = 0; for (const o of parts) { if (!o.geometry) continue; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, l = b.max.y - b.min.y; if (l > lb) { lb = l; long = o; } }
    const M = long.material; if (sh === 'steel') { M.color.set(pick(['#d8dade', '#b9bcc2', '#8d9096'])); M.metalness = u(0.6, 1); M.roughness = u(0.12, 0.45); } else { M.metalness = u(0, 0.4); M.roughness = u(0.25, 0.6); if (sh === 'black') M.color.set(pick(['#101114', '#1c1d22', '#2a2c31'])); else if (sh === 'white') M.color.set('#e9e9ea'); else if (sh === 'grey') M.color.set(pick(['#6d7076', '#94979c'])); else M.color.copy(tone); }
    const heads = parts.slice(0, 3), t2 = wood ? pick(['#141518', '#141518', '#141518', '#e8e8ea', '#22409a', '#a82020', '#4a4d52', '#c8551c']) : pick([null, null, null, '#1b1c1f', '#6b5a48', '#9a9da2']); for (const o of heads) if (t2 && o.material?.color && rnd() < 0.85) { o.material.color.set(t2); if (!wood) o.material.roughness = u(0.3, 0.7); }
    const grip = parts.filter((o) => o !== long && o.geometry && o.geometry.boundingBox.min.y > 0.55 * lb); if (rnd() < 0.3) { const g = pick(['#e9e9ea', '#a02028', '#27489a', '#7a7d82', '#2f7a46']); for (const o of grip) o.material?.color?.set(g); } }
  // the camera sees the golfer and as far as the club goes, always at the same size
  const f = 480 / Math.tan((cam.fov * Math.PI) / 360), dist = cam.position.distanceTo(new THREE.Vector3(0, 1, 0.3)), zoom = SPX / ((m.heightM * f) / dist), FW = Math.round(540 * zoom), FH = Math.round(960 * zoom), W = 2 * Math.round(SPX * 1.0), H = 2 * Math.round(SPX * 0.98);
  G.cfg.W = FW; G.cfg.H = FH; const T0 = G.set(P.P1), J0 = T0.joints, pe = G.px(J0.lhip.map((v, i) => (v + J0.rhip[i]) / 2)), an = G.px(J0.lank.map((v, i) => (v + J0.rank[i]) / 2)), X0 = Math.round(pe[0] - W / 2), Y0 = Math.round(an[1] + 0.27 * SPX - H);
  r.setSize(W, H, false); cam.setViewOffset(FW, FH, X0, Y0, W, H); r.setClearColor(0, 0); sc.background = null;
  const ground = sc.children.find((o) => o.geometry?.type === 'PlaneGeometry'), shadeM = new THREE.ShadowMaterial({ opacity: 1 }); ground.material = shadeM; const bodyM = G.body.material, hold = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), brimM = G.brim.material, depthM = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const gl = r.getContext(), N = W * H, px = new Uint8Array(N * 4), clubMs = []; G.club.traverse((o) => { if (o.isMesh) { clubMs.push(o); o.receiveShadow = false; } });
  const show = (what) => { ground.visible = what === 's'; G.body.visible = true; G.brim.visible = !G.cfg.noBrim; G.club.visible = what === 'c' || what === 's'; G.ball.visible = what === 'g' || what === 's'; G.body.material = what === 'g' ? bodyM : hold; G.brim.material = what === 'g' ? brimM : hold; for (const o of clubMs) o.material.colorWrite = what === 'c'; if (what === 's') G.ball.material.colorWrite = false; else G.ball.material.colorWrite = true; if (what === 's') { G.body.material.depthWrite = G.brim.material.depthWrite = false; } else { G.body.material.depthWrite = G.brim.material.depthWrite = true; } };
  const suns = []; sc.traverse((o) => { if (o.isLight && o.castShadow) suns.push(o); });
  const add = (what, A, w, wl = null) => { const tt0 = performance.now(); try { suns.forEach((o) => { o.castShadow = what !== 'c'; }); return add0(what, A, w, wl); } finally { const q = (window.__TT = window.__TT || {}); q[what] = (q[what] || 0) + performance.now() - tt0; q[what + '#'] = (q[what + '#'] || 0) + 1; } };
  const add0 = (what, A, w, wl = null) => { // wl: a weight per line of the picture (rolling shutter)
    let x0 = 0, x1 = W, y0 = 0, y1 = H; if (wl) { let a = 0, b = wl.length; while (a < b && !wl[a]) a++; while (b > a && !wl[b - 1]) b--; if (a >= b) return; if (ax) { y0 = H - b; y1 = H - a; } else { x0 = a; x1 = b; } }
    show(what); r.setClearColor(0, 0); r.setScissorTest(true); r.setScissor(x0, y0, x1 - x0, y1 - y0); r.state.buffers.depth.setMask(true); r.state.buffers.color.setMask(true); r.clear(); r.render(sc, cam); const w1 = x1 - x0; gl.readPixels(x0, y0, w1, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, px); r.setScissorTest(false); // (premultiplied, bottom row first)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const j = ((y - y0) * w1 + x - x0) * 4, a = px[j + 3]; if (!a) continue; const q = wl ? wl[ax ? H - 1 - y : x] * w : w, i = y * W + x; if (what === 's') A[i] += a * q; else { A[i * 2] += (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) * q; A[i * 2 + 1] += a * q; } } };
  // how much of the clubhead the golfer hides
  const DS = 2, dt = new THREE.WebGLRenderTarget(W / DS, H / DS), dp = new Uint8Array((W / DS) * (H / DS) * 4), headV = []; for (const o of parts.slice(0, 3)) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 40))) headV.push(new THREE.Vector3().fromBufferAttribute(a, i)); }
  const hiddenShare = () => { suns.forEach((o) => { o.castShadow = false; });
    show('g'); G.ball.visible = false; G.body.material = depthM; G.brim.material = depthM; r.setRenderTarget(dt); r.setClearColor(0xffffff, 1); r.state.buffers.depth.setMask(true); r.state.buffers.color.setMask(true); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(dt, 0, 0, W / DS, H / DS, dp); r.setRenderTarget(null); let n = 0, h = 0; const v = new THREE.Vector3();
    for (const q of headV) { v.copy(q).applyMatrix4(G.club.matrix).project(cam); const x = Math.floor(((v.x + 1) / 2) * (W / DS)), y = Math.floor(((v.y + 1) / 2) * (H / DS)); n++; if (x < 0 || y < 0 || x >= W / DS || y >= H / DS) continue; const i = (y * (W / DS) + x) * 4, z = dp[i] / 255 + dp[i + 1] / 65025 + dp[i + 2] / 16581375, zz = (v.z + 1) / 2; if (z < 0.9999 && zz > z + 1e-5) h++; } return h / n; };
  const pv = new THREE.Vector3(), at = (p) => { pv.set(p[0], p[2], p[1]).project(cam); return [r2(((pv.x + 1) / 2) * W), r2(((1 - pv.y) / 2) * H)]; }, t0 = Math.max(0, P.P1 - 0.2), t1 = Math.min(G.gen.T - 0.02, P.P10 + 0.1), n = Math.floor((t1 - t0) * fps), out = []; window.__fr = [];
  const flip = (A, ch) => { const o = new Uint8Array(N * ch); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < ch; c++) o[(y * W + x) * ch + c] = Math.max(0, Math.min(255, Math.round(A[((H - 1 - y) * W + x) * ch + c]))); return o; };
  // the shadow of the ball lies on it at address; it flies off after the hit
  const ballAt = (t) => { const d = t - P.P7; if (d > 0) G.ball.position.set(G.ball0[0] + 60 * d * 0.97, G.ball0[1] + 60 * d * 0.24, G.ball0[2]); else G.ball.position.set(...G.ball0); };
  let last = null;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / fps, xOf = (q) => G.gen.at(Math.max(0, Math.min(G.gen.T - 0.005, q))), win = shutter + Math.abs(rc), nL = ax ? H : W, pt = (tt) => at(G.set(xOf(tt)).headC), p0 = pt(t - win / 2), p1 = pt(t), p2 = pt(t + win / 2), mw = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), mv = (mw * shutter) / win;
    const lineW = (tt, dt) => { const o = new Float32Array(nL); for (let l = 0; l < nL; l++) { const c = t + rc * ((l + 0.5) / nL - 0.5); o[l] = Math.max(0, Math.min(tt + dt / 2, c + shutter / 2) - Math.max(tt - dt / 2, c - shutter / 2)) / shutter; } return o; };
    const gA = new Float32Array(N * 2), cA = new Float32Array(N * 2), sA = new Float32Array(N), subs = Math.max(1, Math.min(34, Math.ceil(mw / 2.9))), nb = Math.max(1, Math.min(6, Math.ceil(mw / 16))), K = [];
    for (let q = 0; q < subs; q++) { const dt = win / subs, tt = t + win * ((q + 0.5) / subs - 0.5), T = G.set(xOf(tt)), Jq = T.joints; ballAt(tt); add('c', cA, 1, subs > 1 ? lineW(tt, dt) : null); K.push([tt, at(T.headC), at(T.hosel), at(T.butt), at(Jq.lwr.map((v, z) => (v + Jq.rwr[z]) / 2))]); }
    for (let q = 0; q < nb; q++) { const tt = t + win * ((q + 0.5) / nb - 0.5); G.set(xOf(tt)); ballAt(tt); add('g', gA, 1, nb > 1 ? lineW(tt, win / nb) : null); }
    G.set(xOf(t)); ballAt(t); add('s', sA, 1);
    // where each point is in the picture: at the moment its own line was read
    const own = (c) => { const e = K.map((k) => k[0] - (t + rc * ((k[c][ax] + 0.5) / nL - 0.5))); let q = 0; while (q < e.length - 1 && e[q + 1] < 0) q++; if (e.length < 2) return K[0][c]; q = Math.min(q, e.length - 2); const z = Math.max(-1, Math.min(2, -e[q] / (e[q + 1] - e[q] || 1))); return [0, 1].map((v) => r2(K[q][c][v] + z * (K[q + 1][c][v] - K[q][c][v]))); };
    ballAt(t); const T = G.set(xOf(t)), hid = hiddenShare(), Q = Object.fromEntries(Object.entries(T.joints).map(([k, v]) => [k, at(v)])), r3 = (v) => v.map((z) => Math.round(z * 1e4) / 1e4);
    const all = new Uint8Array(N * 5); all.set(flip(gA, 2), 0); all.set(flip(cA, 2), N * 2); all.set(flip(sA, 1), N * 4); window.__fr.push(b64(await gz(all)));
    out.push({ head: own(1), hosel: own(2), butt: own(3), hands: own(4), hid: r2(hid), j: Q, mv: r2(mv), X: { h: r3(T.headC), s: r3(T.hosel), b: r3(T.butt), j: Object.fromEntries(Object.entries(T.joints).map(([k, v]) => [k, r3(v)])) } });
  }
  dt.dispose(); r.dispose(); r.forceContextLoss();
  return { seed, view, fps, shutter, club, way, W, H, S: SPX, FW, FH, X0, Y0, heightM: m.heightM, P: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, r2((v - t0) * fps)])), cfg: m.cfg, rc, ax, cam: { view: Array.from(cam.matrixWorldInverse.elements), f: f * zoom, cx: FW / 2 - X0, cy: FH / 2 - Y0 }, frames: out };
};
window.__ready = true;
