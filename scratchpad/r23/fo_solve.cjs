// Analyse a face-on clip in the app and report the shoulders: relabelled frames, the turn at the top, and the
// shoulder dots at P1, P3, P4, P5, P7. Usage: node fo_run.cjs <clip> [out.json]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const clip = path.resolve(process.argv[2]), out = process.argv[3];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} window.__lpKeepSolve = 1; });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash&desktop=1');
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-fo', clip);
  try { await p.selectOption('#cap', 'real', { timeout: 3000 }); } catch {}
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  console.log('marked', Date.now());
  await p.getByRole('button', { name: 'Analyse' }).click();
  const t0 = Date.now();
  await p.waitForSelector('.unlock, .reveal', { timeout: 1500000 });
  console.log('processing ms', Date.now() - t0);
  const d = await p.evaluate(() => {
    const R = window.__tl.result, v = R.views.fo, tr = v.tr;
    const P = {}; for (const [k, q] of Object.entries(R.P || {})) P[k] = q.k;
    const M = R.metrics || {};
    const pick = (id) => { const x = Array.isArray(M) ? M.filter((q) => q.id === id) : M[id]; return x ? JSON.stringify(x).slice(0, 400) : null; };
    const m = { keys: Object.keys(R).join(','), thoraxTurnFO: pick('thoraxTurnFO'), pelvisTurnFO: pick('pelvisTurnFO') };
    const k1 = P.P1, k4 = P.P4, w0 = tr.lm[k1][11][0] - tr.lm[k1][12][0], w4 = tr.lm[k4][11][0] - tr.lm[k4][12][0];
    m.topTurnAfter = Math.round(Math.acos(Math.max(-1, Math.min(1, w4 / w0))) * 180 / Math.PI);
    m.topTurnIfNoCross = Math.round(Math.acos(Math.max(-1, Math.min(1, Math.abs(w4 / w0)))) * 180 / Math.PI);
    const sh = {}; for (const [k, i] of Object.entries(P)) if (tr.lm[i]) sh[k] = [tr.lm[i][11].slice(0, 2).map(Math.round), tr.lm[i][12].slice(0, 2).map(Math.round)];
    return { club: (tr.club || []).map((c) => c && [Math.round(c.head[0]), Math.round(c.head[1]), +(+c.conf).toFixed(2), c.flip ? 1 : 0]), clubDisp: (tr.clubDisp || []).map((c) => c && [Math.round(c.head[0]), Math.round(c.head[1])]), relabelled: tr.shouldersRelabelled, P, m, sh, findings: (R.findings || R.diagnosis?.findings || []).map((f) => f.id || f.title).slice(0, 8), lm: tr.lm.map((f) => f && f.map((q) => q.slice(0, 4).map((x) => Math.round(x * 100) / 100))), world: (tr.world || []).map((f) => f && f.map((q) => q.slice(0, 4).map((x) => Math.round(x * 1e4) / 1e4))), kImp: tr.kImp, fps: R.fps || v.fps || null, W: tr.W, H: tr.H, spot: !!tr.spot };
  });
  if (out) fs.writeFileSync(out, JSON.stringify(d));
  const si = await p.evaluate(() => globalThis.__lpSolveIn || null); if (si && out) fs.writeFileSync(out.replace('.json', '_solve.json'), si);
  delete d.lm;
  console.log(JSON.stringify(d, null, 1).slice(0, 3000));
  console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
