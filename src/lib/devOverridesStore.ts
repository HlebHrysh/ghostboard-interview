import {
  BoundedCache,
  getOperationalRedis,
  getOrCreateGlobalBoundedCache,
} from './boundedCache';

export const VALID_PLAN_OVERRIDES = ['free', 'pro', 'lifetime'] as const;
export type PlanOverride = (typeof VALID_PLAN_OVERRIDES)[number];

export const VALID_FORCED_MODELS = [
  'auto',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'groq',
] as const;
export type ForcedModel = (typeof VALID_FORCED_MODELS)[number];

export interface DevSessionOverrideState {
  planOverride: PlanOverride | null;
  forcedModel: ForcedModel;
  updatedAt: number;
}

const DEFAULT_DEV_STATE: DevSessionOverrideState = {
  planOverride: null,
  forcedModel: 'auto',
  updatedAt: 0,
};

const REDIS_DEV_OVERRIDE_PREFIX = 'ghostboard:dev:overrides:';
const DEV_OVERRIDE_TTL_SEC = 86_400; // 24 hours
const DEV_OVERRIDE_TTL_MS = DEV_OVERRIDE_TTL_SEC * 1000;

export const devOverridesStore = getOrCreateGlobalBoundedCache<
  string,
  DevSessionOverrideState
>('__ghostboardDevOverrides', {
  maxEntries: 1_000,
  ttlMs: DEV_OVERRIDE_TTL_MS,
});

const devHydrateThrottle = new BoundedCache<string, number>({
  maxEntries: 1_000,
  ttlMs: 2_000,
});

export function isPlanOverride(value: unknown): value is PlanOverride {
  return (
    typeof value === 'string' &&
    (VALID_PLAN_OVERRIDES as readonly string[]).includes(value)
  );
}

export function isForcedModel(value: unknown): value is ForcedModel {
  return (
    typeof value === 'string' &&
    (VALID_FORCED_MODELS as readonly string[]).includes(value)
  );
}

async function persistDevOverrideToRedis(
  userId: string,
  state: DevSessionOverrideState
): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.set(
      `${REDIS_DEV_OVERRIDE_PREFIX}${userId}`,
      JSON.stringify(state),
      { ex: DEV_OVERRIDE_TTL_SEC }
    );
  } catch {
    // Best-effort cross-instance mirror
  }
}

async function deleteDevOverrideFromRedis(userId: string): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.del(`${REDIS_DEV_OVERRIDE_PREFIX}${userId}`);
  } catch {
    // Best-effort cross-instance delete
  }
}

function normalizeRemoteDevOverride(
  raw: unknown
): DevSessionOverrideState | null {
  if (!raw) return null;
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const planOverride = isPlanOverride(obj.planOverride)
    ? obj.planOverride
    : null;
  const forcedModel = isForcedModel(obj.forcedModel)
    ? obj.forcedModel
    : 'auto';
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : 0;
  return { planOverride, forcedModel, updatedAt };
}

export async function hydrateDevOverridesFromRedis(
  userId: string,
  force = false
): Promise<DevSessionOverrideState | null> {
  if (!userId) return null;
  const redis = getOperationalRedis();
  if (!redis) {
    return devOverridesStore.get(userId) ?? null;
  }
  if (!force && devHydrateThrottle.has(userId)) {
    return devOverridesStore.get(userId) ?? null;
  }
  devHydrateThrottle.set(userId, Date.now());
  try {
    const raw = await redis.get<DevSessionOverrideState | string>(
      `${REDIS_DEV_OVERRIDE_PREFIX}${userId}`
    );
    const remote = normalizeRemoteDevOverride(raw);
    const local = devOverridesStore.peek(userId);
    if (!remote) {
      if (local) {
        devOverridesStore.deleteSilent(userId);
      }
      return null;
    }
    if (!local || remote.updatedAt >= local.updatedAt) {
      devOverridesStore.setSilent(userId, remote);
      return { ...remote };
    }
    return { ...local };
  } catch {
    return devOverridesStore.get(userId) ?? null;
  }
}

export function getDevSessionState(
  userId?: string | null
): DevSessionOverrideState {
  if (!userId) return { ...DEFAULT_DEV_STATE };
  const entry = devOverridesStore.get(userId);
  return entry ? { ...entry } : { ...DEFAULT_DEV_STATE };
}

export async function getDevSessionStateAsync(
  userId?: string | null
): Promise<DevSessionOverrideState> {
  if (!userId) return { ...DEFAULT_DEV_STATE };
  const hydrated = await hydrateDevOverridesFromRedis(userId);
  return hydrated ? { ...hydrated } : { ...DEFAULT_DEV_STATE };
}

export function getDevPlanOverride(
  userId?: string | null
): PlanOverride | null {
  if (!userId) return null;
  return devOverridesStore.get(userId)?.planOverride ?? null;
}

function buildNextPlanOverrideState(
  userId: string,
  planOverride: PlanOverride | null
): DevSessionOverrideState {
  const prev = devOverridesStore.get(userId) ?? { ...DEFAULT_DEV_STATE };
  const next: DevSessionOverrideState = {
    ...prev,
    planOverride:
      planOverride && isPlanOverride(planOverride) ? planOverride : null,
    updatedAt: Date.now(),
  };
  devOverridesStore.set(userId, next);
  devHydrateThrottle.set(userId, next.updatedAt);
  return next;
}

export function setDevPlanOverride(
  userId: string,
  planOverride: PlanOverride | null
): DevSessionOverrideState {
  const next = buildNextPlanOverrideState(userId, planOverride);
  void persistDevOverrideToRedis(userId, next);
  return { ...next };
}

export async function setDevPlanOverrideAsync(
  userId: string,
  planOverride: PlanOverride | null
): Promise<DevSessionOverrideState> {
  const next = buildNextPlanOverrideState(userId, planOverride);
  await persistDevOverrideToRedis(userId, next);
  return { ...next };
}

export function getDevForcedModel(userId?: string | null): ForcedModel {
  if (!userId) return 'auto';
  return devOverridesStore.get(userId)?.forcedModel ?? 'auto';
}

function buildNextForcedModelState(
  userId: string,
  model: ForcedModel
): DevSessionOverrideState {
  const prev = devOverridesStore.get(userId) ?? { ...DEFAULT_DEV_STATE };
  const next: DevSessionOverrideState = {
    ...prev,
    forcedModel: isForcedModel(model) ? model : 'auto',
    updatedAt: Date.now(),
  };
  devOverridesStore.set(userId, next);
  devHydrateThrottle.set(userId, next.updatedAt);
  return next;
}

export function setDevForcedModel(
  userId: string,
  model: ForcedModel
): DevSessionOverrideState {
  const next = buildNextForcedModelState(userId, model);
  void persistDevOverrideToRedis(userId, next);
  return { ...next };
}

export async function setDevForcedModelAsync(
  userId: string,
  model: ForcedModel
): Promise<DevSessionOverrideState> {
  const next = buildNextForcedModelState(userId, model);
  await persistDevOverrideToRedis(userId, next);
  return { ...next };
}

export function clearDevOverrides(userId?: string): void {
  if (userId) {
    devOverridesStore.delete(userId);
    devHydrateThrottle.delete(userId);
    void deleteDevOverrideFromRedis(userId);
  } else {
    const keys = Array.from(devOverridesStore.keys());
    devOverridesStore.clear();
    devHydrateThrottle.clear();
    if (keys.length > 0) {
      const redis = getOperationalRedis();
      if (redis) {
        void redis
          .del(...keys.map((k) => `${REDIS_DEV_OVERRIDE_PREFIX}${k}`))
          .catch(() => {});
      }
    }
  }
}

export async function clearDevOverridesAsync(userId?: string): Promise<void> {
  if (userId) {
    devOverridesStore.delete(userId);
    devHydrateThrottle.delete(userId);
    await deleteDevOverrideFromRedis(userId);
  } else {
    const keys = Array.from(devOverridesStore.keys());
    devOverridesStore.clear();
    devHydrateThrottle.clear();
    if (keys.length > 0) {
      const redis = getOperationalRedis();
      if (redis) {
        try {
          await redis.del(
            ...keys.map((k) => `${REDIS_DEV_OVERRIDE_PREFIX}${k}`)
          );
        } catch {
          // Best-effort clear
        }
      }
    }
  }
}
