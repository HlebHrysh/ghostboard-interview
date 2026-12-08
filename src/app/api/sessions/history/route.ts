import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionUser,
  saveInterviewSession,
  getUserInterviewSessions,
  deleteSavedSession,
} from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const rateLimit = await checkRateLimit(req, 30, 60000, 'sessions_history_write');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const user = token ? await getSessionUser(token) : null;

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: authentication required' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    const userId = user.id;

    const body = await req.json().catch(() => ({}));
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 200) : undefined;
    const rawDuration = Number(body?.durationSec);
    const durationSec = Number.isFinite(rawDuration) ? Math.max(0, Math.min(86400, Math.floor(rawDuration))) : 0;
    const items = Array.isArray(body?.items) ? body.items.slice(0, 200) : [];

    const saved = await saveInterviewSession(userId, {
      title,
      durationSec,
      items,
    });

    return NextResponse.json({ success: true, session: saved }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as { message?: string })?.message || 'Помилка збереження сесії' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(req, 60, 60000, 'sessions_history_read');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    const userId = user.id;

    const history = await getUserInterviewSessions(userId);
    return NextResponse.json({ success: true, history }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Database temporarily unavailable', code: 'SERVICE_UNAVAILABLE' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const rateLimit = await checkRateLimit(req, 30, 60000, 'sessions_history_delete');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const user = token ? await getSessionUser(token) : null;

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(req.url);
    const queryId = searchParams.get('id');
    const body = queryId ? null : await req.json().catch(() => ({}));
    const rawId = queryId || body?.id || body?.sessionId;
    const sessionId = typeof rawId === 'string' ? rawId.trim() : '';

    if (!sessionId || sessionId.length > 128) {
      return NextResponse.json(
        { error: 'Valid session id is required' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const deleted = await deleteSavedSession(sessionId, user.id);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: 'Session not found' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, deletedId: sessionId },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as { message?: string })?.message || 'Failed to delete session' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
