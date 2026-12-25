// When no lesson can come from a clip: the golfer's own picture, what is wrong with it in a few words, what helps, and
// the way on. Shown while the clip is read (app.js markScreen) and when the analysis stops (processScreen).
import { h, svgFrom, CAM_DIAGRAM } from './dom.js';
import { play } from './sound.js';

const SAY = {
  'no-golfer': (w) => ({ k: 'Nobody in the picture', t: 'We couldn’t find a golfer', p: `The clip played, but no one stood out clearly enough to follow. For a lesson, all of you has to be in the picture for the whole ${w.motion}.`,
    tips: ['Head, feet and club inside the picture', 'One person, with some space around them', 'Light from behind the phone, not behind you'] }),
  'no-swing': (w) => ({ k: 'No motion found', t: `We couldn’t find a ${w.motion}`, p: 'Someone is in the picture, but their hands hardly move, so there is nothing to measure.',
    tips: ['Start filming before you take the club back', `Keep filming until the ${w.motion} is finished`, 'If you trimmed the clip, choose the original'] }),
  'ends-early': () => ({ k: 'Clip too short', t: 'The clip stops before the ball', p: 'It ends with the club still up, so the hit is missing. That is the part everything else is measured from.',
    tips: ['Keep filming until you stand still in the finish', 'If you trimmed the clip, choose the original'] }),
  'starts-late': () => ({ k: 'Clip too short', t: 'The clip starts mid-swing', p: 'The club is already up when it begins. Every angle is measured from how you stood at the ball, and that is missing.',
    tips: ['Start filming before you take the club back', 'If you trimmed the clip, choose the original'] }),
  file: () => ({ k: 'File problem', t: 'This video won’t open', p: 'The file may be damaged, or saved in a way this phone can’t play.',
    tips: ['Open it in Photos and check that it plays', 'If it came in a message, ask for the original', 'Save it again as an MP4'] }),
  device: () => ({ k: 'This phone', t: 'The analysis couldn’t run here', p: 'The video may be fine. The part that finds your body could not start on this phone.',
    tips: ['Close other apps and try again', 'Update to the newest iOS', 'Choose a shorter clip'] }),
  other: () => ({ k: 'Stopped', t: 'Something went wrong', p: 'The video could not be read to the end. Trying once more often helps.',
    tips: ['Close other apps and try again', 'Trim the clip to the one swing', 'Choose another video'] }),
};

/**
 * @param e the error; its `code` picks the words
 * @param o { kind, view, viewName, file, free: the free lesson is still there, choose(), film(), again() }
 */
export function troublePage(e, { kind, view, viewName, file, free, choose, film, again }) {
  const code = SAY[e?.code] ? e.code : 'other', w = SAY[code]({ motion: kind === 'putt' ? 'stroke' : 'swing' }), clip = !['file', 'device', 'other'].includes(code);
  let url = null;
  const pic = h('div', { class: 'tr-pic' });
  if (file && code !== 'file') {
    const v = h('video', { muted: true, playsinline: true, preload: 'metadata', 'aria-hidden': 'true' });
    v.muted = true;
    v.addEventListener('loadeddata', () => { v.currentTime = Math.min(0.5, v.duration / 2); }, { once: true });
    v.addEventListener('error', () => pic.classList.add('none'), { once: true });
    v.src = url = URL.createObjectURL(file);
    pic.append(v, h('i', { class: 'tr-frame', 'aria-hidden': 'true' }), h('span', { class: 'tr-tag' }, viewName));
  } else pic.append(h('div', { class: 'tr-cam' }, svgFrom(CAM_DIAGRAM[view] || CAM_DIAGRAM.fo)));
  play('soft');
  const el = h('div', { class: 'trouble' }, pic,
    h('div', { class: 'tr-words' }, h('span', { class: 'eyebrow' }, w.k), h('h1', { tabindex: '-1' }, w.t), h('p', { class: 'tr-p', role: 'alert' }, w.p),
      free ? h('p', { class: 'tr-free' }, 'Your free lesson is still yours.') : null,
      h('ul', { class: 'tr-tips' }, w.tips.map((t) => h('li', {}, t)))),
    h('div', { class: 'tr-go' },
      clip || code === 'file' ? h('button', { class: 'btn primary large', onclick: choose }, 'Choose another video') : h('button', { class: 'btn primary large', onclick: again }, 'Try again'),
      clip || code === 'file' ? h('button', { class: 'btn large', onclick: film }, kind === 'putt' ? 'Film a stroke' : 'Film a swing') : h('button', { class: 'btn large', onclick: choose }, 'Choose another video')),
    clip || code === 'file' ? null : h('details', { class: 'tr-more' }, h('summary', {}, 'Technical details'), h('p', { class: 'note' }, String(e?.message || e))));
  return { el, dispose() { if (url) URL.revokeObjectURL(url); } };
}
