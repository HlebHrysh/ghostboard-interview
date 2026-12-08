import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { verifyAdminToken } from '@/lib/adminGuard';
import { getCleanGeminiKey } from '@/lib/geminiApi';
import { corsPreflight, withCors } from '@/lib/cors';
import {
  getDbQueryTimeoutMs,
  isDbCircuitBroken,
  rawPrisma,
} from '@/lib/serverDb';
import { isMemoryDbAllowed } from '@/lib/envGuard';

export const dynamic = 'force-dynamic';

let cachedHealthRedisKey = '';
let cachedHealthRedisClient: Redis | null = null;

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getHealthRedisClient(url: string, token: string): Redis {
  const key = `${url}\0${token}`;
  if (!cachedHealthRedisClient || cachedHealthRedisKey !== key) {
    cachedHealthRedisClient = new Redis({ url, token });
    cachedHealthRedisKey = key;
  }
  return cachedHealthRedisClient;
}

async function checkDbConnectivity(): Promise<boolean> {
  if (!process.env.DATABASE_URL?.trim()) return false;
  if (process.env.VITEST) return !isDbCircuitBroken();
  const probeTimeoutMs = Math.min(getDbQueryTimeoutMs(), 2000);
  let timer: NodeJS.Timeout | null = null;
  try {
    await Promise.race([
      rawPrisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB healthcheck timeout')), probeTimeoutMs);
      }),
    ]);
    return true;
  } catch {
    // Health probes never mutate the runtime DB circuit breaker
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkRedisConnectivity(): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return false;
  if (process.env.VITEST) return true;
  let timer: NodeJS.Timeout | null = null;
  try {
    const redis = getHealthRedisClient(url, token);
    await Promise.race([
      redis.ping(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis healthcheck timeout')), 1500);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function isAuthorizedForDetailedHealth(req?: NextRequest): Promise<boolean> {
  if (process.env.NODE_ENV !== 'production') return true;
  if (!req) return false;

  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization');
  if (cronSecret && authHeader && timingSafeEqualStrings(authHeader, `Bearer ${cronSecret}`)) {
    return true;
  }

  const adminCookie = req.cookies.get('ghostboard_admin_session')?.value;
  if (adminCookie && (await verifyAdminToken(adminCookie))) {
    return true;
  }

  return false;
}

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, OPTIONS');
}

export async function GET(req?: NextRequest) {
  const aiConfigured = Boolean(getCleanGeminiKey());
  const sttConfigured = Boolean(process.env.DEEPGRAM_API_KEY?.trim());
  const redisConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const timestamp = Date.now();
  const [dbConnected, redisConnected, detailedAuthorized] = await Promise.all([
    checkDbConnectivity(),
    checkRedisConnectivity(),
    isAuthorizedForDetailedHealth(req),
  ]);
  const storageReady = dbConnected || isMemoryDbAllowed();
  const syncStoreReady = redisConnected || isMemoryDbAllowed();
  const containerReady = storageReady && syncStoreReady;
  const isHealthy = aiConfigured && sttConfigured && containerReady;

  const publicBody = {
    ok: isHealthy,
    ready: containerReady,
    status: isHealthy ? 'healthy' : 'degraded',
    timestamp,
  };

  const payload = detailedAuthorized
    ? {
        ...publicBody,
        aiConfigured,
        sttConfigured,
        redisConfigured,
        isoTimestamp: new Date(timestamp).toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        services: {
          geminiAi: aiConfigured ? 'ready' : 'missing_key',
          deepgramStt: sttConfigured ? 'ready' : 'missing_key',
          storage: storageReady ? 'ready' : 'unavailable',
          audioBridge: 'ready',
          syncStore: redisConnected ? 'redis' : isMemoryDbAllowed() ? 'memory' : 'unavailable',
        },
        version: '2.0.0',
      }
    : publicBody;

  return withCors(
    req,
    NextResponse.json(payload, {
      status: containerReady ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    }),
    'GET, OPTIONS'
  );
}
