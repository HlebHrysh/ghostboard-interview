import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser, updateUser } from '@/lib/serverDb';
import { extractSessionToken } from '@/lib/devGuard';
import { validateOrigin, checkRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'profileNotifications' });
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

const NotificationsSchema = z.object({
  marketingOptOut: z.boolean(),
});

export async function GET(req: NextRequest) {
  try {
    const token = extractSessionToken(req);
    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, marketingOptOut: Boolean(user.marketingOptOut) },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    log.error('Failed to read notification preferences', undefined, err);
    return NextResponse.json(
      { error: 'Failed to read notification preferences' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json(
        { error: 'Forbidden origin', code: 'ORIGIN_MISMATCH' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const rateLimit = await checkRateLimit(req, 30, 60_000, 'profile_notifications');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: 'RATE_LIMITED', retryAfterSec: rateLimit.retryAfterSec },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);
    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = NotificationsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid payload', code: 'VALIDATION_ERROR' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const updated = await updateUser(user.id, { marketingOptOut: parsed.data.marketingOptOut });
    return NextResponse.json(
      {
        success: true,
        marketingOptOut: Boolean(updated?.marketingOptOut ?? parsed.data.marketingOptOut),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    log.error('Failed to update notification preferences', undefined, err);
    return NextResponse.json(
      { error: 'Failed to update notification preferences' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
