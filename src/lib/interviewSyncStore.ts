// Shared state for live interview synchronization across devices (PC, web and phone companion).
//
// Backends:
//  - Upstash Redis (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN): shared across all Cloud Run
//    instances, 4h TTL per sync session. Used through the async `syncStore` facade.
//  - globalThis + /tmp file: single-process fallback ONLY when Redis is not configured AND
//    NODE_ENV !== 'production' (dev/test). Used by the sync `interviewSyncStore` (legacy API) and
//    transparently by `syncStore`.
// In production without Redis every access throws an EnvConfigError (fail-fast, no split-brain).
export interface SyncQAItem {
  id: string;
  question: string;
  startHook: string;
  quickAnswer: string;
  hints: string[];
  codeSnippet?: string;
  deliveryTip?: string;
  tag?: string;
  timestamp?: number;
  nativeTranslation?: string;
  // Screenshot-specific breakdown
  codeFound?: boolean;
  language?: string;
  summary?: string;
  complexity?: string;
  timecode?: string;
  lineByLine?: Array<{ line: string | number; explanation: string }>;
  bugsAndFlaws?: string[];
  howToImprove?: string[];
  pillars?: string[];
  completedPillarIndices?: number[];
  activePillarIndex?: number;
  followUpTrap?: { question: string; answer: string };
  isContinuationMerged?: boolean;
  lineExplanations?: Record<number, string>;
  meta?: { domain: string; level: string; language: string; raw?: string };
  keyPillars?: string[];
  deepDive?: string;
  metaBadge?: string;
  createdAt?: number;
  status?: string;
}

export interface InterviewSyncState {
  qas: SyncQAItem[];
  activeId?: string;
  outputLanguage: 'uk' | 'en' | 'auto' | string;
  speechLanguage: 'uk' | 'en' | 'ru' | 'auto' | string;
  nativeLanguage?: string;
  liveTranscript: string;
  isCapturing: boolean;
  sttStatus?: 'connected' | 'reconnecting' | 'idle' | 'disconnected';
  isFrozen?: boolean;
  isPanic?: boolean;
  connectedDevices?: { desktop?: boolean; web?: boolean; phone?: boolean };
  sessionDuration: number;
  lastUpdated: number;
  updatedAt?: number;
  clearedAt?: number;
}

export function getItemTimestamp(q: SyncQAItem): number {
  if (q.timestamp && q.timestamp > 0) return q.timestamp;
  const match = q.id?.match(/\d{10,}/);
  if (match) return Number(match[0]);
  return 0;
}

import fs from 'fs';
import crypto from 'crypto';
import { Redis } from '@upstash/redis';
import { EnvConfigError, isProduction } from './envGuard';
import { logger } from './logger';
import { getOrCreateGlobalBoundedCache } from './boundedCache';

const log = logger.child({ component: 'interviewSyncStore' });

type SttStatus = 'connected' | 'reconnecting' | 'idle' | 'disconnected';
type DeviceType = 'desktop' | 'web' | 'phone';

/** TTL of a sync session in Redis (4 hours, refreshed on every write). */
export const SYNC_SESSION_TTL_SECONDS = 4 * 60 * 60;
const REDIS_KEY_PREFIX = 'ghostboard:sync:state:';
const REDIS_LOCK_PREFIX = 'ghostboard:sync:lock:';
const ZOMBIE_CAPTURE_MS = 15000;

// ───────────────────────── Backend selection ─────────────────────────

export function isRedisSyncConfigured(): boolean {
  return !!(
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

function assertLocalFallbackAllowed() {
  if (isProduction() && !isRedisSyncConfigured()) {
    throw new EnvConfigError(
      'Interview sync store requires Upstash Redis in production (set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN). ' +
        'The in-memory//tmp fallback is disabled in production to prevent split-brain across Cloud Run instances.'
    );
  }
}

// ───────────────────────── State helpers ─────────────────────────

function getInitialState(): InterviewSyncState {
  return {
    qas: [],
    activeId: undefined,
    outputLanguage: 'uk',
    speechLanguage: 'uk',
    nativeLanguage: 'uk',
    liveTranscript: '',
    isCapturing: false,
    sttStatus: 'idle',
    isFrozen: false,
    isPanic: false,
    connectedDevices: { desktop: false, web: false, phone: false },
    sessionDuration: 0,
    lastUpdated: 0,
    updatedAt: 0,
    clearedAt: 0,
  };
}

function cloneSyncState(state: InterviewSyncState): InterviewSyncState {
  return {
    ...state,
    qas: Array.isArray(state.qas) ? state.qas.map((q) => ({ ...q })) : [],
    connectedDevices: state.connectedDevices
      ? { ...state.connectedDevices }
      : { desktop: false, web: false, phone: false },
  };
}

function normalizeUserId(userId?: string): string {
  return !userId || userId === 'default' ? 'default' : userId;
}

/** Auto-expire a zombie capture session if no ping was received for > 15s. */
function expireZombieCapture(state: InterviewSyncState) {
  if (state.isCapturing && Date.now() - state.lastUpdated > ZOMBIE_CAPTURE_MS) {
    state.isCapturing = false;
    state.sttStatus = 'idle';
    state.liveTranscript = '';
  }
}

/**
 * Merge local and remote QAs monotonically preserving longer streamed text
 * (quickAnswer, startHook, deepDive) so that delayed Redis responses do not cause
 * visual rollback or lost tokens.
 */
export function mergeQAsMonotonic(localQAs: SyncQAItem[], remoteQAs: SyncQAItem[]): SyncQAItem[] {
  const mergedMap = new Map<string, SyncQAItem>();

  // Base with remote
  for (const q of remoteQAs) {
    mergedMap.set(q.id, { ...q });
  }

  // Overlay local if it has longer/fresher text (e.g. actively streaming quickAnswer)
  for (const local of localQAs) {
    const existing = mergedMap.get(local.id);
    if (!existing) {
      mergedMap.set(local.id, { ...local });
    } else {
      const localLen =
        (local.quickAnswer?.length || 0) +
        (local.startHook?.length || 0) +
        (local.deepDive?.length || 0);
      const remoteLen =
        (existing.quickAnswer?.length || 0) +
        (existing.startHook?.length || 0) +
        (existing.deepDive?.length || 0);
      if (localLen >= remoteLen) {
        mergedMap.set(local.id, { ...existing, ...local });
      }
    }
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => getItemTimestamp(b) - getItemTimestamp(a)
  );
}

// ───────────────────────── Pure mutators (shared by every backend) ─────────────────────────

interface Mutation {
  apply: (state: InterviewSyncState) => void;
  /** Persist default-user state to the local /tmp file (local backend only). */
  persist: boolean;
}

function touch(state: InterviewSyncState) {
  const prev = Math.max(state.lastUpdated || 0, state.updatedAt || 0);
  const now = Math.max(Date.now(), prev + 1);
  state.lastUpdated = now;
  state.updatedAt = now;
}

const mutations = {
  addOrUpdateQA(qa: SyncQAItem, activeId?: string): Mutation {
    return {
      persist: true,
      apply(state) {
        const ts = getItemTimestamp(qa) || Date.now();
        const qaWithTime: SyncQAItem = { ...qa, timestamp: ts };
        const idx = state.qas.findIndex((item) => item.id === qa.id);
        if (idx >= 0) {
          state.qas[idx] = { ...state.qas[idx], ...qaWithTime };
        } else {
          state.qas.unshift(qaWithTime);
        }
        // Always sort newest cards first
        state.qas.sort((a, b) => getItemTimestamp(b) - getItemTimestamp(a));
        if (state.qas.length > 50) {
          state.qas = state.qas.slice(0, 50);
        }
        // Only switch activeId if not currently frozen
        if (!state.isFrozen || !state.activeId) {
          state.activeId = activeId || qa.id;
        }
        touch(state);
      },
    };
  },

  setActiveId(activeId: string): Mutation {
    return { persist: true, apply: (s) => { s.activeId = activeId; touch(s); } };
  },

  setFrozen(isFrozen: boolean): Mutation {
    return { persist: true, apply: (s) => { s.isFrozen = isFrozen; touch(s); } };
  },

  setPanic(isPanic: boolean): Mutation {
    return { persist: true, apply: (s) => { s.isPanic = isPanic; touch(s); } };
  },

  registerDevice(device: DeviceType, active: boolean): Mutation {
    return {
      persist: false,
      apply(state) {
        if (!state.connectedDevices) {
          state.connectedDevices = { desktop: false, web: false, phone: false };
        }
        state.connectedDevices[device] = active;
        touch(state);
      },
    };
  },

  syncAll(
    qas: SyncQAItem[],
    isCapturing?: boolean,
    sessionDuration?: number,
    activeId?: string,
    sttStatus?: SttStatus
  ): Mutation {
    return {
      persist: true,
      apply(state) {
        if (Array.isArray(qas)) {
          const normalizedIncoming = qas.map((q) => ({
            ...q,
            timestamp: getItemTimestamp(q) || Date.now(),
          }));
          state.qas = mergeQAsMonotonic(state.qas, normalizedIncoming);
          if (state.qas.length > 50) state.qas = state.qas.slice(0, 50);
        }
        if (activeId) {
          state.activeId = activeId;
        } else if (!state.activeId && state.qas.length > 0) {
          state.activeId = state.qas[0].id;
        }
        if (typeof isCapturing === 'boolean') state.isCapturing = isCapturing;
        if (sttStatus) state.sttStatus = sttStatus;
        if (typeof sessionDuration === 'number') state.sessionDuration = sessionDuration;
        touch(state);
      },
    };
  },

  setLiveTranscript(text: string): Mutation {
    const bounded = text.length > 4000 ? text.slice(-4000) : text;
    return { persist: false, apply: (s) => { s.liveTranscript = bounded; touch(s); } };
  },

  setCapturingStatus(isCapturing: boolean): Mutation {
    return {
      persist: true,
      apply(state) {
        state.isCapturing = isCapturing;
        if (!isCapturing) {
          state.sttStatus = 'idle';
          state.liveTranscript = '';
        }
        touch(state);
      },
    };
  },

  setSttStatus(sttStatus: SttStatus): Mutation {
    return { persist: true, apply: (s) => { s.sttStatus = sttStatus; touch(s); } };
  },

  setOutputLanguage(lang: string): Mutation {
    return { persist: true, apply: (s) => { s.outputLanguage = lang; touch(s); } };
  },

  setSpeechLanguage(lang: string): Mutation {
    return { persist: true, apply: (s) => { s.speechLanguage = lang; touch(s); } };
  },

  setNativeLanguage(lang: string): Mutation {
    return { persist: true, apply: (s) => { s.nativeLanguage = lang; touch(s); } };
  },

  clear(): Mutation {
    return {
      persist: true,
      apply(state) {
        state.qas = [];
        state.activeId = undefined;
        state.liveTranscript = '';
        state.sttStatus = 'idle';
        state.isFrozen = false;
        state.isPanic = false;
        touch(state);
        state.clearedAt = state.updatedAt;
      },
    };
  },
};

// ───────────────────────── Local backend (globalThis + /tmp) ─────────────────────────

const globalForSync = globalThis as unknown as {
  __interviewSyncState?: InterviewSyncState;
  __userInterviewSyncStates?: Map<string, InterviewSyncState>;
};

const SYNC_FILE = '/tmp/ghostboard_interview_sync.json';
const MAX_SUBSCRIBERS_PER_USER = 20;
const syncSubscribers = new Map<string, Set<() => void>>();

export function subscribeSyncState(userId: string | undefined, callback: () => void): () => void {
  const key = normalizeUserId(userId);
  let subs = syncSubscribers.get(key);
  if (!subs) {
    if (syncSubscribers.size >= 1000) {
      syncSubscribers.clear();
    }
    subs = new Set<() => void>();
    syncSubscribers.set(key, subs);
  }
  if (subs.size >= MAX_SUBSCRIBERS_PER_USER) {
    const oldest = subs.values().next().value;
    if (oldest) subs.delete(oldest);
  }
  subs.add(callback);
  return () => {
    const cur = syncSubscribers.get(key);
    if (!cur) return;
    cur.delete(callback);
    if (cur.size === 0) syncSubscribers.delete(key);
  };
}

function notifySyncSubscribers(userId?: string): void {
  const subs = syncSubscribers.get(normalizeUserId(userId));
  if (!subs || subs.size === 0) return;
  for (const cb of subs) {
    try {
      cb();
    } catch {}
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistState: InterviewSyncState | null = null;

function loadPersistedState(): InterviewSyncState | null {
  if (isProduction() || process.env.VITEST) return null;
  try {
    if (fs.existsSync(SYNC_FILE)) {
      const data = fs.readFileSync(SYNC_FILE, 'utf8');
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed?.qas)) {
        // Ensure all persisted items have valid timestamps and are sorted newest-first
        parsed.qas.forEach((q: SyncQAItem) => {
          q.timestamp = getItemTimestamp(q);
        });
        parsed.qas.sort((a: SyncQAItem, b: SyncQAItem) => getItemTimestamp(b) - getItemTimestamp(a));
        if (!parsed.activeId && parsed.qas.length > 0) {
          parsed.activeId = parsed.qas[0].id;
        }
        if (!parsed.outputLanguage) parsed.outputLanguage = 'uk';
        if (!parsed.speechLanguage) parsed.speechLanguage = 'uk';
        // Audio capture and STT status are transient runtime states — never restore zombie capturing state!
        parsed.isCapturing = false;
        parsed.sttStatus = 'idle';
        parsed.liveTranscript = '';
        return parsed;
      }
    }
  } catch {}
  return null;
}

function savePersistedState(state: InterviewSyncState) {
  if (isProduction() || process.env.VITEST) return;
  pendingPersistState = cloneSyncState(state);
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const toWrite = pendingPersistState;
    pendingPersistState = null;
    if (!toWrite) return;
    void fs.promises
      .writeFile(SYNC_FILE, JSON.stringify(toWrite), { encoding: 'utf8', mode: 0o600 })
      .catch(() => {});
  }, 200);
  if (typeof persistTimer.unref === 'function') {
    persistTimer.unref();
  }
}

function resolveLocalState(userId?: string): InterviewSyncState {
  assertLocalFallbackAllowed();
  const userStates = getOrCreateGlobalBoundedCache<string, InterviewSyncState>(
    '__userInterviewSyncStates',
    {
      maxEntries: 500,
      ttlMs: SYNC_SESSION_TTL_SECONDS * 1000,
    }
  );
  if (!globalForSync.__interviewSyncState) {
    globalForSync.__interviewSyncState = loadPersistedState() || getInitialState();
  }
  if (normalizeUserId(userId) === 'default') {
    return globalForSync.__interviewSyncState;
  }
  let userState = userStates.get(userId!);
  if (!userState) {
    userState = getInitialState();
    userStates.set(userId!, userState);
  }
  return userState;
}

function applyLocal(m: Mutation, userId?: string): InterviewSyncState {
  const state = resolveLocalState(userId);
  m.apply(state);
  if (m.persist && normalizeUserId(userId) === 'default') savePersistedState(state);
  notifySyncSubscribers(userId);
  return state;
}

// ───────────────────────── Redis backend (Upstash) ─────────────────────────

const SYNC_LOCK_TTL_SECONDS = 5;
const SYNC_LOCK_MAX_ATTEMPTS = 5;
const SYNC_LOCK_BACKOFF_MS = 15;
const RELEASE_LOCK_LUA =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireSyncLock(userId?: string): Promise<{
  acquired: boolean;
  release: () => Promise<void>;
}> {
  const lockKey = REDIS_LOCK_PREFIX + normalizeUserId(userId);
  const lockToken = `${Date.now()}_${crypto.randomBytes(12).toString('hex')}`;
  const redis = getRedis();

  for (let attempt = 0; attempt < SYNC_LOCK_MAX_ATTEMPTS; attempt++) {
    try {
      const res = await redis.set(lockKey, lockToken, {
        nx: true,
        ex: SYNC_LOCK_TTL_SECONDS,
      });
      if (res === 'OK') {
        return {
          acquired: true,
          release: async () => {
            try {
              if (typeof (redis as unknown as { eval?: unknown }).eval === 'function') {
                await redis.eval(RELEASE_LOCK_LUA, [lockKey], [lockToken]);
              } else {
                const current = await redis.get<string>(lockKey);
                if (current === lockToken) {
                  await redis.del(lockKey);
                }
              }
            } catch {
              // Best-effort lock release
            }
          },
        };
      }
    } catch {
      // Fail fast out of retry loop when Redis itself errors so outage handling runs immediately
      break;
    }
    await sleep(SYNC_LOCK_BACKOFF_MS * (attempt + 1));
  }

  return {
    acquired: false,
    release: async () => {},
  };
}

async function loadRedisState(userId?: string): Promise<InterviewSyncState> {
  const raw = await getRedis().get<InterviewSyncState | string>(REDIS_KEY_PREFIX + normalizeUserId(userId));
  if (!raw) return getInitialState();
  const state: InterviewSyncState = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return { ...getInitialState(), ...state, qas: Array.isArray(state.qas) ? state.qas : [] };
}

async function saveRedisState(state: InterviewSyncState, userId?: string) {
  await getRedis().set(REDIS_KEY_PREFIX + normalizeUserId(userId), JSON.stringify(state), {
    ex: SYNC_SESSION_TTL_SECONDS,
  });
}

function mergeRemoteIntoLocal(local: InterviewSyncState, remote: InterviewSyncState): boolean {
  const localTs = Math.max(local.updatedAt || 0, local.lastUpdated || 0);
  const remoteTs = Math.max(remote.updatedAt || 0, remote.lastUpdated || 0);

  if (remoteTs < localTs) {
    return false;
  }

  const localClearedAt = local.clearedAt || 0;
  const remoteClearedAt = remote.clearedAt || 0;
  const effectiveClearedAt = Math.max(localClearedAt, remoteClearedAt);
  const baseLocalQas =
    remoteClearedAt > localClearedAt
      ? local.qas.filter((q) => getItemTimestamp(q) > remoteClearedAt)
      : local.qas;

  if (remoteTs > localTs && remote.qas.length === 0) {
    // Respect a newer remote clear() rather than resurrecting old local cards
    remote.qas = [];
  } else if (remoteTs > 0 || baseLocalQas.length > 0) {
    remote.qas = mergeQAsMonotonic(baseLocalQas, remote.qas);
  }

  remote.clearedAt = effectiveClearedAt;
  remote.connectedDevices = remote.connectedDevices
    ? { ...remote.connectedDevices }
    : { desktop: false, web: false, phone: false };
  Object.assign(local, remote);
  return true;
}

async function applyRedis(m: Mutation, userId?: string): Promise<InterviewSyncState> {
  const local = resolveLocalState(userId);
  const working = cloneSyncState(local);
  const lock = await acquireSyncLock(userId);

  try {
    try {
      const remote = await loadRedisState(userId);
      const remoteTs = Math.max(remote.updatedAt || 0, remote.lastUpdated || 0);
      if (remoteTs > 0) {
        mergeRemoteIntoLocal(working, remote);
      }
    } catch (err: unknown) {
      if (isProduction()) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new EnvConfigError(
          `[interviewSyncStore] Failed to read state from Redis in production: ${msg}`,
          { cause: err }
        );
      }
      // Outside production, proceed with local working copy if pre-read fails
    }

    expireZombieCapture(working);
    const preWorking = !lock.acquired ? cloneSyncState(working) : null;
    const preMutationTs = preWorking ? Math.max(preWorking.updatedAt || 0, preWorking.lastUpdated || 0) : 0;
    m.apply(working);

    // CAS fallback if lock acquisition timed out under contention
    if (!lock.acquired && preWorking) {
      try {
        const latestRemote = await loadRedisState(userId);
        const latestRemoteTs = Math.max(latestRemote.updatedAt || 0, latestRemote.lastUpdated || 0);
        if (latestRemoteTs > preMutationTs) {
          const freshBaseline = cloneSyncState(preWorking);
          mergeRemoteIntoLocal(freshBaseline, latestRemote);
          expireZombieCapture(freshBaseline);
          m.apply(freshBaseline);
          Object.assign(working, freshBaseline);
        }
      } catch (err: unknown) {
        if (isProduction()) {
          const msg = err instanceof Error ? err.message : String(err);
          throw new EnvConfigError(
            `[interviewSyncStore] Failed to re-read state from Redis during CAS in production: ${msg}`,
            { cause: err }
          );
        }
      }
    }

    try {
      await saveRedisState(working, userId);
    } catch (err: unknown) {
      log.error('Failed to apply Redis mutation', { userId }, err);
      if (isProduction()) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new EnvConfigError(
          `[interviewSyncStore] Failed to persist state to Redis in production: ${msg}`,
          { cause: err }
        );
      }
    }

    Object.assign(local, working);
    if (m.persist && normalizeUserId(userId) === 'default') savePersistedState(local);
    notifySyncSubscribers(userId);
    return local;
  } finally {
    await lock.release();
  }
}

async function runMutation(m: Mutation, userId?: string): Promise<InterviewSyncState> {
  if (isRedisSyncConfigured()) return applyRedis(m, userId);
  return applyLocal(m, userId);
}

// ───────────────────────── Public API ─────────────────────────

/**
 * Async, production-grade facade. Reads fresh state from Upstash Redis with monotonic
 * timestamp protection and guards read-modify-write mutations via distributed lock + CAS.
 */
export const syncStore = {
  async getState(userId?: string): Promise<InterviewSyncState> {
    if (isRedisSyncConfigured()) {
      try {
        const remote = await loadRedisState(userId);
        const local = resolveLocalState(userId);

        // Monotonic timestamp guard: fetch fresh Redis state while protecting against stale out-of-order reads
        if (remote && mergeRemoteIntoLocal(local, remote)) {
          expireZombieCapture(local);
          return local;
        }
        expireZombieCapture(local);
        return local;
      } catch (err: unknown) {
        log.error('Failed to read Redis sync state', { userId }, err);
        if (isProduction()) {
          const msg = err instanceof Error ? err.message : String(err);
          throw new EnvConfigError(
            `[interviewSyncStore] Failed to read state from Redis in production: ${msg}`,
            { cause: err }
          );
        }
      }
    }
    const state = resolveLocalState(userId);
    expireZombieCapture(state);
    return state;
  },
  addOrUpdateQA: (qa: SyncQAItem, activeId?: string, userId?: string) =>
    runMutation(mutations.addOrUpdateQA(qa, activeId), userId),
  upsertQA: (userIdOrQA: string | Partial<SyncQAItem>, maybeQA?: Partial<SyncQAItem>) => {
    let userId: string | undefined;
    let partialItem: Partial<SyncQAItem>;
    if (typeof userIdOrQA === 'string') {
      userId = userIdOrQA;
      partialItem = maybeQA || {};
    } else {
      partialItem = userIdOrQA;
      userId = undefined;
    }
    const qaItem: SyncQAItem = {
      ...partialItem,
      id: partialItem.id || `qa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      question: partialItem.question || 'Interview Question',
      startHook: partialItem.startHook ?? partialItem.quickAnswer ?? '',
      quickAnswer: partialItem.quickAnswer ?? '',
      hints: Array.isArray(partialItem.hints) ? partialItem.hints : [],
      timestamp: partialItem.timestamp || Date.now(),
      createdAt: partialItem.createdAt || Date.now(),
    };
    return syncStore.addOrUpdateQA(qaItem, qaItem.id, userId);
  },
  setActiveId: (activeId: string, userId?: string) => runMutation(mutations.setActiveId(activeId), userId),
  setFrozen: (isFrozen: boolean, userId?: string) => runMutation(mutations.setFrozen(isFrozen), userId),
  setPanic: (isPanic: boolean, userId?: string) => runMutation(mutations.setPanic(isPanic), userId),
  registerDevice: (device: DeviceType, active: boolean, userId?: string) =>
    runMutation(mutations.registerDevice(device, active), userId),
  syncAll: (
    qas: SyncQAItem[],
    isCapturing?: boolean,
    sessionDuration?: number,
    activeId?: string,
    sttStatus?: SttStatus,
    userId?: string
  ) => runMutation(mutations.syncAll(qas, isCapturing, sessionDuration, activeId, sttStatus), userId),
  setLiveTranscript: (text: string, userId?: string) => runMutation(mutations.setLiveTranscript(text), userId),
  setCapturingStatus: (isCapturing: boolean, userId?: string) =>
    runMutation(mutations.setCapturingStatus(isCapturing), userId),
  setSttStatus: (sttStatus: SttStatus, userId?: string) => runMutation(mutations.setSttStatus(sttStatus), userId),
  setOutputLanguage: (lang: string, userId?: string) => runMutation(mutations.setOutputLanguage(lang), userId),
  setSpeechLanguage: (lang: string, userId?: string) => runMutation(mutations.setSpeechLanguage(lang), userId),
  setNativeLanguage: (lang: string, userId?: string) => runMutation(mutations.setNativeLanguage(lang), userId),
  clear: (userId?: string) => runMutation(mutations.clear(), userId),
};

/**
 * Synchronous local-only store (globalThis + /tmp). Kept for unit tests and local development;
 * it never touches Redis and throws EnvConfigError in production. Production code must use `syncStore`.
 */
export const interviewSyncStore = {
  getState(userId?: string): InterviewSyncState {
    const state = resolveLocalState(userId);
    expireZombieCapture(state);
    return state;
  },
  addOrUpdateQA: (qa: SyncQAItem, activeId?: string, userId?: string) =>
    applyLocal(mutations.addOrUpdateQA(qa, activeId), userId),
  upsertQA: (userIdOrQA: string | Partial<SyncQAItem>, maybeQA?: Partial<SyncQAItem>) => {
    let userId: string | undefined;
    let partialItem: Partial<SyncQAItem>;
    if (typeof userIdOrQA === 'string') {
      userId = userIdOrQA;
      partialItem = maybeQA || {};
    } else {
      partialItem = userIdOrQA;
      userId = undefined;
    }
    const qaItem: SyncQAItem = {
      ...partialItem,
      id: partialItem.id || `qa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      question: partialItem.question || 'Interview Question',
      startHook: partialItem.startHook ?? partialItem.quickAnswer ?? '',
      quickAnswer: partialItem.quickAnswer ?? '',
      hints: Array.isArray(partialItem.hints) ? partialItem.hints : [],
      timestamp: partialItem.timestamp || Date.now(),
      createdAt: partialItem.createdAt || Date.now(),
    };
    return interviewSyncStore.addOrUpdateQA(qaItem, qaItem.id, userId);
  },
  setActiveId: (activeId: string, userId?: string) => applyLocal(mutations.setActiveId(activeId), userId),
  setFrozen: (isFrozen: boolean, userId?: string) => applyLocal(mutations.setFrozen(isFrozen), userId),
  setPanic: (isPanic: boolean, userId?: string) => applyLocal(mutations.setPanic(isPanic), userId),
  registerDevice: (device: DeviceType, active: boolean, userId?: string) =>
    applyLocal(mutations.registerDevice(device, active), userId),
  syncAll: (
    qas: SyncQAItem[],
    isCapturing?: boolean,
    sessionDuration?: number,
    activeId?: string,
    sttStatus?: SttStatus,
    userId?: string
  ) => applyLocal(mutations.syncAll(qas, isCapturing, sessionDuration, activeId, sttStatus), userId),
  setLiveTranscript: (text: string, userId?: string) => applyLocal(mutations.setLiveTranscript(text), userId),
  setCapturingStatus: (isCapturing: boolean, userId?: string) =>
    applyLocal(mutations.setCapturingStatus(isCapturing), userId),
  setSttStatus: (sttStatus: SttStatus, userId?: string) => applyLocal(mutations.setSttStatus(sttStatus), userId),
  setOutputLanguage: (lang: string, userId?: string) => applyLocal(mutations.setOutputLanguage(lang), userId),
  setSpeechLanguage: (lang: string, userId?: string) => applyLocal(mutations.setSpeechLanguage(lang), userId),
  setNativeLanguage: (lang: string, userId?: string) => applyLocal(mutations.setNativeLanguage(lang), userId),
  clear: (userId?: string) => applyLocal(mutations.clear(), userId),
};
