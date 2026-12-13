import crypto from 'crypto';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'serverUsers' });

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_KEYLEN = 64;

export const MIN_PASSWORD_LENGTH = 8;

/**
 * Asynchronous, non-blocking password hashing using Node crypto.scrypt.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

/**
 * Asynchronous, constant-time password verification using Node crypto.scrypt and timingSafeEqual.
 * Strictly validates scrypt hex length BEFORE decoding so corrupt hashes never produce a 0-byte match.
 */
export async function verifyPassword(
  password: string,
  stored: string | null | undefined
): Promise<boolean> {
  if (!stored || typeof password !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const [scheme, salt, hash] = parts;
  if (scheme !== 'scrypt' || !salt || !hash) return false;

  // Reject non-hex or wrong-length hashes before Buffer.from(..., 'hex') to avoid silent truncation
  if (hash.length !== SCRYPT_KEYLEN * 2 || !/^[0-9a-f]+$/i.test(hash)) {
    return false;
  }

  try {
    const expected = Buffer.from(hash, 'hex');
    if (expected.length !== SCRYPT_KEYLEN) {
      return false;
    }
    const actual = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
    return actual.length === SCRYPT_KEYLEN && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export interface CachedUser {
  id: string;
  email: string;
  name?: string | null;
  plan: string;
  role?: string | null;
  trialQuestionsUsed?: number;
  stripeCustomerId?: string | null;
  resumeContext?: string | null;
  candidateProfile?: unknown;
  passwordHash?: string | null;
  emailVerified?: boolean;
  marketingOptOut?: boolean;
  cancelAtPeriodEnd?: boolean;
  isBanned?: boolean;
  lastActiveAt?: Date | null;
  createdAt: Date;
}

export const USER_CACHE_TTL_MS = 20_000;
export const MAX_USER_CACHE_ENTRIES = 1_000;

export interface UserCacheEntry {
  user: CachedUser;
  expiresAt: number;
}

// Global user cache in memory to survive HMR in dev and avoid redundant JSON reads/writes
const g = globalThis as unknown as {
  __ghostboardUserTtlCacheById?: Map<string, UserCacheEntry>;
  __ghostboardUserTtlCacheByEmail?: Map<string, UserCacheEntry>;
  __ghostboardUsersLoaded?: boolean;
};

const userCacheById = (g.__ghostboardUserTtlCacheById ??= new Map<string, UserCacheEntry>());
const userCacheByEmail = (g.__ghostboardUserTtlCacheByEmail ??= new Map<string, UserCacheEntry>());

function pruneExpiredAndOverflow(now: number): void {
  if (userCacheById.size < MAX_USER_CACHE_ENTRIES && userCacheByEmail.size < MAX_USER_CACHE_ENTRIES) {
    return;
  }

  for (const [id, entry] of userCacheById.entries()) {
    if (now >= entry.expiresAt) {
      userCacheById.delete(id);
      const norm = entry.user.email.trim().toLowerCase();
      const emailEntry = userCacheByEmail.get(norm);
      if (emailEntry && emailEntry.user.id === id) {
        userCacheByEmail.delete(norm);
      }
    }
  }
  for (const [email, entry] of userCacheByEmail.entries()) {
    if (now >= entry.expiresAt) {
      userCacheByEmail.delete(email);
    }
  }

  while (userCacheById.size >= MAX_USER_CACHE_ENTRIES) {
    const oldestId = userCacheById.keys().next().value;
    if (!oldestId) break;
    const oldest = userCacheById.get(oldestId);
    userCacheById.delete(oldestId);
    if (oldest?.user.email) {
      const norm = oldest.user.email.trim().toLowerCase();
      const emailEntry = userCacheByEmail.get(norm);
      if (emailEntry && emailEntry.user.id === oldestId) {
        userCacheByEmail.delete(norm);
      }
    }
  }

  while (userCacheByEmail.size >= MAX_USER_CACHE_ENTRIES) {
    const oldestEmail = userCacheByEmail.keys().next().value;
    if (!oldestEmail) break;
    const oldest = userCacheByEmail.get(oldestEmail);
    userCacheByEmail.delete(oldestEmail);
    if (oldest?.user.id) {
      const idEntry = userCacheById.get(oldest.user.id);
      if (idEntry && idEntry.user.email.trim().toLowerCase() === oldestEmail) {
        userCacheById.delete(oldest.user.id);
      }
    }
  }
}

function isDiskPersistenceDisabled(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VITEST);
}

const DATA_DIR = path.join(process.cwd(), '.data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

let saveTimeout: NodeJS.Timeout | null = null;
let saveSessionsTimeout: NodeJS.Timeout | null = null;

export interface CachedSessionRecord {
  token: string;
  userId: string;
  deviceType?: string;
  createdAt: Date | string;
  expiresAt: Date | string;
}

const gSessions = globalThis as unknown as {
  __ghostboardSessionsLoaded?: boolean;
};
let dataDirReady = false;

/**
 * Asynchronously ensures data directory exists for atomic JSON persistence
 */
async function ensureDataDirAsync(): Promise<void> {
  if (dataDirReady) return;
  try {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    dataDirReady = true;
  } catch {}
}

/**
 * Load users from disk once into memory on startup.
 * Also hydrates `memUsersById` / `memUsersByEmail` when provided so entries survive the 20s cache TTL.
 */
export async function loadUsersFromDisk(
  memById?: Map<string, CachedUser>,
  memByEmail?: Map<string, CachedUser>
): Promise<void> {
  if (g.__ghostboardUsersLoaded || isDiskPersistenceDisabled()) return;
  g.__ghostboardUsersLoaded = true;

  try {
    await ensureDataDirAsync();
    let content = '';
    try {
      content = await fs.promises.readFile(USERS_FILE, 'utf8');
    } catch (readErr) {
      if ((readErr as NodeJS.ErrnoException)?.code === 'ENOENT') return;
      throw readErr;
    }
    if (!content.trim()) return;

    const users: CachedUser[] = JSON.parse(content);
    const expiresAt = Date.now() + USER_CACHE_TTL_MS;
    for (const u of users) {
      if (!u?.id || !u?.email) continue;
      const userRecord: CachedUser = {
        ...u,
        createdAt: new Date(u.createdAt),
        lastActiveAt: u.lastActiveAt ? new Date(u.lastActiveAt) : null,
      };
      const norm = userRecord.email.trim().toLowerCase();
      if (memById && !memById.has(userRecord.id)) {
        memById.set(userRecord.id, userRecord);
      }
      if (memByEmail && !memByEmail.has(norm)) {
        memByEmail.set(norm, userRecord);
      }
      if (!userCacheById.has(userRecord.id)) {
        pruneExpiredAndOverflow(Date.now());
        userCacheById.set(userRecord.id, { user: userRecord, expiresAt });
      }
      if (!userCacheByEmail.has(norm)) {
        userCacheByEmail.set(norm, { user: userRecord, expiresAt });
      }
    }
  } catch (err) {
    log.warn('Failed to load users from disk', undefined, err);
  }
}

export async function loadSessionsFromDisk(
  targetMap: Map<string, { token: string; userId: string; deviceType?: string; createdAt: Date; expiresAt: Date }>
): Promise<void> {
  if (gSessions.__ghostboardSessionsLoaded || isDiskPersistenceDisabled()) return;
  gSessions.__ghostboardSessionsLoaded = true;

  try {
    await ensureDataDirAsync();
    let content = '';
    try {
      content = await fs.promises.readFile(SESSIONS_FILE, 'utf8');
    } catch (readErr) {
      if ((readErr as NodeJS.ErrnoException)?.code === 'ENOENT') return;
      throw readErr;
    }
    if (!content.trim()) return;

    const now = new Date();
    const sessions: CachedSessionRecord[] = JSON.parse(content);
    for (const s of sessions) {
      if (!s?.token || !s?.userId) continue;
      const expiresAt = new Date(s.expiresAt);
      if (expiresAt <= now) continue;
      if (!targetMap.has(s.token)) {
        targetMap.set(s.token, {
          token: s.token,
          userId: s.userId,
          deviceType: s.deviceType,
          createdAt: new Date(s.createdAt),
          expiresAt,
        });
      }
    }
  } catch (err) {
    log.warn('Failed to load sessions from disk', undefined, err);
  }
}

export function scheduleSessionsDiskFlush(
  sourceMap: Map<string, { token: string; userId: string; deviceType?: string; createdAt: Date; expiresAt: Date }>
): void {
  if (isDiskPersistenceDisabled()) return;
  if (saveSessionsTimeout) clearTimeout(saveSessionsTimeout);
  saveSessionsTimeout = setTimeout(() => {
    saveSessionsTimeout = null;
    void (async () => {
      try {
        await ensureDataDirAsync();
        const now = new Date();
        const active = Array.from(sourceMap.values()).filter((s) => s.expiresAt > now);
        const tempFile = `${SESSIONS_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
        await fs.promises.writeFile(tempFile, JSON.stringify(active), { encoding: 'utf8', mode: 0o600 });
        await fs.promises.rename(tempFile, SESSIONS_FILE);
      } catch (err) {
        log.warn('Failed to flush sessions to disk', undefined, err);
      }
    })();
  }, 150);
  if (saveSessionsTimeout && typeof saveSessionsTimeout.unref === 'function') {
    saveSessionsTimeout.unref();
  }
}

/**
 * Asynchronously and atomically flushes the in-memory user cache to disk.
 * Uses atomic rename to prevent file corruption during crashes.
 */
export async function flushUsersToDisk(): Promise<void> {
  if (isDiskPersistenceDisabled()) return;
  try {
    await ensureDataDirAsync();
    const users = Array.from(userCacheById.values()).map((entry) => entry.user);
    const tempFile = `${USERS_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.promises.writeFile(tempFile, JSON.stringify(users, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tempFile, USERS_FILE);
  } catch (err) {
    log.warn('Failed to flush users to disk', undefined, err);
  }
}

/**
 * Schedule deferred atomic disk write (debounced by 300ms) to prevent I/O disk thrashing
 */
export function scheduleDiskFlush(): void {
  if (isDiskPersistenceDisabled()) return;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveTimeout = null;
    void flushUsersToDisk();
  }, 300);
  if (saveTimeout && typeof saveTimeout.unref === 'function') {
    saveTimeout.unref();
  }
}

export function getCachedUserById(id: string): CachedUser | null {
  const entry = userCacheById.get(id);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    userCacheById.delete(id);
    const norm = entry.user.email.trim().toLowerCase();
    const emailEntry = userCacheByEmail.get(norm);
    if (emailEntry && emailEntry.user.id === id) {
      userCacheByEmail.delete(norm);
    }
    return null;
  }
  return entry.user;
}

export function getCachedUserByEmail(email: string): CachedUser | null {
  const norm = email.trim().toLowerCase();
  const entry = userCacheByEmail.get(norm);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    userCacheByEmail.delete(norm);
    const idEntry = userCacheById.get(entry.user.id);
    if (idEntry && idEntry.user.email.trim().toLowerCase() === norm) {
      userCacheById.delete(entry.user.id);
    }
    return null;
  }
  return entry.user;
}

export function setCachedUser(
  user: CachedUser,
  immediateFlush: boolean = false,
  ttlMs: number = USER_CACHE_TTL_MS
): void {
  const now = Date.now();
  const normEmail = user.email.trim().toLowerCase();
  const existingById = userCacheById.get(user.id);
  if (existingById) {
    const prevNormEmail = existingById.user.email.trim().toLowerCase();
    if (prevNormEmail !== normEmail) {
      userCacheByEmail.delete(prevNormEmail);
    }
    userCacheById.delete(user.id);
  }
  userCacheByEmail.delete(normEmail);

  pruneExpiredAndOverflow(now);

  const entry: UserCacheEntry = {
    user,
    expiresAt: now + Math.max(1, ttlMs),
  };
  userCacheById.set(user.id, entry);
  userCacheByEmail.set(normEmail, entry);

  if (isDiskPersistenceDisabled()) return;
  if (immediateFlush) {
    void flushUsersToDisk();
  } else {
    scheduleDiskFlush();
  }
}

export function removeCachedUser(id: string): void {
  const entry = userCacheById.get(id);
  if (entry) {
    userCacheByEmail.delete(entry.user.email.trim().toLowerCase());
    userCacheById.delete(id);
    scheduleDiskFlush();
  }
}

export function clearUserCache(): void {
  userCacheById.clear();
  userCacheByEmail.clear();
}

export function getUserCacheStats() {
  return {
    byIdSize: userCacheById.size,
    byEmailSize: userCacheByEmail.size,
    ttlMs: USER_CACHE_TTL_MS,
    maxEntries: MAX_USER_CACHE_ENTRIES,
  };
}
