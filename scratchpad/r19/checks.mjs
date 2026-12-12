// Round 19: print the key checks for the motion-capture demo (two cameras) and its face-on-only version.
import { demoResult, analyse } from '../r17/mocap.mjs';
const show = (C, tag) => {
  console.log(`\n=== ${tag}`);
  for (const gr of C.groups) {
    console.log(`-- ${gr.title} [${gr.status}]`);
    for (const i of gr.items) console.log(`   ${i.status.padEnd(6)} ${i.label.padEnd(28)} ${String(i.value || '').padEnd(24)} ${i.ref || ''}${i.rough ? ' (rough)' : ''}${i.finding ? ' fix:' + i.finding : ''}\n          ${i.text}`);
  }
};
const R = demoResult(); const D = analyse(R); show(D.checks, 'mocap two-view');
