import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getUserById,
  setUserPassword,
  resetUserSessions,
  updateUser,
  MIN_PASSWORD_LENGTH,
} from '@/lib/serverDb';
import { consumeOneTimeCode, isWellFormedOneTimeCode } from '@/lib/oneTimeCodeStore';
import { validateOrigin, checkRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authResetPassword' });
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128, 'Password cannot exceed 128 characters'),
});

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json(
        { error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const rateLimit = await checkRateLimit(req, 10, 15 * 60_000, 'auth_reset_password');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: 'RATE_LIMITED', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = ResetPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Invalid token or password',
          code: 'VALIDATION_ERROR',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { token, password } = parsed.data;
    if (!isWellFormedOneTimeCode(token)) {
      return NextResponse.json(
        { error: 'Invalid or expired reset token', code: 'INVALID_RESET_TOKEN' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const payload = await consumeOneTimeCode<{ userId: string; email: string }>(
      'password_reset',
      token
    );
    if (!payload?.userId) {
      return NextResponse.json(
        { error: 'Invalid or expired reset token', code: 'INVALID_RESET_TOKEN' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const user = await getUserById(payload.userId);
    if (!user || user.isBanned) {
      return NextResponse.json(
        { error: 'Invalid or expired reset token', code: 'INVALID_RESET_TOKEN' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    await setUserPassword(user.id, password);
    await resetUserSessions(user.id);
    if (!user.emailVerified) {
      await updateUser(user.id, { emailVerified: true });
    }

    return NextResponse.json(
      { success: true, message: 'Password has been reset successfully.' },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    log.error('Reset password handler failed', undefined, err);
    return NextResponse.json(
      { error: 'Failed to reset password', code: 'SERVER_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
