import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, createSession } from '@/lib/serverDb';
import { bindDesktopHandshake } from '@/lib/desktopHandshakeStore';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { checkRateLimit, getSafeCorsHeaders, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'desktopBind' });
export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: { ...getSafeCorsHeaders(req, 'POST, OPTIONS'), 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const corsHeaders = {
    ...getSafeCorsHeaders(req, 'POST, OPTIONS'),
    'Cache-Control': 'private, no-store',
  };
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json(
        { error: 'Origin mismatch' },
        { status: 403, headers: corsHeaders }
      );
    }

    const rateLimit = await checkRateLimit(req, 30, 60000, 'desktop_bind');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: corsHeaders }
      );
    }

    const body = await req.json().catch(() => ({}));
    const handshakeId = body?.handshakeId || body?.handshake;
    const directToken = body?.token;

    if (!handshakeId || typeof handshakeId !== 'string') {
      return NextResponse.json(
        { error: 'Missing handshakeId' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Determine current user session: check directToken, or cookie, or auth header
    const candidateToken =
      (typeof directToken === 'string' && directToken) ||
      extractSessionToken(req);

    if (!candidateToken) {
      return NextResponse.json(
        { error: 'Unauthorized: No active user session to bind', code: 'AUTH_REQUIRED' },
        { status: 401, headers: corsHeaders }
      );
    }

    const user = await getSessionUser(candidateToken);
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized: User not found in database', code: 'INVALID_SESSION' },
        { status: 401, headers: corsHeaders }
      );
    }

    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: corsHeaders }
      );
    }

    // Create a dedicated desktop session for the user
    const desktopSession = await createSession(user.id, 'desktop');

    const publicUser = {
      id: user.id,
      email: user.email,
      name: user.name ?? null,
      plan: resolveEffectivePlan(user),
      role: user.role ?? null,
    };

    const bound = await bindDesktopHandshake(handshakeId, {
      token: desktopSession.token,
      user: publicUser,
    });

    if (!bound) {
      return NextResponse.json(
        { error: 'Handshake expired or invalid', code: 'HANDSHAKE_EXPIRED' },
        { status: 404, headers: corsHeaders }
      );
    }

    const { code } = await issueOneTimeCode('desktop_auth', { token: desktopSession.token });
    const deepLink = `ghostboard://auth?code=${encodeURIComponent(code)}`;

    return NextResponse.json(
      {
        success: true,
        user: publicUser,
        token: desktopSession.token,
        exchangeCode: code,
        deepLink,
        handshakeId,
      },
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    log.error('Desktop bind error', undefined, err);
    return NextResponse.json(
      { error: 'Failed to bind session to desktop handshake' },
      { status: 500, headers: corsHeaders }
    );
  }
}
