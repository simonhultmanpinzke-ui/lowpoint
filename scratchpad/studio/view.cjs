// node view.cjs <result> <out prefix> [js file or -e "code"] : open a kept analysis in the app and run steps. Env: W, H, S (scale), DESK
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
  const [name, out, ...rest] = process.argv.slice(2), clips = JSON.parse(fs.readFileSync(path.join(__dirname, 'results', name + '.clips.json')));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +(process.env.W || 393), height: +(process.env.H || 852) }, userAgent: UA, deviceScaleFactor: +(process.env.S || 1.5), hasTouch: !process.env.DESK });
  p.on('console', (m) => { const t = m.text(); if (/error|warn/.test(m.type()) && !/GL Driver|gl_context|XNNPACK|feedback_manager|landmark_projection/.test(t)) console.log(m.type(), t.slice(0, 400)); }); p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 900)));
  await p.addInitScript((free) => { try { localStorage.setItem('tourline:intro', '1'); if (!free) localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: 1, freeLessonUsed: true, sub: { tier: 'pro', period: 'year', productId: 'proYearly', expires: Date.now() + 3e10, trial: false, test: true } })); } catch {} }, !!process.env.FREE);
  await p.goto('http://127.0.0.1:8778/index.html?debug&nosplash'); await p.waitForFunction(() => window.__load);
  await p.evaluate(async ([n, c, f]) => { const j = await (await fetch('results/' + n + '.json')).text(); const m = {}; for (const [k, v] of Object.entries(c)) m[k] = v.includes('/') ? v : 'clips/' + v + '/clip.mp4'; await window.__load(j, m, { free: f }); }, [name, clips, !!process.env.FREE]);
  const shot = async (n, o = {}) => { const f = path.join(__dirname, 'shots', `${out}${n ? '-' + n : ''}.png`); await p.screenshot({ path: f, ...o }); console.log('shot', f); };
  p.setDefaultTimeout(6000);
  const pick = async (t) => { await p.locator('.st-menu .st-item', { hasText: t }).first().click(); await p.waitForTimeout(250); };
  const ctx = { p, shot, pick, wait: (ms) => p.waitForTimeout(ms), go: (s) => p.evaluate((x) => window.__tlgo(x), s), fs, path };
  const code = rest[0] === '-e' ? rest[1] : rest[0] ? fs.readFileSync(rest[0], 'utf8') : "await go('workspace'); await wait(1500); await shot('ws');";
  await new (Object.getPrototypeOf(async function () {}).constructor)(...Object.keys(ctx), code)(...Object.values(ctx));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
