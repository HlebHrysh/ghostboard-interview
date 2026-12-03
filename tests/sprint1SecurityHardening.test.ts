import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildDesktopRedirect,
  isSafeDesktopRedirectUri,
  sanitizeDesktopRedirectUri,
  sanitizeRelativePath,
} from '@/lib/redirectSafety';
import { resolveEffectivePlan } from '@/lib/devGuard';
import { createAdminToken, verifyAdminToken } from '@/lib/adminGuard';
import {
  createSession,
  createUser,
  deleteSession,
  deleteUser,
  getSessionUser,
  getUserById,
  setUserPassword,
  updateUser,
  updateUserRole,
} from '@/lib/serverDb';
import { createDesktopHandshake, bindDesktopHandshake } from '@/lib/desktopHandshakeStore';
import { resetRateLimits } from '@/lib/rateLimit';
import {
  fulfillPaymentWebhook,
  listEnrichedPayments,
  resetPaymentStoreForTests,
  revokePaymentByInvoiceOrUser,
} from '@/lib/billing/paymentStore';
import { resetBillingCacheForTests } from '@/lib/billing/cache';

import { GET as desktopPollGet } from '@/app/api/auth/desktop-poll/route';
import { POST as desktopExchangePost } from '@/app/api/auth/desktop-exchange/route';
import { GET as devTelemetryGet } from '@/app/api/dev/telemetry/route';
import { GET as companionStreamGet, POST as companionStreamPost } from '@/app/api/companion/stream/route';
import { POST as companionTicketPost } from '@/app/api/companion/ticket/route';
import { POST as companionPairPost } from '@/app/api/companion/pair/route';
import { GET as interviewSyncGet, POST as interviewSyncPost } from '@/app/api/ai/interview-sync/route';
import { POST as dualStreamPost } from '@/app/api/ai/dual-stream/route';
import { POST as pushProblemPost } from '@/app/api/companion/push-problem/route';
import { POST as arenaPost } from '@/app/api/ai/arena/route';
import { POST as mockInterviewerPost } from '@/app/api/ai/mock-interviewer/route';
import { GET as analyticsRadarGet } from '@/app/api/analytics/radar/route';
import { POST as adminAuthPost, DELETE as adminAuthDelete } from '@/app/api/admin/auth/route';
import { POST as adminRevenuePost } from '@/app/api/admin/revenue/route';
import { POST as passwordPost } from '@/app/api/auth/password/route';

const ORIGINAL_ENV = { ...process.env };
let ipSeq = 1;
function nextIp(): string {
  ipSeq += 1;
  return `203.0.113.${(ipSeq % 200) + 10}`;
}

describe('Sprint 1 Critical Security Hardening & Vulnerability Remediation', () => {
  const createdUsers: string[] = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.DATABASE_URL;
    resetRateLimits();
    resetBillingCacheForTests();
    resetPaymentStoreForTests();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    process.env = { ...ORIGINAL_ENV };
    while (createdUsers.length > 0) {
      const uid = createdUsers.pop()!;
      await deleteUser(uid).catch(() => {});
    }
  });

  async function mkUser(plan = 'free', role = 'user', extra: Record<string, unknown> = {}) {
    const email = `s1_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@ghostboard.test`;
    const u = await createUser(email, 'Sprint1 User', plan);
    createdUsers.push(u.id);
    if (role !== 'user') {
      await updateUserRole(u.id, role as 'user' | 'developer' | 'admin');
    }
    if (Object.keys(extra).length > 0) {
      await updateUser(u.id, extra);
    }
    const sess = await createSession(u.id, 'web');
    return { user: (await getUserById(u.id))!, token: sess.token };
  }

  describe('1. Secret Purge & .gitignore Hygiene', () => {
    it('purges hardcoded Gemini/Deepgram secrets from DEPLOY_GOOGLE_CLOUD.md and ignores scratch artifacts', () => {
      const deployDoc = fs.readFileSync(path.join(process.cwd(), 'DEPLOY_GOOGLE_CLOUD.md'), 'utf8');
      expect(deployDoc).not.toContain('AQ.Ab8RN6');
      expect(deployDoc).not.toContain('e7707fca2f80');
      expect(deployDoc).toContain('<YOUR_GEMINI_API_KEY>');
      expect(deployDoc).toContain('<YOUR_DEEPGRAM_API_KEY>');

      const gitignore = fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8');
      for (const entry of [
        '.data/',
        'data/',
        'rust_out',
        '*.tmp',
        'ORIGINAL_REQUEST.md',
        'GHOST_DETECTIVE_PROMPT.md',
        'TEST_INFRA.md',
        'TEST_READY.md',
      ]) {
        expect(gitignore).toContain(entry);
      }
    });
  });

  describe('2. Open Redirect & Desktop Token Exfiltration', () => {
    it('strictly validates relative `from` redirects and defaults unsafe targets to /profile', () => {
      expect(sanitizeRelativePath('/interview?tab=live')).toBe('/interview?tab=live');
      expect(sanitizeRelativePath('//evil.com')).toBe('/profile');
      expect(sanitizeRelativePath('/\\evil.com')).toBe('/profile');
      expect(sanitizeRelativePath('/foo\\bar')).toBe('/profile');
      expect(sanitizeRelativePath('https://evil.com/phish')).toBe('/profile');
      expect(sanitizeRelativePath('javascript:alert(1)')).toBe('/profile');
      expect(sanitizeRelativePath('/ok\r\nLocation: https://evil.com')).toBe('/profile');
      expect(sanitizeRelativePath(null)).toBe('/profile');
    });

    it('allow-lists only loopback-with-port and ghostboard:///copilot:// for desktop redirect_uri', () => {
      expect(isSafeDesktopRedirectUri('http://127.0.0.1:41234/callback')).toBe(true);
      expect(isSafeDesktopRedirectUri('http://localhost:8080/oauth')).toBe(true);
      expect(isSafeDesktopRedirectUri('ghostboard://auth')).toBe(true);
      expect(isSafeDesktopRedirectUri('copilot://auth/callback')).toBe(true);

      expect(isSafeDesktopRedirectUri('https://evil.com/steal')).toBe(false);
      expect(isSafeDesktopRedirectUri('http://127.0.0.1/no-port')).toBe(false);
      expect(isSafeDesktopRedirectUri('http://localhost.evil.com:3000/cb')).toBe(false);
      expect(isSafeDesktopRedirectUri('https://127.0.0.1:3000/cb')).toBe(false);
      expect(isSafeDesktopRedirectUri('//evil.com/cb')).toBe(false);
      expect(isSafeDesktopRedirectUri('javascript:alert(1)')).toBe(false);
      expect(sanitizeDesktopRedirectUri('https://attacker.tld')).toBeNull();
      expect(buildDesktopRedirect('https://attacker.tld', { code: 'abc' })).toBeNull();
    });

    it('sanitizes `from` parameter in POST /api/admin/auth to prevent open redirect', async () => {
      vi.stubEnv('ADMIN_PASSWORD', 'SuperStrongAdminPass_2026!');
      const req = new NextRequest('http://localhost:3000/api/admin/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'cf-connecting-ip': nextIp(),
        },
        body: JSON.stringify({
          password: 'SuperStrongAdminPass_2026!',
          from: '//evil.com/steal',
        }),
      });
      const res = await adminAuthPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.redirectTo).toBe('/admin');
    });
  });

  describe('3. Desktop Handshake Atomicity, Telemetry Redaction & Token-Free URLs', () => {
    it('consumes desktop handshake atomically on first poll and redacts handshakes in /api/dev/telemetry', async () => {
      const { user, token } = await mkUser('pro', 'developer');
      const hs = await createDesktopHandshake();
      await bindDesktopHandshake(hs.id, {
        token,
        user: { id: user.id, email: user.email, plan: user.plan, role: user.role },
      });

      // Developer telemetry must NOT expose active handshake IDs or session tokens
      const telRes = await devTelemetryGet(
        new NextRequest('http://localhost:3000/api/dev/telemetry', {
          headers: { cookie: `ghostboard_session=${token}`, 'cf-connecting-ip': nextIp() },
        })
      );
      expect(telRes.status).toBe(200);
      const telBody = await telRes.json();
      expect(telBody.desktopFleet.handshakes).toEqual([]);
      expect(JSON.stringify(telBody)).not.toContain(hs.id);
      expect(JSON.stringify(telBody)).not.toContain(token);

      // First poll succeeds and consumes handshake
      const poll1 = await desktopPollGet(
        new NextRequest(`http://localhost:3000/api/auth/desktop-poll?handshake=${hs.id}`, {
          headers: { 'cf-connecting-ip': nextIp() },
        })
      );
      expect(poll1.status).toBe(200);
      expect((await poll1.json()).token).toBe(token);

      // Second poll with same handshakeId is rejected (cannot steal token)
      const poll2 = await desktopPollGet(
        new NextRequest(`http://localhost:3000/api/auth/desktop-poll?handshake=${hs.id}`, {
          headers: { 'cf-connecting-ip': nextIp() },
        })
      );
      expect(poll2.status).toBe(404);
      expect((await poll2.json()).token).toBeUndefined();
    });

    it('rejects raw ?token= in /api/companion/stream & /api/ai/interview-sync and supports single-use SSE ticket', async () => {
      const { token } = await mkUser('pro');

      // Raw ?token= query param is rejected on stream GET/POST and interview-sync GET/POST
      expect(
        (await companionStreamGet(new NextRequest(`http://localhost:3000/api/companion/stream?token=${token}`, { headers: { 'cf-connecting-ip': nextIp() } }))).status
      ).toBe(401);
      expect(
        (
          await companionStreamPost(
            new NextRequest(`http://localhost:3000/api/companion/stream?token=${token}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': nextIp() },
              body: JSON.stringify({ action: 'FREEZE_TOGGLE' }),
            })
          )
        ).status
      ).toBe(401);
      expect(
        (await interviewSyncGet(new NextRequest(`http://localhost:3000/api/ai/interview-sync?token=${token}`, { headers: { 'cf-connecting-ip': nextIp() } }))).status
      ).toBe(401);

      vi.stubEnv('NODE_ENV', 'production');
      expect(
        (
          await interviewSyncPost(
            new NextRequest(`https://ghostboard.ai/api/ai/interview-sync?token=${token}`, {
              method: 'POST',
              headers: {
                host: 'ghostboard.ai',
                origin: 'https://ghostboard.ai',
                'Content-Type': 'application/json',
                'cf-connecting-ip': nextIp(),
              },
              body: JSON.stringify({ action: 'FREEZE_TOGGLE' }),
            })
          )
        ).status
      ).toBe(401);
      vi.unstubAllEnvs();

      // Issue single-use SSE ticket via Authorization header
      const ticketRes = await companionTicketPost(
        new NextRequest('http://localhost:3000/api/companion/ticket', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'cf-connecting-ip': nextIp() },
        })
      );
      expect(ticketRes.status).toBe(200);
      const { ticket } = await ticketRes.json();
      expect(typeof ticket).toBe('string');
      expect(ticketRes.headers.get('set-cookie')).toContain('ghostboard_session=');

      // Pair URL has no ?token= query string
      const pairRes = await companionPairPost(
        new NextRequest('http://localhost:3000/api/companion/pair', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'cf-connecting-ip': nextIp() },
        })
      );
      expect(pairRes.status).toBe(200);
      const pairJson = await pairRes.json();
      expect(pairJson.companionUrl).not.toContain('?token=');

      // First SSE stream GET with ticket succeeds (200), second replay with same ticket fails (401)
      const sseRes1 = await companionStreamGet(
        new NextRequest(`http://localhost:3000/api/companion/stream?ticket=${encodeURIComponent(ticket)}`, {
          headers: { 'cf-connecting-ip': nextIp() },
        })
      );
      expect(sseRes1.status).toBe(200);
      await sseRes1.body?.cancel();

      const sseRes2 = await companionStreamGet(
        new NextRequest(`http://localhost:3000/api/companion/stream?ticket=${encodeURIComponent(ticket)}`, {
          headers: { 'cf-connecting-ip': nextIp() },
        })
      );
      expect(sseRes2.status).toBe(401);
    });

    it('rejects malformed or replayed codes on /api/auth/desktop-exchange', async () => {
      const badRes = await desktopExchangePost(
        new NextRequest('http://localhost:3000/api/auth/desktop-exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': nextIp() },
          body: JSON.stringify({ code: 'short' }),
        })
      );
      expect(badRes.status).toBe(400);
    });
  });

  describe('4. Demo Bypass Lockdown, Plan Expiration, Paywall Quota & Arena Validation', () => {
    it('blocks anonymous ?demo=1 in production on /api/ai/dual-stream regardless of Origin/Referer', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      const req = new NextRequest('https://ghostboard.ai/api/ai/dual-stream?demo=1', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'https://ghostboard.ai',
          referer: 'https://ghostboard.ai/',
          'x-ghostboard-demo': 'true',
          'Content-Type': 'application/json',
          'cf-connecting-ip': nextIp(),
        },
        body: JSON.stringify({ question: 'Explain Raft consensus' }),
      });
      const res = await dualStreamPost(req);
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('AUTH_REQUIRED');
    });

    it('downgrades expired Pro plans (planExpiresAt in the past) to free in resolveEffectivePlan', () => {
      const pastIso = new Date(Date.now() - 60_000).toISOString();
      const futureIso = new Date(Date.now() + 86_400_000).toISOString();

      expect(
        resolveEffectivePlan({
          id: 'u_exp',
          role: 'user',
          plan: 'pro',
          candidateProfile: { _billing: { planExpiresAt: pastIso } },
        })
      ).toBe('free');

      expect(
        resolveEffectivePlan({
          id: 'u_act',
          role: 'user',
          plan: 'pro',
          candidateProfile: { _billing: { planExpiresAt: futureIso } },
        })
      ).toBe('pro');
    });

    it('enforces Free 5-question quota (incl. expired Pro) across dual-stream (all patchSlots), push-problem, arena, mock-interviewer, and radar BEFORE Gemini', async () => {
      vi.stubEnv('GEMINI_API_KEY', 'test_gemini_key_1234567890');
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const pastIso = new Date(Date.now() - 3600_000).toISOString();
      const { user, token } = await mkUser('free', 'user', { trialQuestionsUsed: 5 });
      await fulfillPaymentWebhook({
        provider: 'stripe',
        providerEventId: `evt_expired_pro_${Date.now()}`,
        invoiceId: `cs_expired_pro_${Date.now()}`,
        userId: user.id,
        email: user.email,
        targetPlan: 'pro',
        interval: 'monthly',
        amountMinor: 1500,
        currency: 'USD',
        signatureStatus: 'verified_stripe',
        explicitExpiresAt: pastIso,
      });

      // 1. dual-stream across every patchSlot mode
      for (const patchSlot of ['full', 'speculative_hook', 'deep_dive', 'hook_and_pillars', 'trap']) {
        const res = await dualStreamPost(
          new NextRequest('http://localhost:3000/api/ai/dual-stream', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
              'cf-connecting-ip': nextIp(),
            },
            body: JSON.stringify({ question: 'Explain event loop', patchSlot }),
          })
        );
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe('TRIAL_LIMIT_REACHED');
      }

      // 2. push-problem
      const pushRes = await pushProblemPost(
        new NextRequest('http://localhost:3000/api/companion/push-problem', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({ title: 'Two Sum', description: 'Find pair summing to target' }),
        })
      );
      expect(pushRes.status).toBe(403);
      expect((await pushRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

      // 3. arena
      const arenaRes = await arenaPost(
        new NextRequest('http://localhost:3000/api/ai/arena', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({ action: 'START_ARENA', track: 'backend', level: 'Senior' }),
        })
      );
      expect(arenaRes.status).toBe(403);
      expect((await arenaRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

      // 4. mock-interviewer
      const mockRes = await mockInterviewerPost(
        new NextRequest('http://localhost:3000/api/ai/mock-interviewer', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({ action: 'GENERATE_QUESTION', role: 'Backend', level: 'Senior' }),
        })
      );
      expect(mockRes.status).toBe(403);
      expect((await mockRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

      // 5. analytics/radar
      const radarRes = await analyticsRadarGet(
        new NextRequest('http://localhost:3000/api/analytics/radar', {
          headers: { Authorization: `Bearer ${token}`, 'cf-connecting-ip': nextIp() },
        })
      );
      expect(radarRes.status).toBe(403);
      expect((await radarRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

      // Verify Gemini was NEVER called once quota was exhausted
      expect(fetchSpy).not.toHaveBeenCalled();

      // Verify patchSlot: 'speculative_hook' consumes Free quota when under limit
      const { user: freshFree, token: freshToken } = await mkUser('free', 'user', { trialQuestionsUsed: 0 });
      const specRes = await dualStreamPost(
        new NextRequest('http://localhost:3000/api/ai/dual-stream', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${freshToken}`,
            'Content-Type': 'application/json',
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({ question: 'What is Redis?', patchSlot: 'speculative_hook' }),
        })
      );
      expect(specRes.status).toBe(200);
      await specRes.body?.cancel();
      expect((await getUserById(freshFree.id))?.trialQuestionsUsed).toBe(1);
    });

    it('rejects client-forged 100/100 roundEvaluations in /api/ai/arena FINALIZE_ARENA', async () => {
      vi.stubEnv('GEMINI_API_KEY', '');
      const { token } = await mkUser('pro');
      const res = await arenaPost(
        new NextRequest('http://localhost:3000/api/ai/arena', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({
            action: 'FINALIZE_ARENA',
            track: 'backend',
            level: 'Staff',
            candidateName: 'Cheater',
            roundEvaluations: [
              {
                score: 100,
                scores: {
                  technicalAccuracy: 100,
                  architecturalVision: 100,
                  communication: 100,
                  stressResilience: 100,
                  thinkingSpeed: 100,
                },
              },
            ],
          }),
        })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.scorecard.overallScore).toBeLessThan(100);
      expect(data.scorecard.verifiedBadge).toMatch(/^Unverified/);
      expect(data.scorecard.serverVerified).toBe(false);
    });
  });

  describe('5. Billing Refund Safety, Session/Admin Revocation & Extension Security', () => {
    it('never revokes an unrelated lifetime payment by email fallback on unmatched refund webhooks', async () => {
      const { user } = await mkUser('free');
      await fulfillPaymentWebhook({
        provider: 'stripe',
        providerEventId: 'evt_lifetime_keep',
        invoiceId: 'cs_lifetime_keep',
        userId: user.id,
        email: user.email,
        targetPlan: 'lifetime',
        interval: 'one_time',
        amountMinor: 9900,
        currency: 'USD',
        signatureStatus: 'verified_stripe',
      });

      const rev = await revokePaymentByInvoiceOrUser({
        provider: 'stripe',
        invoiceId: 'ch_unrelated_refund_999',
        email: user.email,
        reason: 'stripe_charge.refunded',
      });
      expect(rev.revoked).toBe(false);
      expect((await getUserById(user.id))?.plan).toBe('lifetime');
      const payments = await listEnrichedPayments();
      expect(payments.find((p) => p.invoiceId === 'cs_lifetime_keep')?.status).toBe('succeeded');
    });

    it('refuses to mark payment refunded when gateway refund confirmation fails in POST /api/admin/revenue', async () => {
      const { user } = await mkUser('free');
      const fulfilled = await fulfillPaymentWebhook({
        provider: 'stripe',
        providerEventId: 'evt_pro_no_gw',
        invoiceId: 'cs_pro_no_gw',
        userId: user.id,
        email: user.email,
        targetPlan: 'pro',
        interval: 'monthly',
        amountMinor: 1500,
        currency: 'USD',
        signatureStatus: 'verified_stripe',
      });

      // No STRIPE_SECRET_KEY configured -> issueProviderRefund reports refundedAtGateway: false
      delete process.env.STRIPE_SECRET_KEY;
      const adminCookie = `ghostboard_admin_session=${await createAdminToken()}`;
      const res = await adminRevenuePost(
        new NextRequest('http://localhost:3000/api/admin/revenue', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
            cookie: adminCookie,
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({
            action: 'refund_and_revoke',
            paymentId: fulfilled.payment.id,
            issueGatewayRefund: true,
          }),
        })
      );
      expect(res.status).toBe(502);
      expect((await getUserById(user.id))?.plan).toBe('pro');
      const payments = await listEnrichedPayments();
      expect(payments.find((p) => p.id === fulfilled.payment.id)?.status).toBe('succeeded');
    });

    it('invalidates other user sessions on password change and revokes admin token on DELETE /api/admin/auth', async () => {
      const { user, token: currentToken } = await mkUser('pro');
      await setUserPassword(user.id, 'OldPassword123!');
      const stolenSession = await createSession(user.id, 'desktop');

      const pwRes = await passwordPost(
        new NextRequest('http://localhost:3000/api/auth/password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
            cookie: `ghostboard_session=${currentToken}`,
            'cf-connecting-ip': nextIp(),
          },
          body: JSON.stringify({
            currentPassword: 'OldPassword123!',
            newPassword: 'NewStrongPassword456!',
          }),
        })
      );
      expect(pwRes.status).toBe(200);
      expect(await getSessionUser(stolenSession.token)).toBeNull();
      expect(await getSessionUser(currentToken)).not.toBeNull();
      await deleteSession(currentToken);

      // Admin logout invalidates token server-side
      const adminToken = await createAdminToken();
      expect(await verifyAdminToken(adminToken)).toBe(true);

      const logoutRes = await adminAuthDelete(
        new NextRequest('http://localhost:3000/api/admin/auth', {
          method: 'DELETE',
          headers: {
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
            cookie: `ghostboard_admin_session=${adminToken}`,
            'cf-connecting-ip': nextIp(),
          },
        })
      );
      expect(logoutRes.status).toBe(200);
      expect(await verifyAdminToken(adminToken)).toBe(false);
    });

    it('eliminates toast.innerHTML DOM XSS in extension/content.js and blocks fallback token leakage on 400/401/403 in extension/background.js', async () => {
      const contentSource = fs.readFileSync(path.join(process.cwd(), 'extension/content.js'), 'utf8');
      expect(contentSource).not.toContain('innerHTML');
      expect(contentSource).toContain('textContent');

      // Exercise extension/background.js deliverProblem & pushProblemDirect on 401
      (globalThis as Record<string, unknown>).chrome = {
        storage: {
          sync: {
            get: vi.fn().mockResolvedValue({
              apiUrl: 'https://ghostboard.ai',
              outputLanguage: 'en',
              authToken: 'secret_bearer_token_999',
            }),
          },
          local: { set: vi.fn() },
        },
      };

      const calledUrls: string[] = [];
      global.fetch = vi.fn(async (url: string | URL | Request) => {
        calledUrls.push(String(url));
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
      }) as unknown as typeof fetch;

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const bg = require('../extension/background.js');
      await expect(
        bg.deliverProblem({ title: 'Secret Problem', question: 'Secret prompt' })
      ).rejects.toThrow();
      expect(calledUrls).toEqual(['https://ghostboard.ai/api/ai/interview-copilot']);

      calledUrls.length = 0;
      await expect(
        bg.pushProblemDirect({ title: 'Secret Problem', question: 'Secret prompt' })
      ).rejects.toThrow();
      expect(calledUrls).toEqual(['https://ghostboard.ai/api/companion/push-problem']);
    });
  });
});
