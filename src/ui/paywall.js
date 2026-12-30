// The plans sheet: Pro by the year or by the month beside what is free, with the disclosures Apple asks for, Restore,
// Terms and Privacy. Outside the iPhone app every purchase is a clearly labelled test purchase.
import { h } from './dom.js';
import { dateLang } from './units.js';
import { openSheet, check } from './sheet.js';
import { PRODUCTS } from '../store/catalog.js';
import { buy, restore, isTestMode, priceOf, perMonth, manageSubscriptions } from '../store/purchases.js';
import { activeSub, endTestSub, W } from '../store/wallet.js';
import { play, haptic } from './sound.js';

/** Lowpoint's own confirmation for a test purchase. Not a copy of any store's sheet. */
function confirmTest(p) {
  const key = Object.keys(PRODUCTS).find((k) => PRODUCTS[k] === p);
  const sh = openSheet({ title: 'Test purchase', label: 'Confirm test purchase' });
  const price = priceOf(key);
  const what = p.type === 'subscription'
    ? (p.trialDays ? `${p.trialDays}-day free trial, then ${price} a year` : `${price} a ${p.period}`)
    : price;
  sh.body.append(
    h('div', { class: 'testcard' },
      h('span', { class: 'eyebrow' }, 'Test mode'),
      h('div', { class: 'testcard-row' }, h('b', {}, p.title), h('span', { class: 'num' }, what))),
    h('p', { class: 'note' }, 'Nothing is charged. This page runs purchases in test mode. In the Lowpoint iPhone app this step is the App Store’s own purchase sheet, and Apple handles the payment.'),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn', onclick: () => sh.close(false) }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => sh.close(true) }, 'Confirm test purchase')));
  return sh.done.then((v) => !!v);
}

/** Buy one product straight away (test confirmation on the web, the App Store sheet on iPhone). */
export async function quickBuy(key) {
  play('tap');
  const r = await buy(key, { confirmTest });
  if (r.ok) { play('unlock'); haptic('success'); return key; }
  if (r.pending) alertLine('Waiting for approval. Your purchase will appear once it is approved.');
  else if (r.error) alertLine(r.error);
  return null;
}
function alertLine(text) {
  const sh = openSheet({ title: 'Purchase not finished' });
  sh.body.append(h('p', {}, text), h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', onclick: () => sh.close() }, 'OK')));
}

const DASH = () => h('i', { class: 'pw-no', 'aria-label': 'not included' });
// what a free check shows and what Pro shows (catalog.js LESSON_TIERS): [what, free, pro]
const COMPARE = [
  ['Swing score, every swing', true, true],
  ['Self analysis with every tool', true, true],
  ['What to work on', '1 fix', 'Up to 3'],
  ['Ten positions against the tour', false, true],
  ['Every measurement and chart', false, true],
  ['Practice plan for 2 weeks', false, true],
  ['Your progress over time', false, true],
  ['Putting lab from above', false, true],
  ['Launch monitor numbers', false, true],
];

/** Open the plans sheet. `reason`: why it opened, under the title. Resolves the purchased product key or null. */
export function openPlans({ reason = '' } = {}) {
  const sh = openSheet({ title: 'Lowpoint Pro', label: 'Lowpoint Pro: plans and prices' }); sh.el.classList.add('pw-sheet');
  let sub = activeSub(), busy = false, period = sub?.productId === PRODUCTS.proMonthly.id ? 'month' : 'year'; // open on the plan they have, if they have one
  const KEY = { year: 'proYearly', month: 'proMonthly' }, status = h('p', { class: 'note pw-status', role: 'status' });

  const purchase = async () => {
    if (busy) return; busy = true; cta.disabled = true; status.textContent = ''; play('tap');
    const r = await buy(KEY[period], { confirmTest }); busy = false; draw();
    if (r.ok) { play('unlock'); haptic('success'); sh.close(KEY[period]); return; }
    if (r.pending) status.textContent = 'Waiting for approval. Your purchase will appear here once it is approved.';
    else if (r.error) { status.textContent = r.error; play('soft'); }
  };

  // the two ways to pay: one slab lies under the one that is chosen and slides across to the other
  const opt = (v, name, price, per, note, badge) => h('button', { type: 'button', class: 'pw-opt', role: 'radio', onclick: () => pick(v) }, h('span', { class: 'pw-name' }, name, badge ? h('em', {}, badge) : null), h('b', { class: 'num' }, price), h('small', {}, per), h('small', { class: 'pw-note' }, note));
  const opts = { year: opt('year', 'Yearly', priceOf('proYearly'), 'a year', `${perMonth('proYearly')} a month`, `Save ${yearlySaving()}%`), month: opt('month', 'Monthly', priceOf('proMonthly'), 'a month', 'Stop any time') };
  const pickBox = h('div', { class: 'pw-opts', role: 'radiogroup', 'aria-label': 'How to pay' }, h('i', { class: 'pw-slab', 'aria-hidden': 'true' }), opts.year, opts.month);
  const pick = (v) => { if (v === period) return; period = v; play('snap'); haptic('select'); draw(); };
  pickBox.addEventListener('keydown', (e) => { if (!/^Arrow/.test(e.key)) return; e.preventDefault(); pick(period === 'year' ? 'month' : 'year'); opts[period].focus(); });

  const cta = h('button', { type: 'button', class: 'btn primary large pw-cta', onclick: purchase }), under = h('p', { class: 'pw-under' }), when = h('ol', { class: 'pw-when' });
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString(dateLang(), { day: 'numeric', month: 'long' });
  function draw() {
    const p = PRODUCTS[KEY[period]], price = priceOf(KEY[period]), mine = sub?.productId === p.id, trial = !sub && p.trialDays;
    pickBox.dataset.on = period; for (const [v, el] of Object.entries(opts)) { el.setAttribute('aria-checked', String(v === period)); el.tabIndex = v === period ? 0 : -1; }
    cta.disabled = mine; cta.textContent = mine ? 'Your plan' : sub ? (period === 'year' ? 'Switch to yearly' : 'Switch to monthly') : trial ? `Try it free for ${p.trialDays} days` : 'Join Pro';
    under.textContent = mine ? `${price} a ${p.period}, renews by itself.` : trial ? `Then ${price} a ${p.period}. Stop before ${day(p.trialDays)} and you pay nothing.` : `${price} a ${p.period}. Stop any time.`;
    when.hidden = !trial; if (trial) when.replaceChildren(h('li', {}, h('b', {}, 'Today'), h('span', {}, 'Everything opens. You pay nothing.')), h('li', {}, h('b', {}, day(p.trialDays)), h('span', {}, `Your first year starts, ${price}.`)));
  }
  draw();

  const restoreBtn = h('button', { class: 'linkish', onclick: async () => {
    restoreBtn.disabled = true; status.textContent = 'Looking for your purchases…'; const r = await restore(); restoreBtn.disabled = false;
    if (!r.ok) { status.textContent = r.error; return; } const s = r.sub, name = s?.tier === 'pro' ? 'Pro' : 'Member';
    status.textContent = r.test ? (s ? `Test mode: your ${name} plan is active on this device.` : 'Test mode: there is nothing to restore on this device.') : (s ? `Restored: ${name}.` : 'No active subscription was found for this Apple ID.');
  } }, 'Restore purchases');
  const manage = sub ? h('button', { class: 'linkish', onclick: async () => {
    // the sheet stops saying "Your plan" and this link goes, as soon as the test plan ends
    if (sub.test) { endTestSub(); sub = null; manage.remove(); draw(); status.textContent = 'Test subscription ended.'; return; }
    if (!(await manageSubscriptions())) status.textContent = 'Manage your subscription in Settings, under your name, then Subscriptions.';
  } }, sub.test ? 'End test subscription' : 'Manage subscription') : null;

  const cell = (v) => h('td', {}, v === true ? check() : v === false ? DASH() : v);
  const table = h('table', { class: 'pw-tab' }, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr-only' }, 'What you get')), h('th', { scope: 'col' }, 'Free'), h('th', { scope: 'col' }, 'Pro'))), h('tbody', {}, COMPARE.map(([t, f, p], i) => h('tr', { style: { '--i': i } }, h('th', { scope: 'row' }, t), cell(f), cell(p)))));

  sh.body.append(...[
    h('p', { class: 'sheet-lede' }, reason || 'Every lesson in full, for every swing you hit.'),
    W().freeLessonUsed || sub ? null : h('p', { class: 'freebar' }, h('b', {}, 'Your first lesson is free. '), 'Analyse a swing and everything opens, once.'),
    pickBox, table, when,
    h('p', { class: 'fine' }, 'Subscriptions renew automatically at the price shown unless cancelled at least 24 hours before the end of the current period. Payment is charged to your Apple ID when you confirm, or when a free trial ends. Any unused part of a free trial ends when you buy a subscription. Manage or cancel in Settings, under your name, then Subscriptions.'),
    isTestMode() ? h('p', { class: 'testbar' }, h('b', {}, 'Test mode. '), 'Purchases on this page are simulated and nothing is charged. In the iPhone app, payments go through the App Store.') : null,
    h('div', { class: 'plan-foot' }, restoreBtn, manage, h('a', { href: '#terms', class: 'linkish', onclick: () => sh.close(null) }, 'Terms of Use'), h('a', { href: '#privacy', class: 'linkish', onclick: () => sh.close(null) }, 'Privacy Policy')),
    h('div', { class: 'pw-bar' }, status, cta, under),
  ].filter(Boolean));
  return sh.done;
}

// the yearly plan's saving over twelve monthly payments, rounded down so the label stays true
const yearlySaving = () => Math.floor((1 - PRODUCTS.proYearly.price / (12 * PRODUCTS.proMonthly.price)) * 100);
