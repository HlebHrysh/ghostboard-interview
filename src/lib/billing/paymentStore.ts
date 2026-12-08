import crypto from 'node:crypto';
import type { Plan } from '@/lib/plans';
import { normalizePlan } from '@/lib/plans';
import { isProduction } from '@/lib/envGuard';
import { BoundedCache } from '@/lib/boundedCache';
import {
  getAllPayments as getServerDbPayments,
  getAllUsers as getServerDbUsers,
  getUserByEmail as getServerDbUserByEmail,
  getUserById as getServerDbUserById,
  createUser as createServerDbUser,
  isDbCircuitBroken,
  logPayment as logServerDbPayment,
  rawPrisma,
  updateUserPlan as updateServerDbUserPlan,
} from '@/lib/serverDb';
import { logger } from '@/lib/logger';
import {
  acquireBillingLock,
  getBillingRedis,
  getL1BillingEntitlement,
  getRedisBillingEntitlement,
  invalidateAndRefreshUserL1Caches,
  setBoundedMapEntry,
  setL1BillingEntitlement,
} from './cache';
import {
  BILLING_PLANS,
  computePlanExpiration,
  convertMinorToUsdCents,
  normalizeCurrency,
  resolveBillingPlan,
  type BillingCurrency,
  type BillingInterval,
  type BillingProvider,
  type TargetPaidPlan,
} from './plans';

const log = logger.child({ component: 'billingPaymentStore' });

export type WebhookSignatureStatus =
  | 'verified_ecdsa'
  | 'verified_hmac'
  | 'verified_stripe'
  | 'verified_sandbox'
  | 'dev_unsigned';

export interface EnrichedPaymentRecord {
  id: string;
  userId: string;
  email: string;
  plan: string;
  planId?: string;
  amountCents: number;
  amountUsdCents: number;
  currency: BillingCurrency;
  provider: BillingProvider;
  providerEventId: string;
  invoiceId: string;
  paymentIntentId?: string | null;
  chargeId?: string | null;
  subscriptionId?: string | null;
  status: 'succeeded' | 'failed' | 'refunded' | 'disputed' | string;
  signatureStatus: WebhookSignatureStatus;
  billingCycle: BillingInterval;
  planExpiresAt: string | null;
  timestamp: number;
  createdAt: string;
  refundedAt?: string | null;
  refundReason?: string | null;
  reference?: string | null;
}

export interface FulfillWebhookInput {
  provider: BillingProvider;
  providerEventId: string;
  invoiceId: string;
  userId?: string | null;
  email?: string | null;
  planId?: string | null;
  targetPlan?: TargetPaidPlan | null;
  interval?: BillingInterval | string | null;
  amountMinor: number;
  currency: BillingCurrency | string;
  signatureStatus: WebhookSignatureStatus;
  reference?: string | null;
  cardToken?: string | null;
  walletId?: string | null;
  explicitExpiresAt?: string | null;
  stripeCustomerId?: string | null;
  paymentIntentId?: string | null;
  chargeId?: string | null;
  subscriptionId?: string | null;
}

export interface FulfillWebhookResult {
  idempotentDuplicate: boolean;
  alreadyProcessed: boolean;
  payment: EnrichedPaymentRecord;
  userId: string;
  email: string;
  plan: Plan;
  planExpiresAt: string | null;
  sessionToken?: string;
}

export class BillingDatabaseUnavailableError extends Error {
  readonly status = 503;
  readonly code = 'BILLING_DB_UNAVAILABLE';

  constructor(
    message = 'Primary billing database is unavailable; failing fast so payment gateway retries.',
  ) {
    super(message);
    this.name = 'BillingDatabaseUnavailableError';
  }
}

export function isPersistentBillingDbRequired(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim()) && isProduction();
}

function isTransientDbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: string; message?: string; name?: string };
  const code = record.code || '';
  const msg = (record.message || '').toLowerCase();
  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1008' ||
    code === 'P1017' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    msg.includes('can\'t reach database server') ||
    msg.includes('connection refused') ||
    msg.includes('timed out') ||
    msg.includes('circuit breaker')
  );
}

/**
 * Generates a deterministic RFC-4122 UUID-v4 shaped identifier from provider + eventId
 * so PostgreSQL `Payment.id` enforces DB-level idempotency automatically.
 */
export function deterministicPaymentUuid(
  provider: BillingProvider,
  providerEventId: string,
): string {
  const hash = crypto
    .createHash('sha256')
    .update(`ghostboard:payment:${provider}:${providerEventId.trim()}`)
    .digest('hex');

  const bytes = Buffer.from(hash.slice(0, 32), 'hex');
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

interface BillingMetaStore {
  paymentsById: Map<string, EnrichedPaymentRecord>;
  eventKeys: Map<string, string>; // `${provider}:${eventId}` -> paymentId
  revokedEventIds: Map<string, { revoked: boolean; userId?: string; paymentId?: string }>;
  linkedServerDbIds: Map<string, string>; // serverDb.id -> canonical paymentRowId
  userBillingMeta: Map<
    string,
    {
      plan: Plan;
      planExpiresAt: string | null;
      provider: BillingProvider;
      billingCycle: BillingInterval;
      lastPaymentId: string;
      subscriptionId?: string | null;
      cancelAtPeriodEnd?: boolean;
      cardToken?: string | null;
      walletId?: string | null;
      updatedAt: string;
    }
  >;
}

const MAX_STORE_ENTRIES = 2500;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

function ensureBoundedMap<K, V>(
  existing: Map<K, V> | undefined,
  maxEntries: number,
  ttlMs: number,
): BoundedCache<K, V> {
  if (existing instanceof BoundedCache) {
    return existing;
  }
  const cache = new BoundedCache<K, V>({ maxEntries, ttlMs });
  if (existing instanceof Map) {
    for (const [k, v] of existing.entries()) {
      cache.setSilent(k, v);
    }
  }
  return cache;
}

const g = globalThis as typeof globalThis & {
  __ghostboardBillingMetaStore?: BillingMetaStore;
};

function getMetaStore(): BillingMetaStore {
  if (!g.__ghostboardBillingMetaStore) {
    g.__ghostboardBillingMetaStore = {
      paymentsById: new BoundedCache({ maxEntries: MAX_STORE_ENTRIES, ttlMs: ONE_DAY_MS }),
      eventKeys: new BoundedCache({ maxEntries: MAX_STORE_ENTRIES * 2, ttlMs: ONE_DAY_MS }),
      revokedEventIds: new BoundedCache({ maxEntries: MAX_STORE_ENTRIES, ttlMs: ONE_DAY_MS }),
      linkedServerDbIds: new BoundedCache({ maxEntries: MAX_STORE_ENTRIES * 2, ttlMs: SEVEN_DAYS_MS }),
      userBillingMeta: new BoundedCache({ maxEntries: MAX_STORE_ENTRIES, ttlMs: SEVEN_DAYS_MS }),
    };
  } else {
    g.__ghostboardBillingMetaStore.paymentsById = ensureBoundedMap(
      g.__ghostboardBillingMetaStore.paymentsById,
      MAX_STORE_ENTRIES,
      ONE_DAY_MS,
    );
    g.__ghostboardBillingMetaStore.eventKeys = ensureBoundedMap(
      g.__ghostboardBillingMetaStore.eventKeys,
      MAX_STORE_ENTRIES * 2,
      ONE_DAY_MS,
    );
    g.__ghostboardBillingMetaStore.revokedEventIds = ensureBoundedMap(
      g.__ghostboardBillingMetaStore.revokedEventIds,
      MAX_STORE_ENTRIES,
      ONE_DAY_MS,
    );
    g.__ghostboardBillingMetaStore.linkedServerDbIds = ensureBoundedMap(
      g.__ghostboardBillingMetaStore.linkedServerDbIds,
      MAX_STORE_ENTRIES * 2,
      SEVEN_DAYS_MS,
    );
    g.__ghostboardBillingMetaStore.userBillingMeta = ensureBoundedMap(
      g.__ghostboardBillingMetaStore.userBillingMeta,
      MAX_STORE_ENTRIES,
      SEVEN_DAYS_MS,
    );
  }
  return g.__ghostboardBillingMetaStore;
}

const REDIS_TX_META_PREFIX = 'billing:tx:';
const REDIS_EVENT_PREFIX = 'billing:event:';
const REDIS_REVOKE_EVENT_PREFIX = 'billing:revoke_event:';
const REDIS_SUB_PREFIX = 'billing:sub:';

function assertDbWritableIfRequired(): void {
  if (!isPersistentBillingDbRequired()) return;
  if (isDbCircuitBroken()) {
    throw new BillingDatabaseUnavailableError(
      'PostgreSQL circuit breaker is tripped in production; refusing volatile RAM fallback.',
    );
  }
}

async function saveExtendedMeta(record: EnrichedPaymentRecord): Promise<void> {
  const store = getMetaStore();
  setBoundedMapEntry(store.paymentsById, record.id, record, MAX_STORE_ENTRIES);
  const aliasKeys = [
    record.providerEventId,
    record.invoiceId,
    record.paymentIntentId || '',
    record.chargeId || '',
  ].filter(Boolean);

  for (const alias of aliasKeys) {
    setBoundedMapEntry(
      store.eventKeys,
      `${record.provider}:${alias}`,
      record.id,
      MAX_STORE_ENTRIES * 2,
    );
  }

  const redis = getBillingRedis();
  if (redis) {
    try {
      await Promise.all([
        redis.set(`${REDIS_TX_META_PREFIX}${record.id}`, record, {
          ex: 365 * 86_400,
        }),
        ...aliasKeys.map((alias) =>
          redis.set(
            `${REDIS_EVENT_PREFIX}${record.provider}:${alias}`,
            record.id,
            { ex: 90 * 86_400 },
          ),
        ),
      ]);
    } catch (err) {
      log.warn('Failed to mirror tx metadata to Redis', { paymentId: record.id }, err);
    }
  }
}

async function getExtendedMeta(
  paymentId: string,
): Promise<Partial<EnrichedPaymentRecord> | null> {
  const inMem = getMetaStore().paymentsById.get(paymentId);
  if (inMem) return inMem;

  const redis = getBillingRedis();
  if (redis) {
    try {
      const fromRedis = await redis.get<EnrichedPaymentRecord>(
        `${REDIS_TX_META_PREFIX}${paymentId}`,
      );
      if (fromRedis) {
        getMetaStore().paymentsById.set(paymentId, fromRedis);
        return fromRedis;
      }
    } catch {
      // Ignore Redis read failure
    }
  }
  return null;
}

async function checkAlreadyProcessedEvent(
  provider: BillingProvider,
  providerEventId: string,
  invoiceId: string,
  paymentRowId: string,
): Promise<EnrichedPaymentRecord | null> {
  const store = getMetaStore();
  const memId =
    store.eventKeys.get(`${provider}:${providerEventId}`) ||
    store.eventKeys.get(`${provider}:${invoiceId}`);

  if (memId) {
    const existing = store.paymentsById.get(memId);
    if (existing) return existing;
  }

  // If production requires Postgres, check authoritative DB row directly
  if (isPersistentBillingDbRequired()) {
    assertDbWritableIfRequired();
    try {
      const row = await rawPrisma.payment.findFirst({
        where: {
          OR: [
            { id: paymentRowId },
            { providerEventId },
            ...(invoiceId ? [{ provider, invoiceId }] : []),
          ],
        },
      });
      if (row) {
        const meta = await getExtendedMeta(row.id);
        const rowCurrency = normalizeCurrency(row.currency || meta?.currency || 'USD');
        return {
          id: row.id,
          userId: row.userId,
          email: row.email,
          plan: row.plan,
          amountCents: row.amountCents,
          amountUsdCents:
            meta?.amountUsdCents ??
            convertMinorToUsdCents(row.amountCents, rowCurrency),
          currency: rowCurrency,
          provider: (row.provider as BillingProvider) || meta?.provider || provider,
          providerEventId: row.providerEventId || meta?.providerEventId || providerEventId,
          invoiceId: row.invoiceId || meta?.invoiceId || invoiceId,
          paymentIntentId: row.paymentIntentId || meta?.paymentIntentId || null,
          chargeId: row.chargeId || meta?.chargeId || null,
          status: row.status,
          signatureStatus: meta?.signatureStatus || 'verified_hmac',
          billingCycle:
            (row.billingCycle as BillingInterval) ||
            meta?.billingCycle ||
            (row.plan === 'lifetime' ? 'one_time' : 'monthly'),
          planExpiresAt: row.planExpiresAt
            ? row.planExpiresAt.toISOString()
            : meta?.planExpiresAt ?? null,
          timestamp: Number(row.timestamp),
          createdAt: row.createdAt.toISOString(),
          refundedAt: meta?.refundedAt ?? null,
          refundReason: meta?.refundReason ?? null,
        };
      }
    } catch (err) {
      if (isTransientDbConnectionError(err)) {
        throw new BillingDatabaseUnavailableError(
          `Database read failed while checking webhook idempotency: ${(err as Error).message}`,
        );
      }
      throw err;
    }
  }

  // Also check Redis idempotency markers in a single batched mget
  const redis = getBillingRedis();
  if (redis) {
    try {
      const keys = [
        `${REDIS_EVENT_PREFIX}${provider}:${providerEventId}`,
        `${REDIS_EVENT_PREFIX}${provider}:${invoiceId}`,
      ];
      const results = await redis.mget<(string | null)[]>(...keys);
      const existingId = results.find((id): id is string => Boolean(id));
      if (existingId) {
        const meta = await getExtendedMeta(existingId);
        if (meta && meta.id) {
          return meta as EnrichedPaymentRecord;
        }
      }
    } catch (err) {
      log.warn('Redis idempotency check failed', undefined, err);
    }
  }

  return null;
}

/**
 * Atomically logs an incoming verified webhook payment, updates User.plan and
 * billing expiration metadata, and refreshes all L1/Redis session caches in <1ms.
 */
export async function fulfillPaymentWebhook(
  input: FulfillWebhookInput,
): Promise<FulfillWebhookResult> {
  const providerEventId = input.providerEventId.trim() || input.invoiceId.trim();
  const invoiceId = input.invoiceId.trim() || providerEventId;
  const paymentRowId = deterministicPaymentUuid(input.provider, providerEventId);
  const currency = normalizeCurrency(input.currency);
  const resolvedPlanDef = resolveBillingPlan(input.planId, input.interval);
  const targetPlan: TargetPaidPlan =
    input.targetPlan || resolvedPlanDef.targetPlan;
  const billingCycle: BillingInterval =
    (input.interval as BillingInterval) || resolvedPlanDef.interval;

  const lock = await acquireBillingLock(`${input.provider}:${invoiceId}`, 30);
  if (!lock.acquired) {
    // Another worker is currently processing the exact same invoice/event;
    // re-check idempotency cleanly.
    const existingAfterWait = await checkAlreadyProcessedEvent(
      input.provider,
      providerEventId,
      invoiceId,
      paymentRowId,
    );
    if (existingAfterWait) {
      return {
        idempotentDuplicate: true,
        alreadyProcessed: true,
        payment: existingAfterWait,
        userId: existingAfterWait.userId,
        email: existingAfterWait.email,
        plan: normalizePlan(existingAfterWait.plan),
        planExpiresAt: existingAfterWait.planExpiresAt,
      };
    }
    throw new BillingDatabaseUnavailableError(
      'Concurrent webhook lock active for this invoice; gateway should retry shortly.',
    );
  }

  try {
    // 1. Check strict DB fail-fast BEFORE doing anything
    assertDbWritableIfRequired();

    // 2. Check idempotency across memory, Redis, and PostgreSQL
    const duplicate = await checkAlreadyProcessedEvent(
      input.provider,
      providerEventId,
      invoiceId,
      paymentRowId,
    );
    if (duplicate) {
      log.info('Ignoring duplicate webhook event (idempotent hit)', {
        provider: input.provider,
        invoiceId,
        providerEventId,
        paymentId: duplicate.id,
      });
      return {
        idempotentDuplicate: true,
        alreadyProcessed: true,
        payment: duplicate,
        userId: duplicate.userId,
        email: duplicate.email,
        plan: normalizePlan(duplicate.plan),
        planExpiresAt: duplicate.planExpiresAt,
      };
    }

    const planExpiresAt =
      input.explicitExpiresAt !== undefined
        ? input.explicitExpiresAt
        : computePlanExpiration(
            resolvedPlanDef.targetPlan === targetPlan
              ? resolvedPlanDef
              : targetPlan === 'lifetime'
                ? BILLING_PLANS.lifetime
                : billingCycle === 'annual'
                  ? BILLING_PLANS.pro_annual
                  : billingCycle === 'one_time'
                    ? BILLING_PLANS.sprint_7d
                    : BILLING_PLANS.pro_monthly,
          );

    const amountMinor = Math.max(0, Math.round(input.amountMinor || 0));
    const amountUsdCents = convertMinorToUsdCents(amountMinor, currency);
    const now = Date.now();
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const cleanStripeCustomerId = input.stripeCustomerId?.trim() || null;

    let resolvedUserId: string;
    let resolvedEmail: string;

    if (isPersistentBillingDbRequired()) {
      // Production Postgres authoritative write via rawPrisma (NEVER memPayments)
      try {
        const result = await rawPrisma.$transaction(async (tx) => {
          // Re-check inside serial transaction by deterministic PK or providerEventId
          const existingRow = await tx.payment.findFirst({
            where: {
              OR: [{ id: paymentRowId }, { providerEventId }],
            },
          });
          if (existingRow) {
            return { duplicateRow: existingRow };
          }

          let dbUser =
            input.userId && !input.userId.startsWith('guest_')
              ? await tx.user.findUnique({ where: { id: input.userId } })
              : null;

          if (!dbUser && cleanStripeCustomerId) {
            dbUser = await tx.user.findFirst({
              where: { stripeCustomerId: cleanStripeCustomerId },
            });
          }

          if (!dbUser && cleanEmail) {
            dbUser = await tx.user.findUnique({ where: { email: cleanEmail } });
          }

          if (!dbUser) {
            const fallbackEmail =
              cleanEmail || `customer_${invoiceId.slice(-10)}@ghostboard.pro`;
            dbUser = await tx.user.upsert({
              where: { email: fallbackEmail },
              create: {
                email: fallbackEmail,
                name: fallbackEmail.split('@')[0],
                plan: targetPlan,
                role: 'user',
              },
              update: {
                plan: targetPlan,
              },
            });
          }

          const existingProfile =
            dbUser.candidateProfile &&
            typeof dbUser.candidateProfile === 'object' &&
            !Array.isArray(dbUser.candidateProfile)
              ? (dbUser.candidateProfile as Record<string, unknown>)
              : {};
          const prevBilling =
            existingProfile._billing &&
            typeof existingProfile._billing === 'object' &&
            !Array.isArray(existingProfile._billing)
              ? (existingProfile._billing as Record<string, unknown>)
              : {};

          const mergedProfile = {
            ...existingProfile,
            _billing: {
              ...prevBilling,
              provider: input.provider,
              planId: resolvedPlanDef.id,
              billingCycle,
              planExpiresAt,
              lastPaymentId: paymentRowId,
              invoiceId,
              subscriptionId: input.subscriptionId ?? (prevBilling.subscriptionId as string | null) ?? null,
              cancelAtPeriodEnd: false,
              cardTokenAvailable: Boolean(input.cardToken),
              walletId: input.walletId || null,
              updatedAt: new Date(now).toISOString(),
            },
          };

          await tx.user.update({
            where: { id: dbUser.id },
            data: {
              plan: targetPlan,
              cancelAtPeriodEnd: false,
              candidateProfile: mergedProfile,
              ...(cleanStripeCustomerId ? { stripeCustomerId: cleanStripeCustomerId } : {}),
            },
          });

          const createdPayment = await tx.payment.create({
            data: {
              id: paymentRowId,
              userId: dbUser.id,
              email: dbUser.email,
              plan: resolvedPlanDef.id,
              amountCents: amountMinor,
              currency,
              provider: input.provider,
              providerEventId,
              invoiceId,
              paymentIntentId: input.paymentIntentId ?? null,
              chargeId: input.chargeId ?? null,
              billingCycle,
              planExpiresAt: planExpiresAt ? new Date(planExpiresAt) : null,
              status: 'succeeded',
              timestamp: BigInt(now),
            },
          });

          return { dbUser, createdPayment };
        });

        if ('duplicateRow' in result && result.duplicateRow) {
          const dup = result.duplicateRow;
          const record: EnrichedPaymentRecord = {
            id: dup.id,
            userId: dup.userId,
            email: dup.email,
            plan: dup.plan,
            amountCents: dup.amountCents,
            amountUsdCents,
            currency,
            provider: input.provider,
            providerEventId,
            invoiceId,
            status: dup.status,
            signatureStatus: input.signatureStatus,
            billingCycle,
            planExpiresAt,
            timestamp: Number(dup.timestamp),
            createdAt: dup.createdAt.toISOString(),
            reference: input.reference ?? null,
          };
          await saveExtendedMeta(record);
          return {
            idempotentDuplicate: true,
            alreadyProcessed: true,
            payment: record,
            userId: dup.userId,
            email: dup.email,
            plan: normalizePlan(dup.plan),
            planExpiresAt,
          };
        }

        resolvedUserId = result.dbUser!.id;
        resolvedEmail = result.dbUser!.email;
      } catch (err) {
        // Handle P2002 unique constraint violation as idempotent replay
        if (
          err &&
          typeof err === 'object' &&
          (err as { code?: string }).code === 'P2002'
        ) {
          const existing = await rawPrisma.payment.findUnique({
            where: { id: paymentRowId },
          });
          if (existing) {
            const record: EnrichedPaymentRecord = {
              id: existing.id,
              userId: existing.userId,
              email: existing.email,
              plan: existing.plan,
              amountCents: existing.amountCents,
              amountUsdCents,
              currency,
              provider: input.provider,
              providerEventId,
              invoiceId,
              status: existing.status,
              signatureStatus: input.signatureStatus,
              billingCycle,
              planExpiresAt,
              timestamp: Number(existing.timestamp),
              createdAt: existing.createdAt.toISOString(),
            };
            await saveExtendedMeta(record);
            return {
              idempotentDuplicate: true,
              alreadyProcessed: true,
              payment: record,
              userId: existing.userId,
              email: existing.email,
              plan: normalizePlan(existing.plan),
              planExpiresAt,
            };
          }
        }

        // ANY DB connectivity / timeout error in production MUST throw 503 (never fallback to RAM)
        log.error(
          'PostgreSQL billing persistence failed in production; throwing 503 for gateway retry',
          { provider: input.provider, invoiceId },
          err,
        );
        throw new BillingDatabaseUnavailableError(
          `Billing DB write failed in production: ${err instanceof Error ? err.message : 'unknown error'}`,
        );
      }
    } else {
      // Non-production / memory-dev path: keep serverDb consistent
      let user =
        input.userId && !input.userId.startsWith('guest_')
          ? await getServerDbUserById(input.userId)
          : null;

      if (!user && cleanStripeCustomerId) {
        const users = await getServerDbUsers();
        user = users.find((u) => u.stripeCustomerId === cleanStripeCustomerId) || null;
      }

      if (!user && cleanEmail) {
        user = await getServerDbUserByEmail(cleanEmail);
      }
      if (!user) {
        const fallbackEmail =
          cleanEmail || `customer_${invoiceId.slice(-10)}@ghostboard.pro`;
        user = await createServerDbUser(
          fallbackEmail,
          fallbackEmail.split('@')[0],
          targetPlan,
        );
      } else {
        await updateServerDbUserPlan(user.id, targetPlan, {
          planExpiresAt: planExpiresAt ? new Date(planExpiresAt) : null,
          cancelAtPeriodEnd: false,
          provider: input.provider,
          billingCycle,
          subscriptionId: input.subscriptionId ?? null,
        });
      }
      if (cleanStripeCustomerId) {
        user.stripeCustomerId = cleanStripeCustomerId;
      }

      resolvedUserId = user.id;
      resolvedEmail = user.email;

      const loggedRow = await logServerDbPayment({
        userId: resolvedUserId,
        email: resolvedEmail,
        plan: resolvedPlanDef.id,
        amountCents: amountMinor,
        currency,
        provider: input.provider,
        providerEventId,
        invoiceId,
        paymentIntentId: input.paymentIntentId ?? null,
        chargeId: input.chargeId ?? null,
        billingCycle,
        planExpiresAt: planExpiresAt ? new Date(planExpiresAt) : null,
        status: 'succeeded',
      });
      if (loggedRow?.id && loggedRow.id !== paymentRowId) {
        getMetaStore().linkedServerDbIds.set(loggedRow.id, paymentRowId);
      }
    }

    const record: EnrichedPaymentRecord = {
      id: paymentRowId,
      userId: resolvedUserId,
      email: resolvedEmail,
      plan: targetPlan,
      planId: resolvedPlanDef.id,
      amountCents: amountMinor,
      amountUsdCents,
      currency,
      provider: input.provider,
      providerEventId,
      invoiceId,
      paymentIntentId: input.paymentIntentId ?? null,
      chargeId: input.chargeId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      status: 'succeeded',
      signatureStatus: input.signatureStatus,
      billingCycle,
      planExpiresAt,
      timestamp: now,
      createdAt: new Date(now).toISOString(),
      reference: input.reference ?? null,
    };

    getMetaStore().userBillingMeta.set(resolvedUserId, {
      plan: targetPlan,
      planExpiresAt,
      provider: input.provider,
      billingCycle,
      lastPaymentId: paymentRowId,
      subscriptionId: input.subscriptionId ?? null,
      cancelAtPeriodEnd: false,
      cardToken: input.cardToken ?? null,
      walletId: input.walletId ?? null,
      updatedAt: new Date(now).toISOString(),
    });

    const redis = getBillingRedis();
    if (redis) {
      try {
        await redis.set(
          `${REDIS_SUB_PREFIX}${resolvedUserId}`,
          getMetaStore().userBillingMeta.get(resolvedUserId),
          { ex: 365 * 86_400 },
        );
      } catch {
        // Best effort
      }
    }

    await saveExtendedMeta(record);

    // 3. Instant <1ms L1 session & user cache invalidation/update across instances
    await invalidateAndRefreshUserL1Caches({
      userId: resolvedUserId,
      email: resolvedEmail,
      plan: targetPlan,
      planExpiresAt,
      provider: input.provider,
      billingCycle,
      lastPaymentId: paymentRowId,
      subscriptionId: input.subscriptionId ?? null,
      cancelAtPeriodEnd: false,
      cardTokenAvailable: Boolean(input.cardToken),
    });

    return {
      idempotentDuplicate: false,
      alreadyProcessed: false,
      payment: record,
      userId: resolvedUserId,
      email: resolvedEmail,
      plan: targetPlan,
      planExpiresAt,
    };
  } finally {
    await lock.release();
  }
}

export async function revokeOrRefundPaymentRecord(params: {
  paymentId: string;
  reason?: string;
  status?: 'refunded' | 'disputed';
}): Promise<{
  payment: EnrichedPaymentRecord;
  revokedUserId: string;
}> {
  assertDbWritableIfRequired();

  const targetStatus: 'refunded' | 'disputed' = params.status || 'refunded';
  const metaStore = getMetaStore();
  let targetMeta = metaStore.paymentsById.get(params.paymentId) || null;
  if (!targetMeta) {
    const fromRedis = await getExtendedMeta(params.paymentId);
    if (fromRedis && fromRedis.id) {
      targetMeta = fromRedis as EnrichedPaymentRecord;
    }
  }

  let userId = targetMeta?.userId || '';
  let email = targetMeta?.email || '';
  let amountCents = targetMeta?.amountCents || 0;
  let resolvedPostRefundPlan: Plan = 'free';
  const nowIso = new Date().toISOString();

  if (isPersistentBillingDbRequired()) {
    try {
      const updated = await rawPrisma.$transaction(async (tx) => {
        const dbPay = await tx.payment.findUnique({
          where: { id: params.paymentId },
        });
        if (!dbPay) {
          throw new Error(`Payment ${params.paymentId} not found`);
        }
        userId = dbPay.userId;
        email = dbPay.email;
        amountCents = dbPay.amountCents;

        const paid = await tx.payment.update({
          where: { id: dbPay.id },
          data: { status: targetStatus },
        });

        const activeLifetime = await tx.payment.findFirst({
          where: {
            id: { not: dbPay.id },
            userId: dbPay.userId,
            plan: 'lifetime',
            status: 'succeeded',
          },
          select: { id: true },
        });
        const nextUserPlan: Plan = activeLifetime ? 'lifetime' : 'free';

        const dbUser = await tx.user.findUnique({ where: { id: dbPay.userId } });
        const existingProfile =
          dbUser?.candidateProfile &&
          typeof dbUser.candidateProfile === 'object' &&
          !Array.isArray(dbUser.candidateProfile)
            ? (dbUser.candidateProfile as Record<string, unknown>)
            : {};

        await tx.user.update({
          where: { id: dbPay.userId },
          data: {
            plan: nextUserPlan,
            cancelAtPeriodEnd: false,
            candidateProfile: {
              ...existingProfile,
              _billing: {
                ...(typeof existingProfile._billing === 'object' &&
                existingProfile._billing !== null
                  ? (existingProfile._billing as Record<string, unknown>)
                  : {}),
                planExpiresAt: null,
                cancelAtPeriodEnd: false,
                revokedAt: nowIso,
                revokeReason: params.reason || 'admin_refund',
              },
            },
          },
        });

        return { paid, nextUserPlan };
      });
      userId = updated.paid.userId;
      email = updated.paid.email;
      amountCents = updated.paid.amountCents;
      resolvedPostRefundPlan = updated.nextUserPlan;
    } catch (err) {
      if (isTransientDbConnectionError(err)) {
        throw new BillingDatabaseUnavailableError(
          `Database error during refund/revoke: ${(err as Error).message}`,
        );
      }
      throw err;
    }
  } else {
    if (!userId) {
      const memList = await getServerDbPayments();
      const found = memList.find((p) => p.id === params.paymentId);
      if (found) {
        userId = found.userId;
        email = found.email;
        amountCents = found.amountCents;
        found.status = targetStatus;
      }
    }
    if (!userId) {
      throw new Error(`Payment ${params.paymentId} not found`);
    }
    const memList = await getServerDbPayments();
    for (const p of memList) {
      const canonical = metaStore.linkedServerDbIds.get(p.id);
      if (p.id === params.paymentId || canonical === params.paymentId) {
        p.status = targetStatus;
      }
    }
    const remainingPayments = await listEnrichedPayments();
    const hasOtherLifetime = remainingPayments.some(
      (p) =>
        p.id !== params.paymentId &&
        p.userId === userId &&
        p.plan === 'lifetime' &&
        p.status === 'succeeded',
    );
    resolvedPostRefundPlan = hasOtherLifetime ? 'lifetime' : 'free';
    await updateServerDbUserPlan(userId, resolvedPostRefundPlan, {
      planExpiresAt: null,
      cancelAtPeriodEnd: false,
    });
  }

  const refundedRecord: EnrichedPaymentRecord = {
    id: params.paymentId,
    userId,
    email,
    plan: targetMeta?.plan || 'pro',
    amountCents,
    amountUsdCents:
      targetMeta?.amountUsdCents ??
      convertMinorToUsdCents(amountCents, targetMeta?.currency || 'USD'),
    currency: targetMeta?.currency || 'USD',
    provider: targetMeta?.provider || 'stripe',
    providerEventId: targetMeta?.providerEventId || params.paymentId,
    invoiceId: targetMeta?.invoiceId || params.paymentId,
    paymentIntentId: targetMeta?.paymentIntentId ?? null,
    chargeId: targetMeta?.chargeId ?? null,
    subscriptionId: targetMeta?.subscriptionId ?? null,
    status: targetStatus,
    signatureStatus: targetMeta?.signatureStatus || 'verified_hmac',
    billingCycle: targetMeta?.billingCycle || 'monthly',
    planExpiresAt: null,
    timestamp: targetMeta?.timestamp || Date.now(),
    createdAt: targetMeta?.createdAt || nowIso,
    refundedAt: nowIso,
    refundReason: params.reason || 'Admin refund / plan revoke',
  };

  metaStore.userBillingMeta.set(userId, {
    plan: resolvedPostRefundPlan,
    planExpiresAt: null,
    provider: refundedRecord.provider,
    billingCycle: refundedRecord.billingCycle,
    lastPaymentId: params.paymentId,
    cancelAtPeriodEnd: false,
    updatedAt: nowIso,
  });

  await saveExtendedMeta(refundedRecord);
  await invalidateAndRefreshUserL1Caches({
    userId,
    email,
    plan: resolvedPostRefundPlan,
    planExpiresAt: null,
    provider: refundedRecord.provider,
    billingCycle: refundedRecord.billingCycle,
    lastPaymentId: params.paymentId,
    cancelAtPeriodEnd: false,
    cardTokenAvailable: false,
  });

  return {
    payment: refundedRecord,
    revokedUserId: userId,
  };
}

async function getExtendedMetaBatch(
  paymentIds: string[],
): Promise<Map<string, Partial<EnrichedPaymentRecord>>> {
  const result = new Map<string, Partial<EnrichedPaymentRecord>>();
  const store = getMetaStore();
  const missing: string[] = [];

  for (const id of paymentIds) {
    const cached = store.paymentsById.get(id);
    if (cached) {
      result.set(id, cached);
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0) return result;

  const redis = getBillingRedis();
  if (redis) {
    try {
      const CHUNK_SIZE = 200;
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        const chunk = missing.slice(i, i + CHUNK_SIZE);
        const keys = chunk.map((id) => `${REDIS_TX_META_PREFIX}${id}`);
        const records = await redis.mget<(EnrichedPaymentRecord | null)[]>(...keys);
        for (let idx = 0; idx < chunk.length; idx++) {
          const rec = records[idx];
          if (rec) {
            setBoundedMapEntry(store.paymentsById, chunk[idx], rec, MAX_STORE_ENTRIES);
            result.set(chunk[idx], rec);
          }
        }
      }
    } catch {
      // Safe fallback to Postgres defaults
    }
  }

  return result;
}

export async function updateUserSubscriptionCancelState(params: {
  userId?: string | null;
  stripeCustomerId?: string | null;
  email?: string | null;
  provider: BillingProvider;
  subscriptionId?: string | null;
  cancelAtPeriodEnd: boolean;
  planExpiresAt?: string | null;
}): Promise<{ updated: boolean; userId?: string }> {
  const cleanUserId = (params.userId || '').trim();
  const cleanCustomerId = (params.stripeCustomerId || '').trim();
  const cleanEmail = (params.email || '').trim().toLowerCase();

  let targetUserId: string | undefined;
  let targetEmail = cleanEmail;
  let targetPlan: Plan = 'pro';
  let currentExpiresAt: string | null = params.planExpiresAt ?? null;
  let billingCycle: BillingInterval = 'monthly';
  let lastPaymentId: string | null = null;
  let activeSubId: string | null = params.subscriptionId ?? null;

  if (isPersistentBillingDbRequired()) {
    assertDbWritableIfRequired();
    let dbUser =
      cleanUserId && !cleanUserId.startsWith('guest_')
        ? await rawPrisma.user.findUnique({ where: { id: cleanUserId } })
        : null;
    if (!dbUser && cleanCustomerId) {
      dbUser = await rawPrisma.user.findFirst({ where: { stripeCustomerId: cleanCustomerId } });
    }
    if (!dbUser && cleanEmail) {
      dbUser = await rawPrisma.user.findUnique({ where: { email: cleanEmail } });
    }
    if (!dbUser) return { updated: false };

    const profile =
      dbUser.candidateProfile && typeof dbUser.candidateProfile === 'object' && !Array.isArray(dbUser.candidateProfile)
        ? { ...(dbUser.candidateProfile as Record<string, unknown>) }
        : {};
    const prevBilling =
      profile._billing && typeof profile._billing === 'object' && !Array.isArray(profile._billing)
        ? { ...(profile._billing as Record<string, unknown>) }
        : {};

    if (
      params.subscriptionId &&
      typeof prevBilling.subscriptionId === 'string' &&
      prevBilling.subscriptionId &&
      prevBilling.subscriptionId !== params.subscriptionId
    ) {
      return { updated: false };
    }

    currentExpiresAt =
      params.planExpiresAt !== undefined
        ? params.planExpiresAt
        : typeof prevBilling.planExpiresAt === 'string'
          ? prevBilling.planExpiresAt
          : null;
    billingCycle = (prevBilling.billingCycle as BillingInterval) || 'monthly';
    lastPaymentId = typeof prevBilling.lastPaymentId === 'string' ? prevBilling.lastPaymentId : null;
    activeSubId =
      params.subscriptionId ??
      (typeof prevBilling.subscriptionId === 'string' ? prevBilling.subscriptionId : null);

    profile._billing = {
      ...prevBilling,
      cancelAtPeriodEnd: params.cancelAtPeriodEnd,
      ...(currentExpiresAt !== undefined ? { planExpiresAt: currentExpiresAt } : {}),
      ...(activeSubId ? { subscriptionId: activeSubId } : {}),
      updatedAt: new Date().toISOString(),
    };

    await rawPrisma.user.update({
      where: { id: dbUser.id },
      data: {
        cancelAtPeriodEnd: params.cancelAtPeriodEnd,
        candidateProfile: profile as Record<string, unknown> as never,
      },
    });
    targetUserId = dbUser.id;
    targetEmail = dbUser.email;
    targetPlan = normalizePlan(dbUser.plan);
  } else {
    let memUser =
      cleanUserId && !cleanUserId.startsWith('guest_')
        ? await getServerDbUserById(cleanUserId)
        : null;
    if (!memUser && cleanCustomerId) {
      const users = await getServerDbUsers();
      memUser = users.find((u) => u.stripeCustomerId === cleanCustomerId) || null;
    }
    if (!memUser && cleanEmail) {
      memUser = await getServerDbUserByEmail(cleanEmail);
    }
    if (!memUser) return { updated: false };

    await updateServerDbUserPlan(memUser.id, normalizePlan(memUser.plan), {
      cancelAtPeriodEnd: params.cancelAtPeriodEnd,
      ...(params.planExpiresAt !== undefined
        ? { planExpiresAt: params.planExpiresAt ? new Date(params.planExpiresAt) : null }
        : {}),
      ...(activeSubId ? { subscriptionId: activeSubId } : {}),
    });
    targetUserId = memUser.id;
    targetEmail = memUser.email;
    targetPlan = normalizePlan(memUser.plan);
  }

  const prevMeta = getMetaStore().userBillingMeta.get(targetUserId);
  if (prevMeta) {
    getMetaStore().userBillingMeta.set(targetUserId, {
      ...prevMeta,
      cancelAtPeriodEnd: params.cancelAtPeriodEnd,
      ...(currentExpiresAt !== undefined ? { planExpiresAt: currentExpiresAt } : {}),
      ...(activeSubId ? { subscriptionId: activeSubId } : {}),
      updatedAt: new Date().toISOString(),
    });
  }

  await invalidateAndRefreshUserL1Caches({
    userId: targetUserId,
    email: targetEmail,
    plan: targetPlan,
    planExpiresAt: currentExpiresAt,
    provider: params.provider,
    billingCycle,
    lastPaymentId,
    subscriptionId: activeSubId,
    cancelAtPeriodEnd: params.cancelAtPeriodEnd,
  });

  return { updated: true, userId: targetUserId };
}

/**
 * Handles automated provider refund/reversal/cancellation webhooks by locating
 * the matching transaction/user and revoking paid entitlements in <1ms.
 */
export async function revokePaymentByInvoiceOrUser(params: {
  provider: BillingProvider;
  invoiceId?: string | null;
  paymentIntentId?: string | null;
  chargeId?: string | null;
  subscriptionId?: string | null;
  email?: string | null;
  userId?: string | null;
  stripeCustomerId?: string | null;
  providerEventId?: string | null;
  status?: 'refunded' | 'disputed';
  reason?: string;
}): Promise<{
  revoked: boolean;
  paymentId?: string;
  userId?: string;
  idempotentDuplicate?: boolean;
}> {
  const store = getMetaStore();
  const cleanEventId = (params.providerEventId || '').trim();
  const revokeCacheKey = cleanEventId ? `${params.provider}:${cleanEventId}` : '';

  if (revokeCacheKey) {
    const memRevoked = store.revokedEventIds.get(revokeCacheKey);
    if (memRevoked) {
      return { ...memRevoked, idempotentDuplicate: true };
    }
    const redis = getBillingRedis();
    if (redis) {
      try {
        const redisRevoked = await redis.get<{
          revoked: boolean;
          userId?: string;
          paymentId?: string;
        }>(`${REDIS_REVOKE_EVENT_PREFIX}${revokeCacheKey}`);
        if (redisRevoked) {
          setBoundedMapEntry(store.revokedEventIds, revokeCacheKey, redisRevoked, MAX_STORE_ENTRIES);
          return { ...redisRevoked, idempotentDuplicate: true };
        }
      } catch {
        // Ignore Redis error
      }
    }
  }

  const recordRevokeOutcome = async (outcome: {
    revoked: boolean;
    paymentId?: string;
    userId?: string;
  }) => {
    if (!revokeCacheKey) return;
    setBoundedMapEntry(store.revokedEventIds, revokeCacheKey, outcome, MAX_STORE_ENTRIES);
    const redis = getBillingRedis();
    if (redis) {
      try {
        await redis.set(`${REDIS_REVOKE_EVENT_PREFIX}${revokeCacheKey}`, outcome, {
          ex: 90 * 86_400,
        });
      } catch {
        // Best effort
      }
    }
  };

  const cleanInvoice = (params.invoiceId || '').trim();
  const cleanPi = (params.paymentIntentId || '').trim();
  const cleanCharge = (params.chargeId || '').trim();
  const cleanSubId = (params.subscriptionId || '').trim();
  const cleanEmail = (params.email || '').trim().toLowerCase();
  const cleanUserId = (params.userId || '').trim();
  const cleanStripeCustomerId = (params.stripeCustomerId || '').trim();
  const targetStatus = params.status || 'refunded';

  const lookupKeys = [cleanInvoice, cleanPi, cleanCharge].filter(Boolean);

  let targetPaymentId: string | null = null;
  for (const key of lookupKeys) {
    const hit = store.eventKeys.get(`${params.provider}:${key}`);
    if (hit) {
      targetPaymentId = hit;
      break;
    }
  }

  if (!targetPaymentId && lookupKeys.length > 0) {
    const redis = getBillingRedis();
    if (redis) {
      try {
        const redisKeys = lookupKeys.map((k) => `${REDIS_EVENT_PREFIX}${params.provider}:${k}`);
        const vals = await redis.mget<(string | null)[]>(...redisKeys);
        targetPaymentId = vals.find((v): v is string => Boolean(v)) || null;
      } catch {
        // ignore
      }
    }
  }

  if (!targetPaymentId && lookupKeys.length > 0 && isPersistentBillingDbRequired()) {
    try {
      const orConds: Array<Record<string, string>> = [];
      for (const k of lookupKeys) {
        orConds.push({ id: k }, { invoiceId: k }, { paymentIntentId: k }, { chargeId: k });
      }
      const dbMatched = await rawPrisma.payment.findFirst({
        where: { provider: params.provider, OR: orConds },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (dbMatched) {
        targetPaymentId = dbMatched.id;
      }
    } catch {
      // Fall through to memory list scan
    }
  }

  if (!targetPaymentId && lookupKeys.length > 0) {
    const all = await listEnrichedPayments();
    // Strict exact payment/invoice/pi/charge/event/reference match ONLY — never match by email
    // so an unrelated lifetime payment on the same email can never be refunded/revoked.
    const matched = all.find(
      (p) =>
        (cleanInvoice &&
          (p.invoiceId === cleanInvoice ||
            p.id === cleanInvoice ||
            p.providerEventId === cleanInvoice ||
            (Boolean(p.reference) && p.reference === cleanInvoice))) ||
        (cleanPi && p.paymentIntentId === cleanPi) ||
        (cleanCharge && p.chargeId === cleanCharge),
    );
    if (matched) {
      targetPaymentId = matched.id;
    }
  }

  if (targetPaymentId) {
    const res = await revokeOrRefundPaymentRecord({
      paymentId: targetPaymentId,
      status: targetStatus,
      reason: params.reason || `${params.provider}_webhook_revoked`,
    });
    const outcome = {
      revoked: true,
      paymentId: res.payment.id,
      userId: res.revokedUserId,
    };
    await recordRevokeOutcome(outcome);
    return outcome;
  }

  // Single-payment refund/reversal/dispute webhooks MUST match an exact payment/invoice/charge/pi ID.
  // Never fall back to downgrading a user by email when the disputed/refunded charge was not matched.
  const isSinglePaymentRevoke =
    lookupKeys.length > 0 && /(refund|revers|dispute)/i.test(params.reason || '');
  if (isSinglePaymentRevoke) {
    const outcome = { revoked: false };
    await recordRevokeOutcome(outcome);
    return outcome;
  }

  // Subscription cancellation/expiration fallback: match strictly by userId or
  // stripeCustomerId (or email only for non-lifetime accounts), and NEVER downgrade
  // an active lifetime plan/payment or a newer different subscriptionId.
  if (cleanUserId || cleanStripeCustomerId || cleanEmail) {
    assertDbWritableIfRequired();
    let userId: string | null = null;
    let resolvedEmail: string = cleanEmail;

    if (isPersistentBillingDbRequired()) {
      let dbUser: { id: string; email: string; plan: string; candidateProfile: unknown } | null = null;
      if (cleanUserId && !cleanUserId.startsWith('guest_')) {
        dbUser = await rawPrisma.user.findUnique({
          where: { id: cleanUserId },
          select: { id: true, email: true, plan: true, candidateProfile: true },
        });
      }
      if (!dbUser && cleanStripeCustomerId) {
        dbUser = await rawPrisma.user.findFirst({
          where: { stripeCustomerId: cleanStripeCustomerId },
          select: { id: true, email: true, plan: true, candidateProfile: true },
        });
      }
      if (!dbUser && cleanEmail) {
        const candidateByEmail = await rawPrisma.user.findUnique({
          where: { email: cleanEmail },
          select: { id: true, email: true, plan: true, candidateProfile: true },
        });
        if (candidateByEmail && candidateByEmail.plan !== 'lifetime') {
          dbUser = candidateByEmail;
        }
      }
      if (dbUser && dbUser.plan !== 'lifetime') {
        const billingMeta =
          dbUser.candidateProfile &&
          typeof dbUser.candidateProfile === 'object' &&
          !Array.isArray(dbUser.candidateProfile)
            ? ((dbUser.candidateProfile as Record<string, unknown>)._billing as Record<string, unknown> | undefined)
            : undefined;
        if (
          cleanSubId &&
          billingMeta &&
          typeof billingMeta.subscriptionId === 'string' &&
          billingMeta.subscriptionId &&
          billingMeta.subscriptionId !== cleanSubId
        ) {
          const outcome = { revoked: false };
          await recordRevokeOutcome(outcome);
          return outcome;
        }

        const activeLifetime = await rawPrisma.payment.findFirst({
          where: { userId: dbUser.id, plan: 'lifetime', status: 'succeeded' },
          select: { id: true },
        });
        if (!activeLifetime) {
          const existingProfile =
            dbUser.candidateProfile && typeof dbUser.candidateProfile === 'object' && !Array.isArray(dbUser.candidateProfile)
              ? (dbUser.candidateProfile as Record<string, unknown>)
              : {};
          await rawPrisma.user.update({
            where: { id: dbUser.id },
            data: {
              plan: 'free',
              cancelAtPeriodEnd: false,
              candidateProfile: {
                ...existingProfile,
                _billing: {
                  ...(billingMeta || {}),
                  planExpiresAt: null,
                  cancelAtPeriodEnd: false,
                  revokedAt: new Date().toISOString(),
                  revokeReason: params.reason || `${params.provider}_subscription_ended`,
                },
              } as never,
            },
          });
          userId = dbUser.id;
          resolvedEmail = dbUser.email;
        }
      }
    } else {
      let memUser =
        cleanUserId && !cleanUserId.startsWith('guest_')
          ? await getServerDbUserById(cleanUserId)
          : null;
      if (!memUser && cleanStripeCustomerId) {
        const users = await getServerDbUsers();
        memUser = users.find((u) => u.stripeCustomerId === cleanStripeCustomerId) || null;
      }
      if (!memUser && cleanEmail) {
        const candidateByEmail = await getServerDbUserByEmail(cleanEmail);
        if (candidateByEmail && candidateByEmail.plan !== 'lifetime') {
          memUser = candidateByEmail;
        }
      }
      if (memUser && memUser.plan !== 'lifetime') {
        const activeSubId = getMetaStore().userBillingMeta.get(memUser.id)?.subscriptionId;
        if (cleanSubId && activeSubId && activeSubId !== cleanSubId) {
          const outcome = { revoked: false };
          await recordRevokeOutcome(outcome);
          return outcome;
        }
        const allPayments = await listEnrichedPayments();
        const hasActiveLifetime = allPayments.some(
          (p) => p.userId === memUser!.id && p.plan === 'lifetime' && p.status === 'succeeded',
        );
        if (!hasActiveLifetime) {
          await updateServerDbUserPlan(memUser.id, 'free', {
            planExpiresAt: null,
            cancelAtPeriodEnd: false,
          });
          userId = memUser.id;
          resolvedEmail = memUser.email;
        }
      }
    }

    if (userId) {
      await invalidateAndRefreshUserL1Caches({
        userId,
        email: resolvedEmail,
        plan: 'free',
        planExpiresAt: null,
        provider: params.provider,
        cancelAtPeriodEnd: false,
      });
      const outcome = { revoked: true, userId };
      await recordRevokeOutcome(outcome);
      return outcome;
    }
  }

  const outcome = { revoked: false };
  await recordRevokeOutcome(outcome);
  return outcome;
}

export async function listEnrichedPayments(): Promise<EnrichedPaymentRecord[]> {
  const store = getMetaStore();
  const byId = new Map<string, EnrichedPaymentRecord>();

  // 1. Seed from billing metadata store
  for (const rec of store.paymentsById.values()) {
    byId.set(rec.id, rec);
  }

  // 2. Merge DB payments (authoritative in PostgreSQL)
  const dbRows = isPersistentBillingDbRequired()
    ? isDbCircuitBroken()
      ? (() => {
          throw new BillingDatabaseUnavailableError();
        })()
      : await rawPrisma.payment.findMany({
          orderBy: { createdAt: 'desc' },
          take: 500,
        })
    : await getServerDbPayments();

  // 3. Batch-fetch missing extended metadata from Redis in a single round-trip chunk
  const uncachedIds: string[] = [];
  for (const row of dbRows) {
    const linkedCanonicalId = store.linkedServerDbIds.get(row.id);
    if (linkedCanonicalId && byId.has(linkedCanonicalId)) continue;
    if (!byId.has(row.id)) {
      uncachedIds.push(row.id);
    }
  }
  const batchMeta = await getExtendedMetaBatch(uncachedIds);

  for (const row of dbRows) {
    const linkedCanonicalId = store.linkedServerDbIds.get(row.id);
    if (linkedCanonicalId && byId.has(linkedCanonicalId)) {
      if (row.status === 'refunded' || row.status === 'disputed') {
        const canonicalRecord = byId.get(linkedCanonicalId)!;
        canonicalRecord.status = row.status;
      }
      continue;
    }
    const existing = byId.get(row.id) || batchMeta.get(row.id) || null;
    const rowRecord = row as unknown as {
      currency?: string | null;
      provider?: string | null;
      providerEventId?: string | null;
      invoiceId?: string | null;
      paymentIntentId?: string | null;
      chargeId?: string | null;
      billingCycle?: string | null;
      planExpiresAt?: Date | string | null;
      createdAt?: Date;
    };
    const currency: BillingCurrency = normalizeCurrency(
      rowRecord.currency || existing?.currency || 'USD',
    );
    const createdAt =
      'createdAt' in row && row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : existing?.createdAt || new Date(Number(row.timestamp)).toISOString();
    const rowPlanExpiresAt =
      rowRecord.planExpiresAt instanceof Date
        ? rowRecord.planExpiresAt.toISOString()
        : typeof rowRecord.planExpiresAt === 'string'
          ? rowRecord.planExpiresAt
          : existing?.planExpiresAt ?? null;

    const merged: EnrichedPaymentRecord = {
      id: row.id,
      userId: row.userId,
      email: row.email,
      plan: row.plan,
      amountCents: row.amountCents,
      amountUsdCents:
        existing?.amountUsdCents ??
        convertMinorToUsdCents(row.amountCents, currency),
      currency,
      provider: (rowRecord.provider as BillingProvider) || existing?.provider || 'stripe',
      providerEventId: rowRecord.providerEventId || existing?.providerEventId || row.id,
      invoiceId: rowRecord.invoiceId || existing?.invoiceId || row.id,
      paymentIntentId: rowRecord.paymentIntentId || existing?.paymentIntentId || null,
      chargeId: rowRecord.chargeId || existing?.chargeId || null,
      subscriptionId: existing?.subscriptionId ?? null,
      status: row.status,
      signatureStatus: existing?.signatureStatus || 'verified_stripe',
      billingCycle:
        (rowRecord.billingCycle as BillingInterval) ||
        existing?.billingCycle ||
        (row.plan === 'lifetime' || row.plan === 'sprint_7d' ? 'one_time' : 'monthly'),
      planExpiresAt: rowPlanExpiresAt,
      timestamp: Number(row.timestamp),
      createdAt,
      refundedAt: existing?.refundedAt ?? null,
      refundReason: existing?.refundReason ?? null,
      reference: existing?.reference ?? null,
    };

    if (row.status === 'refunded' || row.status === 'disputed') {
      merged.status = row.status;
    }
    byId.set(merged.id, merged);
  }

  return Array.from(byId.values()).sort((a, b) => b.timestamp - a.timestamp);
}

export async function getUserBillingSummary(params: {
  userId: string;
  email?: string | null;
  fallbackPlan?: string | null;
}): Promise<{
  plan: Plan;
  planExpiresAt: string | null;
  provider: BillingProvider | null;
  billingCycle: BillingInterval | null;
  lastPaymentId: string | null;
  subscriptionId: string | null;
  cancelAtPeriodEnd: boolean;
  cardTokenAvailable: boolean;
}> {
  // 1. Sub-millisecond L1 cache lookup
  const l1 = getL1BillingEntitlement(params.userId, params.email);
  if (l1) {
    return {
      plan: l1.plan,
      planExpiresAt: l1.planExpiresAt,
      provider: l1.provider,
      billingCycle: l1.billingCycle,
      lastPaymentId: l1.lastPaymentId,
      subscriptionId: l1.subscriptionId ?? null,
      cancelAtPeriodEnd: Boolean(l1.cancelAtPeriodEnd),
      cardTokenAvailable: Boolean(l1.cardTokenAvailable),
    };
  }

  // 2. Redis cross-instance lookup
  const fromRedis = await getRedisBillingEntitlement(params.userId);
  if (fromRedis) {
    return {
      plan: fromRedis.plan,
      planExpiresAt: fromRedis.planExpiresAt,
      provider: fromRedis.provider,
      billingCycle: fromRedis.billingCycle,
      lastPaymentId: fromRedis.lastPaymentId,
      subscriptionId: fromRedis.subscriptionId ?? null,
      cancelAtPeriodEnd: Boolean(fromRedis.cancelAtPeriodEnd),
      cardTokenAvailable: Boolean(fromRedis.cardTokenAvailable),
    };
  }

  // 3. Process metadata + single DB lookup fallback (and warm L1 cache)
  const memMeta = getMetaStore().userBillingMeta.get(params.userId);
  if (memMeta) {
    const summary = {
      plan: memMeta.plan,
      planExpiresAt: memMeta.planExpiresAt,
      provider: memMeta.provider,
      billingCycle: memMeta.billingCycle,
      lastPaymentId: memMeta.lastPaymentId,
      subscriptionId: memMeta.subscriptionId ?? null,
      cancelAtPeriodEnd: Boolean(memMeta.cancelAtPeriodEnd),
      cardTokenAvailable: Boolean(memMeta.cardToken),
    };
    setL1BillingEntitlement({
      userId: params.userId,
      email: (params.email || '').toLowerCase(),
      ...summary,
      updatedAt: Date.now(),
    });
    return summary;
  }

  let plan = normalizePlan(params.fallbackPlan || 'free');
  let planExpiresAt: string | null = null;
  let provider: BillingProvider | null = null;
  let billingCycle: BillingInterval | null = null;
  let lastPaymentId: string | null = null;
  let subscriptionId: string | null = null;
  let cancelAtPeriodEnd = false;
  let cardTokenAvailable = false;

  if (process.env.DATABASE_URL?.trim() && !isDbCircuitBroken()) {
    try {
      const dbUser = await rawPrisma.user.findUnique({
        where: { id: params.userId },
        select: { plan: true, cancelAtPeriodEnd: true, candidateProfile: true },
      });
      if (dbUser) {
        plan = normalizePlan(dbUser.plan || plan);
        cancelAtPeriodEnd = Boolean(dbUser.cancelAtPeriodEnd);
      }
      if (dbUser?.candidateProfile && typeof dbUser.candidateProfile === 'object') {
        const billing = (dbUser.candidateProfile as Record<string, unknown>)
          ._billing as Record<string, unknown> | undefined;
        if (billing) {
          planExpiresAt =
            typeof billing.planExpiresAt === 'string'
              ? billing.planExpiresAt
              : null;
          provider = (billing.provider as BillingProvider) || null;
          billingCycle = (billing.billingCycle as BillingInterval) || null;
          lastPaymentId =
            typeof billing.lastPaymentId === 'string'
              ? billing.lastPaymentId
              : null;
          subscriptionId =
            typeof billing.subscriptionId === 'string'
              ? billing.subscriptionId
              : null;
          if (typeof billing.cancelAtPeriodEnd === 'boolean') {
            cancelAtPeriodEnd = cancelAtPeriodEnd || billing.cancelAtPeriodEnd;
          }
          cardTokenAvailable = Boolean(billing.cardTokenAvailable);
        }
      }
    } catch {
      // Safe fallback to normalized plan
    }
  } else if (!params.fallbackPlan) {
    const user = await getServerDbUserById(params.userId);
    if (user) {
      plan = normalizePlan(user.plan);
      cancelAtPeriodEnd = Boolean(user.cancelAtPeriodEnd);
    }
  }

  const summary = {
    plan,
    planExpiresAt,
    provider,
    billingCycle,
    lastPaymentId,
    subscriptionId,
    cancelAtPeriodEnd,
    cardTokenAvailable,
  };

  setL1BillingEntitlement({
    userId: params.userId,
    email: (params.email || '').toLowerCase(),
    ...summary,
    updatedAt: Date.now(),
  });

  return summary;
}

export async function getTotalUsersCountForRevenue(): Promise<number> {
  if (isPersistentBillingDbRequired() && !isDbCircuitBroken()) {
    try {
      return await rawPrisma.user.count();
    } catch {
      // fall through
    }
  }
  const users = await getServerDbUsers();
  return users.length;
}

export function resetPaymentStoreForTests(): void {
  const store = getMetaStore();
  store.paymentsById.clear();
  store.eventKeys.clear();
  store.revokedEventIds.clear();
  store.linkedServerDbIds.clear();
  store.userBillingMeta.clear();
}
