/**
 * desktopHandshakeStore.ts
 * Manages secure 10-minute pairing handshakes between the Ghostboard Desktop HUD
 * and web-based login / registration.
 *
 * Backends:
 * - Upstash Redis (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) in production / cloud
 * - globalThis in-memory Map in development / vitest
 */

import crypto from 'crypto';
import { Redis } from '@upstash/redis';
import { isProduction } from './envGuard';
import { logger } from './logger';
import { getOrCreateGlobalBoundedCache } from './boundedCache';

const log = logger.child({ component: 'desktopHandshakeStore' });

export interface DesktopHandshakeUser {
  id: string;
  email: string;
  name?: string | null;
  plan: string;
  role?: string | null;
}

export interface DesktopHandshakeRecord {
  id: string;
  status: 'pending' | 'ready' | 'expired';
  token?: string;
  user?: DesktopHandshakeUser;
  createdAt: number;
  expiresAt: number;
}

export const HANDSHAKE_TTL_SECONDS = 10 * 60; // 10 minutes
const REDIS_HANDSHAKE_PREFIX = 'ghostboard:desktop:handshake:';

// ── Bounded in-memory store fallback for dev / tests ──────────────────
const memHandshakes = getOrCreateGlobalBoundedCache<string, DesktopHandshakeRecord>(
  '__desktopHandshakes',
  {
    maxEntries: 5_000,
    ttlMs: HANDSHAKE_TTL_SECONDS * 1000,
  }
);

function isRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL &&
    process.env.UPSTASH_REDIS_REST_TOKEN &&
    !process.env.VITEST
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

/**
 * Generate cryptographically secure short handshake ID (16 hex chars)
 */
export function generateHandshakeId(): string {
  return crypto.randomBytes(8).toString('hex');
}

/**
 * Create a new pending handshake for a desktop application instance
 */
export async function createDesktopHandshake(): Promise<DesktopHandshakeRecord> {
  const id = generateHandshakeId();
  const now = Date.now();
  const expiresAt = now + HANDSHAKE_TTL_SECONDS * 1000;

  const record: DesktopHandshakeRecord = {
    id,
    status: 'pending',
    createdAt: now,
    expiresAt,
  };

  // Store in L1 globalThis Map for <1ms local lookup alongside Redis
  memHandshakes.set(id, record);

  if (isRedisConfigured()) {
    try {
      const redis = getRedis();
      await redis.set(
        `${REDIS_HANDSHAKE_PREFIX}${id}`,
        JSON.stringify(record),
        { ex: HANDSHAKE_TTL_SECONDS }
      );
      return record;
    } catch (err) {
      log.warn('[desktopHandshakeStore] Redis create failed, falling back to memory store:', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (isProduction()) {
        throw new Error('Redis store unavailable in production for desktop handshake');
      }
    }
  }

  return record;
}

/**
 * Bind an authenticated user session token to a pending handshake
 */
export async function bindDesktopHandshake(
  handshakeId: string,
  sessionData: { token: string; user?: DesktopHandshakeUser }
): Promise<DesktopHandshakeRecord | null> {
  if (!handshakeId) return null;
  const now = Date.now();

  if (isRedisConfigured()) {
    try {
      const redis = getRedis();
      const raw = await redis.get<string | DesktopHandshakeRecord>(`${REDIS_HANDSHAKE_PREFIX}${handshakeId}`);
      const memFallback = memHandshakes.get(handshakeId);
      const existing: DesktopHandshakeRecord | null = raw
        ? (typeof raw === 'string' ? JSON.parse(raw) : raw)
        : (memFallback && now <= memFallback.expiresAt ? memFallback : null);

      if (!existing) return null;

      if (now > existing.expiresAt) {
        await redis.del(`${REDIS_HANDSHAKE_PREFIX}${handshakeId}`);
        memHandshakes.delete(handshakeId);
        return null;
      }

      const updated: DesktopHandshakeRecord = {
        ...existing,
        status: 'ready',
        token: sessionData.token,
        user: sessionData.user,
      };

      const remainingTtlSec = Math.max(60, Math.floor((existing.expiresAt - now) / 1000));
      await redis.set(
        `${REDIS_HANDSHAKE_PREFIX}${handshakeId}`,
        JSON.stringify(updated),
        { ex: remainingTtlSec }
      );
      memHandshakes.set(handshakeId, updated);
      return updated;
    } catch (err) {
      log.warn('[desktopHandshakeStore] Redis bind failed, falling back to memory store:', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (isProduction()) {
        throw new Error('Redis store unavailable in production');
      }
    }
  }

  // Memory fallback
  const existing = memHandshakes.get(handshakeId);
  if (!existing || now > existing.expiresAt) {
    memHandshakes.delete(handshakeId);
    return null;
  }

  existing.status = 'ready';
  existing.token = sessionData.token;
  existing.user = sessionData.user;
  memHandshakes.set(handshakeId, existing);
  return existing;
}

/**
 * Poll the status of a desktop handshake
 */
export async function pollDesktopHandshake(
  handshakeId: string
): Promise<DesktopHandshakeRecord | null> {
  if (!handshakeId) return null;
  const now = Date.now();

  // Fast L1 globalThis Map hit when handshake is already bound & valid (<1ms)
  const memCached = memHandshakes.get(handshakeId);
  if (memCached) {
    if (now > memCached.expiresAt) {
      memHandshakes.delete(handshakeId);
    } else if (memCached.status === 'ready' && memCached.token) {
      return memCached;
    }
  }

  if (isRedisConfigured()) {
    try {
      const redis = getRedis();
      const raw = await redis.get<string | DesktopHandshakeRecord>(`${REDIS_HANDSHAKE_PREFIX}${handshakeId}`);
      if (!raw) {
        if (memCached && now <= memCached.expiresAt) return memCached;
        return null;
      }

      const record: DesktopHandshakeRecord = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (now > record.expiresAt) {
        await redis.del(`${REDIS_HANDSHAKE_PREFIX}${handshakeId}`);
        memHandshakes.delete(handshakeId);
        return null;
      }
      memHandshakes.set(handshakeId, record);
      return record;
    } catch (err) {
      log.warn('[desktopHandshakeStore] Redis poll failed, checking memory store:', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (isProduction()) {
        throw new Error('Redis store unavailable in production');
      }
    }
  }

  // Memory fallback
  const record = memHandshakes.get(handshakeId);
  if (!record || now > record.expiresAt) {
    memHandshakes.delete(handshakeId);
    return null;
  }

  return record;
}

/**
 * Atomically consume a READY handshake exactly once.
 *
 * Returns the record (with its session token) only to the single caller that wins
 * the consumption race; the record is deleted from Redis (GETDEL) and from the L1
 * memory map in the same step, so any subsequent poll with the same handshakeId
 * receives `null` and can never re-read the session token.
 *
 * Pending / expired / unknown handshakes return `null` and are left untouched
 * (pending ones remain pollable).
 */
export async function consumeDesktopHandshake(
  handshakeId: string
): Promise<DesktopHandshakeRecord | null> {
  if (!handshakeId) return null;
  const now = Date.now();
  const key = `${REDIS_HANDSHAKE_PREFIX}${handshakeId}`;

  if (isRedisConfigured()) {
    try {
      const redis = getRedis();
      // Peek first so that a still-pending handshake is never destroyed.
      const peekRaw = await redis.get<string | DesktopHandshakeRecord>(key);
      const peek: DesktopHandshakeRecord | null = peekRaw
        ? (typeof peekRaw === 'string' ? JSON.parse(peekRaw) : peekRaw)
        : null;
      if (!peek || peek.status !== 'ready' || !peek.token) {
        // Never trust a possibly stale L1 copy in Redis mode for a token release.
        if (!peek) memHandshakes.delete(handshakeId);
        return null;
      }

      // GETDEL is atomic: only one concurrent caller receives the payload.
      const raw = await redis.getdel<string | DesktopHandshakeRecord>(key);
      memHandshakes.delete(handshakeId);
      if (!raw) return null;
      const record: DesktopHandshakeRecord = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (now > record.expiresAt || record.status !== 'ready' || !record.token) return null;
      return record;
    } catch (err) {
      log.warn('[desktopHandshakeStore] Redis consume failed:', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (isProduction()) {
        throw new Error('Redis store unavailable in production');
      }
    }
  }

  // Memory fallback: get + delete in the same synchronous tick is atomic in JS.
  const record = memHandshakes.get(handshakeId);
  if (!record) return null;
  if (now > record.expiresAt) {
    memHandshakes.delete(handshakeId);
    return null;
  }
  if (record.status !== 'ready' || !record.token) return null;
  memHandshakes.delete(handshakeId);
  return record;
}

/**
 * Invalidate or delete an active handshake
 */
export async function deleteDesktopHandshake(handshakeId: string): Promise<boolean> {
  if (!handshakeId) return false;
  const memDeleted = memHandshakes.delete(handshakeId);

  if (isRedisConfigured()) {
    try {
      const redis = getRedis();
      const res = await redis.del(`${REDIS_HANDSHAKE_PREFIX}${handshakeId}`);
      return res > 0 || memDeleted;
    } catch {}
  }

  return memDeleted;
}

export const desktopHandshakeStore = {
  create: createDesktopHandshake,
  bind: bindDesktopHandshake,
  poll: pollDesktopHandshake,
  consume: consumeDesktopHandshake,
  delete: deleteDesktopHandshake,
};
