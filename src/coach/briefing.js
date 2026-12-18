// The coaching briefing: a visual review of the key frames, then a written briefing that reasons over
// every measurement. Falls back to a briefing assembled from the rule findings when Claude is unavailable.
import { MODELS } from '../data/reference.js';
import { P_NAMES } from '../engine/metrics.js';
import { PHASE_NAMES } from '../engine/putting.js';
import { fmt } from '../engine/diagnose.js';
import { isNum } from '../util/math.js';

let samplePromise = null;
export function getSample() {
  if (!samplePromise) {
    samplePromise = (async () => {
      try {
        if (!window.claude || typeof window.claude.use !== 'function') return null;
        return await window.claude.use('sample');
      } catch { return null; }
    })();
  }
  return samplePromise;
}

const VIEW = { fo: 'face on', dtl: 'down the line', oh: 'overhead' };
const posName = (kind, P) => (kind === 'swing' ? `${P} (${P_NAMES[P] || P})` : PHASE_NAMES[P] || P);

function rng(ref) { return ref ? `${fmt(ref.lo)} to ${fmt(ref.hi)} (avg ${fmt(ref.mean)})` : '—'; }

/** Compact, human-readable data sheet of every measurement with its references. */
export function dataSheet(result, diag, launch) {
  const L = [];
  const handed = result.hand === 'left' ? 'left-handed' : 'right-handed';
  L.push(`Golfer: ${handed}, height ${result.heightM.toFixed(2)} m${result.kind === 'swing' ? `, club: ${result.club}` : ''}.`);
  L.push(`Views analysed: ${Object.keys(result.views).map((k) => `${VIEW[k]} (${Math.round(result.views[k].fs)} frames per real second)`).join(', ')}. 3D mode: ${result.fused ? result.fused.mode : 'none'}.`);
  L.push('Coordinates: right-handed wording for directions; for a left-hander everything is mirrored. Distances in inches, angles in degrees.');
  L.push('');
  L.push('MEASUREMENTS  (metric | position | value | tour range | power model | classic model | confidence 0–1)');
  const rows = [...diag.table].sort((a, b) => (a.group + a.label).localeCompare(b.group + b.label));
  let group = '';
  for (const r of rows) {
    if (r.group !== group) { group = r.group; L.push(`[${group}]`); }
    const ref = r.ref || {};
    const power = ref.power ? fmt(ref.power.mean) : '—';
    const classic = ref.classic ? fmt(ref.classic.mean) : ref.arc ? `arc ${fmt(ref.arc.mean)}` : '—';
    const flag = r.level === 2 ? '  << well outside' : r.level === 1 ? '  < outside' : '';
    L.push(`${r.label} | ${posName(result.kind, r.P)} | ${fmt(r.v, Math.abs(r.v) < 10 ? 1 : 0)} ${r.unit} | ${rng(ref.tour)} | ${power} | ${classic} | ${r.conf.toFixed(2)}${flag}`);
  }
  if (result.sequence) {
    const s = result.sequence;
    L.push('');
    L.push(`KINEMATIC SEQUENCE (peak angular speed, ms relative to impact): ${['pelvis', 'thorax', 'arm', 'club'].filter((k) => s.peaks[k]).map((k) => `${k} ${Math.round(s.peaks[k].v)}°/s at ${Math.round(s.peaks[k].tMs)} ms`).join('; ')}. Order: ${s.order.join(' → ')}.`);
  }
  if (launch && Object.values(launch).some(isNum)) {
    L.push('');
    L.push('LAUNCH MONITOR (measured, overrides video estimates): ' + Object.entries(launch).filter(([, v]) => isNum(v)).map(([k, v]) => `${k} ${v}`).join(', '));
    if (diag.flight) L.push('Ball-flight reading: ' + diag.flight.lines.map((l) => l.text).join(' '));
  }
  if (result.notes?.length) { L.push(''); L.push('MEASUREMENT NOTES: ' + result.notes.join(' ')); }
  L.push('');
  // the lesson coaches its focus only (one to three fixes); the rest wait for the next lesson
  const focus = diag.focus || diag.findings.slice(0, 3), later = diag.later || [];
  L.push('LESSON FOCUS (coach these, in this order; quick = a set-up change or a single feel, change = a movement that takes weeks):');
  focus.forEach((f, i) => {
    L.push(`${i + 1}. ${f.title} [${f.effort || 'change'}, score ${f.score.toFixed(2)}, confidence ${f.confidence.toFixed(2)}] — ${f.what}`);
  });
  if (!focus.length) L.push('none triggered');
  if (later.length) {
    L.push('');
    L.push('SPOTTED FOR THE NEXT LESSON (do not coach these now; name them in one sentence at most):');
    later.forEach((f) => L.push(`- ${f.title} (${f.area})`));
  }
  if (diag.unconfirmed?.length) {
    L.push('');
    L.push('LOW-CONFIDENCE PATTERNS (measured from numbers this video cannot pin down; never make these priorities, mention them only as things to confirm with another camera angle, and say so):');
    diag.unconfirmed.forEach((f) => L.push(`- ${f.title} [confidence ${f.confidence.toFixed(2)}] — ${f.what}`));
  }
  return L.join('\n');
}

function modelNotes(kind) {
  const m = kind === 'swing' ? [MODELS.power, MODELS.classic] : [MODELS.power, MODELS.arc];
  return m.map((x) => `${x.name}: ${x.notes.join(' ')}`).join('\n');
}

/** Pass 1: look at the frames. */
export async function visualReview(sample, result, diag, frames, { signal, onStatus = () => {} } = {}) {
  const lim = await sample.limits().catch(() => null);
  if (!lim || !lim.images || !frames.length) return null;
  const order = result.kind === 'swing' ? ['P1', 'P4', 'P7', 'P6', 'P2', 'P8', 'P5', 'P3', 'P10'] : ['address', 'top', 'impact', 'finish'];
  const picked = [];
  for (const pos of order) for (const f of frames) if (f.pos === pos && picked.length < lim.images.maxCount) picked.push(f);
  const list = picked.map((f, i) => `Image ${i + 1}: ${VIEW[f.view]}, ${posName(result.kind, f.pos)}`).join('\n');
  const prompt = `You are a tour-level golf coach reviewing ${result.kind === 'swing' ? 'a full swing' : 'a putting stroke'} from high-speed video. The images are single frames at the key positions, cropped around the golfer:
${list}

Our tracking system measured the numbers below. Look carefully at the frames and do three things:
1. Sanity-check the tracking: do the positions look like the named positions? Any obvious measurement that contradicts what you see?
2. Note what the frames show that the numbers cannot: grip, clubface/putter face orientation (e.g. at P2, P4 and P6 relative to the lead forearm or spine), lead wrist (flat, cupped, bowed), posture, ball position, balance, equipment set-up, eye line.
3. For each rule-based finding, say whether the frames support it.

Be concrete and only describe what you can actually see. If something is not visible, say "not visible".

${dataSheet(result, diag, null)}

Reply with only JSON of this shape:
{"tracking":{"ok":true,"issues":["..."]},"observations":[{"view":"fo|dtl|oh","position":"P4","note":"..."}],"face":"one or two sentences on clubface/putter face through the motion","grip":"...","setup":"...","findings":[{"title":"finding title as given","verdict":"supported|not supported|unclear","why":"..."}],"extra":[{"title":"something important the rules missed","evidence":"what you see, which image"}]}`;
  onStatus('Looking at the frames');
  return sample.json(prompt, { images: picked.map((f) => f.blob), modelTier: 'complex', signal });
}

/** Pass 2: the written briefing, streamed. */
export async function writeBriefing(sample, result, diag, visual, launch, { signal, onText } = {}) {
  const who = result.kind === 'swing' ? 'the power and classic model swings' : 'the power and arc model strokes';
  const prompt = `You are a tour-level golf coach writing a lesson briefing after reviewing a player's ${result.kind === 'swing' ? `full swing with a ${result.club}` : 'putting stroke'} on high-speed video with 3D motion measurements. The player wants precision, not encouragement: what exactly is happening, why, what it does to the ball, and how to fix it.

Ground rules:
- Use only the numbers given below. Quote them with their position (e.g. "P6", "impact") and the tour comparison. Never invent a measurement.
- Rank by what costs the player the most. Explain cause and effect: often one root cause explains several numbers — say so and fix the root, not the symptoms.
- Weigh confidence: values under 0.45 are estimates and cannot establish a fault on their own; a hidden joint or a guessed position cannot either. Never claim a difference from the tour range caused a miss. If the visual review disagrees with a number, trust the frames and say why.
- Compare to ${who} where it helps the player picture the move. Their numbers are approximate (from footage); describe them as such.
- Plain, direct sentences. No emoji, no hype, no filler, no motivational talk. Use "you".
- Units: inches and degrees. Right-handed directions unless the player is left-handed.

Write in this exact structure, using Markdown headings and short paragraphs (bullets only inside the Practice plan):

## The short version
Two or three sentences: the one thing that matters most and what will change when it is fixed.

## Priority 1: <name of the issue>
**What is happening.** The numbers and positions that show it.
**Why.** The root cause, step by step.
**What it does to the ball.**
**The fix.** What to change in the motion.
**Drill.** One drill with reps.
**Feel.** One short cue.
**Checkpoint.** The measurement to re-test on your next video, and the target value. Use the supplied retest (same club and camera) and keep the change only if contact or ball flight improves.

## Priority 2: … (same layout, only if the lesson focus has a second item)

## Priority 3: … (same layout, only if the lesson focus has a third item)

Write one Priority section per LESSON FOCUS item and no more. Patterns spotted for the next lesson are
not coached here: the player works on a few things at a time.

## What is already tour-level
A few specific strengths with numbers.

## Next to ${who}
A short paragraph on the clearest differences and similarities.

## Practice plan
- 2 weeks, 3–4 short sessions per week, specific drills and rep counts, in order.

## Next lesson
One or two sentences: when to film again, and that the next lesson picks up from there.

## About these measurements
One short paragraph on anything uncertain (camera views missing, low-confidence values, estimates).

MODEL NOTES:
${modelNotes(result.kind)}

${dataSheet(result, diag, launch)}

VISUAL REVIEW OF THE FRAMES:
${visual ? JSON.stringify(visual) : 'not available'}`;
  return sample(prompt, { modelTier: 'complex', signal, onText });
}

/** What would confirm a low-confidence pattern, from the camera angles this analysis lacks. */
export function confirmHint(result) {
  const have = Object.keys(result.views || {});
  const want = (result.kind === 'swing' ? ['fo', 'dtl'] : ['fo', 'dtl', 'oh']).filter((k) => !have.includes(k));
  if (!want.length) return 'A closer, brighter video with the whole body and club in frame would confirm them.';
  const names = want.map((k) => VIEW[k]);
  return `Adding a ${names.join(' and ')} video would confirm or rule them out.`;
}

/** Briefing assembled from the rule findings (no Claude). */
export function localBriefing(result, diag) {
  const out = [];
  const f = diag.focus || diag.findings.slice(0, 3);
  out.push('## The short version');
  if (f.length) out.push(`${f[0].title}. ${f[0].what} ${f[0].effect && typeof f[0].effect === 'string' ? f[0].effect : ''}`.trim());
  else out.push('No measurement is far enough outside the tour range to call a fault. The details below show where you sit against tour players at each position.');
  f.forEach((x, i) => {
    out.push(`## Priority ${i + 1}: ${x.title}`);
    out.push(`**What is happening.** ${x.what}`);
    out.push(`**Why.** ${x.why} ${x.cause ? 'Common cause: ' + x.cause : ''}`);
    if (x.effect) out.push(`**What it does to the ball.** ${x.effect}`);
    out.push(`**The fix.** ${x.fix}`);
    out.push(`**Drill.** ${x.drill}`);
    out.push(`**Feel.** ${x.feel}`);
    if (x.model) out.push(`**Model.** ${x.model}`);
    if (x.retest) out.push(`**Retest.** ${x.retest}`);
    if (x.evidence[0]?.ref?.tour) out.push(`**Checkpoint.** ${x.evidence[0].label} at ${posName(result.kind, x.evidence[0].P)}: now ${fmt(x.evidence[0].v)}${x.evidence[0].unit === '°' ? '°' : ' ' + x.evidence[0].unit}, tour ${rng(x.evidence[0].ref.tour)}.`);
  });
  if (diag.unconfirmed?.length) {
    out.push('## Not confirmed by this video');
    out.push(`These patterns showed up in measurements this video cannot pin down, so they are not priorities yet. ${confirmHint(result)}`);
    out.push(diag.unconfirmed.map((x) => `- **${x.title}** (${Math.round(x.confidence * 100)}% confidence). ${x.what}`).join('\n'));
  }
  if (diag.strengths.length) {
    out.push('## What is already tour-level');
    out.push(diag.strengths.slice(0, 6).map((s) => `${s.label} at ${posName(result.kind, s.P)} (${fmt(s.v)}${s.unit === '°' ? '°' : ' ' + s.unit})`).join('; ') + '.');
  }
  if (diag.later?.length) {
    out.push('## Next lesson');
    out.push(`${diag.later.length === 1 ? 'One more pattern was' : `${diag.later.length} more patterns were`} spotted and saved for later. Work on the priorities above, film again from the same spots, and the next lesson picks up from there.`);
  }
  if (result.notes?.length) { out.push('## About these measurements'); out.push(result.notes.join(' ')); }
  return out.join('\n\n');
}

// ---------------------------------------------------------------------------------------------
// Minimal, safe Markdown → DOM (headings, paragraphs, bullets, bold, italics). Text is never parsed as HTML.

export function renderMarkdown(el, md) {
  el.replaceChildren();
  const lines = md.replace(/\r/g, '').split('\n');
  let list = null, para = [];
  const flush = () => {
    if (para.length) { const p = document.createElement('p'); inline(p, para.join(' ')); el.append(p); para = []; }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) {
      flush(); list = null;
      const lvl = Math.min(4, h[1].length + 1);
      const e = document.createElement('h' + lvl);
      inline(e, h[2]);
      el.append(e);
    } else if (li || ol) {
      flush();
      if (!list || list.tagName !== (ol ? 'OL' : 'UL')) { list = document.createElement(ol ? 'ol' : 'ul'); el.append(list); }
      const e = document.createElement('li'); inline(e, (li || ol)[1]); list.append(e);
    } else if (!line.trim()) { flush(); list = null; } else { list = null; para.push(line.trim()); }
  }
  flush();
}

function inline(parent, text) {
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    const tok = m[0];
    const e = document.createElement(tok.startsWith('**') ? 'strong' : 'em');
    e.textContent = tok.replace(/^\*\*?|\*\*?$/g, '');
    parent.append(e);
    last = m.index + tok.length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

export const SAMPLE_ERRORS = {
  not_granted: 'Claude was not allowed for this page, so the briefing below is built from the measurement rules only.',
  sampling_disabled: 'Claude is not available on this account, so the briefing below is built from the measurement rules only.',
  rate_limited: 'Claude is busy or your usage limit was reached. The rule-based briefing is below; try again later.',
  session_expired: 'Your Claude session expired. Sign in again and retry.',
  refused: 'Claude declined to write this briefing. The rule-based briefing is below.',
  upstream_error: 'The connection to Claude dropped. The rule-based briefing is below; you can retry.',
  prompt_too_large: 'There was too much data for one briefing. The rule-based briefing is below.',
};
