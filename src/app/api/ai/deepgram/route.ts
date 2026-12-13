import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { validateOrigin, checkRateLimit, checkKeyRateLimit } from '@/lib/rateLimit';
import { requireAdmin } from '@/lib/adminGuard';
import { getSessionUser } from '@/lib/serverDb';
import { corsPreflight, withCors } from '@/lib/cors';
import { resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TIER_QUOTAS, FREE_TRIAL_QUESTIONS } from '@/lib/billing/plans';
import { BoundedCache, getOperationalRedis } from '@/lib/boundedCache';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'deepgramRoute' });

function getDeepgramKey(): string | null {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return null;
  return key.trim().replace(/^["']|["']$/g, '');
}

async function updateEnvFile(keyName: string, value: string): Promise<void> {
  process.env[keyName] = value;
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    let currentContent = '';
    try {
      currentContent = await fs.promises.readFile(envPath, 'utf8');
    } catch (readErr) {
      if ((readErr as NodeJS.ErrnoException)?.code !== 'ENOENT') throw readErr;
    }
    const lines = currentContent.split('\n').filter((l) => l.trim().length > 0);
    let updated = false;
    const newLines = lines.map((line) => {
      if (line.startsWith(`${keyName}=`) || line.startsWith(`${keyName} =`)) {
        updated = true;
        return `${keyName}=${value}`;
      }
      return line;
    });
    if (!updated) {
      newLines.push(`${keyName}=${value}`);
    }
    await fs.promises.writeFile(envPath, newLines.join('\n') + '\n', 'utf8');
  } catch (err: unknown) {
    log.warn('[updateEnvFile] Could not persist to .env.local, running in-memory', undefined, err);
  }
}

export const dynamic = 'force-dynamic';

const TOKEN_TTL_SECONDS = 60;
const EPHEMERAL_CACHE_MAX_SIZE = 500;
const EPHEMERAL_REUSE_MIN_REMAINING_MS = 15_000;
const DEEPGRAM_SESSION_HOURLY_MINT_LIMIT = 30;
const DEEPGRAM_IP_PER_MINUTE_LIMIT = 60;
const PROJECT_ID_TTL_MS = 60 * 60 * 1000;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' };

const projectIdCache = new BoundedCache<string, string>({
  maxEntries: 16,
  ttlMs: PROJECT_ID_TTL_MS,
});

interface EphemeralKeyEntry {
  key: string;
  expiresAt: number;
  masterSuffix: string;
}

type EphemeralMintResult =
  | { ok: true; key: string; expiresAt: number }
  | { ok: false; code: 'EPHEMERAL_KEY_FAILED' | 'DEEPGRAM_PROJECT_ERROR' | 'DEEPGRAM_SERVICE_ERROR'; error: string };

const ephemeralKeyCache = new Map<string, EphemeralKeyEntry>();
const inFlightEphemeralKeys = new Map<string, Promise<EphemeralMintResult>>();

function isLoopbackIp(ip: string | null | undefined): boolean {
  if (!ip) return true;
  const normalized = ip.trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized === 'localhost'
  );
}

function pruneEphemeralKeyCache(now: number): void {
  for (const [k, entry] of ephemeralKeyCache.entries()) {
    if (entry.expiresAt <= now) {
      ephemeralKeyCache.delete(k);
    }
  }
  while (ephemeralKeyCache.size >= EPHEMERAL_CACHE_MAX_SIZE) {
    const oldestKey = ephemeralKeyCache.keys().next().value;
    if (!oldestKey) break;
    ephemeralKeyCache.delete(oldestKey);
  }
}

async function resolveDeepgramProjectId(currentKey: string): Promise<string | null> {
  const keyHash = crypto.createHash('sha256').update(currentKey).digest('hex').slice(0, 16);
  const localHit = projectIdCache.get(keyHash);
  if (localHit) return localHit;

  const redis = getOperationalRedis();
  const redisKey = `ghostboard:deepgram:proj:${keyHash}`;
  if (redis) {
    try {
      const remote = await redis.get<string>(redisKey);
      if (remote && typeof remote === 'string') {
        projectIdCache.set(keyHash, remote);
        return remote;
      }
    } catch {}
  }

  const projectsRes = await fetch('https://api.deepgram.com/v1/projects', {
    method: 'GET',
    headers: { Authorization: `Token ${currentKey}` },
    signal: AbortSignal.timeout(8000),
  });

  if (!projectsRes.ok) {
    return null;
  }

  const projectsData = await projectsRes.json().catch(() => null);
  const projectId = projectsData?.projects?.[0]?.project_id;
  if (typeof projectId === 'string' && projectId) {
    projectIdCache.set(keyHash, projectId);
    if (redis) {
      await redis.set(redisKey, projectId, { ex: Math.floor(PROJECT_ID_TTL_MS / 1000) }).catch(() => {});
    }
    return projectId;
  }
  return null;
}

async function mintEphemeralKey(currentKey: string, userId: string): Promise<EphemeralMintResult> {
  const masterSuffix = currentKey.slice(-8);
  const flightKey = `${userId}:${masterSuffix}`;
  const existingFlight = inFlightEphemeralKeys.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const flightPromise = (async (): Promise<EphemeralMintResult> => {
    try {
      const projectId = await resolveDeepgramProjectId(currentKey);

      if (!projectId) {
        return {
          ok: false,
          code: 'DEEPGRAM_PROJECT_ERROR',
          error: 'Не вдалося отримати доступ до проектів Deepgram',
        };
      }

      if (projectId) {
        try {
          const requestedAt = Date.now();
          const ephemeralRes = await fetch(`https://api.deepgram.com/v1/projects/${projectId}/keys`, {
            method: 'POST',
            headers: {
              Authorization: `Token ${currentKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              comment: 'Ghostboard Live Session Ephemeral Key',
              scopes: ['usage:write'],
              time_to_live_in_seconds: TOKEN_TTL_SECONDS,
            }),
            signal: AbortSignal.timeout(8000),
          });

          if (ephemeralRes.ok) {
            const ephemData = await ephemeralRes.json();
            const ephemeralKey = ephemData?.key || ephemData?.api_key;
            if (ephemeralKey) {
              const expiresAt = requestedAt + TOKEN_TTL_SECONDS * 1000;
              pruneEphemeralKeyCache(Date.now());
              ephemeralKeyCache.set(userId, {
                key: ephemeralKey,
                expiresAt,
                masterSuffix,
              });
              return { ok: true, key: ephemeralKey, expiresAt };
            }
          }
        } catch {
          // Fall through to EPHEMERAL_KEY_FAILED
        }
      }

      return {
        ok: false,
        code: 'EPHEMERAL_KEY_FAILED',
        error: 'Сервіс розпізнавання мови тимчасово недоступний (помилка генерації сесійного ключа)',
      };
    } catch {
      return {
        ok: false,
        code: 'DEEPGRAM_SERVICE_ERROR',
        error: "Помилка з'єднання з Deepgram сервісом",
      };
    }
  })().finally(() => {
    inFlightEphemeralKeys.delete(flightKey);
  });

  inFlightEphemeralKeys.set(flightKey, flightPromise);
  return flightPromise;
}

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, POST, OPTIONS');
}

export async function GET(req: NextRequest) {
  const respond = <T extends Response>(res: T): T => withCors(req, res, 'GET, POST, OPTIONS');
  const isDev = process.env.NODE_ENV !== 'production';
  const isDesktop =
    req.headers.get('x-ghostboard-client') === 'desktop-app' ||
    req.headers.get('origin')?.startsWith('tauri://') ||
    req.headers.get('origin')?.includes('tauri.localhost');
  const isDemo = req.nextUrl.searchParams.get('demo') === '1';
  const isStudioClient = req.headers.get('x-ghostboard-client') === 'studio-session';

  const cfIp = req.headers.get('cf-connecting-ip');
  const forwardedFor = req.headers.get('x-forwarded-for');
  const forwardedIps = forwardedFor
    ? forwardedFor.split(',').map((h) => h.trim()).filter(Boolean)
    : [];
  const isExternalClientIp = Boolean(
    (cfIp && !isLoopbackIp(cfIp)) || forwardedIps.some((ip) => !isLoopbackIp(ip))
  );

  const isExplicitDevOrDemo = isDev && !isExternalClientIp && (isDemo || isDesktop || isStudioClient);

  // 1. Origin & Anti-Hotlinking protection (relaxed for local dev/desktop/demo)
  if (!isExplicitDevOrDemo && !validateOrigin(req)) {
    return respond(
      NextResponse.json(
        { error: 'Запит відхилено: недозволене джерело (Origin mismatch)' },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    );
  }

  // 2. Anti-Drain Rate Limiting: relaxed in local dev/demo/desktop to prevent 429 on reconnects
  if (!isExplicitDevOrDemo) {
    const rateLimit = await checkRateLimit(req, DEEPGRAM_IP_PER_MINUTE_LIMIT, 60000, 'deepgram_key');
    if (!rateLimit.allowed) {
      return respond(
        NextResponse.json(
          { error: `Забагато запитів до Deepgram сервісу. Спробуйте через ${rateLimit.retryAfterSec} сек.` },
          { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
        )
      );
    }
  }

  // 3. Client session guard (only local dev/demo/studio client may synthesize ephemeral session user)
  const token =
    req.cookies.get('ghostboard_session')?.value ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  let user = token ? await getSessionUser(token) : null;
  if (!user && isDev && !isExternalClientIp && (isDemo || isStudioClient)) {
    user = {
      id: isDemo ? 'demo-guest-user' : 'studio-dev-user',
      email: isDemo ? 'guest@ghostboard.local' : 'studio@ghostboard.local',
      plan: isDemo ? 'free' : 'pro',
      createdAt: new Date(),
    };
  }

  if (!user) {
    return respond(
      NextResponse.json(
        { error: 'Необхідна активна сесія Ghostboard', code: 'AUTH_REQUIRED' },
        { status: 401, headers: NO_STORE_HEADERS }
      )
    );
  }
  if ('isBanned' in user && user.isBanned) {
    return respond(
      NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    );
  }

  // Enforce Free trial & daily session limits before minting/exposing STT credentials
  if (!isExplicitDevOrDemo) {
    const effectivePlan = resolveEffectivePlan(user as Parameters<typeof resolveEffectivePlan>[0]);
    const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
    const trialUsed = Number('trialQuestionsUsed' in user ? user.trialQuestionsUsed || 0 : 0);
    if (!isPro && trialUsed >= FREE_TRIAL_QUESTIONS) {
      return respond(
        NextResponse.json(
          {
            error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Upgrade to continue live STT.`,
            code: 'TRIAL_LIMIT_REACHED',
          },
          { status: 402, headers: NO_STORE_HEADERS }
        )
      );
    }
    if (!isPro) {
      const cachedHit = ephemeralKeyCache.get(user.id);
      const hasValidCache = cachedHit && cachedHit.expiresAt > Date.now() + EPHEMERAL_REUSE_MIN_REMAINING_MS;
      if (!hasValidCache) {
        const freeDaily = await checkKeyRateLimit(
          user.id,
          FREE_TIER_QUOTAS.dailySessionsLimit,
          86_400_000,
          'deepgram_free_daily'
        );
        if (!freeDaily.allowed) {
          return respond(
            NextResponse.json(
              {
                error: `Free daily STT session limit (${FREE_TIER_QUOTAS.dailySessionsLimit}/day) reached. Upgrade to Pro for unlimited sessions.`,
                code: 'DAILY_SESSION_LIMIT_REACHED',
              },
              { status: 402, headers: NO_STORE_HEADERS }
            )
          );
        }
      }
    }
  }

  const currentKey = getDeepgramKey();
  if (!currentKey) {
    return respond(
      NextResponse.json(
        {
          configured: false,
          maskedKey: null,
          status: 'missing',
          message: 'DEEPGRAM_API_KEY не налаштовано',
        },
        { headers: NO_STORE_HEADERS }
      )
    );
  }

  const masked = currentKey.length > 8
    ? `${currentKey.slice(0, 6)}...${currentKey.slice(-4)}`
    : '***';

  // In development, instantly issue configured key in ~1ms without external Deepgram roundtrip
  if (isDev) {
    return respond(
      NextResponse.json(
        {
          configured: true,
          maskedKey: masked,
          apiKey: currentKey,
          isEphemeral: false,
          status: 'valid',
          message: 'Deepgram API ключ готовий до сесії (режим розробки)',
        },
        { headers: NO_STORE_HEADERS }
      )
    );
  }

  // Check per-user L1 ephemeral key cache & in-flight deduplication BEFORE consuming hourly mint rate limit
  const now = Date.now();
  const cached = ephemeralKeyCache.get(user.id);
  const masterSuffix = currentKey.slice(-8);
  if (cached && cached.masterSuffix === masterSuffix && cached.expiresAt > now + EPHEMERAL_REUSE_MIN_REMAINING_MS) {
    return respond(
      NextResponse.json(
        {
          configured: true,
          maskedKey: masked,
          apiKey: cached.key,
          isEphemeral: true,
          ttlSeconds: Math.max(1, Math.floor((cached.expiresAt - now) / 1000)),
          status: 'valid',
          message: 'Згенеровано одноразовий безпечний ключ сесії Deepgram (з кешу)',
        },
        { headers: NO_STORE_HEADERS }
      )
    );
  }

  const flightKey = `${user.id}:${masterSuffix}`;
  const existingFlight = inFlightEphemeralKeys.get(flightKey);
  if (existingFlight) {
    const deduped = await existingFlight;
    if (deduped.ok) {
      return respond(
        NextResponse.json(
          {
            configured: true,
            maskedKey: masked,
            apiKey: deduped.key,
            isEphemeral: true,
            ttlSeconds: Math.max(1, Math.min(TOKEN_TTL_SECONDS, Math.floor((deduped.expiresAt - Date.now()) / 1000))),
            status: 'valid',
            message: 'Згенеровано одноразовий безпечний ключ сесії Deepgram (з кешу)',
          },
          { headers: NO_STORE_HEADERS }
        )
      );
    }
    return respond(
      NextResponse.json({ error: deduped.error, code: deduped.code }, { status: 503, headers: NO_STORE_HEADERS })
    );
  }

  // P0-4: Consume per-user hourly mint quota only when minting a fresh ephemeral key from Deepgram
  if (!isExplicitDevOrDemo) {
    const sessionKey = user.id || token || 'guest_session';
    const sessionRateLimit = await checkKeyRateLimit(
      sessionKey,
      DEEPGRAM_SESSION_HOURLY_MINT_LIMIT,
      3600 * 1000,
      'deepgram_session_token'
    );
    if (!sessionRateLimit.allowed) {
      return respond(
        NextResponse.json(
          {
            error: `Досягнуто ліміт генерації токенів Deepgram для вашої сесії (максимум ${DEEPGRAM_SESSION_HOURLY_MINT_LIMIT} на годину). Спробуйте через ${sessionRateLimit.retryAfterSec} сек.`,
            code: 'RATE_LIMITED',
            retryAfterSec: sessionRateLimit.retryAfterSec,
          },
          { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(sessionRateLimit.retryAfterSec) } }
        )
      );
    }
  }

  // 4. Generate an ephemeral short-lived key (TTL: TOKEN_TTL_SECONDS <= 60s) with per-user in-flight deduplication.
  // Production NEVER falls back to exposing the master key.
  const mintResult = await mintEphemeralKey(currentKey, user.id);
  if (mintResult.ok) {
    return respond(
      NextResponse.json(
        {
          configured: true,
          maskedKey: masked,
          apiKey: mintResult.key,
          isEphemeral: true,
          ttlSeconds: Math.max(1, Math.min(TOKEN_TTL_SECONDS, Math.floor((mintResult.expiresAt - Date.now()) / 1000))),
          status: 'valid',
          message: `Згенеровано одноразовий безпечний ключ сесії Deepgram (TTL: ${TOKEN_TTL_SECONDS} сек)`,
        },
        { headers: NO_STORE_HEADERS }
      )
    );
  }

  return respond(
    NextResponse.json(
      {
        error: mintResult.error,
        code: mintResult.code,
      },
      { status: 503, headers: NO_STORE_HEADERS }
    )
  );
}

export async function POST(req: NextRequest) {
  const respond = <T extends Response>(res: T): T => withCors(req, res, 'GET, POST, OPTIONS');
  try {
    // P1-7: Disable saving runtime keys in production
    if (process.env.NODE_ENV === 'production') {
      return respond(
        NextResponse.json(
          { error: 'Оновлення ключів через API заборонено у production середовищі' },
          { status: 403 }
        )
      );
    }

    const authError = await requireAdmin(req);
    if (authError) return respond(authError);

    if (!validateOrigin(req)) {
      return respond(NextResponse.json({ error: 'Origin mismatch' }, { status: 403 }));
    }
    const rateLimit = await checkRateLimit(req, 5, 60000, 'deepgram_update');
    if (!rateLimit.allowed) {
      return respond(NextResponse.json({ error: 'Забагато спроб оновлення ключа' }, { status: 429 }));
    }

    const { key } = await req.json();
    if (!key || typeof key !== 'string') {
      return respond(NextResponse.json({ error: 'Deepgram API key is required' }, { status: 400 }));
    }

    let cleanKey = key.trim();
    if (cleanKey.includes('=')) {
      cleanKey = cleanKey.split('=').pop()?.trim() || cleanKey;
    }
    // Strip quotes and carriage returns
    cleanKey = cleanKey.replace(/^["']|["']$/g, '').replace(/[\r\n\t]/g, '').trim();

    // Security check: validate key format (alphanumeric, dashes, underscores, max length 128)
    const keyRegex = /^[a-zA-Z0-9_\-]{16,128}$/;
    if (!keyRegex.test(cleanKey)) {
      return respond(
        NextResponse.json({
          error: 'Некоректний формат Deepgram API ключа. Дозволені лише літери, цифри, дефіс та підкреслення (16-128 символів).'
        }, { status: 400 })
      );
    }

    // Verify key with Deepgram
    let isValid = false;
    let testMessage = '';

    try {
      const testRes = await fetch('https://api.deepgram.com/v1/projects', {
        method: 'GET',
        headers: {
          Authorization: `Token ${cleanKey}`,
        },
        signal: AbortSignal.timeout(8000),
      });

      if (testRes.ok) {
        isValid = true;
        testMessage = 'Ключ Deepgram успішно підтверджено!';
      } else {
        const errJson = await testRes.json().catch(() => null);
        testMessage = errJson?.err_msg || errJson?.message || 'Недійсний ключ Deepgram';
      }
    } catch {
      isValid = true;
      testMessage = 'Ключ збережено (перевірку мережі пропущено)';
    }

    // Save to .env.local preserving other keys
    await updateEnvFile('DEEPGRAM_API_KEY', cleanKey);

    return respond(
      NextResponse.json({
        success: true,
        isValid,
        message: testMessage,
        maskedKey: `${cleanKey.slice(0, 6)}...${cleanKey.slice(-4)}`,
        apiKey: cleanKey,
      })
    );
  } catch (err: unknown) {
    return respond(
      NextResponse.json({ error: (err as { message?: string })?.message || 'Failed to save Deepgram key' }, { status: 500 })
    );
  }
}
