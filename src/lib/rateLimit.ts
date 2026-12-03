import { NextRequest } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { BoundedCache, getOrCreateGlobalBoundedCache } from './boundedCache';

// Create a new ratelimiter, that allows X requests per window
// We use a dummy fallback for local dev if keys are not set, to avoid crashing.
const redis = (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && process.env.NODE_ENV !== 'test' && !process.env.VITEST)
  ? Redis.fromEnv()
  : null;

// Simple IPv4/IPv6 format validator to prevent header injection
export function isValidIp(ip: string): boolean {
  if (!ip || ip.length > 45) return false;
  const ipv4Match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return ipv4Match.slice(1, 5).every((octet) => {
      const n = Number(octet);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  // IPv6 must contain at least one colon (prevents plain hex tokens like "deadbeef")
  if (!ip.includes(':')) return false;
  return /^[0-9a-f:.]{2,45}$/i.test(ip);
}

export function getClientIp(req: NextRequest): string {
  const isTrusted =
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true' ||
    process.env.NODE_ENV !== 'production';

  if (isTrusted) {
    // Cloudflare Connecting IP (trusted when behind Cloudflare proxy)
    const cfIp = req.headers.get('cf-connecting-ip');
    if (cfIp && isValidIp(cfIp.trim())) {
      return cfIp.trim();
    }

    // x-real-ip is set by trusted reverse proxies (Nginx/Vercel/Cloud Run)
    const realIp = req.headers.get('x-real-ip');
    if (realIp && isValidIp(realIp.trim())) {
      return realIp.trim();
    }

    // x-forwarded-for: last trusted hop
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
  }

  // Next.js socket connection IP
  const nextIp = (req as unknown as { ip?: string }).ip;
  if (nextIp && isValidIp(nextIp)) {
    return nextIp;
  }

  return '127.0.0.1';
}


export function isTrustedDesktopOrExtensionOrigin(
  rawOrigin: string | null | undefined
): boolean {
  if (!rawOrigin || typeof rawOrigin !== 'string') return false;
  try {
    const parsed = new URL(rawOrigin.trim());
    const protocol = parsed.protocol.toLowerCase();
    const hostnameLower = parsed.hostname.toLowerCase();

    if (protocol === 'tauri:' && hostnameLower === 'localhost') {
      return true;
    }
    if (
      (protocol === 'https:' || protocol === 'http:') &&
      hostnameLower === 'tauri.localhost' &&
      !parsed.port
    ) {
      return true;
    }
    if (
      (protocol === 'chrome-extension:' || protocol === 'moz-extension:') &&
      Boolean(hostnameLower || parsed.host)
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isUrlOriginAllowed(
  rawUrl: string,
  allowedHosts: string[],
  strictSameOrigin: boolean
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
      if (hostnameLower === 'leetcode.com' || hostnameLower.endsWith('.leetcode.com')) {
        return true;
      }
    }

    if (protocol !== 'http:' && protocol !== 'https:') {
      return false;
    }

    return allowedHosts.includes(hostLower);
  } catch {
    return false;
  }
}

export function validateOrigin(
  req: NextRequest,
  options?: { strictSameOrigin?: boolean }
): boolean {
  const strictSameOrigin = Boolean(options?.strictSameOrigin);
  const origin = req.headers.get('origin');

  // Trusted desktop (Tauri) and extension origins send Sec-Fetch-Site: cross-site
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
    return true;
  }

  const host = (req.headers.get('host') || req.nextUrl.host || '').trim().toLowerCase();
  const devLocalHosts =
    process.env.NODE_ENV !== 'production'
      ? [
          'localhost',
          'localhost:3000',
          'localhost:3001',
          'localhost:5173',
          '127.0.0.1',
          '127.0.0.1:3000',
          '127.0.0.1:3001',
          '127.0.0.1:5173',
        ]
      : [];

  const allowedHosts = Array.from(
    new Set(
      [host, ...(strictSameOrigin ? [] : ['tauri.localhost']), ...devLocalHosts].filter(
        Boolean
      )
    )
  );

  // If Origin header is present, validate it authoritatively (a spoofed Referer cannot rescue a bad Origin)
  if (origin) {
    return isUrlOriginAllowed(origin, allowedHosts, strictSameOrigin);
  }

  if (referer) {
    return isUrlOriginAllowed(referer, allowedHosts, strictSameOrigin);
  }

  return false;
}

export function validateStrictSameOrigin(req: NextRequest): boolean {
  return validateOrigin(req, { strictSameOrigin: true });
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
const inMemoryStore = getOrCreateGlobalBoundedCache<
  string,
  { count: number; resetAt: number }
>('__ghostboardRateLimitStore', {
  maxEntries: MAX_RATE_LIMIT_ENTRIES,
  ttlMs: 15 * 60 * 1000,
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
