// Every switch in the app (.seg) has one pill that glides to what was picked, and a finger can drag along it: the pill follows, and what is under the
// finger when it lets go is picked. The switches themselves know nothing of this; their buttons only say aria-pressed or aria-selected.
import { h } from './dom.js';
import { haptic } from './sound.js';

const last = new WeakMap(), ON = ':scope > [aria-pressed="true"], :scope > [aria-selected="true"], :scope > [aria-checked="true"]';
function place(seg) {
  if (!seg.isConnected || seg.dataset.glide === 'own' || (seg.classList.contains('has-pill') && !seg.dataset.glide)) return; // (the lesson's tabs move theirs by themselves)
  const on = seg.querySelector(ON); let pill = seg.querySelector(':scope > .pill'); if (!on || !on.offsetWidth) { if (pill) pill.style.opacity = '0'; return; }
  seg.dataset.glide = '1'; seg.classList.add('has-pill'); const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }, was = last.get(seg);
  const put = (p) => { pill.style.width = `${p.w}px`; pill.style.height = `${p.h}px`; pill.style.transform = `translate(${p.x}px, ${p.y}px)`; };
  if (!pill) { pill = h('span', { class: 'pill glide', 'aria-hidden': 'true' }); pill.style.transition = 'none'; put(was || to); seg.prepend(pill); void pill.offsetWidth; pill.style.transition = ''; }
  pill.style.opacity = ''; last.set(seg, to); put(to);
}
const sized = new ResizeObserver((l) => { for (const e of l) { const seg = e.target; if (!seg.isConnected) { sized.unobserve(seg); continue; } const pill = seg.querySelector(':scope > .pill.glide'); if (pill) pill.style.transition = 'none'; place(seg); if (pill) requestAnimationFrame(() => { pill.style.transition = ''; }); } });
const meet = (seg) => { if (!last.has(seg)) { last.set(seg, null); sized.observe(seg); } place(seg); };

export function startGliding(root = document.body) {
  const todo = new Set(); let due = false; const run = () => { due = false; for (const s of todo) meet(s); todo.clear(); }, add = (s) => { todo.add(s); if (!due) { due = true; queueMicrotask(run); } };
  new MutationObserver((list) => {
    for (const m of list) {
      const t = m.target; if (m.type === 'attributes') { const s = t.parentElement; if (s?.classList.contains('seg')) add(s); continue; }
      if (t.classList?.contains('seg')) { if ([...m.addedNodes, ...m.removedNodes].some((n) => !n.classList?.contains('glide'))) add(t); continue; }
      for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.classList.contains('seg')) add(n); else if (n.firstElementChild) for (const s of n.getElementsByClassName('seg')) add(s); }
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'aria-checked'] });
  for (const s of root.getElementsByClassName('seg')) meet(s);

  // dragging along a switch
  let g = null; const at = (e) => { const el = document.elementFromPoint(e.clientX, g.y), b = el?.closest?.('button'); return b?.parentElement === g.seg && !b.disabled ? b : null; };
  root.addEventListener('pointerdown', (e) => { const b = e.target.closest?.('.seg > button'), seg = b?.parentElement; if (!b || e.button || seg.scrollWidth > seg.clientWidth + 2) return; g = { id: e.pointerId, seg, x: e.clientX, y: e.clientY, b, go: false, mine: b.matches('[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]') }; if (g.mine) seg.classList.add('grab'); }, { passive: true });
  root.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id || !g.mine) return; if (!g.go && Math.abs(e.clientX - g.x) < 10) return; g.go = true; const b = at(e); if (!b || b === g.b) return; g.b = b; haptic('select');
    const pill = g.seg.querySelector(':scope > .pill'); if (pill) { pill.style.width = `${b.offsetWidth}px`; pill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`; } for (const x of g.seg.children) x.classList.toggle('over', x === b);
  }, { passive: true });
  const end = (e) => { if (!g || e.pointerId !== g.id) return; const q = g; g = null; q.seg.classList.remove('grab'); for (const x of q.seg.children) x.classList.remove('over'); if (!q.go) return; if (e.type === 'pointerup' && q.b.isConnected && !q.b.matches('[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]')) q.b.click(); else place(q.seg); };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
}
