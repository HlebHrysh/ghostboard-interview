import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/serverDb';
import { extractSessionToken } from '@/lib/devGuard';
import {
  FREE_TIER_QUOTAS,
  getBillingCapabilities,
  getPublicBillingPlans,
  getUserBillingSummary,
} from '@/lib/billing';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = extractSessionToken(req);
  const sessionUser = token ? await getSessionUser(token) : null;
  const capabilities = getBillingCapabilities();
  const publicPlans = getPublicBillingPlans();

  if (!sessionUser) {
    return NextResponse.json(
      {
        authenticated: false,
        plan: 'free',
        planExpiresAt: null,
        provider: null,
        billingCycle: null,
        cancelAtPeriodEnd: false,
        lastPaymentId: null,
        cardTokenAvailable: false,
        freeQuotas: FREE_TIER_QUOTAS,
        capabilities,
        plans: publicPlans,
      },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
        },
      },
    );
  }

  const summary = await getUserBillingSummary({
    userId: sessionUser.id,
    email: sessionUser.email,
    fallbackPlan: sessionUser.plan,
  });

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: sessionUser.id,
        email: sessionUser.email,
        name: sessionUser.name,
        plan: summary.plan,
      },
      plan: summary.plan,
      planExpiresAt: summary.planExpiresAt,
      provider: summary.provider,
      billingCycle: summary.billingCycle,
      cancelAtPeriodEnd: summary.cancelAtPeriodEnd,
      lastPaymentId: summary.lastPaymentId,
      cardTokenAvailable: summary.cardTokenAvailable,
      freeQuotas: FREE_TIER_QUOTAS,
      capabilities,
      plans: publicPlans,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
  );
}
