// the 3D stage itself on a kept analysis
import { Viewer3D } from '../../../src/ui/viewer3d.js';
const dec = (s) => JSON.parse(s, (k, v) => (v === '__NaN' ? NaN : v === '__Inf' ? Infinity : v === '__-Inf' ? -Infinity : v));
window.__go = async (name, W = 393, H = 640, o = {}) => {
  const R = dec(await (await fetch('results/' + name + '.json')).text()); window.R = R;
  document.body.innerHTML = '<div id="v" style="position:relative;width:' + W + 'px;height:' + H + 'px;background:#000"></div>';
  const st = document.createElement('style'); st.textContent = 'canvas{display:block;width:100%;height:100%}'; document.head.append(st);
  const v = (window.V = new Viewer3D(document.getElementById('v'), { hand: R.hand, kind: R.kind, heightM: R.heightM })); v.setData(R); if (o.layers) v.setLayers(o.layers); if (o.style) v.setStyle(o.style); if (o.pad) v.setPad(...o.pad);
  const T = R.fused.t, at = (e) => { let i = 0; while (i < T.length - 2 && T[i + 1] <= e.t) i++; const x = i + (e.t - T[i]) / (T[i + 1] - T[i] || 1); return Math.abs(x - e.k) <= 1 ? x : e.k; };
  window.__shot = (P, view, style, layers) => { if (style) v.setStyle(style); if (layers) v.setLayers(layers); v.setPreset(view, false); v.setFrame(typeof P === 'string' ? at(R.P[P]) : P); return v.snapshot().toDataURL('image/png'); };
  return Object.fromEntries(Object.entries(R.P).map(([a, b]) => [a, b.k]));
};
