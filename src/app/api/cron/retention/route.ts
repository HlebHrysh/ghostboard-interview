import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { adminPrisma } from '@/lib/serverDb';
import { sendRetentionEmail } from '@/lib/mail';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'cronRetention' });
const RETENTION_LOCK_TTL_SEC = 7 * 24 * 60 * 60;
const BATCH_CONCURRENCY = 5;

const memSentLocks = ((globalThis as unknown as { __ghostboardRetentionLocks?: Map<string, number> })
  .__ghostboardRetentionLocks ??= new Map<string, number>());

let cachedRedisKey = '';
let cachedRedisClient: Redis | null = null;

function getRetentionRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  const key = `${url}\0${token}`;
  if (!cachedRedisClient || cachedRedisKey !== key) {
    cachedRedisClient = new Redis({ url, token });
    cachedRedisKey = key;
  }
  return cachedRedisClient;
}

async function acquireRetentionIdempotencyLock(userId: string): Promise<boolean> {
  const redis = getRetentionRedis();
  const lockKey = `ghostboard:retention:sent:${userId}`;
  if (redis) {
    try {
      const res = await redis.set(lockKey, '1', { nx: true, ex: RETENTION_LOCK_TTL_SEC });
      return res === 'OK';
    } catch (err) {
      log.warn('Redis idempotency lock failed, falling back to memory lock', { userId }, err);
    }
  }

  const now = Date.now();
  const expiresAt = memSentLocks.get(lockKey);
  if (expiresAt && expiresAt > now) {
    return false;
  }
  memSentLocks.set(lockKey, now + RETENTION_LOCK_TTL_SEC * 1000);
  if (memSentLocks.size > 5000) {
    for (const [k, exp] of memSentLocks.entries()) {
      if (exp <= now) memSentLocks.delete(k);
    }
  }
  return true;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// This is required for Next.js to not cache this cron endpoint
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const noStoreHeaders = { 'Cache-Control': 'no-store' };
  try {
    // 1. Verify Authorization — CRON_SECRET is mandatory
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      log.error('CRON_SECRET env var is not set; cron endpoint locked down');
      return NextResponse.json({ error: 'Cron not configured' }, { status: 503, headers: noStoreHeaders });
    }
    if (!authHeader || !timingSafeEqualStrings(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStoreHeaders });
    }

    // 2. Find users who haven't trained in 3 days and have not opted out of marketing
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    const fourDaysAgo = new Date();
    fourDaysAgo.setDate(fourDaysAgo.getDate() - 4);

    // Query bounded to active non-banned users with a cap of 500 per run via adminPrisma
    const usersToEmail = await adminPrisma.user.findMany({
      where: {
        isBanned: false,
        marketingOptOut: false,
        history: {
          some: {
            // They have a history entry in the 3-4 days window...
            timestamp: {
              gte: fourDaysAgo.getTime(),
              lt: threeDaysAgo.getTime(),
            },
          },
          none: {
            // ...but NO history entries more recent than 3 days ago
            timestamp: {
              gte: threeDaysAgo.getTime(),
            },
          },
        },
      },
      take: 500,
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    // 3. Send emails in bounded concurrent batches with 7-day idempotency lock
    let sentCount = 0;
    for (let i = 0; i < usersToEmail.length; i += BATCH_CONCURRENCY) {
      const batch = usersToEmail.slice(i, i + BATCH_CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (user) => {
          if (!user.email) return false;
          const lockAcquired = await acquireRetentionIdempotencyLock(user.id);
          if (!lockAcquired) return false;
          const result = await sendRetentionEmail(user.email, user.name || 'Candidate');
          return Boolean(result.success);
        })
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) sentCount++;
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: `Processed retention cron job. Sent ${sentCount} emails out of ${usersToEmail.length} candidates.`,
      },
      { headers: noStoreHeaders }
    );
  } catch (error: unknown) {
    log.error('Retention cron error', undefined, error);
    return NextResponse.json(
      { error: 'Internal error' },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
