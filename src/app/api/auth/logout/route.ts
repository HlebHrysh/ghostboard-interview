import { NextRequest, NextResponse } from 'next/server';
import { deleteSession } from '@/lib/serverDb';
import { validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'authLogout' });

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch', code: 'ORIGIN_MISMATCH' }, { status: 403 });
    }

    const token = extractSessionToken(req);
    if (token) {
      await deleteSession(token);
    }

    const response = NextResponse.json({ success: true });
    response.cookies.set('ghostboard_session', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      path: '/',
    });

    return response;
  } catch (err: unknown) {
    log.error('Logout failed', undefined, err);
    return NextResponse.json({ error: 'Logout failed' }, { status: 500 });
  }
}
