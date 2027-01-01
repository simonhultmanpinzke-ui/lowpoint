// The golfer's arms, looked at up close.
//
// The body model reads the whole golfer off one small picture: a dot is often a hand's width off the elbow or the wrist, and with one arm behind the other it
// takes one for the other. Here a second network, of the same make as the clubhead finder (clubnet.js) and taught on the same made-up golfers, looks at the square from
// the hips to the hands in each frame and says where shoulders, elbows and wrists are, the lead ones and the trail ones. What the two say together is one way through the swing.
import { LEAN, leanOf, poseOf } from './armlean.js';
import { sides } from './geometry.js';
import { lambdaFor, whittaker } from './smooth.js';

/** what the network knows, in the order of its maps */
export const PLACES = ['leadSh', 'trailSh', 'leadEl', 'trailEl', 'leadWr', 'trailWr', 'leadHip', 'trailHip', 'butt'];

/** where to look: half way from the shoulders to the hands */
const middleOf = (f) => [0, 1].map((c) => (f[11][c] + f[12][c] + f[15][c] + f[16][c]) / 4);

/**
 * Looks at the arms in every frame (in slow motion as often as the arms need it).
 * @param eye clubeye.js: the pictures kept, net: the arm reader, lm: the body's points per frame or null, hand: 'right' or 'left', fs: frames a real second
 * @returns per frame null or { [place]: [{ x, y, p }, ...] the likeliest places first }, in pixels of the body's picture
 */
export async function lookAtArms(eye, net, lm, { hand = 'right', fs = 60, S = eye.S, onProgress = null, signal = null, pause = null } = {}) {
  const n = eye.G.length, out = new Array(n).fill(null), every = Math.max(1, Math.round(fs / 60)), flip = hand === 'left'; let last = null, done = 0;
  for (let k = 0; k < n; k++) {
    const f = lm[k]; if (!f) continue; const c = middleOf(f); if (!c.every(Number.isFinite)) continue;
    // sixty looks a second while the arms go slowly, the downswing gets them all
    const w = [0, 1].map((i) => (f[15][i] + f[16][i]) / 2); if (every > 1 && k % every && last && Math.hypot(w[0] - last.w[0], w[1] - last.w[1]) / S < 0.012 * Math.min(every, k - last.k + 1)) continue;
    last = { w, k }; out[k] = eye.seeArms(net, k, c, fs, S, flip);
    if (++done % 4 === 0) { onProgress?.((k + 1) / n); if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); if (pause) await pause(); }
  }
  return out;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), JOINTS = ['leadSh', 'trailSh', 'leadEl', 'trailEl', 'leadWr', 'trailWr'];
/**
 * How the two are put together, in golfer's heights. lean: how far each puts a joint from where one sees it, by view and pose (armlean.js). mix: how much of the close look where the two mean the same place; same: how far apart that is; dot, dim: what the dot costs beside a sure
 * sighting, and one the body model is not sure of; free: how fast a joint goes at most (a second); fc: how quickly it may change its way, quick: how far beside
 * that way the sightings have to lie before it may three times as quickly (from, over). three: what the close look, the dot and the third look (joints.js) each count for where there are three
 */
export const ARMS = {
  lean: LEAN,
  mix: [0.3, 0.3, 0.4, 0.4, 0.5, 0.5], same: 0.05, dot: 0.7, dim: 1.5, free: [2.2, 2.2, 4.5, 4.5, 7, 7], shake: 0.012, fc: [7, 7, 11, 11, 14, 14], quick: [0.012, 0.012], three: [0.5, 0.35, 0.5],
};

/**
 * One way through the swing for each shoulder, elbow and wrist, from what was seen up close and the body model's dots.
 * In each frame a joint is at one of the places the close look found likely, or where the dot is; the cheapest way through is the one it goes, and it is evened out by how sure
 * each place was.
 * @param lm per frame the body's points (all there); A from lookAtArms, S: the golfer's height in pixels, third: from lookAtJoints, where there is one
 * @returns per frame { [landmark]: [x, y, how sure (0 to 1)] }, or null when the arms were not looked at
 */
export function armsTogether(lm, A, { fs, S, view = 'fo', hand = 'right', third = null, T = ARMS } = {}) {
  const n = lm.length, sd = sides(hand), dt = 1 / fs, sx = hand === 'left' ? -S : S; if (!(S > 0) || !A?.some(Boolean)) return null;
  const out = Array.from({ length: n }, () => ({})), L = T.lean?.[view], pose = L && lm.map((f) => poseOf(f, sd, S, hand === 'left' ? -1 : 1, L)), at = (B, i, k, p) => { if (!L) return [p[0], p[1]]; const d = leanOf(L[B][i], pose[k]); return [p[0] + d[0] * sx, p[1] + d[1] * S]; };
  JOINTS.forEach((name, i) => {
    const j = sd[name], place = PLACES.indexOf(name), mix = T.mix[i], Q = [], K = [];
    for (let k = 0; k < n; k++) {
      const P = A[k]?.[place]; if (!P) continue; const d = at('dots', i, k, lm[k][j]), v = Math.max(0, Math.min(1, lm[k][j][3] ?? 0)), c = [];
      if (third?.[k]) {
        // three who may outvote one another: a place counts for what each says of it, and lies between those who mean it
        const t3 = third[k][i], say = [...P.map((s) => ({ p: at('seen', i, k, [s.x, s.y]), w: T.three[0] * s.p, by: 0 })), { p: d, w: T.three[1] * v, by: 1 }, { p: at('third', i, k, t3), w: T.three[2] * t3[2], by: 2 }];
        for (const a of say) {
          let x = 0, y = 0, sum = 0; for (let by = 0; by < 3; by++) { let w = 0, p = null; for (const b of say) { if (b.by !== by || (by === a.by && b !== a)) continue; const g = b === a ? b.w : b.w / (1 + (dist(a.p, b.p) / S / T.same) ** 4); if (g > w) { w = g; p = b.p; } } if (p) { x += w * p[0]; y += w * p[1]; sum += w; } }
          if (sum) c.push({ p: [x / sum, y / sum], q: Math.min(1, sum), cost: -Math.log(Math.min(1, sum) + 0.02) });
        }
        if (c.length) { Q.push(c); K.push(k); } continue;
      }
      for (const s of P) {
        // (a place both name is likelier than what either says of it, and lies between the two)
        const p = at('seen', i, k, [s.x, s.y]), near = 1 / (1 + (dist(p, d) / S / T.same) ** 4), w = (1 - mix) * near;
        c.push({ p: [p[0] + w * (d[0] - p[0]), p[1] + w * (d[1] - p[1])], q: s.p, cost: -Math.log(Math.min(1, s.p * (0.5 + 0.5 * near * v) + 0.02)) });
      }
      c.push({ p: d, q: 0.12 * v, cost: T.dot + T.dim * (1 - v) }); Q.push(c); K.push(k);
    }
    if (Q.length < 3) return;
    // the cheapest way through
    let cost = Q[0].map((c) => c.cost); const back = [null];
    for (let q = 1; q < Q.length; q++) {
      const free = T.free[i] * (K[q] - K[q - 1]) * dt + T.shake, B = [];
      cost = Q[q].map((c, a) => { let best = Infinity; Q[q - 1].forEach((o, b) => { const g = dist(c.p, o.p) / S, s = Math.max(0, g - free) / 0.03, v = cost[b] + Math.min(8, s * s) + (0.45 * g) / (free + 0.02); if (v < best) { best = v; B[a] = b; } }); return best + c.cost; }); back.push(B);
    }
    let a = cost.indexOf(Math.min(...cost)); const X = new Float64Array(n), Y = new Float64Array(n), W = new Float64Array(n);
    for (let q = Q.length - 1; q >= 0; q--) { const c = Q[q][a]; X[K[q]] = c.p[0]; Y[K[q]] = c.p[1]; W[K[q]] = Math.max(0.02, c.q); if (q) a = back[q][a]; }
    // evened out, and what lies far off the way is let go of
    const even = (fc) => { const lam = lambdaFor(fs, fc), one = (V, w) => whittaker(V, w, lam); let w = W, x = one(X, w), y = one(Y, w); for (let r = 0; r < 2; r++) { w = W.map((v, k) => (v ? v / (1 + (Math.hypot(X[k] - x[k], Y[k] - y[k]) / S / 0.02) ** 2) : 0)); x = one(X, w); y = one(Y, w); } return [x, y]; };
    // where the sightings all lie beside that line, and along one that may turn quicker, the arm was quicker (a film that runs faster there, a stroke of few pictures): that one then
    const [x, y] = even(T.fc[i]), [qx, qy] = even(T.fc[i] * 3), off = (x, y, k) => Math.hypot(X[k] - x[k], Y[k] - y[k]) / S, wide = lambdaFor(fs, T.fc[i] / 2), gain = whittaker(W.map((v, k) => (v ? Math.min(0.06, off(x, y, k)) - Math.min(0.06, off(qx, qy, k)) : 0)), W, wide);
    for (let k = 0; k < n; k++) { const u = Math.max(0, Math.min(1, (gain[k] - T.quick[0]) / T.quick[1])); x[k] += u * (qx[k] - x[k]); y[k] += u * (qy[k] - y[k]); }
    const near = Math.round(0.02 * fs); for (let k = 0; k < n; k++) { let sure = 0; for (let o = k - near; o <= k + near; o++) if (W[o] > sure) sure = W[o]; out[k][j] = [x[k], y[k], sure]; }
  });
  return out;
}

/**
 * Where the hands are by the close look alone: between the wrists where both were seen on the one grip, else at the one that was seen better.
 * @param o as for armsTogether
 * @returns per frame [x, y, how sure] or null, or null when the arms were not looked at
 */
export function handsSeen(lm, A, o) {
  if (!lm.some(Boolean)) return null; let l = lm.find(Boolean); const J = armsTogether(lm.map((f) => (l = f || l)), A, o), sd = sides(o.hand || 'right'); if (!J) return null;
  return J.map((f, k) => {
    if (!lm[k]) return null; const a = f[sd.leadWr], b = f[sd.trailWr]; if (!a || !b) return null; const w = a[2] >= b[2] ? a : b;
    return dist(a, b) < 0.13 * o.S ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, w[2]] : [w[0], w[1], 0.6 * w[2]];
  });
}
