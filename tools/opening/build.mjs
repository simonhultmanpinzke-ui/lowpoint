import { build } from '../../node_modules/esbuild/lib/main.js'; import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
mkdirSync('work/site/demo', { recursive: true });
await build({ entryPoints: ['work/entry.js'], bundle: true, format: 'esm', target: 'es2022', outfile: 'work/site/open.js', logLevel: 'warning', nodePaths: ['../../node_modules'] });
writeFileSync('work/site/index.html', '<!doctype html><meta charset=utf8><body style="margin:0"><script type=module src="open.js"></script>');
copyFileSync('work/hero.json', 'work/site/hero.json'); copyFileSync('../../dist/demo/swing.json', 'work/site/demo/swing.json');
