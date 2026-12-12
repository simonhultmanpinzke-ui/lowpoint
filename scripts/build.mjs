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
copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2', `${out}/fonts/inter.woff2`);
copyFileSync('node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2', `${out}/fonts/instrument-serif.woff2`);
copyFileSync('node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2', `${out}/fonts/instrument-serif-italic.woff2`);
copyFileSync('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2', `${out}/fonts/plexmono-400.woff2`);
copyFileSync('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', `${out}/fonts/plexmono-500.woff2`);
