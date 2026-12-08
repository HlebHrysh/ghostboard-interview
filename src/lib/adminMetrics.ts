import { Redis } from '@upstash/redis';
import { BoundedCache } from './boundedCache';
import {
  adminPrisma,
  getAllUsers,
  getAllSessions,
  getAllPayments,
  type PaymentRecord,
} from './serverDb';
import { getLiveActivePresence } from './userActivity';
import { BILLING_PLANS, convertMinorToUsdCents, normalizeCurrency } from './billing/plans';

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? Redis.fromEnv()
    : null;

const CACHE_TTL_SECONDS = 300; // 5 minutes

export interface AdminMetricsSummary {
  totalUsers: number;
  userGrowthPercent: number | null;
  signupsToday: number;
  signupsYesterday: number;
  signupsTodayDelta: number;
  dau: number;
  mau: number;
  stickinessRatio: number;
  liveActiveNow: number;
  paidUsers: number;
  lifetimeUsers: number;
  proUsers: number;
  freeUsers: number;
  conversionRate: number;
  totalRevenueCents: number;
  mrrCents: number;
  totalQuestionsCount: number;
  totalAiResponses: number;
  totalAudioDurationSec: number;
  totalAudioMinutes: number;
  estimatedTokens: number;
  aiLatencyP50: number | null;
  aiLatencyP95: number | null;
  systemErrorRate: number | null;
}

export interface MetricTimeSeriesPoint {
  date: string; // YYYY-MM-DD
  label: string; // 'Oct 10'
  signups: number;
  activeUsers: number;
  questionsCount: number;
}

export interface AdminMetricsResponse {
  summary: AdminMetricsSummary;
  timeSeries: MetricTimeSeriesPoint[];
  planBreakdown: {
    free: number;
    pro: number;
    lifetime: number;
  };
  filter: {
    range: string;
    startDate: string;
    endDate: string;
  };
  cachedAt: number;
  cacheSource: 'redis' | 'memory' | 'database';
}

// Bounded in-memory cache fallback for environments without Redis
const memCache = new BoundedCache<string, { data: AdminMetricsResponse; expiresAt: number }>({
  maxEntries: 128,
  ttlMs: CACHE_TTL_SECONDS * 1000,
});

export function clearAdminMetricsCache(): void {
  memCache.clear();
}

const SETTLED_PAYMENT_STATUSES = new Set(['succeeded', 'paid', 'completed']);

/**
 * Computes verified gross revenue and recurring MRR strictly from settled Payment records,
 * normalizing foreign currencies into USD cents and excluding one-time passes / expired subs.
 */
export function calculateVerifiedRevenueMetrics(payments: PaymentRecord[]): {
  totalRevenueCents: number;
  mrrCents: number;
  settledPaymentsCount: number;
} {
  let totalRevenueCents = 0;
  let settledPaymentsCount = 0;
  const nowMs = Date.now();
  const latestProByUser = new Map<string, PaymentRecord & { usdCents: number }>();

  for (const p of payments) {
    const status = (p.status || '').trim().toLowerCase();
    if (!SETTLED_PAYMENT_STATUSES.has(status)) {
      continue;
    }

    const cur = normalizeCurrency(p.currency || 'USD');
    const rawMinor = Number.isFinite(p.amountCents) ? Math.max(0, Math.round(p.amountCents)) : 0;
    const usdCents = convertMinorToUsdCents(rawMinor, cur);
    totalRevenueCents += usdCents;
    settledPaymentsCount++;

    const plan = (p.plan || '').trim().toLowerCase();
    const cycle = (p.billingCycle || '').trim().toLowerCase();
    const isOneTimePass =
      plan.includes('lifetime') ||
      plan.includes('sprint') ||
      plan.includes('emergency') ||
      cycle === 'one_time';
    const isExpired =
      p.planExpiresAt instanceof Date
        ? p.planExpiresAt.getTime() < nowMs
        : typeof p.planExpiresAt === 'string' && Date.parse(p.planExpiresAt) < nowMs;

    if (!isOneTimePass && !isExpired && plan.includes('pro')) {
      const key = p.userId || p.email || p.id;
      const existing = latestProByUser.get(key);
      if (!existing || (p.timestamp || 0) >= (existing.timestamp || 0)) {
        latestProByUser.set(key, { ...p, usdCents });
      }
    }
  }

  let mrrCents = 0;
  for (const p of latestProByUser.values()) {
    const plan = (p.plan || '').trim().toLowerCase();
    const cycle = (p.billingCycle || '').trim().toLowerCase();
    const usdAmount = p.usdCents;
    if (cycle === 'annual' || plan.includes('annual') || plan.includes('year')) {
      mrrCents +=
        usdAmount > 0
          ? Math.round(usdAmount / 12)
          : BILLING_PLANS.pro_annual.monthlyEquivalentMinor.USD;
    } else {
      mrrCents +=
        usdAmount > 0 ? usdAmount : BILLING_PLANS.pro_monthly.monthlyEquivalentMinor.USD;
    }
  }

  return {
    totalRevenueCents,
    mrrCents,
    settledPaymentsCount,
  };
}

/**
 * Computes real P50 and P95 AI TTFT latencies (in seconds) from stored session items.
 * Returns null when no positive measured `ttftMs` samples exist.
 */
export function computeLatencyPercentilesFromSessions(
  sessions: Array<{ items?: unknown }>
): { aiLatencyP50: number | null; aiLatencyP95: number | null } {
  const samplesMs: number[] = [];

  for (const session of sessions) {
    if (!Array.isArray(session.items)) continue;
    for (const rawItem of session.items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const ttft = (rawItem as { ttftMs?: unknown }).ttftMs;
      if (typeof ttft === 'number' && Number.isFinite(ttft) && ttft > 0 && ttft < 120_000) {
        samplesMs.push(ttft);
      }
    }
  }

  if (samplesMs.length === 0) {
    return { aiLatencyP50: null, aiLatencyP95: null };
  }

  samplesMs.sort((a, b) => a - b);
  const p50Idx = Math.floor((samplesMs.length - 1) * 0.5);
  const p95Idx = Math.floor((samplesMs.length - 1) * 0.95);

  return {
    aiLatencyP50: Number((samplesMs[p50Idx] / 1000).toFixed(2)),
    aiLatencyP95: Number((samplesMs[p95Idx] / 1000).toFixed(2)),
  };
}

export async function getAdminMetrics(
  range: string = '30d',
  startDateParam?: string,
  endDateParam?: string,
  forceRefresh: boolean = false
): Promise<AdminMetricsResponse> {
  const cacheKey = `ghostboard:admin:metrics:${range}:${startDateParam || ''}:${endDateParam || ''}`;
  const now = Date.now();

  // 1. Check Redis Cache
  if (!forceRefresh && redis) {
    try {
      const cached = await redis.get<AdminMetricsResponse>(cacheKey);
      if (cached) {
        return {
          ...cached,
          cacheSource: 'redis',
        };
      }
    } catch {}
  }

  // 2. Check in-memory Cache fallback
  if (!forceRefresh) {
    const memEntry = memCache.get(cacheKey);
    if (memEntry && memEntry.expiresAt > now) {
      return {
        ...memEntry.data,
        cacheSource: 'memory',
      };
    }
  }

  // 3. Determine Date Windows
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  let daysCount = 30;
  let startTimestamp = now - 30 * ONE_DAY_MS;
  let endTimestamp = now;

  if (range === '24h' || range === 'today') {
    daysCount = 1;
    startTimestamp = now - ONE_DAY_MS;
  } else if (range === '7d') {
    daysCount = 7;
    startTimestamp = now - 7 * ONE_DAY_MS;
  } else if (range === '30d') {
    daysCount = 30;
    startTimestamp = now - 30 * ONE_DAY_MS;
  } else if (range === '90d') {
    daysCount = 90;
    startTimestamp = now - 90 * ONE_DAY_MS;
  } else if (range === 'all') {
    daysCount = 180;
    startTimestamp = now - 180 * ONE_DAY_MS;
  } else if (startDateParam && endDateParam) {
    const parsedStart = new Date(startDateParam).getTime();
    const parsedEnd = new Date(endDateParam).getTime();
    if (Number.isFinite(parsedStart) && Number.isFinite(parsedEnd)) {
      endTimestamp = Math.min(parsedEnd, now + ONE_DAY_MS);
      startTimestamp = Math.min(parsedStart, endTimestamp);
      const diffDays = Math.ceil((endTimestamp - startTimestamp) / ONE_DAY_MS);
      daysCount = Math.max(1, Math.min(366, diffDays || 1));
      if (diffDays > 366) {
        startTimestamp = endTimestamp - 366 * ONE_DAY_MS;
      }
    }
  }

  const startDateObj = new Date(startTimestamp);
  const endDateObj = new Date(endTimestamp);

  // 4. Compute Database Aggregations
  let totalUsers = 0;
  let freeUsers = 0;
  let proUsers = 0;
  let lifetimeUsers = 0;
  let dau = 0;
  let mau = 0;
  let totalQuestionsCount = 0;
  let totalAudioDurationSec = 0;
  let signupsToday = 0;
  let signupsYesterday = 0;
  let previousWindowUsers = 0;
  let currentWindowUsers = 0;
  let latencySessions: Array<{ items?: unknown }> = [];

  // Time-series map keyed by YYYY-MM-DD
  const timeSeriesMap = new Map<
    string,
    { signups: number; activeUsers: number; questionsCount: number }
  >();

  // Initialize every day in range to 0
  for (let i = 0; i <= daysCount; i++) {
    const d = new Date(startTimestamp + i * ONE_DAY_MS);
    if (d.getTime() > endTimestamp + ONE_DAY_MS) break;
    const key = d.toISOString().slice(0, 10);
    timeSeriesMap.set(key, { signups: 0, activeUsers: 0, questionsCount: 0 });
  }

  const isPostgres = Boolean(process.env.DATABASE_URL);
  let loadedFromPostgres = false;

  if (isPostgres) {
    try {
      totalUsers = await adminPrisma.user.count();

      // Counts by plan
      const planGroups = await adminPrisma.user.groupBy({
        by: ['plan'],
        _count: { id: true },
      });
      for (const group of planGroups) {
        const plan = (group.plan || 'free').toLowerCase();
        if (plan === 'pro') proUsers = group._count.id;
        else if (plan === 'lifetime') lifetimeUsers = group._count.id;
        else freeUsers += group._count.id;
      }

      // DAU: Users active in the last 24h (strictly measured, zero artificial floor)
      const dayAgo = new Date(now - ONE_DAY_MS);
      const activeUsersLast24h = await adminPrisma.user.count({
        where: {
          OR: [{ lastActiveAt: { gte: dayAgo } }, { createdAt: { gte: dayAgo } }],
        },
      });
      const historyUsersLast24h = await adminPrisma.history.findMany({
        where: { timestamp: { gte: BigInt(now - ONE_DAY_MS) } },
        select: { userId: true },
        distinct: ['userId'],
      });
      dau = Math.max(activeUsersLast24h, historyUsersLast24h.length);

      // MAU: Users active in the last 30d
      const thirtyDaysAgo = new Date(now - 30 * ONE_DAY_MS);
      const activeUsersLast30d = await adminPrisma.user.count({
        where: {
          OR: [{ lastActiveAt: { gte: thirtyDaysAgo } }, { createdAt: { gte: thirtyDaysAgo } }],
        },
      });
      const historyUsersLast30d = await adminPrisma.history.findMany({
        where: { timestamp: { gte: BigInt(now - 30 * ONE_DAY_MS) } },
        select: { userId: true },
        distinct: ['userId'],
      });
      mau = Math.max(activeUsersLast30d, historyUsersLast30d.length, dau);

      // Question aggregates
      const historyAgg = await adminPrisma.history.aggregate({
        _sum: {
          questionsCount: true,
          durationSec: true,
        },
      });
      totalQuestionsCount = historyAgg._sum.questionsCount || 0;
      totalAudioDurationSec = historyAgg._sum.durationSec || 0;

      // Sample recent sessions for measured TTFT latency percentiles
      latencySessions = await adminPrisma.history.findMany({
        take: 250,
        orderBy: { timestamp: 'desc' },
        select: { items: true },
      });

      // SQL Aggregations: Signups grouped by day
      const signupsRaw: Array<{ day: Date; count: number }> = await adminPrisma.$queryRaw`
        SELECT date_trunc('day', "createdAt") AS day, count(*)::int AS count
        FROM "User"
        WHERE "createdAt" >= ${startDateObj} AND "createdAt" <= ${endDateObj}
        GROUP BY day
        ORDER BY day ASC;
      `;

      for (const row of signupsRaw) {
        const key = new Date(row.day).toISOString().slice(0, 10);
        const existing = timeSeriesMap.get(key) || {
          signups: 0,
          activeUsers: 0,
          questionsCount: 0,
        };
        existing.signups = row.count;
        timeSeriesMap.set(key, existing);
      }

      // SQL Aggregations: Active users & questions grouped by day from History
      const historyDailyRaw: Array<{ day: Date; active_users: number; questions: number }> =
        await adminPrisma.$queryRaw`
        SELECT date_trunc('day', to_timestamp(timestamp / 1000)) AS day,
               count(DISTINCT "userId")::int AS active_users,
               coalesce(sum("questionsCount"), 0)::int AS questions
        FROM "History"
        WHERE to_timestamp(timestamp / 1000) >= ${startDateObj} AND to_timestamp(timestamp / 1000) <= ${endDateObj}
        GROUP BY day
        ORDER BY day ASC;
      `;

      for (const row of historyDailyRaw) {
        const key = new Date(row.day).toISOString().slice(0, 10);
        const existing = timeSeriesMap.get(key) || {
          signups: 0,
          activeUsers: 0,
          questionsCount: 0,
        };
        existing.activeUsers = Math.max(existing.activeUsers, row.active_users);
        existing.questionsCount = row.questions;
        timeSeriesMap.set(key, existing);
      }

      // Signups today & yesterday
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const yesterdayStart = new Date(todayStart.getTime() - ONE_DAY_MS);

      signupsToday = await adminPrisma.user.count({
        where: { createdAt: { gte: todayStart } },
      });
      signupsYesterday = await adminPrisma.user.count({
        where: { createdAt: { gte: yesterdayStart, lt: todayStart } },
      });

      // Previous vs current period signups for real growth delta
      const prevWindowStart = new Date(startTimestamp - (endTimestamp - startTimestamp));
      previousWindowUsers = await adminPrisma.user.count({
        where: { createdAt: { gte: prevWindowStart, lt: startDateObj } },
      });
      currentWindowUsers = await adminPrisma.user.count({
        where: { createdAt: { gte: startDateObj, lte: endDateObj } },
      });

      loadedFromPostgres = true;
    } catch {
      loadedFromPostgres = false;
    }
  }

  // Fallback for environments using the in-memory store (or unpopulated Postgres in dev/tests)
  if (!loadedFromPostgres || totalUsers === 0) {
    const allUsers = await getAllUsers();
    const allSessions = await getAllSessions();
    latencySessions = allSessions;

    totalUsers = allUsers.length;
    proUsers = allUsers.filter((u) => (u.plan || '').toLowerCase() === 'pro').length;
    lifetimeUsers = allUsers.filter((u) => (u.plan || '').toLowerCase() === 'lifetime').length;
    freeUsers = allUsers.filter(
      (u) => !['pro', 'lifetime'].includes((u.plan || 'free').toLowerCase())
    ).length;

    totalQuestionsCount = allSessions.reduce((sum, s) => sum + (s.questionsCount || 0), 0);
    totalAudioDurationSec = allSessions.reduce((sum, s) => sum + (s.durationSec || 0), 0);

    const todayDateStr = new Date(now).toISOString().slice(0, 10);
    const yesterdayDateStr = new Date(now - ONE_DAY_MS).toISOString().slice(0, 10);
    const dayAgoMs = now - ONE_DAY_MS;
    const thirtyDaysAgoMs = now - 30 * ONE_DAY_MS;
    const prevWindowStartMs = startTimestamp - (endTimestamp - startTimestamp);

    const dauSet = new Set<string>();
    const mauSet = new Set<string>();
    const dailySessionUsers = new Map<string, Set<string>>();

    for (const u of allUsers) {
      const createdMs = u.createdAt ? new Date(u.createdAt).getTime() : 0;
      const lastActiveMs = u.lastActiveAt ? new Date(u.lastActiveAt).getTime() : createdMs;
      const key = createdMs > 0 ? new Date(createdMs).toISOString().slice(0, 10) : '';

      if (key === todayDateStr) signupsToday++;
      if (key === yesterdayDateStr) signupsYesterday++;
      if (key && timeSeriesMap.has(key)) {
        timeSeriesMap.get(key)!.signups++;
      }

      if (createdMs >= prevWindowStartMs && createdMs < startTimestamp) {
        previousWindowUsers++;
      } else if (createdMs >= startTimestamp && createdMs <= endTimestamp) {
        currentWindowUsers++;
      }

      if (lastActiveMs >= dayAgoMs) dauSet.add(u.id);
      if (lastActiveMs >= thirtyDaysAgoMs) mauSet.add(u.id);
    }

    for (const s of allSessions) {
      const ts = Number(s.timestamp) || 0;
      const key = ts > 0 ? new Date(ts).toISOString().slice(0, 10) : '';
      if (key && timeSeriesMap.has(key)) {
        if (!dailySessionUsers.has(key)) {
          dailySessionUsers.set(key, new Set<string>());
        }
        if (s.userId) dailySessionUsers.get(key)!.add(s.userId);
        timeSeriesMap.get(key)!.questionsCount += s.questionsCount || 0;
      }

      if (ts >= dayAgoMs && s.userId) dauSet.add(s.userId);
      if (ts >= thirtyDaysAgoMs && s.userId) mauSet.add(s.userId);
    }

    for (const [key, usersSet] of dailySessionUsers.entries()) {
      const point = timeSeriesMap.get(key);
      if (point) {
        point.activeUsers = usersSet.size;
      }
    }

    dau = dauSet.size;
    mau = mauSet.size;
  }

  // 5. Live Presence
  const livePresence = await getLiveActivePresence();
  const liveActiveNow = livePresence.totalLive;

  // 6. Verified Payments & Revenue (Zero double-counting, strictly from settled Payment rows)
  const payments = await getAllPayments();
  const { totalRevenueCents, mrrCents } = calculateVerifiedRevenueMetrics(payments);

  // 7. Conversions & Ratios
  const paidUsers = proUsers + lifetimeUsers;
  const conversionRate =
    totalUsers > 0 ? Number(((paidUsers / totalUsers) * 100).toFixed(1)) : 0;
  const stickinessRatio = mau > 0 ? Number(((dau / mau) * 100).toFixed(1)) : 0;

  // Signups today delta vs yesterday
  const signupsTodayDelta =
    signupsYesterday > 0
      ? Number((((signupsToday - signupsYesterday) / signupsYesterday) * 100).toFixed(1))
      : signupsToday > 0
        ? 100
        : 0;

  // Real user growth delta (null when no prior baseline exists instead of fake 14.8%)
  const userGrowthPercent =
    previousWindowUsers > 0
      ? Number((((currentWindowUsers - previousWindowUsers) / previousWindowUsers) * 100).toFixed(1))
      : null;

  // Real measured AI latency percentiles from recorded session items (null when unmeasured)
  const { aiLatencyP50, aiLatencyP95 } = computeLatencyPercentilesFromSessions(latencySessions);

  // Audio minutes & tokens
  const totalAudioMinutes = Math.round(totalAudioDurationSec / 60);
  const totalAiResponses = totalQuestionsCount;
  const estimatedTokens = totalQuestionsCount * 450;

  // Format time series sorted chronologically (never fabricate activeUsers from signups)
  const timeSeries: MetricTimeSeriesPoint[] = Array.from(timeSeriesMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => {
      const d = new Date(date);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return {
        date,
        label,
        signups: val.signups,
        activeUsers: val.activeUsers,
        questionsCount: val.questionsCount,
      };
    });

  const response: AdminMetricsResponse = {
    summary: {
      totalUsers,
      userGrowthPercent,
      signupsToday,
      signupsYesterday,
      signupsTodayDelta,
      dau,
      mau,
      stickinessRatio,
      liveActiveNow,
      paidUsers,
      lifetimeUsers,
      proUsers,
      freeUsers,
      conversionRate,
      totalRevenueCents,
      mrrCents,
      totalQuestionsCount,
      totalAiResponses,
      totalAudioDurationSec,
      totalAudioMinutes,
      estimatedTokens,
      aiLatencyP50,
      aiLatencyP95,
      systemErrorRate: null,
    },
    timeSeries,
    planBreakdown: {
      free: freeUsers,
      pro: proUsers,
      lifetime: lifetimeUsers,
    },
    filter: {
      range,
      startDate: startDateObj.toISOString(),
      endDate: endDateObj.toISOString(),
    },
    cachedAt: now,
    cacheSource: 'database',
  };

  // Cache in Redis for 5 minutes
  if (redis) {
    try {
      await redis.set(cacheKey, response, { ex: CACHE_TTL_SECONDS });
    } catch {}
  }

  // Cache in memory fallback (bounded to 100 entries)
  if (memCache.size >= 100) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey) memCache.delete(oldestKey);
  }
  memCache.set(cacheKey, {
    data: response,
    expiresAt: now + CACHE_TTL_SECONDS * 1000,
  });

  return response;
}
