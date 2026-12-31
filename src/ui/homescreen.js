// Home: what the golfer put there, on the grid they can change by hand (homegrid.js; the things themselves: widgets.js).
import { clipPics } from './clippics.js';
import { homeHeader } from './home.js';
import { homeGrid } from './homegrid.js';
import { listClips } from '../store/library.js';
import { lessons } from '../store/wallet.js';

let greeted = null; // what Home last showed: the same again is a return, not an arrival
/** film: opens the camera. change: Home opens ready to be changed (from the You sheet) */
export function homeScreen({ pick, go, name, openMe, sample, film, change = false }) {
  const past = lessons(), pics = clipPics(), clips = listClips().catch(() => []), stamp = `${past.length}:${past[0]?.id || ''}`, again = greeted === stamp; greeted = stamp;
  const head = homeHeader({ name, openMe, go }), grid = homeGrid({ c: { pick, go, film, sample, name, pics, clips }, again, header: () => document.querySelector('.home-hd') || head });
  if (change) requestAnimationFrame(() => requestAnimationFrame(() => grid.edit(true)));
  return { els: [grid.els[0], head, grid.els[1]], dispose: () => { grid.dispose(); pics.dispose(); } };
}
