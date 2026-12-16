import fs from 'node:fs';
import { repairArms } from '../../src/engine/track.js';
const lm = JSON.parse(fs.readFileSync(new URL('./lm_raw.json', import.meta.url))).lm;
const fixed = repairArms(lm, lm.map(() => null), 30);
console.log('rebuilt', fixed.join(' '));
fs.writeFileSync(new URL('./lm_arms.json', import.meta.url), JSON.stringify({ lm }));
