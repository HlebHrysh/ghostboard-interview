export type Plan = 'free' | 'emergency' | 'pro' | 'lifetime';

export type BillingProvider = 'monobank' | 'lemonsqueezy' | 'stripe' | 'sandbox';
export type BillingCurrency = 'UAH' | 'USD' | 'EUR';
export type BillingInterval = 'monthly' | 'annual' | 'one_time';
export type BillingPlanId = 'sprint_7d' | 'pro_monthly' | 'pro_annual' | 'lifetime';
export type TargetPaidPlan = Extract<Plan, 'pro' | 'lifetime'>;

export const FREE_TRIAL_QUESTIONS = 5;

export interface FreeTierQuotaSpec {
  sessionMinutes: number;
  aiAnswers: number;
  dailySessionsLimit: number;
}

export const FREE_TIER_QUOTAS: FreeTierQuotaSpec = {
  sessionMinutes: 15,
  aiAnswers: FREE_TRIAL_QUESTIONS,
  dailySessionsLimit: 3,
};

export interface BillingPlanDefinition {
  id: BillingPlanId;
  targetPlan: TargetPaidPlan;
  name: string;
  nameUa: string;
  description: string;
  descriptionUa: string;
  interval: BillingInterval;
  durationDays: number | null;
  discountPercent: number;
  amountsMinor: Record<BillingCurrency, number>;
  monthlyEquivalentMinor: Record<BillingCurrency, number>;
  stripePriceEnvKey: string;
  lemonVariantEnvKey: string;
}

export const BILLING_PLANS: Record<BillingPlanId, BillingPlanDefinition> = {
  sprint_7d: {
    id: 'sprint_7d',
    targetPlan: 'pro',
    name: 'Interview Sprint (7 Days)',
    nameUa: 'Спринт на 7 днів',
    description: '7-day unlimited Pro access for final interview loops with no auto-renewal.',
    descriptionUa: '7 днів безлімітного Pro-доступу для фінальних інтервʼю без автопродовження.',
    interval: 'one_time',
    durationDays: 7,
    discountPercent: 0,
    amountsMinor: {
      USD: 1900, // $19.00 one-time
      UAH: 79000, // ₴790.00 one-time
      EUR: 1800, // €18.00 one-time
    },
    monthlyEquivalentMinor: {
      USD: 1900,
      UAH: 79000,
      EUR: 1800,
    },
    stripePriceEnvKey: 'STRIPE_PRICE_SPRINT_7D',
    lemonVariantEnvKey: 'LEMONSQUEEZY_VARIANT_SPRINT_7D',
  },
  pro_monthly: {
    id: 'pro_monthly',
    targetPlan: 'pro',
    name: 'Ghostboard Pro Monthly',
    nameUa: 'Ghostboard Pro (Щомісячно)',
    description: 'Unlimited real-time AI interview copilot, stealth teleprompter, and CV battle.',
    descriptionUa: 'Безлімітний AI-копілот у реальному часі, стелс-телесуфлер і CV Battle.',
    interval: 'monthly',
    durationDays: 30,
    discountPercent: 0,
    amountsMinor: {
      USD: 2900, // $29.00/mo
      UAH: 99000, // ₴990.00/mo
      EUR: 2700, // €27.00/mo
    },
    monthlyEquivalentMinor: {
      USD: 2900,
      UAH: 99000,
      EUR: 2700,
    },
    stripePriceEnvKey: 'STRIPE_PRICE_PRO_MONTHLY',
    lemonVariantEnvKey: 'LEMONSQUEEZY_VARIANT_PRO_MONTHLY',
  },
  pro_annual: {
    id: 'pro_annual',
    targetPlan: 'pro',
    name: 'Ghostboard Pro Annual',
    nameUa: 'Ghostboard Pro (Річний -43%)',
    description: 'Full Pro access billed annually with 43% discount and priority routing.',
    descriptionUa: 'Повний доступ Pro зі знижкою 43% при оплаті за рік та пріоритетним маршрутом.',
    interval: 'annual',
    durationDays: 365,
    discountPercent: 43,
    amountsMinor: {
      USD: 19900, // $199.00/yr ($16.58/mo — 43% off $348)
      UAH: 699000, // ₴6,990.00/yr (₴582.50/mo)
      EUR: 18900, // €189.00/yr (€15.75/mo)
    },
    monthlyEquivalentMinor: {
      USD: 1658,
      UAH: 58250,
      EUR: 1575,
    },
    stripePriceEnvKey: 'STRIPE_PRICE_PRO_ANNUAL',
    lemonVariantEnvKey: 'LEMONSQUEEZY_VARIANT_PRO_ANNUAL',
  },
  lifetime: {
    id: 'lifetime',
    targetPlan: 'lifetime',
    name: 'Ghostboard Lifetime Pass',
    nameUa: 'Ghostboard Lifetime (Назавжди)',
    description: 'One-time payment for permanent Pro access, unlimited sessions, and priority AI.',
    descriptionUa: 'Разовий платіж за довічний Pro-доступ, безлімітні сесії та пріоритетний AI.',
    interval: 'one_time',
    durationDays: null,
    discountPercent: 0,
    amountsMinor: {
      USD: 24900, // $249.00
      UAH: 999000, // ₴9,990.00
      EUR: 22900, // €229.00
    },
    monthlyEquivalentMinor: {
      USD: 24900,
      UAH: 999000,
      EUR: 22900,
    },
    stripePriceEnvKey: 'STRIPE_PRICE_LIFETIME',
    lemonVariantEnvKey: 'LEMONSQUEEZY_VARIANT_LIFETIME',
  },
};

export function getPublicBillingPlans(): Record<
  BillingPlanId,
  Omit<BillingPlanDefinition, 'stripePriceEnvKey' | 'lemonVariantEnvKey'>
> {
  const out = {} as Record<
    BillingPlanId,
    Omit<BillingPlanDefinition, 'stripePriceEnvKey' | 'lemonVariantEnvKey'>
  >;
  for (const [k, def] of Object.entries(BILLING_PLANS)) {
    const { stripePriceEnvKey: _s, lemonVariantEnvKey: _l, ...pub } = def;
    out[k as BillingPlanId] = pub;
  }
  return out;
}

const PLAN_ID_ALIASES: Record<string, BillingPlanId> = {
  sprint: 'sprint_7d',
  sprint_7d: 'sprint_7d',
  '7d': 'sprint_7d',
  emergency: 'sprint_7d',
  emergency_pass: 'sprint_7d',
  week: 'sprint_7d',
  pro: 'pro_monthly',
  pro_monthly: 'pro_monthly',
  pro_ua_monthly: 'pro_monthly',
  pro_monthly_usd: 'pro_monthly',
  pro_annual: 'pro_annual',
  pro_yearly: 'pro_annual',
  pro_ua_annual: 'pro_annual',
  pro_annual_usd: 'pro_annual',
  lifetime: 'lifetime',
  lifetime_ua: 'lifetime',
  lifetime_global: 'lifetime',
  lifetime_usd: 'lifetime',
};

export function resolveBillingPlan(
  planId?: string | null,
  interval?: BillingInterval | string | null,
): BillingPlanDefinition {
  const raw = (planId || '').trim().toLowerCase();
  if (raw && PLAN_ID_ALIASES[raw]) {
    const resolved = PLAN_ID_ALIASES[raw];
    if (resolved === 'pro_monthly' && interval === 'annual') {
      return BILLING_PLANS.pro_annual;
    }
    return BILLING_PLANS[resolved];
  }

  if (interval === 'annual') {
    return BILLING_PLANS.pro_annual;
  }
  if (interval === 'one_time') {
    return BILLING_PLANS.lifetime;
  }
  return BILLING_PLANS.pro_monthly;
}

export function normalizeCurrency(currency?: string | null): BillingCurrency {
  const upper = (currency || '').trim().toUpperCase();
  if (upper === 'UAH' || upper === 'USD' || upper === 'EUR') {
    return upper;
  }
  return 'USD';
}

export function getIso4217CurrencyCode(currency: BillingCurrency): 980 | 840 | 978 {
  switch (currency) {
    case 'UAH':
      return 980;
    case 'EUR':
      return 978;
    case 'USD':
    default:
      return 840;
  }
}

export function formatMoney(minorUnits: number, currency: BillingCurrency): string {
  const major = minorUnits / 100;
  const formatted = Number.isInteger(major)
    ? major.toLocaleString('en-US')
    : major.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  switch (currency) {
    case 'UAH':
      return `₴${formatted}`;
    case 'EUR':
      return `€${formatted}`;
    case 'USD':
    default:
      return `$${formatted}`;
  }
}

/**
 * FX normalization used for SaaS analytics rollups (MRR/Revenue in USD cents).
 * Overridable via FX_UAH_PER_USD (default 41.5) and FX_EUR_TO_USD (default 1.08).
 * Real charges and refunds always execute in the transaction's native minor currency.
 */
export function convertMinorToUsdCents(amountMinor: number, currency: BillingCurrency | string): number {
  const cur = normalizeCurrency(currency);
  if (cur === 'USD') return amountMinor;
  if (cur === 'UAH') {
    const rate = Number(process.env.FX_UAH_PER_USD);
    const divisor = Number.isFinite(rate) && rate > 0 ? rate : 41.5;
    return Math.round(amountMinor / divisor);
  }
  if (cur === 'EUR') {
    const rate = Number(process.env.FX_EUR_TO_USD);
    const multiplier = Number.isFinite(rate) && rate > 0 ? rate : 1.08;
    return Math.round(amountMinor * multiplier);
  }
  return amountMinor;
}

export function computePlanExpiration(plan: BillingPlanDefinition, fromDate = new Date()): string | null {
  if (plan.targetPlan === 'lifetime' || plan.durationDays === null) {
    return null;
  }
  return new Date(fromDate.getTime() + plan.durationDays * 86_400_000).toISOString();
}
