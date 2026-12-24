import { svgFrom } from './dom.js';

/** The badges as ball markers: a coin each, with its own drawing. Coloured once it is earned. */
const COINS = {
  'first-lesson': ['orange', '<circle cx="32" cy="24" r="8.5"/><path d="M25 35h14M28 35l3 14h2l3-14"/>'],
  'first-indepth': ['violet', '<path d="M14 20c4 16 10 22 20 22 8 0 13-6 16-16"/><path d="M13 42h38"/><circle class="f" cx="34" cy="42" r="3.6"/>'],
  'both-cameras': ['sulfur', '<rect x="17" y="13" width="16" height="10" rx="2.5"/><path d="M25 28v5"/><rect x="41" y="34" width="10" height="16" rx="2.5"/><path d="M36 42h-5"/><circle class="f" cx="25" cy="42" r="3.8"/>'],
  'on-the-green': ['green', '<path d="M30 45V15l15 6-15 6"/><path d="M19 45c0-3 5-5 11-5s11 2 11 5-5 5-11 5-11-2-11-5z"/>'],
  'score-80': ['violet', '<text x="32" y="41.5" text-anchor="middle">80</text>'],
  better: ['orange', '<path d="M15 43l10-9 7 5 15-19"/><path d="M37 19l10 1 0 10"/>'],
  'streak-3': ['sulfur', '<circle cx="18" cy="32" r="5"/><circle cx="32" cy="32" r="5"/><circle class="f" cx="46" cy="32" r="5"/>'],
  'streak-7': ['green', Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7; return `<circle ${i ? '' : 'class="f" '}cx="${(32 + 13 * Math.cos(a)).toFixed(1)}" cy="${(32 + 13 * Math.sin(a)).toFixed(1)}" r="3.6"/>`; }).join('')],
  'drills-10': ['orange', '<path d="M17 44 45 18M19 18l28 26"/><circle class="f" cx="32" cy="48" r="3.4"/>'],
};
export const badgeCoin = (id) => { const [c, d] = COINS[id] || ['orange', '<circle cx="32" cy="32" r="8"/>']; return svgFrom(`<svg class="coin c-${c}" viewBox="0 0 64 64" aria-hidden="true"><circle class="rim" cx="32" cy="32" r="30.5"/><circle class="rim in" cx="32" cy="32" r="26"/>${d}</svg>`); };
