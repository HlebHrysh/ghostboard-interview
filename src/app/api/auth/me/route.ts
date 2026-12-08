import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/serverDb';
import { corsPreflight, withCors } from '@/lib/cors';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authMe' });
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, OPTIONS');
}

export async function GET(req: NextRequest) {
  try {
    const sessionToken = extractSessionToken(req);

    if (!sessionToken) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false },
          { headers: NO_STORE_HEADERS }
        ),
        'GET, OPTIONS'
      );
    }

    const user = await getSessionUser(sessionToken);
    if (!user) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false },
          { headers: NO_STORE_HEADERS }
        ),
        'GET, OPTIONS'
      );
    }

    if (user.isBanned) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false, code: 'ACCOUNT_SUSPENDED' },
          { status: 403, headers: NO_STORE_HEADERS }
        ),
        'GET, OPTIONS'
      );
    }

    const effectivePlan = resolveEffectivePlan(user);

    return withCors(
      req,
      NextResponse.json(
        {
          authenticated: true,
          user: {
            id: user.id,
            email: user.email,
            name: user.name ?? null,
            plan: effectivePlan,
            rawPlan: user.plan,
            effectivePlan,
            role: user.role ?? null,
            emailVerified: Boolean(user.emailVerified),
            marketingOptOut: Boolean(user.marketingOptOut),
            cancelAtPeriodEnd: Boolean(user.cancelAtPeriodEnd),
          },
        },
        { headers: NO_STORE_HEADERS }
      ),
      'GET, OPTIONS'
    );
  } catch (err) {
    log.error('Auth me lookup failed', undefined, err);
    return withCors(
      req,
      NextResponse.json(
        { authenticated: false, error: 'Database temporarily unavailable', code: 'SERVICE_UNAVAILABLE' },
        { status: 503, headers: NO_STORE_HEADERS }
      ),
      'GET, OPTIONS'
    );
  }
}
