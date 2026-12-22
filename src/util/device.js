// In the phone screen a computer or tablet shows (shell.js, window.name lp-phone) the app is on a phone.
export const phoneSim = typeof window !== 'undefined' && window.name === 'lp-phone';

// Phones and tablets (iPadOS reports itself as a Mac with touch) take the lighter path: the body model on
// the CPU, one person, smaller frames. ?mobile=1 forces it for testing on a computer.
export const isMobile = phoneSim || typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '')
  || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
  || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mobile') === '1'));

/** Pixels of the screen for one of the page's: the phone drawn larger on a computer (shell.js) needs finer pictures. */
export const density = () => (window.devicePixelRatio || 1) * Math.max(1, +window.__lpScale || 1);
