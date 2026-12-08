import { NextRequest, NextResponse } from 'next/server';
import {
  getUserByEmail,
  createUserWithPassword,
  createSession,
  MIN_PASSWORD_LENGTH,
  UserAlreadyExistsError,
} from '@/lib/serverDb';
import { validateOrigin, checkRateLimit, checkKeyRateLimit } from '@/lib/rateLimit';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { sendWelcomeEmail } from '@/lib/mail';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authRegister' });

/**
 * POST /api/auth/register
 * Body: { email, password, name?, role? }
 *
 * Error codes: INVALID_EMAIL, WEAK_PASSWORD, EMAIL_TAKEN, RATE_LIMITED
 *
 * Previously this used findOrCreateUser, which meant "registering" with someone else's
 * email silently logged you into their account. Now an existing email is rejected.
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { email, password, name, role, level, locale } = body;
    const client = body?.client === 'desktop' ? 'desktop' : 'web';

    // Anti-spam: max 5 registrations per minute per IP
    const rateLimit = await checkRateLimit(req, 5, 60000, 'auth_register');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts', code: 'RATE_LIMITED', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    if (!email || typeof email !== 'string' || email.trim().length > 254 || !EMAIL_REGEX.test(email.trim())) {
      return NextResponse.json({ error: 'Invalid email', code: 'INVALID_EMAIL' }, { status: 400 });
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
      return NextResponse.json(
        { error: `Password must be between ${MIN_PASSWORD_LENGTH} and 128 characters`, code: 'WEAK_PASSWORD' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    // Anti-abuse: max 5 registration attempts per 15 minutes per email address
    const emailRateLimit = await checkKeyRateLimit(cleanEmail, 5, 15 * 60 * 1000, 'auth_register_email');
    if (!emailRateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts for this email address', code: 'RATE_LIMITED', retryAfterSec: emailRateLimit.retryAfterSec },
        { status: 429, headers: { 'Retry-After': String(emailRateLimit.retryAfterSec) } }
      );
    }

    if (await getUserByEmail(cleanEmail)) {
      return NextResponse.json({ error: 'Email already registered', code: 'EMAIL_TAKEN' }, { status: 409 });
    }

    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : cleanEmail.split('@')[0];
    const cleanRole = typeof role === 'string' && role.trim() ? role.trim().slice(0, 80) : 'Software Engineer';
    const cleanLevel = typeof level === 'string' && level.trim() ? level.trim().slice(0, 40) : undefined;

    let user;
    try {
      user = await createUserWithPassword({
        email: cleanEmail,
        password,
        name: cleanName,
        plan: 'free',
        candidateProfile: {
          role: cleanRole,
          ...(cleanLevel ? { level: cleanLevel } : {}),
        },
      });
    } catch (createErr) {
      if (createErr instanceof UserAlreadyExistsError) {
        return NextResponse.json({ error: 'Email already registered', code: 'EMAIL_TAKEN' }, { status: 409 });
      }
      throw createErr;
    }

    const session = await createSession(user.id, client === 'desktop' ? 'desktop' : 'web');
    void sendWelcomeEmail(cleanEmail, cleanName, typeof locale === 'string' ? locale : undefined).catch(() => {});

    const publicUser = { id: user.id, email: user.email, name: user.name, plan: user.plan, role: user.role };
    const desktopExtras =
      client === 'desktop'
        ? {
            token: session.token,
            exchangeCode: (await issueOneTimeCode('desktop_auth', { token: session.token })).code,
          }
        : {};

    const response = NextResponse.json({
      success: true,
      user: publicUser,
      ...desktopExtras,
    });

    response.cookies.set('ghostboard_session', session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    });

    return response;
  } catch (err: unknown) {
    log.error('Registration failed', undefined, err);
    return NextResponse.json({ error: 'Registration failed', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
