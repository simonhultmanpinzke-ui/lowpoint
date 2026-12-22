// the test copy of the app: scratchpad/studio/www (models and wasm linked from dist)
import { build } from 'esbuild';
import { copyFileSync, existsSync, symlinkSync, mkdirSync, readdirSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, w = new URL('./www/', import.meta.url).pathname;
mkdirSync(w + 'fonts', { recursive: true });
await build({ entryPoints: [new URL('./entry.js', import.meta.url).pathname], bundle: true, format: 'esm', target: 'es2022', outfile: w + 'app.js', logLevel: 'warning', sourcemap: 'inline' });
await build({ entryPoints: [root + 'src/ui/styles.css'], bundle: true, outfile: w + 'app.css', logLevel: 'warning' });
await build({ entryPoints: [root + 'src/shell.js'], bundle: true, format: 'iife', outfile: w + 'shell.js', logLevel: 'warning' });
copyFileSync(root + 'index.html', w + 'index.html');
for (const f of readdirSync(root + 'dist/fonts')) copyFileSync(root + 'dist/fonts/' + f, w + 'fonts/' + f);
for (const [a, b] of [['models', '../../human/filmsite/models'], ['mp', '../../human/filmsite/mp'], ['demo', '../../human/filmsite/demo'], ['clips', '../../human/clips'], ['results', '../results'], ['testdata', '../../testdata']]) if (!existsSync(w + a)) symlinkSync(b, w + a);
console.log('built');
