// Inches or centimetres. The engine measures and writes in inches; what is shown is turned here, on the way to the page,
// so a number reads the same in a drawing, a table and a sentence.
const KEY = 'lowpoint:numbers';
const INCH_LANDS = /-(US|GB|CA|IE|LR|MM)\b/i;
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let now = null;
/** The golfer's own choice, else what is usual where the phone is set up. */
export function units() {
  if (now) return now;
  const u = saved().units, lang = globalThis.navigator?.language || '';
  now = u === 'cm' || u === 'in' ? u : /-[A-Z]{2}\b/i.test(lang) ? (INCH_LANDS.test(lang) ? 'in' : 'cm') : /^en\b|^$/i.test(lang) ? 'in' : 'cm';
  return now;
}
export function setUnits(u) {
  now = u === 'cm' ? 'cm' : 'in';
  try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), units: now })); } catch { /* private mode */ }
  globalThis.document?.dispatchEvent(new Event('lowpoint:units'));
}
/** Inches in the units shown, from the tenth of an inch the sentences are written with, so every place agrees. */
export const shown = (v) => (units() === 'cm' ? Math.round(v * 10) / 10 * 2.54 : v);

const N = '([−-]?\\d+(?:\\.\\d+)?)';
// "4.2 in", "1.8 to 5 in", "3 inches", never a count: "27 in the tour range", "3 in a row"
const RE = new RegExp(`(?<![A-Za-z\\d.])${N}(?:( to |–)${N})? (?:in|inch|inches)\\b(?! (?:(?:the|a|an|your|total|all)\\b|\\d))`, 'g');
const one = (t) => { const v = parseFloat(t.replace('−', '-')) * 2.54, whole = !t.includes('.') && Math.abs(v) >= 3; return v.toFixed(whole ? 0 : 1).replace('-', '−'); };
export function toCm(t) {
  return t.replace(RE, (_, a, to, b) => (b ? `${one(a)}${to}${one(b)}` : one(a)) + ' cm')
    .replace(/\bhalf an inch\b/g, '1 cm').replace(/\ban inch\b/g, '2.5 cm').replace(/\((in|inches)\)/g, '(cm)');
}
/** Text as it is shown: untouched in inches, turned when the golfer reads centimetres. */
export const say = (t) => (units() === 'cm' && /\bin(ch|ches)?\b/.test(t) ? toCm(t) : t);
/** The app speaks English, so its dates do too: the phone's own English, or day first for everyone else. */
export const dateLang = () => (/^en\b/i.test(globalThis.navigator?.language || '') ? undefined : 'en-GB');
