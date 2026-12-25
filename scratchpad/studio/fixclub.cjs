// node fixclub.cjs <name> fo=<clip>|dtl=<clip>: a clip through the app, then "Put the club right", a dot moved, and the analysis once more: it has to stay one lesson
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const [name, ...cl] = process.argv.slice(2), clips = Object.fromEntries(cl.map((c) => c.split('=')));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true });
  p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 500))); p.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|gl_context|XNNPACK|feedback_manager|landmark_projection/.test(m.text())) console.log('console', m.text().slice(0, 300)); });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: 1, sub: { tier: 'pro', period: 'year', productId: 'proYearly', expires: Date.now() + 3e10, trial: false, test: true } })); } catch {} });
  await p.goto('http://127.0.0.1:8778/index.html?debug&nosplash'); const shot = (n) => p.screenshot({ path: path.join(__dirname, 'shots', `${name}-${n}.png`) });
  await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(600);
  for (const [v, c] of Object.entries(clips)) await p.setInputFiles('#file-' + v, c);
  await p.evaluate(() => { window.__state.capture = 'real'; }); await p.getByRole('button', { name: 'Analyse', exact: true }).click();
  const look = () => p.evaluate(() => { const s = window.__state, R = s.result, v = R.views[R.master], tr = v.tr; return { lesson: s.lessonId, lessons: Object.keys(localStorage).filter((k) => /lesson/i.test(k)).map((k) => { try { const j = JSON.parse(localStorage.getItem(k)); return [k, Array.isArray(j) ? j.length : (j.list || j.items || j.lessons || []).length ?? null]; } catch { return [k, null]; } }), addressFrame: v.vs.addressFrame, seedK: tr.seedK, idx: tr.idx[tr.seedK], address: tr.address && { grip: tr.address.grip.map((x) => +(x / tr.scale).toFixed(1)), head: tr.address.head.map((x) => +(x / tr.scale).toFixed(1)) }, seed: v.vs.seed && { ...v.vs.seed }, P7: R.P.P7.t, x: Object.fromEntries(Object.entries(R.metrics).slice(0, 4).map(([k, m]) => [k, Object.values(m.values)[0]?.v])) }; });
  await p.waitForFunction(() => window.__state.result && window.__state.lessonId, null, { timeout: 900000 }); await p.waitForTimeout(1500); console.log('first', JSON.stringify(await look()));
  await p.evaluate(() => window.__tlgo('workspace')); await p.waitForTimeout(2000); await shot('1-lesson');
  await p.getByRole('button', { name: 'More' }).first().click(); await p.waitForTimeout(400); await shot('2-menu');
  await p.locator('.st-menu .st-item', { hasText: 'Put the club right' }).first().click(); await p.waitForSelector('.mark-hd', { timeout: 60000 }); await p.waitForTimeout(1500); await shot('3-mark');
  console.log('marks', JSON.stringify(await p.evaluate(() => { const s = window.__state, v = Object.values(s.views)[0]; return { addressFrame: v.addressFrame, seed: v.seed, w: v.src.width, h: v.src.height, redo: s.redo, title: document.querySelector('.mark-hd h1')?.textContent, buttons: [...document.querySelectorAll('.btn')].map((x) => x.textContent) }; })));
  const before = await p.evaluate(() => window.__state.result); await p.evaluate(() => { const v = Object.values(window.__state.views)[0]; window.__was = window.__state.result; });
  await p.getByRole('button', { name: 'Analyse again' }).click();
  await p.waitForFunction(() => window.__state.result && window.__state.result !== window.__was && !window.__state.redo, null, { timeout: 900000 }); await p.waitForTimeout(2500); console.log('again', JSON.stringify(await look())); await shot('4-again');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
