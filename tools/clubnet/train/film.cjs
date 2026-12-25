// node film.cjs <outdir> <from> <to> <step>: made-up golfers in layers -> <outdir>/<view><seed>.{json,bin} (bin: per frame a length and gzip)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const [out, from, to, step] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (let s = +from; s < +to; s += +step) { const view = s % 2 ? 'fo' : 'dtl', f = path.join(out, `${view}${s}`); if (fs.existsSync(f + '.json')) continue;
    const t0 = Date.now(), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('page', m.text().slice(0, 300)); });
    try { await p.goto(`http://127.0.0.1:${process.env.PORT || 8790}/layers.html`); await p.waitForFunction(() => window.__ready);
      const r = await p.evaluate(([a, v, o]) => window.__layers(a, v, o), [s, view, JSON.parse(process.env.OVER || '{}')]); if (r.bad) { fs.writeFileSync(f + '.json', JSON.stringify(r)); console.log(s, 'left out'); await p.close(); continue; }
      const w = fs.createWriteStream(f + '.bin'); for (let i = 0; i < r.frames.length; i += 10) { const j = await p.evaluate((a) => window.__fr.slice(a, a + 10), i); for (const d of j) { const B = Buffer.from(d, 'base64'), l = Buffer.alloc(4); l.writeUInt32LE(B.length); w.write(l); w.write(B); } } await new Promise((q) => w.end(q)); fs.writeFileSync(f + '.json', JSON.stringify(r));
      console.log(s, view, r.club, r.fps, 'fps 1/' + Math.round(1 / r.shutter), r.frames.length, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's', (fs.statSync(f + '.bin').size / 1e6).toFixed(1) + 'MB'); } catch (e) { console.log('fail', s, e.message.slice(0, 300)); }
    await p.close(); }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
