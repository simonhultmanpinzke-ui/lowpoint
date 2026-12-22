// The sample swing: a computer-made golfer filmed from both sides and analysed already, so everything the app does can be tried
// before filming anything. It opens as a full lesson, and is never kept among the golfer's own lessons, scores or videos.
// tools/sample/make.mjs writes the three files.
import { unpack } from '../util/pack.js';
import { VideoSource } from '../engine/video.js';
import { sampleLesson } from './reveal.js';

const DIR = 'demo/', kept = {}; // read once and kept: opening it again is instant

async function read(name, as) {
  const r = await fetch(DIR + name); if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return as === 'json' ? r.json() : r.blob();
}
/** master time -> a camera's own, from the points it was kept as */
const clockOf = (P) => (t) => {
  let a = 0, b = P.length - 1; if (t <= P[0][0]) return P[0][1] + t - P[0][0]; if (t >= P[b][0]) return P[b][1] + t - P[b][0];
  while (b - a > 1) { const m = (a + b) >> 1; if (P[m][0] <= t) a = m; else b = m; }
  return P[a][1] + ((t - P[a][0]) / (P[b][0] - P[a][0])) * (P[b][1] - P[a][1]);
};

/** Put the sample swing in the app's state as a finished lesson. The caller goes to the lesson screen after. */
export async function openSample(state) {
  const [data, ...clips] = await Promise.all([kept.data || read('sample.json', 'json'), ...['fo', 'dtl'].map((k) => kept[k] || read(`sample-${k}.mp4`))]);
  kept.data = data; [kept.fo, kept.dtl] = clips;
  const R = unpack(data);
  for (const [key, blob] of [['fo', clips[0]], ['dtl', clips[1]]]) {
    const v = R.views[key], src = new VideoSource(new File([blob], `sample-${key}.mp4`, { type: 'video/mp4' })); await src.open();
    v.vs = { ...v.vsInfo, src, view: key }; v.tmap = v.tmapPts ? clockOf(v.tmapPts) : null;
  }
  Object.assign(state, { kind: R.kind, result: R, diag: null, ws: null, stills: null, briefing: null, files: {}, launch: {}, lessonId: null, revealFly: null });
  state.sample = sampleLesson(state);
}
