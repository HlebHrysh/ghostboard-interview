import { NextRequest, NextResponse } from 'next/server';
import { createDesktopHandshake } from '@/lib/desktopHandshakeStore';
import { checkRateLimit, getSafeCorsHeaders } from '@/lib/rateLimit';
import { getAppBaseUrl } from '@/lib/oauth';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'desktopInit' });
export const dynamic = 'force-dynamic';
const PKCE_CHALLENGE_REGEX = /^[A-Za-z0-9_-]{43,128}$/;

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...getSafeCorsHeaders(req, 'GET, POST, OPTIONS'),
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: NextRequest) {
  const corsHeaders = {
    ...getSafeCorsHeaders(req, 'GET, POST, OPTIONS'),
    'Cache-Control': 'no-store',
  };
  try {
    // Anti-abuse rate limit: 20 handshake inits per minute per IP
    const rateLimit = await checkRateLimit(req, 20, 60000, 'desktop_init');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: corsHeaders }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      code_challenge?: unknown;
      codeChallenge?: unknown;
    };
    const rawChallenge = body.code_challenge ?? body.codeChallenge;
    let codeChallenge: string | undefined;
    if (rawChallenge !== undefined && rawChallenge !== null && rawChallenge !== '') {
      if (typeof rawChallenge !== 'string' || !PKCE_CHALLENGE_REGEX.test(rawChallenge)) {
        return NextResponse.json(
          { error: 'Invalid PKCE code_challenge format', code: 'INVALID_CODE_CHALLENGE' },
          { status: 400, headers: corsHeaders }
        );
      }
      codeChallenge = rawChallenge;
    }

    const handshake = await createDesktopHandshake(codeChallenge ? { codeChallenge } : undefined);

    const origin = getAppBaseUrl(req);
    const loginUrl = `${origin}/auth/login?client=desktop&handshake=${handshake.id}`;
    const signupUrl = `${origin}/auth/signup?client=desktop&handshake=${handshake.id}`;

    return NextResponse.json(
      {
        success: true,
        handshakeId: handshake.id,
        expiresAt: handshake.expiresAt,
        pkceRequired: Boolean(codeChallenge),
        loginUrl,
        signupUrl,
      },
      {
        headers: corsHeaders,
      }
    );
  } catch (err: unknown) {
    log.error('Failed to initialize desktop handshake', undefined, err);
    return NextResponse.json(
      { error: 'Failed to initialize desktop handshake' },
      { status: 500, headers: corsHeaders }
    );
  }
}
