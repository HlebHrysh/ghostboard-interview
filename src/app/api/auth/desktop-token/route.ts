import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, createSession } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'desktopToken' });
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403 });
    }

    const rateLimit = await checkRateLimit(req, 15, 60_000, 'desktop_token');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const sessionToken = extractSessionToken(req);
    if (!sessionToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const user = await getSessionUser(sessionToken);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    // Create a new session specifically for the desktop device
    const desktopSession = await createSession(user.id, 'desktop');

    // `?mode=code` → return a single-use exchange code instead of the raw token, so the
    // browser can hand it to the desktop app via a URL without leaking the session token.
    if (req.nextUrl.searchParams.get('mode') === 'code') {
      const { code, expiresAt } = await issueOneTimeCode('desktop_auth', { token: desktopSession.token });
      return NextResponse.json({ code, expiresAt }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(
      {
        token: desktopSession.token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          plan: resolveEffectivePlan(user),
          role: user.role ?? null,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    log.error('Desktop token generation error', undefined, err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
