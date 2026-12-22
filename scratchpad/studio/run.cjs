// node run.cjs <name> <club> fo=<clip> dtl=<clip>: a clip through the whole app, kept as results/<name>.json
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
  const [name, club, ...cl] = process.argv.slice(2), clips = Object.fromEntries(cl.map((c) => c.split('=')));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, userAgent: UA, deviceScaleFactor: 2, hasTouch: true });
  p.on('console', (m) => { if (/error|warn/.test(m.type())) console.log(m.type(), m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 500)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: 1, sub: { tier: 'pro', period: 'year', productId: 'proYearly', expires: Date.now() + 3e10, trial: false, test: true } })); } catch {} });
  await p.goto('http://127.0.0.1:8778/index.html?debug&nosplash');
  const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
  await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(600);
  for (const [v, c] of Object.entries(clips)) await p.setInputFiles('#file-' + v, c.includes('/') ? c : path.join(__dirname, '../human/clips', c, 'clip.mp4'));
  await p.selectOption('#club', club).catch(() => {});
  await p.evaluate((c) => { window.__state.capture = c; }, process.env.CAP || 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  for (let i = 0; i < Object.keys(clips).length; i++) {
    await p.waitForSelector('.mark-stage canvas', { timeout: 400000 }); await p.waitForTimeout(500); console.log('mark', i, T());
    if (process.env.SHOT) await p.screenshot({ path: path.join(__dirname, 'shots', `${name}-mark${i}.png`) });
    await p.getByRole('button', { name: /^(Next: |Analyse$)/ }).click(); await p.waitForTimeout(400);
  }
  await p.waitForFunction(() => window.__state.result, null, { timeout: 1500000 }); console.log('analysed', T());
  const s = await p.evaluate(() => window.__dump()); fs.writeFileSync(path.join(__dirname, 'results', name + '.json'), s); console.log('kept', (s.length / 1e6).toFixed(1), 'MB');
  fs.writeFileSync(path.join(__dirname, 'results', name + '.clips.json'), JSON.stringify(clips));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
