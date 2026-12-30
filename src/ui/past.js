// A past swing as the analysis left it: read back from the phone (store/library.js), with its videos open. For the lesson opened again (app.js) and for the swing put beside another one (compare.js).
import { openAnalysis } from '../store/library.js';
import { VideoSource } from '../engine/video.js';

/** @returns { R, D, files, close(): lets the videos go } or null where this phone does not have all of it */
export async function openPast(lessonId) {
  const got = await openAnalysis(lessonId); if (!got) return null;
  const { R, files } = got, open = [], close = () => open.forEach((src) => src.dispose());
  try {
    for (const [view, file] of Object.entries(files)) {
      const src = new VideoSource(file), { how, ...v } = R.views[view]; open.push(src); await src.open();
      R.views[view] = { ...v, vs: { ...how, view, file, src } };
    }
  } catch (e) { console.warn('a video of it does not open', e); close(); return null; }
  return { ...got, close };
}
