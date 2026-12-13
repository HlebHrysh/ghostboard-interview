import crypto from 'node:crypto';
import { isIP } from 'node:net';
import { NextRequest } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { BoundedCache, getOrCreateGlobalBoundedCache } from './boundedCache';

// Create a new ratelimiter, that allows X requests per window
// We use a dummy fallback for local dev if keys are not set, to avoid crashing.
const redis = (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && process.env.NODE_ENV !== 'test' && !process.env.VITEST)
  ? Redis.fromEnv()
  : null;

// Strict IPv4/IPv6 format validator using Node net.isIP to prevent header injection and malformed IPv6
export function isValidIp(ip: string): boolean {
  if (!ip || typeof ip !== 'string' || ip.length > 45) return false;
  const trimmed = ip.trim();
  if (!trimmed || trimmed.includes(',')) return false;
  return isIP(trimmed) !== 0;
}

export function getClientIp(req: NextRequest): string {
  const isProd = process.env.NODE_ENV === 'production';
  const trustCloudflare =
    process.env.TRUST_CLOUDFLARE === '1' ||
    process.env.TRUST_CLOUDFLARE === 'true';
  const trustProxy =
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    !isProd;

  // 1. Cloudflare Connecting IP is trusted ONLY when TRUST_CLOUDFLARE=true
  if (trustCloudflare) {
    const cfIp = req.headers.get('cf-connecting-ip')?.trim();
    if (cfIp && isValidIp(cfIp)) {
      return cfIp;
    }
  }

  // 2. Trusted reverse proxy (Cloud Run / Nginx / Vercel): take the rightmost hop from x-forwarded-for FIRST.
  // Never trust client-spoofable x-real-ip or cf-connecting-ip ahead of x-forwarded-for.
  if (trustProxy) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      const hops = forwarded
        .split(',')
        .map((h) => h.trim())
        .filter((h) => isValidIp(h));

      if (hops.length > 0) {
        return hops[hops.length - 1];
      }
    }

    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp && isValidIp(realIp)) {
      return realIp;
    }

    // In local dev/Vitest suites without x-forwarded-for/x-real-ip, permit synthetic cf-connecting-ip for test isolation ONLY
    if (!isProd && process.env.VITEST) {
      const cfTestIp = req.headers.get('cf-connecting-ip')?.trim();
      if (cfTestIp && isValidIp(cfTestIp)) {
        return cfTestIp;
      }
    }
  }

  // 3. Next.js socket connection IP
  const nextIp = (req as unknown as { ip?: string }).ip?.trim();
  if (nextIp && isValidIp(nextIp)) {
    return nextIp;
  }

  // 4. Avoid collapsing all users onto a shared '127.0.0.1' rate-limit bucket in production
  if (isProd) {
    const ua = req.headers.get('user-agent') || '';
    const lang = req.headers.get('accept-language') || '';
    const enc = req.headers.get('accept-encoding') || '';
    if (ua || lang || enc) {
      const fp = crypto
        .createHash('sha256')
        .update(`${ua}|${lang}|${enc}`)
        .digest('hex')
        .slice(0, 16);
      return `anon:${fp}`;
    }
  }

  return '127.0.0.1';
}

let cachedExtensionIdsRaw: string | undefined;
let cachedExtensionIdsSet = new Set<string>();

function getAllowedExtensionIds(): Set<string> {
  const raw = process.env.ALLOWED_EXTENSION_IDS || '';
  if (raw === cachedExtensionIdsRaw) {
    return cachedExtensionIdsSet;
  }
  cachedExtensionIdsRaw = raw;
  cachedExtensionIdsSet = new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[a-z0-9_-]{8,64}$/.test(s))
  );
  return cachedExtensionIdsSet;
}

export function isTrustedDesktopOrExtensionOrigin(
  rawOrigin: string | null | undefined
): boolean {
  if (!rawOrigin || typeof rawOrigin !== 'string') return false;
  try {
    const parsed = new URL(rawOrigin.trim());
    const protocol = parsed.protocol.toLowerCase();
    const hostnameLower = parsed.hostname.toLowerCase();
    const isProd = process.env.NODE_ENV === 'production';

    if (protocol === 'tauri:' && hostnameLower === 'localhost') {
      return true;
    }
    if (
      protocol === 'https:' &&
      hostnameLower === 'tauri.localhost' &&
      !parsed.port
    ) {
      return true;
    }
    // Plaintext http://tauri.localhost is allowed ONLY outside production
    if (
      !isProd &&
      protocol === 'http:' &&
      hostnameLower === 'tauri.localhost' &&
      !parsed.port
    ) {
      return true;
    }
    // No wildcard chrome-extension://* or moz-extension://*: require explicit allowlist in ALLOWED_EXTENSION_IDS
    if (protocol === 'chrome-extension:' || protocol === 'moz-extension:') {
      const extId = (hostnameLower || parsed.host || '').toLowerCase();
      if (!extId) return false;
      const allowedIds = getAllowedExtensionIds();
      return allowedIds.has(extId);
    }
    return false;
  } catch {
    return false;
  }
}

const DEV_LOCAL_HOST_SET = new Set([
  'localhost',
  'localhost:3000',
  'localhost:3001',
  'localhost:5173',
  '127.0.0.1',
  '127.0.0.1:3000',
  '127.0.0.1:3001',
  '127.0.0.1:5173',
]);
const BEARER_HEADER_REGEX = /^Bearer\s+\S+/i;

function isUrlOriginAllowed(
  rawUrl: string,
  requestHost: string,
  strictSameOrigin: boolean,
  allowExtensionSites: boolean
): boolean {
  try {
    const parsed = new URL(rawUrl);
    const protocol = parsed.protocol.toLowerCase();
    const hostLower = parsed.host.toLowerCase();
    const hostnameLower = parsed.hostname.toLowerCase();

    if (!strictSameOrigin) {
      if (isTrustedDesktopOrExtensionOrigin(rawUrl)) {
        return true;
      }
      if (
        allowExtensionSites &&
        protocol === 'https:' &&
        (hostnameLower === 'leetcode.com' || hostnameLower.endsWith('.leetcode.com'))
      ) {
        return true;
      }
    }

    if (protocol !== 'http:' && protocol !== 'https:') {
      return false;
    }

    if (requestHost && hostLower === requestHost) {
      return true;
    }
    if (!strictSameOrigin && hostLower === 'tauri.localhost') {
      return true;
    }
    if (process.env.NODE_ENV !== 'production' && DEV_LOCAL_HOST_SET.has(hostLower)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function validateOrigin(
  req: NextRequest,
  options?: { strictSameOrigin?: boolean; allowExtensionSites?: boolean }
): boolean {
  const strictSameOrigin = Boolean(options?.strictSameOrigin);
  const allowExtensionSites = Boolean(options?.allowExtensionSites);
  const origin = req.headers.get('origin');

  // Trusted desktop (Tauri) and allowlisted extension origins send Sec-Fetch-Site: cross-site
  // when calling the production API from tauri://localhost or https://tauri.localhost.
  if (!strictSameOrigin && origin && isTrustedDesktopOrExtensionOrigin(origin)) {
    return true;
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const referer = req.headers.get('referer');

  if (!origin && !referer) {
    const method = (req.method || 'GET').toUpperCase();
    if (!MUTATING_METHODS.has(method)) {
      return true;
    }
    // Mutating requests without Origin AND without Referer:
    // allow Bearer-authenticated desktop/CLI clients, reject cookie/anonymous browser-like calls in prod.
    const hasBearer = Boolean(req.headers.get('authorization')?.match(BEARER_HEADER_REGEX));
    if (hasBearer) {
      return true;
    }
    if (process.env.NODE_ENV === 'production' || Boolean(req.headers.get('sec-fetch-mode'))) {
      return false;
    }
    return true;
  }

  const host = (req.headers.get('host') || req.nextUrl.host || '').trim().toLowerCase();

  // If Origin header is present, validate it authoritatively (a spoofed Referer cannot rescue a bad Origin)
  if (origin) {
    return isUrlOriginAllowed(origin, host, strictSameOrigin, allowExtensionSites);
  }

  if (referer) {
    return isUrlOriginAllowed(referer, host, strictSameOrigin, allowExtensionSites);
  }

  return false;
}

export function validateStrictSameOrigin(req: NextRequest): boolean {
  return validateOrigin(req, { strictSameOrigin: true, allowExtensionSites: false });
}

export function getSafeCorsHeaders(
  req: NextRequest,
  methods = 'POST, OPTIONS',
  extraHeaders = 'Authorization, Content-Type, x-ghostboard-client'
): Record<string, string> {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': extraHeaders,
    Vary: 'Origin',
  };
  if (origin && validateOrigin(req)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSec: number;
}

const MAX_RATE_LIMIT_ENTRIES = 50_000;
// Use 24h ceiling TTL on the cache map so hourly/daily rate limits are governed by each entry's exact resetAt
const inMemoryStore = getOrCreateGlobalBoundedCache<
  string,
  { count: number; resetAt: number }
>('__ghostboardRateLimitStore', {
  maxEntries: MAX_RATE_LIMIT_ENTRIES,
  ttlMs: 24 * 60 * 60 * 1000,
});
const rateLimiterCache = new BoundedCache<string, Ratelimit>({
  maxEntries: 256,
  ttlMs: 60 * 60 * 1000,
});

// Prevent memory leak by cleaning up expired entries periodically
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, value] of inMemoryStore.entries()) {
    if (now > value.resetAt) {
      inMemoryStore.delete(key);
    }
  }
}, 60000);
if (cleanupTimer && typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

export function resetRateLimits(): void {
  inMemoryStore.clear();
}

function checkInMemoryRateLimit(
  identifier: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const current = inMemoryStore.get(identifier);
  if (!current || now > current.resetAt) {
    if (!current && inMemoryStore.size >= MAX_RATE_LIMIT_ENTRIES) {
      for (const [k, v] of inMemoryStore.entries()) {
        if (now > v.resetAt) inMemoryStore.delete(k);
      }
      if (inMemoryStore.size >= MAX_RATE_LIMIT_ENTRIES) {
        const oldestKey = inMemoryStore.keys().next().value;
        if (oldestKey) inMemoryStore.delete(oldestKey);
      }
    }
    inMemoryStore.set(identifier, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, limit, retryAfterSec: 0 };
  }
  if (current.count < limit) {
    current.count++;
    return { allowed: true, remaining: limit - current.count, limit, retryAfterSec: 0 };
  }
  const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
  return { allowed: false, remaining: 0, limit, retryAfterSec };
}

/**
 * Enforces rate limiting per arbitrary key (IP, email, session token) and action bucket using Upstash Redis.
 */
export async function checkKeyRateLimit(
  key: string,
  limit: number = 30,
  windowMs: number = 60000,
  bucket: string = 'general'
): Promise<RateLimitResult> {
  const identifier = `${bucket}:${key}`;

  // Fallback for local development and test environment without Redis keys
  if (!redis) {
    return checkInMemoryRateLimit(identifier, limit, windowMs);
  }

  try {
    const windowString = `${Math.ceil(windowMs / 1000)} s` as Parameters<typeof Ratelimit.slidingWindow>[1];
    const cacheKey = `${limit}:${windowString}`;
    let ratelimit = rateLimiterCache.get(cacheKey);
    if (!ratelimit) {
      ratelimit = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, windowString),
        analytics: true,
      });
      rateLimiterCache.set(cacheKey, ratelimit);
    }

    const { success, limit: rlLimit, remaining, reset } = await ratelimit.limit(identifier);

    return {
      allowed: success,
      remaining,
      limit: rlLimit,
      retryAfterSec: success ? 0 : Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
    };
  } catch {
    return checkInMemoryRateLimit(identifier, limit, windowMs);
  }
}

/**
 * Enforces rate limiting per client IP and action bucket using Upstash Redis.
 */
export async function checkRateLimit(
  req: NextRequest,
  limit: number = 30,
  windowMs: number = 60000,
  bucket: string = 'general'
): Promise<RateLimitResult> {
  const ip = getClientIp(req);
  return checkKeyRateLimit(ip, limit, windowMs, bucket);
}
