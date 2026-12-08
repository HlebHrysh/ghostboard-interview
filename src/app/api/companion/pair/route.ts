import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, createSession } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { getAppBaseUrl } from '@/lib/oauth';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { extractSessionToken } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'companionPair' });
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const rateLimit = await checkRateLimit(req, 30, 60000, 'companion_pair');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);

    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized. Please login first.' }, { status: 401 });
    }
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    // Generate a fresh session token specifically for the paired companion phone device
    const deviceSession = await createSession(user.id, 'phone');
    const { code, expiresAt: codeExpiresAt } = await issueOneTimeCode(
      'companion_pair',
      { token: deviceSession.token, userId: user.id },
      300
    );
    const baseUrl = getAppBaseUrl(req);
    const companionUrl = `${baseUrl}/companion?code=${encodeURIComponent(code)}`;
    const desktopDeepLink = `ghostboard://pair?code=${encodeURIComponent(code)}`;

    return NextResponse.json(
      {
        success: true,
        code,
        token: deviceSession.token,
        userId: user.id,
        email: user.email,
        companionUrl,
        desktopDeepLink,
        codeExpiresAt,
        expiresAt: deviceSession.expiresAt,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    log.error('Companion pair failed', undefined, err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
