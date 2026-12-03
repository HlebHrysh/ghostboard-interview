import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BASE_URL = 'http://localhost:3001';
const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Per-invocation caches keyed by normalized baseUrl so rate limits (5/min auth/register)
// are never tripped across suites.
const adminSessionCache = new Map();
const freeSessionCache = new Map();
const devProSessionCache = new Map();

function normalizeBaseUrl(baseUrl = DEFAULT_BASE_URL) {
  const clean = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const u = new URL(clean);
  return u.toString().replace(/\/+$/, '');
}

function parseDotEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function readEnvVar(name, cwd = DEFAULT_REPO_ROOT) {
  if (process.env[name] && String(process.env[name]).trim()) {
    return String(process.env[name]).trim();
  }
  const envLocal = parseDotEnvFile(path.resolve(cwd, '.env.local'));
  if (envLocal[name] && String(envLocal[name]).trim()) {
    return String(envLocal[name]).trim();
  }
  const envBase = parseDotEnvFile(path.resolve(cwd, '.env'));
  if (envBase[name] && String(envBase[name]).trim()) {
    return String(envBase[name]).trim();
  }
  return '';
}

function extractSetCookieValue(res, cookieName) {
  let setCookies = [];
  if (typeof res.headers.getSetCookie === 'function') {
    setCookies = res.headers.getSetCookie();
  } else {
    const single = res.headers.get('set-cookie');
    if (single) setCookies = [single];
  }
  for (const header of setCookies) {
    const firstPart = header.split(';')[0] || '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const value = firstPart.slice(eqIdx + 1).trim();
    if (name === cookieName && value) {
      return value;
    }
  }
  return null;
}

export function cookieToCdpParam(name, value, baseUrl = DEFAULT_BASE_URL) {
  const normalized = normalizeBaseUrl(baseUrl);
  return {
    name,
    value,
    url: normalized,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
  };
}

function normalizeCookieHeader(cookieInput, defaultName = 'ghostboard_session') {
  if (!cookieInput) {
    throw new Error('Missing user session cookie');
  }
  if (typeof cookieInput === 'string') {
    return cookieInput.includes('=') ? cookieInput : `${defaultName}=${cookieInput}`;
  }
  if (cookieInput.cookieName && cookieInput.cookieValue) {
    return `${cookieInput.cookieName}=${cookieInput.cookieValue}`;
  }
  if (cookieInput.name && cookieInput.value) {
    return `${cookieInput.name}=${cookieInput.value}`;
  }
  throw new Error('Invalid cookie object passed to auth helper');
}

export function clearAuthCache() {
  adminSessionCache.clear();
  freeSessionCache.clear();
  devProSessionCache.clear();
}

export async function getAdminSession(baseUrl = DEFAULT_BASE_URL, { forceRefresh = false } = {}) {
  const url = normalizeBaseUrl(baseUrl);
  if (!forceRefresh && adminSessionCache.has(url)) {
    return adminSessionCache.get(url);
  }

  const adminPassword = readEnvVar('ADMIN_PASSWORD');
  if (!adminPassword) {
    throw new Error('ADMIN_PASSWORD is not configured in process.env, .env.local, or .env');
  }

  const res = await fetch(`${url}/api/admin/auth`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: url,
      Referer: `${url}/admin/login`,
    },
    body: JSON.stringify({ password: adminPassword }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`POST /api/admin/auth failed with HTTP ${res.status}: ${errBody.slice(0, 300)}`);
  }

  const cookieValue = extractSetCookieValue(res, 'ghostboard_admin_session');
  if (!cookieValue) {
    throw new Error('POST /api/admin/auth succeeded but did not return ghostboard_admin_session cookie');
  }

  const session = {
    cookieName: 'ghostboard_admin_session',
    cookieValue,
    cookieHeader: `ghostboard_admin_session=${cookieValue}`,
    cdpCookie: cookieToCdpParam('ghostboard_admin_session', cookieValue, url),
  };

  adminSessionCache.set(url, session);
  return session;
}

export async function registerUser({
  email,
  password,
  name = 'E2E Test User',
  baseUrl = DEFAULT_BASE_URL,
} = {}) {
  const url = normalizeBaseUrl(baseUrl);
  const rand = crypto.randomBytes(4).toString('hex');
  const uniqueEmail = email || `e2e.${Date.now()}.${rand}@example.com`;
  const userPassword = password || `GbE2e!${crypto.randomBytes(8).toString('hex')}9`;

  const res = await fetch(`${url}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: url,
      Referer: `${url}/auth/signup`,
    },
    body: JSON.stringify({
      email: uniqueEmail,
      password: userPassword,
      name,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.user) {
    throw new Error(
      `POST /api/auth/register failed with HTTP ${res.status}: ${JSON.stringify(data).slice(0, 300)}`
    );
  }

  const cookieValue = extractSetCookieValue(res, 'ghostboard_session');
  if (!cookieValue) {
    throw new Error('POST /api/auth/register succeeded but did not return ghostboard_session cookie');
  }

  return {
    user: data.user,
    email: uniqueEmail,
    cookieName: 'ghostboard_session',
    cookieValue,
    cookieHeader: `ghostboard_session=${cookieValue}`,
    cdpCookie: cookieToCdpParam('ghostboard_session', cookieValue, url),
  };
}

export async function getFreeUserSession(baseUrl = DEFAULT_BASE_URL, { forceRefresh = false } = {}) {
  const url = normalizeBaseUrl(baseUrl);
  if (!forceRefresh && freeSessionCache.has(url)) {
    return freeSessionCache.get(url);
  }
  const session = await registerUser({
    name: 'E2E Free User',
    baseUrl: url,
  });
  freeSessionCache.set(url, session);
  return session;
}

export async function createDevProSession(baseUrl = DEFAULT_BASE_URL, { forceRefresh = false } = {}) {
  const url = normalizeBaseUrl(baseUrl);
  if (!forceRefresh && devProSessionCache.has(url)) {
    return devProSessionCache.get(url);
  }

  const [adminSession, userSession] = await Promise.all([
    getAdminSession(url),
    registerUser({ name: 'E2E DevPro User', baseUrl: url }),
  ]);

  const userId = userSession.user.id;

  const grantRes = await fetch(`${url}/api/admin/users/${encodeURIComponent(userId)}/action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminSession.cookieHeader,
      Origin: url,
      Referer: `${url}/admin/users`,
    },
    body: JSON.stringify({ action: 'grant_pro' }),
  });

  if (!grantRes.ok) {
    const body = await grantRes.text().catch(() => '');
    throw new Error(
      `POST /api/admin/users/${userId}/action (grant_pro) failed with HTTP ${grantRes.status}: ${body.slice(0, 300)}`
    );
  }

  const roleRes = await fetch(`${url}/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminSession.cookieHeader,
      Origin: url,
      Referer: `${url}/admin/users`,
    },
    body: JSON.stringify({ role: 'developer' }),
  });

  if (!roleRes.ok) {
    const body = await roleRes.text().catch(() => '');
    throw new Error(
      `PATCH /api/admin/users/${userId}/role (developer) failed with HTTP ${roleRes.status}: ${body.slice(0, 300)}`
    );
  }

  const elevated = {
    ...userSession,
    user: {
      ...userSession.user,
      plan: 'pro',
      role: 'developer',
    },
  };

  devProSessionCache.set(url, elevated);
  return elevated;
}

export async function createPairedCompanionToken(
  userCookie,
  baseUrl = DEFAULT_BASE_URL,
  { seedQa = true } = {}
) {
  const url = normalizeBaseUrl(baseUrl);
  const cookieHeader = normalizeCookieHeader(userCookie);

  const pairRes = await fetch(`${url}/api/companion/pair`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      Origin: url,
      Referer: `${url}/interview`,
    },
  });

  const pairData = await pairRes.json().catch(() => ({}));
  if (!pairRes.ok || !pairData?.token) {
    throw new Error(
      `POST /api/companion/pair failed with HTTP ${pairRes.status}: ${JSON.stringify(pairData).slice(0, 300)}`
    );
  }

  if (seedQa) {
    const qaId = `e2e-qa-${Date.now()}`;
    const syncRes = await fetch(`${url}/api/ai/interview-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        Origin: url,
        Referer: `${url}/interview`,
      },
      body: JSON.stringify({
        action: 'ADD_OR_UPDATE_QA',
        activeId: qaId,
        qa: {
          id: qaId,
          question: 'Explain how PostgreSQL MVCC prevents read locks.',
          startHook: 'MVCC keeps multiple row versions with transaction IDs so readers never block writers.',
          quickAnswer: 'Each tuple stores xmin/xmax visibility metadata checked against the transaction snapshot.',
          hints: ['Snapshot isolation', 'VACUUM reclaims dead tuples', 'No read locks on SELECT'],
          pillars: ['xmin/xmax tuple headers', 'Transaction snapshot visibility', 'VACUUM cleanup'],
          keyPillars: ['xmin/xmax tuple headers', 'Transaction snapshot visibility', 'VACUUM cleanup'],
          deepDive: 'Readers see a consistent point-in-time snapshot without taking shared locks on modified rows.',
          followUpTrap: {
            question: 'What happens if long transactions prevent VACUUM?',
            answer: 'Dead tuple bloat grows and transaction ID wraparound must be monitored via autovacuum.',
          },
          meta: { domain: 'Databases', level: 'Senior', language: 'en' },
          timestamp: Date.now(),
        },
      }),
    });

    if (!syncRes.ok) {
      const body = await syncRes.text().catch(() => '');
      throw new Error(`POST /api/ai/interview-sync seed failed with HTTP ${syncRes.status}: ${body.slice(0, 300)}`);
    }
  }

  return {
    token: pairData.token,
    companionUrl: pairData.companionUrl || `${url}/companion/${pairData.token}`,
    expiresAt: pairData.expiresAt || null,
  };
}

export async function createSharedScorecardSlug(userCookie, baseUrl = DEFAULT_BASE_URL) {
  const url = normalizeBaseUrl(baseUrl);
  const cookieHeader = normalizeCookieHeader(userCookie);

  const histRes = await fetch(`${url}/api/sessions/history`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      Origin: url,
      Referer: `${url}/mock-interview`,
    },
    body: JSON.stringify({
      title: 'E2E Senior Backend Mock Interview',
      durationSec: 420,
      items: [
        {
          id: `e2e-item-${Date.now()}`,
          question: 'Design a distributed token-bucket rate limiter.',
          startHook: 'Use atomic Redis Lua scripts to enforce burst and refill rates without race conditions.',
          quickAnswer: 'Store tokens and last refill timestamp in a single Redis hash key.',
          hints: ['Atomic Lua execution', 'Bounded TTL on idle keys', 'Fail-open fallback'],
          timestamp: Date.now(),
        },
      ],
    }),
  });

  const histData = await histRes.json().catch(() => ({}));
  if (!histRes.ok || !histData?.session?.id) {
    throw new Error(
      `POST /api/sessions/history failed with HTTP ${histRes.status}: ${JSON.stringify(histData).slice(0, 300)}`
    );
  }

  const shareRes = await fetch(`${url}/api/sessions/share`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      Origin: url,
      Referer: `${url}/profile`,
    },
    body: JSON.stringify({ historyId: histData.session.id }),
  });

  const shareData = await shareRes.json().catch(() => ({}));
  if (!shareRes.ok || !shareData?.slug) {
    throw new Error(
      `POST /api/sessions/share failed with HTTP ${shareRes.status}: ${JSON.stringify(shareData).slice(0, 300)}`
    );
  }

  return {
    historyId: histData.session.id,
    slug: shareData.slug,
    scorecardUrl: `${url}/scorecard/${shareData.slug}`,
  };
}
