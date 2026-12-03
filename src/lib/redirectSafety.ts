/**
 * redirectSafety.ts
 * Centralised open-redirect & token-exfiltration guards (Sprint 1 security hardening).
 *
 * - `sanitizeRelativePath` — only same-origin relative paths are accepted for `from`
 *   style post-login redirects. Protocol-relative (`//evil.com`), backslash tricks
 *   (`/\evil.com`), absolute URLs, `javascript:` and control characters are rejected.
 * - `isSafeDesktopRedirectUri` — desktop OAuth `redirect_uri` may ONLY be an explicit
 *   loopback HTTP URL with a port (`http://127.0.0.1:<port>/…`, `http://localhost:<port>/…`)
 *   or one of the registered custom desktop schemes (`ghostboard://`, `copilot://`).
 *   Any external HTTP(S) host is rejected, so session tokens can never be shipped
 *   to an attacker-controlled domain.
 */

export const DEFAULT_POST_LOGIN_PATH = '/profile';
export const ALLOWED_DESKTOP_SCHEMES = ['ghostboard:', 'copilot:'] as const;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * Returns `from` when it is a safe same-origin relative path, otherwise `fallback`.
 */
export function sanitizeRelativePath(
  from: string | null | undefined,
  fallback: string = DEFAULT_POST_LOGIN_PATH
): string {
  if (typeof from !== 'string' || from.length === 0 || from.length > 2048) return fallback;
  if (CONTROL_CHARS.test(from)) return fallback;
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) return fallback;
  // Browsers normalise backslashes to forward slashes; reject any backslash outright.
  if (from.includes('\\')) return fallback;
  return from;
}

/** Boolean variant of {@link sanitizeRelativePath}. */
export function isSafeRelativePath(from: string | null | undefined): boolean {
  return typeof from === 'string' && sanitizeRelativePath(from, '') === from && from !== '';
}

/**
 * Strict allow-list validation for desktop OAuth `redirect_uri` values.
 */
export function isSafeDesktopRedirectUri(uri: string | null | undefined): boolean {
  if (typeof uri !== 'string' || uri.length === 0 || uri.length > 2048) return false;
  if (CONTROL_CHARS.test(uri) || uri.includes('\\')) return false;
  // Protocol-relative / scheme-less values are never allowed.
  if (uri.startsWith('//') || uri.startsWith('/')) return false;

  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }

  const protocol = parsed.protocol.toLowerCase();
  if ((ALLOWED_DESKTOP_SCHEMES as readonly string[]).includes(protocol)) {
    // Custom schemes must not smuggle credentials.
    return !parsed.username && !parsed.password;
  }

  if (protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  // Explicit port is required for loopback redirects.
  if (!parsed.port) return false;
  const port = Number(parsed.port);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/** Returns the URI if it passes {@link isSafeDesktopRedirectUri}, otherwise `null`. */
export function sanitizeDesktopRedirectUri(uri: string | null | undefined): string | null {
  return isSafeDesktopRedirectUri(uri) ? (uri as string) : null;
}

/**
 * Builds a desktop callback URL by appending properly encoded query params to a
 * validated redirect URI. Returns `null` if the URI is not on the allow-list.
 */
export function buildDesktopRedirect(
  uri: string | null | undefined,
  params: Record<string, string | null | undefined>
): string | null {
  const safe = sanitizeDesktopRedirectUri(uri);
  if (!safe) return null;
  const url = new URL(safe);
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined) url.searchParams.set(k, v);
  }
  return url.toString();
}
