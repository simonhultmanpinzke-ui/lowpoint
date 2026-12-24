// The putter on the home screen's Putt button: a milled blade with a plumber's neck, drawn from a photo Simon
// sent (24 Dec), looking straight down on it. The numbers are the photo's own pixels: the face is the left
// edge, the heel the bottom, 484 long and 123 from face to back. The button turns it half a turn, so it
// faces the hole on the right.
export const PUTTER = { left: 118, right: 241, top: 57, bottom: 541, sightY: 298 };

const lin = (id, x1, y1, x2, y2, stops) => `<linearGradient id="pt-${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;

const DEFS = [
  // the flat along the top of the face, and the bevel at the toe
  lin('top', 0, 71, 0, 405, [[0, '#D3D5DE'], [0.6, '#C9CCD6'], [1, '#D4D6DD']]),
  lin('toe', 118, 0, 200, 0, [[0, '#85868A'], [0.45, '#9A9B9F'], [1, '#D9DADF']]),
  // the two pads and the floor of the cavity between them
  lin('pad', 153, 0, 199, 0, [[0, '#EDEEF1'], [0.12, '#D2D3D8'], [0.9, '#D6D7DB'], [1, '#EFF0F3']]),
  lin('floor', 0, 183, 0, 416, [[0, '#7C7D87'], [0.06, '#9C9EA8'], [0.17, '#B6B9C3'], [0.6, '#C3C6D0'], [0.88, '#C5C8D1'], [0.93, '#E3E4E8'], [1, '#B4B6BF']]),
  lin('floorx', 153, 0, 172, 0, [[0, '#6F717B', 0.55], [1, '#6F717B', 0]]),
  // the back edge: over the toe pad, down into the cavity, up over the heel pad
  lin('back', 0, 57, 0, 541, [[0, '#E4E5E9'], [0.05, '#D2D4DC'], [0.17, '#BABDC9'], [0.25, '#9DA0AE'], [0.285, '#A9ACB9'], [0.31, '#C5C8D2'], [0.69, '#C8CBD4'], [0.73, '#E9EAED'], [0.77, '#D6D8DE'], [0.9, '#BFC2CC'], [0.965, '#A3A5B0'], [1, '#8E9099']]),
  lin('rim', 226, 0, 241, 0, [[0, '#FFFFFF', 0], [0.6, '#FFFFFF', 0.95], [0.85, '#F2F3F6', 0.9], [1, '#8D8F99', 1]]),
  // the heel
  lin('heel', 0, 404, 0, 541, [[0, '#A9ABB2'], [0.1, '#C9CBD2'], [0.5, '#A7A9B2'], [0.75, '#8B8D97'], [1, '#6F717B']]),
  // the neck: the post off the top line, the arm, the elbow and the collar round the shaft
  lin('post', 128, 0, 160, 0, [[0, '#A6A7AC'], [0.6, '#D9DADE'], [0.8, '#8C8D93'], [1, '#C6C7CD']]),
  lin('arm', 0, 438, 0, 492, [[0, '#7A7B80'], [0.2, '#97989D'], [0.5, '#A5A6AC'], [1, '#86878D']]),
  lin('armx', 104, 0, 150, 0, [[0, '#5F6066', 0.5], [0.4, '#FFFFFF', 0], [0.56, '#FFFFFF', 0.55], [0.7, '#FFFFFF', 0.12], [1, '#55565C', 0.55]]),
  lin('elbow', 58, 442, 106, 492, [[0, '#6C6D72'], [0.45, '#97989D'], [1, '#6E6F75']]),
  lin('collar', 48, 480, 106, 512, [[0, '#F4F5F8'], [0.35, '#B9BCC9'], [0.7, '#DDDFE8'], [1, '#80838F']]),
  // the shaft: chrome, dark with one bright line down it
  lin('shaft', 41, 556, 92, 566, [[0, '#B9BCC6'], [0.1, '#4A4C54'], [0.4, '#33353B'], [0.47, '#F6F7FA'], [0.6, '#E2E4EA'], [0.66, '#3C3E45'], [0.9, '#53555D'], [1, '#C9CCD5']]),
].join('');

const HEAD = 'M118 60L198 57H214Q240 57 240 86V500Q240 541 204 541H118Z';

/** The putter's markup, in the photo's pixels. The shaft runs on past the photo's edge, `reach` px beyond the collar. */
export function putterMarkup(reach = 420) {
  const k = reach / 109, ex = 77 - 21 * k, ey = 497 + reach; // it leans as it does in the photo
  return `<defs>${DEFS}<clipPath id="pt-clip"><path d="${HEAD}"/></clipPath></defs>
<path class="hgp-cast" d="${HEAD}"/>
<g clip-path="url(#pt-clip)">
  <path d="${HEAD}" fill="url(#pt-back)"/>
  <path d="M118 57H200V72H118Z" fill="url(#pt-toe)"/>
  <path d="M153 183H200.500V416H153Z" fill="url(#pt-floor)"/><path d="M153 183H172V404H153Z" fill="url(#pt-floorx)"/>
  <path d="M153 71L159 66L200 58V183H153Z" fill="url(#pt-pad)"/><path d="M153 183.500H200" stroke="#5F616A" stroke-width="3"/>
  <path d="M118 404H153V416H200V541H118Z" fill="url(#pt-heel)"/>
  <path d="M160 416H200V536L191 527Q170 514 164 494L159 470Z" fill="url(#pt-pad)"/><path d="M160 416H200" stroke="#8E9099" stroke-width="2"/>
  <path d="M159 470L164 494Q170 514 191 527L200 536" fill="none" stroke="#F1F2F5" stroke-width="2"/>
  <path d="M200.500 57V541" stroke="#F0F1F4" stroke-width="2.200" opacity="0.8"/>
  <path d="M218 60Q234 66 233 92V178Q233 190 238 202H241V57Z" fill="url(#pt-rim)"/>
  <path d="M241 390L239 398Q232 408 232 426V500Q232 526 214 538L241 541Z" fill="url(#pt-rim)" opacity="0.85"/>
  <path d="M239 200V396" stroke="#EDEEF2" stroke-width="2.500"/>
  <path d="M118 71H153V405H118Z" fill="url(#pt-top)"/><path d="M118 71.500H153" stroke="#F3F4F7" stroke-width="2"/>
  <path d="M152.500 71V405" stroke="#F4F5F8" stroke-width="2.400"/><path d="M154.800 184V405" stroke="#7E808B" stroke-width="2"/>
  <path d="M118 405H153" stroke="#84868E" stroke-width="3"/>
  <path class="pt-sight" d="M118 298H153" stroke="#0E0E14" stroke-width="9"/>
</g>
<path d="M129 417H160V466Q160 474 152 474H129Z" fill="url(#pt-post)"/>
<path d="M92 441Q62 443 55 466L49 494Q60 474 80 474Q100 476 106 494L112 493Q112 462 92 441Z" fill="url(#pt-elbow)"/>
<path d="M88 441H140Q150 441 150 450V482Q150 491 140 492L106 494Q110 462 88 450Z" fill="url(#pt-arm)"/><path d="M88 441H140Q150 441 150 450V482Q150 491 140 492L106 494Q110 462 88 450Z" fill="url(#pt-armx)"/>
<path d="M90 450H134Q141 450 142 457M90 450Q108 462 110 486" fill="none" stroke="#E6E7EA" stroke-width="1.800" opacity="0.6"/>
<path d="M54 500Q58 482 77 482Q98 483 99 508L${(ex + 26).toFixed(1)} ${ey}H${(ex - 24).toFixed(1)}Z" fill="url(#pt-shaft)"/>
<path d="M50 508Q48 478 77 477Q106 479 103 510" fill="none" stroke="url(#pt-collar)" stroke-width="10" stroke-linecap="round"/>`;
}
