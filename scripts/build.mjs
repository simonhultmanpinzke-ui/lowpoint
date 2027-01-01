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
for (const f of ['sample.json', 'sample-fo.mp4', 'sample-dtl.mp4']) copyFileSync(`assets/sample/${f}`, `${out}/demo/${f}`); // the sample swing (tools/sample)
for (const f of readdirSync('vendor/mediapipe/wasm')) copyFileSync(`vendor/mediapipe/wasm/${f}`, `${out}/mp/wasm/${f}`);
copyFileSync('models/pose_landmarker_heavy.task', `${out}/models/pose_heavy.wasm`);
copyFileSync('models/club.wasm', `${out}/models/club.wasm`); // the clubhead finder (tools/clubnet)
copyFileSync('models/club2.wasm', `${out}/models/club2.wasm`); // the second one, asked where the first is unsure
copyFileSync('models/arms.wasm', `${out}/models/arms.wasm`); // the arm reader, the same way
copyFileSync('models/joints.wasm', `${out}/models/joints.wasm`); // the third opinion on the arms (src/engine/joints.js)
// type (all SIL Open Font License): Bricolage Grotesque for titles and numbers, Fraunces italic for the voice, Instrument Sans for text, Martian Mono for labels
const fv = (pkg, f, to) => copyFileSync(`node_modules/@fontsource-variable/${pkg}/files/${f}`, `${out}/fonts/${to}`);
fv('bricolage-grotesque', 'bricolage-grotesque-latin-standard-normal.woff2', 'bricolage.woff2');
fv('fraunces', 'fraunces-latin-full-italic.woff2', 'fraunces-italic.woff2');
fv('fraunces', 'fraunces-latin-full-normal.woff2', 'fraunces.woff2');
fv('instrument-sans', 'instrument-sans-latin-standard-normal.woff2', 'instrumentsans.woff2');
fv('martian-mono', 'martian-mono-latin-standard-normal.woff2', 'martianmono.woff2');
