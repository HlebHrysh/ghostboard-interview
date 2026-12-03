import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/serverDb';
import { checkRateLimit } from '@/lib/rateLimit';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';

export const dynamic = 'force-dynamic';

const SSE_TICKET_TTL_SECONDS = 30;

/**
 * POST /api/companion/ticket
 * Auth: `Authorization: Bearer <session token>` or the httpOnly session cookie.
 *
 * EventSource cannot send custom headers, so instead of putting the raw session token
 * in the SSE URL the client first exchanges it (via header) for a 30-second, single-use
 * ticket, and opens `/api/companion/stream?ticket=<ticket>`.
 * Also sets the httpOnly `ghostboard_session` cookie so subsequent same-origin requests
 * (including EventSource reconnects) do not need any token in query parameters.
 */
export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  const rateLimit = await checkRateLimit(req, 30, 60_000, 'companion_ticket');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      { status: 429, headers: { ...headers, 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  const token =
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    req.cookies.get('ghostboard_session')?.value;
  const user = token ? await getSessionUser(token) : null;
  if (!token || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (user.isBanned) {
    return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403, headers });
  }

  const { code, expiresAt } = await issueOneTimeCode('companion_sse', { token }, SSE_TICKET_TTL_SECONDS);
  const res = NextResponse.json({ ticket: code, expiresAt }, { headers });
  res.cookies.set('ghostboard_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60,
    path: '/',
  });
  return res;
}
