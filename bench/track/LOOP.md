# Tracking improvement loop

Simon (2026-12-17): "create a loop where you prompt yourself and keep improving the body and club tracking."
Rounds run back to back (Simon, 2026-12-17: "Don't have breaks between rounds"). At the end of each round,
schedule the next one a minute later with send_later, so Simon's messages can still come in between rounds.
A scheduled task every two hours is the fallback that restarts the chain if it ever breaks.

## One round

1. `git pull` on `claude/yardage-book-build`, then `node bench/track/run.mjs`. The table is the starting point.
   Compare it with the last line of `history.jsonl`.
2. Pick one target: the worst number that matters to a golfer looking at the screen. That means the club path
   (`club.path`, `club.pathP90`), the clubhead (`club.head`, `club.headDown`), the wrists (`body.wristsDown`),
   then the rest. Look at it before changing anything:
   `node bench/track/peek.mjs <scenario> scratchpad/bench/peek.png P3,P4,P5,P6` draws the truth (green, white
   dots) against the tracking (orange club, pink dots, yellow path).
3. Make one change in `src/engine` that fixes a cause you can name and that would hold on a real clip.
   Never tune to the scoreboard's own constants (its backdrop, its camera, its seeds, the CMU swing).
4. Keep the change only if all of these hold:
   - the target improves by at least 5%;
   - no total in the table gets worse by more than 3% (0.3 cm for numbers under 10 cm), and `club.seen`
     does not drop by more than 0.02;
   - `node test/engine.test.mjs`, `test/shoulders.test.mjs`, `test/clubpath.test.mjs` and
     `test/swingdetect.test.mjs` pass;
   - every few rounds, and always when the club solver changed: build, then
     `scratchpad/r20/sweep.cjs` (the app screens) and a real clip through the app
     (`scratchpad/r37/dtl_club.cjs ../testdata/golfdb_test.mp4 out.json`) without errors and without a
     visibly worse path.
   Otherwise revert it and note what was tried in the round log below, so it is not tried again.
5. Kept: commit (one commit per round), `node bench/track/run.mjs --save --label "round N: what"`, commit the
   history line, push, sync iOS. Add a line to the log below.
6. Tell Simon in the thread only when a change was kept: one or two lines, the number before and after in
   plain words. Rounds with nothing kept update the checklist only.

## Stop

After 12 rounds, or after 3 rounds in a row with nothing kept, pause the scheduled task and tell Simon what
changed overall and what is still weak. Simon can stop it at any time.

Simon, 2026-12-18 00:33Z: "Keep looping the club and body motion improvements like you were doing earlier until
you run out of the 5 hour usage". From round 17 the rounds go on until the usage limit stops them: no stop after
empty rounds (pick a different target instead), no scheduled fallback task.
Simon, 2026-12-18 00:45Z: "Keep looping yourself until morning." (Stockholm morning, about 07:00 local / 06:00Z.)

## Scoreboard limits (say so when reporting)

- One motion-capture swing, drawn as simple shapes on a plain backdrop. It catches the tracker's logic
  errors and the body model's known mistakes, not every real-world look.
- The body model's mistakes are played in by `bodysim.mjs`, from what real clips showed; MediaPipe itself is
  not run (that needs the browser and real video).
- Real clips are the check that matters: ask Simon for raw face-on and down-the-line clips (without the
  overlay). Hand-label the GolfDB clip's clubhead at its key frames as a real-footage target (backlog).

## Backlog (ideas, not promises)

- Face on, the tracker locks onto a long straight scene line near the top (the net edge in the scoreboard).
- Down the line, the top: the shaft points at the camera and the solver draws it long and upright.
- The follow-through (`headThrough`): after impact the path wanders.
- Wrists in the downswing lag the hands (body model smoothing); the shaft could pull them forward.
- Arm swaps down the line around impact are not all caught.
- Hand-label GolfDB clubhead positions at P1-P10 as real ground truth.

## Round log

| Round | Date | Target | Change | Before → after | Kept |
|---|---|---|---|---|---|
| 0 | 2026-12-17 | | Scoreboard built; baseline saved | | |
| 1 | 2026-12-17 | `body.wristsDown` | `repairArms`: a shoulder-line snap must drop more than half the line's full width below the frames either side; the old test (half the widest within 0.2 s) took every down-the-line impact for a glitch and rebuilt the arms straight through the downswing | wrists in the downswing 28.4 → 18.6 cm, body 3.34 → 3.02, clubhead 38.5 → 36.1, path 40.5 → 37.5; GolfDB real clip: wrists and head through impact visibly nearer the real hands and head | yes |
| 2 | 2026-12-17 | `fo.club.head` | `buildClub` face on: the plane-tilt length model (37°) drew a level club 1.2× its address length; the tilt is now fitted per clip to the shaft's measured run in clearly seen frames (65th percentile of misfits, 37° when fewer than 8 frames). The scoreboard fits 0° every time: at 4 m the clubhead's nearness at address cancels the plane | face-on clubhead 27.3 → 15.8 cm, face-on path 47.6 → 37.0, all clubhead 36.1 → 30.3; app face-on clip unchanged (too few clear frames, falls back), sweep 23/23 | yes |
| 3 | 2026-12-17 | `club.headDown` | Tried: (a) down the line, carry the shaft's shrinking length into the unseen top (V-fill of `lnS`): `dtl.club.head` 44.8 → 42.8, under the 5% bar; (b) a flip gap after the top turns the shaft late (s², split at the hands' highest point): scoreboard downswing head 47.1 → 41.3, but on the GolfDB clip the club was drawn still pointing up while the real one had already come down (frames 99-102). The mocap swing releases late, the GolfDB golfer earlier: one timing does not fit both | reverted | no |
| 4 | 2026-12-17 | `body.wristsDown` | `repairArms`: a short bone counted as a glitch when it snapped back by 0.3 of its length in one frame at any frame rate; down the line at 30 fps the lead forearm swinging through the line of sight really does that, so the downswing arms were rebuilt from the wrong frames. The snap now scales with the time between frames (0.3 at 60 fps, up to 0.69 at 26 fps and below) | wrists in the downswing 18.6 → 13.7 cm, body 3.02 → 2.80, clubhead 30.3 → 28.7, downswing clubhead 47.1 → 42.4, path 32.1 → 30.2; GolfDB real clip unchanged frame for frame; sweep run | yes |
| 5 | 2026-12-17 | `body.shoulders` (face on) | `placeShouldersFO`: the shoulders also cross after impact, as the chest turns past 90° to the finish, and with the arms hung on the labels and the line read level nothing caught it, so the dots sat a shoulder width off on the wrong sides all through the finish. Same sign as at the top: the line narrows after impact and opens again on the same side before the finish; the labels are crossed from the narrowest point until the golfer unwinds back across (or the clip ends). A line that goes through to the other side, or a turn that never passes 90°, is left alone (new short-turn test) | shoulders 4.9 → 3.6 cm, face-on body 3.7 → 3.3, body 2.80 → 2.58; finish dots 0.50-0.79 → 0.26-0.28 shoulder widths in the tests (the rest is the line read level) | yes |
| 6 | 2026-12-17 | `fo.club.head` | `buildClub` face on: the length model was the plane's tilt alone, so pointing straight up in the backswing the club was drawn as long as at address, while the real one looks a fifth shorter: its head end is farther from the lens pointing up the plane and nearer pointing down at the ball. `faceOnLength` gains that perspective (`near`, a share of the hands' distance), fitted per clip with the tilt by the 65th-percentile (pinball) loss; frames more than 25° from address feed the fit (the old pick dropped the straight-up frames, which are what show it) | face-on clubhead 15.6 → 11.0 cm, face-on path 37.0 → 33.0, all clubhead 28.7 → 26.4, path 30.2 → 28.2; fitted `near` 0.06-0.11 on every swing; both app face-on clips unchanged (too few clear frames, fall back); sweep 23/23 | yes |
| 7 | 2026-12-17 | `body.shoulders` (face on, 30 fps) | `placeShouldersFO`: at 30 fps the chest passes 90° after impact in about two frames, and the five-frame median of the line's width hid the narrowing, so round 5's finish cross was never caught at 30 fps. The median is three frames below 45 fps (five at 60 fps and up, as before; nine at 120 fps blunted the top in the tests). New tests at 30 fps. Not yet caught: at 30 fps the top's cross back on the way down is a single narrow frame | shoulders 3.6 → 3.1 cm, body 2.58 → 2.50, face-on body 3.3 → 3.1; finish dots at 30 fps 0.69 → 0.28 shoulder widths in the tests | yes |
| 8 | 2026-12-17 | `body.elbows` | Tried: where the face-on labels are swapped, re-hang an arm whose elbow lies on the straight line from its wrist to its label's old point, turning it about the wrist to the new point. Elbows 4.0 → 3.6 cm, all in the finish; but on the motion capture's own finish the folded lead arm really does lie on that line (the lead forearm points at the trail shoulder), so true elbows were moved 0.09 shoulder widths. At the top, where Simon's clip showed the arms hung wrong, the two points are too close together, seen from the wrist, for it to matter. The gain rests on the scoreboard's guess that the model hangs the arms wrong in the finish too | reverted | no |
| 9 | 2026-12-17 | `body.shouldersShown` (new: the shoulders as drawn, with the face-on display tilt) | `placeShouldersFO`: the line was tilted for the picture only around the top; after impact the trail shoulder works down and under and stays lower into the finish, and once crossed the model reads the line level there too. The same cautious tilt (0.6 of the width the turn took out) after impact, in full to P9, easing to half by the finish; square at impact it wants none, and a line the model already tilts enough is left. Measurements keep the model's heights | shoulders as drawn 2.80 → 1.66 cm (scoreboard metric added this round; the measured ones unchanged); finish dots as drawn 0.26-0.28 → 0.06-0.13 shoulder widths in the tests; sweep 23/23 | yes |
| 10 | 2026-12-17 | face-on club length where the fit has too few frames (the intro figure's face-on clip, `scratchpad/r20/fo60` with its truth) | `buildClub` face on: with fewer than 8 clear frames away from address the length fell back to the plane alone (37°, no distance), which drew the club a fifth too long at the top on that clip. The fallback is now 10° and 0.04, the pair that fits both cameras' true lengths (scoreboard 3.1-3.4%, the intro clip 3.4% of the club on average; the old pair 11-17%) | intro clip backswing clubhead 0.130 → 0.080 club lengths; its drawn path unchanged (the same frames are seen); scoreboard unchanged (it always has enough frames to fit); sweep 23/23 | yes |
| 11 | 2026-12-17 | `club.path` (face on) | `clubSeenPath`: face on, a shaft found at conf 0.3 and up counts as seen (0.45 down the line, as before). Seen side on, its whole length gives the direction even when the downswing's blur thins it; since rounds 6 and 10 those frames put the clubhead as near as the clear ones (scoreboard: median 12 px, p90 23, as for 0.45 and up; intro clip: 2.8% of the club). Down the line the 0.3-0.45 frames are 16-60 px off, so that view keeps 0.45. A lone faint frame is still not trusted | path 28.2 → 25.8 cm, path p90 71 → 60, seen 0.58 → 0.64, face-on path 33.0 → 28.3; down the line unchanged; sweep 23/23 | yes |
| 12 | 2026-12-17 | `club.path` (face on, through impact) | Tried: the ball as a known point of the drawn path at impact (the head is at the ball then, where it was marked at address), so the straight line from the top to the finish no longer runs over the golfer's head but down to the ball and up. Path 25.8 → 24.3, but path p90 60 → 66: at 30 fps the head moves about 300 px a frame through impact and the impact frame is only known to the nearest frame, so the point lands a frame early or late; and it bends Simon's rule (only tracked points). Worth asking Simon whether he wants the path through the ball | reverted | no |
| 13 | 2026-12-17 | `club.path` (timing along the straight lines) | Tried: across a gap, move the head along the straight line as far as (a) the hands have come along their own path, (b) the solved club has turned, instead of evenly in time. Both worse: path 25.8 → 27.4 (hands) and 30.7 (turning); the head does not keep pace with either (the hands lead it into the downswing, and the solved angle in unseen frames is a guess). Evenly in time stays | reverted | no |
| 14 | 2026-12-17 | `body.wristsDown` | Tried: a looser snap in `repairArms` (0.35 or 0.4 of the bone at 60 fps instead of 0.3, scaled as before): down the line at 30 fps the real lead forearm passes the line of sight and goes 6 → 30 px (0.63 of its length) in one frame, which the 0.6 bar at 30 fps took for a glitch and rebuilt three downswing frames 30-40 px off. Downswing wrists 13.7 → 13.3, body 2.50 → 2.45: under the 5% bar | reverted | no |
| 15 | 2026-12-17 | `body.wristsDown` | Tried: in `repairArms`, rebuild a stretch with a cubic that carries each joint's speed from the sound frames either side, instead of easing it to a stop at both ends (smoothstep), which held the hands back through the downswing. Downswing wrists 13.7 → 12.7, wrists 5.7 → 5.6, the top's hands nearer too; but on one down-the-line swing the hands moved a few pixels at the top and two frames of the club there dropped from 0.5 to 0.4, so the path ran straight from halfway back to the downswing (that swing's path 22.8 → 42.7; all path 25.8 → 27.4). Worth another look with a club detector less sensitive to the hands | reverted | no |
| 16 | 2026-12-17 | `club.path` (through impact), Simon's choice | Round 12's ball point, now that Simon chose it: an untracked impact frame is drawn at the ball (the head as marked at address) and the straight lines run down to it and up again. Kept on his decision, not on the bar: path p90 rose 60 → 66, and by shape (`scratchpad/bench/shape.mjs`) the line from the top down to the ball cuts inside the real arc face on (drawn-to-truth 3.9 → 6.8 cm) | path 25.8 → 24.3 cm, face-on path 28.3 → 25.3, p90 60 → 66; down the line unchanged; tests, build, sweep 23/23 | yes (Simon) |

| 17 | 2026-12-18 | `dtl.club.head` (after impact) | `buildClub` down the line: in a stretch after impact where the shaft was not seen, the club held its last length and angle (or turned at full length), so all through the finish it was drawn 0.7 of its length pointing at the sky while the real one swings through the line of sight and hangs down behind the back. Where the shaft was seen shrinking fast going in (or growing fast coming out), the unseen frames now carry on the way the head was going relative to the hands, as a vector from the grip slowing over 0.15 s, from both ends and blended; so the club passes through the hands. The edge speed comes from a straight line through the runs measured in the seen frames (the smoothed length lags a fast change). Only frames the shaft was not seen in change; the drawn path does not | down-the-line clubhead 41.7 → 32.2 cm, all clubhead 26.4 → 21.6, through impact 76-94 → 35-66 cm; grip 7.61 → 7.67; GolfDB real clip unchanged frame for frame (its after-impact gaps are flips already, the rule does not fire); tests, build, sweep 23/23 | yes |
| 18 | 2026-12-18 | `club.path` (face on, after impact) | `CLUB_SEEN_FO` 0.3 → 0.25: face on after impact the club sweeps fast and blurs, its frames read 0.25-0.3 while the solved shaft is within a few degrees of the real one, so the drawn follow-through was a straight line from the ball to the finish through the air. Those frames put the clubhead as near as the 0.3-0.45 ones (scoreboard median 9% / p90 16% of the club against 8% / 15%; intro clip 5%). Below 0.25 both sources show 11-12% median and up to 12° out, so the bar stops there (`scratchpad/r17/confbins.mjs`, `introbins.mjs`) | path 24.3 → 21.2 cm, path p90 66 → 50, face-on path 25.3 → 19.1, seen 0.650 → 0.667; intro clip drawn path 0.640 → 0.628 club lengths; tests, build, sweep 23/23 | yes |
| 19 | 2026-12-18 | `club.headDown` (down the line) | `buildClub` down the line: across a flip that ends at impact, the head ran through the hands evenly in time, so a long gap (at 30 fps from the top) put it through at the top and drew the club pointing down at the ball all through the downswing. Coming down the shaft passes the line of sight when level along the target line (P6), about 0.05 s before impact; the head keeps the same straight line in the picture but reaches the hands then. Unlike round 3(b) (late by a fixed curve from the top), this is anchored to impact: the motion capture crosses 0.05 s before impact at 30 and 60 fps, the GolfDB swing between 0.05 and 0.04 s (frames 98-99 of 104) | downswing clubhead 38.9 → 28.8 cm, down-the-line clubhead 32.2 → 28.9, all clubhead 21.6 → 20.0, worst downswing (dtl-30-1) 104 → 49; GolfDB clip: the drawn head now on the real one at frames 99-102 (was at the hands or short), but two frames early at 97-98 (`scratchpad/r17/golfdb_down_zoom.png`); tests, build, sweep 23/23 | yes |
Stopped after round 15 (four rounds in a row with nothing kept). What the scoreboard still shows: the face-on downswing club is a blur the detector cannot read (the drawn path crosses straight from the top to the finish), down the line the club over the top, and the wrists lagging the hands at 30 fps. All three want real clips to go further.
