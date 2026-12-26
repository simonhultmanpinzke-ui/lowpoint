// When the club sets off from the place it lay in.
//
// Filmed from behind, a clubhead that goes straight back comes toward the phone: it hardly moves in the picture at first, sinks a little and only then
// goes up. Going by its speed the swing seemed to start where it turns up, a fifth of a second late. So it goes by place: where the head lay still, and
// when it is off that place for good.

const mean = (X, i) => X.reduce((s, p) => s + p[i], 0) / X.length, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * @param at(k) the clubhead in picture k, [across, up] in metres at the golfer; null where it was not seen, undefined where nobody looked
 * @param kEnd a picture in which the club is well on its way
 * @param fs pictures a second
 * @param o { behind: filmed from behind, grain: how much of a metre one pixel is, forward(p): how far toward the target a place is, for a club that is pressed forward first }
 * @returns { k: when it sets off, between two pictures, place: where it lay } or null where it was not seen to lie still
 */
export function leavesRest(at, kEnd, fs, { behind = false, grain = 0, forward = null } = {}) {
  const still = Math.max(behind ? 0.01 : 0.012, 1.5 * grain), away = Math.max(behind ? 0.01 : 0.02, 1.5 * grain), W = Math.max(3, Math.round(0.12 * fs)), few = Math.max(1, Math.round(0.1 * W));
  for (let k = Math.round(kEnd); k >= W; k--) {
    const X = []; let blind = 0; for (let j = k - W; j <= k; j++) { const p = at(j); if (p) X.push(p); else if (p === null) blind++; } if (X.length < 4 || blind > few) continue;
    const place = [mean(X, 0), mean(X, 1)], off = (j) => { const p = at(j); return p ? dist(p, place) : NaN; }; if (X.some((p) => dist(p, place) >= still)) continue;
    // on from there to where it has left its place for good
    let x = null, i = null, a = NaN; for (let j = Math.floor(k - W / 2); j <= kEnd && x == null; j++) { const b = off(j); if (!(b >= 0)) continue; if (a < away && b >= away) { let back = false; for (let l = j + 1; l <= Math.min(kEnd, j + W); l++) if (off(l) < away) back = true; if (!back) x = i + ((j - i) * (away - a)) / (b - a); } i = j; a = b; }
    if (x == null) return null;
    // pressed toward the target first, it starts where it turns
    if (forward) { const press = behind ? 0.01 : 0.03, o = forward(place); let far = -Infinity, turn = x; for (let j = Math.floor(x); j <= kEnd && !(off(j) > 0.6); j++) { const p = at(j); if (!p) continue; const v = forward(p) - o; if (v > far) { far = v; turn = j; } if (far > press && far - v > press) return { k: turn, place }; } }
    // it had set off a twentieth of a second before it was that far (26 real swings, against the start read by eye off the pictures)
    return { k: Math.max(0, x - (behind ? 0.045 : 0.05) * fs), place };
  }
  return null;
}
