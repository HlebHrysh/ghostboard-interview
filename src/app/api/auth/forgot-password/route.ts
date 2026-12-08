import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserByEmail } from '@/lib/serverDb';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { sendPasswordResetEmail } from '@/lib/mail';
import { getAppBaseUrl } from '@/lib/oauth';
import { validateOrigin, checkRateLimit, checkKeyRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authForgotPassword' });
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254),
  locale: z.string().trim().max(16).optional(),
});

const UNIFORM_RESPONSE = {
  success: true,
  message: 'If an account exists for that email, a password reset link has been sent.',
};

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json(
        { error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const ipRateLimit = await checkRateLimit(req, 5, 15 * 60_000, 'auth_forgot_password_ip');
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: 'RATE_LIMITED', retryAfterSec: ipRateLimit.retryAfterSec },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(ipRateLimit.retryAfterSec) } }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = ForgotPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Valid email address is required', code: 'INVALID_EMAIL' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const emailLimit = await checkKeyRateLimit(
      normalizedEmail,
      3,
      15 * 60_000,
      'auth_forgot_password_email'
    );
    if (!emailLimit.allowed) {
      // Return uniform 200 so per-email throttling cannot be abused to enumerate accounts
      return NextResponse.json(UNIFORM_RESPONSE, { status: 200, headers: NO_STORE_HEADERS });
    }

    const user = await getUserByEmail(normalizedEmail);
    if (user && !user.isBanned) {
      try {
        const { code } = await issueOneTimeCode(
          'password_reset',
          { userId: user.id, email: user.email },
          1800
        );
        const resetUrl = `${getAppBaseUrl(req)}/auth/reset-password?token=${encodeURIComponent(code)}`;
        await sendPasswordResetEmail(user.email, resetUrl, parsed.data.locale);
      } catch (mailErr) {
        log.error('Failed to process password reset delivery', { userId: user.id }, mailErr);
      }
    }

    return NextResponse.json(UNIFORM_RESPONSE, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    log.error('Forgot password handler failed', undefined, err);
    return NextResponse.json(
      { error: 'Failed to process request', code: 'SERVER_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
