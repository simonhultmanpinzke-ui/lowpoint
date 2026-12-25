import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
await build({ entryPoints: ['layers_entry.js'], bundle: true, format: 'esm', target: 'es2022', outfile: 'layers.js', logLevel: 'warning' });
writeFileSync('layers.html', '<!doctype html><meta charset=utf8><body><script type=module src="layers.js"></script>');
