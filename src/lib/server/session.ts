import crypto from 'crypto';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'sessionSecret' });

export const MIN_SESSION_SECRET_LENGTH = 32;
const DEV_FALLBACK_SECRET = 'ghostboard-dev-insecure-session-secret-32-chars-minimum';

const PLACEHOLDER_SECRET_MARKERS = [
  'placeholder',
  'change_in_prod',
  'changeme',
  'dev-insecure',
  'ghostboard_local',
  'your-secret',
  'your_secret',
  'not_for_production',
  'dummy',
];

export function isPlaceholderSessionSecret(secret: string): boolean {
  const lower = secret.trim().toLowerCase();
  if (!lower) return true;
  if (PLACEHOLDER_SECRET_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }
  // Reject trivial single-character or ultra-low-entropy repetition (e.g. "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
  const uniqueChars = new Set(lower).size;
  if (uniqueChars < 5) {
    return true;
  }
  return false;
}

export interface SessionSecretValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates whether a SESSION_SECRET meets the high-entropy requirement (>= 32 characters)
 * and is not a known placeholder string.
 */
export function validateSessionSecret(
  secret: string | undefined = process.env.SESSION_SECRET
): SessionSecretValidationResult {
  if (!secret || typeof secret !== 'string') {
    return {
      valid: false,
      error: 'SESSION_SECRET environment variable is missing or empty',
    };
  }

  const trimmed = secret.trim();
  if (trimmed.length < MIN_SESSION_SECRET_LENGTH) {
    return {
      valid: false,
      error: `SESSION_SECRET is too short (${trimmed.length} chars). Minimum length is ${MIN_SESSION_SECRET_LENGTH} characters.`,
    };
  }

  if (isPlaceholderSessionSecret(trimmed)) {
    return {
      valid: false,
      error: 'SESSION_SECRET appears to be a placeholder or low-entropy string. Generate a random 32+ character secret.',
    };
  }

  return { valid: true };
}

/**
 * Asserts that SESSION_SECRET is valid.
 * In production (NODE_ENV === 'production'), throws an error if missing, < 32 characters, or placeholder.
 * In development or test, issues a warning if using the fallback.
 */
export function assertSessionSecretValid(
  env: NodeJS.ProcessEnv = process.env
): void {
  const isProd = env.NODE_ENV === 'production';
  const validation = validateSessionSecret(env.SESSION_SECRET);

  if (!validation.valid) {
    if (isProd) {
      throw new Error(`[FATAL] Production SESSION_SECRET validation failed: ${validation.error}`);
    } else {
      log.warn(`Development mode: ${validation.error}. Using fallback secret.`);
    }
  }
}

/**
 * Returns the active session secret.
 * In production, strictly requires a configured non-placeholder secret (>= 32 chars).
 * In dev/test, falls back to the constant default.
 */
export function getSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.SESSION_SECRET?.trim();
  if (secret && secret.length >= MIN_SESSION_SECRET_LENGTH && !(env.NODE_ENV === 'production' && isPlaceholderSessionSecret(secret))) {
    return secret;
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('[FATAL] Cannot retrieve SESSION_SECRET: not set, insecure, or placeholder in production');
  }

  return DEV_FALLBACK_SECRET;
}

/**
 * Cryptographically signs a session payload using HMAC-SHA256
 */
export function signSessionPayload(payload: string, secret?: string): string {
  const key = secret || getSessionSecret();
  return crypto.createHmac('sha256', key).update(payload).digest('hex');
}

/**
 * Verifies HMAC-SHA256 signature using strict hex validation and timing-safe comparison
 */
export function verifySessionSignature(
  payload: string,
  signature: string,
  secret?: string
): boolean {
  try {
    if (!signature || typeof signature !== 'string') return false;
    const key = secret || getSessionSecret();
    const expected = crypto.createHmac('sha256', key).update(payload).digest('hex');
    if (signature.length !== expected.length || !/^[0-9a-f]+$/i.test(signature)) {
      return false;
    }
    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}
