import { NextRequest, NextResponse } from 'next/server';
import {
  pollDesktopHandshake,
  consumeDesktopHandshake,
  verifyPkceVerifier,
} from '@/lib/desktopHandshakeStore';
import { checkRateLimit, getSafeCorsHeaders } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'desktopPoll' });
export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...getSafeCorsHeaders(req, 'GET, OPTIONS'),
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(req: NextRequest) {
  const corsHeaders = {
    ...getSafeCorsHeaders(req, 'GET, OPTIONS'),
    'Cache-Control': 'no-store',
  };
  try {
    const handshakeId = req.nextUrl.searchParams.get('handshake');
    if (!handshakeId) {
      return NextResponse.json(
        { error: 'Missing handshake parameter', code: 'MISSING_HANDSHAKE' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(handshakeId)) {
      return NextResponse.json(
        { error: 'Invalid handshake parameter', code: 'INVALID_HANDSHAKE' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Rate limit polling: fixed bucket prevents attacker-controlled handshakeId from bypassing IP limit
    const rateLimit = await checkRateLimit(req, 240, 60000, 'desktop_poll');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: corsHeaders }
      );
    }

    const codeVerifier =
      req.nextUrl.searchParams.get('code_verifier') ??
      req.nextUrl.searchParams.get('codeVerifier') ??
      undefined;

    const record = await pollDesktopHandshake(handshakeId);
    if (!record) {
      return NextResponse.json(
        { ready: false, error: 'Handshake expired or not found', code: 'HANDSHAKE_NOT_FOUND' },
        { status: 404, headers: corsHeaders }
      );
    }

    if (record.status === 'ready' && record.token) {
      if (record.codeChallenge) {
        if (!codeVerifier || !verifyPkceVerifier(record.codeChallenge, codeVerifier)) {
          return NextResponse.json(
            { ready: false, error: 'PKCE verification failed', code: 'PKCE_VERIFICATION_FAILED' },
            { status: 401, headers: corsHeaders }
          );
        }
      }

      // One-time atomic release: the handshake is deleted in the same step the token
      // is read, so a second poll with this handshakeId can never obtain the token.
      const consumed = await consumeDesktopHandshake(handshakeId, codeVerifier);
      if (!consumed || !consumed.token) {
        return NextResponse.json(
          { ready: false, error: 'Handshake already consumed', code: 'HANDSHAKE_CONSUMED' },
          { status: 410, headers: corsHeaders }
        );
      }
      return NextResponse.json(
        {
          ready: true,
          status: 'ready',
          token: consumed.token,
          user: consumed.user,
        },
        { headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        ready: false,
        status: 'pending',
        expiresAt: record.expiresAt,
      },
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    log.error('Desktop handshake poll failed', undefined, err);
    return NextResponse.json(
      { error: 'Polling error', ready: false },
      { status: 500, headers: corsHeaders }
    );
  }
}
