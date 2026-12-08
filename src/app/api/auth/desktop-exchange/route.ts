import { NextRequest, NextResponse } from 'next/server';
import { consumeOneTimeCode, isWellFormedOneTimeCode } from '@/lib/oneTimeCodeStore';
import { checkRateLimit, getSafeCorsHeaders } from '@/lib/rateLimit';
import { getSessionUser } from '@/lib/serverDb';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'desktopExchange' });

export const dynamic = 'force-dynamic';

interface DesktopAuthCodePayload {
  token: string;
}

/**
 * POST /api/auth/desktop-exchange
 * Redeems a short-lived single-use exchange code (delivered to the desktop app via a
 * `ghostboard://` deep link or a loopback redirect) for the desktop session token.
 * The raw session token therefore never appears in any URL.
 */
export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: { ...getSafeCorsHeaders(req, 'POST, OPTIONS'), 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const headers = { ...getSafeCorsHeaders(req, 'POST, OPTIONS'), 'Cache-Control': 'no-store' };
  try {
    const rateLimit = await checkRateLimit(req, 30, 60_000, 'desktop_exchange');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...headers, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { code?: unknown };
    if (!isWellFormedOneTimeCode(body.code)) {
      return NextResponse.json({ error: 'Invalid code', code: 'INVALID_CODE' }, { status: 400, headers });
    }

    const payload = await consumeOneTimeCode<DesktopAuthCodePayload>('desktop_auth', body.code);
    if (!payload?.token) {
      return NextResponse.json(
        { error: 'Code expired or already used', code: 'CODE_CONSUMED' },
        { status: 410, headers }
      );
    }

    const user = await getSessionUser(payload.token);
    if (!user || user.isBanned) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    }

    return NextResponse.json(
      {
        token: payload.token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          plan: user.plan,
          role: user.role ?? null,
        },
      },
      { headers }
    );
  } catch (err) {
    log.error('Desktop code exchange error', undefined, err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500, headers });
  }
}
