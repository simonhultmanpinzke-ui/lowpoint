// What practice mode says out loud and the tone of a slow rehearsal. The phone's own voice, so nothing is sent anywhere; the golfer stands three metres
// away with a club in the hands, so this is how most of it is told.
import { say as inUnits } from '../ui/units.js';
import { hum } from '../ui/sound.js';

/** A line as it is spoken: "3.0 in" is three inches */
export function spoken(t) {
  return inUnits(t).replace(/(\d)\.0(?=\D|$)/g, '$1').replace(/−/g, 'minus ').replace(/\b1 in\b/g, '1 inch').replace(/(\d) in\b(?! a row| to\b)/g, '$1 inches').replace(/(\d) cm\b/g, '$1 centimetres').replace(/(\d)°/g, '$1 degrees').replace(/ : 1\b/g, ' to 1').replace(/(\d) ms\b/g, '$1 milliseconds').replace(/(\d)×/g, '$1 times your shoulders').replace(/…/g, ',');
}
const synth = () => globalThis.speechSynthesis || null;
let voice = null, kept = null; // (kept: some browsers drop a sentence whose object is let go of)
function pickVoice() {
  if (voice) return voice; const all = (synth()?.getVoices() || []).filter((v) => /^en/i.test(v.lang)); if (!all.length) return null;
  const like = [/premium|enhanced/i, /^(samantha|daniel|karen|moira|serena|kate|arthur)\b/i], score = (v) => (like[0].test(v.name + v.voiceURI) ? 4 : 0) + (like[1].test(v.name) ? 2 : 0) + (v.localService ? 1 : 0) - (/compact|eloquence|novelty|bells|whisper|zarvox/i.test(v.name + v.voiceURI) ? 3 : 0);
  return (voice = all.sort((a, b) => score(b) - score(a))[0]);
}
/** A press started this: the voice may speak from now on */
export function wakeVoice() { const s = synth(); if (!s) return; try { s.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); } catch { /* it stays silent */ } }
export function speak(t) {
  (globalThis.__lpSaid ||= []).push(t); if (globalThis.__lpSaid.length > 200) globalThis.__lpSaid.shift(); const s = synth(); if (!s || !t) return;
  try { s.cancel(); const u = (kept = new SpeechSynthesisUtterance(spoken(t))), v = pickVoice(); if (v) u.voice = v; u.lang = v?.lang || 'en-US'; u.rate = 1.02; s.speak(u); } catch { /* it is on the screen as well */ }
}
export const hush = () => { try { synth()?.cancel(); } catch { /* nothing to stop */ } };

/** The tone of a slow rehearsal: low and soft while in place, climbing with every bit past it, silent while standing still. set(dev: 0..1 or null) */
export function guide() { const t = hum(); return { set: (dev) => t.set(dev), stop: () => t.stop() }; }
