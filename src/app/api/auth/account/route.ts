import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, resetUserSessions, deleteUser } from '@/lib/serverDb';
import { cancelProviderSubscription } from '@/lib/billing/providers';
import { extractSessionToken } from '@/lib/devGuard';
import { validateStrictSameOrigin, checkRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authAccountDelete' });
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function DELETE(req: NextRequest) {
  try {
    if (!validateStrictSameOrigin(req)) {
      return NextResponse.json(
        { error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const rateLimit = await checkRateLimit(req, 5, 60 * 60_000, 'auth_account_delete');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: 'RATE_LIMITED', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);
    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // Best-effort cancellation of active remote subscription before permanent GDPR deletion
    try {
      const profile =
        user.candidateProfile &&
        typeof user.candidateProfile === 'object' &&
        !Array.isArray(user.candidateProfile)
          ? (user.candidateProfile as Record<string, unknown>)
          : null;
      const billingMeta =
        profile?._billing && typeof profile._billing === 'object' && !Array.isArray(profile._billing)
          ? (profile._billing as Record<string, unknown>)
          : null;

      const providerRaw = billingMeta?.provider;
      const subscriptionId =
        (typeof billingMeta?.subscriptionId === 'string' && billingMeta.subscriptionId) ||
        (typeof billingMeta?.providerSubscriptionId === 'string' &&
          billingMeta.providerSubscriptionId) ||
        (typeof billingMeta?.stripeSubscriptionId === 'string' &&
          billingMeta.stripeSubscriptionId) ||
        undefined;

      if (
        (providerRaw === 'stripe' || providerRaw === 'lemonsqueezy') &&
        subscriptionId
      ) {
        await cancelProviderSubscription({
          provider: providerRaw,
          subscriptionId,
        }).catch((subErr) => {
          log.warn('Failed to cancel remote subscription during GDPR delete', { userId: user.id }, subErr);
        });
      }
    } catch (metaErr) {
      log.warn('Billing metadata read error during GDPR delete', { userId: user.id }, metaErr);
    }

    await resetUserSessions(user.id);
    const deleted = await deleteUser(user.id);

    const res = NextResponse.json(
      { success: true, deleted, message: 'Account deleted.' },
      { status: 200, headers: NO_STORE_HEADERS }
    );
    res.cookies.set('ghostboard_session', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      path: '/',
    });
    return res;
  } catch (err) {
    log.error('Account deletion failed', undefined, err);
    return NextResponse.json(
      { error: 'Failed to delete account', code: 'SERVER_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
