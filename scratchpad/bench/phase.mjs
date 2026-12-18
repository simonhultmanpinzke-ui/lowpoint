// clubhead error by phase (cm) per scenario: back P1-P4, down P4-P7, through P7-P10; and the share seen
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
const only = process.argv[2];
for (const sc of SCENARIOS) {
  if (only && !sc.id.startsWith(only)) continue;
  const r = runScenario({ ...sc });
  const c = r.club;
  console.log(sc.id.padEnd(9), 'back', c.headBack.toFixed(1).padStart(6), 'down', c.headDown.toFixed(1).padStart(6), 'thru', c.headThrough.toFixed(1).padStart(6), 'grip', c.grip.toFixed(1).padStart(5));
}
