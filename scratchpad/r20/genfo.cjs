// Synthetic face-on swing clip from the intro's drawn golfer (real mocap motion), with the true grip top,
// clubhead and wrists per frame. Motion blur: each video frame averages SUB renders over the shutter.
// env: FPS (video rate, real time unless SLOMO), SLOMO (capture rate, e.g. 240), VW, VH, OUT
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const FPS = +(process.env.FPS || 60), CAP = +(process.env.SLOMO || FPS), VW = +(process.env.VW || 720), VH = +(process.env.VH || 1280);
const OUT = process.env.OUT || path.join(__dirname, 'fo60');
const SUB = +(process.env.SUB || 4), SHUT = +(process.env.SHUT || 0.5); // shutter as a share of the frame time
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://127.0.0.1:8777/fo.html');
  await p.evaluate(() => window.__go());
  await p.waitForFunction(() => window.__sp && window.__sp.D, null, { timeout: 30000 });
  const meta = await p.evaluate(() => ({ n: __sp.D.frames.length, fps: __sp.D.fps, P: __sp.D.P }));
  console.log(meta);
  const step = meta.fps / CAP; // demo frames per captured frame
  const truth = [];
  let i = 0;
  for (let f = 0; f <= meta.n - 2; f += step, i++) {
    const r = await p.evaluate(({ f, step, SUB, SHUT }) => {
      const sp = window.__sp, cv = sp.cv;
      const acc = document.createElement('canvas'); acc.width = cv.width; acc.height = cv.height;
      const g = acc.getContext('2d');
      for (let s = 0; s < SUB; s++) {
        sp.S.f = Math.min(sp.D.frames.length - 1.001, f + (step * SHUT * s) / Math.max(1, SUB - 1));
        sp.render();
        g.globalAlpha = 1 / (s + 1); g.drawImage(cv, 0, 0);
      }
      const fm = Math.min(sp.D.frames.length - 1.001, f + step * SHUT / 2);
      const fr = sp.frameAt(fm), V = sp.view(fr);
      const P = (q) => V.p(q).slice(0, 2);
      return { url: acc.toDataURL('image/png'), t: { f: fm, butt: P(fr.butt), head: P(fr.head), lwr: P(fr.lm[15]), rwr: P(fr.lm[16]), lidx: P(fr.lm[19]), ridx: P(fr.lm[20]), lpk: P(fr.lm[17]), rpk: P(fr.lm[18]), lth: P(fr.lm[21]), rth: P(fr.lm[22]) } };
    }, { f, step, SUB, SHUT });
    fs.writeFileSync(path.join(OUT, 'img', String(i).padStart(4, '0') + '.png'), Buffer.from(r.url.split(',')[1], 'base64'));
    truth.push(r.t);
  }
  fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify({ fps: FPS, cap: CAP, W: VW, H: VH, P: meta.P, step, frames: truth }));
  await b.close();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(OUT, 'img', '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', path.join(OUT, 'clip.mp4')]);
  console.log('frames', truth.length, 'written', path.join(OUT, 'clip.mp4'));
})();
