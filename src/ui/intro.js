// The opening screen (every launch) and the first-run intro (six tap-through scenes and a name step).
// Loud on purpose: colour blocks, a shot tracer, giant numerals. See DESIGN.md, "Sunday broadcast".
// Everything here is illustration; the only real numbers are the tour references in scene 4.
import { gsap } from 'gsap';
import { h, s } from './dom.js';
import { poseSVG, playSwing, POSE_IDS, POSE_INFO } from './poses.js';
import { mountDemoSwing } from './demo3d.js';
import { openFilm } from './openfilm.js';
import { reduced, check } from './sheet.js';
import { phoneSim } from '../util/device.js';
import { haptic } from './sound.js';
import { SWING_REF } from '../data/reference.js';
import { LEVELS } from '../store/rewards.js';

const KEY = 'tourline:intro';
export const introSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } };

// ------------------------------------------------------------------------------------------------
// small kit

/** the wordmark: Low in Bricolage Grotesque, point in Fraunces italic */
export function wordmark(cls = '') {
  return h('span', { class: 'wm ' + cls, role: 'img', 'aria-label': 'Lowpoint' },
    h('span', { class: 'wm-low', 'aria-hidden': 'true' }, 'Low'),
    h('span', { class: 'wm-pt', 'aria-hidden': 'true' }, 'point'));
}

/** wrap each word (and each inline element) in a mask so it can rise into place */
export function splitWords(el) {
  const out = [];
  for (const node of [...el.childNodes]) {
    if (node.nodeType === 3) {
      const parts = node.textContent.split(/(\s+)/);
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.append(document.createTextNode(part)); continue; }
        const inner = h('span', { class: 'wi' }, part);
        frag.append(h('span', { class: 'w' }, inner));
        out.push(inner);
      }
      node.replaceWith(frag);
    } else if (node.nodeType === 1) {
      const wrap = h('span', { class: 'w' });
      node.replaceWith(wrap);
      const inner = h('span', { class: 'wi' });
      inner.append(node);
      wrap.append(inner);
      out.push(inner);
    }
  }
  return out;
}

/** a gold marker stroke behind a word, drawn left to right */
const hl = (...kids) => h('mark', { class: 'hl' }, ...kids);
const em = (t) => h('em', {}, t);

/** a shot tracer on an SVG path: a hot line with a glowing head */
export function tracer(svg, d, { cls = '', w = 2 } = {}) {
  const g = s('g', { class: 'tr ' + cls });
  const glow = s('path', { d, class: 'tr-glow', 'stroke-width': w * 3.2 });
  const line = s('path', { d, class: 'tr-line', 'stroke-width': w });
  const head = s('circle', { r: w * 1.5, class: 'tr-head' });
  g.append(glow, line, head);
  svg.append(g);
  let L = 0;
  const set = (p) => {
    if (!L) L = line.getTotalLength() || 1;
    const off = L * (1 - p);
    line.style.strokeDasharray = glow.style.strokeDasharray = `${L} ${L}`;
    line.style.strokeDashoffset = glow.style.strokeDashoffset = off;
    const pt = line.getPointAtLength(L * p);
    head.setAttribute('cx', pt.x); head.setAttribute('cy', pt.y);
    head.style.opacity = p > 0 && p < 1 ? 1 : 0;
  };
  set(0);
  return {
    g, set,
    /** add the draw to a timeline */
    draw(tl, at, dur = 0.9, ease = 'power2.inOut') {
      const o = { p: 0 };
      tl.to(o, { p: 1, duration: dur, ease, onUpdate: () => set(o.p) }, at);
    },
  };
}

/** rise words into place on a timeline */
export function riseWords(tl, el, at, { stagger = 0.06, dur = 0.8 } = {}) {
  const ws = splitWords(el);
  tl.fromTo(ws, { yPercent: 165, rotate: 3 }, { yPercent: 0, rotate: 0, duration: dur, ease: 'expo.out', stagger }, at);
  const marks = el.querySelectorAll('.hl');
  if (marks.length) tl.fromTo(marks, { '--hl': 0 }, { '--hl': 1, duration: 0.55, ease: 'power3.out' }, `>-0.2`);
  return ws;
}

function scramble(el, to, { dur = 0.9, digits = '0123456789' } = {}) {
  const o = { p: 0 };
  return gsap.to(o, {
    p: 1, duration: dur, ease: 'none',
    onUpdate: () => {
      const keep = Math.floor(o.p * to.length);
      let txt = to.slice(0, keep);
      for (let i = keep; i < to.length; i++) txt += /[0-9]/.test(to[i]) ? digits[(Math.random() * digits.length) | 0] : to[i];
      el.textContent = txt;
    },
    onComplete: () => { el.textContent = to; },
  });
}

// ------------------------------------------------------------------------------------------------
// the opening screen

/** The opening film (openfilm.js) with the name at the end. short: from the strike on, for every launch after the first. */
export function splash(root, { onDone, short = false }) {
  const mark = wordmark('wm-xl'), tag = h('p', { class: 'sp-tag' }, 'Your swing, read frame by frame.'), lock = h('div', { class: 'sp-lock' }, mark, tag), shade = h('div', { class: 'sp-shade' });
  const el = h('div', { class: 'splash', role: 'img', 'aria-label': 'Lowpoint' }, shade, lock); root.append(el);
  const letters = [mark.querySelector('.wm-low'), mark.querySelector('.wm-pt')];
  gsap.set(letters, { yPercent: 112 }); gsap.set(tag, { opacity: 0, y: 10 }); gsap.set(shade, { opacity: 0 });
  let finished = false, film = null, tl = null;
  const finish = () => {
    if (finished) return; finished = true; tl?.kill(); onDone && onDone();
    // a beat before the wipe, so the home screen's first paint under the curtain doesn't stall it
    gsap.fromTo(el, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: reduced() ? 0.2 : 0.65, delay: 0.15, ease: 'expo.inOut', onComplete: () => { film?.stop(); el.remove(); } });
  };
  el.addEventListener('pointerdown', finish, { once: true });
  const name = () => { tl = gsap.timeline().to(shade, { opacity: 1, duration: 0.5 }, 0).to(letters, { yPercent: 0, duration: 0.75, stagger: 0.1, ease: 'expo.out' }, 0.05).to(tag, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 0.35); };
  if (reduced()) { // the last picture and the name, still
    el.prepend(h('img', { class: 'sp-film', alt: '', src: `demo/open-${innerHeight >= innerWidth ? 'p' : 'l'}.jpg` })); gsap.set(shade, { opacity: 1 }); gsap.set(letters, { yPercent: 0 }); gsap.set(tag, { opacity: 1, y: 0 });
    tl = gsap.timeline({ onComplete: finish }).to({}, { duration: 2 });
  } else film = openFilm(el, { short, onName: name, onEnd: finish });
  return { skip: finish };
}

// ------------------------------------------------------------------------------------------------
// the intro scenes. Each returns { el, theme, enter(tl), stop }

function frame(theme, art, copy) {
  return h('section', { class: `scene scene-${theme}` }, h('div', { class: 'scene-art' }, art), h('div', { class: 'scene-copy' }, copy));
}

function copyBlock({ kicker, shout, voice, detail }) {
  const k = h('p', { class: 'kicker' }, ...[].concat(kicker));
  const sh = h('h2', { class: 'shout' }, shout);
  const v = h('p', { class: 'voice' }, ...voice);
  const d = detail ? h('p', { class: 'detail' }, detail) : null;
  return { nodes: [k, sh, v, d].filter(Boolean), k, sh, v, d };
}

function animateCopy(tl, c, at) {
  tl.from(c.k, { opacity: 0, x: -12, duration: 0.5, ease: 'power2.out' }, at);
  riseWords(tl, c.sh, at + 0.08, { stagger: 0.07, dur: 0.85 });
  riseWords(tl, c.v, at + 0.32, { stagger: 0.05, dur: 0.8 });
  if (c.d) tl.from(c.d, { opacity: 0, y: 14, duration: 0.6, ease: 'power2.out' }, at + 0.75);
}

/** the real 3D swing over a drawn figure: the figure plays until the 3D's first frame, then fades out */
function live3d(host, { onPos, onFirst } = {}) {
  const box = h('div', { class: 'demo3d-box intro3d', 'aria-hidden': 'true' });
  host.append(box);
  let d = null, dead = false;
  mountDemoSwing(box, { onPos, onFirstFrame: () => { if (dead) return; host.classList.add('has3d'); onFirst?.(); } })
    .then((x) => { if (dead) x.stop(); else d = x; }).catch(() => {});
  return () => { dead = true; d?.stop(); box.remove(); };
}

// 1. the idea: a golfer swings and the tracer flies
function sceneIdea() {
  const fig = poseSVG('P1', { cls: 'live big' });
  fig.setAttribute('overflow', 'visible');
  const tr = tracer(fig, 'M64 147C96 58 132 -6 200 -40', { cls: 'tr-fig', w: 1.6 });
  const c = copyBlock({
    kicker: [h('span', { class: 'rec' }, '●'), ' REC · LOWPOINT'],
    shout: 'Your swing.',
    voice: ['Measured like a ', hl(em('tour pro’s')), '.'],
    detail: 'Film it on your phone. Lowpoint reads every frame.',
  });
  const art = h('div', { class: 'art-fig' }, fig);
  const el = frame('cobalt', art, c.nodes);
  let stop = () => {}, stop3d = () => {};
  return {
    el, theme: 'dark',
    enter(tl) {
      tl.from(fig, { opacity: 0, scale: 0.92, transformOrigin: '50% 100%', duration: 0.8, ease: 'expo.out' }, 0);
      animateCopy(tl, c, 0.15);
      if (reduced()) { tr.set(1); return; }
      stop3d = live3d(art, { onFirst: () => stop() });
      stop = playSwing(fig, {
        trail: true,
        onPos: (i) => {
          if (i === 6) { // impact: the ball leaves on its tracer
            const t2 = gsap.timeline();
            tr.draw(t2, 0, 0.55, 'power2.out');
            t2.to(tr.g, { opacity: 0, duration: 0.4 }, 1.1).set(tr.g, { opacity: 1 }).add(() => tr.set(0));
          }
        },
      });
    },
    stop: () => { stop(); stop3d(); },
  };
}

// 2. film it: 240 counts up, two cameras find their spots
function sceneFilm() {
  const num = h('span', { class: 'mega num' }, '30');
  const unit = h('span', { class: 'mega-unit' }, 'FPS');
  const map = s('svg', { viewBox: '0 0 300 220', class: 'cam-map', 'aria-hidden': 'true' });
  // top-down: the golfer, the ball, the target line, two phones and their sight lines
  map.append(
    s('path', { d: 'M20 150H290', class: 'cm-target' }),
    s('text', { x: 286, y: 142, class: 'cm-lbl', 'text-anchor': 'end' }, 'TARGET'),
    s('ellipse', { cx: 150, cy: 112, rx: 22, ry: 13, class: 'cm-body' }),
    s('circle', { cx: 150, cy: 112, r: 8, class: 'cm-head' }),
    s('circle', { cx: 150, cy: 150, r: 4.5, class: 'cm-ball' }),
  );
  const sight1 = s('path', { d: 'M150 40V96', class: 'cm-sight' });
  const sight2 = s('path', { d: 'M32 150H128', class: 'cm-sight' });
  const phone = (x, y, rot, label, lx, ly, anchor) => {
    const g = s('g', { class: 'cm-phone', transform: `translate(${x} ${y}) rotate(${rot})` },
      s('rect', { x: -9, y: -15, width: 18, height: 30, rx: 4 }),
      s('circle', { cx: 0, cy: -9, r: 2.4, class: 'cm-rec' }));
    const t = s('text', { x: lx, y: ly, class: 'cm-lbl', 'text-anchor': anchor }, label);
    return [g, t];
  };
  const [p1, l1] = phone(150, 24, 180, 'FACE ON', 172, 28, 'start');
  const [p2, l2] = phone(18, 150, 90, 'DOWN THE LINE', 10, 182, 'start');
  map.append(sight1, sight2, p1, l1, p2, l2);
  const c = copyBlock({ kicker: '1  ·  FILM IT', shout: 'Shoot slow-mo.', voice: ['Face on and ', em('down the line'), '.'], detail: '240 fps keeps the club sharp through impact. Every iPhone since the iPhone 6 films it.' });
  const el = frame('sulfur', h('div', { class: 'art-film' }, h('div', { class: 'mega-wrap' }, num, unit), map), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      const o = { v: 30 };
      tl.from(num, { yPercent: 40, opacity: 0, duration: 0.6, ease: 'expo.out' }, 0)
        .to(o, { v: 240, duration: 1.3, ease: 'power3.out', onUpdate: () => { num.textContent = String(Math.round(o.v)); } }, 0.1)
        .from(unit, { opacity: 0, x: -10, duration: 0.5 }, 0.5)
        .from([p1, p2], { opacity: 0, scale: 0.4, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.5)', stagger: 0.15 }, 0.5)
        .from([l1, l2], { opacity: 0, duration: 0.4, stagger: 0.15 }, 0.8)
        .fromTo([sight1, sight2], { strokeDashoffset: 120 }, { strokeDashoffset: 0, duration: 0.8, ease: 'power2.out', stagger: 0.15 }, 0.7);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 3. see it in 3D: the figure swings with its plane, the P-number flips
function sceneSee() {
  const fig = poseSVG('P1', { cls: 'live big' });
  const pBig = h('span', { class: 'p-big num' }, 'P1');
  const pName = h('span', { class: 'p-name' }, POSE_INFO.P1[0]);
  const plane = h('div', { class: 'plane-band', 'aria-hidden': 'true' });
  const c = copyBlock({ kicker: '2  ·  SEE IT', shout: 'P1 → P10.', voice: ['Ten positions, ', em('address'), ' to finish.'], detail: 'Body and club rebuilt in 3D, with your swing plane and hand path.' });
  const art = h('div', { class: 'art-see' }, h('div', { class: 'p-stack' }, pBig, pName), plane, fig);
  const el = frame('ink', art, c.nodes);
  let stop = () => {}, stop3d = () => {};
  const showP = (id) => {
    pBig.textContent = id; pName.textContent = POSE_INFO[id][0];
    gsap.fromTo(pBig, { yPercent: 30, opacity: 0.2 }, { yPercent: 0, opacity: 1, duration: 0.25, ease: 'power2.out' });
  };
  return {
    el, theme: 'dark',
    enter(tl) {
      tl.from(plane, { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'expo.out' }, 0)
        .from(fig, { opacity: 0, x: 30, duration: 0.8, ease: 'expo.out' }, 0.1)
        .from([pBig, pName], { opacity: 0, y: 30, duration: 0.7, ease: 'expo.out', stagger: 0.08 }, 0.2);
      animateCopy(tl, c, 0.25);
      if (reduced()) return;
      let svgOn = true;
      stop3d = live3d(art, { onFirst: () => { svgOn = false; stop(); }, onPos: showP });
      stop = playSwing(fig, { trail: true, onPos: (i) => { if (svgOn) showP(POSE_IDS[i]); } });
    },
    stop: () => { stop(); stop3d(); },
  };
}

// 4. against the best: a leaderboard, with you still to post a number
function sceneBest() {
  const ref = SWING_REF.thoraxRot;
  const rows = [
    { pos: '1', name: 'POWER', val: `≈${ref.power.P4.mean}°` },
    { pos: '2', name: 'CLASSIC', val: `≈${ref.classic.P4.mean}°` },
    { pos: '–', name: 'TOUR RANGE', val: `${ref.byP.P4.lo}–${ref.byP.P4.hi}°` },
    { pos: '?', name: 'YOU', val: '???', you: true },
  ];
  const vals = [];
  const rowEls = rows.map((r) => {
    const v = h('span', { class: 'lb-val num' }, r.you ? '???' : '');
    if (!r.you) vals.push([v, r.val]);
    return h('div', { class: 'lb-row' + (r.you ? ' you' : '') }, h('span', { class: 'lb-pos num' }, r.pos), h('span', { class: 'lb-name' }, r.name), v);
  });
  const board = h('div', { class: 'board', role: 'table', 'aria-label': 'Chest turn at the top: power model about ' + ref.power.P4.mean + ' degrees, classic model about ' + ref.classic.P4.mean + ', tour range ' + ref.byP.P4.lo + ' to ' + ref.byP.P4.hi + ', you to be measured' },
    h('div', { class: 'lb-head' }, h('span', {}, 'P4 · TOP'), h('span', {}, 'CHEST TURN')),
    ...rowEls,
    h('div', { class: 'lb-foot' }, 'Model values are estimates from tour swing footage.'));
  const c = copyBlock({ kicker: '3  ·  MEASURE UP', shout: 'You vs. the tour.', voice: ['Every number next to ', em('the best'), '.'], detail: 'The tour range and two model swings, at every position.' });
  const el = frame('gold', h('div', { class: 'art-best' }, board), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      tl.from(board, { y: 40, rotate: -3, opacity: 0, duration: 0.8, ease: 'expo.out' }, 0)
        .from(rowEls, { x: -30, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.09 }, 0.25);
      vals.forEach(([v, to], i) => tl.add(scramble(v, to, { dur: 0.7 }), 0.45 + i * 0.12));
      tl.fromTo(rowEls[3], { backgroundColor: 'rgba(255, 74, 31,0)' }, { backgroundColor: 'rgba(255, 74, 31,1)', duration: 0.3, repeat: 3, yoyo: true }, 1.2)
        .set(rowEls[3], { clearProps: 'backgroundColor' });
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 5. fix it: the score, then the first fix as the lesson shows it: the number slides into the tour range
function sceneFix() {
  const R = 54, C = 2 * Math.PI * R, ref = SWING_REF.leadElbow.byP.P4, bent = 41, better = Math.round(ref.mean) + 4, top = 50;
  const arc = s('circle', { cx: 70, cy: 70, r: R, class: 'ring-arc', 'stroke-dasharray': `${C} ${C}`, 'stroke-dashoffset': C, transform: 'rotate(-90 70 70)' });
  const ring = s('svg', { viewBox: '0 0 140 140', 'aria-hidden': 'true' }, s('circle', { cx: 70, cy: 70, r: R, class: 'ring-track' }), arc);
  const score = h('b', { class: 'if-score' }, '0');
  const val = h('b', { class: 'if-v' }, `${bent}°`), dot = h('i', { class: 'if-dot' }), done = h('span', { class: 'if-in' }, 'In the tour range');
  const at = (v) => `${(v / top) * 100}%`;
  const line = h('div', { class: 'if-line' }, h('i', { class: 'if-tour', style: { left: at(ref.lo), width: at(ref.hi - ref.lo) } }), dot, h('span', { class: 'if-tl', style: { left: at((ref.lo + ref.hi) / 2) } }, 'Tour'));
  dot.style.left = at(bent);
  const first = h('div', { class: 'if-card if-first' },
    h('div', { class: 'if-hd' }, h('div', {}, h('span', { class: 'if-k' }, 'Your first fix'), h('b', { class: 'if-t' }, 'Lead arm bends at the top')), h('div', { class: 'if-ring' }, ring, score)),
    h('div', { class: 'if-nums' }, val, done), line,
    h('p', { class: 'if-drill' }, h('b', {}, 'Drill '), 'Half swings, a towel under the lead arm.'));
  const second = h('div', { class: 'if-card if-next' }, h('span', { class: 'if-n' }, '2'), h('b', {}, 'Tempo'), h('span', {}, 'Count 1-2-3, then hit'));
  const c = copyBlock({ kicker: '4  ·  FIX IT', shout: '1 to 3 fixes.', voice: ['The ones that matter most, ', em('a drill'), ' for each.'], detail: 'One at a time, then a 2-week plan of short daily sessions.' });
  const el = frame('sulfur', h('div', { class: 'art-lesson', 'aria-hidden': 'true' }, first, second), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      const o = { v: 0 }, m = { v: bent };
      tl.from(first, { y: 46, opacity: 0, duration: 0.7, ease: 'expo.out' }, 0)
        .from(second, { y: 46, opacity: 0, duration: 0.7, ease: 'expo.out' }, 0.14)
        .to(o, { v: 78, duration: 1.2, ease: 'power3.out', onUpdate: () => { score.textContent = String(Math.round(o.v)); arc.setAttribute('stroke-dashoffset', C * (1 - o.v / 100)); } }, 0.2)
        .to(m, { v: better, duration: 1.1, ease: 'power2.inOut', onUpdate: () => { val.textContent = `${Math.round(m.v)}°`; dot.style.left = at(m.v); first.classList.toggle('in', m.v <= ref.hi); } }, 1.5)
        .from(done, { opacity: 0, x: -8, duration: 0.4, ease: 'power2.out' }, 2.4);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 6. keep at it: seven days tick off, the streak counts with them, and the level climbs
function sceneStreak() {
  const flameSvg = s('svg', { viewBox: '0 0 120 150', class: 'is-flame', 'aria-hidden': 'true' },
    s('path', { class: 'fl-outer', d: 'M62 6c6 30 50 46 50 92a52 52 0 0 1-104 0c0-22 12-38 24-46 2 16 10 26 19 30-6-34 3-58 11-76z' }),
    s('path', { class: 'fl-inner', d: 'M60 62c4 16 26 26 26 50a26 26 0 0 1-52 0c0-12 6-20 12-24 1 8 5 13 10 15-3-17 1-30 4-41z' }));
  const days = h('b', { class: 'is-n' }, '0');
  const week = h('div', { class: 'is-week' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', {}, h('i', {}, check()), d)));
  const ticks = [...week.querySelectorAll('i')], AT = 2, step = 100 / (LEVELS.length - 1);
  const fill = h('i', { class: 'is-fill' }), xp = h('span', { class: 'is-xp' }, '+100 XP');
  const stops = LEVELS.map((_, i) => h('i', { class: 'is-stop' + (i <= AT ? ' on' : ''), style: { left: `${i * step}%` } }));
  const climb = h('div', { class: 'is-climb' }, h('div', { class: 'is-now' }, h('b', {}, LEVELS[AT][0]), xp), h('div', { class: 'is-track' }, fill, ...stops), h('div', { class: 'is-ends' }, h('span', {}, LEVELS[0][0]), h('span', {}, LEVELS[LEVELS.length - 1][0])));
  fill.style.width = `${AT * step}%`;
  const c = copyBlock({ kicker: '5  ·  KEEP AT IT', shout: 'Streaks and levels.', voice: ['Film again and see ', em('what changed'), '.'], detail: `Tick off drills, keep the streak, climb from ${LEVELS[0][0]} to ${LEVELS[LEVELS.length - 1][0]}.` });
  const el = frame('paper', h('div', { class: 'art-climb', 'aria-hidden': 'true' }, h('div', { class: 'is-top' }, flameSvg, days, h('span', { class: 'is-lbl' }, 'day', h('br'), 'streak')), week, climb), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      tl.from(flameSvg, { scale: 0.2, opacity: 0, transformOrigin: '50% 100%', duration: 0.7, ease: 'back.out(2)' }, 0)
        .to(flameSvg.querySelector('.fl-inner'), { scaleY: 1.12, transformOrigin: '50% 100%', duration: 0.35, repeat: 7, yoyo: true, ease: 'sine.inOut' }, 0.5);
      ticks.forEach((k, i) => tl.from(k.firstChild, { scale: 0, opacity: 0, duration: 0.35, ease: 'back.out(2.6)' }, 0.35 + i * 0.15)
        .fromTo(k, { backgroundColor: 'rgba(11, 11, 12, 0.08)' }, { backgroundColor: '#EE6A3C', duration: 0.18 }, 0.35 + i * 0.15)
        .add(() => { days.textContent = String(i + 1); }, 0.4 + i * 0.15));
      tl.from(climb, { opacity: 0, y: 14, duration: 0.5, ease: 'power2.out' }, 0.7)
        .from(fill, { width: 0, duration: 0.9, ease: 'power2.inOut' }, 1.3)
        .from(xp, { opacity: 0, y: 12, scale: 0.7, duration: 0.45, ease: 'back.out(2.4)' }, 2);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 7. you: name and hand
function sceneYou({ name, hand, onFinish }) {
  const input = h('input', { class: 'name-in', type: 'text', placeholder: 'Your first name', autocomplete: 'given-name', 'aria-label': 'Your first name', maxlength: 24, value: name || '' });
  let side = hand || 'right';
  const segBtn = (v, label) => h('button', { type: 'button', class: 'hand-btn' + (side === v ? ' on' : ''), 'aria-pressed': String(side === v), onclick: (e) => { side = v; e.currentTarget.parentElement.querySelectorAll('.hand-btn').forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); } }, label);
  const go = h('button', { type: 'submit', class: 'tee-btn' }, h('span', {}, 'Tee it up'), h('span', { class: 'tee-arrow', 'aria-hidden': 'true' }, '→'));
  const form = h('form', { class: 'you-form', onsubmit: (e) => { e.preventDefault(); onFinish({ name: input.value.trim().slice(0, 24), hand: side }); } },
    h('label', { class: 'you-lbl' }, h('span', { class: 'kicker' }, 'LAST THING'), h('span', { class: 'shout you-q' }, 'What do we call you?')),
    input,
    h('div', { class: 'hand-seg', role: 'group', 'aria-label': 'Which way do you swing?' }, segBtn('right', 'Right-handed'), segBtn('left', 'Left-handed')),
    go,
    h('p', { class: 'you-free' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'Your first lesson is on us.'));
  // on wide screens the golfer swings beside the form (the same dressed 3D golfer as the first scene)
  const art = h('div', { class: 'you-art', 'aria-hidden': 'true' });
  const el = h('section', { class: 'scene scene-cobalt scene-you' }, form, art);
  let stop = () => {};
  return {
    el, theme: 'dark', last: true,
    enter(tl) {
      if (!reduced() && window.matchMedia('(min-width: 900px)').matches) { stop = live3d(art); tl.from(art, { opacity: 0, x: 40, duration: 0.9, ease: 'expo.out' }, 0.1); }
      tl.from(form.querySelectorAll('.kicker, .you-q'), { yPercent: 60, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0)
        .from(input, { scaleX: 0.3, opacity: 0, transformOrigin: '0% 50%', duration: 0.7, ease: 'expo.out' }, 0.2)
        .from([form.querySelector('.hand-seg'), go, form.querySelector('.you-free')], { y: 20, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.08 }, 0.35)
        .add(() => { if (!phoneSim && window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true }); }, 0.6);
    },
    stop: () => stop(),
  };
}

// ------------------------------------------------------------------------------------------------
// the story player

export function intro(root, { name, hand, onDone, start = 0 }) {
  const finishIntro = (who) => { markSeen(); cleanup(); haptic('success'); onDone && onDone(who); };
  const makers = [sceneIdea, sceneFilm, sceneSee, sceneBest, sceneFix, sceneStreak, () => sceneYou({ name, hand, onFinish: finishIntro })];
  const STORY = makers.length - 1; // the last scene is the form, not a story page
  const SECS = 6.5;
  const bars = h('div', { class: 'story-bars', 'aria-hidden': 'true' }, Array.from({ length: STORY }, () => h('i', {}, h('b'))));
  const skip = h('button', { type: 'button', class: 'story-skip', onclick: (e) => { e.stopPropagation(); show(STORY, 1); } }, 'Skip');
  const prevB = h('button', { type: 'button', class: 'story-nav prev', 'aria-label': 'Previous', onclick: (e) => { e.stopPropagation(); show(cur - 1, -1); } }, '←');
  const nextB = h('button', { type: 'button', class: 'story-nav next', 'aria-label': 'Next', onclick: (e) => { e.stopPropagation(); show(cur + 1, 1); } }, '→');
  const stage = h('div', { class: 'story-stage', 'aria-live': 'polite' });
  const wipe = h('div', { class: 'story-wipe', 'aria-hidden': 'true' });
  const el = h('div', { class: 'story', role: 'region', 'aria-label': 'Welcome to Lowpoint' }, stage, wipe, h('div', { class: 'story-top' }, bars, skip), prevB, nextB);
  root.append(el);

  let cur = -1, scene = null, tl = null, barTween = null, holdT = 0, held = false, downX = 0, downY = 0, downAt = 0;

  function show(n, dir = 1) {
    n = Math.max(0, Math.min(STORY, n));
    if (n === cur) return;
    const old = scene;
    cur = n;
    scene = makers[n]();
    el.dataset.tone = scene.theme;
    el.classList.toggle('on-last', !!scene.last);
    stage.append(scene.el);
    // bars: past full, current fills, future empty
    [...bars.children].forEach((b, i) => gsap.set(b.firstChild, { scaleX: i < n ? 1 : 0 }));
    if (barTween) barTween.kill();
    if (n < STORY && !reduced()) {
      barTween = gsap.to(bars.children[n].firstChild, { scaleX: 1, duration: SECS, ease: 'none', onComplete: () => show(cur + 1, 1) });
    }
    if (tl) tl.kill();
    tl = gsap.timeline();
    if (old) {
      // the new scene wipes in behind a tracer edge
      const from = dir > 0 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)';
      if (reduced()) {
        gsap.fromTo(scene.el, { opacity: 0 }, { opacity: 1, duration: 0.25, onComplete: () => { old.stop(); old.el.remove(); } });
      } else {
        const nu = scene;
        gsap.fromTo(nu.el, { clipPath: from }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.62, ease: 'expo.inOut', onComplete: () => { old.stop(); old.el.remove(); gsap.set(nu.el, { clearProps: 'clipPath' }); } });
        gsap.fromTo(wipe, { left: dir > 0 ? '100%' : '0%', opacity: 1 }, { left: dir > 0 ? '0%' : '100%', duration: 0.62, ease: 'expo.inOut', onComplete: () => gsap.set(wipe, { opacity: 0 }) });
        gsap.fromTo(old.el, { x: 0 }, { x: dir > 0 ? '-12%' : '12%', duration: 0.62, ease: 'expo.inOut' });
      }
    }
    scene.enter(tl);
    if (old) tl.delay(reduced() ? 0 : 0.22);
    if (reduced()) tl.progress(1);
    prevB.disabled = n === 0;
    nextB.hidden = n >= STORY;
  }

  // tap: left third back, elsewhere forward. Hold to pause. Swipe either way.
  const onDown = (e) => {
    if (scene?.last || e.target.closest('button, input, a, form')) return;
    downX = e.clientX; downY = e.clientY; downAt = performance.now();
    holdT = setTimeout(() => { held = true; barTween && barTween.pause(); tl && tl.pause(); }, 260);
  };
  const onUp = (e) => {
    if (scene?.last || e.target.closest('button, input, a, form')) return;
    clearTimeout(holdT);
    if (held) { held = false; barTween && barTween.resume(); tl && tl.resume(); return; }
    if (!downAt) return;
    const dx = e.clientX - downX, dy = e.clientY - downY;
    downAt = 0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      if (e.clientX < window.innerWidth / 3) show(cur - 1, -1); else show(cur + 1, 1);
    }
  };
  const onKey = (e) => {
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(cur + 1, 1); }
    else if (e.key === 'ArrowLeft') show(cur - 1, -1);
    else if (e.key === 'Escape') show(STORY, 1);
  };
  const onVis = () => { if (document.hidden) { barTween && barTween.pause(); } else if (!held) { barTween && barTween.resume(); } };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', () => { clearTimeout(holdT); held = false; downAt = 0; barTween && barTween.resume(); tl && tl.resume(); });
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  function cleanup() {
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (barTween) barTween.kill();
    if (tl) tl.kill();
    if (scene) scene.stop();
    gsap.to(el, { opacity: 0, scale: 1.04, duration: reduced() ? 0.15 : 0.45, ease: 'power2.in', onComplete: () => el.remove() });
  }
  show(start, 1);
  return { dispose: () => { window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); barTween && barTween.kill(); tl && tl.kill(); scene && scene.stop(); el.remove(); } };
}
