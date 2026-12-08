import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getUserByEmail, createSession, verifyPassword, hashPassword } from '@/lib/serverDb';
import { validateOrigin, checkRateLimit, checkKeyRateLimit, getClientIp } from '@/lib/rateLimit';
import { corsPreflight, withCors } from '@/lib/cors';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authLogin' });
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

function invalidCredentials(req: NextRequest) {
  return withCors(
    req,
    NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE, code: 'INVALID_CREDENTIALS' },
      { status: 401 }
    ),
    'POST, OPTIONS'
  );
}

let dummyHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(crypto.randomBytes(24).toString('hex'));
  }
  return dummyHashPromise;
}

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'POST, OPTIONS');
}

/**
 * POST /api/auth/login
 * Body: { email, password, client?: 'web' | 'desktop' }
 *
 * Error codes (translated on the client):
 *  INVALID_EMAIL, PASSWORD_REQUIRED, INVALID_CREDENTIALS (uniform 401 for unknown user /
 *  wrong password / passwordless account — prevents enumeration), ACCOUNT_SUSPENDED, RATE_LIMITED
 *
 * - web: sets the httpOnly `ghostboard_session` cookie.
 * - desktop: returns the session token in the body (the Electron app runs from file://
 *   and cannot use cookies). Cross-origin pages cannot read this response, so returning
 *   the token is safe; the password is still required.
 */
export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return withCors(
        req,
        NextResponse.json({ error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' }, { status: 403 }),
        'POST, OPTIONS'
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, password } = body as { email?: unknown; password?: unknown };
    const client = body?.client === 'desktop' ? 'desktop' : 'web';

    // Brute-force protection: max 10 login attempts per minute per IP
    const rateLimit = await checkRateLimit(req, 10, 60000, 'auth_login');
    if (!rateLimit.allowed) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Too many attempts', code: 'RATE_LIMITED', retryAfterSec: rateLimit.retryAfterSec },
          { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
        ),
        'POST, OPTIONS'
      );
    }

    if (!email || typeof email !== 'string' || !email.includes('@') || email.length > 254) {
      return withCors(
        req,
        NextResponse.json({ error: 'Invalid email', code: 'INVALID_EMAIL' }, { status: 400 }),
        'POST, OPTIONS'
      );
    }
    if (!password || typeof password !== 'string' || password.length > 128) {
      return withCors(
        req,
        NextResponse.json({ error: 'Password required', code: 'PASSWORD_REQUIRED' }, { status: 400 }),
        'POST, OPTIONS'
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    // Account brute-force protection keyed by (email, client IP) instead of email alone:
    // an unauthenticated attacker (incl. one rotating spoofed X-Forwarded-For values) can
    // no longer lock a legitimate user out of their own account, while a single source is
    // still capped at 5 attempts / 15 min per account. IPs from forwarding headers are only
    // trusted when TRUST_PROXY is set (see getClientIp).
    const clientIp = getClientIp(req);
    const pairKey = crypto.createHash('sha256').update(`${normalizedEmail}|${clientIp}`).digest('hex');
    const emailRateLimit = await checkKeyRateLimit(pairKey, 5, 15 * 60 * 1000, 'auth_login_email_ip');
    if (!emailRateLimit.allowed) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Too many attempts', code: 'RATE_LIMITED', retryAfterSec: emailRateLimit.retryAfterSec },
          { status: 429, headers: { 'Retry-After': String(emailRateLimit.retryAfterSec) } }
        ),
        'POST, OPTIONS'
      );
    }

    const user = await getUserByEmail(normalizedEmail);

    // Always run a full scrypt verification (against a dummy hash for unknown users /
    // passwordless accounts) so response timing does not reveal whether an account exists.
    const storedHash = user?.passwordHash || (await getDummyPasswordHash());
    const isPasswordValid = await verifyPassword(password, storedHash);

    if (!user || !user.passwordHash || !isPasswordValid) {
      // Uniform response: no USER_NOT_FOUND / WRONG_PASSWORD / PASSWORD_NOT_SET distinction
      // (prevents account enumeration).
      return invalidCredentials(req);
    }

    // Only reveal suspension state to callers that proved knowledge of the password.
    if (user.isBanned) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
          { status: 403 }
        ),
        'POST, OPTIONS'
      );
    }

    const session = await createSession(user.id, client === 'desktop' ? 'desktop' : 'web');
    const publicUser = { id: user.id, email: user.email, name: user.name, plan: user.plan, role: user.role };

    const response = NextResponse.json(
      client === 'desktop'
        ? { success: true, user: publicUser, token: session.token }
        : { success: true, user: publicUser }
    );
    response.cookies.set('ghostboard_session', session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    });
    return withCors(req, response, 'POST, OPTIONS');
  } catch (err: unknown) {
    log.error('Error during login', undefined, err);
    return withCors(
      req,
      NextResponse.json({ error: 'Login failed', code: 'SERVER_ERROR' }, { status: 500 }),
      'POST, OPTIONS'
    );
  }
}
