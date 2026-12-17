// The wallet: a test-mode plan renews like an App Store one; a real plan lapses on its date.
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed++; };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const day = 864e5, now = Date.now();
const saved = (sub) => mem.set('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: now, sub, lessons: [] }));

// Simon's case: the yearly plan's 7-day trial, bought in test mode eight days ago
saved({ tier: 'pro', period: 'year', productId: 'tourline.pro.yearly', expires: now - day, trial: true, test: true });
let w = await import('../src/store/wallet.js?a');
const s = w.activeSub();
check(!!s && s.tier === 'pro', 'a test trial that ended goes on as Pro');
check(s && s.trial === false && s.expires > now + 360 * day && s.expires < now + 366 * day, 'it is now the paid year, ending about a year after the trial');
check(w.isPro(), 'isPro');
w.endTestSub();
check(!w.activeSub(), 'cancelled, it is gone');

// a real plan (no test flag) still lapses on its date
saved({ tier: 'pro', period: 'month', productId: 'tourline.pro.monthly', expires: now - day, trial: false });
w = await import('../src/store/wallet.js?b');
check(!w.activeSub(), 'a real plan past its date lapses');

// a test plan within its period is left as it is
saved({ tier: 'pro', period: 'month', productId: 'tourline.pro.monthly', expires: now + 3 * day, trial: false, test: true });
w = await import('../src/store/wallet.js?c');
check(w.activeSub()?.expires === now + 3 * day, 'a test plan within its period keeps its date');

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
