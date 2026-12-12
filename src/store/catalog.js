// What Lowpoint sells. Product ids must match App Store Connect (and ios/App/App/Tourline.storekit).
// Prices here are the fallback shown before the store answers; on iPhone the localized App Store price wins.

export const PRODUCTS = {
  lesson: { id: 'tourline.lesson', type: 'consumable', price: 4.99, title: 'Lesson', grants: { lesson: 1 } },
  indepth: { id: 'tourline.lesson.indepth', type: 'consumable', price: 9.99, title: 'In-depth lesson', grants: { indepth: 1 } },
  upgrade: { id: 'tourline.lesson.upgrade', type: 'consumable', price: 4.99, title: 'Upgrade to in-depth', grants: { upgrade: 1 } },
  memberMonthly: { id: 'tourline.member.monthly', type: 'subscription', tier: 'member', period: 'month', price: 14.99, title: 'Member, monthly' },
  memberYearly: { id: 'tourline.member.yearly', type: 'subscription', tier: 'member', period: 'year', price: 99, trialDays: 7, title: 'Member, yearly' },
  // Pro, as Simon set it (2026-12-12): 79 kr a month, 499 kr a year
  proMonthly: { id: 'tourline.pro.monthly', type: 'subscription', tier: 'pro', period: 'month', price: 79, currency: 'SEK', title: 'Pro, monthly' },
  proYearly: { id: 'tourline.pro.yearly', type: 'subscription', tier: 'pro', period: 'year', price: 499, currency: 'SEK', trialDays: 7, title: 'Pro, yearly' },
};
export const SUBSCRIPTION_GROUP = 'Tourline';
export const byId = (id) => Object.values(PRODUCTS).find((p) => p.id === id) || null;

export const MEMBER_LESSONS_PER_MONTH = 4;
export const RECHECK_DAYS = 14;

// What each kind of lesson shows. 'snapshot' is free with every upload.
export const LESSON_TIERS = {
  snapshot: { name: 'Swing snapshot', fixes: 1, drills: false, coach: false, positions: false, motion: false, briefing: false, plan: false },
  lesson: { name: 'Lesson', fixes: 3, drills: true, coach: 'short', positions: false, motion: false, briefing: false, plan: false },
  indepth: { name: 'In-depth lesson', fixes: 3, drills: true, coach: 'full', positions: true, motion: true, briefing: true, plan: true },
};

export const PLAN_FEATURES = {
  lesson: ['Your swing score', 'The 1 to 3 fixes that matter most, each with a drill', 'A short note from your coach', '3D replay when you film both angles'],
  indepth: ['Everything in a lesson', 'All ten positions against tour players and two model swings', 'Every measurement and motion chart', 'The full written coaching briefing', 'A 2-week practice plan', 'A free re-check swing to measure your progress'],
  member: [`${MEMBER_LESSONS_PER_MONTH} lessons every month`, 'Progress tracking across lessons', 'Your score and fixes over time, side by side'],
  pro: ['Unlimited in-depth lessons', 'Putting lab: overhead face and path tracking', 'Launch-monitor data in every lesson', 'Progress tracking across lessons'],
};

export const money = (v, currency = 'USD') => {
  try { return new Intl.NumberFormat(currency === 'SEK' ? 'sv-SE' : undefined, { style: 'currency', currency, minimumFractionDigits: v % 1 ? 2 : 0 }).format(v); } catch { return '$' + v; }
};
