import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, validateStrictSameOrigin } from '@/lib/rateLimit';
import {
  createAdminToken,
  getExpectedAdminPassword,
  revokeAdminToken,
  verifyAdminToken,
} from '@/lib/adminGuard';
import { sanitizeRelativePath } from '@/lib/redirectSafety';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'adminAuth' });
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function POST(req: NextRequest) {
  if (!validateStrictSameOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }

  // Brute-force protection: max 5 admin login attempts per minute per IP
  const rateLimit = await checkRateLimit(req, 5, 60000, 'admin_auth');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Забагато спроб входу. Зачекайте ${rateLimit.retryAfterSec} сек.` },
      { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  const body = await req.json().catch(() => ({}));
  const { password, from } = body as { password?: unknown; from?: unknown };
  // Only same-origin relative paths may be used as post-login redirect targets.
  const redirectTo = sanitizeRelativePath(typeof from === 'string' ? from : null, '/admin');

  if (!password || typeof password !== 'string' || password.length > 128) {
    return NextResponse.json({ error: "Пароль обов'язковий" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const expected = getExpectedAdminPassword();
  if (!expected || (process.env.NODE_ENV === 'production' && expected.length < 16)) {
    log.error('ADMIN_PASSWORD / ADMIN_SECRET env var is missing or too weak for production');
    return NextResponse.json({ error: 'Сервер не налаштований' }, { status: 503, headers: NO_STORE_HEADERS });
  }

  if (!timingSafeEqualStrings(password.trim(), expected)) {
    return NextResponse.json({ error: 'Невірний пароль' }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const token = await createAdminToken();
  const res = NextResponse.json({ success: true, redirectTo }, { headers: NO_STORE_HEADERS });
  res.cookies.set('ghostboard_admin_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 60 * 60 * 24, // 24 hours
    path: '/',
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!validateStrictSameOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const rateLimit = await checkRateLimit(req, 20, 60000, 'admin_logout');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  // Server-side invalidation: verify signature before adding to denylist to prevent denylist flooding
  const existing = req.cookies.get('ghostboard_admin_session')?.value;
  if (existing && (await verifyAdminToken(existing))) {
    await revokeAdminToken(existing);
  }

  const res = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set('ghostboard_admin_session', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 0,
    path: '/',
  });
  return res;
}
