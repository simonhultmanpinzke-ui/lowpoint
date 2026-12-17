import { writeFileSync } from 'node:fs';
import { W, H, filmed, render, backdrop } from '../../bench/track/scene.mjs';
const [view, fs, ...Ps] = process.argv.slice(2);
const film = filmed(view, +fs), plate = backdrop(1);
const imgs = Ps.map((P) => render(film, film.P[P], plate, 1));
const w = W * imgs.length; let s = `P2\n${w} ${H}\n255\n`; const b = Buffer.alloc(w * H);
imgs.forEach((g, i) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * w + i * W + x] = Math.max(0, Math.min(255, Math.round(g[y * W + x]))); });
writeFileSync(process.argv[1].replace('frames.mjs', `f-${view}.pgm`), Buffer.concat([Buffer.from(`P5\n${w} ${H}\n255\n`), b]));
