import { boot } from './ui/app.js';

// The app is laid out for the screen: no pinch or double-tap zoom of the page. iOS ignores
// user-scalable=no, so its pinch gesture is cancelled here. Places that handle two fingers themselves
// (the 3D view, the video stage: touch-action: none) still get them; this only stops the page zooming.
(function noPageZoom() {
  if (typeof document === 'undefined') return;
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length < 2 || !e.cancelable) return;
    const own = e.target instanceof Element && e.target.closest('canvas, .stage, .v3d, [data-pinch]');
    if (!own) e.preventDefault();
  }, { passive: false });
  // trackpad/ctrl+wheel zoom on computers
  document.addEventListener('wheel', (e) => { if (e.ctrlKey && !(e.target instanceof Element && e.target.closest('canvas, .v3d, [data-pinch]'))) e.preventDefault(); }, { passive: false });
})();

boot();
