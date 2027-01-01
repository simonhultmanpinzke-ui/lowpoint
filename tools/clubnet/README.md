# The clubhead finder

`models/club.wasm` is one file: the network's layers, the code that runs them (`net.c`, WebAssembly on 128-bit vectors, needs iOS 16.4 like the
body model) and its weights. `src/engine/clubnet.js` loads it, `src/engine/clubeye.js` looks at the club with it, `src/engine/clubhead.js` makes one swing of what it says.

    ./build.sh <net>        # <net>.json and <net>.bin, as train.py writes them -> models/club.wasm

## How it learnt

From films of computer-made golfers, whose club is known exactly. No clip of a real golfer was used to teach it; real clips only to judge it.
The code is in `train/`; the golfer it films is not in this repository (project files: `lowpoint/test-golfer`, unpacked into `scratchpad/human`).

1. `many.sh lay 0 560 4` films golfers in layers: the golfer without the club, the club as the golfer hides it, the shadow (`layers_entry.js`, `film.cjs`).
2. `compose.py lay d2 4 2` puts them into scenes made of photographs, films those with a made-up phone (shake, blur, noise, sharpening, video compression) and
   cuts out what the network will see. It wants photographs in `../bg`: the TensorFlow flowers set and a few thousand of Open Images (both CC BY; none is shipped).
3. `train.py n1 9000 d2` teaches it (Keras, half a second a step on four cores), testing on one film in 25 that it did not learn from. `net.py` is the network and
   writes it out for the app.

The one in the app is `n1` after 4,500 steps: 20,160 pictures from 560 films. On films it had not seen: a slow head within 5 cm in 92 of 100, a fast one in 85.

`models/club2.wasm` is a second one of the same make, asked only where the first is unsure (`clubeye.js`, `see`): `n1` taught on for 6,000 steps with more golfers, whose clubs are let go
later, and two in three pictures taken from just before the ball to just past it (`BALL=1 python compose.py ...`). Alone it is no better than the first; where the two agree they are more often right.

What counts is the real clips: `bench/track/LOOP.md`, rows 70 and on.

## The arm reader

`models/arms.wasm` is a second network of the same make (`train/train_arm.py`), for `src/engine/armeye.js`. The body model reads the whole golfer off one small picture and
puts elbows and wrists up to a hand's width off. This one looks at the square from the hips to the hands, 0.95 of the golfer's height wide, and says where shoulders, elbows,
wrists, hips and the end of the grip are, the lead ones and the trail ones. Every golfer it learnt from plays right-handed: a left-hander is shown to it in a mirror.

    PER=30 python compose_arm.py lay,lay2,lay3 arm1 4 1     # 691 films -> 20,730 close-ups, some in other clothes and skin
    TEST=1000 python train_arm.py a1 5000 arm1              # half an hour on four cores
    ./build.sh a1 ../../models/arms.wasm

On films it had not seen: 2.5 cm off in the middle, over 6 cm in 15 of 100. On real golfers it is about as far off as the body model's dots, but elsewhere: the two together
are what is drawn (row 98 of `bench/track/LOOP.md`).

Both miss in a way that goes with the pose, face on and from behind: `src/engine/armlean.js` takes that out, fitted by `train/fit_lean.py` to the swings marked by hand
(`bench/track/marks/arms.json`: clip, frame, `cmWide` the picture's width in centimetres of the golfer, each joint as a share of the picture's width and height).

## The third opinion on the arms

`models/joints.wasm` is MoveNet Thunder (Google, Apache License 2.0), for `src/engine/joints.js`. It is not trained here: `train/movenet.mjs` writes the TensorFlow.js files out in the way the
app's own nets are, and `net.c` learnt the two things it needed for it (a step in the small filters, and the limit at 6).

    DW=16 MIN=200000 node train/movenet.mjs movenet-thunder.json joints 8     # from the npm package @vladmandic/human-models
    ./build.sh joints ../../models/joints.wasm

It is shown the arms from nearer by, at every second picture, and has a say only in the arms that are drawn; `train/fit_lean3.py` fitted its own line in `armlean.js`.
