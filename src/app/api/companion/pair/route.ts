import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, createSession } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { getAppBaseUrl } from '@/lib/oauth';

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

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized. Please login first.' }, { status: 401 });
    }
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    // Generate a fresh session token specifically for the paired companion phone device
    const deviceSession = await createSession(user.id, 'phone');
    const baseUrl = getAppBaseUrl(req);
    const companionUrl = `${baseUrl}/companion/${deviceSession.token}?token=${deviceSession.token}`;
    const desktopDeepLink = `ghostboard://pair?token=${deviceSession.token}`;

    return NextResponse.json(
      {
        success: true,
        token: deviceSession.token,
        userId: user.id,
        email: user.email,
        companionUrl,
        desktopDeepLink,
        expiresAt: deviceSession.expiresAt,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as { message?: string })?.message || 'Internal error' }, { status: 500 });
  }
}
