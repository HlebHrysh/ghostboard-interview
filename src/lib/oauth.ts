import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { signSessionPayload, verifySessionSignature } from '@/lib/server/session';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'oauth' });

export interface OAuthStatePayload {
  state: string;
  provider: 'google' | 'github';
  destination: string;
  role?: string;
  timestamp: number;
  client?: 'web' | 'desktop';
  redirectUri?: string;
  desktopState?: string;
  handshake?: string;
}

const OAUTH_COOKIE_NAME = 'ghostboard_oauth_session';

export function sanitizeRelativeRedirectPath(dest?: string | null, fallback = '/interview'): string {
  if (!dest || typeof dest !== 'string') return fallback;
  const trimmed = dest.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

/**
 * Resolves the application base URL accurately across Docker, Cloud Run, Vercel, and local development.
 */
export function getAppBaseUrl(req: NextRequest): string {
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const hasProdConfiguredUrl = Boolean(
    configuredAppUrl &&
      !configuredAppUrl.includes('localhost') &&
      !configuredAppUrl.includes('127.0.0.1')
  );

  // In production, always prefer the canonical configured app URL to prevent Host header poisoning
  if (process.env.NODE_ENV === 'production' && hasProdConfiguredUrl && configuredAppUrl) {
    return configuredAppUrl.replace(/\/$/, '');
  }

  const trustProxy =
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true' ||
    process.env.NODE_ENV !== 'production';

  const rawHost =
    (trustProxy ? req.headers.get('x-forwarded-host') : null) ||
    req.headers.get('host') ||
    req.nextUrl.host;

  const firstHost = rawHost ? rawHost.split(',')[0].trim() : '';
  const isValidHost = /^[a-z0-9.-]+(:\d{1,5})?$/i.test(firstHost);

  if (!isValidHost) {
    return req.nextUrl.origin.replace(/\/$/, '');
  }

  const hostname = firstHost.replace(/:\d+$/, '').toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';

  // If testing locally, always preserve local host & port
  if (isLocal) {
    return `http://${firstHost}`.replace(/\/$/, '');
  }

  // 1. Explicit configured production URL
  if (hasProdConfiguredUrl && configuredAppUrl) {
    return configuredAppUrl.replace(/\/$/, '');
  }

  // 2. Derive from reverse-proxy forwarding headers (e.g., Google Cloud Run, Cloudflare, NGINX)
  const rawProto = (trustProxy ? req.headers.get('x-forwarded-proto') : null) || 'https';
  const forwardedProto = rawProto.split(',')[0].trim().toLowerCase();
  const safeProto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';

  return `${safeProto}://${firstHost}`.replace(/\/$/, '');
}

/**
 * Checks if credentials for the given OAuth provider are set.
 */
export function isOAuthProviderConfigured(provider: 'google' | 'github'): boolean {
  if (provider === 'google') {
    return Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && 
      process.env.GOOGLE_CLIENT_SECRET?.trim()
    );
  }
  if (provider === 'github') {
    return Boolean(
      process.env.GITHUB_CLIENT_ID?.trim() && 
      process.env.GITHUB_CLIENT_SECRET?.trim()
    );
  }
  return false;
}

/**
 * Generates an OAuth state and sets a secure httpOnly cookie to prevent CSRF.
 */
export function createOAuthState(
  provider: 'google' | 'github',
  destination: string = '/interview',
  role?: string,
  client?: 'web' | 'desktop',
  redirectUri?: string,
  desktopState?: string,
  handshake?: string
): { state: string; setCookie: (res: NextResponse) => void } {
  const stateRandom = crypto.randomBytes(24).toString('hex');
  const payload: OAuthStatePayload = {
    state: stateRandom,
    provider,
    destination: sanitizeRelativeRedirectPath(destination, '/interview'),
    role: role || undefined,
    client: client || 'web',
    redirectUri: redirectUri || undefined,
    desktopState: desktopState || undefined,
    handshake: handshake || undefined,
    timestamp: Date.now(),
  };

  const serialized = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = signSessionPayload(`oauth:${serialized}`);
  const signedCookieValue = `${serialized}.${signature}`;

  return {
    state: stateRandom,
    setCookie: (res: NextResponse) => {
      res.cookies.set(OAUTH_COOKIE_NAME, signedCookieValue, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 10 * 60, // 10 minutes
        path: '/',
      });
    },
  };
}

/**
 * Validates the state parameter returned by the OAuth callback against the HMAC-signed stored cookie.
 */
export function validateOAuthState(
  req: NextRequest,
  returnedState: string | null,
  expectedProvider?: 'google' | 'github'
): { valid: boolean; payload?: OAuthStatePayload } {
  if (!returnedState || typeof returnedState !== 'string') return { valid: false };

  const cookie = req.cookies.get(OAUTH_COOKIE_NAME)?.value;
  if (!cookie) return { valid: false };

  const dotIdx = cookie.lastIndexOf('.');
  if (dotIdx <= 0) return { valid: false };

  const serialized = cookie.slice(0, dotIdx);
  const signature = cookie.slice(dotIdx + 1);
  if (!serialized || !signature || !verifySessionSignature(`oauth:${serialized}`, signature)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(serialized, 'base64url').toString('utf8')) as OAuthStatePayload;

    if (expectedProvider && decoded.provider !== expectedProvider) {
      return { valid: false };
    }

    const expectedHash = crypto.createHash('sha256').update(String(decoded.state || '')).digest();
    const returnedHash = crypto.createHash('sha256').update(returnedState).digest();
    const isStateMatch = crypto.timingSafeEqual(expectedHash, returnedHash);
    const now = Date.now();
    const isNotExpired =
      typeof decoded.timestamp === 'number' &&
      decoded.timestamp <= now + 60_000 &&
      now - decoded.timestamp < 15 * 60 * 1000;

    if (isStateMatch && isNotExpired) {
      decoded.destination = sanitizeRelativeRedirectPath(decoded.destination, '/interview');
      return { valid: true, payload: decoded };
    }
  } catch (err) {
    log.error('Failed to parse OAuth state cookie', undefined, err);
  }

  return { valid: false };
}

/**
 * Clears the temporary OAuth state cookie upon flow completion.
 */
export function clearOAuthCookie(res: NextResponse): void {
  res.cookies.set(OAUTH_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
}
