import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cleanStreamText,
  highlightCode,
  mergeSurgicalAnswerSlots,
  parseAnswer,
  parseDualStreamDelimiters,
  serializeMergedSlotsToTaggedStream,
  TOKEN_CLASS,
} from '@shared/answerParser';
import {
  detectQuestionLanguage as sharedDetectQuestionLanguage,
  hasTechnicalKeyword as sharedHasTechnicalKeyword,
  isFillerOrNoise as sharedIsFillerOrNoise,
  normalizeTechnicalSpeech as sharedNormalizeTechnicalSpeech,
} from '@shared/techSpeechNormalizer';
import {
  extractPillarAnchors as sharedExtractPillarAnchors,
  matchSpokenTranscriptToPillars as sharedMatchSpokenTranscriptToPillars,
} from '@shared/voiceAnchorTracker';

import * as webNormalizer from '@/lib/techSpeechNormalizer';
import * as webVoiceTracker from '@/lib/voiceAnchorTracker';
import {
  clearUserCache,
  getCachedUserByEmail,
  getCachedUserById,
  getUserCacheStats,
  MAX_USER_CACHE_ENTRIES,
  setCachedUser,
  USER_CACHE_TTL_MS,
  type CachedUser,
} from '@/lib/users';
import {
  DESKTOP_ALLOWED_HEADERS,
  getCorsHeaders,
  isTrustedDesktopOrExtensionOrigin,
} from '@/lib/cors';
import {
  resetRateLimits,
  validateOrigin,
  validateStrictSameOrigin,
} from '@/lib/rateLimit';
import {
  callGeminiWithFallback,
  doesModelSupportThinkingBudget,
  FLASH_MODELS,
  getFastStreamingGenerationConfig,
  PRO_MODELS,
  resetModelCircuitBreaker,
  resetModelHealth,
} from '@/lib/geminiApi';
import { createSession, createUser, deleteUser, rawPrisma, resetDbCircuitBreaker } from '@/lib/serverDb';
import { proxy } from '@/proxy';

import { GET as healthGet, OPTIONS as healthOptions } from '@/app/api/health/route';
import { OPTIONS as authMeOptions } from '@/app/api/auth/me/route';
import { OPTIONS as authLoginOptions } from '@/app/api/auth/login/route';
import { OPTIONS as screenshotOptions } from '@/app/api/ai/screenshot/route';
import { OPTIONS as profileContextOptions } from '@/app/api/profile/context/route';
import { GET as deepgramGet, OPTIONS as deepgramOptions } from '@/app/api/ai/deepgram/route';
import { OPTIONS as desktopHeartbeatOptions } from '@/app/api/desktop/heartbeat/route';
import { GET as downloadGet } from '@/app/api/download/route';
import { POST as billingWebhookPost } from '@/app/api/billing/webhook/route';
import {
  GET as desktopUpdatesGet,
  OPTIONS as desktopUpdatesOptions,
  resolveReleaseAssetUrl,
  type UpdateManifestResponse,
} from '@/app/api/desktop/updates/[target]/[arch]/[version]/route';

const ROOT = path.resolve(__dirname, '..');
const ORIGINAL_ENV = { ...process.env };

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function collectFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function signStripeWebhook(rawBody: string, secret: string, ts = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  return `t=${ts},v1=${sig}`;
}

describe('Sprint 3 Stream A — Shared Modules, Desktop CORS, Cache TTLs & Backend Fixes', () => {
  const createdUserIds: string[] = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.DATABASE_URL;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetRateLimits();
    resetDbCircuitBreaker();
    resetModelHealth();
    resetModelCircuitBreaker();
    clearUserCache();
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
    clearUserCache();
    while (createdUserIds.length > 0) {
      const uid = createdUserIds.pop();
      if (uid) {
        await deleteUser(uid).catch(() => {});
      }
    }
  });

  describe('1. Shared Module Extraction, Docker Isolation & Web UI Coupling', () => {
    it('exports pure @shared/answerParser, @shared/techSpeechNormalizer, and @shared/voiceAnchorTracker cleanly', () => {
      const stream = [
        '<<<META:domain=Backend|level=Senior|lang=EN>>>',
        '<<<PHASE_1:HOOK>>>Postgres MVCC avoids read locks using tuple visibility.<<<PHASE_2:PILLARS>>>',
        '- Each tuple tracks **xmin** and **xmax**.',
        '- VACUUM reclaims dead tuples.',
        '<<<PHASE_3:DEEP_DIVE>>>',
        '```sql',
        'SELECT xmin, xmax FROM accounts;',
        '```',
        '<<<END>>>',
      ].join('\n');

      const parsed = parseAnswer(stream);
      expect(parsed.mode).toBe('phased');
      expect(parsed.hook).toContain('tuple visibility');
      expect(parsed.pillars).toHaveLength(2);
      expect(parsed.deepDive).toContain('SELECT xmin');
      expect(cleanStreamText('<<<PHASE_1:HOOK>>>Hello, world!<<<END>>>')).toBe('Hello, world!');

      const delimiters = parseDualStreamDelimiters(stream);
      expect(delimiters.meta?.raw).toBe('domain=Backend|level=Senior|lang=EN');

      const merged = mergeSurgicalAnswerSlots(
        { hook: 'Existing hook', pillars: ['P1'], deepDive: 'Old dive' },
        { hook: '', pillars: [], deepDive: 'Fast new code' },
        'deep_dive'
      );
      expect(merged.hook).toBe('Existing hook');
      expect(merged.deepDive).toBe('Fast new code');
      const serializedMerged = serializeMergedSlotsToTaggedStream(merged);
      expect(serializedMerged).toContain('<<<PHASE_1:HOOK>>>\nExisting hook');
      expect(serializedMerged).toContain('<<<PHASE_3:DEEP_DIVE>>>\nFast new code');

      const tokens = highlightCode('const x = 42;');
      expect(tokens.length).toBeGreaterThan(0);
      expect(TOKEN_CLASS.kw).toBeTruthy();

      expect(sharedNormalizeTechnicalSpeech('постгрес вакуум')).toContain('PostgreSQL');
      expect(webNormalizer.normalizeTechnicalSpeech).toBe(sharedNormalizeTechnicalSpeech);
      expect(webNormalizer.detectQuestionLanguage).toBe(sharedDetectQuestionLanguage);
      expect(webNormalizer.hasTechnicalKeyword).toBe(sharedHasTechnicalKeyword);
      expect(webNormalizer.isFillerOrNoise).toBe(sharedIsFillerOrNoise);

      const anchors = sharedExtractPillarAnchors(['Tuple xmin and xmax visibility']);
      expect(anchors.length).toBe(1);
      const match = sharedMatchSpokenTranscriptToPillars(
        'we track tuple xmin and xmax visibility',
        ['Tuple xmin and xmax visibility']
      );
      expect(match.completedIndices).toContain(0);
      expect(webVoiceTracker.extractPillarAnchors).toBe(sharedExtractPillarAnchors);
      expect(webVoiceTracker.matchSpokenTranscriptToPillars).toBe(sharedMatchSpokenTranscriptToPillars);
    });

    it('breaks all Web -> Desktop imports, copies shared/ in Dockerfile, and removes fake latencies in DualStreamCopilot', () => {
      const srcFiles = collectFilesRecursive(path.join(ROOT, 'src'));
      for (const file of srcFiles) {
        const content = fs.readFileSync(file, 'utf8');
        expect(content, `${file} must not import desktop/src/lib`).not.toContain('desktop/src/lib');
      }

      const copilotSrc = readRepoFile('src/components/interview/DualStreamCopilot.tsx');
      const companionSrc = readRepoFile('src/app/companion/[sessionId]/page.tsx');
      const simulatorSrc = readRepoFile('src/components/home/InteractiveHudSimulator.tsx');
      expect(copilotSrc).toContain("from '@shared/answerParser'");
      expect(companionSrc).toContain("from '@shared/answerParser'");
      expect(simulatorSrc).toContain("from '@shared/answerParser'");
      expect(copilotSrc).not.toContain("'180ms'");
      expect(copilotSrc).not.toContain('"180ms"');
      expect(copilotSrc).not.toContain("'24ms'");
      expect(copilotSrc).not.toContain('"24ms"');
      expect(copilotSrc).toContain('FREEZE_TOGGLE');
      expect(copilotSrc).toContain('SELECT_QA');

      const dockerignore = readRepoFile('.dockerignore');
      expect(dockerignore).toMatch(/^desktop$/m);
      expect(dockerignore).not.toContain('!desktop/src/lib');

      const dockerfile = readRepoFile('Dockerfile');
      expect(dockerfile).toContain('COPY shared ./shared');
      expect(dockerfile).toContain('/app/shared ./shared');
    });
  });

  describe('2. Release Desktop CORS, Sec-Fetch-Site Allowlist & Chunked Webhooks', () => {
    it('allows Tauri desktop & extension origins with Sec-Fetch-Site: cross-site while blocking untrusted cross-site origins', () => {
      vi.stubEnv('NODE_ENV', 'production');

      const trustedOrigins = [
        'tauri://localhost',
        'https://tauri.localhost',
        'http://tauri.localhost',
        'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
      ];

      for (const origin of trustedOrigins) {
        expect(isTrustedDesktopOrExtensionOrigin(origin)).toBe(true);
        const req = new NextRequest('https://ghostboard.ai/api/auth/me', {
          method: 'POST',
          headers: {
            host: 'ghostboard.ai',
            origin,
            'sec-fetch-site': 'cross-site',
          },
        });
        expect(validateOrigin(req), `validateOrigin for ${origin}`).toBe(true);
        expect(validateStrictSameOrigin(req), `validateStrictSameOrigin for ${origin}`).toBe(false);
      }

      expect(isTrustedDesktopOrExtensionOrigin('https://evil.com')).toBe(false);
      expect(isTrustedDesktopOrExtensionOrigin('https://tauri.localhost:8443')).toBe(false);

      const evilCrossSiteReq = new NextRequest('https://ghostboard.ai/api/auth/login', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'https://evil.com',
          'sec-fetch-site': 'cross-site',
        },
      });
      expect(validateOrigin(evilCrossSiteReq)).toBe(false);
    });

    it('serves OPTIONS preflight (204) and Desktop CORS headers across all Desktop-facing API routes without wildcard *', async () => {
      vi.stubEnv('NODE_ENV', 'production');

      const preflightHandlers = [
        { name: '/api/health', url: 'https://ghostboard.ai/api/health', handler: healthOptions },
        { name: '/api/auth/me', url: 'https://ghostboard.ai/api/auth/me', handler: authMeOptions },
        { name: '/api/auth/login', url: 'https://ghostboard.ai/api/auth/login', handler: authLoginOptions },
        { name: '/api/ai/screenshot', url: 'https://ghostboard.ai/api/ai/screenshot', handler: screenshotOptions },
        { name: '/api/profile/context', url: 'https://ghostboard.ai/api/profile/context', handler: profileContextOptions },
        { name: '/api/ai/deepgram', url: 'https://ghostboard.ai/api/ai/deepgram', handler: deepgramOptions },
        { name: '/api/desktop/heartbeat', url: 'https://ghostboard.ai/api/desktop/heartbeat', handler: desktopHeartbeatOptions },
        { name: '/api/desktop/updates', url: 'https://ghostboard.ai/api/desktop/updates/linux/x86_64/1.0.0', handler: desktopUpdatesOptions },
      ];

      for (const route of preflightHandlers) {
        const res = await route.handler(
          new NextRequest(route.url, {
            method: 'OPTIONS',
            headers: {
              host: 'ghostboard.ai',
              origin: 'https://tauri.localhost',
              'sec-fetch-site': 'cross-site',
            },
          })
        );
        expect(res.status, `${route.name} OPTIONS status`).toBe(204);
        expect(res.headers.get('Access-Control-Allow-Origin'), `${route.name} ACAO`).toBe('https://tauri.localhost');
        expect(res.headers.get('Access-Control-Allow-Credentials')).toBe('true');
        expect(res.headers.get('Access-Control-Allow-Headers')).toBe(DESKTOP_ALLOWED_HEADERS);
        expect(res.headers.get('Access-Control-Allow-Origin')).not.toBe('*');

        const blocked = await route.handler(
          new NextRequest(route.url, {
            method: 'OPTIONS',
            headers: {
              host: 'ghostboard.ai',
              origin: 'https://evil.attacker',
              'sec-fetch-site': 'cross-site',
            },
          })
        );
        expect(blocked.headers.get('Access-Control-Allow-Origin')).toBeNull();
      }

      const healthRes = await healthGet(
        new NextRequest('https://ghostboard.ai/api/health', {
          headers: {
            host: 'ghostboard.ai',
            origin: 'tauri://localhost',
            'sec-fetch-site': 'cross-site',
          },
        })
      );
      expect(healthRes.headers.get('Access-Control-Allow-Origin')).toBe('tauri://localhost');
      expect(getCorsHeaders(undefined)['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('passes chunked webhooks through proxy.ts without 411 while keeping body readable for HMAC verification and enforcing chunked size limits', async () => {
      type NextReqInit = ConstructorParameters<typeof NextRequest>[1];
      const secret = 'whsec_chunked_sprint3_secret_12345';
      const user = await createUser(`chunked_${Date.now()}@ghostboard.test`, 'Chunked Buyer', 'free');
      createdUserIds.push(user.id);

      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);

      const rawPayload = JSON.stringify({
        id: `evt_chunked_${Date.now()}`,
        type: 'checkout.session.completed',
        data: {
          object: {
            id: `cs_chunked_${Date.now()}`,
            client_reference_id: user.id,
            payment_status: 'paid',
            amount_total: 1500,
            currency: 'usd',
            customer_email: user.email,
            metadata: { userId: user.id, planId: 'pro_monthly', targetPlan: 'pro' },
          },
        },
      });

      const encoder = new TextEncoder();
      const splitPoint = Math.floor(rawPayload.length / 2);
      const chunkedStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(rawPayload.slice(0, splitPoint)));
          controller.enqueue(encoder.encode(rawPayload.slice(splitPoint)));
          controller.close();
        },
      });

      const webhookReq = new NextRequest('https://ghostboard.ai/api/billing/webhook?provider=stripe', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'transfer-encoding': 'chunked',
          'stripe-signature': signStripeWebhook(rawPayload, secret),
        },
        body: chunkedStream,
        duplex: 'half',
      } as unknown as NextReqInit);

      const proxyRes = await proxy(webhookReq);
      expect(proxyRes.status).toBe(200);

      // Switch off production DB requirement for billing persistence in test
      vi.stubEnv('NODE_ENV', 'test');
      const webhookRes = await billingWebhookPost(webhookReq);
      expect(webhookRes.status).toBe(200);
      const webhookJson = await webhookRes.json();
      expect(webhookJson.plan).toBe('pro');

      // Conflicting TE + CL still returns 400
      const conflictReq = new NextRequest('https://ghostboard.ai/api/billing/webhook', {
        method: 'POST',
        headers: {
          'transfer-encoding': 'chunked',
          'content-length': '64',
        },
      });
      expect((await proxy(conflictReq)).status).toBe(400);

      // Oversized chunked stream (> 2MB on standard /api/*) returns 413
      const oversizedStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(1.5 * 1024 * 1024));
          controller.enqueue(new Uint8Array(1.0 * 1024 * 1024));
          controller.close();
        },
      });
      const oversizedReq = new NextRequest('https://ghostboard.ai/api/auth/login', {
        method: 'POST',
        headers: { 'transfer-encoding': 'chunked' },
        body: oversizedStream,
        duplex: 'half',
      } as unknown as NextReqInit);
      expect((await proxy(oversizedReq)).status).toBe(413);
    });
  });

  describe('3. User L1 Cache TTL, Deepgram Ephemeral Caching & Gemini Model Config', () => {
    it('expires userCacheById and userCacheByEmail after 20s TTL and evicts oldest entries past MAX_USER_CACHE_ENTRIES', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));

      const sampleUser: CachedUser = {
        id: 'usr_ttl_1',
        email: 'ttl_user@ghostboard.ai',
        plan: 'pro',
        role: 'user',
        createdAt: new Date(),
      };
      setCachedUser(sampleUser);
      expect(getCachedUserById('usr_ttl_1')?.plan).toBe('pro');
      expect(getCachedUserByEmail('TTL_USER@ghostboard.ai')?.id).toBe('usr_ttl_1');

      vi.advanceTimersByTime(USER_CACHE_TTL_MS - 500);
      expect(getCachedUserById('usr_ttl_1')?.plan).toBe('pro');

      vi.advanceTimersByTime(600);
      expect(getCachedUserById('usr_ttl_1')).toBeNull();
      expect(getCachedUserByEmail('ttl_user@ghostboard.ai')).toBeNull();

      vi.useRealTimers();
      clearUserCache();

      for (let i = 0; i < MAX_USER_CACHE_ENTRIES + 25; i++) {
        setCachedUser({
          id: `usr_bound_${i}`,
          email: `bound_${i}@ghostboard.ai`,
          plan: 'free',
          createdAt: new Date(),
        });
      }
      const stats = getUserCacheStats();
      expect(stats.byIdSize).toBeLessThanOrEqual(MAX_USER_CACHE_ENTRIES);
      expect(stats.byEmailSize).toBeLessThanOrEqual(MAX_USER_CACHE_ENTRIES);
      expect(getCachedUserById('usr_bound_0')).toBeNull();
      expect(getCachedUserById(`usr_bound_${MAX_USER_CACHE_ENTRIES + 24}`)).not.toBeNull();
    });

    it('checks Deepgram ephemeral L1 cache BEFORE hourly rate limit bucket and supports long interviews', async () => {
      const cachedUser = await createUser(`dg_cache_${Date.now()}@ghostboard.test`, 'DG Cache User', 'pro');
      const longCallUser = await createUser(`dg_long_${Date.now()}@ghostboard.test`, 'DG Long Call', 'pro');
      createdUserIds.push(cachedUser.id, longCallUser.id);
      const cachedSession = await createSession(cachedUser.id, 'desktop');
      const longSession = await createSession(longCallUser.id, 'desktop');

      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('DATABASE_URL', 'postgresql://example:5432/db');
      vi.stubEnv('DEEPGRAM_API_KEY', 'dg_master_test_key_1234567890abcdef');

      vi.spyOn(rawPrisma.session, 'findUnique').mockImplementation((async (args: { where?: { token?: string } }) => {
        const tok = args?.where?.token;
        const userRecord =
          tok === cachedSession.token
            ? cachedUser
            : tok === longSession.token
              ? longCallUser
              : null;
        if (!userRecord || !tok) return null;
        return {
          token: tok,
          userId: userRecord.id,
          deviceType: 'desktop',
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 24 * 3600_000),
          user: {
            ...userRecord,
            role: 'user',
            trialQuestionsUsed: 0,
            stripeCustomerId: null,
            resumeContext: null,
            candidateProfile: null,
            passwordHash: null,
            isBanned: false,
            lastActiveAt: null,
          },
        } as never;
      }) as never);

      let upstreamMintCalls = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string) => {
          if (String(url).endsWith('/v1/projects')) {
            return new Response(JSON.stringify({ projects: [{ project_id: 'proj_123' }] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          if (String(url).includes('/v1/projects/proj_123/keys')) {
            upstreamMintCalls++;
            return new Response(JSON.stringify({ key: `dg_ephemeral_${upstreamMintCalls}` }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response('Not Found', { status: 404 });
        })
      );

      for (let i = 0; i < 25; i++) {
        const res = await deepgramGet(
          new NextRequest('https://ghostboard.ai/api/ai/deepgram', {
            method: 'GET',
            headers: {
              host: 'ghostboard.ai',
              origin: 'https://tauri.localhost',
              'sec-fetch-site': 'cross-site',
              authorization: `Bearer ${cachedSession.token}`,
              'cf-connecting-ip': '203.0.113.42',
            },
          })
        );
        expect(res.status, `Iteration ${i} should reuse L1 cache without 429`).toBe(200);
        expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tauri.localhost');
        const body = await res.json();
        expect(body.isEphemeral).toBe(true);
        expect(body.apiKey).toBe('dg_ephemeral_1');
      }
      expect(upstreamMintCalls).toBe(1);

      // Long-interview minting: > 10 fresh ephemeral tokens within 1 hour succeeds
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-25T11:00:00Z'));

      const mintsBefore = upstreamMintCalls;
      for (let i = 0; i < 15; i++) {
        const res = await deepgramGet(
          new NextRequest('https://ghostboard.ai/api/ai/deepgram', {
            method: 'GET',
            headers: {
              host: 'ghostboard.ai',
              origin: 'tauri://localhost',
              'sec-fetch-site': 'cross-site',
              authorization: `Bearer ${longSession.token}`,
              'cf-connecting-ip': '203.0.113.43',
            },
          })
        );
        expect(res.status, `Fresh mint #${i + 1} should succeed`).toBe(200);
        vi.advanceTimersByTime(47_000);
      }
      expect(upstreamMintCalls - mintsBefore).toBe(15);
    });

    it('keeps PRO_MODELS distinct from FLASH_MODELS, removes deprecated IDs/topP, and falls back cleanly on HTTP 400 parameter mismatch', async () => {
      expect(PRO_MODELS).not.toEqual(FLASH_MODELS);
      expect(PRO_MODELS).toContain('gemini-3.1-pro-preview');
      expect(FLASH_MODELS).not.toContain('gemini-3-flash-preview');
      expect(PRO_MODELS).not.toContain('gemini-3-flash-preview');
      expect(FLASH_MODELS).not.toContain('gemini-3.5-flash');

      expect(doesModelSupportThinkingBudget('gemini-3.5-flash-lite')).toBe(false);
      expect(doesModelSupportThinkingBudget('gemini-3.1-pro-preview')).toBe(false);
      expect(doesModelSupportThinkingBudget('gemini-3.8-flash')).toBe(true);

      const fastCfg = getFastStreamingGenerationConfig('gemini-3.8-flash');
      expect(fastCfg.topP).toBeUndefined();
      expect(fastCfg.thinkingConfig).toEqual({ thinkingBudget: 0 });

      const liteCfg = getFastStreamingGenerationConfig('gemini-3.5-flash-lite');
      expect(liteCfg.thinkingConfig).toBeUndefined();

      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('gemini-3.8-flash')) {
          return {
            ok: false,
            status: 400,
            statusText: 'Bad Request',
            text: async () => JSON.stringify({ error: { message: 'Unsupported parameter top_p for model' } }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Fallback model succeeded cleanly' }] } }],
          }),
        };
      });
      vi.stubGlobal('fetch', fetchMock);

      const fallbackRes = await callGeminiWithFallback({
        apiKey: 'test-gemini-key',
        models: ['gemini-3.8-flash', 'gemini-3.6-flash'],
        contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
        generationConfig: { topP: 0.9 },
      });
      expect(fallbackRes.ok).toBe(true);
      expect(fallbackRes.modelUsed).toBe('gemini-3.6-flash');
    });
  });

  describe('4. Package, Route Exports, CSP, Extension Download & Tauri v2 Updater Alignment', () => {
    it('places @prisma/client in dependencies, drops unused three deps, and keeps src/app/page.tsx free of invalid route exports', () => {
      const pkg = JSON.parse(readRepoFile('package.json')) as {
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
      };
      expect(pkg.dependencies['@prisma/client']).toBeTruthy();
      expect(pkg.devDependencies['@prisma/client']).toBeUndefined();
      expect(pkg.dependencies['three']).toBeUndefined();
      expect(pkg.devDependencies['@types/three']).toBeUndefined();

      const pageSrc = readRepoFile('src/app/page.tsx');
      expect(pageSrc).not.toContain('getDeepgramApiKey');
      expect(pageSrc).toContain("export { default } from './landing/page'");

      const nextCfg = readRepoFile('next.config.ts');
      expect(nextCfg).not.toContain('192.168.0.137');
      expect(nextCfg).not.toContain('img.clerk.com');
      expect(nextCfg).not.toContain('images.unsplash.com');
      expect(nextCfg).not.toContain('translate.google.com');
      expect(nextCfg).toContain("frame-ancestors 'self'");
    });

    it('never serves Linux AppImage for /api/download?os=extension and returns extension zip redirect/JSON', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('GitHub API mocked unavailable')));

      const redirectRes = await downloadGet(new NextRequest('https://ghostboard.ai/api/download?os=extension'));
      expect(redirectRes.status).toBe(302);
      const location = redirectRes.headers.get('location') || '';
      expect(location).toMatch(/\.(zip|crx)$/i);
      expect(location).not.toContain('.AppImage');

      const jsonRes = await downloadGet(
        new NextRequest('https://ghostboard.ai/api/download?os=extension&format=json')
      );
      expect(jsonRes.status).toBe(200);
      const jsonBody = await jsonRes.json();
      expect(jsonBody.os).toBe('extension');
      expect(jsonBody.url).toMatch(/\.(zip|crx)$/i);
      expect(jsonBody.url).not.toContain('.AppImage');
    });

    it('aligns Tauri v2 release asset filenames and ghostboard.ai canonical URL in /api/desktop/updates', async () => {
      const base = 'https://ghostboard.ai/releases/desktop';
      expect(resolveReleaseAssetUrl(base, '1.3.0', 'windows-x86_64', 'x86_64')).toBe(
        `${base}/v1.3.0/Ghostboard_1.3.0_x86_64-setup.exe`
      );
      expect(resolveReleaseAssetUrl(base, '1.3.0', 'windows-msi', 'x86_64')).toBe(
        `${base}/v1.3.0/Ghostboard_1.3.0_x86_64.msi`
      );
      expect(resolveReleaseAssetUrl(base, '1.3.0', 'darwin-aarch64', 'aarch64')).toBe(
        `${base}/v1.3.0/Ghostboard_1.3.0_aarch64.dmg`
      );
      expect(resolveReleaseAssetUrl(base, '1.3.0', 'linux-x86_64', 'x86_64')).toBe(
        `${base}/v1.3.0/Ghostboard_1.3.0_x86_64.AppImage`
      );

      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('DESKTOP_LATEST_VERSION', '1.3.0');
      vi.stubEnv('DESKTOP_RELEASE_SIGNATURE', 'mock_sig_v2');
      delete process.env.DESKTOP_RELEASE_BASE_URL;
      delete process.env.DESKTOP_RELEASE_URL;

      const res = await desktopUpdatesGet(
        new NextRequest('https://ghostboard.ai/api/desktop/updates/darwin-aarch64/aarch64/1.2.0', {
          headers: {
            host: 'ghostboard.ai',
            origin: 'tauri://localhost',
            'sec-fetch-site': 'cross-site',
          },
        }),
        { params: Promise.resolve({ target: 'darwin-aarch64', arch: 'aarch64', version: '1.2.0' }) }
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('tauri://localhost');
      const manifest = (await res.json()) as UpdateManifestResponse;
      expect(manifest.url).toBe('https://ghostboard.ai/releases/desktop/v1.3.0/Ghostboard_1.3.0_aarch64.dmg');
    });
  });
});
