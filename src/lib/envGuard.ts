import { validateSessionSecret } from './server/session';
import { logger } from './logger';

/**
 * Production environment guard (fail-fast).
 *
 * Rule of thumb: in `development` / `test` we may silently degrade to in-memory stores and
 * simulators; in `production` we must NEVER silently lose data or fake payments/emails.
 */

const log = logger.child({ component: 'envGuard' });

export class EnvConfigError extends Error {
  readonly code = 'ENV_CONFIG_ERROR';
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'EnvConfigError';
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production';
}

/** In-memory DB (users/sessions/history/payments) is allowed outside production or with ALLOW_MEMORY_DB=true. */
export function isMemoryDbAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isProduction(env) || env.ALLOW_MEMORY_DB === 'true';
}

/** Payment simulator & mocked emails are strictly gated behind ENABLE_PROD_SIMULATOR=true in production. */
export function isProdSimulatorAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isProduction(env)) {
    return env.ENABLE_PROD_SIMULATOR === 'true';
  }
  if (env.ENABLE_PROD_SIMULATOR === 'true' || env.NEXT_PUBLIC_QA_MODE === 'true') {
    return true;
  }
  if (env.NODE_ENV === 'test') {
    return true;
  }
  return false;
}

export function isRedisConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

/** Throws if the in-memory DB would be used in production (missing DATABASE_URL). */
export function assertMemoryDbAllowed(context = 'database'): void {
  if (!isMemoryDbAllowed()) {
    throw new EnvConfigError(
      `[envGuard] In-memory ${context} fallback is disabled in production: DATABASE_URL is not set. ` +
        'Configure DATABASE_URL (PostgreSQL) or set ALLOW_MEMORY_DB=true to explicitly accept data loss.'
    );
  }
}

/**
 * Call from a Prisma `catch` block that would otherwise fall back to memory.
 * In production (without ALLOW_MEMORY_DB) it rethrows as a critical error so no user data is lost silently.
 * "Record not found" (P2025) is a normal outcome and is not treated as an outage.
 */
export function failDbInProduction(err: unknown): void {
  if (isMemoryDbAllowed()) return;
  if ((err as { code?: string } | null)?.code === 'P2025') return;
  const msg = err instanceof Error ? err.message : String(err);
  throw new EnvConfigError(
    `[envGuard] Database operation failed in production; refusing to fall back to in-memory storage: ${msg}`,
    { cause: err }
  );
}

export function assertSimulatorAllowed(feature: string): void {
  if (!isProdSimulatorAllowed()) {
    throw new EnvConfigError(
      `[envGuard] ${feature} is disabled in production. Configure the real provider ` +
        '(STRIPE_SECRET_KEY / RESEND_API_KEY) or set ENABLE_PROD_SIMULATOR=true to explicitly allow simulation.'
    );
  }
}

export interface EnvValidationResult {
  ok: boolean;
  missing: string[];
  warnings: string[];
}

/**
 * Validates critical security environment variables (SESSION_SECRET length/placeholder,
 * ADMIN_PASSWORD/ADMIN_SECRET length, NEXT_PUBLIC_APP_URL, CRON_SECRET).
 */
export function validateCriticalSecurityEnv(env: NodeJS.ProcessEnv = process.env): {
  ok: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isProduction(env)) return { ok: true, errors, warnings };

  const sessionCheck = validateSessionSecret(env.SESSION_SECRET);
  if (!sessionCheck.valid) {
    errors.push(sessionCheck.error || 'Invalid SESSION_SECRET');
  }

  const adminPass = (env.ADMIN_PASSWORD || env.ADMIN_SECRET || '').trim();
  if (!adminPass) {
    warnings.push('ADMIN_PASSWORD (or ADMIN_SECRET) is not set: admin panel login is disabled');
  } else if (adminPass.length < 16) {
    warnings.push('ADMIN_PASSWORD is shorter than 16 characters and will be rejected in production');
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  if (!appUrl || appUrl.includes('localhost') || appUrl.includes('127.0.0.1')) {
    warnings.push('NEXT_PUBLIC_APP_URL is missing or points to localhost in production');
  }

  if (!env.CRON_SECRET?.trim()) {
    warnings.push('CRON_SECRET is not set: /api/cron/retention is locked down');
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Validates infrastructure env for production. Only meaningful when NODE_ENV === 'production'. */
export function validateProductionEnv(env: NodeJS.ProcessEnv = process.env): EnvValidationResult {
  const missing: string[] = [];
  const warnings: string[] = [];
  if (!isProduction(env)) return { ok: true, missing, warnings };

  if (!env.DATABASE_URL && env.ALLOW_MEMORY_DB !== 'true') missing.push('DATABASE_URL');
  if (!env.UPSTASH_REDIS_REST_URL) missing.push('UPSTASH_REDIS_REST_URL');
  if (!env.UPSTASH_REDIS_REST_TOKEN) missing.push('UPSTASH_REDIS_REST_TOKEN');

  const security = validateCriticalSecurityEnv(env);
  if (!security.ok) {
    warnings.push(...security.errors);
  }
  warnings.push(...security.warnings);

  const hasBillingProvider = Boolean(
    (env.STRIPE_SECRET_KEY && env.STRIPE_SECRET_KEY.trim().startsWith('sk_')) ||
      env.MONOBANK_TOKEN?.trim() ||
      (env.LEMONSQUEEZY_API_KEY?.trim() && env.LEMONSQUEEZY_STORE_ID?.trim())
  );
  if (!hasBillingProvider) {
    warnings.push('No payment provider configured (STRIPE_SECRET_KEY / MONOBANK_TOKEN / LEMONSQUEEZY_API_KEY): checkout will return 503');
  }

  if (env.ENABLE_PROD_SIMULATOR !== 'true') {
    if (!env.RESEND_API_KEY) warnings.push('RESEND_API_KEY is not set: emails will return a configuration error');
  }
  for (const key of ['GEMINI_API_KEY', 'DEEPGRAM_API_KEY', 'STRIPE_WEBHOOK_SECRET']) {
    if (!env[key]) warnings.push(`${key} is not set`);
  }
  return { ok: missing.length === 0, missing, warnings };
}

/** Throws EnvConfigError when required production infrastructure or critical security env is missing/invalid. */
export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  const { ok, missing, warnings } = validateProductionEnv(env);
  const security = validateCriticalSecurityEnv(env);
  warnings.forEach((w) => log.warn(`[envGuard] ${w}`));
  if (!ok) {
    throw new EnvConfigError(`[envGuard] Missing required production environment variables: ${missing.join(', ')}`);
  }
  if (!security.ok) {
    throw new EnvConfigError(`[envGuard] Critical production security env invalid: ${security.errors.join('; ')}`);
  }
}
