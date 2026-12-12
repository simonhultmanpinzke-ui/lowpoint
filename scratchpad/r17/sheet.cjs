// A sheet for Simon: the fixed swing over the golfer's own (motion-capture demo), one fix per panel, at 2x.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const panels = [
  ['fix=sway&mode=both&cam=fo', 'Sway', 'Hips stay centred going back'],
  ['fix=lead-arm-top&mode=both&cam=fo', 'Lead arm', 'Lead arm long at the top'],
  ['fix=over-the-top&mode=both&cam=dtl', 'Over the top', 'Club drops inside coming down'],
  ['fix=pelvis-impact&mode=both&cam=top', 'Hips at impact', 'Hips more open at impact'],
];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 440, height: 640 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const imgs = [];
  for (const [qs, name, title] of panels) {
    await p.goto('http://127.0.0.1:8778/index.html?' + qs);
    await p.waitForFunction(() => window.__ready || window.__err, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const buf = await (await p.$('#v')).screenshot();
    const cap = await p.evaluate(() => document.getElementById('cap').textContent.split('\n')[0]);
    imgs.push({ src: 'data:image/png;base64,' + buf.toString('base64'), name, title, cap });
  }
  const s = await b.newPage({ viewport: { width: 1360, height: 760 }, deviceScaleFactor: 2 });
  const font = fs.readFileSync(path.join(__dirname, '../../dist/app.css'), 'utf8').match(/@font-face[^}]*}/g) ? '' : '';
  await s.setContent(`<html><head><style>
    body{margin:0;background:#F2EDE3;color:#141414;font:15px/1.4 -apple-system,system-ui,sans-serif;padding:28px 28px 24px}
    h1{font:600 26px/1.1 Georgia,serif;margin:0 0 4px} .sub{color:#555;margin:0 0 20px}
    .row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
    figure{margin:0} img{width:100%;border-radius:16px;display:block}
    figcaption{margin-top:9px} b{display:block;font-size:14px} span{color:#555;font-size:13px}
    .key{display:flex;gap:18px;margin:0 0 16px;font-size:13px;color:#333} .key i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px}
  </style></head><body>
    <h1>Your swing, fixed</h1><p class="sub">The 3D model after a two-camera analysis, on "Both": your swing, with the same swing after the lesson's fix drawn over it in orange.</p>
    <div class="key"><span><i style="background:#d9d3c7"></i>Your swing</span><span><i style="background:#FF5A1F"></i>Fixed swing</span><span><i style="background:#FF5A1F;border-radius:2px;width:16px;height:3px;vertical-align:3px"></i>Where each part moves</span></div>
    <div class="row">${imgs.map((x) => `<figure><img src="${x.src}"><figcaption><b>${x.name}</b><span>${x.cap.replace(/^(P\d+) · /, '$1 · ')}</span></figcaption></figure>`).join('')}</div>
  </body></html>`);
  await s.waitForTimeout(300);
  const h = await s.evaluate(() => Math.ceil(document.querySelector('.row').getBoundingClientRect().bottom + 26));
  await s.setViewportSize({ width: 1360, height: h });
  await s.screenshot({ path: process.argv[2] });
  if (errs.length) console.log('ERRORS', errs);
  await b.close();
  console.log('ok', imgs.map((x) => x.cap));
})();
