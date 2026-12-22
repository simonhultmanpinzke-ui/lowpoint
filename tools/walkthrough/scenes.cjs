// The walk through the app, scene by scene. X is what film.cjs gives: the finger (tap, drag, rest), the words beside the phone
// (say), the clock (wait) and the page itself (fr). `before` puts the app where a scene starts when the film starts there.
const openSample = async (X) => { await X.go('library'); await X.p.waitForTimeout(600); await X.fr.getByRole('button', { name: 'Sample swing' }).click(); await X.fr.waitForSelector('.st', { timeout: 60000 }); await X.p.waitForTimeout(3500); };
const openStudio = async (X) => { await openSample(X); await X.fr.locator('.st-out').click(); await X.p.waitForTimeout(1500); };
const item = (X, t) => X.fr.locator('.st-menu .st-item', { hasText: t }).first();
const pos = (X, id) => X.fr.locator(`.st-spots [data-p="${id}"]`);
const pane = async (X, id) => X.fr.locator(`.st-pane[data-kind="${id}"]`).first().boundingBox();
/** the phone on its side stands a little higher, with the words under it */
const LOW = -46;

module.exports = [
  {
    name: 'home', async run(X) {
      await X.say('Film a swing.<br>See what to fix.', 'Lowpoint films, tracks and explains your swing, on your iPhone.'); await X.wait(1900);
      await X.tap(X.fr.getByRole('button', { name: 'Library', exact: true })); await X.wait(700);
    },
  },
  {
    name: 'sample', before: (X) => X.go('library'), async run(X) {
      await X.say('Start with the<br>sample swing', 'A computer-made golfer, filmed from two sides. Everything works on it, before you film anything.'); await X.wait(900);
      await X.tap(X.fr.getByRole('button', { name: 'Sample swing' })); await X.live(async () => { await X.fr.waitForSelector('.st', { timeout: 60000 }); await X.p.waitForTimeout(3500); }); await X.wait(500);
    },
  },
  {
    name: 'lesson', before: openSample, async run(X) {
      await X.say('The clubhead,<br>traced', 'Blue going back, orange coming down, through the middle of the clubhead. Shoulders, hips, arms and legs are marked on every frame.');
      await X.tap(pos(X, 'P1')); await X.wait(200); await X.tap('.st-play'); await X.rest(); await X.wait(7600); await X.tap('.st-play', 300); await X.rest();
    },
  },
  {
    name: 'grow', before: openSample, async run(X) {
      await X.say(''); await X.p.evaluate(() => window.__w.mark(0)); await X.tap('.st-out'); await X.rest(); await X.wait(300); await X.slide(0, LOW);
      await X.say('Video and 3D, side by side', 'One clock for both. Scrub, step a frame at a time, or play at an eighth of the speed.', true);
      await X.track(null, 0.5, 1700); await X.tap('.st-play'); await X.rest(); await X.wait(2600); await X.tap('.st-play', 300); await X.wait(200);
    },
  },
  {
    name: 'turn', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      const r = await pane(X, '3d'), y = r.y + r.height * 0.42; await X.say('Turn the golfer any way you like', 'A smooth 3D golfer from two cameras, or from one.', true);
      await X.drag([[r.x + r.width * 0.72, y], [r.x + r.width * 0.36, y - 10], [r.x + r.width * 0.2, y + 24], [r.x + r.width * 0.72, y]], 3600); await X.rest(); await X.wait(300);
    },
  },
  {
    name: 'looks', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      const look = () => X.fr.locator('.st-pane[data-kind="3d"] .st-pick-b').nth(1);
      await X.say('Figure, skeleton or see-through', 'Shoulder and hip lines show how far each has turned.', true);
      await X.tap(look()); await X.wait(350); await X.tap(item(X, 'Skeleton')); await X.wait(1300); await X.tap(look()); await X.wait(300); await X.tap(item(X, 'See-through')); await X.wait(1300); await X.tap(look()); await X.wait(250); await X.tap(item(X, 'Figure')); await X.wait(400);
    },
  },
  {
    name: 'overlays', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      const menu = X.fr.locator('.st-icons button').first(); await X.say('Choose what is drawn on the swing', 'Club path, hand path, slide and sway, swing plane, skeleton.', true);
      await X.tap(menu); await X.wait(500); await X.tap(item(X, 'hand path')); await X.wait(500); await X.tap(menu, 380); await X.wait(350); await X.tap(item(X, 'slide and sway')); await X.wait(1500);
      await X.tap(menu, 380); await X.wait(200); await X.tap(item(X, 'hand path'), 350); await X.wait(200); await X.tap(menu, 350); await X.wait(200); await X.tap(item(X, 'slide and sway'), 350); await X.wait(200);
    },
  },
  {
    name: 'sequence', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      await X.say('Your kinematic sequence', 'How fast hips, torso, arm and club turn, and the order they peak in.', true);
      await X.tap('.st-lay'); await X.wait(350); await X.tap(item(X, 'Three')); await X.wait(700);
      await X.track(null, 0.36, 900); await X.track(0.36, 0.7, 2600); await X.track(0.7, 0.645, 700); await X.rest(); await X.wait(600);
      await X.tap(X.fr.locator('.st-tog[aria-label="Frames of the swing"]')); await X.wait(1800); await X.tap(X.fr.locator('.st-tog[aria-label="Frames of the swing"]')); await X.wait(200);
      await X.tap('.st-lay', 380); await X.wait(250); await X.tap(item(X, 'Two'), 380); await X.wait(300);
    },
  },
  {
    name: 'numbers', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      await X.say('Every number, at every frame', 'Green is inside the tour range, orange just outside, red well outside.', true);
      await X.track(null, 0.52, 900); await X.wait(300); await X.track(0.52, 0.645, 1700); await X.wait(300);
      await X.tap(X.fr.locator('.st-num').first()); await X.wait(2100); await X.tap(X.fr.locator('.sheet-x, .sheet [aria-label="Close"]').first()); await X.wait(500);
    },
  },
  {
    name: 'draw', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      await X.say('Draw on it', 'Arrows, boxes, curved arrows, circles and words, over the video and the 3D golfer.', true);
      await X.tap('.st-compass'); await X.wait(400); const c = await pane(X, X.camKey || 'cam'), d = await pane(X, '3d');
      await X.drag([[c.x + c.width * 0.86, c.y + c.height * 0.3], [c.x + c.width * 0.62, c.y + c.height * 0.44]], 800); await X.tap(X.fr.locator('[data-tool="circle"]')); await X.drag([[d.x + d.width * 0.5, d.y + d.height * 0.3], [d.x + d.width * 0.5 + 74, d.y + d.height * 0.3 + 26]], 900);
      await X.wait(900); await X.tap(X.fr.locator('.st-word', { hasText: 'Clear' })); await X.tap('.st-compass', 380); await X.wait(200);
    },
  },
  {
    name: 'compare', before: async (X) => { await openStudio(X); X.st.shiftY = LOW; }, async run(X) {
      await X.say('Your swing, fixed', 'Orange is your own swing with the lesson’s fixes in it. Not someone else’s.', true);
      await X.track(null, 0.52, 1100); await X.tap('.st-cmp'); await X.wait(400); await X.tap(item(X, 'The fix over your swing')); await X.rest(); await X.wait(1700); await X.track(0.52, 0.3, 1200); await X.tap('.st-play'); await X.rest(); await X.wait(4200); await X.tap('.st-play', 300);
      await X.tap('.st-cmp', 380); await X.wait(250); await X.tap(item(X, 'Your swing')); await X.wait(200);
      await X.tap('.st-out'); await X.say(''); await X.slide(0, 0, 500); await X.wait(500);
    },
  },
  {
    name: 'fixes', before: openSample, async run(X) {
      await X.say('One thing at<br>a time', 'The lesson names what to work on, why it matters, and the drill for it.'); await X.rest();
      const y = await X.fr.evaluate(() => document.querySelector('.focus')?.getBoundingClientRect().top + scrollY - 130); await X.scroll(y, 1300); await X.wait(2400); await X.scroll(y + 520, 1500); await X.wait(1500);
    },
  },
  {
    name: 'end', before: openSample, async run(X) {
      await X.say('Every position,<br>P1 to P10', 'All the measurements behind the lesson, against tour ranges.'); await X.scroll(0, 700);
      await X.tap(X.fr.getByRole('tab', { name: 'Numbers' })); await X.rest(); await X.wait(900); await X.scroll(620, 1500); await X.wait(1900); await X.scroll(0, 600);
      await X.say('Try it now', `In the app: Library, then Sample swing.`); await X.go('library'); await X.wait(3000);
    },
  },
];
