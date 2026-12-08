/**
 * oneTimeCodeStore.ts
 * Short-lived, single-use opaque codes that stand in for raw session tokens in URLs.
 *
 * Raw session tokens must never travel in URL query strings (they leak into browser
 * history, proxy/server access logs, Referer headers and crash reporters). Instead a
 * random 256-bit code is placed in the URL and redeemed exactly once, server-side,
 * via a POST body / Authorization header.
 *
 * Backends:
 * - Upstash Redis (atomic GETDEL) when UPSTASH_REDIS_REST_URL/TOKEN are configured
 * - globalThis in-memory Map in development / vitest (get+delete in one tick = atomic)
 */

import crypto from 'crypto';
import { Redis } from '@upstash/redis';
import { isProduction } from './envGuard';
import { logger } from './logger';

const log = logger.child({ component: 'oneTimeCodeStore' });

export type OneTimeCodePurpose =
  | 'desktop_auth'
  | 'companion_sse'
  | 'companion_pair'
  | 'password_reset';

export interface OneTimeCodeRecord<T = unknown> {
  purpose: OneTimeCodePurpose;
  payload: T;
  expiresAt: number;
}

const REDIS_PREFIX = 'ghostboard:otc:';
export const DEFAULT_CODE_TTL_SECONDS = 60;
const MAX_MEM_ENTRIES = 10_000;

const g = globalThis as unknown as { __ghostboardOneTimeCodes?: Map<string, OneTimeCodeRecord> };
const memCodes = g.__ghostboardOneTimeCodes || (g.__ghostboardOneTimeCodes = new Map<string, OneTimeCodeRecord>());

function isRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && !process.env.VITEST
  );
}

let redisClient: Redis | null = null;
function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }
  return redisClient;
}

function keyFor(purpose: OneTimeCodePurpose, code: string): string {
  return `${REDIS_PREFIX}${purpose}:${code}`;
}

function gcMemory(): void {
  const now = Date.now();
  for (const [k, v] of memCodes) if (v.expiresAt <= now) memCodes.delete(k);
  while (memCodes.size >= MAX_MEM_ENTRIES) {
    const oldest = memCodes.keys().next().value;
    if (!oldest) break;
    memCodes.delete(oldest);
  }
}

export function isWellFormedOneTimeCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(code);
}

/** Issues a new single-use code bound to `payload`. */
export async function issueOneTimeCode<T>(
  purpose: OneTimeCodePurpose,
  payload: T,
  ttlSec: number = DEFAULT_CODE_TTL_SECONDS
): Promise<{ code: string; expiresAt: number }> {
  const code = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + ttlSec * 1000;
  const record: OneTimeCodeRecord<T> = { purpose, payload, expiresAt };

  if (isRedisConfigured()) {
    try {
      await getRedis().set(keyFor(purpose, code), JSON.stringify(record), { ex: ttlSec });
      return { code, expiresAt };
    } catch (err) {
      if (isProduction()) throw err;
      log.warn('[oneTimeCodeStore] Redis issue failed, using memory', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  gcMemory();
  memCodes.set(keyFor(purpose, code), record as OneTimeCodeRecord);
  return { code, expiresAt };
}

/** Redeems a code exactly once. Returns the payload or `null` if unknown/expired/used. */
export async function consumeOneTimeCode<T>(
  purpose: OneTimeCodePurpose,
  code: unknown
): Promise<T | null> {
  if (!isWellFormedOneTimeCode(code)) return null;
  const key = keyFor(purpose, code);
  const now = Date.now();

  if (isRedisConfigured()) {
    try {
      const raw = await getRedis().getdel<string | OneTimeCodeRecord<T>>(key);
      memCodes.delete(key);
      if (!raw) return null;
      const record = (typeof raw === 'string' ? JSON.parse(raw) : raw) as OneTimeCodeRecord<T>;
      if (record.purpose !== purpose || now > record.expiresAt) return null;
      return record.payload;
    } catch (err) {
      if (isProduction()) throw err;
      log.warn('[oneTimeCodeStore] Redis consume failed, using memory', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const record = memCodes.get(key) as OneTimeCodeRecord<T> | undefined;
  memCodes.delete(key);
  if (!record || record.purpose !== purpose || now > record.expiresAt) return null;
  return record.payload;
}
