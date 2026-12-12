// Buying lessons and subscriptions.
// In the iPhone app the native TourlineStore plugin (ios/App/App/TourlineStorePlugin.swift) talks to StoreKit 2,
// so Apple shows its own purchase sheet and takes the payment. Anywhere else (the claude.ai page, a browser)
// purchases run in test mode: Lowpoint asks for a plain confirmation and nothing is charged.
import { PRODUCTS, byId, money } from './catalog.js';
import { grant, setEntitlements, W } from './wallet.js';

const plugin = () => {
  const C = window.Capacitor;
  return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.TourlineStore || null : null;
};
export const isTestMode = () => !plugin();

const storePrices = {}; // productId -> { displayPrice, introOffer }

/** Localized price for a product key ('lesson', 'proYearly', ...). */
export function priceOf(key) {
  const p = PRODUCTS[key];
  return storePrices[p.id]?.displayPrice || money(p.price, p.currency);
}
/** Yearly price per month, for comparison. */
export function perMonth(key) {
  const p = PRODUCTS[key];
  return money(Math.floor((p.price / 12) * 100) / 100, p.currency);
}

let started = false;
/** Load prices and current entitlements from the App Store. Safe to call more than once. */
export async function startStore() {
  const store = plugin();
  if (!store || started) return;
  started = true;
  try {
    const r = await store.getProducts({ ids: Object.values(PRODUCTS).map((p) => p.id) });
    for (const p of r?.products || []) storePrices[p.id] = p;
  } catch { /* prices fall back to the catalog */ }
  try {
    const e = await store.currentEntitlements();
    setEntitlements(e?.entitlements || []);
  } catch { /* keep what we have */ }
  // deliver a transaction, then tell the App Store it is done (grant() ignores one already delivered)
  const deliver = async (t) => {
    if (!t?.productId) return;
    const p = byId(t.productId);
    if (p?.type === 'subscription') { try { const e = await store.currentEntitlements(); setEntitlements(e?.entitlements || []); } catch { /* keep */ } }
    else grant(t.productId, { txn: t.transactionId });
    try { await store.finish({ transactionId: t.transactionId }); } catch { /* finished next launch */ }
  };
  // purchases approved later (Ask to Buy), renewals and purchases from another device
  store.addListener?.('transaction', deliver);
  // purchases interrupted before the app could deliver them
  try { const u = await store.unfinished(); for (const t of u?.transactions || []) await deliver(t); } catch { /* none */ }
}

/**
 * Buy a product. `confirmTest(product)` shows Lowpoint's own test-mode confirmation and resolves true or false.
 * Resolves { ok, pending, cancelled, test, error }.
 */
export async function buy(key, { confirmTest } = {}) {
  const p = PRODUCTS[key];
  const store = plugin();
  if (store) {
    try {
      const r = await store.purchase({ productId: p.id });
      if (r?.status === 'purchased') {
        if (p.type === 'subscription') {
          const e = await store.currentEntitlements().catch(() => null);
          if (e?.entitlements?.length) setEntitlements(e.entitlements);
          else grant(p.id, { txn: r.transactionId, expires: r.expiresAt || null, trial: !!r.isTrial });
        } else grant(p.id, { txn: r.transactionId });
        try { await store.finish({ transactionId: r.transactionId }); } catch { /* finished on next launch */ }
        return { ok: true };
      }
      if (r?.status === 'pending') return { ok: false, pending: true };
      return { ok: false, cancelled: true };
    } catch (e) {
      return { ok: false, error: e?.message || 'The App Store did not respond.' };
    }
  }
  const yes = confirmTest ? await confirmTest(p) : false;
  if (!yes) return { ok: false, cancelled: true };
  grant(p.id, { test: true, trial: !!p.trialDays && p.type === 'subscription', txn: 'test-' + Date.now() });
  return { ok: true, test: true };
}

/** Restore purchases. Subscriptions come back from the App Store; consumed lessons stay in your history. */
export async function restore() {
  const store = plugin();
  if (!store) return { ok: true, test: true, sub: W().sub };
  try {
    await store.restore();
    const e = await store.currentEntitlements();
    setEntitlements(e?.entitlements || []);
    return { ok: true, sub: W().sub };
  } catch (e) {
    return { ok: false, error: e?.message || 'Restore did not finish.' };
  }
}

/** Open the App Store's subscription management page (native), or nothing in test mode. */
export async function manageSubscriptions() {
  const store = plugin();
  if (store?.manageSubscriptions) { try { await store.manageSubscriptions(); return true; } catch { return false; } }
  return false;
}
