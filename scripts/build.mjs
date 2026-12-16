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
await build({ entryPoints: ['src/ui/styles.css'], bundle: true, minify: true, outfile: `${out}/app.css`, logLevel: 'info' });
copyFileSync('index.html', `${out}/index.html`);
mkdirSync(`${out}/demo`, { recursive: true });
copyFileSync('assets/demo-swing.json', `${out}/demo/swing.json`);
for (const f of readdirSync('vendor/mediapipe/wasm')) copyFileSync(`vendor/mediapipe/wasm/${f}`, `${out}/mp/wasm/${f}`);
copyFileSync('models/pose_landmarker_heavy.task', `${out}/models/pose_heavy.wasm`);
// type (all SIL Open Font License): Anton for display and numbers, DM Sans for text, DM Mono for labels
copyFileSync('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2', `${out}/fonts/anton.woff2`);
copyFileSync('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', `${out}/fonts/dmsans.woff2`);
copyFileSync('node_modules/@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff2', `${out}/fonts/dmmono-400.woff2`);
copyFileSync('node_modules/@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff2', `${out}/fonts/dmmono-500.woff2`);
