# Makes intro_fo.js: the intro's splash with a hook that renders any frame of the demo swing on demand,
# for genfo.cjs (the synthetic face-on clip). Run from the repo root, then bundle:
#   python3 scratchpad/r20/mkfo.py && npx esbuild scratchpad/r20/fo_entry.js --bundle --format=esm --outfile=dist/fo.js
#   and write dist/fo.html (a page with <div id=root> that loads fo.js; see genfo.cjs)
src = open('src/ui/intro.js').read()
src = src.replace("from './", "from '../../src/ui/").replace("from '../", "from '../../src/")
old = "    gsap.ticker.add(render);\n    if (reduced()) {"
assert old in src
src = src.replace(old, "    window.__sp = { S, render, frameAt, view, get D() { return D; }, cv }; return;\n    if (reduced()) {", 1)
open('scratchpad/r20/intro_fo.js', 'w').write(src)
