import { NextRequest, NextResponse } from 'next/server';
import { POST as billingCheckoutPost } from '@/app/api/billing/checkout/route';
import { BILLING_PLANS } from '@/lib/billing/plans';

interface PlanConfig {
  name: string;
  description: string;
  amountCents: number;
  mode: 'payment' | 'subscription';
  targetPlan: 'pro' | 'lifetime';
  interval?: 'month' | 'year';
  displayPrice: string;
}

export function getPlanConfig(
  planId: string,
  billingCycle: 'monthly' | 'annual' = 'monthly',
): PlanConfig {
  const p = planId.toLowerCase();
  if (p.includes('sprint') || p.includes('emergency') || p.includes('7d')) {
    return {
      name: BILLING_PLANS.sprint_7d.name,
      description: BILLING_PLANS.sprint_7d.description,
      amountCents: BILLING_PLANS.sprint_7d.amountsMinor.USD,
      mode: 'payment',
      targetPlan: 'pro',
      displayPrice: `$${Math.round(BILLING_PLANS.sprint_7d.amountsMinor.USD / 100)}`,
    };
  }
  if (p.includes('lifetime')) {
    return {
      name: BILLING_PLANS.lifetime.name,
      description: BILLING_PLANS.lifetime.description,
      amountCents: BILLING_PLANS.lifetime.amountsMinor.USD,
      mode: 'payment',
      targetPlan: 'lifetime',
      displayPrice: `$${Math.round(BILLING_PLANS.lifetime.amountsMinor.USD / 100)}`,
    };
  }
  if (billingCycle === 'annual' || p.includes('annual')) {
    return {
      name: BILLING_PLANS.pro_annual.name,
      description: BILLING_PLANS.pro_annual.description,
      amountCents: BILLING_PLANS.pro_annual.amountsMinor.USD,
      mode: 'subscription',
      targetPlan: 'pro',
      interval: 'year',
      displayPrice: `$${Math.round(BILLING_PLANS.pro_annual.amountsMinor.USD / 100)}/yr`,
    };
  }
  return {
    name: BILLING_PLANS.pro_monthly.name,
    description: BILLING_PLANS.pro_monthly.description,
    amountCents: BILLING_PLANS.pro_monthly.amountsMinor.USD,
    mode: 'subscription',
    targetPlan: 'pro',
    interval: 'month',
    displayPrice: `$${Math.round(BILLING_PLANS.pro_monthly.amountsMinor.USD / 100)}/mo`,
  };
}

/**
 * Legacy compatibility wrapper — delegates all checkouts to `/api/billing/checkout`.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  return billingCheckoutPost(req);
}
