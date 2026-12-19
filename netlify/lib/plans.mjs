// Piani e limiti: unica fonte, usata dalle API (limiti applicati lato server).
export const PLANS = {
  brand: {
    free:     { name: 'Starter',  m: 0,   proposals: 1,        visibleApps: 10,       dm: false },
    business: { name: 'Business', m: 49,  proposals: 10,       visibleApps: Infinity, dm: true },
    agency:   { name: 'Agency',   m: 149, proposals: Infinity, visibleApps: Infinity, dm: true },
  },
  creator: {
    free:      { name: 'Free',       m: 0,   appsPerMonth: 5,        premium: false },
    premium:   { name: 'Premium',    m: 9.9, appsPerMonth: Infinity, premium: true },
    prostudio: { name: 'Pro Studio', m: 29,  appsPerMonth: Infinity, premium: true },
  },
};

export const CATEGORIES = ['Moda', 'Beauty', 'Food', 'Tech', 'Viaggi', 'Fitness', 'Gaming', 'Musica'];
export const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Twitch'];

// Un piano pagato vale solo se l'abbonamento è attivo; altrimenti valgono i limiti gratuiti.
export function limits(profile) {
  const set = PLANS[profile.role];
  const ok = profile.plan_status === 'active' || profile.plan_status === 'trialing';
  return set[ok && set[profile.plan] ? profile.plan : 'free'];
}

// Nome della variabile d'ambiente con l'ID prezzo Stripe, es. STRIPE_PRICE_BUSINESS_M
export function priceEnv(plan, period) {
  return `STRIPE_PRICE_${plan.toUpperCase()}_${period === 'year' ? 'Y' : 'M'}`;
}
