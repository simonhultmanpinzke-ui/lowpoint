// Compares a LiDAR test take with Lowpoint's own tracking of the same video.
//   node tools/lidar/compare.mjs <take folder> <dump.json> [report.json]
// The dump comes from tools/lidar/dump.cjs (the app's analysis of the take's video.mp4).
// What it answers: does the LiDAR see the body well enough, and where does it differ from the body model's
// depth guess (joint depth relative to the hips, hip and shoulder turn, hip movement along the camera axis)?
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readTake, displayToSensor, sampleDepth, unproject, frameAt, ORIENTATIONS } from './read.mjs';

const J = { nose: 0, lsh: 11, rsh: 12, lel: 13, rel: 14, lwr: 15, rwr: 16, lhip: 23, rhip: 24, lkn: 25, rkn: 26, lan: 27, ran: 28 };
const BODY = ['lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lkn', 'rkn'];
const deg = (r) => (r * 180) / Math.PI;
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const mean = (a) => { const s = a.filter(Number.isFinite); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; };
const r2 = (v, n = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : null);

/** camera-space (sensor axes) to upright-video axes, for x (right) and y (down); z is unchanged */
function toDisplay([x, y, z], o) {
  switch (o) {
    case 'portrait': return [-y, x, z];
    case 'portraitUpsideDown': return [y, -x, z];
    case 'landscapeLeft': return [-x, -y, z];
    default: return [x, y, z];
  }
}

function pearson(a, b) {
  const p = a.map((x, i) => [x, b[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (p.length < 5) return NaN;
  const mx = mean(p.map((q) => q[0])), my = mean(p.map((q) => q[1]));
  let sxy = 0, sx = 0, sy = 0;
  for (const [x, y] of p) { sxy += (x - mx) * (y - my); sx += (x - mx) ** 2; sy += (y - my) ** 2; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : NaN;
}

/** Which orientation lines the tracked body up with the near objects in the depth map. */
function checkOrientation(take, dump, fps) {
  const ks = dump.t.map((_, k) => k).filter((k) => dump.lm[k]);
  const pick = ks.filter((_, i) => i % Math.max(1, Math.floor(ks.length / 24)) === 0);
  const score = {};
  for (const o of ORIENTATIONS) {
    let near = 0, n = 0;
    for (const k of pick) {
      const f = frameAt(take.frames, dump.t[k], fps);
      if (!f || !f.hasDepth) continue;
      const D = f.depth();
      const bg = med(Array.from(D.d.filter((_, i) => i % 7 === 0)));
      for (const j of ['lsh', 'rsh', 'lhip', 'rhip', 'lkn', 'rkn']) {
        const p = dump.lm[k][J[j]];
        if (!p) continue;
        const [su, sv] = displayToSensor(p[0] / dump.W, p[1] / dump.H, o);
        const d = sampleDepth(f, su, sv, { minConf: 0 });
        n++;
        if (d != null && d < bg - 0.25) near++;
      }
    }
    score[o] = n ? near / n : 0;
  }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
  return { best, score };
}

export function compareTake(take, dump, { orientation } = {}) {
  const meta = take.meta || {};
  const fps = meta.fps || 60;
  const frames = take.frames;
  const withDepth = frames.filter((f) => f.hasDepth);

  // ---- depth health: how often the depth map really changes while the golfer moves fastest (top to impact).
  // A LiDAR that updates slower than the camera shows up here as repeated maps.
  // swing positions from the app's analysis: P1 address, P4 top, P7 impact
  const P = dump.P || {};
  const ALIAS = { address: ['address', 'P1'], top: ['top', 'P4'], impact: ['impact', 'P7'] };
  const kOf = (name) => { for (const a of ALIAS[name]) if (P[a] && Number.isFinite(P[a].k)) return P[a].k; return null; };
  const tOf = (name) => { const k = kOf(name); return k == null ? null : dump.t[k]; };
  const tTop = tOf('top'), tImp = tOf('impact');
  const win = tTop != null && tImp != null && tImp > tTop ? withDepth.filter((f) => f.t >= tTop && f.t <= tImp) : withDepth;
  let changed = 0, prev = null;
  for (const f of win) {
    const D = f.depth();
    let diff = 0;
    if (prev) for (let i = 0; i < D.d.length; i += 7) diff += Math.abs(D.d[i] - prev[i]);
    if (prev && diff > 1e-3) changed++;
    prev = D.d.slice();
    f.drop();
  }
  const span = win.length > 1 ? win[win.length - 1].t - win[0].t : 0;

  const orient = checkOrientation(take, dump, fps);
  const o = orientation || meta.orientation || orient.best;

  // ---- per analysed frame: LiDAR depth at each tracked joint
  const rows = [];
  for (let k = 0; k < dump.t.length; k++) {
    const lm = dump.lm[k], w = dump.world?.[k];
    if (!lm) { rows.push(null); continue; }
    const f = frameAt(frames, dump.t[k], fps);
    if (!f || !f.hasDepth) { rows.push(null); continue; }
    const row = { k, t: dump.t[k], lidar: {}, p3: {}, model: {} };
    for (const name of [...BODY, 'nose', 'lan', 'ran']) {
      const p = lm[J[name]];
      if (!p) continue;
      const [su, sv] = displayToSensor(p[0] / dump.W, p[1] / dump.H, o);
      const d = sampleDepth(f, su, sv);
      if (d != null) {
        row.lidar[name] = d;
        row.p3[name] = toDisplay(unproject(f, su, sv, d, take.imageW, take.imageH), o);
      }
      if (w && w[J[name]]) row.model[name] = w[J[name]];
    }
    f.drop();
    rows.push(row);
  }
  const live = rows.filter(Boolean);

  // ---- joint depth relative to the hip centre: LiDAR vs model
  const hipD = (r) => (r.lidar.lhip != null && r.lidar.rhip != null ? (r.lidar.lhip + r.lidar.rhip) / 2 : NaN);
  const hipM = (r) => (r.model.lhip && r.model.rhip ? (r.model.lhip[2] + r.model.rhip[2]) / 2 : NaN);
  const joints = {};
  for (const name of BODY) {
    const a = live.map((r) => (r.lidar[name] != null ? r.lidar[name] - hipD(r) : NaN));
    const b = live.map((r) => (r.model[name] ? r.model[name][2] - hipM(r) : NaN));
    const pairs = a.map((x, i) => x - b[i]).filter(Number.isFinite);
    const bias = med(pairs);
    const rms = Math.sqrt(mean(pairs.map((d) => (d - bias) ** 2)));
    joints[name] = { seen: r2(a.filter(Number.isFinite).length / Math.max(1, live.length), 2), biasCm: r2(bias * 100, 1), rmsCm: r2(rms * 100, 1), corr: r2(pearson(a, b), 2) };
  }

  // ---- turn of a joint pair in the floor plane (angle of the line across the body against the image plane)
  // When one joint is straight behind the other (under 5 cm apart across the picture) the LiDAR only sees the
  // near one, so the turn can't be read from depth there.
  const turnL = (r, a, b) => {
    const A = r.p3[a], B = r.p3[b];
    return A && B && Math.abs(A[0] - B[0]) >= 0.05 ? deg(Math.atan2(A[2] - B[2], A[0] - B[0])) : NaN;
  };
  const turnM = (r, a, b) => {
    const A = r.model[a], B = r.model[b];
    return A && B ? deg(Math.atan2(A[2] - B[2], A[0] - B[0])) : NaN;
  };
  const rowAt = (k) => (k == null ? null : rows[k] || rows.slice(Math.max(0, k - 2), k + 3).find(Boolean) || null);
  const addr = rowAt(kOf('address') ?? live[0]?.k);
  const phases = {};
  for (const ph of ['top', 'impact']) {
    const r = rowAt(kOf(ph));
    if (!r || !addr) { phases[ph] = null; continue; }
    const wrap = (x) => ((x + 540) % 360) - 180;
    phases[ph] = {
      hipTurnLidar: r2(wrap(turnL(r, 'lhip', 'rhip') - turnL(addr, 'lhip', 'rhip')), 0),
      hipTurnModel: r2(wrap(turnM(r, 'lhip', 'rhip') - turnM(addr, 'lhip', 'rhip')), 0),
      shoulderTurnLidar: r2(wrap(turnL(r, 'lsh', 'rsh') - turnL(addr, 'lsh', 'rsh')), 0),
      shoulderTurnModel: r2(wrap(turnM(r, 'lsh', 'rsh') - turnM(addr, 'lsh', 'rsh')), 0),
      hipCentreAlongCameraCm: r2((hipD(r) - hipD(addr)) * 100, 1),
    };
  }

  // ---- scale: how far away, and how tall the LiDAR makes the golfer at address
  let heightM = NaN, distM = NaN;
  if (addr) {
    distM = hipD(addr);
    const top = addr.p3.nose, la = addr.p3.lan, ra = addr.p3.ran;
    if (top && la && ra) {
      const foot = [(la[0] + ra[0]) / 2, (la[1] + ra[1]) / 2, (la[2] + ra[2]) / 2];
      heightM = Math.hypot(top[0] - foot[0], top[1] - foot[1], top[2] - foot[2]) / 0.87; // nose to ankle is about 87% of standing height
    }
  }

  return {
    take: { device: meta.device, fps, seconds: meta.seconds, orientation: o, orientationCheck: orient },
    depth: {
      frames: frames.length, withDepth: withDepth.length,
      newMapsPerSecond: span ? r2(changed / span, 1) : null,
      jointsSeenAtAddress: addr ? Object.keys(addr.lidar).length : 0,
    },
    analysedFramesWithDepth: live.length, analysedFrames: dump.t.length,
    jointsRelativeToHips: joints,
    phases,
    scale: { golferDistanceM: r2(distM, 2), heightFromLidarM: r2(heightM, 2), heightSettingM: dump.heightM ?? null },
  };
}

export function formatReport(R) {
  const L = [];
  L.push(`LiDAR take: ${R.take.device || 'unknown phone'}, ${R.take.fps} fps, ${R.take.seconds?.toFixed?.(1) ?? '?'} s, ${R.take.orientation}`);
  const oc = R.take.orientationCheck;
  if (oc.best !== R.take.orientation) L.push(`  ! the body lines up best with "${oc.best}" (${JSON.stringify(oc.score)}), not "${R.take.orientation}"`);
  L.push(`Depth: ${R.depth.withDepth}/${R.depth.frames} frames have depth, ${R.depth.newMapsPerSecond} new depth maps a second from top to impact`);
  L.push(`Analysed frames with depth: ${R.analysedFramesWithDepth}/${R.analysedFrames}`);
  L.push('Joint depth relative to the hips (LiDAR vs body model): seen = share of frames with a LiDAR reading');
  for (const [k, v] of Object.entries(R.jointsRelativeToHips)) L.push(`  ${k.padEnd(5)} seen ${v.seen}  offset ${v.biasCm} cm  spread ${v.rmsCm} cm  correlation ${v.corr}`);
  for (const [ph, v] of Object.entries(R.phases)) {
    if (!v) { L.push(`${ph}: no frame with depth`); continue; }
    L.push(`${ph}: hip turn ${v.hipTurnLidar}° LiDAR vs ${v.hipTurnModel}° model; shoulder turn ${v.shoulderTurnLidar}° vs ${v.shoulderTurnModel}°; hips moved ${v.hipCentreAlongCameraCm} cm along the camera axis`);
  }
  L.push(`Scale: golfer ${R.scale.golferDistanceM} m away, ${R.scale.heightFromLidarM} m tall by LiDAR (setting ${R.scale.heightSettingM ?? '?'} m)`);
  return L.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [dir, dumpPath, out] = process.argv.slice(2);
  if (!dir || !dumpPath) { console.error('usage: node tools/lidar/compare.mjs <take folder> <dump.json> [report.json]'); process.exit(2); }
  const { readFileSync } = await import('node:fs');
  const R = compareTake(readTake(dir), JSON.parse(readFileSync(dumpPath, 'utf8')));
  console.log(formatReport(R));
  if (out) writeFileSync(out, JSON.stringify(R, null, 2));
}
