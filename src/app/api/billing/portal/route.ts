import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, validateStrictSameOrigin } from '@/lib/rateLimit';
import { getSessionUser } from '@/lib/serverDb';
import { getUserBillingSummary, isStripeConfigured } from '@/lib/billing';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!validateStrictSameOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  const rateLimit = await checkRateLimit(req, 15, 60_000, 'billing_portal');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } },
    );
  }

  const origin = req.nextUrl.origin;
  const token = req.cookies.get('ghostboard_session')?.value;
  const sessionUser = token ? await getSessionUser(token) : null;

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
      const customers = await stripe.customers.list({
        email: sessionUser.email,
        limit: 1,
      });
      if (customers.data.length > 0) {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customers.data[0].id,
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
    provider: summary.provider || 'sandbox',
  });
}
