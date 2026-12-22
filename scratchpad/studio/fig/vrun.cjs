// node vrun.cjs <result> <out> P1,P4,P7 fo,dtl [body|skeleton|xray] ['{"plane":true}'] : a contact sheet of the stage
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const { execSync } = require('child_process');
(async () => { const [name, out, Ps = 'P1,P4,P7,P10', Vs = 'fo,dtl', style = 'body', lay = ''] = process.argv.slice(2); const [W, H] = (process.env.SZ || '393x640').split('x').map(Number);
  execSync('npx esbuild ' + path.join(__dirname, 'ventry.js') + ' --bundle --format=esm --outfile=' + path.join(__dirname, '../www/vfig.js') + ' --log-level=warning', { cwd: '/home/claude/lowpoint', stdio: 'inherit' });
  fs.writeFileSync(path.join(__dirname, '../www/vfig.html'), '<!doctype html><body style="margin:0;background:#000"><script type="module" src="vfig.js"></script>');
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.S || 1.5) });
  p.on('console', (m) => { if (/error/.test(m.type())) console.log(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 900)));
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 8778) + '/vfig.html'); await p.waitForFunction(() => window.__go); console.log(JSON.stringify(await p.evaluate(([n, w, h]) => window.__go(n, w, h), [name, W, H])));
  const files = []; for (const v of Vs.split(',')) for (const P of Ps.split(',')) for (const st of style.split(',')) { const u = await p.evaluate(([a, c, s, l]) => window.__shot(/^P/.test(a) ? a : +a, c, s, l ? JSON.parse(l) : null), [P, v, st, lay]); const f = `/tmp/vfig_${v}_${P}_${st}.png`; fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); files.push(f); }
  await b.close(); execSync(`python3 -c "
from PIL import Image; import sys
f=sys.argv[2:]; n=int(sys.argv[1].split('x')[0]); im=[Image.open(x).convert('RGB') for x in f]; w,h=im[0].size; r=(len(im)+n-1)//n; s=Image.new('RGB',(w*n,h*r))
for i,x in enumerate(im): s.paste(x,((i%n)*w,(i//n)*h))
s.save('${path.join(__dirname, '../shots', out + '.png')}')" ${process.env.COLS || Ps.split(',').length * style.split(',').length}x ${files.join(' ')}`, { stdio: 'inherit' }); console.log('ok'); })().catch((e) => { console.error(e); process.exit(1); });
