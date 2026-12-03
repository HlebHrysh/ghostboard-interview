import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, validateStrictSameOrigin } from '@/lib/rateLimit';
import { getOrCreateGlobalBoundedCache } from '@/lib/boundedCache';
import { hydrateDesktopFleetFromRedis } from '@/lib/desktopFleetStore';
const ADMIN_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const encoder = new TextEncoder();

// ── Admin session revocation (logout invalidation) ─────────────────────
// Admin tokens are stateless HMAC tokens, so logout must add the token to a
// denylist for the remainder of its lifetime. L1 = bounded globalThis cache (per instance),
// L2 = Upstash Redis REST (shared across instances) when configured.
const REVOKED_ADMIN_PREFIX = 'ghostboard:admin:revoked:';
const revokedAdminTokens = getOrCreateGlobalBoundedCache<string, number>(
  '__ghostboardRevokedAdminTokens',
  {
    maxEntries: 5_000,
    ttlMs: ADMIN_TOKEN_MAX_AGE_MS,
  }
);

function isRevocationRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && !process.env.VITEST
  );
}

async function redisRestCommand(command: (string | number)[]): Promise<unknown> {
  const res = await fetch(process.env.UPSTASH_REDIS_REST_URL as string, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Redis REST ${res.status}`);
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

async function hashAdminToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function adminTokenExpiry(token: string): number {
  const ts = parseInt(token.split('.')[1] ?? '', 10);
  return Number.isFinite(ts) ? ts + ADMIN_TOKEN_MAX_AGE_MS : Date.now() + ADMIN_TOKEN_MAX_AGE_MS;
}

/**
 * Revokes an admin session token for the rest of its lifetime (used on admin logout).
 */
export async function revokeAdminToken(token?: string | null): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;
  const expiresAt = adminTokenExpiry(token);
  const ttlSec = Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000));
  const hash = await hashAdminToken(token);
  revokedAdminTokens.set(hash, expiresAt);
  // Opportunistic GC of expired denylist entries
  const now = Date.now();
  for (const [k, exp] of revokedAdminTokens) if (exp <= now) revokedAdminTokens.delete(k);
  if (isRevocationRedisConfigured()) {
    try {
      await redisRestCommand(['SET', `${REVOKED_ADMIN_PREFIX}${hash}`, '1', 'EX', ttlSec]);
    } catch (err) {
      console.error('[adminGuard] Failed to persist admin token revocation:', err);
    }
  }
  return true;
}

/** Returns true if the admin token has been revoked (logged out). */
export async function isAdminTokenRevoked(token: string): Promise<boolean> {
  const hash = await hashAdminToken(token);
  const local = revokedAdminTokens.get(hash);
  if (local !== undefined) {
    if (local > Date.now()) return true;
    revokedAdminTokens.delete(hash);
  }
  if (isRevocationRedisConfigured()) {
    try {
      const result = await redisRestCommand(['EXISTS', `${REVOKED_ADMIN_PREFIX}${hash}`]);
      if (Number(result) > 0) {
        revokedAdminTokens.set(hash, adminTokenExpiry(token));
        return true;
      }
    } catch (err) {
      console.error('[adminGuard] Revocation lookup failed:', err);
      // Fail closed in production: if we cannot verify revocation state, deny.
      if (process.env.NODE_ENV === 'production') return true;
    }
  }
  return false;
}

export function getAdminSecret(): string {
  const secret = (process.env.ADMIN_PASSWORD || process.env.ADMIN_SECRET || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (secret.length >= 16) {
      return secret;
    }
    throw new Error('[SECURITY FATAL] ADMIN_PASSWORD or ADMIN_SECRET must be configured with at least 16 characters in production.');
  }
  if (secret.length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return 'ghostboard_test_environment_ephemeral_secret_key_32_chars!';
  }
  throw new Error('[SECURITY FATAL] ADMIN_PASSWORD or ADMIN_SECRET environment variable is missing.');
}

async function getHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

/**
 * Creates an HMAC-SHA256 signed session token for authenticated admins.
 * Format: admin.<timestamp>.<signature>
 */
export async function createAdminToken(): Promise<string> {
  const secret = getAdminSecret();
  const timestamp = Date.now().toString();
  const key = await getHmacKey(secret, ['sign']);
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(`admin:${timestamp}`));
  const signature = Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `admin.${timestamp}.${signature}`;
}

/**
 * Verifies that the admin token has a valid HMAC signature and has not expired.
 */
export async function verifyAdminToken(token?: string | null): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;

  const [, timestampStr, signature] = parts;
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;

  const now = Date.now();
  // Reject future tokens (> 1 min clock drift) or expired tokens (> 24 hours)
  if (timestamp > now + 60000 || now - timestamp > ADMIN_TOKEN_MAX_AGE_MS) {
    return false;
  }

  if (typeof signature !== 'string' || signature.length !== 64) {
    return false;
  }

  try {
    const sigBytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      const byte = parseInt(signature.slice(i * 2, i * 2 + 2), 16);
      if (isNaN(byte)) return false;
      sigBytes[i] = byte;
    }

    const secret = getAdminSecret();
    const key = await getHmacKey(secret, ['verify']);
    const validSig = await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(`admin:${timestampStr}`));
    if (!validSig) return false;
    // Logged-out admin sessions are rejected even if the signature is still valid.
    return !(await isAdminTokenRevoked(token));
  } catch {
    return false;
  }
}

/**
 * Strips sensitive fields (such as passwordHash) before returning user records in admin responses.
 */
export function sanitizeAdminUser<T extends object>(
  user: T
): Omit<T, 'passwordHash'> {
  const { passwordHash: _omitted, ...safeUser } = user as T & { passwordHash?: unknown };
  return safeUser as Omit<T, 'passwordHash'>;
}

/**
 * Centralized admin authentication guard.
 * Verifies Origin on mutating methods, enforces rate limiting, and verifies the ghostboard_admin_session cookie.
 *
 * @returns NextResponse with 401/403/429 if unauthorized, null if authorized.
 */
export async function requireAdmin(req: NextRequest): Promise<NextResponse | null> {
  const method = req.method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !validateStrictSameOrigin(req)) {
    return NextResponse.json(
      { error: 'Forbidden: Origin mismatch' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Rate limit admin endpoint access: 30 requests per minute per IP (3000 in test mode)
  const limit = (process.env.NODE_ENV === 'test' || process.env.VITEST) ? 3000 : 30;
  const rateLimit = await checkRateLimit(req, limit, 60000, 'admin_access');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Занадто багато запитів. Зачекайте ${rateLimit.retryAfterSec} сек.` },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.retryAfterSec),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const adminCookie = req.cookies.get('ghostboard_admin_session')?.value;
  const isValid = adminCookie ? await verifyAdminToken(adminCookie) : false;
  if (!isValid) {
    return NextResponse.json(
      { error: 'Unauthorized: Admin access required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (req.nextUrl?.pathname?.startsWith('/api/admin/desktop')) {
    await hydrateDesktopFleetFromRedis();
  }

  return null; // Authorized — proceed
}
