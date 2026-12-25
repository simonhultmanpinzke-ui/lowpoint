// A golf club for the 3D view, built to the spec of the club in the session.
//
// Local frame (metres): origin on the shaft axis just above the sole, +Y up the shaft toward the grip,
// +X toward the toe (perpendicular to the shaft), +Z the way the face looks (perpendicular to the shaft).
// The viewer places it each frame with a basis built from the engine's toe, axis and face vectors.
//
// Heads are modelled in a "face frame" (u, w, z): u along the leading edge from the heel to the toe,
// w straight up at address, z toward the target. The hosel axis meets the ground at u = w = z = 0.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rad = Math.PI / 180;

/** Cross-section lofting: rings of points along u, joined into strips. Corners listed in `hard` get split normals. */
function loftMesh(sections, hard) {
  // sections: array of arrays of [u, w, z]; every section has the same number of points (closed loop)
  const m = sections[0].length;
  const pos = [], idx = [];
  // duplicate each section point once per strip it belongs to, so hard corners keep their own normals
  const strips = [];
  let start = 0;
  const cuts = hard.slice().sort((a, b) => a - b);
  for (let i = 0; i < cuts.length; i++) {
    const a = cuts[i], b = cuts[(i + 1) % cuts.length];
    const pts = [];
    for (let j = a; ; j = (j + 1) % m) { pts.push(j); if (j === b) break; }
    strips.push(pts);
  }
  if (!strips.length) strips.push([...Array(m).keys(), 0]);
  for (const s of strips) {
    const base = pos.length / 3;
    for (const sec of sections) for (const j of s) pos.push(sec[j][0], sec[j][1], sec[j][2]);
    const w = s.length;
    for (let i = 0; i < sections.length - 1; i++) {
      for (let j = 0; j < w - 1; j++) {
        const a = base + i * w + j, b = a + 1, c = a + w, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    start += w;
  }
  // end caps: fan from the centroid
  const cap = (sec, flip) => {
    const base = pos.length / 3;
    const c = sec.reduce((acc, p) => [acc[0] + p[0] / m, acc[1] + p[1] / m, acc[2] + p[2] / m], [0, 0, 0]);
    pos.push(...c);
    for (const p of sec) pos.push(p[0], p[1], p[2]);
    for (let j = 0; j < m; j++) {
      const a = base + 1 + j, b = base + 1 + ((j + 1) % m);
      if (flip) idx.push(base, b, a); else idx.push(base, a, b);
    }
  };
  cap(sections[0], false);
  cap(sections[sections.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Make sure triangles face outward: flips the index order if the signed volume is negative. */
function orientOutward(g) {
  const p = g.attributes.position;
  const ix = g.index ? g.index.array : null;
  const count = ix ? ix.length : p.count;
  const at = (i) => (ix ? ix[i] : i);
  let vol = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(p, at(i)); b.fromBufferAttribute(p, at(i + 1)); c.fromBufferAttribute(p, at(i + 2));
    vol += a.dot(t.copy(b).cross(c));
  }
  if (vol >= 0) return g;
  if (ix) {
    for (let i = 0; i < count; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; }
    g.index.needsUpdate = true;
  } else {
    // non-indexed: swap the 2nd and 3rd vertex of every triangle in each attribute
    for (const name of Object.keys(g.attributes)) {
      const A = g.attributes[name], n = A.itemSize;
      for (let i = 0; i < count; i += 3) {
        for (let k = 0; k < n; k++) {
          const s = A.array[(i + 1) * n + k]; A.array[(i + 1) * n + k] = A.array[(i + 2) * n + k]; A.array[(i + 2) * n + k] = s;
        }
      }
      A.needsUpdate = true;
    }
  }
  g.computeVertexNormals();
  return g;
}

const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Iron or wedge head in the face frame. Returns { meshes, faceCenter }. */
function ironHead(spec, M) {
  const wedge = spec.type === 'wedge';
  const L = spec.loft * rad, tanL = Math.tan(L);
  const lie = spec.lie * rad;
  // outline: heel at u0 (tucked into the hosel), toe at u1
  const u0 = -0.012, u1 = wedge ? 0.079 : 0.081;
  const heelTop = wedge ? 0.036 : 0.031, toeTop = wedge ? 0.054 : 0.047;
  const uRound = wedge ? 0.046 : 0.056; // where the toe starts to round off
  const top = (u) => {
    const lin = heelTop + (toeTop - heelTop) * clamp01((u - 0.002) / (uRound + 0.012));
    if (u <= uRound) return lin;
    const x = (u - uRound) / (u1 - uRound);
    const mid = wedge ? 0.026 : 0.021;
    return mid + (Math.min(lin, toeTop) - mid) * Math.sqrt(Math.max(0, 1 - x * x));
  };
  const hoselW = (u) => Math.max(0, -u * Math.tan(lie)); // the hosel line rising from the heel
  const bottom = (u) => {
    let b = 0;
    const uB = wedge ? 0.052 : 0.058;
    if (u > uB) {
      const x = (u - uB) / (u1 - uB);
      const mid = wedge ? 0.026 : 0.021;
      b = mid - mid * Math.pow(Math.max(0, 1 - Math.pow(x, 2.2)), 0.5);
    }
    if (u < 0.006) b = Math.max(b, (0.006 - u) * 1.55, hoselW(u) - 0.006);
    return b;
  };
  const N = 56;
  const sections = [];
  for (let i = 0; i <= N; i++) {
    const x = i / N;
    const u = u0 + (u1 - u0) * (1 - Math.cos(x * Math.PI)) / 2; // denser at both ends
    let b = bottom(u), t = top(u);
    if (i === N) t = b = (t + b) / 2;
    const h = Math.max(1e-5, t - b);
    // closes smoothly to the toe and into the heel
    const pinch = Math.pow(clamp01(h / 0.018), 0.6) * smooth(clamp01((u - u0) / 0.014));
    const sw = (wedge ? 0.025 : 0.0195) * (0.72 + 0.28 * Math.sin(Math.PI * clamp01((u - u0) / (u1 - u0)))) * pinch;
    const tt = (wedge ? 0.0062 : 0.0058) * Math.max(0.35, pinch);
    const mh = Math.min(h * 0.62, (wedge ? 0.019 : 0.017) + 0.006 * Math.sin(Math.PI * clamp01((u - 0.005) / 0.07)));
    const zf = (w) => -w * tanL; // the face plane through the leading edge
    const sec = [
      [u, b, zf(b)], // 0 leading edge
      [u, b + h * 0.5, zf(b + h * 0.5)],
      [u, t, zf(t)], // 2 top of the face
      [u, t - 0.0006, zf(t) - tt], // 3 back of the top line
      [u, b + h * 0.72, zf(b + h * 0.72) - tt * 1.05 - 0.0015 * pinch], // blade back above the muscle
      [u, b + mh + 0.002, zf(b + mh) - sw * 0.62 * pinch - tt], // muscle top
      [u, b + mh * 0.55, zf(b) - sw * 0.98], // muscle bulge
      [u, b + 0.0025, zf(b) - sw], // 7 trailing edge of the sole
      [u, b - 0.0004 * pinch, zf(b) - sw * 0.5], // sole (a little bounce)
      [u, b + 0.0004, zf(b) - 0.0012], // 9 just behind the leading edge
    ];
    sections.push(sec);
  }
  const body = orientOutward(loftMesh(sections, [0, 2, 3, 7, 9]));
  body.applyMatrix4(M);
  const meshes = [{ geo: body, mat: 'chrome' }];

  // scoring area and grooves, on the face plane, nudged out along its normal
  const nrm = new THREE.Vector3(0, Math.sin(L), Math.cos(L));
  const onFace = (u, s, out) => new THREE.Vector3(u, s * Math.cos(L), -s * Math.sin(L)).addScaledVector(nrm, out);
  const quad = (pts, list) => { const o = list.pos.length / 3; for (const p of pts) list.pos.push(p.x, p.y, p.z); list.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const area = { pos: [], idx: [] }, grooves = { pos: [], idx: [] };
  const ua = 0.012, ub = wedge ? 0.066 : 0.068;
  const sTop = (u) => (top(u) - 0.0055) / Math.cos(L);
  quad([onFace(ua, 0.0022, 0.00012), onFace(ub, 0.0022, 0.00012), onFace(ub, sTop(ub), 0.00012), onFace(ua, sTop(ua), 0.00012)], area);
  for (let s = 0.0042; s < sTop(ua) - 0.001; s += 0.0036) {
    quad([onFace(ua + 0.002, s, 0.0002), onFace(ub - 0.002, s, 0.0002), onFace(ub - 0.002, s + 0.0008, 0.0002), onFace(ua + 0.002, s + 0.0008, 0.0002)], grooves);
  }
  for (const [list, mat] of [[area, 'satin'], [grooves, 'groove']]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.pos, 3));
    g.setIndex(list.idx);
    g.computeVertexNormals();
    g.applyMatrix4(M);
    meshes.push({ geo: g, mat });
  }
  const uc = 0.04, wc = (top(uc) + bottom(uc)) / 2;
  return { meshes, faceCenter: new THREE.Vector3(uc, wc, -wc * tanL).applyMatrix4(M), hosel: { len: wedge ? 0.06 : 0.058, r0: 0.0092, r1: 0.0069 } };
}

/** Driver, wood or hybrid head: a top-view outline with a domed crown, a skirt, a flat lofted face and a sole. */
function woodHead(spec, M) {
  const L = spec.loft * rad, tanL = Math.tan(L);
  const D = {
    driver: { a: 0.06, ef: 0.044, eb: 0.072, H: 0.058, hb: 0.03, uc: 0.041, bump: 0.005, hosel: 0.05, hw: 0.024 },
    wood: { a: 0.051, ef: 0.03, eb: 0.056, H: 0.038, hb: 0.022, uc: 0.036, bump: 0.004, hosel: 0.045, hw: 0.018 },
    hybrid: { a: 0.047, ef: 0.024, eb: 0.042, H: 0.036, hb: 0.024, uc: 0.034, bump: 0.003, hosel: 0.045, hw: 0.018 },
  }[spec.type];
  const zc = 0.002 - D.ef; // the face's leading edge sits just ahead of the hosel axis
  const nF = 4.2, nB = 2.3; // flatter in front (the face), rounder behind
  const NT = 120, NS = 8, NW = 12, NC = 16;
  const faceW = (th) => smooth(clamp01((Math.sin(th) - 0.42) / 0.36));
  const outline = (th) => {
    const c = Math.cos(th), sn = Math.sin(th);
    const n = sn > 0 ? nF : nB;
    const e = sn > 0 ? D.ef : D.eb;
    return [D.uc + D.a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), zc + e * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n)];
  };
  // edge height: tall across the face, rounding off toward heel and toe (a little taller at the toe), low at the back
  const skirt = (th) => {
    const c = Math.cos(th);
    const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / (Math.sin(th) > 0 ? nF : nB));
    const front = D.H * (1 - 0.5 * Math.pow(Math.abs(x), 2.2)) * (1 + 0.06 * x);
    return D.hb + (front - D.hb) * Math.pow(0.5 + 0.5 * Math.sin(th), 1.6);
  };
  const apex = D.H + D.bump;
  const rows = []; // each row: NT points [u, w, z] and a class per row
  const cls = [];
  // the face leans back by its loft; the lean fades out smoothly toward the sides and the back of the head
  const lean = (zPre, w, th) => Math.min(w, skirt(th)) * tanL * Math.pow(clamp01((zPre - zc) / D.ef), 2.4);
  const at = (th, t, w, bulge) => {
    const [u, z] = outline(th);
    const r = t * (1 + bulge);
    const zPre = zc + (z - zc) * r;
    return [D.uc + (u - D.uc) * r, w, zPre - lean(zPre, w, th)];
  };
  // sole: centre → edge
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    rows.push(Array.from({ length: NT }, (_, j) => { const th = (j / NT) * 2 * Math.PI; return at(th, t, 0.0035 * t * t, 0); }));
    cls.push('sole');
  }
  // wall: sole edge → crown edge; lofted back in the face region, barrelled elsewhere
  for (let i = 1; i <= NW; i++) {
    const f = i / NW;
    rows.push(Array.from({ length: NT }, (_, j) => {
      const th = (j / NT) * 2 * Math.PI, fw = faceW(th);
      const w = 0.0035 + (skirt(th) - 0.0035) * f;
      return at(th, 1, w, 0.045 * Math.sin(Math.PI * f) * (1 - fw));
    }));
    cls.push(f < 0.58 ? 'wallLow' : 'wallHigh');
  }
  // crown: edge → centre, a soft dome that keeps the face's lean at its front edge
  for (let i = NC - 1; i >= 0; i--) {
    const t = i / NC;
    rows.push(Array.from({ length: NT }, (_, j) => {
      const th = (j / NT) * 2 * Math.PI;
      const w = apex + (skirt(th) - apex) * Math.pow(t, 1.8);
      return at(th, Math.max(t, 1e-4), w, 0);
    }));
    cls.push('crown');
  }
  const pos = [];
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  const groups = { face: [], crown: [], sole: [] };
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < NT; j++) {
      const j2 = (j + 1) % NT;
      const a0 = i * NT + j, b0 = i * NT + j2, c0 = (i + 1) * NT + j, d0 = (i + 1) * NT + j2;
      const th = ((j + 0.5) / NT) * 2 * Math.PI;
      const row = cls[i + 1];
      let g = 'sole';
      if (row === 'crown') g = 'crown';
      else if (row === 'wallLow' || row === 'wallHigh') g = faceW(th) > 0.5 ? 'face' : row === 'wallHigh' ? 'crown' : 'sole';
      groups[g].push(a0, c0, b0, b0, c0, d0);
    }
  }
  const meshes = [];
  for (const [key, mat] of [['face', 'faceDark'], ['crown', 'crown'], ['sole', 'soleMetal']]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(groups[key]);
    orientOutward(g);
    g.computeVertexNormals();
    g.applyMatrix4(M);
    meshes.push({ geo: g, mat });
  }
  // score lines across the middle of the face, and an alignment mark on the crown
  const frontZ = (u) => zc + D.ef * Math.pow(Math.max(0, 1 - Math.pow(Math.abs((u - D.uc) / D.a), nF)), 1 / nF);
  const nrm = new THREE.Vector3(0, Math.sin(L), Math.cos(L));
  const lines = { pos: [], idx: [] };
  const wc = D.H * 0.45;
  for (let k = -3; k <= 3; k++) {
    const w = wc + k * D.H * 0.085;
    const half = D.a * 0.42 * Math.sqrt(Math.max(0, 1 - Math.pow((w - wc) / (D.H * 0.42), 2)));
    if (half < 0.008) continue;
    const o = lines.pos.length / 3;
    const P = (u, ww) => new THREE.Vector3(u, ww, frontZ(u) - ww * tanL).addScaledVector(nrm, 0.0004);
    for (const q of [P(D.uc - half, w), P(D.uc + half, w), P(D.uc + half, w + 0.0007), P(D.uc - half, w + 0.0007)]) lines.pos.push(q.x, q.y, q.z);
    lines.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines.pos, 3));
  lg.setIndex(lines.idx);
  lg.computeVertexNormals();
  lg.applyMatrix4(M);
  meshes.push({ geo: lg, mat: 'groove' });
  const mark = new THREE.CylinderGeometry(0.0022, 0.0022, 0.0006, 20);
  const tm = 0.62; // ring position of the mark, toward the face
  const wm = apex + (skirt(Math.PI / 2) - apex) * Math.pow(tm, 1.8);
  mark.translate(D.uc, wm + 0.0004, zc + D.ef * tm - lean(zc + D.ef * tm, wm, Math.PI / 2));
  mark.applyMatrix4(M);
  meshes.push({ geo: mark, mat: 'sight' });
  return {
    meshes,
    faceCenter: new THREE.Vector3(D.uc, wc, frontZ(D.uc) - wc * tanL).applyMatrix4(M),
    hosel: { len: D.hosel, r0: 0.0082, r1: 0.0072, dark: true, start: D.hw / Math.sin(spec.lie * rad) },
  };
}

/** Blade putter with a plumber's neck. */
function putterHead(spec, M) {
  const len = 0.104, ht = 0.023, dp = 0.026;
  const uS = 0.012; // heel end of the body
  const zFace = -0.007; // face sits behind the shaft axis (offset)
  // top-view outline (u, z), extruded upward along w
  const s = new THREE.Shape();
  const r = 0.006;
  const x0 = uS, x1 = uS + len, z0 = zFace, z1 = zFace - dp;
  s.moveTo(x0 + r, z0);
  s.lineTo(x1 - r, z0); s.quadraticCurveTo(x1, z0, x1, z0 - r);
  s.lineTo(x1, z1 + r * 1.6); s.quadraticCurveTo(x1, z1, x1 - r * 2.2, z1);
  s.lineTo(x0 + r * 2.2, z1); s.quadraticCurveTo(x0, z1, x0, z1 + r * 1.6);
  s.lineTo(x0, z0 - r); s.quadraticCurveTo(x0, z0, x0 + r, z0);
  // cavity behind the face
  const hole = new THREE.Path();
  const cz0 = z0 - 0.009, cz1 = z1 + 0.004, cx0 = x0 + 0.016, cx1 = x1 - 0.016;
  hole.moveTo(cx0, cz0); hole.lineTo(cx0, cz1); hole.lineTo(cx1, cz1); hole.lineTo(cx1, cz0); hole.lineTo(cx0, cz0);
  s.holes.push(hole);
  const body = new THREE.ExtrudeGeometry(s, { depth: ht, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 3, curveSegments: 10 });
  // shape is in (x=u, y=z); extrusion along +Z → map to (u, w, z)
  body.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0.0015, 0, 1, 0, 0, 0, 0, 0, 1));
  // the cavity floor
  const floor = new THREE.BoxGeometry(cx1 - cx0 + 0.002, 0.006, cz0 - cz1 + 0.002);
  floor.translate((cx0 + cx1) / 2, 0.0045, (cz0 + cz1) / 2);
  const parts = [{ geo: orientOutward(body), mat: 'satinPutter' }, { geo: floor, mat: 'satinPutter' }];
  // plumber's neck: a post up from the body, a bend back to the shaft axis
  const lie = spec.lie * rad;
  const wNeck = ht + 0.014;
  const uAxis = -wNeck / Math.tan(lie);
  const post = new THREE.BoxGeometry(0.008, 0.016, 0.007);
  post.translate(uS + 0.01, ht + 0.008, zFace - 0.0035);
  const bar = new THREE.BoxGeometry(uS + 0.014 - uAxis, 0.007, 0.007);
  bar.translate((uS + 0.014 + uAxis) / 2, wNeck, zFace - 0.0035);
  for (const g of [post, bar]) parts.push({ geo: g, mat: 'satinPutter' });
  // sight line on the top flange
  const sl = new THREE.BoxGeometry(0.0012, 0.0004, dp * 0.62);
  sl.translate(uS + len / 2, ht + 0.0032, zFace - dp * 0.55);
  parts.push({ geo: sl, mat: 'sight' });
  for (const p of parts) p.geo.applyMatrix4(M);
  return {
    meshes: parts,
    faceCenter: new THREE.Vector3(uS + len / 2, ht * 0.45, zFace).applyMatrix4(M),
    hosel: { len: 0.035, r0: 0.0055, r1: 0.0055, start: wNeck / Math.sin(lie) },
  };
}

/** Revolved profile along +Y: points are [radius, y]. */
function lathe(points, seg = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/**
 * Build the club. spec: { len, loft, lie, type } from the engine; L: length used for this golfer.
 * Returns { group, materials, faceCenter, headCenter }: the middle of the face and of the whole head, in the club's local frame.
 */
export function buildClub(spec, L, envMap) {
  const lie = spec.lie * rad;
  const tGround = 0.012 / Math.sin(lie); // the local origin sits 12 mm above the sole on the shaft axis
  // face frame → club frame
  const M = new THREE.Matrix4().set(
    Math.sin(lie), Math.cos(lie), 0, 0,
    -Math.cos(lie), Math.sin(lie), 0, -tGround,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  const std = (o) => new THREE.MeshStandardMaterial({ envMap, envMapIntensity: 1, ...o });
  const mats = {
    chrome: std({ color: 0xe4e7ec, metalness: 1, roughness: 0.2 }),
    satin: std({ color: 0xc9ccd1, metalness: 1, roughness: 0.5 }),
    groove: std({ color: 0x55585e, metalness: 0.6, roughness: 0.6 }),
    satinPutter: std({ color: 0xb9bcc2, metalness: 1, roughness: 0.38 }),
    sight: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    crown: new THREE.MeshPhysicalMaterial({ envMap, color: 0x141518, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    faceDark: std({ color: 0x4a4d53, metalness: 0.85, roughness: 0.42 }),
    soleMetal: std({ color: 0xb4b8bf, metalness: 1, roughness: 0.3 }),
    shaftSteel: std({ color: 0xdfe2e7, metalness: 1, roughness: 0.18 }),
    shaftGraphite: new THREE.MeshPhysicalMaterial({ envMap, color: 0xc4c9d1, metalness: 0.3, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }), // a light one: a dark one is lost against the dark room
    ferrule: new THREE.MeshPhysicalMaterial({ envMap, color: 0x0d0d0f, metalness: 0, roughness: 0.25, clearcoat: 1 }),
    accent: std({ color: 0xb8bcc4, metalness: 1, roughness: 0.25 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x1d1e21, metalness: 0, roughness: 0.78 }),
    gripBand: new THREE.MeshStandardMaterial({ color: 0x3a3c41, metalness: 0, roughness: 0.7 }),
  };
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const head = spec.type === 'putter' ? putterHead(spec, M) : (spec.type === 'iron' || spec.type === 'wedge') ? ironHead(spec, M) : woodHead(spec, M);
  const box = new THREE.Box3();
  for (const { geo, mat } of head.meshes) { geo.computeBoundingBox(); box.union(geo.boundingBox); group.add(new THREE.Mesh(geo, mats[mat])); }

  // hosel: from just above the sole up the shaft axis
  const hz = head.hosel;
  const y0 = (hz.start ?? 0.006 / Math.sin(lie)) - tGround;
  const y1 = y0 + hz.len;
  if (spec.type !== 'putter') {
    const hosel = lathe([[0, y0 - 0.002], [hz.r0 * 0.9, y0], [hz.r0, y0 + 0.006], [hz.r1 * 1.04, y1 - 0.004], [hz.r1, y1], [0.0046, y1 + 0.0004]], 28);
    group.add(new THREE.Mesh(hosel, hz.dark ? mats.ferrule : mats.chrome));
  } else {
    const neck = lathe([[0.0055, y0 - 0.004], [0.0055, y1]], 20);
    group.add(new THREE.Mesh(neck, mats.satinPutter));
  }
  // ferrule
  const fr = lathe([[hz.r1 * 0.98, y1 - 0.001], [hz.r1 * 0.98, y1 + 0.002], [0.0062, y1 + 0.012], [0.0049, y1 + 0.02], [0.0046, y1 + 0.021]], 24);
  group.add(new THREE.Mesh(fr, mats.ferrule));
  const ring = lathe([[hz.r1 * 1.0, y1 + 0.0005], [hz.r1 * 1.0, y1 + 0.0022]], 24);
  group.add(new THREE.Mesh(ring, mats.accent));

  // shaft: stepped steel for irons, wedges and putters; smooth graphite for woods
  const gripLen = spec.type === 'putter' ? 0.27 : 0.265;
  const sA = y1 + 0.015, sB = L - gripLen + 0.004;
  const pts = [];
  const graphite = spec.type === 'driver' || spec.type === 'wood' || spec.type === 'hybrid';
  if (graphite || spec.type === 'putter') {
    pts.push([0.0045, sA], [0.0046, sA + 0.15], [0.0074, sB - 0.08], [0.0076, sB]);
  } else {
    let y = sA, r = 0.0045;
    pts.push([r, y]);
    y += 0.2; pts.push([r, y]);
    for (let i = 0; i < 8 && y < sB - 0.14; i++) {
      pts.push([r + 0.00025, y + 0.0015]);
      r += 0.00025; y += 0.05; pts.push([r, y]);
    }
    pts.push([0.0074, sB - 0.06], [0.0076, sB]);
  }
  const shaft = lathe(pts, 24);
  group.add(new THREE.Mesh(shaft, graphite ? mats.shaftGraphite : mats.shaftSteel));

  // grip: tapered rubber with a cap and a tip band
  const g0 = L - gripLen, gr = [];
  gr.push([0.0081, g0 - 0.004], [0.0093, g0], [0.0098, g0 + 0.02]);
  for (let i = 1; i <= 10; i++) gr.push([0.0098 + 0.0019 * (i / 10), g0 + 0.02 + (gripLen - 0.034) * (i / 10)]);
  gr.push([0.0121, L - 0.008], [0.0125, L - 0.004], [0.0118, L - 0.0005], [0.006, L + 0.0012], [0, L + 0.0015]);
  group.add(new THREE.Mesh(lathe(gr, 32), mats.grip));
  const band = lathe([[0.00985, g0 + 0.026], [0.01, g0 + 0.034]], 32);
  group.add(new THREE.Mesh(band, mats.gripBand));

  return { group, materials: Object.values(mats), faceCenter: head.faceCenter, headCenter: box.getCenter(new THREE.Vector3()) };
}
