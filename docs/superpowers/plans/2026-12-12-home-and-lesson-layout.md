# Home and lesson layout (round 14) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the home's Swing/Putt choice as H3 (one stage picture plus two pill buttons), and the lesson
page as A3 (video first, a score strip, fix rows that open in place, two columns on a computer).

**Architecture:** Markup changes in `home.js` and the analysis panel of `workspace.js`. Styles go in a "Round 14
layout" block at the end of `styles.css`, and the rules it replaces (doors, score column, fix cards, the
phone P-chip grid) are deleted. Behaviour (player, scrubbing, unlock, rescoring, the tabs) is reused as is.

**Tech Stack:** vanilla JS + esbuild, GSAP, Three.js (demo swing), Playwright for checks.

**Spec:** `docs/superpowers/specs/2026-12-12-home-and-lesson-layout-design.md`

## Global Constraints

- Every visible sentence and label keeps its wording. Allowed: dropping the "Your swing/Your stroke" label,
  renumbering "03 Then" to "02 Then", and dropping the putt drawing from home.
- The unlock, buy and upgrade actions (`sideActions()`) stay visible under the score strip, never folded.
- The reveal flight lands on the strip's dial (`reveal.js` measures `.score-strip .dial`).
- Putting lessons (phases), two-camera lessons, 3D and "All" views keep working.
- Light and dark mode both follow tokens. Reduced motion is respected.
- Not a git repo: there are no commits. The checkpoint is the build plus the checks.

## Review Focus

1. Snapshot-tier lesson: locked rows don't open, and the buy buttons show without opening the strip.
2. Putting lesson: the P strip shows the phases (5 items) on one row.
3. "All" view on a two-camera lesson: the readout pill and the Layers button don't cover the panes'
   controls.
4. A short phone (390×664): the Swing and Putt buttons stay above the tab bar, with the stage shrinking
   first.
5. A desktop at 1440×900: the sticky video column fits the window height (controls visible without
   scrolling).

---

### Task 1: The check script (fails first)

**Files:** Create `scratchpad/r14/check14.cjs` (in the session scratchpad).

- [ ] Home checks (390×844 and 1440×900, light), from a fresh page with `?nosplash` and the intro skipped:
  `.home-stage` exists and holds `.demo3d-box`; there are exactly two `button.home-go`, with aria labels
  `Analyse a swing` and `Analyse a putt`; there is no `.door`; the second button's bottom is less than the
  tab bar's top; at 1440, `.home-stage` left is ≥ the buttons' right; there are no page errors. Also at
  390×664, the buttons end above the tab bar.
- [ ] Lesson checks as one `eval` sent to the live driver (`e2e/live9.cjs` + `cmd.sh`), at 390×844:
  - the first element child of `.lesson-video` is `section.player`;
  - `.score-strip` comes before `.focus` in `.lesson-main`, and `.score-strip .dial` exists;
  - `.strip-more` is hidden, and clicking `.strip-head` shows it with the text "Where the points went" and
    "Judged as";
  - there are 3 `.fix-row`, with only row 0 `aria-expanded="true"`; clicking row 1's head opens it and
    closes row 0;
  - row 1's `.fr-watch` sets `__tl.ws.sel` to that fix's P;
  - every `.prail button` has the same `offsetTop`;
  - prev, play, next, `.timeline` and `.speed` share one row (tops within 12 px);
  - `getComputedStyle(.fix-drill).backgroundColor` is transparent;
  - the next section's tab reads "02";
  - at 1440: `.lesson-video` has `position: sticky`, and `.score-strip` left > `.lesson-video` right.
- [ ] Run the home part against today's build. Expected: FAIL (no `.home-stage`).

### Task 2: Home H3

**Files:** Modify `src/ui/home.js` (`homeScreen`), `src/ui/styles.css`.

- [ ] Replace `doors`:
  - `section.home-stage` (aria-hidden) holds `div.stage-art` with the 2D figure (`poseSVG('P1', …)`) and
    the `.demo3d-box`. The class `has3d` on the stage swaps the figure for the 3D swing, as the door did.
  - Then `div.home-go-row` with two buttons
    `button.home-go.home-go-swing|.home-go-putt[aria-label]`, each holding `span.hg-t > b.hg-word +
    span.hg-kick` and `span.hg-arrow` (arrow svg).
  - Keep the `launch` press handling and `pick(kind)`.
- [ ] Remove `puttArt()` and its run/stop. The entrance animates `.home-stage` and then the two buttons
  (the same timings as the doors). `live` goes on `.home-go-row`.
- [ ] CSS:
  - the stage is a night card with radius 30 and height `clamp(200px, 36vh, 340px)`;
  - `.demo3d-box` fills it (inset 0, centered);
  - buttons are 74 px pills: Swing gets `--primary`/`--on-primary`, Putt gets `--fill` with ink; the word
    is 22 px/600 and the kick is mono 10.5 px at 62% opacity; the arrow is a 48 px circle (white on Swing,
    ink on Putt);
  - hover lifts by 2 px and press scales to 0.98;
  - ≥900 px: `.home` becomes a 2-column grid, with greeting and buttons on the left and the stage on the
    right spanning both rows.
- [ ] Delete the `.door*`, `.doors*`, `.door-art`, `.door-go` and `.putt-art` rules, and the old
  `.demo3d-box` door positioning, keeping `.demo3d-box.intro3d`.
- [ ] Build, then run the home part of `check14.cjs`. Expected: PASS. Screenshot it at 390 and 1440, light
  and dark.

### Task 3: Player, two rows of controls

**Files:** Modify `src/ui/workspace.js` (inside `build.analysis`), `src/ui/styles.css`.

- [ ] Wrap `media` in `div.pl-stage` (position relative) and move `tLabel` into it as `span.vread`
  (bottom-left pill). The head row `div.pl-head` always exists: the view switch (when `multi`), a spacer,
  then `layersBtn` as a 40 px round icon button with the label only for screen readers (a small change from
  the spec's "corner of the video", because the 3D camera switch and "show on its own" buttons own the
  video's corners).
- [ ] `ctlBox` becomes: `div.transport` (prev, play, next, `tl`, `speedSel.speed`), then `rail`, then
  `div.pl-foot` (`.pl-hint` only), then `toggles`. Order on screen: rail above transport, so the strip
  reads first.
- [ ] Drop the "02 Your swing" section label. The player `section` gets `id="player"`.
- [ ] CSS:
  - `.prail` is a grid of `repeat(auto-fit, minmax(0, 1fr))` in a soft-fill pill, with buttons 32 px high
    showing only the short label (the name stays in `title`), current is ink, and `.at` is `--fill-2`;
  - delete the phone rule that made it 5 columns;
  - `.transport` never wraps, and the timeline's position labels are hidden on phones (ticks only);
  - `.speed` is a pill.

### Task 4: Page order and the score strip

**Files:** Modify `src/ui/workspace.js` (`build.analysis`, `scoreSide` → `scoreStrip`), `src/ui/reveal.js`
(the target selector), `src/ui/styles.css`.

- [ ] `build.analysis` makes `panel.lesson-page` = `div.lesson-video` (the player) + `div.ws.lesson-main`.
  Main holds, in order: `scoreStrip()` (when `lesson`), `focusSection()`, the body-now details, `nextCard()`
  and `aboutCard()`.
- [ ] `scoreStrip()` returns `section.score-strip` with:
  - `button.strip-head[aria-expanded=false][aria-controls]`: the dial (`--d: 64px`; the `await`/`landed`
    logic is unchanged), the score word, the meter line, the bar, the delta and a chevron;
  - `div.strip-more[hidden]`: the `.tr-key` counts, the `lostBox`, the `clubBox` and `.side-tier`;
  - `sideActions()` after the fold, in `div.strip-actions`, so it always shows.
- [ ] `reveal.js` `flyToLesson` targets `.score-strip .dial`.
- [ ] `nextCard()` tab number '03' → '02'.
- [ ] CSS:
  - the strip is a night card with radius 24;
  - the head is a flex row (dial, text, chevron that rotates when open);
  - `.strip-more` has its own padding and dividers;
  - `.strip-actions` buttons are full width;
  - delete the `.score-side` layout and its media rules that no longer apply.

### Task 5: Fix rows

**Files:** Modify `src/ui/workspace.js` (`focusSection`, `fixCard` → `fixRow`), `src/ui/styles.css`.

- [ ] `fixRow(f, i, locked, imgs)` returns `article.fix-row`. The head is `button.fr-head[aria-expanded]`
  (or a `div` when locked) holding:
  - `span.fr-still > img` (the still);
  - `span.fr-t > b.fr-title + span.fr-meas` ("{label} **{v}** · tour {lo} to {hi}"), or the lock line when
    locked;
  - a chevron.

  The body `div.fr-body[hidden]` holds `.fix-meta`, `.fix-do`, `.fix-gauge` (band only, since the head has
  the numbers), `.fix-drill` (unchanged content) or the lesson-tier lock line, then `div.fr-acts` with
  `button.btn.primary.fr-watch` ("Watch", calls `jumpTo(P)`) and `button.btn.fr-why[aria-expanded]` ("Why
  it matters", toggling `div.fr-why-text[hidden]` with the current text).
- [ ] `focusSection`: the rows go in `div.fix-rows`. `openRow(i)` opens one and closes the rest, and row 0
  starts open. The stills fill the `img` as before.
- [ ] CSS:
  - `.fix-rows` is one rounded group with a hairline;
  - rows are divided by hairlines;
  - the still is 62 px with radius 14;
  - the title is 15.5/600 and the measurement line 12.5;
  - `.fix-drill` becomes plain, with a 2 px ink left rule, no background and no border;
  - the actions are a row of pills;
  - delete the `.fix-card`, `.fix-still` card-grid rules (keep the shimmer for `.fr-still`).

### Task 6: Computer layout and the remaining sections

**Files:** Modify `src/ui/styles.css`.

- [ ] ≥1000 px:
  - `.lesson-page` is `grid-template-columns: minmax(0, 1.4fr) minmax(360px, 1fr)` with a 32 px gap;
  - `.lesson-video` is `position: sticky; top: 76px`;
  - `fitMedia`'s Hmax already uses the window height, and the player column's `max-height` is
    `calc(100dvh - 96px)`.
- [ ] Below 1000 px: one column, video first.
- [ ] Tidy `.coach-quote` (21 px) and the `.focus-title` size inside the narrower column.
- [ ] Run the whole `check14.cjs` against a fresh driver run (one camera), then `TWO=1` (two cameras).
  Expected: PASS, with no page errors.

### Task 7: Verify and ship

- [ ] `node scripts/build.mjs`; the esbuild compile check; `timeout 900 node test/engine.test.mjs | grep -E
  "FAIL|all checks passed"` gives "all checks passed".
- [ ] Screenshots: home and lesson at 390 and 1440, light and dark; a before/after board.
- [ ] Short notes in `DESIGN.md` (layout section) and `PROGRESS.md` (Round 14).
- [ ] Publish (`list_files` first), `cap sync ios` plus a file-by-file `cmp`, and rezip without clips.
