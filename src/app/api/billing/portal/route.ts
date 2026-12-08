import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, validateOrigin, validateStrictSameOrigin } from '@/lib/rateLimit';
import { getAppBaseUrl } from '@/lib/oauth';
import { getSessionUser } from '@/lib/serverDb';
import { getUserBillingSummary, isStripeConfigured } from '@/lib/billing';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const bearerToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const isStrictSameOrigin = validateStrictSameOrigin(req);
  if (!isStrictSameOrigin && (!bearerToken || !validateOrigin(req))) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  const rateLimit = await checkRateLimit(req, 15, 60_000, 'billing_portal');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } },
    );
  }

  const origin = getAppBaseUrl(req);
  const cookieToken = isStrictSameOrigin
    ? req.cookies.get('ghostboard_session')?.value?.trim()
    : undefined;
  let sessionUser = cookieToken ? await getSessionUser(cookieToken) : null;
  if (!sessionUser && bearerToken && bearerToken !== cookieToken) {
    sessionUser = await getSessionUser(bearerToken);
  }

  if (!sessionUser) {
    return NextResponse.json({
      url: `${origin}/pricing`,
      provider: 'none',
    });
  }

  if (sessionUser.isBanned) {
    return NextResponse.json(
      { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
      { status: 403 },
    );
  }

  const summary = await getUserBillingSummary({
    userId: sessionUser.id,
    email: sessionUser.email,
    fallbackPlan: sessionUser.plan,
  });

  if (summary.provider === 'stripe' && isStripeConfigured()) {
    try {
      const Stripe = (await import('stripe')).default;
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!.trim());
      let customerId = sessionUser.stripeCustomerId?.trim() || null;
      if (!customerId) {
        const customers = await stripe.customers.list({
          email: sessionUser.email,
          limit: 1,
        });
        customerId = customers.data[0]?.id || null;
      }
      if (customerId) {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: `${origin}/settings?billing_managed=true`,
        });
        return NextResponse.json({ url: portal.url, provider: 'stripe' });
      }
    } catch {
      // Fallback to in-app subscription management view
    }
  }

  if (summary.provider === 'lemonsqueezy') {
    const storeSlug = process.env.LEMONSQUEEZY_STORE_SLUG?.trim();
    if (storeSlug) {
      return NextResponse.json({
        url: `https://${storeSlug}.lemonsqueezy.com/billing`,
        provider: 'lemonsqueezy',
      });
    }
  }

  return NextResponse.json({
    url: `${origin}/pricing?manage=subscription`,
    provider: summary.provider || (process.env.NODE_ENV === 'production' ? 'none' : 'sandbox'),
  });
}
