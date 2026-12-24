// The plans sheet: what's free and Pro (monthly or yearly), with the disclosures Apple asks for, Restore,
// Terms and Privacy. Outside the iPhone app every purchase is a clearly labelled test purchase.
import { h, clear } from './dom.js';
import { openSheet, check, reduced } from './sheet.js';
import { PRODUCTS, PLAN_FEATURES } from '../store/catalog.js';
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

/**
 * Open the plans sheet. `reason`: a line shown under the title. Resolves the purchased product key or null.
 * (`focus` and `offerUpgrade` are accepted for older callers and ignored: there is one plan.)
 */
export function openPlans({ reason = '' } = {}) {
  const sh = openSheet({ title: 'Plans', label: 'Lowpoint plans', wide: true });
  // open on the plan they have, if they have one
  let period = activeSub()?.productId === PRODUCTS.proMonthly.id ? 'month' : 'year';
  let busy = false;
  const status = h('p', { class: 'note', role: 'status' });

  const purchase = async (key, btn) => {
    if (busy) return;
    busy = true;
    btn.disabled = true;
    status.textContent = '';
    play('tap');
    const r = await buy(key, { confirmTest });
    busy = false;
    btn.disabled = false;
    if (r.ok) { play('unlock'); haptic('success'); sh.close(key); return; }
    if (r.pending) status.textContent = 'Waiting for approval. Your purchase will appear here once it is approved.';
    else if (r.error) { status.textContent = r.error; play('soft'); }
  };

  const feat = (list) => h('ul', { class: 'feat' }, list.map((t) => h('li', {}, check(), h('span', {}, t))));
  let sub = activeSub();

  const periodSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Billing period' });
  const subsRow = h('div', { class: 'plan-row' });
  const drawSubs = () => {
    clear(periodSeg);
    for (const [v, l] of [['month', 'Monthly'], ['year', 'Yearly']]) periodSeg.append(h('button', { type: 'button', 'aria-pressed': String(period === v), onclick: () => { period = v; play('tap'); drawSubs(); } }, l, v === 'year' ? h('span', { class: 'save' }, `Save ${yearlySaving()}%`) : null));
    clear(subsRow);
    const key = period === 'year' ? 'proYearly' : 'proMonthly';
    const p = PRODUCTS[key];
    const current = sub && sub.productId === p.id;
    subsRow.append(
      planCard({
        name: 'Pro', gold: true, tag: 'Everything, unlimited',
        price: [priceOf(key), h('small', { class: 'plan-per' }, period === 'year' ? ' / year' : ' / month')],
        note: period === 'year' ? `${perMonth(key)} a month, billed yearly.${sub ? '' : ` ${p.trialDays}-day free trial.`}` : 'Billed monthly. Cancel any time.',
        body: feat(PLAN_FEATURES.pro),
        cta: current ? 'Your plan' : sub ? (period === 'year' ? 'Switch to yearly' : 'Switch to monthly') : period === 'year' ? 'Start free trial' : 'Join Pro',
        disabled: current,
        onBuy: (b) => purchase(key, b),
      }),
      h('article', { class: 'plan' },
        h('h4', {}, 'Free'),
        h('div', { class: 'plan-price num' }, '0 kr'),
        h('p', { class: 'note' }, 'Every upload, no limit.'),
        feat(PLAN_FEATURES.free)));
  };
  drawSubs();

  const restoreBtn = h('button', { class: 'linkish', onclick: async () => {
    restoreBtn.disabled = true;
    status.textContent = 'Restoring…';
    const r = await restore();
    restoreBtn.disabled = false;
    if (!r.ok) { status.textContent = r.error; return; }
    const s = r.sub;
    status.textContent = r.test ? (s ? `Test mode: your ${s.tier === 'pro' ? 'Pro' : 'Member'} plan is active on this device.` : 'Test mode: there is nothing to restore on this device.') : (s ? `Restored: ${s.tier === 'pro' ? 'Pro' : 'Member'}.` : 'No active subscription was found for this Apple ID.');
  } }, 'Restore purchases');

  const manage = sub ? h('button', { class: 'linkish', onclick: async () => {
    // the plan card stops saying "Your plan" and this link goes, as soon as the test plan ends
    if (sub.test) { endTestSub(); sub = null; manage.remove(); drawSubs(); status.textContent = 'Test subscription ended.'; return; }
    if (!(await manageSubscriptions())) status.textContent = 'Manage your subscription in Settings, under your name, then Subscriptions.';
  } }, sub.test ? 'End test subscription' : 'Manage subscription') : null;

  sh.body.append(...[
    reason ? h('p', { class: 'lede sheet-lede' }, reason) : null,
    W().freeLessonUsed ? null : h('p', { class: 'freebar' }, h('b', {}, 'Your first lesson is free. '), 'Analyse a swing or stroke and the full in-depth lesson opens at no cost.'),
    h('section', { class: 'plan-sec', id: 'plans-subs' }, h('div', { class: 'plan-hd' }, periodSeg), subsRow,
      h('p', { class: 'fine' }, 'Subscriptions renew automatically at the price shown unless cancelled at least 24 hours before the end of the current period. Payment is charged to your Apple ID when you confirm, or when a free trial ends. Any unused part of a free trial ends when you buy a subscription. Manage or cancel in Settings, under your name, then Subscriptions.')),
    status,
    isTestMode() ? h('p', { class: 'testbar' }, h('b', {}, 'Test mode. '), 'Purchases on this page are simulated and nothing is charged. In the iPhone app, payments go through the App Store.') : null,
    h('div', { class: 'plan-foot' }, restoreBtn, manage, h('a', { href: '#terms', class: 'linkish', onclick: () => sh.close(null) }, 'Terms of Use'), h('a', { href: '#privacy', class: 'linkish', onclick: () => sh.close(null) }, 'Privacy Policy')),
  ].filter(Boolean));

  return sh.done;
}

// the yearly plan's saving over twelve monthly payments, rounded down so the label stays true
const yearlySaving = () => Math.floor((1 - PRODUCTS.proYearly.price / (12 * PRODUCTS.proMonthly.price)) * 100);

function planCard({ name, price, note, tag, body, cta, primary, gold, disabled, onBuy }) {
  const btn = h('button', { class: 'btn block ' + (gold ? 'gold' : primary ? 'primary' : ''), disabled: !!disabled }, cta);
  btn.addEventListener('click', () => onBuy(btn));
  return h('article', { class: 'plan' + (gold ? ' is-gold' : '') + (primary ? ' is-primary' : '') },
    tag ? h('span', { class: 'plan-tag' }, tag) : null,
    h('h4', {}, name),
    h('div', { class: 'plan-price num' }, ...[].concat(price)),
    note ? h('p', { class: 'note' }, note) : null,
    btn,
    body);
}
