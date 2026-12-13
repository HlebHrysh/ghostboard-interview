import crypto from 'crypto';
import { PrismaClient, Prisma } from '@prisma/client';
import { assertMemoryDbAllowed, failDbInProduction, isMemoryDbAllowed, EnvConfigError } from './envGuard';
import { logger } from './logger';
import {
  BoundedCache,
  getOperationalRedis,
  getOrCreateGlobalBoundedCache,
  isOperationalRedisConfigured,
} from './boundedCache';
import { hydrateDevOverridesFromRedis } from './devOverridesStore';
import {
  hashPassword,
  verifyPassword,
  MIN_PASSWORD_LENGTH,
  getCachedUserById,
  getCachedUserByEmail,
  setCachedUser,
  removeCachedUser,
  clearUserCache,
  loadUsersFromDisk,
  loadSessionsFromDisk,
  scheduleSessionsDiskFlush,
  type CachedUser,
} from './server/users';

export { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH };

const log = logger.child({ component: 'serverDb' });

const parsedQueryTimeoutMs = Number(process.env.DB_QUERY_TIMEOUT_MS);
export const DB_QUERY_TIMEOUT_MS =
  Number.isFinite(parsedQueryTimeoutMs) && parsedQueryTimeoutMs > 0
    ? parsedQueryTimeoutMs
    : 2500;

export function getDbQueryTimeoutMs(): number {
  const envVal = Number(process.env.DB_QUERY_TIMEOUT_MS);
  return Number.isFinite(envVal) && envVal > 0 ? envVal : DB_QUERY_TIMEOUT_MS;
}
export const DB_CIRCUIT_BREAKER_DEV_TTL_MS = 1800_000; // 30 minutes in dev
export const DB_CIRCUIT_BREAKER_PROD_TTL_MS = 60_000; // 60 seconds in prod
export const DB_CIRCUIT_BREAKER_TTL_MS =
  process.env.NODE_ENV === 'production' ? DB_CIRCUIT_BREAKER_PROD_TTL_MS : DB_CIRCUIT_BREAKER_DEV_TTL_MS;

let dbOfflineUntil = 0;
let dbHealthPingTimer: NodeJS.Timeout | null = null;

export function isDbCircuitBroken(): boolean {
  return Date.now() < dbOfflineUntil;
}

export function getDbCircuitBreakerTtl(): number {
  return process.env.NODE_ENV === 'production'
    ? DB_CIRCUIT_BREAKER_PROD_TTL_MS
    : DB_CIRCUIT_BREAKER_DEV_TTL_MS;
}

export function tripDbCircuitBreaker(customTtlMs?: number): void {
  const ttl = customTtlMs ?? getDbCircuitBreakerTtl();
  dbOfflineUntil = Date.now() + ttl;

  // Schedule a quiet background health check outside user requests
  if (!dbHealthPingTimer && process.env.DATABASE_URL) {
    const pingDelay = Math.min(ttl, 120_000);
    dbHealthPingTimer = setTimeout(async () => {
      dbHealthPingTimer = null;
      let pingTimer: NodeJS.Timeout | null = null;
      try {
        await Promise.race([
          rawPrisma.$queryRaw`SELECT 1`,
          new Promise((_, reject) => {
            pingTimer = setTimeout(() => {
              const err = new Error('DB_HEALTH_PING_TIMEOUT');
              (err as { code?: string }).code = 'DB_TIMEOUT';
              reject(err);
            }, 3000);
          }),
        ]);
        log.info('Database recovered. Resetting circuit breaker.');
        resetDbCircuitBreaker();
      } catch {
        if (isDbCircuitBroken()) {
          tripDbCircuitBreaker();
        }
      } finally {
        if (pingTimer) clearTimeout(pingTimer);
      }
    }, pingDelay);
    if (dbHealthPingTimer && typeof dbHealthPingTimer.unref === 'function') {
      dbHealthPingTimer.unref();
    }
  }
}

export function resetDbCircuitBreaker(): void {
  dbOfflineUntil = 0;
  if (dbHealthPingTimer) {
    clearTimeout(dbHealthPingTimer);
    dbHealthPingTimer = null;
  }
}

const DB_CONNECTIVITY_ERROR_CODES = new Set([
  'DB_TIMEOUT',
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ECONNRESET',
  'ENOTFOUND',
  'CIRCUIT_BREAKER_ACTIVE',
]);

const DB_CONNECTIVITY_ERROR_NAMES = new Set([
  'PrismaClientInitializationError',
  'PrismaClientRustPanicError',
]);

/**
 * Distinguishes true infrastructure/connectivity failures from application-level errors
 * (e.g. P2025 record not found, P2002 unique constraint, validation errors).
 */
export function isDatabaseConnectivityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; name?: unknown; message?: unknown };
  if (typeof record.code === 'string' && DB_CONNECTIVITY_ERROR_CODES.has(record.code)) {
    return true;
  }
  if (typeof record.name === 'string' && DB_CONNECTIVITY_ERROR_NAMES.has(record.name)) {
    return true;
  }
  if (typeof record.message === 'string') {
    const msg = record.message.toLowerCase();
    if (
      /can't reach database server|connection refused|connection reset|connection closed|timed out|db_timeout|too many connections|server has closed the connection|socket hang up/.test(
        msg
      )
    ) {
      return true;
    }
  }
  return false;
}

function createPrismaCircuitBreakerProxy(rawClient: PrismaClient): PrismaClient {
  return new Proxy(rawClient, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol' || prop.startsWith('_') || prop.startsWith('$')) {
        return Reflect.get(target, prop, receiver);
      }
      const modelObj = Reflect.get(target, prop, receiver);
      if (typeof modelObj !== 'object' || modelObj === null) {
        return modelObj;
      }
      return new Proxy(modelObj, {
        get(mTarget, action, mReceiver) {
          const fn = Reflect.get(mTarget, action, mReceiver);
          if (typeof fn !== 'function') {
            return fn;
          }
          return (...args: unknown[]) => {
            if (isDbCircuitBroken()) {
              const err = new Error('Database circuit breaker is active (PostgreSQL unreachable)');
              (err as { code?: string }).code = 'CIRCUIT_BREAKER_ACTIVE';
              return Promise.reject(err);
            }
            const timeoutMs = getDbQueryTimeoutMs();
            let timer: NodeJS.Timeout | null = null;
            return Promise.race([
              fn.apply(mTarget, args),
              new Promise((_, reject) => {
                timer = setTimeout(() => {
                  tripDbCircuitBreaker();
                  log.warn(
                    `Prisma query timed out after ${timeoutMs}ms. Tripping circuit breaker for ${getDbCircuitBreakerTtl()}ms.`,
                    { model: String(prop), action: String(action) }
                  );
                  const timeoutErr = new Error(
                    `DB_TIMEOUT: Prisma query exceeded ${timeoutMs}ms limit`
                  );
                  (timeoutErr as { code?: string }).code = 'DB_TIMEOUT';
                  reject(timeoutErr);
                }, timeoutMs);
              }),
            ])
              .catch((err: unknown) => {
                if (isDatabaseConnectivityError(err) && (err as { code?: string }).code !== 'DB_TIMEOUT') {
                  tripDbCircuitBreaker();
                  log.warn(
                    `Prisma connectivity failure. Tripping circuit breaker for ${getDbCircuitBreakerTtl()}ms.`,
                    { model: String(prop), action: String(action) },
                    err
                  );
                }
                throw err;
              })
              .finally(() => {
                if (timer) clearTimeout(timer);
              });
          };
        },
      });
    },
  });
}

function createAdminTimeoutProxy(rawClient: PrismaClient, timeoutMs = 10_000): PrismaClient {
  return new Proxy(rawClient, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol' || prop.startsWith('_') || prop.startsWith('$')) {
        return Reflect.get(target, prop, receiver);
      }
      const modelObj = Reflect.get(target, prop, receiver);
      if (typeof modelObj !== 'object' || modelObj === null) {
        return modelObj;
      }
      return new Proxy(modelObj, {
        get(mTarget, action, mReceiver) {
          const fn = Reflect.get(mTarget, action, mReceiver);
          if (typeof fn !== 'function') {
            return fn;
          }
          return (...args: unknown[]) => {
            let timer: NodeJS.Timeout | null = null;
            return Promise.race([
              fn.apply(mTarget, args),
              new Promise((_, reject) => {
                timer = setTimeout(() => {
                  const timeoutErr = new Error(
                    `DB_TIMEOUT: Admin Prisma query exceeded ${timeoutMs}ms limit`
                  );
                  (timeoutErr as { code?: string }).code = 'DB_TIMEOUT';
                  reject(timeoutErr);
                }, timeoutMs);
              }),
            ]).finally(() => {
              if (timer) clearTimeout(timer);
            });
          };
        },
      });
    },
  });
}

const globalForPrisma = global as unknown as { prisma: PrismaClient };
export const rawPrisma = globalForPrisma.prisma || new PrismaClient();
export const prisma = createPrismaCircuitBreakerProxy(rawPrisma);
export const adminPrisma = createAdminTimeoutProxy(rawPrisma);
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = rawPrisma;

export const VALID_APP_ROLES = ['user', 'developer', 'admin'] as const;
export type AppRole = (typeof VALID_APP_ROLES)[number];

export function isValidAppRole(role: unknown): role is AppRole {
  return typeof role === 'string' && (VALID_APP_ROLES as readonly string[]).includes(role);
}

export function normalizeAppRole(role: unknown): AppRole {
  return isValidAppRole(role) ? role : 'user';
}

export interface UserRecord {
  id: string;
  email: string;
  name?: string | null;
  plan: string;
  role?: string | null; // RBAC: 'user' | 'developer' | 'admin'
  trialQuestionsUsed?: number;
  stripeCustomerId?: string | null;
  resumeContext?: string | null;
  candidateProfile?: Prisma.JsonValue;
  passwordHash?: string | null;
  emailVerified?: boolean;
  marketingOptOut?: boolean;
  cancelAtPeriodEnd?: boolean;
  isBanned?: boolean;
  lastActiveAt?: Date | null;
  createdAt: Date;
}
export type DbUser = UserRecord;

export type DeviceType = 'web' | 'desktop' | 'phone';

export interface SessionRecord {
  token: string;
  userId: string;
  deviceType?: string;
  createdAt: Date;
  expiresAt: Date;
}
export type DbSession = SessionRecord;

export interface HistoryRecord {
  id: string;
  userId: string;
  title: string;
  timestamp: number;
  durationSec: number;
  questionsCount: number;
  items: Prisma.JsonValue;
  isPublic?: boolean;
  publicSlug?: string | null;
}
export type DbSavedSession = HistoryRecord;
type PublicScorecardEntry = DbSavedSession & { scorecardData?: unknown };

export interface PaymentRecord {
  id: string;
  userId: string;
  email: string;
  plan: string;
  amountCents: number;
  currency?: string;
  provider?: string;
  providerEventId?: string | null;
  invoiceId?: string | null;
  paymentIntentId?: string | null;
  chargeId?: string | null;
  billingCycle?: string | null;
  planExpiresAt?: Date | null;
  timestamp: number;
  status: string;
}
export type DbPayment = PaymentRecord;

// In-memory fallback store for offline/local development without DATABASE_URL
const g = globalThis as unknown as {
  memUsersByEmail?: Map<string, DbUser>;
  memUsersById?: Map<string, DbUser>;
  memSessions?: Map<string, DbSession>;
  memHistory?: Map<string, DbSavedSession[]>;
  memHistoryById?: Map<string, DbSavedSession>;
  memPublicScorecards?: Map<string, DbSavedSession>;
  memPayments?: Map<string, DbPayment>;
};

/**
 * In-memory stores are a dev/test convenience only. In production, when DATABASE_URL is missing
 * (and ALLOW_MEMORY_DB !== 'true') any access throws a critical EnvConfigError so user data is
 * never silently kept in container memory. When DATABASE_URL is set the maps stay accessible
 * (read-only in practice: writes only happen on the DB-failure fallback paths, which are guarded
 * separately by failDbInProduction()).
 */
function guardMemoryMap<K, V>(name: string, map: Map<K, V>): Map<K, V> {
  return new Proxy(map, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        if (!isMemoryDbAllowed()) assertMemoryDbAllowed(name);
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

function assertProdDbReady(context: string): void {
  if (!isMemoryDbAllowed()) {
    if (!process.env.DATABASE_URL) {
      assertMemoryDbAllowed(context);
    }
    if (isDbCircuitBroken()) {
      throw new EnvConfigError('[serverDb] Database is temporarily unavailable (circuit breaker active)');
    }
  }
}

const PUBLIC_SCORECARD_TTL_SEC = 30 * 86_400; // 30 days
const PUBLIC_SCORECARD_TTL_MS = PUBLIC_SCORECARD_TTL_SEC * 1000;
const REDIS_PUBLIC_SCORECARD_PREFIX = 'ghostboard:scorecard:public:';

async function persistPublicScorecardToRedis(
  slug: string,
  session: DbSavedSession
): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.set(
      `${REDIS_PUBLIC_SCORECARD_PREFIX}${slug}`,
      JSON.stringify(session),
      { ex: PUBLIC_SCORECARD_TTL_SEC }
    );
  } catch {
    // Best-effort cross-instance mirror
  }
}

async function deletePublicScorecardFromRedis(slug: string): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.del(`${REDIS_PUBLIC_SCORECARD_PREFIX}${slug}`);
  } catch {
    // Best-effort cross-instance cleanup
  }
}

async function readPublicScorecardFromRedis(
  slug: string
): Promise<DbSavedSession | null> {
  const redis = getOperationalRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get<DbSavedSession | string>(
      `${REDIS_PUBLIC_SCORECARD_PREFIX}${slug}`
    );
    if (!raw) return null;
    const parsed =
      typeof raw === 'string' ? (JSON.parse(raw) as DbSavedSession) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const normalized: DbSavedSession = {
      ...parsed,
      timestamp: Number(parsed.timestamp),
    };
    publicScorecardsCache.setSilent(slug, normalized);
    return normalized;
  } catch {
    return null;
  }
}

const memUsersByEmail = guardMemoryMap('memUsersByEmail', g.memUsersByEmail || (g.memUsersByEmail = new Map<string, DbUser>()));
const memUsersById = guardMemoryMap('memUsersById', g.memUsersById || (g.memUsersById = new Map<string, DbUser>()));
const memSessions = guardMemoryMap('memSessions', g.memSessions || (g.memSessions = new Map<string, DbSession>()));
const memHistory = guardMemoryMap('memHistory', g.memHistory || (g.memHistory = new Map<string, DbSavedSession[]>()));
const memHistoryById = guardMemoryMap('memHistoryById', g.memHistoryById || (g.memHistoryById = new Map<string, DbSavedSession>()));
const publicScorecardsCache = getOrCreateGlobalBoundedCache<string, DbSavedSession>(
  'memPublicScorecards',
  {
    maxEntries: 1_000,
    ttlMs: PUBLIC_SCORECARD_TTL_MS,
    onSet: (slug, val) => {
      void persistPublicScorecardToRedis(slug, val);
    },
    onDelete: (slug) => {
      void deletePublicScorecardFromRedis(slug);
    },
  }
);
const memPublicScorecards = guardMemoryMap('memPublicScorecards', publicScorecardsCache);

export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export async function setUserPassword(userId: string, password: string): Promise<void> {
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('setUserPassword');
  }
  const passwordHash = await hashPassword(password);
  invalidateSessionUserCache(undefined, userId);
  await invalidateUserAcrossInstances(userId);
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
      const cached = getCachedUserById(userId);
      if (cached) {
        cached.passwordHash = passwordHash;
        setCachedUser(cached, true);
      }
      return;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return;
      // Fallback
    }
  }
  assertProdDbReady('setUserPassword');
  const memUser = memUsersById.get(userId);
  if (memUser) {
    memUser.passwordHash = passwordHash;
    setCachedUser(memUser as CachedUser, true);
  }
  const cached = getCachedUserById(userId);
  if (cached) {
    cached.passwordHash = passwordHash;
    setCachedUser(cached, true);
  }
}

export async function getUserByEmail(email: string): Promise<DbUser | null> {
  const normalized = email.trim().toLowerCase();
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  const cached = getCachedUserByEmail(normalized);
  if (cached) return cached as DbUser;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const user = await prisma.user.findUnique({ where: { email: normalized } });
      if (user) setCachedUser(user as CachedUser);
      return user;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return null;
      // Fallback to in-memory store if DB is unreachable
    }
  }
  assertProdDbReady('getUserByEmail');
  const mem = memUsersByEmail.get(normalized) || null;
  if (mem) setCachedUser(mem as CachedUser);
  return mem;
}

export async function getUserById(id: string): Promise<DbUser | null> {
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  const cached = getCachedUserById(id);
  if (cached) return cached as DbUser;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (user) setCachedUser(user as CachedUser);
      return user;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return null;
      // Fallback to in-memory store
    }
  }
  assertProdDbReady('getUserById');
  const mem = memUsersById.get(id) || null;
  if (mem) setCachedUser(mem as CachedUser);
  return mem;
}

export async function createUser(
  email: string,
  name?: string,
  plan: string = 'free',
  _role?: string,
  options?: { emailVerified?: boolean }
): Promise<DbUser> {
  const normalized = email.trim().toLowerCase();
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('createUser');
  }
  // Security: public registration / OAuth callers can never self-assign elevated RBAC roles.
  // Elevated roles ('developer' | 'admin') must be assigned via updateUserRole() from admin endpoints.
  const initialRole: AppRole = 'user';
  const emailVerified = options?.emailVerified === true;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const existing = await prisma.user.findUnique({ where: { email: normalized } });
      if (existing) {
        setCachedUser(existing as CachedUser);
        return existing;
      }
      const created = await prisma.user.create({
        data: {
          email: normalized,
          name: name || normalized.split('@')[0],
          plan,
          role: initialRole,
          emailVerified,
        },
      });
      setCachedUser(created as CachedUser, true);
      return created;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback to in-memory
    }
  }

  assertProdDbReady('createUser');

  const existingCached = getCachedUserByEmail(normalized);
  if (existingCached) {
    return existingCached as DbUser;
  }

  const existingMem = memUsersByEmail.get(normalized);
  if (existingMem) {
    setCachedUser(existingMem as CachedUser, true);
    return existingMem;
  }

  const newUser: DbUser = {
    id: `usr_${crypto.randomBytes(12).toString('hex')}`,
    email: normalized,
    name: name || normalized.split('@')[0],
    plan,
    role: initialRole,
    emailVerified,
    marketingOptOut: false,
    cancelAtPeriodEnd: false,
    createdAt: new Date(),
  };
  memUsersByEmail.set(normalized, newUser);
  memUsersById.set(newUser.id, newUser);
  setCachedUser(newUser as CachedUser, true);
  return newUser;
}

export class UserAlreadyExistsError extends Error {
  constructor(email: string) {
    super(`User already exists: ${email}`);
    this.name = 'UserAlreadyExistsError';
  }
}

/**
 * Atomically creates a user with passwordHash (and optional sanitized candidateProfile)
 * in a single transaction so partial passwordless rows are never orphaned.
 */
export async function createUserWithPassword(input: {
  email: string;
  password: string;
  name?: string;
  plan?: string;
  candidateProfile?: Record<string, unknown>;
  emailVerified?: boolean;
}): Promise<DbUser> {
  const normalized = input.email.trim().toLowerCase();
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('createUserWithPassword');
  }

  const passwordHash = await hashPassword(input.password);
  const cleanProfile = input.candidateProfile
    ? sanitizeCandidateProfileInput(input.candidateProfile)
    : undefined;
  const hasProfile = cleanProfile && Object.keys(cleanProfile).length > 0;
  const plan = input.plan || 'free';
  const emailVerified = input.emailVerified === true;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const created = await rawPrisma.$transaction(async (tx) => {
        const existing = await tx.user.findUnique({ where: { email: normalized } });
        if (existing) {
          throw new UserAlreadyExistsError(normalized);
        }
        return tx.user.create({
          data: {
            email: normalized,
            name: input.name || normalized.split('@')[0],
            plan,
            role: 'user',
            passwordHash,
            emailVerified,
            ...(hasProfile ? { candidateProfile: cleanProfile as Prisma.InputJsonValue } : {}),
          },
        });
      });
      setCachedUser(created as CachedUser, true);
      return created;
    } catch (dbErr) {
      if (dbErr instanceof UserAlreadyExistsError) throw dbErr;
      if (
        dbErr &&
        typeof dbErr === 'object' &&
        (dbErr as { code?: string }).code === 'P2002'
      ) {
        throw new UserAlreadyExistsError(normalized);
      }
      if (isDatabaseConnectivityError(dbErr)) {
        tripDbCircuitBreaker();
      }
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) throw dbErr;
    }
  }

  assertProdDbReady('createUserWithPassword');
  const existingMem = memUsersByEmail.get(normalized) || getCachedUserByEmail(normalized);
  if (existingMem) {
    throw new UserAlreadyExistsError(normalized);
  }

  const newUser: DbUser = {
    id: `usr_${crypto.randomBytes(12).toString('hex')}`,
    email: normalized,
    name: input.name || normalized.split('@')[0],
    plan,
    role: 'user',
    passwordHash,
    emailVerified,
    marketingOptOut: false,
    cancelAtPeriodEnd: false,
    ...(hasProfile ? { candidateProfile: cleanProfile as Prisma.JsonValue } : {}),
    createdAt: new Date(),
  };
  memUsersByEmail.set(normalized, newUser);
  memUsersById.set(newUser.id, newUser);
  setCachedUser(newUser as CachedUser, true);
  return newUser;
}

export async function findOrCreateUser(
  email: string,
  name?: string,
  role?: string
): Promise<DbUser> {
  const existing = await getUserByEmail(email);
  if (existing) {
    return existing;
  }
  return createUser(email, name, 'free', role);
}

interface CachedSessionUser {
  user: DbUser | null;
  expiresAt: number;
  cachedAt: number;
  sessionExpiresAt: number;
  invCheckedAt: number;
}
const SESSION_CACHE_TTL_MS = 60 * 1000; // 60s L1 in-memory TTL cache for sub-1ms session resolution
const SESSION_INVALIDATION_TTL_SEC = 90; // >= SESSION_CACHE_TTL_MS to cover slow clock skew
const SESSION_INV_RECHECK_MS = 1000; // Bound cross-instance split-brain to <=1s without Redis spam
const MAX_SESSION_CACHE_ENTRIES = 5000;
const REDIS_USER_INV_PREFIX = 'ghostboard:auth:inv:u:';
const REDIS_TOKEN_INV_PREFIX = 'ghostboard:auth:inv:t:';
const sessionTokensByUserId = new Map<string, Set<string>>();
const localUserInvalidatedAt = new BoundedCache<string, number>({
  maxEntries: 5000,
  ttlMs: SESSION_INVALIDATION_TTL_SEC * 1000,
});
const sessionUserCache = new BoundedCache<string, CachedSessionUser>({
  maxEntries: MAX_SESSION_CACHE_ENTRIES,
  ttlMs: SESSION_CACHE_TTL_MS,
  onSet: (token, entry) => {
    const uid = entry.user?.id;
    if (!uid) return;
    let tokens = sessionTokensByUserId.get(uid);
    if (!tokens) {
      while (sessionTokensByUserId.size >= MAX_SESSION_CACHE_ENTRIES) {
        const oldestUid = sessionTokensByUserId.keys().next().value;
        if (!oldestUid) break;
        const oldTokens = sessionTokensByUserId.get(oldestUid);
        if (oldTokens) {
          for (const oldToken of oldTokens) {
            sessionUserCache.deleteSilent(oldToken);
          }
        }
        sessionTokensByUserId.delete(oldestUid);
      }
      tokens = new Set<string>();
      sessionTokensByUserId.set(uid, tokens);
    } else {
      // Refresh LRU order and prune expired/evicted tokens if a single user accumulates many entries
      sessionTokensByUserId.delete(uid);
      sessionTokensByUserId.set(uid, tokens);
      if (tokens.size >= 32) {
        for (const t of tokens) {
          if (t !== token && !sessionUserCache.peek(t)) {
            tokens.delete(t);
          }
        }
      }
    }
    tokens.add(token);
  },
});
let sessionCacheHits = 0;
let sessionCacheMisses = 0;

function syncTrialCountInSessionCache(userId: string, trialCount: number): void {
  const tokens = sessionTokensByUserId.get(userId);
  if (!tokens) return;
  const syncedObjects = new Set<object>();
  for (const t of tokens) {
    const entry = sessionUserCache.peek(t);
    if (!entry) {
      tokens.delete(t);
      continue;
    }
    if (entry.user && entry.user.id === userId && !syncedObjects.has(entry.user)) {
      entry.user.trialQuestionsUsed = trialCount;
      syncedObjects.add(entry.user);
    }
  }
  if (tokens.size === 0) {
    sessionTokensByUserId.delete(userId);
  }
}

const USER_SESSIONS_CACHE_TTL_MS = 30_000;
const userHistoryCacheKeys = new Map<string, Set<string>>();
const userInterviewSessionsCache = new BoundedCache<string, DbSavedSession[]>({
  maxEntries: 1000,
  ttlMs: USER_SESSIONS_CACHE_TTL_MS,
});

export function invalidateUserInterviewSessionsCache(userId?: string): void {
  if (!userId) {
    userInterviewSessionsCache.clear();
    userHistoryCacheKeys.clear();
    return;
  }
  const keys = userHistoryCacheKeys.get(userId);
  if (keys) {
    for (const k of keys) {
      userInterviewSessionsCache.deleteSilent(k);
    }
    userHistoryCacheKeys.delete(userId);
  }
}

function tokenInvalidationKey(token: string): string {
  const hash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
  return `${REDIS_TOKEN_INV_PREFIX}${hash}`;
}

export async function invalidateUserAcrossInstances(userId: string): Promise<void> {
  if (!userId) return;
  const now = Date.now();
  localUserInvalidatedAt.set(userId, now);
  invalidateSessionUserCache(undefined, userId);
  removeCachedUser(userId);
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.set(`${REDIS_USER_INV_PREFIX}${userId}`, String(now), {
      ex: SESSION_INVALIDATION_TTL_SEC,
    });
  } catch {
    // Best-effort cross-instance invalidation
  }
}

export async function invalidateTokenAcrossInstances(token: string): Promise<void> {
  if (!token) return;
  invalidateSessionUserCache(token);
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.set(tokenInvalidationKey(token), String(Date.now()), {
      ex: SESSION_INVALIDATION_TTL_SEC,
    });
  } catch {
    // Best-effort cross-instance invalidation
  }
}

async function isCachedSessionInvalidatedRemotely(
  token: string,
  userId: string,
  cachedAt: number
): Promise<boolean> {
  const localTs = localUserInvalidatedAt.get(userId);
  if (localTs && localTs >= cachedAt) {
    return true;
  }
  const redis = getOperationalRedis();
  if (!redis) return false;
  try {
    const checkPromise = redis.mget<(string | number | null)[]>(
      `${REDIS_USER_INV_PREFIX}${userId}`,
      tokenInvalidationKey(token)
    );
    let timer: NodeJS.Timeout | null = null;
    const vals = await Promise.race([
      checkPromise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 500);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    if (!vals) return false;
    const [userInvRaw, tokenInvRaw] = vals;
    if (tokenInvRaw !== null && tokenInvRaw !== undefined) {
      return true;
    }
    if (userInvRaw !== null && userInvRaw !== undefined) {
      const ts = Number(userInvRaw);
      if (Number.isFinite(ts) && ts >= cachedAt) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function invalidateSessionUserCache(token?: string, userId?: string): void {
  if (token) {
    const existing = sessionUserCache.peek(token);
    sessionUserCache.delete(token);
    const uid = existing?.user?.id;
    if (uid) {
      const tokens = sessionTokensByUserId.get(uid);
      if (tokens) {
        tokens.delete(token);
        if (tokens.size === 0) sessionTokensByUserId.delete(uid);
      }
    }
  } else if (userId) {
    const tokens = sessionTokensByUserId.get(userId);
    if (tokens) {
      for (const t of tokens) {
        sessionUserCache.delete(t);
      }
      sessionTokensByUserId.delete(userId);
    }
  } else {
    sessionUserCache.clear();
    sessionTokensByUserId.clear();
  }
}

export function getSessionCacheStats() {
  const total = sessionCacheHits + sessionCacheMisses;
  return {
    entries: sessionUserCache.size,
    hits: sessionCacheHits,
    misses: sessionCacheMisses,
    hitRate: total > 0 ? Math.round((sessionCacheHits / total) * 1000) / 10 : 0,
    ttlMs: SESSION_CACHE_TTL_MS,
  };
}

export function flushAllServerCaches(): {
  clearedSessionEntries: number;
} {
  const clearedSessionEntries = sessionUserCache.size;
  sessionUserCache.clear();
  sessionTokensByUserId.clear();
  localUserInvalidatedAt.clear();
  invalidateUserInterviewSessionsCache();
  sessionCacheHits = 0;
  sessionCacheMisses = 0;
  clearUserCache();
  return { clearedSessionEntries };
}

export async function updateUserPlan(
  userId: string,
  plan: string,
  options?: {
    planExpiresAt?: Date | null;
    cancelAtPeriodEnd?: boolean;
    provider?: string;
    billingCycle?: string | null;
    lastEventId?: string | null;
    subscriptionId?: string | null;
  }
): Promise<void> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('updateUserPlan');
  }
  await invalidateUserAcrossInstances(userId);
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const updated = await rawPrisma.$transaction(async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: userId },
          select: { candidateProfile: true, cancelAtPeriodEnd: true },
        });
        let nextProfile: Prisma.InputJsonValue | undefined;
        if (options !== undefined) {
          const baseProfile =
            current?.candidateProfile &&
            typeof current.candidateProfile === 'object' &&
            !Array.isArray(current.candidateProfile)
              ? { ...(current.candidateProfile as Record<string, unknown>) }
              : {};
          const prevBilling =
            baseProfile._billing &&
            typeof baseProfile._billing === 'object' &&
            !Array.isArray(baseProfile._billing)
              ? { ...(baseProfile._billing as Record<string, unknown>) }
              : {};
          if (options.planExpiresAt !== undefined) {
            prevBilling.planExpiresAt = options.planExpiresAt ? options.planExpiresAt.toISOString() : null;
          }
          if (options.provider !== undefined) {
            prevBilling.provider = options.provider;
          }
          if (options.billingCycle !== undefined) {
            prevBilling.billingCycle = options.billingCycle;
          }
          if (options.lastEventId !== undefined) {
            prevBilling.lastEventId = options.lastEventId;
          }
          if (options.subscriptionId !== undefined) {
            prevBilling.subscriptionId = options.subscriptionId;
          }
          if (options.cancelAtPeriodEnd !== undefined) {
            prevBilling.cancelAtPeriodEnd = options.cancelAtPeriodEnd;
          }
          baseProfile._billing = prevBilling;
          nextProfile = baseProfile as Prisma.InputJsonValue;
        }
        return tx.user.update({
          where: { id: userId },
          data: {
            plan,
            ...(options?.cancelAtPeriodEnd !== undefined
              ? { cancelAtPeriodEnd: options.cancelAtPeriodEnd }
              : {}),
            ...(nextProfile !== undefined ? { candidateProfile: nextProfile } : {}),
          },
        });
      });
      setCachedUser(updated as CachedUser);
      return;
    } catch (dbErr) {
      if (isDatabaseConnectivityError(dbErr)) {
        tripDbCircuitBreaker();
      }
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return;
      // Fallback
    }
  }

  assertProdDbReady('updateUserPlan');

  const memUser = memUsersById.get(userId);
  if (memUser) {
    memUser.plan = plan;
    if (options?.cancelAtPeriodEnd !== undefined) {
      memUser.cancelAtPeriodEnd = options.cancelAtPeriodEnd;
    }
    if (options !== undefined) {
      const baseProfile =
        memUser.candidateProfile &&
        typeof memUser.candidateProfile === 'object' &&
        !Array.isArray(memUser.candidateProfile)
          ? { ...(memUser.candidateProfile as Record<string, unknown>) }
          : {};
      const prevBilling =
        baseProfile._billing &&
        typeof baseProfile._billing === 'object' &&
        !Array.isArray(baseProfile._billing)
          ? { ...(baseProfile._billing as Record<string, unknown>) }
          : {};
      if (options.planExpiresAt !== undefined) {
        prevBilling.planExpiresAt = options.planExpiresAt ? options.planExpiresAt.toISOString() : null;
      }
      if (options.provider !== undefined) prevBilling.provider = options.provider;
      if (options.billingCycle !== undefined) prevBilling.billingCycle = options.billingCycle;
      if (options.lastEventId !== undefined) prevBilling.lastEventId = options.lastEventId;
      if (options.subscriptionId !== undefined) prevBilling.subscriptionId = options.subscriptionId;
      if (options.cancelAtPeriodEnd !== undefined) prevBilling.cancelAtPeriodEnd = options.cancelAtPeriodEnd;
      baseProfile._billing = prevBilling;
      memUser.candidateProfile = baseProfile as Prisma.JsonValue;
    }
    setCachedUser(memUser as CachedUser);
  }
}

export async function updateUserRole(userId: string, role: AppRole): Promise<DbUser | null> {
  if (!isValidAppRole(role)) {
    throw new Error(`Invalid RBAC role: ${String(role)}`);
  }
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('updateUserRole');
  }
  await invalidateUserAcrossInstances(userId);

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { role },
      });
      if (isMemoryDbAllowed()) {
        const memUser = memUsersById.get(userId);
        if (memUser) memUser.role = updated.role;
      }
      setCachedUser(updated as CachedUser);
      return updated;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return null;
      // Fallback
    }
  }

  assertProdDbReady('updateUserRole');

  const memUser = memUsersById.get(userId);
  if (memUser) {
    memUser.role = role;
    setCachedUser(memUser as CachedUser);
    return memUser;
  }
  return null;
}

export async function updateUser(
  userId: string,
  data: {
    plan?: string;
    name?: string;
    role?: string;
    isBanned?: boolean;
    emailVerified?: boolean;
    marketingOptOut?: boolean;
    cancelAtPeriodEnd?: boolean;
    stripeCustomerId?: string | null;
    lastActiveAt?: Date | null;
    trialQuestionsUsed?: number;
  }
): Promise<DbUser | null> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('updateUser');
  }
  await invalidateUserAcrossInstances(userId);

  const sanitizedData: {
    plan?: string;
    name?: string;
    role?: AppRole;
    isBanned?: boolean;
    emailVerified?: boolean;
    marketingOptOut?: boolean;
    cancelAtPeriodEnd?: boolean;
    stripeCustomerId?: string | null;
    lastActiveAt?: Date | null;
    trialQuestionsUsed?: number;
  } = {
    ...(data.plan !== undefined ? { plan: data.plan } : {}),
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.role !== undefined && isValidAppRole(data.role) ? { role: data.role } : {}),
    ...(data.isBanned !== undefined ? { isBanned: data.isBanned } : {}),
    ...(data.emailVerified !== undefined ? { emailVerified: data.emailVerified } : {}),
    ...(data.marketingOptOut !== undefined ? { marketingOptOut: data.marketingOptOut } : {}),
    ...(data.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: data.cancelAtPeriodEnd } : {}),
    ...(data.stripeCustomerId !== undefined ? { stripeCustomerId: data.stripeCustomerId } : {}),
    ...(data.lastActiveAt !== undefined ? { lastActiveAt: data.lastActiveAt } : {}),
    ...(data.trialQuestionsUsed !== undefined ? { trialQuestionsUsed: data.trialQuestionsUsed } : {}),
  };

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: sanitizedData,
      });
      if (isMemoryDbAllowed()) {
        const memUser = memUsersById.get(userId);
        if (memUser) {
          if (sanitizedData.plan !== undefined) memUser.plan = updated.plan;
          if (sanitizedData.name !== undefined) memUser.name = updated.name;
          if (sanitizedData.role !== undefined) memUser.role = updated.role;
          if (sanitizedData.isBanned !== undefined) memUser.isBanned = updated.isBanned;
          if (sanitizedData.emailVerified !== undefined) memUser.emailVerified = updated.emailVerified;
          if (sanitizedData.marketingOptOut !== undefined) memUser.marketingOptOut = updated.marketingOptOut;
          if (sanitizedData.cancelAtPeriodEnd !== undefined) memUser.cancelAtPeriodEnd = updated.cancelAtPeriodEnd;
          if (sanitizedData.stripeCustomerId !== undefined) memUser.stripeCustomerId = updated.stripeCustomerId;
          if (sanitizedData.lastActiveAt !== undefined) memUser.lastActiveAt = updated.lastActiveAt;
          if (sanitizedData.trialQuestionsUsed !== undefined) memUser.trialQuestionsUsed = updated.trialQuestionsUsed;
        }
      }
      setCachedUser(updated as CachedUser);
      return updated;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return null;
      // Fallback
    }
  }

  assertProdDbReady('updateUser');

  const memUser = memUsersById.get(userId);
  if (memUser) {
    if (sanitizedData.plan !== undefined) memUser.plan = sanitizedData.plan;
    if (sanitizedData.name !== undefined) memUser.name = sanitizedData.name;
    if (sanitizedData.role !== undefined) memUser.role = sanitizedData.role;
    if (sanitizedData.isBanned !== undefined) memUser.isBanned = sanitizedData.isBanned;
    if (sanitizedData.emailVerified !== undefined) memUser.emailVerified = sanitizedData.emailVerified;
    if (sanitizedData.marketingOptOut !== undefined) memUser.marketingOptOut = sanitizedData.marketingOptOut;
    if (sanitizedData.cancelAtPeriodEnd !== undefined) memUser.cancelAtPeriodEnd = sanitizedData.cancelAtPeriodEnd;
    if (sanitizedData.stripeCustomerId !== undefined) memUser.stripeCustomerId = sanitizedData.stripeCustomerId;
    if (sanitizedData.lastActiveAt !== undefined) memUser.lastActiveAt = sanitizedData.lastActiveAt;
    if (sanitizedData.trialQuestionsUsed !== undefined) memUser.trialQuestionsUsed = sanitizedData.trialQuestionsUsed;
    setCachedUser(memUser as CachedUser);
    return memUser;
  }
  return null;
}

// Bounded throttle map to prevent write storms on PostgreSQL
const ACTIVITY_THROTTLE_MS = 15 * 60 * 1000; // 15 minutes
const userActivityThrottle = new BoundedCache<string, number>({
  maxEntries: 10_000,
  ttlMs: ACTIVITY_THROTTLE_MS,
});

export async function recordUserActivity(userId: string): Promise<void> {
  if (!userId) return;
  const now = Date.now();
  const lastRecorded = userActivityThrottle.get(userId);
  if (lastRecorded && now - lastRecorded < ACTIVITY_THROTTLE_MS) {
    return; // Throttled
  }

  userActivityThrottle.set(userId, now);
  const nowDate = new Date();

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { lastActiveAt: nowDate },
      });
      return;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return;
      // Fallback
    }
  }

  assertProdDbReady('recordUserActivity');

  const memUser = memUsersById.get(userId);
  if (memUser) {
    memUser.lastActiveAt = nowDate;
  }
}

export async function banUser(userId: string, isBanned: boolean = true): Promise<boolean> {
  const updated = await updateUser(userId, { isBanned });
  if (isBanned) {
    // Invalidate user sessions when banned
    await resetUserSessions(userId);
  }
  return !!updated;
}

export async function resetUserSessions(userId: string): Promise<number> {
  await invalidateUserAcrossInstances(userId);
  let count = 0;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const res = await prisma.session.deleteMany({ where: { userId } });
      count = res.count;
      if (!isMemoryDbAllowed()) return count;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return count;
    }
  }
  assertProdDbReady('resetUserSessions');
  for (const [token, session] of memSessions.entries()) {
    if (session.userId === userId) {
      memSessions.delete(token);
      count++;
    }
  }
  if (isMemoryDbAllowed() && count > 0) {
    scheduleSessionsDiskFlush(memSessions);
  }
  return count;
}


export async function deleteUser(userId: string): Promise<boolean> {
  await invalidateUserAcrossInstances(userId);
  invalidateUserInterviewSessionsCache(userId);
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const publicEntries = await prisma.history
        .findMany({
          where: { userId, publicSlug: { not: null } },
          select: { publicSlug: true },
        })
        .catch(() => [] as Array<{ publicSlug: string | null }>);

      await rawPrisma.$transaction(async (tx) => {
        await tx.payment.deleteMany({ where: { userId } });
        await tx.history.deleteMany({ where: { userId } });
        await tx.session.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
      });

      const slugsToPurge = new Set<string>();
      for (const row of publicEntries) {
        if (row.publicSlug) slugsToPurge.add(row.publicSlug);
      }
      for (const [slug, cached] of publicScorecardsCache.entries()) {
        if (cached.userId === userId) slugsToPurge.add(slug);
      }
      for (const slug of slugsToPurge) {
        publicScorecardsCache.deleteSilent(slug);
        await deletePublicScorecardFromRedis(slug);
      }
      return true;
    } catch (dbErr) {
      if (isDatabaseConnectivityError(dbErr)) {
        tripDbCircuitBreaker();
      }
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return false;
      // Fallback
    }
  }

  assertProdDbReady('deleteUser');

  const user = memUsersById.get(userId);
  if (user) {
    memUsersByEmail.delete(user.email);
    memUsersById.delete(userId);
    memHistory.delete(userId);
    for (const [token, session] of memSessions.entries()) {
      if (session.userId === userId) {
        memSessions.delete(token);
      }
    }
    for (const [histId, entry] of memHistoryById.entries()) {
      if (entry.userId === userId) {
        memHistoryById.delete(histId);
        if (entry.publicSlug) {
          memPublicScorecards.delete(entry.publicSlug);
        }
      }
    }
    return true;
  }
  return false;
}


export async function createSession(
  userId: string,
  deviceType: DeviceType = 'web',
  ttlMs: number = 30 * 24 * 60 * 60 * 1000
): Promise<DbSession> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('createSession');
  }
  const token = generateToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      return await prisma.session.create({
        data: {
          token,
          userId,
          deviceType,
          createdAt: now,
          expiresAt,
        },
      });
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback
    }
  }

  assertProdDbReady('createSession');

  const session: DbSession = {
    token,
    userId,
    deviceType,
    createdAt: now,
    expiresAt,
  };
  memSessions.set(token, session);
  if (isMemoryDbAllowed()) {
    scheduleSessionsDiskFlush(memSessions);
  }
  return session;
}

export interface PublicSessionInfo {
  id: string; // short, non-secret identifier (hash prefix of token)
  publicId: string; // alias for id used in revocation API
  deviceType: string;
  createdAt: Date;
  expiresAt: Date;
  isCurrent: boolean;
}

function sessionPublicId(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
}

export async function listUserSessions(userId: string, currentToken?: string): Promise<PublicSessionInfo[]> {
  const now = new Date();
  let sessions: DbSession[] = [];
  let fromDb = false;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      sessions = await prisma.session.findMany({
        where: { userId, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
      });
      fromDb = true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback
    }
  }
  if (!fromDb) {
    assertProdDbReady('listUserSessions');
    sessions = Array.from(memSessions.values())
      .filter((s) => s.userId === userId && s.expiresAt > now)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } else if (isMemoryDbAllowed()) {
    // Also include any active in-memory sessions for this user not yet in DB (dev/test only)
    const dbTokenSet = new Set(sessions.map((s) => s.token));
    const extraMem = Array.from(memSessions.values())
      .filter((s) => s.userId === userId && s.expiresAt > now && !dbTokenSet.has(s.token));
    sessions = [...sessions, ...extraMem];
  }
  return sessions.map((s) => ({
    id: sessionPublicId(s.token),
    publicId: sessionPublicId(s.token),
    deviceType: s.deviceType || 'web',
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    isCurrent: !!currentToken && s.token === currentToken,
  }));
}

/** Revoke a session by its public id, only if it belongs to the given user. */
export async function revokeUserSession(userId: string, publicId: string): Promise<boolean> {
  let dbTokens: string[] = [];
  let fromDb = false;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const rows = await prisma.session.findMany({ where: { userId }, select: { token: true } });
      dbTokens = rows.map((r) => r.token);
      fromDb = true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback
    }
  }
  if (!fromDb) {
    assertProdDbReady('revokeUserSession');
  }
  const memTokens = isMemoryDbAllowed()
    ? Array.from(memSessions.values()).filter((s) => s.userId === userId).map((s) => s.token)
    : [];
  const allTokens = Array.from(new Set([...dbTokens, ...memTokens]));
  const match = allTokens.find((t) => sessionPublicId(t) === publicId);
  if (!match) return false;
  await deleteSession(match);
  return true;
}

/** Revoke all sessions belonging to the user except the specified current token. */
export async function revokeAllOtherUserSessions(userId: string, currentToken: string): Promise<number> {
  let dbTokens: string[] = [];
  let revokedDbCount = 0;
  let fromDb = false;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const rows = await prisma.session.findMany({
        where: { userId, token: { not: currentToken } },
        select: { token: true },
      });
      dbTokens = rows.map((r) => r.token);
      if (dbTokens.length > 0) {
        const res = await prisma.session.deleteMany({
          where: { userId, token: { not: currentToken } },
        });
        revokedDbCount = res.count;
      }
      fromDb = true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback
    }
  }
  if (!fromDb) {
    assertProdDbReady('revokeAllOtherUserSessions');
  }
  const memTokens = isMemoryDbAllowed()
    ? Array.from(memSessions.values())
        .filter((s) => s.userId === userId && s.token !== currentToken)
        .map((s) => s.token)
    : [];

  let revokedMemCount = 0;
  for (const t of memTokens) {
    if (memSessions.delete(t)) {
      revokedMemCount++;
    }
  }
  if (isMemoryDbAllowed() && revokedMemCount > 0) {
    scheduleSessionsDiskFlush(memSessions);
  }

  const allTokens = Array.from(new Set([...dbTokens, ...memTokens]));
  for (const t of allTokens) {
    await invalidateTokenAcrossInstances(t);
  }
  return Math.max(allTokens.length, revokedDbCount);
}

export async function getSessionUser(token: string): Promise<DbUser | null> {
  if (!token) return null;
  const now = new Date();
  const nowMs = now.getTime();
  const cached = sessionUserCache.get(token);
  if (cached) {
    if (cached.expiresAt > nowMs && cached.sessionExpiresAt > nowMs) {
      let invalidated = false;
      if (cached.user) {
        if (nowMs - cached.invCheckedAt >= SESSION_INV_RECHECK_MS) {
          cached.invCheckedAt = nowMs;
          invalidated = await isCachedSessionInvalidatedRemotely(
            token,
            cached.user.id,
            cached.cachedAt
          );
        } else {
          const localTs = localUserInvalidatedAt.get(cached.user.id);
          if (localTs && localTs >= cached.cachedAt) {
            invalidated = true;
          }
        }
      }
      if (!invalidated) {
        sessionCacheHits++;
        if (
          cached.user &&
          (cached.user.role === 'developer' || cached.user.role === 'admin') &&
          isOperationalRedisConfigured()
        ) {
          await hydrateDevOverridesFromRedis(cached.user.id);
        }
        return cached.user;
      }
    }
    sessionUserCache.delete(token);
  }
  sessionCacheMisses++;

  let user: DbUser | null = null;
  let sessionExpiresAtMs = nowMs + SESSION_CACHE_TTL_MS;
  let fromDb = false;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const session = await prisma.session.findUnique({
        where: { token },
        include: { user: true },
      });
      fromDb = true;
      if (session && session.expiresAt > now) {
        user = session.user;
        sessionExpiresAtMs = session.expiresAt.getTime();
      }
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return null;
      // Fallback
    }
  }

  if (!fromDb) {
    assertProdDbReady('getSessionUser');
  }

  if (!user && isMemoryDbAllowed()) {
    await Promise.all([
      loadUsersFromDisk(memUsersById, memUsersByEmail),
      loadSessionsFromDisk(memSessions),
    ]);
    const memSession = memSessions.get(token);
    if (memSession && memSession.expiresAt > now) {
      user = memUsersById.get(memSession.userId) || (getCachedUserById(memSession.userId) as DbUser | null) || null;
      sessionExpiresAtMs = memSession.expiresAt.getTime();
    }
  }

  if (user) {
    const cacheTs = Date.now();
    sessionUserCache.set(token, {
      user,
      expiresAt: Math.min(cacheTs + SESSION_CACHE_TTL_MS, sessionExpiresAtMs),
      cachedAt: cacheTs,
      sessionExpiresAt: sessionExpiresAtMs,
      invCheckedAt: cacheTs,
    });
    if (
      (user.role === 'developer' || user.role === 'admin') &&
      isOperationalRedisConfigured()
    ) {
      await hydrateDevOverridesFromRedis(user.id);
    }
  }

  return user;
}

export const getUserBySessionToken = getSessionUser;

export async function deleteSession(token: string): Promise<void> {
  await invalidateTokenAcrossInstances(token);
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      await prisma.session.delete({ where: { token } });
      if (!isMemoryDbAllowed()) return;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return;
    }
  } else {
    assertProdDbReady('deleteSession');
  }
  memSessions.delete(token);
  if (isMemoryDbAllowed()) {
    scheduleSessionsDiskFlush(memSessions);
  }
}

export async function saveInterviewSession(
  userId: string,
  sessionData: { title?: string; durationSec: number; items: unknown[] }
): Promise<DbSavedSession> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('saveInterviewSession');
  }
  const now = Date.now();
  const title = sessionData.title || `Співбесіда від ${new Date().toLocaleDateString('uk-UA')}`;
  const durationSec = sessionData.durationSec || 0;
  const items = sessionData.items || [];
  const questionsCount = items.length;

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const newEntry = await prisma.history.create({
        data: {
          userId,
          title,
          timestamp: now,
          durationSec,
          questionsCount,
          items: items as unknown as Prisma.InputJsonValue,
        },
      });
      invalidateUserInterviewSessionsCache(userId);
      return {
        ...newEntry,
        timestamp: Number(newEntry.timestamp),
      };
    } catch (dbErr) {
      failDbInProduction(dbErr);
      // Fallback
    }
  }

  assertProdDbReady('saveInterviewSession');

  const entry: DbSavedSession = {
    id: `hist_${crypto.randomBytes(12).toString('hex')}`,
    userId,
    title,
    timestamp: now,
    durationSec,
    questionsCount,
    items: items as unknown as Prisma.JsonValue,
  };
  memHistoryById.set(entry.id, entry);
  const list = memHistory.get(userId) || [];
  list.unshift(entry);
  memHistory.set(userId, list);
  invalidateUserInterviewSessionsCache(userId);
  return entry;
}

export async function makeSessionPublic(
  historyId: string,
  slug: string,
  ownerUserId?: string
): Promise<boolean> {
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      if (ownerUserId) {
        const res = await prisma.history.updateMany({
          where: { id: historyId, userId: ownerUserId },
          data: { isPublic: true, publicSlug: slug },
        });
        if (res.count > 0) {
          invalidateUserInterviewSessionsCache(ownerUserId);
          const row = await prisma.history
            .findUnique({ where: { id: historyId } })
            .catch(() => null);
          if (row) {
            const pubSession: DbSavedSession = {
              ...row,
              isPublic: true,
              publicSlug: slug,
              timestamp: Number(row.timestamp),
            };
            publicScorecardsCache.setSilent(slug, pubSession);
            await persistPublicScorecardToRedis(slug, pubSession);
          }
        }
        return res.count > 0;
      }
      const row = await prisma.history.update({
        where: { id: historyId },
        data: { isPublic: true, publicSlug: slug },
      });
      invalidateUserInterviewSessionsCache(row.userId);
      const pubSession: DbSavedSession = {
        ...row,
        isPublic: true,
        publicSlug: slug,
        timestamp: Number(row.timestamp),
      };
      publicScorecardsCache.setSilent(slug, pubSession);
      await persistPublicScorecardToRedis(slug, pubSession);
      return true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return false;
      // Fallback
    }
  }

  assertProdDbReady('makeSessionPublic');

  const mem = memHistoryById.get(historyId);
  if (mem && (!ownerUserId || mem.userId === ownerUserId)) {
    mem.isPublic = true;
    mem.publicSlug = slug;
    invalidateUserInterviewSessionsCache(mem.userId);
    if (!isMemoryDbAllowed()) assertMemoryDbAllowed('memPublicScorecards');
    publicScorecardsCache.setSilent(slug, mem);
    await persistPublicScorecardToRedis(slug, mem);
    return true;
  }
  return false;
}

export async function unshareSession(
  historyId: string,
  ownerUserId?: string
): Promise<boolean> {
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const existing = await prisma.history
        .findUnique({
          where: { id: historyId },
          select: { publicSlug: true, userId: true },
        })
        .catch(() => null);
      if (!existing || (ownerUserId && existing.userId !== ownerUserId)) {
        return false;
      }
      await prisma.history.update({
        where: { id: historyId },
        data: { isPublic: false, publicSlug: null },
      });
      invalidateUserInterviewSessionsCache(existing.userId);
      if (existing.publicSlug) {
        publicScorecardsCache.deleteSilent(existing.publicSlug);
        await deletePublicScorecardFromRedis(existing.publicSlug);
      }
      return true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return false;
    }
  }

  assertProdDbReady('unshareSession');
  const mem = memHistoryById.get(historyId);
  if (mem && (!ownerUserId || mem.userId === ownerUserId)) {
    const slug = mem.publicSlug;
    mem.isPublic = false;
    mem.publicSlug = null;
    invalidateUserInterviewSessionsCache(mem.userId);
    if (slug) {
      publicScorecardsCache.deleteSilent(slug);
      await deletePublicScorecardFromRedis(slug);
    }
    return true;
  }
  return false;
}

export async function getPublicScorecard(slug: string): Promise<DbSavedSession | null> {
  const redisCached = await readPublicScorecardFromRedis(slug);

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const history = await prisma.history.findUnique({
        where: { publicSlug: slug },
      });
      if (history && history.isPublic) {
        const extra = (redisCached || publicScorecardsCache.peek(slug)) as
          | PublicScorecardEntry
          | undefined;
        const merged: PublicScorecardEntry = {
          ...history,
          timestamp: Number(history.timestamp),
          ...(extra?.scorecardData !== undefined
            ? { scorecardData: extra.scorecardData }
            : {}),
        };
        publicScorecardsCache.setSilent(slug, merged as DbSavedSession);
        if (!redisCached && getOperationalRedis()) {
          void persistPublicScorecardToRedis(slug, merged as DbSavedSession);
        }
        return merged as DbSavedSession;
      }
      // Postgres is authoritative truth: if missing or unpublished, purge stale Redis/L1 mirrors.
      if (redisCached || publicScorecardsCache.peek(slug)) {
        publicScorecardsCache.deleteSilent(slug);
        await deletePublicScorecardFromRedis(slug);
      }
      return null;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (redisCached && redisCached.isPublic !== false) {
        return redisCached;
      }
      if (!isMemoryDbAllowed()) return null;
      // Fallback
    }
  }

  if (redisCached && redisCached.isPublic !== false) {
    return redisCached;
  }

  assertProdDbReady('getPublicScorecard');
  return memPublicScorecards.get(slug) || null;
}

function recordUserSessionsCache(userId: string, cacheKey: string, value: DbSavedSession[]): void {
  let keys = userHistoryCacheKeys.get(userId);
  if (!keys) {
    while (userHistoryCacheKeys.size >= 1000) {
      const oldestUid = userHistoryCacheKeys.keys().next().value;
      if (!oldestUid) break;
      const oldKeys = userHistoryCacheKeys.get(oldestUid);
      if (oldKeys) {
        for (const k of oldKeys) {
          userInterviewSessionsCache.deleteSilent(k);
        }
      }
      userHistoryCacheKeys.delete(oldestUid);
    }
    keys = new Set<string>();
    userHistoryCacheKeys.set(userId, keys);
  } else {
    userHistoryCacheKeys.delete(userId);
    userHistoryCacheKeys.set(userId, keys);
  }
  keys.add(cacheKey);
  userInterviewSessionsCache.setSilent(cacheKey, value);
}

export async function getUserInterviewSessions(
  userId: string,
  options?: { take?: number; includeItems?: boolean }
): Promise<DbSavedSession[]> {
  const take = options?.take && options.take > 0 ? Math.min(options.take, 1000) : undefined;
  const includeItems = options?.includeItems !== false;
  const cacheKey = `${userId}:${take ?? 'all'}:${includeItems ? 1 : 0}`;
  const cached = userInterviewSessionsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const result: DbSavedSession[] = includeItems
        ? (
            await prisma.history.findMany({
              where: { userId },
              orderBy: { timestamp: 'desc' },
              ...(take !== undefined ? { take } : {}),
            })
          ).map((item) => ({
            ...item,
            timestamp: Number(item.timestamp),
          }))
        : (
            await prisma.history.findMany({
              where: { userId },
              orderBy: { timestamp: 'desc' },
              ...(take !== undefined ? { take } : {}),
              select: {
                id: true,
                userId: true,
                title: true,
                timestamp: true,
                durationSec: true,
                questionsCount: true,
                isPublic: true,
                publicSlug: true,
              },
            })
          ).map((item) => ({
            ...item,
            timestamp: Number(item.timestamp),
            items: [] as unknown as Prisma.JsonValue,
          }));
      recordUserSessionsCache(userId, cacheKey, result);
      return result;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return [];
      // Fallback
    }
  }

  assertProdDbReady('getUserInterviewSessions');
  const memList = memHistory.get(userId) || [];
  const sliced = take !== undefined ? memList.slice(0, take) : memList.slice();
  recordUserSessionsCache(userId, cacheKey, sliced);
  return sliced;
}

export const getUserSessions = getUserInterviewSessions;

export async function deleteSavedSession(
  sessionId: string,
  ownerUserId?: string
): Promise<boolean> {
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const existing = await prisma.history
        .findUnique({
          where: { id: sessionId },
          select: { publicSlug: true, userId: true },
        })
        .catch(() => null);

      if (ownerUserId) {
        const res = await prisma.history.deleteMany({
          where: { id: sessionId, userId: ownerUserId },
        });
        if (res.count > 0) {
          invalidateUserInterviewSessionsCache(ownerUserId);
          if (existing?.publicSlug && existing.userId === ownerUserId) {
            publicScorecardsCache.deleteSilent(existing.publicSlug);
            await deletePublicScorecardFromRedis(existing.publicSlug);
          }
        }
        return res.count > 0;
      }
      await prisma.history.delete({ where: { id: sessionId } });
      invalidateUserInterviewSessionsCache(existing?.userId);
      if (existing?.publicSlug) {
        publicScorecardsCache.deleteSilent(existing.publicSlug);
        await deletePublicScorecardFromRedis(existing.publicSlug);
      }
      return true;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return false;
      // Fallback
    }
  }

  assertProdDbReady('deleteSavedSession');

  const session = memHistoryById.get(sessionId);
  if (session && (!ownerUserId || session.userId === ownerUserId)) {
    memHistoryById.delete(sessionId);
    invalidateUserInterviewSessionsCache(session.userId);
    if (session.publicSlug) {
      memPublicScorecards.delete(session.publicSlug);
    }
    const userSessions = memHistory.get(session.userId);
    if (userSessions) {
      memHistory.set(session.userId, userSessions.filter(s => s.id !== sessionId));
    }
    return true;
  }
  return false;
}


const memPayments: Map<string, DbPayment> = guardMemoryMap('memPayments', g.memPayments || (g.memPayments = new Map<string, DbPayment>()));

export async function getAllUsers(options?: {
  take?: number;
  skip?: number;
  includeHeavyFields?: boolean;
}): Promise<DbUser[]> {
  if (isMemoryDbAllowed()) await loadUsersFromDisk(memUsersById, memUsersByEmail);
  const take = options?.take && options.take > 0 ? Math.min(options.take, 5000) : undefined;
  const skip = options?.skip && options.skip >= 0 ? options.skip : undefined;
  const includeHeavyFields = options?.includeHeavyFields !== false;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      if (!includeHeavyFields) {
        return (await adminPrisma.user.findMany({
          orderBy: { createdAt: 'desc' },
          ...(take !== undefined ? { take } : {}),
          ...(skip !== undefined ? { skip } : {}),
          select: {
            id: true,
            email: true,
            name: true,
            plan: true,
            role: true,
            trialQuestionsUsed: true,
            stripeCustomerId: true,
            emailVerified: true,
            marketingOptOut: true,
            cancelAtPeriodEnd: true,
            isBanned: true,
            lastActiveAt: true,
            createdAt: true,
          },
        })) as unknown as DbUser[];
      }
      return await adminPrisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        ...(take !== undefined ? { take } : {}),
        ...(skip !== undefined ? { skip } : {}),
      });
    } catch (dbErr) {
      failDbInProduction(dbErr);
    }
  }
  assertProdDbReady('getAllUsers');
  const sorted = Array.from(memUsersById.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const start = skip ?? 0;
  return take !== undefined ? sorted.slice(start, start + take) : sorted.slice(start);
}

export async function getAllSessions(options?: {
  take?: number;
  skip?: number;
  includeItems?: boolean;
}): Promise<DbSavedSession[]> {
  const take = options?.take && options.take > 0 ? Math.min(options.take, 5000) : undefined;
  const skip = options?.skip && options.skip >= 0 ? options.skip : undefined;
  const includeItems = options?.includeItems !== false;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      if (!includeItems) {
        const items = await adminPrisma.history.findMany({
          orderBy: { timestamp: 'desc' },
          ...(take !== undefined ? { take } : {}),
          ...(skip !== undefined ? { skip } : {}),
          select: {
            id: true,
            userId: true,
            title: true,
            timestamp: true,
            durationSec: true,
            questionsCount: true,
            isPublic: true,
            publicSlug: true,
          },
        });
        return items.map((item) => ({
          ...item,
          timestamp: Number(item.timestamp),
          items: [] as unknown as Prisma.JsonValue,
        }));
      }
      const items = await adminPrisma.history.findMany({
        orderBy: { timestamp: 'desc' },
        ...(take !== undefined ? { take } : {}),
        ...(skip !== undefined ? { skip } : {}),
      });
      return items.map((item) => ({ ...item, timestamp: Number(item.timestamp) }));
    } catch (dbErr) {
      failDbInProduction(dbErr);
    }
  }
  assertProdDbReady('getAllSessions');
  const sorted = Array.from(memHistoryById.values()).sort((a, b) => b.timestamp - a.timestamp);
  const start = skip ?? 0;
  return take !== undefined ? sorted.slice(start, start + take) : sorted.slice(start);
}

export async function logPayment(payment: Omit<DbPayment, 'id' | 'timestamp'>): Promise<DbPayment> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('logPayment');
  }
  const now = Date.now();
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const created = await prisma.payment.create({
        data: {
          userId: payment.userId,
          email: payment.email,
          plan: payment.plan,
          amountCents: payment.amountCents,
          currency: payment.currency || 'USD',
          provider: payment.provider || 'stripe',
          providerEventId: payment.providerEventId ?? null,
          invoiceId: payment.invoiceId ?? null,
          paymentIntentId: payment.paymentIntentId ?? null,
          chargeId: payment.chargeId ?? null,
          billingCycle: payment.billingCycle ?? null,
          planExpiresAt: payment.planExpiresAt ?? null,
          status: payment.status || 'succeeded',
          timestamp: BigInt(now),
        },
      });
      return {
        id: created.id,
        userId: created.userId,
        email: created.email,
        plan: created.plan,
        amountCents: created.amountCents,
        currency: created.currency,
        provider: created.provider,
        providerEventId: created.providerEventId,
        invoiceId: created.invoiceId,
        paymentIntentId: created.paymentIntentId,
        chargeId: created.chargeId,
        billingCycle: created.billingCycle,
        planExpiresAt: created.planExpiresAt,
        status: created.status,
        timestamp: Number(created.timestamp),
      };
    } catch (err: unknown) {
      failDbInProduction(err);
      log.warn('[serverDb.logPayment] Prisma payment save failed, using memory fallback:', {
        userId: payment.userId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  assertProdDbReady('logPayment');

  const entry: DbPayment = {
    ...payment,
    currency: payment.currency || 'USD',
    provider: payment.provider || 'stripe',
    id: `pay_${crypto.randomBytes(12).toString('hex')}`,
    timestamp: now,
  };
  memPayments.set(entry.id, entry);
  return entry;
}

export async function getAllPayments(options?: { take?: number; skip?: number }): Promise<DbPayment[]> {
  const take = options?.take && options.take > 0 ? Math.min(options.take, 5000) : undefined;
  const skip = options?.skip && options.skip >= 0 ? options.skip : undefined;
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const payments = await adminPrisma.payment.findMany({
        orderBy: { createdAt: 'desc' },
        ...(take !== undefined ? { take } : {}),
        ...(skip !== undefined ? { skip } : {}),
      });
      return payments.map((p) => ({
        id: p.id,
        userId: p.userId,
        email: p.email,
        plan: p.plan,
        amountCents: p.amountCents,
        currency: p.currency,
        provider: p.provider,
        providerEventId: p.providerEventId,
        invoiceId: p.invoiceId,
        paymentIntentId: p.paymentIntentId,
        chargeId: p.chargeId,
        billingCycle: p.billingCycle,
        planExpiresAt: p.planExpiresAt,
        status: p.status,
        timestamp: Number(p.timestamp),
      }));
    } catch (err: unknown) {
      failDbInProduction(err);
      log.warn('[serverDb.getAllPayments] Prisma findMany failed, using memory fallback:', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  assertProdDbReady('getAllPayments');
  const sorted = Array.from(memPayments.values()).sort((a: DbPayment, b: DbPayment) => b.timestamp - a.timestamp);
  const start = skip ?? 0;
  return take !== undefined ? sorted.slice(start, start + take) : sorted.slice(start);
}

const RESERVED_PROFILE_KEYS = new Set(['_billing', '__proto__', 'constructor', 'prototype']);

function sanitizeCandidateProfileInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (!RESERVED_PROFILE_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function extractExistingBillingMeta(profile: unknown): unknown {
  if (profile && typeof profile === 'object' && !Array.isArray(profile)) {
    const billing = (profile as Record<string, unknown>)._billing;
    if (billing && typeof billing === 'object' && !Array.isArray(billing)) {
      return billing;
    }
  }
  return undefined;
}

export async function updateUserCandidateProfile(
  userId: string,
  candidateProfile: Prisma.InputJsonValue | Record<string, unknown>
): Promise<void> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('updateUserCandidateProfile');
  }
  await invalidateUserAcrossInstances(userId);
  const sanitized = sanitizeCandidateProfileInput(candidateProfile);

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const mergedProfile = await rawPrisma.$transaction(async (tx) => {
        const existing = await tx.user.findUnique({
          where: { id: userId },
          select: { candidateProfile: true },
        });
        const existingBilling = extractExistingBillingMeta(existing?.candidateProfile);
        const merged: Record<string, unknown> = {
          ...sanitized,
          ...(existingBilling !== undefined ? { _billing: existingBilling } : {}),
        };
        await tx.user.update({
          where: { id: userId },
          data: { candidateProfile: merged as Prisma.InputJsonValue },
        });
        return merged;
      });
      const cached = getCachedUserById(userId);
      if (cached) {
        cached.candidateProfile = mergedProfile as Prisma.JsonValue;
        setCachedUser(cached);
      }
      return;
    } catch (err: unknown) {
      if (isDatabaseConnectivityError(err)) {
        tripDbCircuitBreaker();
      }
      failDbInProduction(err);
      if (!isMemoryDbAllowed()) return;
      log.warn('[serverDb.updateUserCandidateProfile] Prisma update failed:', {
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  assertProdDbReady('updateUserCandidateProfile');
  const memUser = memUsersById.get(userId);
  const cached = getCachedUserById(userId);
  const existingBilling = extractExistingBillingMeta(
    memUser?.candidateProfile ?? cached?.candidateProfile
  );
  const mergedProfile: Record<string, unknown> = {
    ...sanitized,
    ...(existingBilling !== undefined ? { _billing: existingBilling } : {}),
  };
  if (memUser) {
    memUser.candidateProfile = mergedProfile as Prisma.JsonValue;
  }
  if (cached) {
    cached.candidateProfile = mergedProfile as Prisma.JsonValue;
    setCachedUser(cached);
  }
}

export async function getUserCandidateProfile(userId: string): Promise<Prisma.JsonValue | null> {
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { candidateProfile: true },
      });
      return user?.candidateProfile ?? null;
    } catch (err: unknown) {
      failDbInProduction(err);
      if (!isMemoryDbAllowed()) return null;
      log.warn('[serverDb.getUserCandidateProfile] Prisma select failed:', {
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  assertProdDbReady('getUserCandidateProfile');
  const memUser = memUsersById.get(userId);
  return memUser?.candidateProfile ?? null;
}

/**
 * Atomically consumes one trial question slot only if `trialQuestionsUsed < limit`.
 * Eliminates TOCTOU race conditions on parallel requests.
 */
export async function consumeUserTrialQuestion(
  userId: string,
  limit: number
): Promise<{ allowed: boolean; used: number }> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('consumeUserTrialQuestion');
  }
  const safeLimit = Math.max(0, Math.floor(limit));

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const updateRes = await prisma.user.updateMany({
        where: { id: userId, trialQuestionsUsed: { lt: safeLimit } },
        data: { trialQuestionsUsed: { increment: 1 } },
      });
      const current = await prisma.user.findUnique({
        where: { id: userId },
        select: { trialQuestionsUsed: true },
      });
      const used = current?.trialQuestionsUsed ?? safeLimit;
      if (updateRes.count > 0) {
        await invalidateUserAcrossInstances(userId);
        syncTrialCountInSessionCache(userId, used);
        const cached = getCachedUserById(userId);
        if (cached) {
          cached.trialQuestionsUsed = used;
          setCachedUser(cached);
        }
        return { allowed: true, used };
      }
      return { allowed: false, used };
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return { allowed: false, used: safeLimit };
    }
  }

  assertProdDbReady('consumeUserTrialQuestion');

  const memUser = memUsersById.get(userId);
  const cached = getCachedUserById(userId);
  const currentUsed = memUser?.trialQuestionsUsed ?? cached?.trialQuestionsUsed ?? 0;
  if (currentUsed >= safeLimit) {
    return { allowed: false, used: currentUsed };
  }
  const nextCount = currentUsed + 1;
  await invalidateUserAcrossInstances(userId);
  if (memUser) memUser.trialQuestionsUsed = nextCount;
  if (cached) {
    cached.trialQuestionsUsed = nextCount;
    setCachedUser(cached);
  }
  return { allowed: true, used: nextCount };
}

export async function incrementUserTrialQuestions(userId: string): Promise<number> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('incrementUserTrialQuestions');
  }

  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      const user = await prisma.user.update({
        where: { id: userId },
        data: { trialQuestionsUsed: { increment: 1 } },
      });
      await invalidateUserAcrossInstances(userId);
      syncTrialCountInSessionCache(userId, user.trialQuestionsUsed);
      const cached = getCachedUserById(userId);
      if (cached) {
        cached.trialQuestionsUsed = user.trialQuestionsUsed;
        setCachedUser(cached);
      }
      return user.trialQuestionsUsed;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return 1;
    }
  }

  assertProdDbReady('incrementUserTrialQuestions');

  const memUser = memUsersById.get(userId);
  const cached = getCachedUserById(userId);
  const baseCount = memUser?.trialQuestionsUsed ?? cached?.trialQuestionsUsed ?? 0;
  const nextCount = baseCount + 1;

  if (memUser) {
    memUser.trialQuestionsUsed = nextCount;
  }
  if (cached) {
    cached.trialQuestionsUsed = nextCount;
    setCachedUser(cached);
  }
  syncTrialCountInSessionCache(userId, nextCount);
  await invalidateUserAcrossInstances(userId);
  return nextCount;
}

export async function updateUserResumeContext(userId: string, context: string): Promise<void> {
  if (!process.env.DATABASE_URL || isDbCircuitBroken()) {
    assertProdDbReady('updateUserResumeContext');
  }
  await invalidateUserAcrossInstances(userId);
  if (process.env.DATABASE_URL && !isDbCircuitBroken()) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { resumeContext: context },
      });
      const cached = getCachedUserById(userId);
      if (cached) {
        cached.resumeContext = context;
        setCachedUser(cached);
      }
      return;
    } catch (dbErr) {
      failDbInProduction(dbErr);
      if (!isMemoryDbAllowed()) return;
    }
  }

  assertProdDbReady('updateUserResumeContext');

  const memUser = memUsersById.get(userId);
  if (memUser) {
    memUser.resumeContext = context;
  }
  const cached = getCachedUserById(userId);
  if (cached) {
    cached.resumeContext = context;
    setCachedUser(cached);
  }
}


export async function resetUserTrialQuestions(userId: string): Promise<void> {
  await updateUser(userId, { trialQuestionsUsed: 0 });
}
