// Where the club cannot be told, it is not drawn.
//
// In an ordinary film the club is a blur for a picture or two on its way down, and from behind it goes in front of the golfer, or is hidden. The finder then still names a place, without being sure
// of it, and that place is more often wrong than right (1 January, 3,316 pictures whose clubs are marked by hand or known from slow motion: with the limits below 96 heads drawn 5 cm or more off became
// 33, and 36 right ones are left out as well). A club drawn up an arm or to the ball in such a picture is worse than none.
import { toFrame } from './steady.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// SURE: how sure the finder is of a head to be believed on its own, LED: and of one at the end of a shaft it saw as well. Between two believed looks (GAP seconds apart at most) one is believed when it lies
// where the head goes by (BESIDE, in the golfer's height) and is named at all (LEAST), or when the head hardly moved (STILL). One that rests where the believed looks around it have it (REST seconds away at
// most), as at address, is believed too
const SURE = 0.7, LED = 0.5, SHAFT = 0.5, GAP = 0.15, BESIDE = 0.04, STILL = 0.04, LEAST = 0.2, REST = 1, TOLD = 0.05;

/** What the finder said in each picture, in short, kept until the club is drawn: null, or { skip } where it did not look, or { cand: [[x, y, p]], rays: [[ux, uy, p]] } */
export const whatItSaid = (E) => E.map((e) => (!e ? null : e.eye ? { cand: e.cand.filter((c) => c.p >= TOLD).map((c) => [c.x, c.y, c.p]), rays: (e.rays || []).filter((r) => r.p >= SHAFT).map((r) => [...r.u, r.p]) } : { skip: true }));

/**
 * Marks the pictures in which the club cannot be told where it is drawn (club[k].lost): they are left out of the drawing. One that is out of the picture stays: its shaft shows which way it is.
 * @param tr { club, clubDisp, cam, W, H }, said: whatItSaid, S: the golfer's height in the picture, fs: pictures a real second  @returns how many
 */
export function markLost(tr, said, S, fs) {
  const { club, clubDisp: D, W, H } = tr, n = club.length, at = (k) => D?.[k]?.head || club[k].head, ok = new Array(n).fill(false), looks = [], named = new Float32Array(n); let m = 0;
  for (let k = 0; k < n; k++) {
    const e = said[k], c = club[k]; if (!c || !e || e.skip || !Number.isFinite(at(k)[0])) continue;
    const p = at(k), h = D?.[k]?.hands || c.hands || c.grip, l = dist(p, h) || 1, led = e.rays.some(([x, y]) => (x * (p[0] - h[0]) + y * (p[1] - h[1])) / l > 0.985); looks.push(k);
    for (const [x, y, v] of e.cand) if (v > named[k] && dist([x, y], p) < 0.025 * S) named[k] = v;
    ok[k] = named[k] >= SURE || (led && named[k] >= LED);
  }
  if (!looks.length) return 0;
  const told = ok.slice();
  for (let i = 0; i < looks.length; i++) {
    const k = looks[i]; if (ok[k]) continue; let a = i - 1, b = i + 1; while (a >= 0 && !ok[looks[a]]) a--; while (b < looks.length && !ok[looks[b]]) b++;
    const A = looks[a] ?? -1, B = looks[b] ?? -1, same = (j) => j < 0 || (Math.abs(j - k) <= REST * fs && dist(at(j), at(k)) < STILL * S);
    if ((A >= 0 || B >= 0) && same(A) && same(B)) { told[k] = true; continue; }
    if (A < 0 || B < 0 || (B - A) / fs > GAP) continue; const p = at(A), q = at(B), u = (k - A) / (B - A);
    told[k] = dist(p, q) < STILL * S || (named[k] >= LEAST && dist([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], at(k)) < BESIDE * S);
  }
  // (a picture that was not looked at, between two in which it was told)
  for (let i = 0; i + 1 < looks.length; i++) if (told[looks[i]] && told[looks[i + 1]]) told.fill(true, looks[i] + 1, looks[i + 1]);
  for (let k = 0; k < n; k++) {
    if (!club[k]) continue; const [x, y] = toFrame(tr.cam?.[k], ...at(k)), r = Math.min(8, 0.02 * W);
    if (!told[k] && x >= r && y >= r && x <= W - r && y <= H - r) { club[k].lost = true; m++; } else delete club[k].lost;
  }
  return m;
}
