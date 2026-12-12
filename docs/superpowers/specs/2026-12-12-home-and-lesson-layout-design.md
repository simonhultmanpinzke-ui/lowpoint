# Home and lesson layout (round 14): design

## Why

Round 13 changed fonts, colours and corners but kept every box and button where it was. The owner finds the
home's two Swing/Putt cards unattractive and the swing analysis (lesson) page a mess. This round changes
layout, not wording. The direction was picked from mockups: **H3** for home and **A3** for the lesson page.

## Goals

- Home: Swing and Putt read as two clear buttons under one strong picture.
- Lesson page: calm, short and video-led. One player with two rows of controls, a one-line score, and fixes
  as rows that open in place.
- Every visible sentence and label keeps its wording (dropping a label or renumbering a section is fine).

## Non-goals

- No change to the Numbers, Briefing or Plan tabs, the import flow, Plans, the story or the engine.
- No new features and no new copy.

## Anti-goals (a failure even if it works)

- Hiding the buy and upgrade buttons of the free-snapshot and lesson tiers behind a fold.
- Breaking the score reveal (the dial that flies in after the unlock and lands on the page).
- Breaking putting lessons, two-camera lessons, the 3D view or the side-by-side view.
- A lesson page that still shows boxes inside boxes.

## Approaches considered

Home: H1 side-by-side tiles, H2 Swing as a big card with Putt as a row, **H3 one picture then two buttons
(picked)**. Lesson: A1 one clean scroll in today's order, A2 fixes in a swipe deck, **A3 video first (picked)**.
The mockups are in the round 14 boards.

## Home (H3)

- Under the greeting: one night "stage" card holding the live 3D demo swing, with the drawn figure as the
  fallback without WebGL and a still frame under reduced motion. The card has no text.
- Under it, two full-width pill buttons:
  - **Swing**: primary (ink), with "Face on + down the line" under the word and a round arrow.
  - **Putt**: secondary (soft fill), with "Stroke, face, path" and a round arrow.
  - Both keep their aria labels ("Analyse a swing", "Analyse a putt") and the press-and-launch animation.
- The recent-lessons row stays under the buttons.
- The putt drawing leaves home: H3 has one picture.
- Wide screens: greeting and buttons in the left column, the stage in the right column.
- Dark mode: the stage stays night, and the buttons follow the primary and fill tokens.

## Lesson page (A3)

Phone order, top to bottom:

1. The tabs (Lesson / Numbers / Briefing / Plan, then +), unchanged.
2. **The player**:
   - The view switch (Face on / Down line / 3D / All) sits above the video.
   - The video, with the Layers button as a round icon in its top-right corner and the time readout
     ("P4 · −217 ms") as a pill in its bottom-left corner.
   - Then **one P strip**: P1–P10 in a single segmented row for a swing, or the phases (Address, Top,
     Impact, Finish, Stroke) for a putt. The current one is filled ink, and it marks where you are as you
     scrub.
   - Then **one control row**: previous frame, play, next frame, the slider with a tick per position, and
     speed as a pill.
   - The layer toggles open under the controls. The hint "Drag across the video to scrub…" stays as small
     text under the controls.
   - The "3D needs both angles" note stays under the player.
   - The "Your swing / Your stroke" section label is dropped, because the video opens the page.
3. **The score strip**: a night strip with a small dial, the score word, "N of M measurements at tour
   level" and the three-colour bar, plus the re-check delta when there is one.
   - Tapping it opens the rest in place: the three counts, Where the points went, Judged as (the club
     picker) and the tier badge.
   - The unlock, buy and upgrade actions stay visible under the strip, never folded.
   - The reveal's dial lands on the strip's dial.
4. **01 Your focus**: the heading and subline as today, then the fixes as rows in one rounded group.
   - A row shows the golfer's still, the fix title and the measurement line ("Head sway **1.9 in** · tour
     −3.0 in to 0.0 in").
   - The first row is open, and opening another closes it (one open at a time).
   - An open row shows the effort tag and area, the Fix line, the tour gauge, then the drill (first
     sentence, "More on this drill", Feel) as plain text with a rule, not a box.
   - Under that are two buttons: **Watch**, which moves the player to the fix's position and scrolls the
     video into view, and **Why it matters**, which opens its text in place.
   - Locked rows (snapshot tier) show the lock line ("Fix 2 is in your lesson") and don't open. A lesson
     tier without drills shows "The fix and a drill come with your lesson" in the open row.
5. The coach's note, then the ball-flight card when there is launch data.
6. **Your body at this frame**: one folded row on a phone, open on a computer as today.
7. **02 Then: What's next** (renumbered from 03), then About this analysis.

Computer (wide) layout: two columns.
- Left (about 58%): the player, sticky at the top, so the video stays in view while you read the fixes.
- Right: the score strip with its actions, Your focus, the coach's note, the body numbers, What's next and
  About.

## Checks

- Engine tests pass, and the bundle compiles.
- Screenshots of home, and of a one-camera and a two-camera lesson, at phone (390) and computer (1440)
  widths, in light and dark, with no page errors.
- The score reveal lands on the strip.
- Fix rows open and close, Watch moves the player, and the P strip and controls work.
- If the debug state allows it, also check a snapshot-tier lesson (locked rows, buy buttons visible).
- Publish, sync iOS, then rezip without clips.

## Left to the builder

Exact spacing, the rows' open and close animation, and the stage card's height on very short phones.
