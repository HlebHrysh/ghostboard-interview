/**
 * apiClient.ts
 * Unified Ghostboard Desktop API Client with Auto-detection & Auth Management.
 * 
 * Capabilities:
 * - Smart auto-detection of active backend port (3000 vs 3001 vs production https://ghostboard.ai)
 * - Automatic injection of Authorization: Bearer <token> from OS Keyring / token store
 * - credentials: 'include' & x-ghostboard-client: 'desktop-app' header attachments
 * - Resilient AbortController timeouts for health probing (<600ms)
 * - Methods for auth handshake, user profile, real-time sync, and desktop fleet heartbeat
 */

import { getAccessToken, isTauriEnvironment } from './tauriBridge';

export interface UserProfileData {
  id: string;
  email: string;
  name?: string | null;
  plan: string;
  role?: string | null;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user?: UserProfileData | null;
  error?: string;
}

export interface DesktopHandshakeInitResponse {
  success: boolean;
  handshakeId: string;
  expiresAt: number;
  loginUrl: string;
  signupUrl: string;
  error?: string;
}

export interface DesktopHandshakePollResponse {
  ready: boolean;
  token?: string;
  user?: UserProfileData;
  error?: string;
  code?: string;
}

let activeBaseUrl: string | null = null;
let memoryAuthToken: string | null = null;
let detectionPromise: Promise<string> | null = null;

const STORAGE_URL_KEY = 'ghostboard_backend_url';
const STORAGE_TOKEN_KEY = 'ghostboard_desktop_token';
const PROD_CLOUD_URL = 'https://ghostboard.ai';

/**
 * Fast ping check with timeout
 */
async function probeHealth(url: string, timeoutMs = 600): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const cleanUrl = url.replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/api/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'x-ghostboard-client': 'desktop-app',
      },
    });
    clearTimeout(timeout);
    if (res.ok) return true;
    // In dev mode, accept degraded health response (e.g. Postgres offline while memory fallback is ready)
    if (res.status === 503) {
      const data = await res.json().catch(() => null);
      if (data && (data.status === 'healthy' || data.status === 'degraded' || data.services)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/** True when running under `tauri dev` / `vite` (never talk to production auth there). */
export const IS_DEV_MODE: boolean = Boolean(
  (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV
);

const DEV_FALLBACK_URL = 'http://localhost:3001';
let backendOffline = false;

/** True if the last detection found no reachable backend (dev mode only). */
export function isBackendOffline(): boolean {
  return backendOffline;
}

function isProdUrl(url: string | null | undefined): boolean {
  return Boolean(url && url.includes('ghostboard.ai'));
}

function isLocalUrl(url: string | null | undefined): boolean {
  return Boolean(url && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url));
}

function getEnvConfiguredUrl(): string | null {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  const raw =
    typeof meta !== 'undefined'
      ? meta.env?.VITE_API_URL || meta.env?.VITE_BACKEND_URL || meta.env?.GHOSTBOARD_API_URL
      : undefined;
  if (!raw || !raw.trim()) return null;
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Autodetects the available backend URL.
 * Dev mode order: VITE_API_URL (non-production) → same-origin Vite proxy (/api) → :3001 → :3000.
 * In dev mode production (https://ghostboard.ai) is NEVER used; if nothing answers we flag the
 * backend as offline and return the local default WITHOUT caching it, so the next call re-probes.
 * Release builds resolve VITE_API_URL / GHOSTBOARD_API_URL or fall back strictly to production cloud.
 */
export async function detectBackendUrl(forceRefresh = false): Promise<string> {
  if (activeBaseUrl && !forceRefresh) {
    return activeBaseUrl;
  }

  if (detectionPromise && !forceRefresh) {
    return detectionPromise;
  }

  detectionPromise = (async () => {
    const envUrl = getEnvConfiguredUrl();
    const envAllowed = envUrl && !(IS_DEV_MODE && isProdUrl(envUrl)) && (IS_DEV_MODE || !isLocalUrl(envUrl));
    if (envAllowed && (await probeHealth(envUrl, 1000))) {
      activeBaseUrl = envUrl;
      backendOffline = false;
      persistBaseUrl(envUrl);
      return envUrl;
    }

    if (IS_DEV_MODE) {
      // Same-origin Vite dev proxy (auto-routes /api to whichever of :3000/:3001 is alive; no CORS)
      if (
        typeof window !== 'undefined' &&
        window.location?.hostname === 'localhost' &&
        window.location.port === '5173' &&
        (await probeHealth(window.location.origin, 700))
      ) {
        activeBaseUrl = window.location.origin;
        backendOffline = false;
        persistBaseUrl(activeBaseUrl);
        return activeBaseUrl;
      }

      // Probe local Next.js ports (3000 & 3001) concurrently with a strict 600ms timeout
      const [ok3001, ok3000] = await Promise.all([
        probeHealth('http://localhost:3001', 600),
        probeHealth('http://localhost:3000', 600),
      ]);
      const localMatch = ok3001 ? 'http://localhost:3001' : ok3000 ? 'http://localhost:3000' : null;
      if (localMatch) {
        activeBaseUrl = localMatch;
        backendOffline = false;
        persistBaseUrl(localMatch);
        return localMatch;
      }

      // Browser-only Vite dev fallback
      if (typeof window !== 'undefined' && !isTauriEnvironment() && window.location?.hostname === 'localhost') {
        const proxyCandidate = window.location.origin;
        if (proxyCandidate && (await probeHealth(proxyCandidate, 500))) {
          activeBaseUrl = proxyCandidate;
          backendOffline = false;
          persistBaseUrl(activeBaseUrl);
          return activeBaseUrl;
        }
      }

      // Nothing reachable: stay offline, do not cache, never use production.
      backendOffline = true;
      activeBaseUrl = null;
      return DEV_FALLBACK_URL;
    }

    // Release: previously saved working non-local URL
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage) {
      try {
        const cached = localStorage.getItem(STORAGE_URL_KEY);
        if (cached && !isLocalUrl(cached) && (await probeHealth(cached, 800))) {
          activeBaseUrl = cached;
          return activeBaseUrl;
        }
      } catch {}
    }

    // Release: configured cloud URL or default production cloud fallback
    activeBaseUrl = (envAllowed ? envUrl : null) || PROD_CLOUD_URL;
    persistBaseUrl(activeBaseUrl);
    return activeBaseUrl;
  })();

  const resolved = await detectionPromise;
  detectionPromise = null;
  return resolved;
}

function persistBaseUrl(url: string) {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage) {
    try {
      localStorage.setItem(STORAGE_URL_KEY, url);
    } catch {}
  }
}

/**
 * Returns currently resolved base URL synchronously.
 * In dev mode defaults to localhost:3000 and ignores cached production URLs.
 * In release mode defaults to VITE_API_URL / production cloud and ignores cached localhost URLs.
 */
export function getResolvedBaseUrl(): string {
  if (activeBaseUrl) return activeBaseUrl;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage) {
    try {
      const cached = localStorage.getItem(STORAGE_URL_KEY);
      if (cached) {
        if (IS_DEV_MODE && !isProdUrl(cached)) return cached;
        if (!IS_DEV_MODE && !isLocalUrl(cached)) return cached;
      }
    } catch {}
  }
  const envUrl = getEnvConfiguredUrl();
  if (IS_DEV_MODE) {
    return envUrl && !isProdUrl(envUrl) ? envUrl : DEV_FALLBACK_URL;
  }
  return (envUrl && !isLocalUrl(envUrl) ? envUrl : null) || PROD_CLOUD_URL;
}

/**
 * Overrides or manually updates the active base URL
 */
export function setBaseUrl(url: string): void {
  if (IS_DEV_MODE && isProdUrl(url)) return;
  activeBaseUrl = url.replace(/\/+$/, '');
  persistBaseUrl(activeBaseUrl);
}

/**
 * Resolves full path against current backend base URL
 */
export function resolveApiUrl(path: string, customBase?: string): string {
  const base = (customBase || getResolvedBaseUrl()).replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${cleanPath}`;
}

/**
 * Retrieves the active authentication session token
 */
export async function getAuthToken(): Promise<string | null> {
  if (memoryAuthToken) return memoryAuthToken;

  if (isTauriEnvironment()) {
    try {
      const nativeToken = await getAccessToken();
      if (nativeToken) {
        memoryAuthToken = nativeToken;
        return nativeToken;
      }
    } catch (err) {
      console.debug('[apiClient] Native getAccessToken fallback:', err);
    }
  }

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage) {
    try {
      const stored = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (stored) {
        memoryAuthToken = stored;
        return stored;
      }
    } catch {}
  }

  return null;
}

/**
 * Persists the active session token in memory and local store
 */
export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage) {
    try {
      if (token) {
        localStorage.setItem(STORAGE_TOKEN_KEY, token);
      } else {
        localStorage.removeItem(STORAGE_TOKEN_KEY);
      }
    } catch {}
  }
}

/**
 * Clears authentication token everywhere
 */
export function clearAuthToken(): void {
  setAuthToken(null);
}

/**
 * Unified fetch wrapper with auto-detected backend URL and authentication headers
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string; code?: string }> {
  const baseUrl = await detectBackendUrl();
  if (IS_DEV_MODE && backendOffline) {
    return { ok: false, status: 0, data: null, error: 'BACKEND_OFFLINE' };
  }
  const url = resolveApiUrl(path, baseUrl);
  const token = await getAuthToken();

  const headers: Record<string, string> = {
    'x-ghostboard-client': 'desktop-app',
    ...(options.headers as Record<string, string> || {}),
  };

  if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });

    let data: T | null = null;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json().catch(() => null);
    } else {
      const text = await response.text().catch(() => '');
      data = text as unknown as T;
    }

    if (!response.ok) {
      const errObj = data as { error?: string; code?: string } | null;
      const errMsg = errObj?.error || `HTTP ${response.status}: Request failed`;
      return { ok: false, status: response.status, data, error: errMsg, code: errObj?.code };
    }

    return { ok: true, status: response.status, data };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Network request failed';
    return { ok: false, status: 0, data: null, error: errorMsg };
  }
}

/**
 * Validates the user's session against the real website database (/api/auth/me)
 */
export async function checkAuth(tokenOverride?: string): Promise<AuthMeResponse> {
  const token = tokenOverride || (await getAuthToken());
  if (!token) {
    return { authenticated: false };
  }

  const res = await apiFetch<AuthMeResponse>('/api/auth/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.ok && res.data?.authenticated && res.data.user) {
    return {
      authenticated: true,
      user: res.data.user,
    };
  }

  return {
    authenticated: false,
    error: res.error || 'Authentication verification failed',
  };
}

/**
 * Initializes a new Desktop Handshake session (/api/auth/desktop-init)
 */
export async function initHandshake(): Promise<DesktopHandshakeInitResponse> {
  const res = await apiFetch<DesktopHandshakeInitResponse>('/api/auth/desktop-init', {
    method: 'POST',
    body: JSON.stringify({ client: 'desktop' }),
  });

  if (res.ok && res.data && res.data.handshakeId) {
    return res.data;
  }

  throw new Error(res.error || 'Failed to initialize desktop handshake');
}

/**
 * Polls the Desktop Handshake status (/api/auth/desktop-poll)
 */
export async function pollHandshake(handshakeId: string): Promise<DesktopHandshakePollResponse> {
  const res = await apiFetch<DesktopHandshakePollResponse>(
    `/api/auth/desktop-poll?handshake=${encodeURIComponent(handshakeId)}`,
    {
      method: 'GET',
    }
  );

  if (res.ok && res.data) {
    return res.data;
  }

  return {
    ready: false,
    error: res.error,
    code: res.status === 404 ? 'HANDSHAKE_NOT_FOUND' : undefined,
  };
}

/**
 * Redeems a single-use desktop exchange code (/api/auth/desktop-exchange).
 * Deep links / loopback redirects carry this short-lived code instead of the raw
 * session token, so the token never appears in any URL.
 */
export async function exchangeDesktopCode(
  code: string
): Promise<{ token: string; user: DesktopHandshakePollResponse['user'] } | null> {
  const res = await apiFetch<{ token?: string; user?: DesktopHandshakePollResponse['user'] }>(
    '/api/auth/desktop-exchange',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    }
  );
  if (res.ok && res.data?.token) {
    return { token: res.data.token, user: res.data.user };
  }
  return null;
}

/**
 * Fetches Candidate Profile and CV context from the website (/api/profile/context)
 */
export async function fetchProfileContext(): Promise<{
  resumeContext?: string;
  candidateProfile?: Record<string, unknown> | null;
} | null> {
  const res = await apiFetch<{
    resumeContext?: string;
    candidateProfile?: Record<string, unknown> | null;
  }>('/api/profile/context', {
    method: 'GET',
  });

  if (res.ok && res.data) {
    return res.data;
  }
  return null;
}

/**
 * Sends desktop telemetry heartbeat (/api/desktop/heartbeat)
 */
export async function sendDesktopHeartbeat(payload: {
  nodeId?: string;
  appVersion?: string;
  platform?: string;
  state?: 'launcher' | 'stealth' | 'ticker';
  isCapturing?: boolean;
  sttStatus?: string;
  micStatus?: string;
  audioLatencyMs?: number;
}): Promise<boolean> {
  const token = await getAuthToken();
  const res = await apiFetch('/api/desktop/heartbeat', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      token,
    }),
  });
  return res.ok;
}

/**
 * Fetches ephemeral Deepgram API key from /api/ai/deepgram
 */
export async function fetchDeepgramKey(): Promise<string | null> {
  try {
    const res = await apiFetch<{
      configured?: boolean;
      apiKey?: string | null;
      status?: string;
    }>('/api/ai/deepgram', {
      method: 'GET',
    });

    if (res.ok && res.data?.apiKey) {
      return res.data.apiKey;
    }
    return null;
  } catch (err) {
    console.warn('[apiClient] fetchDeepgramKey failed:', err);
    return null;
  }
}
