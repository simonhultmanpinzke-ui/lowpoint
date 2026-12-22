// Films the sample swing: the captured swing (assets/demo-swing.json) by a computer-made golfer, from both sides at the same moment, 240 frames a second.
//   node scratchpad/human/build.mjs; (cd scratchpad/human/filmsite && python3 -m http.server 8777 &); node tools/sample/film.cjs <fo|dtl> <out dir>
// Writes <out dir>/<view>/clip.mp4 and truth.json (where every joint and the club really were).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const { execFileSync } = require('child_process');
const LOOK = { W: 1080, H: 1080, fps: 240, shutter: 0.0011, still: 0.25, tidy: true, neat: true, hold: true, up: 0.935, lead: 48, sky: 'range', clutter: false, sunAz: 128, seed: 5, mesh: 'man', shirt: '#e6e9ec', pants: '#2b3242', cap: '#1d2433', hair: '#241a14', skin: '#c99b7c', shoe: '#eceeee', grass: '#668a3f', club: '7i', dist: 4.6, camH: 1.05, aimY: 1.02, fov: 37 };
(async () => {
  const [view, out] = process.argv.slice(2), cfg = { ...LOOK, view }, OUT = path.join(out, view), IMG = path.join(OUT, 'img'); fs.mkdirSync(IMG, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8777/human.html'); await p.waitForFunction(() => window.__mk);
  const meta = await p.evaluate((c) => window.__mk(c), cfg), step = meta.fps / cfg.fps, sh = meta.fps * cfg.shutter, t0 = Date.now(), frames = [], xs = [];
  const hold = Math.round(cfg.still * cfg.fps), end = Math.min(meta.n - 2, meta.P.P10 + 0.35 * meta.fps); for (let i = 0; i < hold; i++) xs.push(0); for (let x = 0; x <= end; x += step) xs.push(x);
  let last = null;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i], f = path.join(IMG, String(i).padStart(4, '0') + '.jpg');
    if (last && last.x === x) { fs.copyFileSync(last.f, f); frames.push({ x, ...last.t }); continue; }
    const mv = await p.evaluate(([x, sh]) => window.__speed(x, sh), [x, sh]), subs = Math.max(1, Math.min(16, Math.ceil(mv / 1.5)));
    const r = await p.evaluate(([x, sh, n]) => window.__frame(x, sh, n), [x, sh, subs]); fs.writeFileSync(f, Buffer.from(r.url.split(',')[1], 'base64')); frames.push({ x, ...r.t }); last = { x, f, t: r.t };
    if (i % 100 === 0) console.log(view, i, '/', xs.length, Math.round((Date.now() - t0) / 1000) + 's');
  }
  await b.close();
  const P = Object.fromEntries(Object.entries(meta.P).map(([k, v]) => [k, hold + v / step]));
  fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify({ name: 'sample-' + view, cfg, heightM: meta.heightM, L: meta.L, P, frames }));
  // a key picture every eighth of a second, so any frame is there at once when the golfer scrubs
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(cfg.fps), '-i', path.join(IMG, '%04d.jpg'), '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'slow', '-g', '30', '-bf', '0', '-movflags', '+faststart', path.join(OUT, 'clip.mp4')]);
  console.log(view, frames.length, 'frames,', Math.round((Date.now() - t0) / 1000), 's, height', meta.heightM.toFixed(2), 'm, impact at frame', P.P7);
})().catch((e) => { console.error(e); process.exit(1); });
