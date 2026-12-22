// The sample swing in the app, from the two clips film.cjs made: the app's own body model and analysis run on them as on any
// golfer's video, and the result is packed small.
//   node tools/sample/make.mjs <dir with fo/ and dtl/>   ->  assets/sample/{sample.json, sample-fo.mp4, sample-dtl.mp4}
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pack, unpack } from '../../src/util/pack.js';

const root = new URL('../../', import.meta.url).pathname, H = root + 'scratchpad/human/', dir = process.argv[2], out = root + 'assets/sample/', names = ['sample-fo', 'sample-dtl'];
mkdirSync(out, { recursive: true });
for (const n of names) {
  const v = n.slice(7), to = `${H}clips/${n}`; mkdirSync(to, { recursive: true }); cpSync(`${dir}/${v}/truth.json`, `${to}/truth.json`);
  // a key picture every fifth of a second, so any frame is there at once when the golfer scrubs
  if (process.env.KEEP && existsSync(`${to}/clip.mp4`)) { /* the clip and its body points as they are */ } else if (existsSync(`${dir}/${v}/img`)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '240', '-i', `${dir}/${v}/img/%04d.jpg`, '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', process.env.CRF || '23', '-preset', 'slow', '-g', '48', '-bf', '0', '-movflags', '+faststart', `${to}/clip.mp4`]);
  else cpSync(`${dir}/${v}/clip.mp4`, `${to}/clip.mp4`);
  if (!process.env.KEEP || !existsSync(`${to}/raw.json`)) { rmSync(`${to}/raw.json`, { force: true }); console.log(execFileSync('node', [H + 'track.cjs', n], { cwd: H, encoding: 'utf8' }).trim()); }
  cpSync(`${to}/clip.mp4`, `${out}${n}.mp4`);
}
const { session, clip } = await import(H + 'node_session.mjs');
const { T } = clip(names[0]), t0 = Date.now(), heightM = Math.round(T.heightM * 100) / 100, R = await session(names, { mark: 'auto', heightM });
const views = {}, M = R.views[R.master];
for (const [k, w] of Object.entries(R.views)) {
  // left out: what only the analysis itself reads (the ball's spot, the raw 3D points, the solver's working)
  const { vs, tmap, tr, lift, world, ...rest } = w, { raw, heads, lmRaw, world: _w, spot, ...track } = tr;
  views[k] = { ...rest, tr: track, tmapPts: tmap ? M.t.map((t) => [t, tmap(t)]) : null, vsInfo: { addressFrame: vs.addressFrame, timeScale: vs.timeScale, window: vs.window, timeGuessed: false } };
}
const { read, ...fused } = R.fused, text = JSON.stringify(pack({ ...R, fused, views })); writeFileSync(out + 'sample.json', text); unpack(JSON.parse(text));
console.log(`analysed in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${heightM} m, sample.json ${(text.length / 1024).toFixed(0)} KB,`, names.map((n) => `${n} ${(statSync(`${out}${n}.mp4`).size / 1024).toFixed(0)} KB`).join(', '));
console.log('P', JSON.stringify(Object.fromEntries(Object.entries(R.P).map(([p, x]) => [p, M.tr.idx[x.k]]))), 'true', JSON.stringify(Object.fromEntries(Object.entries(T.P).map(([p, x]) => [p, +x.toFixed(0)]))));
process.exit(0);
