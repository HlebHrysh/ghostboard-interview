import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { getCleanGeminiKey } from '@/lib/geminiApi';
import { corsPreflight, withCors } from '@/lib/cors';
import {
  getDbQueryTimeoutMs,
  isDbCircuitBroken,
  rawPrisma,
  resetDbCircuitBreaker,
  tripDbCircuitBreaker,
} from '@/lib/serverDb';
import { isMemoryDbAllowed } from '@/lib/envGuard';

export const dynamic = 'force-dynamic';

let cachedHealthRedisKey = '';
let cachedHealthRedisClient: Redis | null = null;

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
  const probeTimeoutMs = Math.min(getDbQueryTimeoutMs(), 2500);
  let timer: NodeJS.Timeout | null = null;
  try {
    await Promise.race([
      rawPrisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB healthcheck timeout')), probeTimeoutMs);
      }),
    ]);
    if (isDbCircuitBroken()) {
      resetDbCircuitBreaker();
    }
    return true;
  } catch {
    if (!isDbCircuitBroken()) {
      tripDbCircuitBreaker();
    }
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkRedisConnectivity(redisConfigured: boolean): Promise<boolean> {
  if (!redisConfigured) return false;
  if (process.env.VITEST) return true;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && !token) return false;
  if (!url) return true;
  let timer: NodeJS.Timeout | null = null;
  try {
    const redis = getHealthRedisClient(url, token!);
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

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, OPTIONS');
}

export async function GET(req?: NextRequest) {
  const aiConfigured = Boolean(getCleanGeminiKey());
  const sttConfigured = Boolean(process.env.DEEPGRAM_API_KEY?.trim());
  const redisConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
      process.env.REDIS_URL?.trim() ||
      process.env.KV_REST_API_URL?.trim()
  );
  const timestamp = Date.now();
  const [dbConnected, redisConnected] = await Promise.all([
    checkDbConnectivity(),
    checkRedisConnectivity(redisConfigured),
  ]);
  const storageReady = dbConnected || isMemoryDbAllowed();
  const syncStoreReady = redisConnected || isMemoryDbAllowed();
  const containerReady = storageReady && syncStoreReady;
  const isHealthy = aiConfigured && sttConfigured && containerReady;

  return withCors(
    req,
    NextResponse.json(
      {
        ok: isHealthy,
        ready: containerReady,
        status: isHealthy ? 'healthy' : 'degraded',
        aiConfigured,
        sttConfigured,
        redisConfigured,
        timestamp,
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
      },
      { status: containerReady ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
    ),
    'GET, OPTIONS'
  );
}
