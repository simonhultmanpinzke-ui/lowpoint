// The sample swing: a computer-made golfer filmed from both sides and analysed already, so everything the app does can be tried
// before filming anything. It opens as a full lesson, and is never kept among the golfer's own lessons, scores or videos.
// tools/sample/make.mjs writes the three files.
import { unpack } from '../util/pack.js';
import { wake } from '../store/shelf.js';
import { VideoSource } from '../engine/video.js';
import { sampleLesson } from './reveal.js';

const DIR = 'demo/', kept = {}; // read once and kept: opening it again is instant

async function read(name, as) {
  const r = await fetch(DIR + name); if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return as === 'json' ? r.json() : r.blob();
}
/** The sample swing with its videos open: { R, close(): lets them go }. */
export async function sampleSwing() {
  const [data, ...clips] = await Promise.all([kept.data || read('sample.json', 'json'), ...['fo', 'dtl'].map((k) => kept[k] || read(`sample-${k}.mp4`))]);
  kept.data = data; [kept.fo, kept.dtl] = clips;
  const R = wake(unpack(data)), open = [];
  for (const [key, blob] of [['fo', clips[0]], ['dtl', clips[1]]]) {
    const v = R.views[key], src = new VideoSource(new File([blob], `sample-${key}.mp4`, { type: 'video/mp4' })); open.push(src); await src.open();
    v.vs = { ...v.vsInfo, src, view: key };
  }
  return { R, close: () => open.forEach((src) => src.dispose()) };
}
/** Put it in the app's state as a finished lesson. The caller goes to the lesson screen after. */
export async function openSample(state) {
  const { R } = await sampleSwing();
  Object.assign(state, { kind: R.kind, result: R, diag: null, ws: null, stills: null, briefing: null, files: {}, launch: {}, shot: null, lessonId: null, revealFly: null });
  state.sample = sampleLesson(state);
}
