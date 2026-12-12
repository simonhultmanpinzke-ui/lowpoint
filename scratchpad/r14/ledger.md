# SDD ledger — plan: /home/user/tourline/docs/superpowers/plans/2026-12-12-home-and-lesson-layout.md
Setup: Ruling: not a git repo — ledger in the session scratchpad, file backups in r14/bak instead of commits — cost if wrong: no per-task diff history (backups cover a full revert).
Pre-flight: Task 4 consumes Task 3's player (`section.player#player`) and Task 5's rows sit in Task 4's `.lesson-main`; reveal.js target selector changes with Task 4's `.score-strip .dial` — consistent.
Task 1: complete (check14.cjs written; home part RED as expected: no .home-stage, 2 .door, no buttons)
Task 2: complete (home H3; check14 home: PASS at 390x844, 390x664, 1440x900, dark; no page errors). Ruling: short phones (≤720 tall) tighten the greeting as well as the stage — the stage alone could not keep both buttons above the tab bar at 664 — cost if wrong: a slightly smaller greeting on short phones.

## Handoff (2026-12-12): Round 14 stopped here, moved to the project thread

Done and checked:
- Home H3: `check14.cjs home` PASS (390x844, 390x664, 1440x900, dark). The desktop golfer has headroom
  (`.home-stage .demo3d-box { inset: 9% 4% 3%; }`).
- Lesson A3 code in `src/ui/workspace.js` (lesson-page / lesson-video / lesson-main, score strip, fix rows,
  two-row player) and the round 14 CSS block at the end of `src/ui/styles.css`. Old `.score-side`,
  `.fix-still`, `.still-*`, `.fix-why`, `.fix-card.is-locked` and old player phone rules removed;
  `.fix-card.no-still` kept for the saved-lesson view in `home.js`.
- Page error fixed: `s` (SVG helper) now imported from `dom.js` in `workspace.js`.
- One-camera run of `e2e/live9.cjs`: lesson opens with no page errors; desktop two columns and phone
  video-first both render. Engine tests: all checks passed. `DESIGN.md` updated for the new layout.

Not done yet:
- Single-camera player: the head row holds only the Layers icon. Planned fix: when `!multi`, append
  `layersBtn` to `drawers[0].box` as a glass round button (top right of the video), drop `plHead`, and use
  `plHead?.offsetHeight` in `controlsH`.
- Phone timeline ticks sit low under the track: move `.mk` up (about `top: 22px`, `::before { top: 0;
  height: 5px; }`) inside the `max-width: 640px` block.
- The sample swing scores 94 with no fixes, so fix rows are untested on screen. Re-judge it as another club
  (`#ws-club` change) or use `CLUB=` in live9 to get fixes, then run `check14.cjs lesson-phone` /
  `lesson-desk` through `e2e/cmd.sh` (`{"vw":390,"vh":844}` then `{"eval": ...}`).
- `TWO=1` two-camera run, reveal dial landing on `.score-strip .dial`, light/dark screenshots, a Round 14
  entry in `PROGRESS.md`, `cap sync ios` + `cmp`, publish (live artifact still `1797044497-d94f`), zip.

Notes: helpers expect the test clip at `scratchpad/testdata/golfdb_test.mp4` (git-ignored, never commit).
Some older e2e scripts and the boards' image paths still point at the old session's `/tmp` scratchpad.
