// What Lowpoint sells. Product ids must match App Store Connect (and ios/App/App/Tourline.storekit).
// Prices here are the fallback shown before the store answers; on iPhone the localized App Store price wins.

// Pro only (Simon, 2026-12-12): every upload gets a free quick check; Pro opens every lesson in full.
// The single lessons and the Member plan were taken out; credits or a Member plan bought in test mode
// before that still work (wallet.js), they just can't be bought any more.
export const PRODUCTS = {
  // 79 kr a month, 499 kr a year
  proMonthly: { id: 'tourline.pro.monthly', type: 'subscription', tier: 'pro', period: 'month', price: 79, currency: 'SEK', title: 'Pro, monthly' },
  proYearly: { id: 'tourline.pro.yearly', type: 'subscription', tier: 'pro', period: 'year', price: 499, currency: 'SEK', trialDays: 7, title: 'Pro, yearly' },
};
export const SUBSCRIPTION_GROUP = 'Tourline';
export const byId = (id) => Object.values(PRODUCTS).find((p) => p.id === id) || null;

export const MEMBER_LESSONS_PER_MONTH = 4;
export const RECHECK_DAYS = 14;

// What each kind of lesson shows. 'snapshot' is free with every upload.
export const LESSON_TIERS = {
  snapshot: { name: 'Swing snapshot', fixes: 1, drills: true, coach: false, positions: false, motion: false, briefing: false, plan: false },
  lesson: { name: 'Lesson', fixes: 3, drills: true, coach: 'short', positions: false, motion: false, briefing: false, plan: false },
  indepth: { name: 'In-depth lesson', fixes: 3, drills: true, coach: 'full', positions: true, motion: true, briefing: true, plan: true },
};

export const PLAN_FEATURES = {
  lesson: ['Your swing score', 'The 1 to 3 fixes that matter most, each with a drill', 'A short note from your coach', '3D replay when you film both angles'],
  indepth: ['Everything in a lesson', 'All ten positions against tour players and two model swings', 'Every measurement and motion chart', 'The full written coaching briefing', 'A 2-week practice plan', 'A free re-check swing to measure your progress'],
  free: ['A quick check of every swing and stroke', 'Your swing score', 'Your biggest fault and one drill for it'],
  pro: ['Every lesson in full: all your fixes, a drill for each', 'All ten positions against the tour, every measurement', 'A 2-week practice plan and free re-checks', 'Putting lab: overhead face and path tracking', 'Launch-monitor data in every lesson', 'Progress tracking across lessons'],
};

export const money = (v, currency = 'USD') => {
  try { return new Intl.NumberFormat(currency === 'SEK' ? 'sv-SE' : undefined, { style: 'currency', currency, minimumFractionDigits: v % 1 ? 2 : 0 }).format(v); } catch { return '$' + v; }
};
