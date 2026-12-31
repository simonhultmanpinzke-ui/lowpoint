# Lowpoint design: "Forge", softened (round 29)

**Round 29.** Simon found Forge too loud and the fonts generic. Same slabs and layouts, toned down: warmer, lighter
colours (ember `#EF6B3E`, violet `#6460D8`, butter `#F3EBB2`, canvas `#ECEAE4`), sentence case, and four faces:
Bricolage Grotesque (titles, big numbers, a touch narrow), Fraunces italic with its soft and wonky axes (the
word set apart, the wordmark's "point", No score yet, coach quotes), Instrument Sans (words), Martian Mono
(labels, narrowed). Where the text below says Anton, upper case or DM fonts, these win.

**Dark and light (31 December 2026).** Dark is how the app comes; You > Look (and Home > pencil > Customize) turns it
light, or lets it follow the phone. The tokens are in `src/ui/theme.css`; `src/ui/theme.js` sets `data-theme` on the page,
and `index.html` does the same before the first picture. Rules: words use `--ink`, never a fixed dark; `--data` is violet
for words and lines (lighter in the dark), `--violet` is the slab under white words (the same in both); what is printed on
ember or butter stays dark in both; the camera, the studio, the waiting screen and the intro look the same in both.

**Home is the golfer's (31 December 2026).** Made after the iPhone's own Home Screen, from Simon's recording. A grid of four
columns (`src/store/homelayout.js`: only sums, tested), drawn and moved by `homegrid.js`; the pencil menu, sizes, gallery,
Customize and wallpapers in `homeedit.js`; one builder for each widget in `widgets.js`. Hold a thing for its menu, hold on
and move to change Home; it wiggles (0.27 s, 1.4 degrees for an icon), the others make room under the finger, the corner
pulls another size, the minus asks first. A new widget needs an entry in `KINDS`, a builder in `MAKE`, and must fill every
size it names. The glass is only for what lies over Home while it is changed; cards stay flat.

**Thesis.** Bold, colourful and flat, like a sports poster. A warm grey canvas with limestone slabs on it;
three loud colours used as whole surfaces, not as trim; one heavy condensed face for every title, name and
number. Round 27 (December 2026) replaced "The studio" (white gallery, Inter and Instrument Serif italic,
hairline cards) because Simon found it messy and generic. Direction taken from Caldera on Refero Styles
("forge fire on warm limestone"), with the halftone and the colour-block screens from the same family of sites.

**What it is not.** Not a website. No long marketing scroll, no pricing grid on the home screen, no footer
wordmark. App screens fit the phone; the intro is a sequence of full-screen scenes you tap through. No drop
shadows, no hairline boxes, no gradients on cards, no italic.

**Signature.** Colour slabs. The three home buttons are an ember slab (Swing), a violet halftone slab (Putt)
and a sulfur slab (Self analysis), each a big round-cornered card with an Anton word. Every intro scene is one
colour from edge to edge. The black-and-white round arrows on the home buttons stay black and white (Simon).

## Colour
- Canvas `--bg #E4E3DE` (warm grey), `--bg-2 #D8D7D1`. Slabs `--surface #F7F6F2` (limestone),
  `--surface-2 #EEEDE8` for a box inside a slab. Ink `#0B0A0B`, ink-2 `#4A4843` (7:1), ink-3 `#84827B` for
  decoration and large text only.
- **Ember** `--accent #FC5000`: the one action on a screen (primary buttons are ember with ink words), the
  Swing button, the tab bar's plus, meters, the score arc, the tracer. As small text use `--accent-ink #B13800`.
- **Plasma violet** `--data #524AE9`: what is measured (scores, values, the word set apart in a title), and
  everything Pro (the Pro plan card, Pro tags, locked panels). A violet slab carries white halftone dots
  (`.halftone`, 7 px grid, fading across the card).
- **Sulfur** `--sulfur #F5F28E`: tags and badges, notes that are a voice rather than a measurement (the
  coach's note, tips, the free-lesson note), the Self analysis button, the empty library.
- Ink slabs: the tab bar (a floating ink pill), the "later" card, the 3D studio and media (night, in both
  themes).
- Data colours unchanged and kept apart from the UI: lead `#257de0`, trail `#ee7fac`, plane `#6a4ce2`, hand
  `#0aac23`, clubhead `--data-gold #FFD23F` (video and 3D).

## Type (all SIL Open Font License, bundled in `dist/fonts/`)
- **Anton** (one weight, 400): titles, names, big numbers, the wordmark. Always upper case, tracking
  +0.006em, line-height 0.88–0.98. A word set apart in a title is violet, never italic (Anton has no italic).
- **DM Sans** (variable): sentences at 500, buttons and chips at 600, small headings (h3) at 700.
- **DM Mono** (400, 500): small labels and eyebrows, upper case with 0.12em tracking ("CAMERA 1", "SWING
  SCORE", "LEVEL 1 OF 7"), the timer on the drawing screen.
- Wordmark: LOW in ink and POINT in ember, both Anton, same size.

## Graphic devices
- **Pills**: buttons, switches, chips, tags, the tab bar. A button's shape is `::before` (a variant sets
  `--b-bg`, `--b-line`, `--b-fg`, never `background`). Primary is ember with ink words; Pro (`.gold`) is
  violet with white words; the rest are 1.5 px ink outlines. Small chips are filled (`--fill-2`), never
  outlined; the picked one is ink.
- **Slabs**: 28 px corners (`--radius`), no border, no shadow. A box inside a slab is a step darker and 20 px.
  Folds (`details.disclose`) are slabs you open. Rows inside a slab are split by a hairline.
- **Section pill**: a soft grey pill with the number on an ink disc, then the label ("01 The clips"), then
  an Anton heading.
- **Halftone**: white dots on violet that thin out across the card (Putt, the Pro plan, locked panels, the
  violet intro scenes).
- **Empty states**: a slab with an Anton line ("NOTHING HERE YET") and one ember button.
- Stencil score: before your first swing the score reads NO SCORE YET in outlined Anton.
- Score ring (`ring` in `ui/sheet.js`): a violet Anton number inside ticks and an ember arc.
- Pencil notes from the yardage book: hand-drawn circle strokes and an ember Anton note.
- Stick-figure golfer (lead blue, trail pink) from `ui/poses.js`: the intro only.
- Drawn golfer (`ui/golfer.js`) on the Swing button, Self analysis and the empty Library: flat shapes of a swing written by hand, key by key (`tools/golfer/swing.js`; `make.mjs` writes `ui/golfershapes.js`), played in slow motion, slowest through the strike; no real player.
- Home's swing score: the big number with the line and its glow filling the space beside it. Simon tried it as a small row and went back to this, slightly smaller with a tall number (18.4dvh, squeezed to 92% width) and what changed on the label's row. The greeting over it is two rows, the name on its own; a long name makes it smaller (`fitGreeting`).

## Motion
- GSAP timelines. Entrances 0.5–0.9 s, `expo.out`; pops `back.out(2)`; tracer draws `power2.inOut`.
- Every intro scene choreographs: art first, then the title, then the voice line, then the detail.
- A new screen rises 16 px out of a 6 px blur over 0.7 s (`--expo`).
- Reduced motion: no travel, no drawing, no blur; elements fade in place, the tracer appears complete.
- Small responses, everywhere and the same: a press goes down in 80 ms (scale 0.96) and springs back;
  hovers lift 2–4 px, only on pointers that hover. The tab bar and the switches keep a pill that slides to
  what you picked. A home button's round arrow nudges forward under the pointer; a tapped button gives a
  little before the next screen. Haptics: a selection tick for tabs, a light tap on forward actions,
  success only for real wins. No confetti on routine taps, no counters that tick for nothing.

## Screens
Layout and behaviour below still hold. Where a line names an old colour or face (floodlit night cards,
Inter, the serif italic, tracer red as the only accent), the Forge rules above win.

- **Opening** (every launch, about 7 s, tap to skip): a broadcast-style replay in three beats. (1) A raised tee box, mown in stripes along the line of play, with a pair of squat navy tee markers topped in yellow and a few sanded divots; behind the ropes a gallery stands on a grass bank and terraces above it (generic spectators, no branding), painted soft-focus and hazed into a clear afternoon light under a blue sky so the golfer stays sharp; a tree line, film grain, a REPLAY chip and the P position name at the top. The golfer (red shirt, black trousers, a black golf cap with a structured crown, panel seams, a button and a curved peak with a green underside, white glove and shoes, no logos) casts a soft shadow on the tee and swings back slow and even (the clubhead and hands travel their path on a sine-shaped speed curve over 1.75 s); during the takeaway tracking dots pop onto 15 joints (lead blue, trail pink). (2) At the top the replay drops to 1/12 speed (SLOW MOTION in tracer red) and the lens zooms toward the chest; a tracer-red scan line sweeps down the body, clothed below it and skeleton above it, while the picture falls away to night. A dashed tracer line marks where the pelvis centre was at address, and five measurements come up beside the body with leader lines to the joints they read, under "AT THE TOP · P4", counting up to their values: chest turn, pelvis turn, pelvis sway, X-factor (shown as chest minus pelvis so the numbers add up), lead arm–shaft angle. They are read from the frame at P4 with the app's own definitions (reshape.js measure) and sit in the tour ranges of reference.js. (3) Before impact the playback rate climbs steadily back to near real speed, the lens pulls out, the measurements give way to a CLUB SPEED readout that counts up to the speed at impact and holds it (mph), the ball leaves, a tracer LOW POINT marker drops where the clubhead bottoms out, and from P8 the swing eases off into the finish while the camera turns about 55 degrees round the dots over a ground grid. The golfer fades and *Low* and *point* rise in the middle of the screen, then "Your swing, read frame by frame." The motion is real motion capture (CMU, credited in demo3d.js and in Credits), re-shaped for the opening only (reshape.js: no hip sway, knees that turn with the hips, the lead knee forward and the trail knee back, wider hands, a fuller wrap); the scene around it is drawn. Reduced motion: the name fades in on night.
- **Intro** (first launch): six tap-through scenes, story progress bars, Skip; the last scene asks your name
  and hand. Replay from the Me sheet.
- **Home**: date in mono with the live dot, a greeting by time of day with your name ("Up late, Simon?",
  the name in the serif italic), one floodlit night stage with the 3D golfer swinging (the drawn golfer without
  WebGL, a still frame under reduced motion; no text on it), then two full-width pill buttons: Swing (ink,
  "Face on + down the line") and Putt (soft fill, "Stroke, face, path"), each with a round arrow. Then one
  quiet line for today (plan day, re-check, streak) and recent lessons as small score chips. On a computer
  the greeting and the buttons take the left column and the stage the right.
- **Tab bar**: a glass pill floating over a fade at the bottom edge. Pages end above it. Home, Lessons, Me:
  glyph and label side by side; the selected one sits on an ink pill that slides from the tab you left.
- **Me sheet**: name, hand, height, sound, Plans and restore, Terms, Privacy, replay intro, delete history.
- **Import**: IMPORT *your swing*, one line on what each angle gives, then two sections. "01 The clips":
  one card per camera ("Camera 1", the angle as a title, the camera diagram, where to stand, an ink
  Choose a video pill; a clip that is in shows its first frame and "Camera 1 · ready"). "02 You and the
  club": hand, height, club and "Recorded at", which defaults to Detect from the swing (the slow-motion
  rate is read off the downswing); 240 fps, 120 fps and Normal speed override it, and the
  speed menu under Put the club right adds 480 fps. Back and Analyse end the page (Continue for a putt); on a phone they ride in a frosted band docked to
  the bottom.
- **Lessons tab**: the level as a title with its meter and ladder, then three sections on the page:
  "01 Progress" (score over time), "02 Earned" (badges: earned ones are floodlit night tiles with a glowing
  tracer icon, the rest outlined cards), "03 Saved" (your lessons as rows, the score on an ink disc).
- **From clip to lesson**: a full swing is never marked by hand. Choose the clip, Analyse, and the swing, the ball, the club
  and the clip's speed are found in the pictures; the golfer sees the clip being read from the first second.
- **Put the club right** (More, under the swing; one camera at a time): only for a swing where the club was found wrong. A line
  saying which camera ("Camera 1 of 2 · Face on"), the title, then the dots where the club was found: slide to
  address, the white dot on the top of the grip, the orange dot on the hosel. Then the frame, the address
  slider, and Back / Analyse again straight under it; the lesson stays the one it was, measured anew. A putt is
  still marked before the analysis, on the same screen ("Mark the putter"). Clip speed and file details fold away below
  ("Clip speed and details"). On a phone that is one column; on a wide screen the steps and the button sit beside the frame.
  The frame is sized from the column's width, never its own: the column is `minmax(0, 1fr)`, so a tall
  clip opens inside a phone on the first try.
- **Club on the video**: a thin white shaft from the hands with a yellow head dot, fading where the shaft was
  not seen. Down the line, where the shaft points at the camera, it shrinks into the hands and grows out the
  other side (as the video shows it), never swept round at full length. At the top, a club across the line
  shows as a short shaft lying back toward the shoulders, and is drawn that way, head on the clubhead. The
  shaft always runs through the hands as drawn: it never pulls the hand dots off the gloves. Its length on
  screen follows the video as fast as the video shows it changing (in slow motion, the shaft swinging from
  end on to side on after impact within a tenth of a second), so the head dot stays on the clubhead.
- **Analysing**: the putt progress bar while tracking, then "Building your lesson": seven steps, each real
  work with what it found (frames, club, 3D, positions, checks, focus, stills), about ten seconds in all.
- **Unlock** (the score moment, loud): night screen, only the dial and a small mono label. It charges,
  locks in with the strike, a shock ring and sparks, holds, then flies into the lesson. Tap to skip.
- **Lesson** (quiet, working view), video first. The player opens the page: the view switch and a round
  Layers button above the video, the time readout as a pill on the video, then one P strip (P1–P10 in a
  single segmented row, or the putt's phases; the one you picked is ink, the one you are in is raised),
  then one control row (frame back, play, frame on, the slider with a tick per position, speed as a pill).
  Under it the score strip: a night line with a small dial, the word for it, "13 of 15 measurements at
  tour level" and the meter; a tap opens the counts, "Where the points went", "Judged as [club]" and the
  tier in place. What unlocks more stays in view under the strip, never folded. Then "Your focus": the
  title and one to three fix rows in one rounded group: still, title and the measurement against the tour.
  The first row is open; opening another closes it. An open row has the effort and area, the fix, the tour
  band, the drill as plain text on a rule, then Watch (moves the player there) and Why it matters. On a
  computer the player has the left column and stays in view while the lesson scrolls on the right. Then
  "Your body at this frame"
  (the live values that follow the player; open on a wide screen, folded on a phone; values this video
  cannot measure are named once in a line below instead of shown as dashes). The lesson ends on "What's
  next": numbered steps (practise, with the plan button; film again, with the re-check date; what the next
  lesson picks up, with the saved areas), then "About this analysis" folded.
- **Sections**: Lesson, Numbers, Briefing, Plan: four short names that fit a phone, with "New analysis" as
  a plus button beside them on a phone. Numbers holds every measurement, one way at a time: By position
  (P1 to P10, each value against the tour range), Full table, Motion charts.
- **Briefing**: the written briefing first. "Behind the briefing" follows with three folded parts: the
  numbers behind your fixes, what was spotted for the next lesson, what this video could not confirm.
- **Plan**: each drill written out once (A, B, C on an ink disc, with its feel), then Week 1 and
  Week 2, each with one line on what the week is for. A day reads "Drill A · 3 sets of 10, slow", with
  the fix it is for in one muted line under it, and a round tick box; today is outlined in ink. A saved
  lesson shows its fixes (drills labelled A, B, C), the coach's note and the two weeks, without listing
  the drills twice.
- **Body values** (under the player): a hairline grid in balanced rows, never one value alone on the
  last row.
- **Player** (one card): a switch on top picks what fills the stage: each camera, the 3D model, or all
  side by side (remembered). The stage is sized so the video and its controls fit the window together;
  the slider, frame steps, speed and the P chips sit right under the video, the P chip you are in is
  shaded as you scrub, and the layers fold behind one button. Drag across a video to scrub; in side by
  side, tap a video (or its expand button) to show it on its own. A hidden camera draws nothing.
  The card's column is the card's width (`minmax(0, 1fr)`), so turning a phone or narrowing a window
  refits the stage instead of holding the card open. On a phone the ten P chips sit in two rows of five,
  the slider's labels show only where they are 26 px apart, and a 3D panel under 300 px wide drops its
  legend so the camera switch stays readable.
- **Measurement rows** (positions tab): name, value and status, then the tour-range bar; on a phone the
  bar takes its own full-width line under the name and value.

## Coaching rules
- A lesson coaches one to three fixes, never everything seen. Budget of three: a swing change costs two,
  a quick fix (set-up or a single feel) one. The rest are counted and saved for the next lesson.
- The 3D model only shows when both face on and down the line were filmed.

## Sound
Synthesised with Web Audio, quiet by default, one toggle: tap, strike, reveal chime, cup drop, level-up,
unlock shimmer. Never the only carrier of meaning.

## Money
Free: unlimited quick checks (score, the biggest fault and one drill). Pro is the only paid tier: 79 kr a
month or 499 kr a year (7-day free trial on yearly). First lesson free. Plans live in a sheet, never on the
home screen.

### Launch monitors
A launch monitor sends each ball straight into the app (`src/ui/monitor.js`). Four are read by our own code: Garmin R10 and Square Omni over Bluetooth, FlightScope Mevo+ and Open Launch Nova over Wi-Fi.

- `src/monitors/<brand>.js`: bytes in, one kind of shot out (`shot.js`: metres a second, degrees, right is plus). No screen, no phone: tested in Node against each brand's own bytes.
- `session.js`: finding it, asking which one when several are near, coming back when it is lost, remembering it. `src/store/monitor.js` holds the one the app uses.
- `ios/App/App/MonitorLinkPlugin.swift` and `src/native/link.js`: the line itself. It carries bytes and knows nothing of what they mean.
- `flight.js`: the carry and the line of the ball, where the launch monitor doesn't say. Always marked `~`: worked out, not measured. It never goes into the analysis.
- `pretend.js`: a made-up R10 that speaks the real bytes, for the preview, the tests and Apple's reviewers. Its shots say so.
- While filming, every ball goes to the swing it was hit with (`pairUp`), and is kept with the clip.
- Never read: what a brand locks or sells separately (TrackMan, Foresight, Full Swing, Rapsodo, FlightScope's Pro Package).

### Numbers on Home
Any number of an analysis can stand on Home (`src/ui/measure.js`, kept by `src/store/measures.js`). The line only joins swings that can be compared: the same club where the club decides the number, the same cameras where they work it out from the body's shape. A value the video is unsure of says "An estimate" and gets no verdict. Lessons that are not opened keep their numbers to themselves.
