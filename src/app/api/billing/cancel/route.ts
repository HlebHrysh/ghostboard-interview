import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken } from '@/lib/devGuard';
import { getSessionUser } from '@/lib/serverDb';
import { logger } from '@/lib/logger';
import {
  BillingDatabaseUnavailableError,
  cancelProviderSubscription,
  getUserBillingSummary,
  updateUserSubscriptionCancelState,
} from '@/lib/billing';

export const dynamic = 'force-dynamic';

const log = logger.child({ component: 'billingCancelRoute' });

export async function POST(req: NextRequest) {
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  const rl = await checkRateLimit(req, 10, 60_000, 'billing_cancel');
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${rl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  const token = extractSessionToken(req);
  const sessionUser = token ? await getSessionUser(token) : null;
  if (!sessionUser) {
    return NextResponse.json(
      { error: 'Authentication required', code: 'AUTH_REQUIRED' },
      { status: 401 },
    );
  }
  if (sessionUser.isBanned) {
    return NextResponse.json(
      { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
      { status: 403 },
    );
  }

  try {
    const summary = await getUserBillingSummary({
      userId: sessionUser.id,
      email: sessionUser.email,
      fallbackPlan: sessionUser.plan,
    });

    if (summary.plan === 'free') {
      return NextResponse.json(
        { error: 'No active paid subscription to cancel' },
        { status: 400 },
      );
    }

    if (summary.plan === 'lifetime' || summary.billingCycle === 'one_time') {
      return NextResponse.json(
        { error: 'One-time passes and lifetime plans do not auto-renew' },
        { status: 400 },
      );
    }

    const cancelRes = await cancelProviderSubscription({
      provider: summary.provider,
      subscriptionId: summary.subscriptionId,
    });

    const nextExpiresAt = cancelRes.endsAt ?? summary.planExpiresAt;
    await updateUserSubscriptionCancelState({
      userId: sessionUser.id,
      stripeCustomerId: sessionUser.stripeCustomerId,
      email: sessionUser.email,
      provider: summary.provider || 'stripe',
      subscriptionId: summary.subscriptionId,
      cancelAtPeriodEnd: true,
      planExpiresAt: nextExpiresAt,
    });

    return NextResponse.json({
      success: true,
      cancelAtPeriodEnd: true,
      remoteCancelled: cancelRes.remoteCancelled,
      plan: summary.plan,
      planExpiresAt: nextExpiresAt,
      provider: summary.provider,
      message:
        'Subscription auto-renewal cancelled. Your access continues until the end of the current period.',
    });
  } catch (err) {
    if (err instanceof BillingDatabaseUnavailableError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 },
      );
    }
    log.error('Failed to cancel subscription', { userId: sessionUser.id }, err);
    return NextResponse.json(
      { error: 'Unable to cancel subscription right now. Please try again.' },
      { status: 502 },
    );
  }
}
