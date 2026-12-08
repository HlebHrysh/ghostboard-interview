import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSessionUser } from '@/lib/serverDb';
import { signSessionPayload, verifySessionSignature } from '@/lib/server/session';
import { extractSessionToken } from '@/lib/devGuard';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authSession' });
export const dynamic = 'force-dynamic';

interface EphemeralGuestPayload {
  guestId: string;
  type: 'guest';
  exp: number;
}

function mintGuestToken(guestId: string, ttlMs: number): string {
  const payload: EphemeralGuestPayload = {
    guestId,
    type: 'guest',
    exp: Date.now() + ttlMs,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signSessionPayload(`guest:${b64}`);
  return `guest.${b64}.${sig}`;
}

function verifyGuestToken(token: string): EphemeralGuestPayload | null {
  if (!token.startsWith('guest.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, b64, sig] = parts;
  if (!b64 || !sig || !verifySessionSignature(`guest:${b64}`, sig)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as EphemeralGuestPayload;
    if (decoded.type !== 'guest' || !decoded.guestId || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp <= Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const sessionToken = extractSessionToken(req);

    if (!sessionToken) {
      return NextResponse.json(
        { authenticated: false },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const guest = verifyGuestToken(sessionToken);
    if (guest) {
      return NextResponse.json(
        {
          authenticated: true,
          guest: true,
          user: {
            id: guest.guestId,
            email: `${guest.guestId}@guest.ghostboard.local`,
            name: 'Guest User',
            plan: 'free',
            role: 'user',
            isGuest: true,
          },
        },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const user = await getSessionUser(sessionToken);
    if (!user) {
      return NextResponse.json(
        { authenticated: false },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    if (user.isBanned) {
      return NextResponse.json(
        { authenticated: false, code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    return NextResponse.json(
      {
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          plan: user.plan,
          role: user.role ?? null,
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    log.error('Session GET failed', undefined, err);
    return NextResponse.json({ authenticated: false }, { status: 500 });
  }
}

/**
 * POST /api/auth/session
 * Mint a stateless HMAC-signed ephemeral guest session (zero DB pollution)
 */
export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const client = body?.client === 'desktop' ? 'desktop' : 'web';

    // Strict rate limit on minting guest sessions (max 5 guest sessions per 15 mins per IP)
    const rateLimit = await checkRateLimit(req, 5, 15 * 60 * 1000, 'auth_guest_session');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: 'Забагато запитів на створення сесій. Спробуйте пізніше.',
          code: 'RATE_LIMITED',
          retryAfterSec: rateLimit.retryAfterSec,
        },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const guestId = `guest_${crypto.randomBytes(8).toString('hex')}`;
    const guestEmail = `${guestId}@guest.ghostboard.local`;
    const ttlMs = 7 * 24 * 60 * 60 * 1000;
    const guestToken = mintGuestToken(guestId, ttlMs);

    const publicUser = {
      id: guestId,
      email: guestEmail,
      name: 'Guest User',
      plan: 'free',
      role: 'user',
      isGuest: true,
    };

    if (client === 'desktop') {
      return NextResponse.json(
        { success: true, user: publicUser, token: guestToken },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const response = NextResponse.json(
      { success: true, user: publicUser },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
    response.cookies.set('ghostboard_session', guestToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60, // 7 days for guest session
      path: '/',
    });
    return response;
  } catch (err) {
    log.error('Session POST failed', undefined, err);
    return NextResponse.json({ error: 'Failed to create session', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
