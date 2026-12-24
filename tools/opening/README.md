# The opening film

`assets/open/open-p.mp4` (upright) and `open-l.mp4` (sideways) are rendered here with Blender's Cycles (the `bpy` 5.3 Python package, CPU).
`src/ui/openfilm.js` plays them and draws the dots, numbers, ball flight and name on top, live, from `open-p.json` / `open-l.json`.

1. `tour.js` and `tourshape.js` carry the captured swing (CMU, `assets/demo-swing.json`) to tour positions and a 3 : 1 tempo; `export.cjs` writes it out as
   bones and club at 240 a second (`swing.json`). `golfer.js` and `pose.js` are the test renderer's poser.
2. `hero.py` dresses and moves the golfer, `world.py` builds the course, `film.py` holds the six shots (camera, lens, light, how fast the swing runs)
   and renders: `python film.py p 648 1404 14 FP 0 264 1`. A frame already there is skipped.
3. `post.py FP GP` grades the frames, ffmpeg joins them with a key frame at every cut, `pack.py` writes the joint positions.

Paths to the assets are at the top of `mh.py`, `build.mjs` and `export.cjs`. The assets are not in the repository:
the body, clothes, shoes, hair and skins are MakeHuman's (CC0; from `anny` on PyPI and `ara3d-data` on npm). The course, cap, ball, club and
clothing colours are made here. The golfer is nobody in particular: keep it that way (no real player's face, name, logo or outfit).
