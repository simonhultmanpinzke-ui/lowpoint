// The iPhone's own text size (Settings, Display & Brightness, Text Size). The body style follows it: 17 points is the usual size. The
// pages that scroll and the sheets grow with it, up to 1.3 times (less on the narrowest phones); the screens that are exactly one screen (home, the swing, filming,
// marking the club) stay as they are. ?text=1.3 tries a size on a computer.
const MAX = 1.3;
export function followTextSize() {
  const forced = +new URLSearchParams(location.search).get('text') || 0;
  const read = () => {
    let k = forced;
    if (!k && window.CSS?.supports?.('font', '-apple-system-body')) {
      const e = document.createElement('span'); e.style.cssText = 'position:absolute;visibility:hidden;font:-apple-system-body'; document.body.append(e);
      k = parseFloat(getComputedStyle(e).fontSize) / 17; e.remove();
    }
    k = Math.max(1, Math.min(MAX, innerWidth / 270, k || 1));
    document.documentElement.style.setProperty('--text-k', k.toFixed(3)); document.documentElement.classList.toggle('bigger', k > 1.02);
  };
  read(); document.addEventListener('visibilitychange', () => { if (!document.hidden) read(); });
}
