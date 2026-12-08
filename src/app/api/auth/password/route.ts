import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionUser,
  getUserById,
  setUserPassword,
  verifyPassword,
  MIN_PASSWORD_LENGTH,
  revokeAllOtherUserSessions,
  invalidateSessionUserCache,
} from '@/lib/serverDb';
import { validateStrictSameOrigin, checkRateLimit } from '@/lib/rateLimit';
import { extractSessionToken } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authPassword' });

export async function POST(req: NextRequest) {
  try {
    if (!validateStrictSameOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' }, { status: 403 });
    }

    const rateLimit = await checkRateLimit(req, 10, 60000, 'password_change');
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'Rate limit exceeded', code: 'RATE_LIMITED' }, { status: 429 });
    }

    const token = extractSessionToken(req);

    const sessionUser = token ? await getSessionUser(token) : null;
    if (!sessionUser) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
    }

    if (sessionUser.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    const user = await getUserById(sessionUser.id);
    if (!user) {
      return NextResponse.json({ error: 'User not found', code: 'USER_NOT_FOUND' }, { status: 404 });
    }

    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { currentPassword, newPassword } = body;

    // If user already has a password, verify it
    if (user.passwordHash) {
      if (!currentPassword || typeof currentPassword !== 'string' || currentPassword.length > 128 || !(await verifyPassword(currentPassword, user.passwordHash))) {
        return NextResponse.json({ error: 'Current password incorrect', code: 'WRONG_CURRENT_PASSWORD' }, { status: 400 });
      }
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 128) {
      return NextResponse.json(
        { error: `New password must be between ${MIN_PASSWORD_LENGTH} and 128 characters`, code: 'WEAK_PASSWORD' },
        { status: 400 }
      );
    }

    await setUserPassword(user.id, newPassword);

    // Invalidate every other session (DB + memory + session cache) so a stolen/old
    // session cannot survive a password change. The caller's current session stays valid.
    const revokedSessions = token ? await revokeAllOtherUserSessions(user.id, token) : 0;
    invalidateSessionUserCache(undefined, user.id);

    return NextResponse.json({ success: true, message: 'Password updated successfully', revokedSessions });
  } catch (err: unknown) {
    log.error('Password change failed', undefined, err);
    return NextResponse.json({ error: 'Server error', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
