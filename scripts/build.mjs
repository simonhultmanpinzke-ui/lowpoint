// Bundles the app into dist/: app.js, app.css, the MediaPipe runtime and the pose models.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, copyFileSync, readdirSync } from 'node:fs';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/mp/wasm`, { recursive: true });
mkdirSync(`${out}/models`, { recursive: true });
mkdirSync(`${out}/fonts`, { recursive: true });
await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'esm', target: 'es2022', minify: true,
  outfile: `${out}/app.js`, legalComments: 'none', logLevel: 'info',
});
// the phone a computer or tablet shows the app in (index.html loads it instead of app.js there)
await build({ entryPoints: ['src/shell.js'], bundle: true, format: 'iife', target: 'es2020', minify: true, outfile: `${out}/shell.js`, logLevel: 'info' });
await build({ entryPoints: ['src/ui/styles.css'], bundle: true, minify: true, outfile: `${out}/app.css`, logLevel: 'info' });
copyFileSync('index.html', `${out}/index.html`);
mkdirSync(`${out}/demo`, { recursive: true });
copyFileSync('assets/demo-swing.json', `${out}/demo/swing.json`);
for (const f of readdirSync('vendor/mediapipe/wasm')) copyFileSync(`vendor/mediapipe/wasm/${f}`, `${out}/mp/wasm/${f}`);
copyFileSync('models/pose_landmarker_heavy.task', `${out}/models/pose_heavy.wasm`);
// type: Archivo, variable in weight and width (SIL Open Font License), one file for every face in the app
const fv = (pkg, f, to) => copyFileSync(`node_modules/@fontsource-variable/${pkg}/files/${f}`, `${out}/fonts/${to}`);
fv('archivo', 'archivo-latin-wdth-normal.woff2', 'archivo.woff2');
