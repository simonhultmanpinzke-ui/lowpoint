// Phones and tablets (iPadOS reports itself as a Mac with touch) take the lighter path: the body model on
// the CPU, one person, smaller frames. ?mobile=1 forces it for testing on a computer.
export const isMobile = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '')
  || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
  || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mobile') === '1'));
