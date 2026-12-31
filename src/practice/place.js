// What the live picture says while the camera runs in practice mode, from the body model's points alone (33 of them, 0..1 across the picture): is the phone
// where it should be, is a slow rehearsal in the right place, has the golfer put a hand up. Only sums, no page and no camera.
const mid = (f, a, b, w, h) => [((f[a][0] + f[b][0]) / 2) * w, ((f[a][1] + f[b][1]) / 2) * h], vis = (f, i) => f[i][3] ?? 1, gap = (f, a, b, w) => Math.abs(f[a][0] - f[b][0]) * w;

/**
 * Does the phone stand right? Which side it looks from is told by how wide shoulders, hips and feet lie against the upper body: from the front they add up to
 * more than 1.3 upper bodies, from behind the hands to less than 1 (199 real clips, one of them wrong).
 * @param o { view, w, h: the picture in pixels } @returns { ok, why: null | 'nobody' | 'feet' | 'head' | 'near' | 'far' | 'side' | 'turn', from }
 */
export function stand(f, { view, w, h }) {
  if (!f || [11, 12, 23, 24].some((i) => vis(f, i) < 0.3)) return { ok: false, why: 'nobody', from: null };
  const sh = mid(f, 11, 12, w, h), hp = mid(f, 23, 24, w, h), T = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]) || 1, wide = (gap(f, 11, 12, w) + gap(f, 23, 24, w) + gap(f, 27, 28, w)) / T, from = wide >= 1.25 ? 'fo' : wide <= 1.05 ? 'dtl' : 'between';
  const feet = Math.max(f[27][1], f[28][1], f[31][1], f[32][1]), nose = f[0][1], tall = feet - nose, no = (why) => ({ ok: false, why, from, tall });
  if (tall > 0.78 || (feet > 0.985 && nose < 0.15)) return no('near');
  // (from behind the hands one foot hides the other)
  if (feet > 0.985 || Math.max(vis(f, 27), vis(f, 28)) < 0.2) return no('feet');
  // above the head there has to be room for the club
  if (nose < 0.13) return no('head');
  if (tall < 0.27) return no('far');
  if (from !== view) return no(from === 'between' ? 'turn' : 'side');
  return { ok: true, why: null, from, tall };
}
export const FIX_IT = {
  nobody: () => ['Step into the picture', 'Stand where you hit from.'],
  near: () => ['Move the phone back', 'Your whole body and the club have to fit.'],
  feet: () => ['I can’t see your feet', 'Tilt the phone down a little, or move it back.'],
  head: () => ['More room above you', 'Tilt the phone up a little, or move it back.'],
  far: () => ['Bring the phone closer', 'You are small in the picture.'],
  side: (view) => (view === 'dtl' ? ['Move behind your hands', 'The phone looks at you from the front. It should look along your hands to the target.'] : ['Move to the front', 'The phone looks from behind your hands. It should look at your chest.']),
  turn: (view) => (view === 'dtl' ? ['A little further round', 'Get the phone right behind your hands, in line with the target.'] : ['A little further round', 'Get the phone straight in front of your chest.']),
};

/** A hand held high with the other one down: 'right', 'left' or null. In a finish both hands are up, so a swing never answers for the golfer. */
export function raised(f) {
  if (!f || [0, 11, 12, 15, 16, 23, 24].some((i) => vis(f, i) < 0.3)) return null;
  const sh = (f[11][1] + f[12][1]) / 2, T = (f[23][1] + f[24][1]) / 2 - sh, top = f[0][1] - 0.12 * T, low = sh + 0.35 * T, L = f[15][1], R = f[16][1]; if (!(T > 0.03)) return null;
  return R < top && L > low ? 'right' : L < top && R > low ? 'left' : null;
}

const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
/**
 * A slow rehearsal, listened to as it happens: how far the hips or the head have gone from where they were at address, in inches.
 * spec: { of: 'hipX' | 'headX' | 'headY', to: 'ball' | 'target' | 'up', lo, hi, when: 'back' to listen on the way back only }
 * feed(t, f) → { at: 'wait' | 'set' | 'move', v, dev: 0 in place, 1 a full range past it, ended: { good, worst } when a rehearsal is over }
 */
export function createFeel({ spec, left = false, heightM = 1.78, w, h }) {
  const track = (f) => { const hp = mid(f, 23, 24, w, h), hd = mid(f, 7, 8, w, h), hn = mid(f, 15, 16, w, h), sh = mid(f, 11, 12, w, h), an = mid(f, 27, 28, w, h); return { hp, hd, hn, sh, an, S: Math.hypot(sh[0] - hp[0], sh[1] - hp[1]), leg: Math.hypot(hp[0] - an[0], hp[1] - an[1]), lead: f[left ? 12 : 11][0] - f[left ? 11 : 12][0] }; };
  let seen = [], base = null, turnAt = null, top = Infinity, worst = 0, still = 0, state = 'wait', smooth = null;
  const reset = () => { base = null; turnAt = null; top = Infinity; worst = 0; still = 0; state = 'wait'; smooth = null; };
  const span = Math.max(0.6, (Math.min(spec.hi, 6) - Math.max(spec.lo, -6)) / 2);
  return {
    get state() { return state; },
    feed(t, f) {
      if (!f || [11, 12, 23, 24].some((i) => vis(f, i) < 0.3)) return { at: state, v: null, dev: 0 };
      const q = { t, ...track(f) }; seen.push(q); while (seen.length && seen[0].t < t - 0.7) seen.shift();
      const low = q.hn[1] > q.hp[1] - 0.12 * q.S, back = seen.find((p) => p.t >= t - 0.35) || q, pace = Math.hypot(q.hn[0] - back.hn[0], q.hn[1] - back.hn[1]) / q.S / Math.max(0.05, t - back.t);
      if (!base || state === 'wait') {
        // address: hands low and still for half a second
        if (low && pace < 0.25 && seen.length > 2 && t - seen[0].t > 0.45) {
          const m = (k, i) => median(seen.map((p) => p[k][i])), leg = median(seen.map((p) => p.leg)), hx = m('hn', 0) - m('hp', 0), lead = median(seen.map((p) => p.lead));
          // from the hip joints to the ankles is 0.47 of a body's height, knees a little bent
          base = { hp: [m('hp', 0), m('hp', 1)], hd: [m('hd', 0), m('hd', 1)], hn: [m('hn', 0), m('hn', 1)], k: (0.47 * heightM * 39.37) / leg, ball: Math.sign(hx) || 1, target: Math.sign(lead) || 1 }; state = 'set'; worst = 0; top = Infinity; turnAt = null; smooth = null;
        }
        return { at: state, v: base ? 0 : null, dev: 0 };
      }
      const raw = spec.of === 'headY' ? (base.hd[1] - q.hd[1]) * base.k : ((spec.of === 'hipX' ? q.hp[0] - base.hp[0] : q.hd[0] - base.hd[0]) * base.k) * (spec.to === 'ball' ? base.ball : base.target), v = (smooth = smooth == null ? raw : smooth + (raw - smooth) * 0.5);
      const up = (base.hn[1] - q.hn[1]) / q.S, out = { at: state, v, dev: 0 };
      if (state === 'set') { if (up > 0.35) { state = out.at = 'move'; top = q.hn[1]; } else if (Math.abs(v) > 7 || Math.abs(q.hp[0] - base.hp[0]) * base.k > 9) { reset(); return { at: 'wait', v: null, dev: 0 }; } }
      if (state === 'move') {
        if (q.hn[1] < top) { top = q.hn[1]; } else if (turnAt == null && q.hn[1] > top + 0.25 * q.S) turnAt = t;
        const on = spec.when !== 'back' || turnAt == null, over = v > spec.hi ? v - spec.hi : v < spec.lo ? spec.lo - v : 0; if (on) { worst = Math.max(worst, over); out.dev = Math.min(1, over / span); } out.quiet = !on;
        // down again, or stopped in the finish: that was one
        still = pace < 0.2 ? still + 1 : 0;
        if ((turnAt != null && low) || (still > 5 && t - seen[0].t > 0.5 && up > 0.35 && turnAt != null)) { const e = { good: worst <= 0.15 * span, worst }; reset(); return { at: 'wait', v, dev: 0, ended: e }; }
        if (Math.abs(q.hp[0] - base.hp[0]) * base.k > 24) { reset(); return { at: 'wait', v: null, dev: 0 }; } // walked off
      }
      return out;
    },
    reset,
  };
}
