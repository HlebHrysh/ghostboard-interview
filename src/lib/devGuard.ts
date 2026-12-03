import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSessionUser, type DbUser } from './serverDb';
import { signSessionPayload, verifySessionSignature } from './server/session';
import { can, normalizePlan, type Feature, type Plan } from './plans';
import { checkRateLimit, validateOrigin } from './rateLimit';
import { getL1BillingEntitlement } from './billing/cache';
import { hydrateDesktopFleetFromRedis } from './desktopFleetStore';
import {
  VALID_PLAN_OVERRIDES,
  type PlanOverride,
  VALID_FORCED_MODELS,
  type ForcedModel,
  type DevSessionOverrideState,
  devOverridesStore,
  isPlanOverride,
  isForcedModel,
  getDevSessionState,
  getDevSessionStateAsync,
  getDevPlanOverride,
  setDevPlanOverride,
  setDevPlanOverrideAsync,
  getDevForcedModel,
  setDevForcedModel,
  setDevForcedModelAsync,
  clearDevOverrides,
  clearDevOverridesAsync,
  hydrateDevOverridesFromRedis,
} from './devOverridesStore';

export {
  VALID_PLAN_OVERRIDES,
  type PlanOverride,
  VALID_FORCED_MODELS,
  type ForcedModel,
  type DevSessionOverrideState,
  isPlanOverride,
  isForcedModel,
  getDevSessionState,
  getDevSessionStateAsync,
  getDevPlanOverride,
  setDevPlanOverride,
  setDevPlanOverrideAsync,
  getDevForcedModel,
  setDevForcedModel,
  setDevForcedModelAsync,
  clearDevOverrides,
  clearDevOverridesAsync,
  hydrateDevOverridesFromRedis,
};

export const DEV_PLAN_OVERRIDE_COOKIE = 'ghostboard_dev_plan_override';
export const DEV_FORCED_MODEL_COOKIE = 'ghostboard_dev_forced_model';

export interface MinimalRoleUser {
  id?: string | null;
  email?: string | null;
  role?: string | null;
  plan?: string | null;
  isBanned?: boolean | null;
  planExpiresAt?: string | Date | number | null;
  candidateProfile?: unknown;
  trialQuestionsUsed?: number | null;
}

export function signDevCookieValue(
  userId: string,
  kind: 'plan' | 'model',
  value: string
): string {
  const sig = signSessionPayload(`dev:${userId}:${kind}:${value}`);
  return `${value}.${sig}`;
}

export function verifyDevCookieValue(
  userId: string,
  kind: 'plan' | 'model',
  rawCookie?: string | null
): string | null {
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const dotIdx = rawCookie.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const value = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!value || !sig) return null;
  return verifySessionSignature(`dev:${userId}:${kind}:${value}`, sig)
    ? value
    : null;
}

function hydrateDevOverridesFromCookies(
  userId: string,
  rawPlanCookie?: string | null,
  rawModelCookie?: string | null
): void {
  if (devOverridesStore.has(userId)) return;

  const verifiedPlan = verifyDevCookieValue(userId, 'plan', rawPlanCookie);
  const verifiedModel = verifyDevCookieValue(userId, 'model', rawModelCookie);

  const planOverride = isPlanOverride(verifiedPlan) ? verifiedPlan : null;
  const forcedModel = isForcedModel(verifiedModel) ? verifiedModel : 'auto';

  if (planOverride !== null || forcedModel !== 'auto') {
    devOverridesStore.set(userId, {
      planOverride,
      forcedModel,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Authoritative server-side RBAC check.
 * Returns true ONLY when the server-resolved user object has role === 'developer' or 'admin'
 * and is not banned. Never trusts HTTP headers or query parameters.
 */
export function hasDeveloperAccess(user: MinimalRoleUser | null | undefined): boolean {
  if (!user || user.isBanned) return false;
  return user.role === 'developer' || user.role === 'admin';
}

function parseExpiryTimestampMs(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Checks whether a paid plan has expired based on `planExpiresAt` stored directly on
 * the user record, inside `candidateProfile._billing`, in the L1 billing entitlement cache,
 * or in the global billing meta store. Returns true if an expiry timestamp exists and is <= now.
 */
export function isUserPlanExpired(user: MinimalRoleUser | null | undefined): boolean {
  if (!user) return false;

  const profileObj =
    user.candidateProfile &&
    typeof user.candidateProfile === 'object' &&
    !Array.isArray(user.candidateProfile)
      ? (user.candidateProfile as Record<string, unknown>)
      : null;

  const billingObj =
    profileObj?._billing &&
    typeof profileObj._billing === 'object' &&
    !Array.isArray(profileObj._billing)
      ? (profileObj._billing as Record<string, unknown>)
      : null;

  const l1Expiry =
    user.id || user.email
      ? getL1BillingEntitlement(user.id ?? null, user.email ?? null)?.planExpiresAt
      : null;

  const metaExpiry = user.id
    ? (
        globalThis as unknown as {
          __ghostboardBillingMetaStore?: {
            userBillingMeta?: Map<string, { planExpiresAt?: string | null }>;
          };
        }
      ).__ghostboardBillingMetaStore?.userBillingMeta?.get(user.id)?.planExpiresAt
    : null;

  const rawExpiry =
    user.planExpiresAt ??
    billingObj?.planExpiresAt ??
    profileObj?.planExpiresAt ??
    l1Expiry ??
    metaExpiry ??
    null;

  const expiryMs = parseExpiryTimestampMs(rawExpiry);
  return expiryMs !== null && expiryMs <= Date.now();
}

/**
 * Resolves the effective product tier for a user.
 * Developers and admins automatically receive unrestricted Pro / Lifetime capabilities ('lifetime')
 * across all AI streams, unlimited duration, OCR screenshots, and desktop sync, unless they
 * explicitly set a temporary Plan Preview Override ('free' | 'pro' | 'lifetime') in their dev session.
 * Non-developer paid plans whose `planExpiresAt` is in the past automatically downgrade to `'free'`.
 */
export function resolveEffectivePlan(
  user: MinimalRoleUser | null | undefined,
  overridePlan?: PlanOverride | 'reset_to_dev_unlimited' | null
): Plan {
  if (!hasDeveloperAccess(user)) {
    const basePlan = normalizePlan(user?.plan);
    if (basePlan !== 'free' && isUserPlanExpired(user)) {
      return 'free';
    }
    return basePlan;
  }

  if (overridePlan === 'reset_to_dev_unlimited') {
    return 'lifetime';
  }

  const activeOverride = isPlanOverride(overridePlan)
    ? overridePlan
    : getDevPlanOverride(user?.id);

  if (activeOverride) {
    return activeOverride;
  }

  return 'lifetime';
}

export interface EffectiveEntitlements {
  effectivePlan: Plan;
  isDeveloper: boolean;
  isOverrideActive: boolean;
  overridePlan: PlanOverride | null;
  forcedModel: ForcedModel;
  aiStreamsUnlimited: boolean;
  unlimitedDuration: boolean;
  ocrScreenshots: boolean;
  desktopSync: boolean;
  panicShield: boolean;
  mockInterview: boolean;
  resumeParse: boolean;
  hasFeature: (feature: Feature) => boolean;
}

export function getEffectiveEntitlements(
  user: MinimalRoleUser | null | undefined,
  overridePlan?: PlanOverride | 'reset_to_dev_unlimited' | null
): EffectiveEntitlements {
  const isDeveloper = hasDeveloperAccess(user);
  const storedOverride = isDeveloper && user?.id ? getDevPlanOverride(user.id) : null;
  const effectiveOverride =
    isDeveloper && overridePlan !== 'reset_to_dev_unlimited'
      ? isPlanOverride(overridePlan)
        ? overridePlan
        : storedOverride
      : null;

  const effectivePlan = resolveEffectivePlan(user, overridePlan);
  const forcedModel = isDeveloper && user?.id ? getDevForcedModel(user.id) : 'auto';
  const isPaidProOrLifetime = effectivePlan === 'pro' || effectivePlan === 'lifetime';

  return {
    effectivePlan,
    isDeveloper,
    isOverrideActive: isDeveloper && effectiveOverride !== null,
    overridePlan: effectiveOverride,
    forcedModel,
    aiStreamsUnlimited: isPaidProOrLifetime || can(effectivePlan, 'unlimited_questions'),
    unlimitedDuration: isPaidProOrLifetime,
    ocrScreenshots: can(effectivePlan, 'screenshot_ai'),
    desktopSync: isPaidProOrLifetime || effectivePlan === 'emergency',
    panicShield: can(effectivePlan, 'panic_shield'),
    mockInterview: can(effectivePlan, 'mock_interview'),
    resumeParse: can(effectivePlan, 'resume_parse'),
    hasFeature: (feature: Feature) => can(effectivePlan, feature),
  };
}

/**
 * Extracts session token exclusively from the trusted HttpOnly session cookie or Bearer header.
 */
export function extractSessionToken(req: NextRequest): string | null {
  const cookieToken = req.cookies.get('ghostboard_session')?.value?.trim();
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.get('authorization');
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerToken = match?.[1]?.trim();
    if (bearerToken) return bearerToken;
  }

  return null;
}

/**
 * Strict same-origin check for /api/dev/** endpoints.
 * Rejects cross-site requests and third-party origins (e.g. external web tabs).
 */
export function validateDevOrigin(req: NextRequest): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  if (!validateOrigin(req)) {
    return false;
  }

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = req.headers.get('host') || req.nextUrl.host;
      const isLocalOrigin =
        originHost.startsWith('localhost') || originHost.startsWith('127.0.0.1');
      if (expectedHost && originHost === expectedHost) {
        return true;
      }
      if (process.env.NODE_ENV !== 'production' && isLocalOrigin) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  return true;
}

export type RequireDeveloperResult =
  | { ok: true; user: DbUser; token: string }
  | { ok: false; response: NextResponse };

function forbiddenResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Forbidden' },
    {
      status: 403,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

/**
 * Route guard for /api/dev/** endpoints.
 * Enforces Origin validation, rate limiting, and authenticated session + RBAC role lookup
 * against PostgreSQL/L1 cache. Returns generic 403 Forbidden to non-developers without
 * leaking privileged route state or trusting client-forged headers/query params.
 */
export async function requireDeveloper(
  req: NextRequest
): Promise<RequireDeveloperResult> {
  if (!validateDevOrigin(req)) {
    return { ok: false, response: forbiddenResponse() };
  }

  const rateLimit = await checkRateLimit(req, 60, 60_000, 'dev_api');
  if (!rateLimit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Too many requests' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimit.retryAfterSec),
            'Cache-Control': 'no-store',
          },
        }
      ),
    };
  }

  const token = extractSessionToken(req);
  if (!token) {
    return { ok: false, response: forbiddenResponse() };
  }

  const user = await getSessionUser(token);
  if (!hasDeveloperAccess(user)) {
    return { ok: false, response: forbiddenResponse() };
  }

  const devUser = user as DbUser;
  await hydrateDevOverridesFromRedis(devUser.id);
  if (req.nextUrl?.pathname?.startsWith('/api/dev/telemetry')) {
    await hydrateDesktopFleetFromRedis();
  }
  hydrateDevOverridesFromCookies(
    devUser.id,
    req.cookies.get(DEV_PLAN_OVERRIDE_COOKIE)?.value,
    req.cookies.get(DEV_FORCED_MODEL_COOKIE)?.value
  );

  return { ok: true, user: devUser, token };
}

/**
 * Resolves the authenticated developer/admin user inside Next.js Server Components
 * using the HttpOnly `ghostboard_session` cookie. Never falls back to headers/query params.
 */
export async function getServerDeveloperUser(): Promise<DbUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('ghostboard_session')?.value?.trim();
    if (!token) return null;

    const user = await getSessionUser(token);
    if (!hasDeveloperAccess(user) || !user) return null;

    await hydrateDevOverridesFromRedis(user.id);
    hydrateDevOverridesFromCookies(
      user.id,
      cookieStore.get(DEV_PLAN_OVERRIDE_COOKIE)?.value,
      cookieStore.get(DEV_FORCED_MODEL_COOKIE)?.value
    );

    return user;
  } catch {
    return null;
  }
}
