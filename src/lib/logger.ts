/**
 * Structured Logger for Ghostboard (Backend & Web).
 *
 * Requirements:
 * - Zero heavy native dependencies (isomorphic).
 * - Production: Single-line JSON compliant with Google Cloud Logging schema:
 *     { severity: 'INFO' | 'WARNING' | 'ERROR' | 'DEBUG', message, timestamp, context, error }
 * - Development: Human-friendly formatted output.
 * - Test: Silent by default (or governed by LOG_LEVEL) to prevent test runner pollution.
 * - Automatic recursive redaction of sensitive metadata keys, inline key patterns, and Error objects.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type GcpSeverity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR';

export interface LogEntry {
  severity: GcpSeverity;
  message: string;
  timestamp: string;
  context?: Record<string, unknown>;
  error?: Record<string, unknown> | string;
}

const SENSITIVE_KEY_REGEX =
  /(?:password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie|credential|private[_-]?key|cardtoken|reset[_-]?token|session[_-]?token|access[_-]?key|refresh[_-]?token|webhook[_-]?secret|client[_-]?secret|x-goog-api-key|x-elevenlabs-key|x-token|x-sign)/i;
const REDACTED = '[REDACTED]';

const INLINE_SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, replacement: 'Bearer [REDACTED]' },
  { regex: /\bToken\s+[A-Za-z0-9._~+/=-]{8,}/gi, replacement: 'Token [REDACTED]' },
  { regex: /\bsk_(?:live|test)_[A-Za-z0-9]{10,}/g, replacement: 'sk_[REDACTED]' },
  { regex: /\bpk_(?:live|test)_[A-Za-z0-9]{10,}/g, replacement: 'pk_[REDACTED]' },
  { regex: /\bwhsec_[A-Za-z0-9]{10,}/g, replacement: 'whsec_[REDACTED]' },
  { regex: /\bAIza[0-9A-Za-z\-_]{20,}/g, replacement: 'AIza[REDACTED]' },
  { regex: /\bre_[A-Za-z0-9_]{16,}/g, replacement: 're_[REDACTED]' },
  { regex: /\bgsk_[A-Za-z0-9_]{16,}/g, replacement: 'gsk_[REDACTED]' },
  { regex: /(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, replacement: '$1[REDACTED]$2' },
  { regex: /(rediss?:\/\/[^:\s]*:)[^@\s]+(@)/gi, replacement: '$1[REDACTED]$2' },
  { regex: /(x-goog-api-key['":\s=]+)[^\s"',}]+/gi, replacement: '$1[REDACTED]' },
];

export function redactStringSecrets(input: string): string {
  let out = input;
  for (const { regex, replacement } of INLINE_SECRET_PATTERNS) {
    out = out.replace(regex, replacement);
  }
  return out;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const GCP_SEVERITY_MAP: Record<LogLevel, GcpSeverity> = {
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
};

function safeJsonStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val));
}

/**
 * Safely deep-redacts sensitive keys and inline token patterns in objects, Errors, maps, and arrays
 * without cyclic reference crashes while preserving shared non-circular references.
 */
export function redactSecrets<T>(data: T, activeStack = new Set<object>()): T {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data === 'string') {
    return redactStringSecrets(data) as unknown as T;
  }

  if (typeof data === 'bigint') {
    return data.toString() as unknown as T;
  }

  if (typeof data !== 'object') {
    return data;
  }

  if (data instanceof Date) {
    return data.toISOString() as unknown as T;
  }

  if (data instanceof RegExp) {
    return data.toString() as unknown as T;
  }

  if (activeStack.has(data as object)) {
    return '[Circular]' as unknown as T;
  }

  activeStack.add(data as object);
  try {
    if (Array.isArray(data)) {
      return data.map((item) => redactSecrets(item, activeStack)) as unknown as T;
    }

    if (data instanceof Map) {
      const entries: Record<string, unknown> = {};
      for (const [k, v] of data.entries()) {
        const keyStr = String(k);
        entries[keyStr] = SENSITIVE_KEY_REGEX.test(keyStr)
          ? REDACTED
          : redactSecrets(v, activeStack);
      }
      return entries as unknown as T;
    }

    if (data instanceof Set) {
      return Array.from(data.values()).map((v) => redactSecrets(v, activeStack)) as unknown as T;
    }

    if (data instanceof Error) {
      const redactedError: Record<string, unknown> = {
        name: data.name,
        message: redactStringSecrets(data.message || ''),
      };
      if (data.stack) {
        redactedError.stack = redactStringSecrets(data.stack);
      }
      const errWithCause = data as Error & { cause?: unknown };
      if (errWithCause.cause !== undefined) {
        redactedError.cause = redactSecrets(errWithCause.cause, activeStack);
      }
      for (const [key, val] of Object.entries(data as unknown as Record<string, unknown>)) {
        if (key === 'name' || key === 'message' || key === 'stack' || key === 'cause') continue;
        redactedError[key] = SENSITIVE_KEY_REGEX.test(key)
          ? REDACTED
          : redactSecrets(val, activeStack);
      }
      return redactedError as unknown as T;
    }

    const redactedObj: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        redactedObj[key] = REDACTED;
      } else {
        redactedObj[key] = redactSecrets(val, activeStack);
      }
    }

    return redactedObj as T;
  } finally {
    activeStack.delete(data as object);
  }
}

function serializeError(err: unknown): Record<string, unknown> | string {
  if (err instanceof Error || (typeof err === 'object' && err !== null)) {
    return redactSecrets(err) as Record<string, unknown>;
  }
  return redactStringSecrets(String(err));
}

export class Logger {
  private baseContext: Record<string, unknown>;

  constructor(baseContext: Record<string, unknown> = {}) {
    this.baseContext = baseContext;
  }

  /**
   * Spawns a child logger inheriting base context metadata (e.g. component, service, requestId).
   */
  public child(extraContext: Record<string, unknown>): Logger {
    return new Logger({
      ...this.baseContext,
      ...extraContext,
    });
  }

  public debug(message: string, context?: Record<string, unknown>, error?: unknown): void {
    this.log('debug', message, context, error);
  }

  public info(message: string, context?: Record<string, unknown>, error?: unknown): void {
    this.log('info', message, context, error);
  }

  public warn(message: string, context?: Record<string, unknown>, error?: unknown): void {
    this.log('warn', message, context, error);
  }

  public error(message: string, context?: Record<string, unknown>, error?: unknown): void {
    this.log('error', message, context, error);
  }

  private isLevelActive(level: LogLevel): boolean {
    const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    const configuredLevel = process.env.LOG_LEVEL?.toLowerCase() as LogLevel | undefined;

    if (configuredLevel && LEVEL_WEIGHT[configuredLevel] !== undefined) {
      return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[configuredLevel];
    }

    // In tests without an explicit LOG_LEVEL, keep output silent to preserve clean reporter
    if (isTest) {
      return false;
    }

    const isProd = process.env.NODE_ENV === 'production';
    const defaultLevel: LogLevel = isProd ? 'info' : 'debug';
    return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[defaultLevel];
  }

  private log(level: LogLevel, message: string, context?: Record<string, unknown>, error?: unknown): void {
    if (!this.isLevelActive(level)) {
      return;
    }

    const isProd = process.env.NODE_ENV === 'production';
    const timestamp = new Date().toISOString();
    const severity = GCP_SEVERITY_MAP[level];
    const safeMessage = redactStringSecrets(message);

    const mergedContext = {
      ...this.baseContext,
      ...(context || {}),
    };

    const hasContext = Object.keys(mergedContext).length > 0;
    const sanitizedContext = hasContext ? (redactSecrets(mergedContext) as Record<string, unknown>) : undefined;
    const sanitizedError = error !== undefined ? serializeError(error) : undefined;

    if (isProd) {
      const entry: LogEntry = {
        severity,
        message: safeMessage,
        timestamp,
        ...(sanitizedContext ? { context: sanitizedContext } : {}),
        ...(sanitizedError !== undefined ? { error: sanitizedError } : {}),
      };
      const jsonLine = safeJsonStringify(entry);
      if (level === 'error') {
        console.error(jsonLine);
      } else if (level === 'warn') {
        console.warn(jsonLine);
      } else {
        console.log(jsonLine);
      }
    } else {
      const prefix = `[${timestamp}] [${severity}]`;
      const contextStr = sanitizedContext ? ` ${safeJsonStringify(sanitizedContext)}` : '';
      const fullMsg = `${prefix} ${safeMessage}${contextStr}`;

      if (level === 'error') {
        if (sanitizedError !== undefined) {
          console.error(fullMsg, sanitizedError);
        } else {
          console.error(fullMsg);
        }
      } else if (level === 'warn') {
        if (sanitizedError !== undefined) {
          console.warn(fullMsg, sanitizedError);
        } else {
          console.warn(fullMsg);
        }
      } else if (sanitizedError !== undefined) {
        console.log(fullMsg, sanitizedError);
      } else {
        console.log(fullMsg);
      }
    }
  }
}

export const logger = new Logger();
