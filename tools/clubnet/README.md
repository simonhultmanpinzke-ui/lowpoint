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

What counts is the real clips: `bench/track/LOOP.md`, rows 70 and on.
