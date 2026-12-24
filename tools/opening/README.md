# The opening film

`assets/open/open-p.mp4` (upright) and `open-l.mp4` (sideways) are rendered here with Blender's Cycles on the CPU
(Python 3.13 with `bpy` 5.3, `numpy`, `scipy`, `scikit-image`, `pillow`). Everything in them is made by these files; nothing is downloaded.
`src/ui/openfilm.js` plays the films and draws the dots, numbers, ball flight and name on top, live, from `open-p.json` / `open-l.json`.

- `swing.py`: the swing. A 7-iron, built from where tour players' bodies are at P1 to P10 (`src/data/reference.js`) and joined by smooth
  curves. `state(t)` gives every joint, the club and all turns. `python swing.py` prints each position; `sk.py` draws it flat, front and behind;
  `clear.py` says how close the club comes to the body.
- `golfer.py`: the cartoon golfer, shaped from distance fields (`sdf.py`). Clothes and arms are made anew for every picture, so nothing creases or
  tears; head, shoes, collar and club are solid. `look.py` photographs one moment, `clip.py` films the whole swing in one plain take.
- `course.py`: grass, hills, trees, clouds, flag, sky, ball.
- `film.py`: the shots (camera, lens, how fast the swing runs). `final.sh` renders both films, about an hour each on four cores; a frame already
  there is skipped. Then `encode.sh FP open-p`, `pack.py FP 648 1404 app/open-p.json`, `stills.py FP p app`, and copy `app/` to `assets/open/`.

The golfer is nobody in particular: keep it that way (no real player's face, name, logo or outfit).
