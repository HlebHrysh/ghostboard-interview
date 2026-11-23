import { NextRequest, NextResponse } from 'next/server';
import { createDesktopHandshake } from '@/lib/desktopHandshakeStore';
import { checkRateLimit, getSafeCorsHeaders } from '@/lib/rateLimit';
import { getAppBaseUrl } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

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

    const handshake = await createDesktopHandshake();

    const origin = getAppBaseUrl(req);
    const loginUrl = `${origin}/auth/login?client=desktop&handshake=${handshake.id}`;
    const signupUrl = `${origin}/auth/signup?client=desktop&handshake=${handshake.id}`;

    return NextResponse.json(
      {
        success: true,
        handshakeId: handshake.id,
        expiresAt: handshake.expiresAt,
        loginUrl,
        signupUrl,
      },
      {
        headers: corsHeaders,
      }
    );
  } catch (err: unknown) {
    console.error('[/api/auth/desktop-init] Error:', err);
    return NextResponse.json(
      { error: 'Failed to initialize desktop handshake' },
      { status: 500, headers: corsHeaders }
    );
  }
}
