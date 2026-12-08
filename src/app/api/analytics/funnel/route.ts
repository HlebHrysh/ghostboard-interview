import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Redis } from '@upstash/redis';
import { checkRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'analyticsFunnel' });
export const dynamic = 'force-dynamic';

const MAX_FUNNEL_BODY_BYTES = 2048;
const FUNNEL_COUNTER_TTL_SEC = 90 * 24 * 60 * 60;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const FunnelEventSchema = z.object({
  eventName: z.enum([
    'hero_cta_download_clicked',
    'hero_hud_mode_toggled',
    'simulator_question_triggered',
    'stealth_toggle_switched',
    'language_switched',
    'pricing_plan_selected',
    'checkout_started',
    'checkout_auth_redirect',
    'faq_fear_expanded',
    'footer_cta_launch_clicked',
    'footer_cta_download_clicked',
  ]),
  timestamp: z.number().finite().optional(),
  url: z.string().max(256).optional(),
  locale: z.string().max(16).optional(),
  os: z.string().max(32).optional(),
  target: z.string().max(64).optional(),
  plan: z.string().max(64).optional(),
  questionId: z.string().max(128).optional(),
  mode: z.enum(['candidate', 'share', 'recruiter']).optional(),
});

let cachedFunnelRedisKey = '';
let cachedFunnelRedis: Redis | null = null;

function getFunnelRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  const cacheKey = `${url}\0${token}`;
  if (!cachedFunnelRedis || cachedFunnelRedisKey !== cacheKey) {
    cachedFunnelRedis = new Redis({ url, token });
    cachedFunnelRedisKey = cacheKey;
  }
  return cachedFunnelRedis;
}

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(req, 60, 60_000, 'analytics_funnel');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded', code: 'RATE_LIMITED' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const raw = await req.text().catch(() => '');
    if (Buffer.byteLength(raw, 'utf8') > MAX_FUNNEL_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Payload too large', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }

    let jsonBody: unknown = null;
    try {
      jsonBody = raw ? JSON.parse(raw) : null;
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON payload', code: 'INVALID_JSON' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = FunnelEventSchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid funnel event', code: 'VALIDATION_ERROR' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { eventName, locale, os, plan, mode } = parsed.data;
    log.info('CRO funnel event', { eventName, locale, os, plan, mode });

    const redis = getFunnelRedis();
    if (redis) {
      const dayKey = new Date().toISOString().slice(0, 10);
      const key = `ghostboard:funnel:${dayKey}:${eventName}`;
      await Promise.race([
        (async () => {
          await redis.incr(key);
          await redis.expire(key, FUNNEL_COUNTER_TTL_SEC);
        })(),
        new Promise<void>((resolve) => setTimeout(resolve, 1000)),
      ]).catch(() => {});
    }

    return NextResponse.json(
      { accepted: true, eventName },
      { status: 202, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    log.warn('Funnel analytics ingestion error', undefined, err);
    return NextResponse.json(
      { error: 'Invalid request' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
