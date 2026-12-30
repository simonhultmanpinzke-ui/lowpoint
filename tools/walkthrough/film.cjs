// Films a walk through the app: the built app (dist, served) in its phone, used by a drawn finger, one picture at a time.
//   node scripts/build.mjs && (cd dist && python3 -m http.server 8779 &) && node tools/walkthrough/film.cjs <out.mp4> [first scene] [last scene]
// Env: FPS (30), STILL=1 keeps one picture a second instead of a film. TALL=1: an upright film for a phone, the words over the app.
// SCENES: another file of scenes. PROFILE: a browser profile that already holds analysed swings.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const [out = 'walk.mp4', from = '0', to = '99'] = process.argv.slice(2), FPS = +(process.env.FPS || 30), STILL = !!process.env.STILL, DT = 1000 / FPS, TALL = !!process.env.TALL, W = TALL ? 540 : 1600, H = TALL ? 1080 : 900, S = TALL ? 2 : 1.2;
const scenes = require(process.env.SCENES ? path.resolve(process.env.SCENES) : './scenes.cjs');
(async () => {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'], opt = { viewport: { width: W, height: H }, deviceScaleFactor: S };
  const b = process.env.PROFILE ? await chromium.launchPersistentContext(path.resolve(process.env.PROFILE), { args, ...opt }) : await chromium.launch({ args });
  const p = await (process.env.PROFILE ? b.newPage() : b.newPage(opt));
  p.on('console', (m) => { const t = m.text(); if (/error/.test(m.type()) && !/GL Driver|gl_context/.test(t)) console.log(m.type(), t.slice(0, 300)); }); p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 700)));
  await p.addInitScript({ path: path.join(__dirname, 'clock.js') });
  await p.addInitScript(() => { try { if (!localStorage.getItem('walk') && !localStorage.getItem('tourline:wallet:v1')) { localStorage.setItem('walk', '1'); localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: 1, freeLessonUsed: true, sub: { tier: 'pro', period: 'year', productId: 'proYearly', expires: Date.now() + 3e10, trial: false, test: true } })); } } catch { /* no storage */ } });
  await p.goto(`http://127.0.0.1:${process.env.PORT || 8779}/index.html?debug&nosplash`); await p.waitForFunction(() => document.querySelector('.lp-phone')); const f = () => p.frames().find((x) => x.name() === 'lp-phone');
  for (let i = 0; i < 100 && !(f() && (await f().evaluate(() => !!window.__tlgo).catch(() => false))); i++) await p.waitForTimeout(100); await p.waitForTimeout(1500);
  // the words beside the phone and the finger
  await p.evaluate(() => {
    const st = document.createElement('style'); st.textContent = `
      @font-face { font-family: "Bricolage Grotesque"; src: url("fonts/bricolage.woff2") format("woff2"); font-weight: 200 800; font-stretch: 75% 100%; }
      @font-face { font-family: "Instrument Sans"; src: url("fonts/instrumentsans.woff2") format("woff2"); font-weight: 400 700; font-stretch: 75% 100%; }
      @font-face { font-family: "Fraunces"; src: url("fonts/fraunces-italic.woff2") format("woff2"); font-weight: 100 900; font-style: italic; }
      .w-lay { position: fixed; z-index: 50; inset: 0; pointer-events: none; font-family: "Instrument Sans", system-ui, sans-serif; color: #17161A; }
      .w-cap { position: absolute; left: 92px; top: 50%; width: 420px; transform: translateY(-50%); }
      .w-cap b { display: block; font: 700 46px/1.04 "Bricolage Grotesque", sans-serif; letter-spacing: -0.02em; font-stretch: 88%; text-wrap: balance; }
      .w-cap span { display: block; margin-top: 16px; font-size: 20px; line-height: 1.42; color: #55525C; text-wrap: pretty; }
      .w-cap.low { left: 50%; top: auto; bottom: 26px; width: 1180px; transform: translateX(-50%); text-align: center; } .w-cap.low b { font-size: 31px; } .w-cap.low span { margin-top: 7px; font-size: 18px; }
      .tall .w-mark { display: none; } .tall .w-cap { left: 36px; right: 36px; top: 26px; width: auto; transform: none; text-align: center; } .tall .w-cap b { font-size: 40px; line-height: 1; } .tall .w-cap span { margin-top: 9px; font-size: 18.5px; line-height: 1.32; }
      .w-mark { position: absolute; left: 92px; top: 62px; font: 700 27px/1 "Bricolage Grotesque", sans-serif; letter-spacing: -0.03em; } .w-mark i { font: italic 600 27px/1 "Fraunces", serif; color: #EE6A3C; }
      .w-tip { position: absolute; left: 0; top: 0; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(255,255,255,.42); box-shadow: 0 0 0 2px rgba(255,255,255,.85), 0 3px 14px rgba(0,0,0,.4); }
      .lp-turn { visibility: hidden; }`; document.head.append(st);
    const lay = document.createElement('div'); lay.className = 'w-lay' + (innerHeight > innerWidth ? ' tall' : ''); lay.innerHTML = '<div class="w-mark">Low<i>point</i></div><div class="w-cap"><b></b><span></span></div><div class="w-tip"></div>'; document.body.append(lay);
    const cap = lay.querySelector('.w-cap'), tip = lay.querySelector('.w-tip'), mark = lay.querySelector('.w-mark'), phone = document.querySelector('.lp-phone'); tip.style.opacity = 0; cap.style.opacity = 0;
    window.__w = {
      cap(b, s, low) { cap.querySelector('b').innerHTML = b; cap.querySelector('span').innerHTML = s || ''; cap.classList.toggle('low', !!low); mark.style.opacity = low ? 0 : 1; }, capA(a, y = 0) { cap.style.opacity = a; cap.style.marginTop = `${y}px`; },
      tip(x, y, a, k) { tip.style.transform = `translate(${x}px, ${y}px) scale(${k})`; tip.style.opacity = a; }, mark(a) { mark.style.opacity = a; }, shift(x, y = 0) { phone.style.left = `calc(50% + ${x}px)`; phone.style.top = `calc(50% + ${y}px)`; },
    };
    document.querySelector('.lp-status .lp-time').textContent = '9:41';
  });
  const fr = f(); fr.setDefaultTimeout?.(8000);
  let n = 0, enc = null; const dir = out.replace(/\.mp4$/, '') + '-stills'; if (STILL) fs.mkdirSync(dir, { recursive: true });
  if (!STILL) { enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }); }
  const t0 = Date.now();
  const st = { x: W / 2, y: H + 60, a: 0, k: 1, capA: 0, shift: 0, shiftY: TALL ? 82 : 0 };
  /** one picture of the film: the clocks step on, the page settles, and it is kept */
  const frame = async () => {
    await p.evaluate(([dt, s]) => { window.__w.tip(s.x, s.y, s.a, s.k); window.__w.capA(s.capA, s.capY || 0); window.__w.shift(s.shift, s.shiftY); window.__vc.step(dt); const e = document.querySelector('.lp-status .lp-time'); if (e.textContent !== '9:41') e.textContent = '9:41'; }, [DT, st]);
    await fr.evaluate(async (dt) => { window.__vc.step(dt); await window.__vc.settle(); await window.__vc.drawn(); }, DT);
    if (!STILL || n % FPS === 0) { const buf = await p.screenshot({ type: 'jpeg', quality: 95, animations: 'allow', caret: 'initial' }); if (STILL) fs.writeFileSync(path.join(dir, String(n).padStart(5, '0') + '.jpg'), buf); else if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once('drain', r)); }
    if (++n % 150 === 0) console.log(`${(n / FPS).toFixed(0)} s of film, ${((Date.now() - t0) / 1000).toFixed(0)} s spent`);
  };
  const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2), every = async (ms, fn) => { const N = Math.max(1, Math.round(ms / DT)); for (let i = 1; i <= N; i++) { await fn?.(ease(i / N), i / N); await frame(); } };
  const wait = (ms) => every(ms), at = async (q) => { if (Array.isArray(q)) return q; const l = typeof q === 'string' ? fr.locator(q).first() : q, r = await l.boundingBox(); if (!r) throw new Error('nothing to touch: ' + q); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const move = async (q, ms = 520) => { const [x, y] = await at(q), x0 = st.a > 0.05 ? st.x : x + 60, y0 = st.a > 0.05 ? st.y : y + 90, a0 = st.a; await every(ms, (u) => { st.x = x0 + (x - x0) * u; st.y = y0 + (y - y0) * u; st.a = Math.max(a0, Math.min(1, a0 + u * 1.6)); }); await p.mouse.move(x, y); };
  const press = async () => { await every(90, (u) => { st.k = 1 - 0.22 * u; }); await p.mouse.down(); await frame(); await p.mouse.up(); await every(130, (u) => { st.k = 0.78 + 0.22 * u; }); };
  const tap = async (q, ms) => { await move(q, ms); await press(); }, rest = () => every(260, (u) => { st.a = 1 - u; }).then(() => { st.a = 0; });
  const drag = async (pts, ms) => { await move(pts[0]); await every(90, (u) => { st.k = 1 - 0.22 * u; }); await p.mouse.down(); const L = pts.length - 1; const N = Math.max(2, Math.round(ms / DT)); for (let i = 1; i <= N; i++) { const u = ease(i / N) * L, j = Math.min(L - 1, Math.floor(u)), v = u - j; st.x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * v; st.y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * v; await p.mouse.move(st.x, st.y); await frame(); } await p.mouse.up(); await every(130, (u) => { st.k = 0.78 + 0.22 * u; }); };
  let shown = ''; const say = async (big, small, low = false) => { if (shown) await every(200, (u) => { st.capA = 1 - u; }); shown = big; if (!big) return; await p.evaluate(([b2, s2, l]) => window.__w.cap(b2, s2, l), [big, small, low]); await every(300, (u) => { st.capA = u; st.capY = low ? 0 : 14 * (1 - u); }); };
  const slide = (x, y = 0, ms = 600) => { const x0 = st.shift, y0 = st.shiftY; return every(ms, (u) => { st.shift = x0 + (x - x0) * u; st.shiftY = y0 + (y - y0) * u; }); };
  const scroll = async (y, ms = 1200) => { const y0 = await fr.evaluate(() => scrollY); await every(ms, (u) => fr.evaluate((v) => window.scrollTo(0, v), y0 + (y - y0) * u)); };
  /** the finger takes the timeline from one place to another, as shares of its length (null: from where it stands) */
  const track = async (a, b, ms) => { const r = await fr.locator('.st-track').first().boundingBox(), now = await fr.evaluate(() => { const q = document.querySelector('.st-track input'); return (q.value - q.min) / (q.max - q.min); }), pt = (u) => [r.x + r.width * u, r.y + r.height / 2]; await drag([pt(a ?? now), pt(b)], ms); };
  const live = async (fn) => { for (const q of [p, fr]) await q.evaluate(() => window.__vc.go()); await fn(); for (const q of [p, fr]) await q.evaluate(() => window.__vc.hold()); };
  const X = { p, fr, st, W, H, frame, every, wait, at, move, press, tap, rest, drag, say, slide, scroll, track, live, box: async (q) => fr.locator(q).first().boundingBox(), go: (s) => fr.evaluate((x) => window.__tlgo(x), s), btn: (name, exact = false) => fr.getByRole('button', { name, exact }).first() };
  for (const q of [p, fr]) await q.evaluate(() => window.__vc.hold());
  for (let i = +from; i <= Math.min(+to, scenes.length - 1); i++) { console.log('scene', i, scenes[i].name); if (i === +from && scenes[i].before) await live(() => scenes[i].before(X)); await scenes[i].run(X); }
  if (enc) { enc.stdin.end(); await new Promise((r) => enc.on('close', r)); } console.log(`${(n / FPS).toFixed(1)} s of film in ${((Date.now() - t0) / 1000).toFixed(0)} s`); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
