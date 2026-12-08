import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { proxy } from '@/proxy';
import {
  getSafeCorsHeaders,
  isValidIp,
  resetRateLimits,
  validateOrigin,
  validateStrictSameOrigin,
} from '@/lib/rateLimit';
import { createAdminToken } from '@/lib/adminGuard';
import {
  createSession,
  createUser,
  getUserById,
  isDatabaseConnectivityError,
  resetDbCircuitBreaker,
  saveInterviewSession,
  setUserPassword,
  updateUser,
  updateUserCandidateProfile,
} from '@/lib/serverDb';
import { syncStore } from '@/lib/interviewSyncStore';
import {
  createOAuthState,
  getAppBaseUrl,
  sanitizeRelativeRedirectPath,
  validateOAuthState,
} from '@/lib/oauth';
import { processVerifiedWebhookRequest } from '@/lib/billing/webhookProcessor';
import {
  resetPaymentStoreForTests,
  revokePaymentByInvoiceOrUser,
} from '@/lib/billing/paymentStore';
import { resetBillingCacheForTests } from '@/lib/billing/cache';

import { POST as pushProblemPost } from '@/app/api/companion/push-problem/route';
import { GET as ttsGet } from '@/app/api/audio/tts/route';
import { POST as mockInterviewerPost } from '@/app/api/ai/mock-interviewer/route';
import { POST as resumeParsePost } from '@/app/api/resume/parse/route';
import { GET as deepgramGet } from '@/app/api/ai/deepgram/route';
import { POST as sharePost } from '@/app/api/sessions/share/route';
import { GET as profileContextGet } from '@/app/api/profile/context/route';
import { GET as adminUsersGet } from '@/app/api/admin/users/route';
import { GET as adminUserByIdGet } from '@/app/api/admin/users/[id]/route';
import { POST as adminAuthPost } from '@/app/api/admin/auth/route';
import { POST as stripeConfigPost } from '@/app/api/stripe/config/route';
import { POST as forgotPasswordPost } from '@/app/api/auth/forgot-password/route';
import { POST as resetPasswordPost } from '@/app/api/auth/reset-password/route';
import { DELETE as accountDelete } from '@/app/api/auth/account/route';
import { GET as notificationsGet, POST as notificationsPost } from '@/app/api/profile/notifications/route';
import { POST as funnelPost } from '@/app/api/analytics/funnel/route';
import { verifyPassword } from '@/lib/serverDb';
import { consumeOneTimeCode, issueOneTimeCode } from '@/lib/oneTimeCodeStore';

const ORIGINAL_ENV = { ...process.env };
let ipSeq = 10;

function nextSyntheticIp(): string {
  ipSeq += 1;
  return `198.51.100.${(ipSeq % 200) + 10}`;
}

function signStripeWebhook(rawBody: string, secret: string, ts = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  return `t=${ts},v1=${sig}`;
}

describe('Pre-Production Security Audit Hardening Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.DATABASE_URL;
    resetRateLimits();
    resetBillingCacheForTests();
    resetPaymentStoreForTests();
    resetDbCircuitBreaker();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = { ...ORIGINAL_ENV };
  });

  describe('1. Proxy & HTTP Request Smuggling Guards (src/proxy.ts)', () => {
    it('rejects conflicting Transfer-Encoding: chunked + Content-Length with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'transfer-encoding': 'chunked',
          'content-length': '42',
        },
      });
      const res = await proxy(req);
      expect(res.status).toBe(400);
    });

    it('rejects malformed non-numeric Content-Length with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'content-length': 'abc',
        },
      });
      const res = await proxy(req);
      expect(res.status).toBe(400);
    });

    it('rejects oversized DELETE payload (> 2MB) with 413', async () => {
      const req = new NextRequest('http://localhost:3000/api/sessions/history', {
        method: 'DELETE',
        headers: {
          'content-length': '3000000',
        },
      });
      const res = await proxy(req);
      expect(res.status).toBe(413);
    });

    it('blocks /sandbox, /checkout/simulator, /api/qa/control, and /api/billing/sandbox/confirm in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      delete process.env.ENABLE_PROD_SIMULATOR;

      const sandboxRes = await proxy(new NextRequest('https://ghostboard.ai/sandbox'));
      expect(sandboxRes.status).toBe(307);

      const simRes = await proxy(new NextRequest('https://ghostboard.ai/checkout/simulator'));
      expect(simRes.status).toBe(307);
      expect(simRes.headers.get('location')).toBe('https://ghostboard.ai/pricing?error=simulator_disabled');

      const qaRes = await proxy(
        new NextRequest('https://ghostboard.ai/api/qa/control', { method: 'POST' })
      );
      expect(qaRes.status).toBe(403);

      const sbxBillingRes = await proxy(
        new NextRequest('https://ghostboard.ai/api/billing/sandbox/confirm', { method: 'POST' })
      );
      expect(sbxBillingRes.status).toBe(403);
    });

    it('blocks /api/dev/telemetry without a valid ghostboard_session cookie format with 403', async () => {
      const noCookieRes = await proxy(new NextRequest('https://ghostboard.ai/api/dev/telemetry'));
      expect(noCookieRes.status).toBe(403);

      const badTokenReq = new NextRequest('https://ghostboard.ai/api/dev/telemetry', {
        headers: { cookie: 'ghostboard_session=bad' },
      });
      const badTokenRes = await proxy(badTokenReq);
      expect(badTokenRes.status).toBe(403);
    });
  });

  describe('2. IP Validation & CSRF Origin / CORS Hygiene', () => {
    it('validates IPv4 octets and IPv6 strictly via isValidIp', () => {
      expect(isValidIp('203.0.113.10')).toBe(true);
      expect(isValidIp('2001:db8::1')).toBe(true);
      expect(isValidIp('999.1.1.1')).toBe(false);
      expect(isValidIp('evil.com')).toBe(false);
      expect(isValidIp('1.1.1.1, 2.2.2.2')).toBe(false);
    });

    it('rejects cross-site sec-fetch-site, spoofed leetcode domains, and localhost in production', () => {
      vi.stubEnv('NODE_ENV', 'production');

      const crossSiteReq = new NextRequest('https://ghostboard.ai/api/ai/dual-stream', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          'sec-fetch-site': 'cross-site',
        },
      });
      expect(validateOrigin(crossSiteReq)).toBe(false);

      const evilLeetcodeReq = new NextRequest('https://ghostboard.ai/api/companion/push-problem', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'https://evil-leetcode.com',
        },
      });
      expect(validateOrigin(evilLeetcodeReq)).toBe(false);

      const prodLocalReq = new NextRequest('https://ghostboard.ai/api/auth/login', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'http://localhost:3000',
        },
      });
      expect(validateOrigin(prodLocalReq)).toBe(false);
    });

    it('validateStrictSameOrigin rejects chrome-extension:// and tauri:// while allowing exact same-origin', () => {
      const extReq = new NextRequest('https://ghostboard.ai/api/admin/auth', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'chrome-extension://abcdefghijklmnop',
        },
      });
      expect(validateStrictSameOrigin(extReq)).toBe(false);

      const tauriReq = new NextRequest('https://ghostboard.ai/api/admin/auth', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'tauri://localhost',
        },
      });
      expect(validateStrictSameOrigin(tauriReq)).toBe(false);

      const sameReq = new NextRequest('https://ghostboard.ai/api/admin/auth', {
        method: 'POST',
        headers: {
          host: 'ghostboard.ai',
          origin: 'https://ghostboard.ai',
        },
      });
      expect(validateStrictSameOrigin(sameReq)).toBe(true);
    });

    it('getSafeCorsHeaders omits ACAO for untrusted origins and never emits wildcard *', () => {
      const untrustedReq = new NextRequest('https://ghostboard.ai/api/companion/push-problem', {
        headers: {
          host: 'ghostboard.ai',
          origin: 'https://evil.example',
        },
      });
      const headers = getSafeCorsHeaders(untrustedReq);
      expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
      expect(Object.values(headers)).not.toContain('*');
    });
  });

  describe('3. API Authentication, RBAC, Banned Accounts & IDOR', () => {
    it('companion/push-problem rejects unauthenticated (401), banned (403), and binds QA strictly to user.id (no userId IDOR)', async () => {
      delete process.env.GEMINI_API_KEY;
      const ip = nextSyntheticIp();

      const unauthReq = new NextRequest('http://localhost:3000/api/companion/push-problem', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': ip,
        },
        body: JSON.stringify({ title: 'Two Sum', userId: 'victim_user_id' }),
      });
      expect((await pushProblemPost(unauthReq)).status).toBe(401);

      const attacker = await createUser(`attacker_${Date.now()}@ghostboard.test`, 'Attacker', 'free');
      const victim = await createUser(`victim_${Date.now()}@ghostboard.test`, 'Victim', 'free');
      const attackerSession = await createSession(attacker.id, 'web');

      const idorReq = new NextRequest('http://localhost:3000/api/companion/push-problem', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
          cookie: `ghostboard_session=${attackerSession.token}`,
        },
        body: JSON.stringify({
          title: 'Two Sum Problem',
          description: 'Find two numbers adding to target',
          userId: victim.id,
        }),
      });
      const idorRes = await pushProblemPost(idorReq);
      expect(idorRes.status).toBe(200);

      const victimState = await syncStore.getState(victim.id);
      const attackerState = await syncStore.getState(attacker.id);
      expect(victimState.qas.length).toBe(0);
      expect(attackerState.qas.some((q) => q.question.includes('Two Sum'))).toBe(true);

      await updateUser(attacker.id, { isBanned: true });
      const bannedReq = new NextRequest('http://localhost:3000/api/companion/push-problem', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
          cookie: `ghostboard_session=${attackerSession.token}`,
        },
        body: JSON.stringify({ title: 'Banned Attempt' }),
      });
      const bannedRes = await pushProblemPost(bannedReq);
      expect(bannedRes.status).toBe(403);
      expect((await bannedRes.json()).code).toBe('ACCOUNT_SUSPENDED');
    });

    it('audio/tts enforces authentication (401), caps text <= 1000 (400), and blocks path traversal voice slugs (400)', async () => {
      const unauthRes = await ttsGet(
        new NextRequest('http://localhost:3000/api/audio/tts?text=Hello', {
          headers: { 'cf-connecting-ip': nextSyntheticIp() },
        })
      );
      expect(unauthRes.status).toBe(401);

      const user = await createUser(`tts_${Date.now()}@ghostboard.test`, 'TTS User', 'pro');
      const session = await createSession(user.id);

      const longTextRes = await ttsGet(
        new NextRequest(`http://localhost:3000/api/audio/tts?text=${'a'.repeat(1005)}`, {
          headers: {
            'cf-connecting-ip': nextSyntheticIp(),
            cookie: `ghostboard_session=${session.token}`,
          },
        })
      );
      expect(longTextRes.status).toBe(400);

      const badVoiceRes = await ttsGet(
        new NextRequest('http://localhost:3000/api/audio/tts?text=Hello&voice=../../etc/passwd', {
          headers: {
            'cf-connecting-ip': nextSyntheticIp(),
            cookie: `ghostboard_session=${session.token}`,
          },
        })
      );
      expect(badVoiceRes.status).toBe(400);
    });

    it('ai/mock-interviewer rejects unauthenticated calls with 401', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/mock-interviewer', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ action: 'GENERATE_QUESTION', role: 'Backend', level: 'Senior' }),
      });
      const res = await mockInterviewerPost(req);
      expect(res.status).toBe(401);
    });

    it('resume/parse rejects unauthenticated requests with 401 before body parsing and rejects authenticated bad magic bytes with 400', async () => {
      const badPdfUnauthReq = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({
          fileBase64: Buffer.from('not-a-pdf').toString('base64'),
        }),
      });
      expect((await resumeParsePost(badPdfUnauthReq)).status).toBe(401);

      const validPdfNoAuthReq = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({
          fileBase64: Buffer.from('%PDF-1.4\n%fake').toString('base64'),
        }),
      });
      expect((await resumeParsePost(validPdfNoAuthReq)).status).toBe(401);

      const authedUser = await createUser(`resume_${Date.now()}@ghostboard.test`, 'Resume User', 'free');
      const authedSess = await createSession(authedUser.id);
      const badPdfAuthedReq = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${authedSess.token}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({
          fileBase64: Buffer.from('not-a-pdf').toString('base64'),
        }),
      });
      expect((await resumeParsePost(badPdfAuthedReq)).status).toBe(400);
    });

    it('ai/deepgram blocks ?demo=1 authentication bypass in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      const req = new NextRequest('https://ghostboard.ai/api/ai/deepgram?demo=1', {
        headers: {
          host: 'ghostboard.ai',
          'cf-connecting-ip': nextSyntheticIp(),
        },
      });
      const res = await deepgramGet(req);
      expect(res.status).toBe(401);
    });

    it('sessions/share blocks cross-user IDOR sharing (userB cannot share userA session -> 404)', async () => {
      const userA = await createUser(`share_a_${Date.now()}@ghostboard.test`, 'Owner A', 'free');
      const userB = await createUser(`share_b_${Date.now()}@ghostboard.test`, 'Attacker B', 'free');
      const sessionB = await createSession(userB.id);

      const savedA = await saveInterviewSession(userA.id, {
        title: 'Confidential Session A',
        durationSec: 120,
        items: [{ question: 'Secret Q', quickAnswer: 'Secret A' }],
      });

      const shareReq = new NextRequest('http://localhost:3000/api/sessions/share', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
          cookie: `ghostboard_session=${sessionB.token}`,
        },
        body: JSON.stringify({ historyId: savedA.id }),
      });
      const shareRes = await sharePost(shareReq);
      expect(shareRes.status).toBe(404);
    });

    it('profile/context strips _billing and updateUserCandidateProfile blocks _billing / prototype pollution overwrite', async () => {
      const user = await createUser(`profile_${Date.now()}@ghostboard.test`, 'Profile User', 'pro');
      const session = await createSession(user.id);

      const mutableUser = await getUserById(user.id);
      if (mutableUser) {
        (mutableUser as unknown as { candidateProfile: unknown }).candidateProfile = {
          role: 'Staff',
          _billing: { provider: 'stripe', lastPaymentId: 'pay_secret_123' },
        };
      }

      const maliciousPayload = JSON.parse(
        '{"role":"Architect","_billing":{"provider":"spoofed","lastPaymentId":"hijacked"},"__proto__":{"polluted":true}}'
      );
      await updateUserCandidateProfile(user.id, maliciousPayload);

      const stored = await getUserById(user.id);
      const storedProfile = stored?.candidateProfile as Record<string, unknown>;
      expect((storedProfile._billing as { provider?: string })?.provider).toBe('stripe');
      expect((storedProfile._billing as { lastPaymentId?: string })?.lastPaymentId).toBe('pay_secret_123');
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();

      const ctxReq = new NextRequest('http://localhost:3000/api/profile/context', {
        headers: { cookie: `ghostboard_session=${session.token}` },
      });
      const ctxRes = await profileContextGet(ctxReq);
      expect(ctxRes.status).toBe(200);
      const ctxJson = await ctxRes.json();
      expect(ctxJson.candidateProfile._billing).toBeUndefined();
      expect(ctxJson.candidateProfile.role).toBe('Architect');
    });

    it('admin user endpoints strip passwordHash and admin/auth enforces strong password + strict origin', async () => {
      vi.stubEnv('ADMIN_SECRET', 'super_secret_admin_signing_key_32c');
      const targetUser = await createUser(`hashed_${Date.now()}@ghostboard.test`, 'Hashed User', 'free');
      await setUserPassword(targetUser.id, 'StrongPass123!');

      const adminToken = await createAdminToken();

      const listReq = new NextRequest('http://localhost:3000/api/admin/users?format=array', {
        headers: {
          cookie: `ghostboard_admin_session=${adminToken}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
      });
      const listRes = await adminUsersGet(listReq);
      expect(listRes.status).toBe(200);
      const usersList = (await listRes.json()) as Array<Record<string, unknown>>;
      const found = usersList.find((u) => u.id === targetUser.id);
      expect(found).toBeDefined();
      expect(found?.passwordHash).toBeUndefined();

      const singleReq = new NextRequest(`http://localhost:3000/api/admin/users/${targetUser.id}`, {
        headers: {
          cookie: `ghostboard_admin_session=${adminToken}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
      });
      const singleRes = await adminUserByIdGet(singleReq, {
        params: Promise.resolve({ id: targetUser.id }),
      });
      expect(singleRes.status).toBe(200);
      const singleJson = (await singleRes.json()) as Record<string, unknown>;
      expect(singleJson.passwordHash).toBeUndefined();

      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('ADMIN_PASSWORD', 'short123');
      const weakPassReq = new NextRequest('https://ghostboard.ai/api/admin/auth', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'ghostboard.ai',
          origin: 'https://ghostboard.ai',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ password: 'short123' }),
      });
      expect((await adminAuthPost(weakPassReq)).status).toBe(503);

      vi.stubEnv('ADMIN_PASSWORD', 'VeryStrongAdminPasswordAtLeast24Chars!');
      const crossSiteAuthReq = new NextRequest('https://ghostboard.ai/api/admin/auth', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'ghostboard.ai',
          origin: 'https://evil.com',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ password: 'VeryStrongAdminPasswordAtLeast24Chars!' }),
      });
      expect((await adminAuthPost(crossSiteAuthReq)).status).toBe(403);
    });
  });

  describe('4. OAuth State Signing, Redirects & Stripe Webhooks', () => {
    it('prevents Host poisoning in getAppBaseUrl and protocol-relative open redirects', () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://ghostboard.ai');

      const poisonedReq = new NextRequest('http://localhost.evil.com/api/auth/oauth/google', {
        headers: {
          host: 'localhost.evil.com',
          'x-forwarded-host': 'attacker.com',
          'x-forwarded-proto': 'http',
        },
      });
      expect(getAppBaseUrl(poisonedReq)).toBe('https://ghostboard.ai');

      expect(sanitizeRelativeRedirectPath('//evil.com')).toBe('/interview');
      expect(sanitizeRelativeRedirectPath('https://evil.com/steal')).toBe('/interview');
      expect(sanitizeRelativeRedirectPath('/settings?tab=billing')).toBe('/settings?tab=billing');
    });

    it('rejects unsigned OAuth state cookies and cross-provider replay', () => {
      const { state, setCookie } = createOAuthState('google', '/interview');
      const dummyRes = NextResponse.json({ ok: true });
      setCookie(dummyRes);
      const signedCookie = dummyRes.cookies.get('ghostboard_oauth_session')?.value;
      expect(signedCookie).toBeDefined();

      const validReq = new NextRequest(`https://ghostboard.ai/api/auth/oauth/google/callback?state=${state}`, {
        headers: { cookie: `ghostboard_oauth_session=${signedCookie}` },
      });
      expect(validateOAuthState(validReq, state, 'google').valid).toBe(true);
      expect(validateOAuthState(validReq, state, 'github').valid).toBe(false);

      const unsignedCookieValue = Buffer.from(
        JSON.stringify({ state, provider: 'google', destination: '/interview', createdAt: Date.now() })
      ).toString('base64url');
      const tamperedReq = new NextRequest(
        `https://ghostboard.ai/api/auth/oauth/google/callback?state=${state}`,
        {
          headers: { cookie: `ghostboard_oauth_session=${unsignedCookieValue}` },
        }
      );
      expect(validateOAuthState(tamperedReq, state, 'google').valid).toBe(false);
    });

    it('blocks OAuth pre-account takeover when unverified password account already exists', async () => {
      vi.stubEnv('GOOGLE_CLIENT_ID', 'test_google_id');
      vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test_google_secret');
      const { GET: googleCallbackGet } = await import('@/app/api/auth/oauth/google/callback/route');

      const victimEmail = `preato_${Date.now()}@ghostboard.test`;
      const existing = await createUser(victimEmail, 'Victim User', 'free');
      await setUserPassword(existing.id, 'VictimStrongPass123!');

      const { state, setCookie } = createOAuthState('google', '/interview');
      const tmpRes = NextResponse.json({ ok: true });
      setCookie(tmpRes);
      const signedCookie = tmpRes.cookies.get('ghostboard_oauth_session')?.value;

      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string | URL | Request) => {
          const s = String(url);
          if (s.includes('oauth2.googleapis.com/token')) {
            return new Response(JSON.stringify({ access_token: 'mock_tok' }), { status: 200 });
          }
          if (s.includes('googleapis.com/oauth2/v3/userinfo')) {
            return new Response(
              JSON.stringify({ email: victimEmail, email_verified: true, name: 'Attacker' }),
              { status: 200 }
            );
          }
          return new Response('{}', { status: 404 });
        })
      );

      const cbReq = new NextRequest(
        `http://localhost:3000/api/auth/oauth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
        { headers: { cookie: `ghostboard_oauth_session=${signedCookie}`, 'cf-connecting-ip': nextSyntheticIp() } }
      );
      const cbRes = await googleCallbackGet(cbReq);
      expect(cbRes.status).toBe(307);
      const loc = cbRes.headers.get('location') || '';
      expect(loc).toContain('error=account_exists_password');
    });

    it('hardens Stripe and Sandbox webhook processing against spoofing, unpaid sessions, and replay', async () => {
      const secret = 'whsec_test_audit_secret_123456';
      vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
      vi.stubEnv('NODE_ENV', 'production');
      delete process.env.ENABLE_PROD_SIMULATOR;

      // Sandbox provider blocked in production
      const sbxRes = await processVerifiedWebhookRequest({
        rawBody: JSON.stringify({ status: 'paid', threeDsStatus: 'authenticated' }),
        headers: new Headers({ 'x-sandbox-signature': 'fake' }),
        explicitProvider: 'sandbox',
      });
      expect(sbxRes.status).toBe(403);

      // Invalid Stripe signature rejected (400) even in production
      const invalidSigRes = await processVerifiedWebhookRequest({
        rawBody: JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed', data: { object: {} } }),
        headers: new Headers({ 'stripe-signature': 't=123,v1=deadbeef' }),
        explicitProvider: 'stripe',
      });
      expect(invalidSigRes.status).toBe(400);

      // Switch to test mode for in-memory billing ledger persistence verification
      vi.stubEnv('NODE_ENV', 'test');
      const customerUser = await createUser(`stripe_audit_${Date.now()}@ghostboard.test`, 'Stripe Audit', 'free');

      // Unpaid checkout.session.completed ignored
      const unpaidBody = JSON.stringify({
        id: 'evt_unpaid_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_unpaid_1',
            client_reference_id: customerUser.id,
            payment_status: 'unpaid',
            customer_email: customerUser.email,
            metadata: { userId: customerUser.id, planId: 'pro_monthly', targetPlan: 'pro' },
          },
        },
      });
      const unpaidRes = await processVerifiedWebhookRequest({
        rawBody: unpaidBody,
        headers: new Headers({ 'stripe-signature': signStripeWebhook(unpaidBody, secret) }),
        explicitProvider: 'stripe',
      });
      expect(unpaidRes.status).toBe(200);
      expect((await unpaidRes.json()).ignored).toBe(true);
      expect((await getUserById(customerUser.id))?.plan).toBe('free');

      // Paid checkout.session.completed upgrades user
      const paidBody = JSON.stringify({
        id: 'evt_paid_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_paid_1',
            client_reference_id: customerUser.id,
            customer: 'cus_audit_1',
            payment_status: 'paid',
            amount_total: 1500,
            currency: 'usd',
            customer_email: customerUser.email,
            metadata: { userId: customerUser.id, planId: 'pro_monthly', targetPlan: 'pro' },
          },
        },
      });
      const paidRes = await processVerifiedWebhookRequest({
        rawBody: paidBody,
        headers: new Headers({ 'stripe-signature': signStripeWebhook(paidBody, secret) }),
        explicitProvider: 'stripe',
      });
      expect(paidRes.status).toBe(200);
      const paidJson = await paidRes.json();
      expect(paidJson.plan).toBe('pro');
      expect((await getUserById(customerUser.id))?.plan).toBe('pro');

      // Replaying paid event returns idempotentDuplicate
      const paidReplayRes = await processVerifiedWebhookRequest({
        rawBody: paidBody,
        headers: new Headers({ 'stripe-signature': signStripeWebhook(paidBody, secret) }),
        explicitProvider: 'stripe',
      });
      expect((await paidReplayRes.json()).idempotentDuplicate).toBe(true);

      // invoice.payment_failed logs cleanly
      const failedBody = JSON.stringify({
        id: 'evt_fail_1',
        type: 'invoice.payment_failed',
        data: { object: { id: 'in_fail_1', customer: 'cus_audit_1' } },
      });
      const failedRes = await processVerifiedWebhookRequest({
        rawBody: failedBody,
        headers: new Headers({ 'stripe-signature': signStripeWebhook(failedBody, secret) }),
        explicitProvider: 'stripe',
      });
      expect(failedRes.status).toBe(200);
      expect((await failedRes.json()).paymentFailed).toBe(true);

      // customer.subscription.updated (canceled) revokes plan
      const cancelEventId = 'evt_sub_cancel_1';
      const cancelBody = JSON.stringify({
        id: cancelEventId,
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_audit_1',
            status: 'canceled',
            customer: 'cus_audit_1',
            metadata: { userId: customerUser.id },
          },
        },
      });
      const cancelRes = await processVerifiedWebhookRequest({
        rawBody: cancelBody,
        headers: new Headers({ 'stripe-signature': signStripeWebhook(cancelBody, secret) }),
        explicitProvider: 'stripe',
      });
      expect(cancelRes.status).toBe(200);
      expect((await cancelRes.json()).revoked).toBe(true);
      expect((await getUserById(customerUser.id))?.plan).toBe('free');

      // Replaying the exact revoke event ID triggers idempotent cache hit
      const revokeReplay = await revokePaymentByInvoiceOrUser({
        provider: 'stripe',
        providerEventId: cancelEventId,
        userId: customerUser.id,
        stripeCustomerId: 'cus_audit_1',
      });
      expect(revokeReplay.idempotentDuplicate).toBe(true);
    });
  });

  describe('5. Database Circuit Breaker & Secret Hygiene', () => {
    it('isDatabaseConnectivityError separates query constraint errors from connectivity failures', () => {
      expect(isDatabaseConnectivityError({ code: 'P2025', name: 'PrismaClientKnownRequestError' })).toBe(false);
      expect(isDatabaseConnectivityError({ code: 'P2002', name: 'PrismaClientKnownRequestError' })).toBe(false);
      expect(isDatabaseConnectivityError({ code: 'ECONNREFUSED', message: 'connect ECONNREFUSED' })).toBe(true);
      expect(isDatabaseConnectivityError({ code: 'P1001', message: "Can't reach database server" })).toBe(true);
      expect(isDatabaseConnectivityError({ message: 'Query timed out against host' })).toBe(true);
      expect(isDatabaseConnectivityError({ message: 'DB_TIMEOUT' })).toBe(true);
    });

    it('stripe/config rejects invalid publishableKey (pk_) and webhookSecret (whsec_) prefixes with 400', async () => {
      vi.stubEnv('ADMIN_SECRET', 'super_secret_admin_signing_key_32c');
      const adminToken = await createAdminToken();

      const badPubReq = new NextRequest('http://localhost:3000/api/stripe/config', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `ghostboard_admin_session=${adminToken}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ publishableKey: 'bad_prefix_123' }),
      });
      expect((await stripeConfigPost(badPubReq)).status).toBe(400);

      const badWhReq = new NextRequest('http://localhost:3000/api/stripe/config', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `ghostboard_admin_session=${adminToken}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ webhookSecret: 'sk_wrong_type' }),
      });
      expect((await stripeConfigPost(badWhReq)).status).toBe(400);
    });
  });

  describe('6. Password Reset, GDPR Account Deletion, Notifications & CRO Funnel Contracts', () => {
    it('supports forgot-password and single-use reset-password with session revocation', async () => {
      const email = `reset_${Date.now()}@ghostboard.test`;
      const user = await createUser(email, 'Reset Candidate', 'free');
      await setUserPassword(user.id, 'OldPassword123!');
      const oldSession = await createSession(user.id);

      const forgotReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ email }),
      });
      const forgotRes = await forgotPasswordPost(forgotReq);
      expect(forgotRes.status).toBe(200);

      // Unknown emails also return uniform 200 (no enumeration)
      const unknownForgotReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ email: 'nonexistent-user@ghostboard.test' }),
      });
      expect((await forgotPasswordPost(unknownForgotReq)).status).toBe(200);

      const { code: resetToken } = await issueOneTimeCode(
        'password_reset',
        { userId: user.id, email: user.email },
        1800
      );

      const resetReq = new NextRequest('http://localhost:3000/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ token: resetToken, password: 'BrandNewStrongPassword9!' }),
      });
      const resetRes = await resetPasswordPost(resetReq);
      expect(resetRes.status).toBe(200);

      const refreshed = await getUserById(user.id);
      expect(refreshed?.emailVerified).toBe(true);
      expect(await verifyPassword('BrandNewStrongPassword9!', refreshed?.passwordHash)).toBe(true);
      expect(await consumeOneTimeCode('password_reset', resetToken)).toBeNull();

      // Old session revoked after password reset
      const oldMeReq = new NextRequest('http://localhost:3000/api/profile/notifications', {
        headers: { authorization: `Bearer ${oldSession.token}` },
      });
      expect((await notificationsGet(oldMeReq)).status).toBe(401);
    });

    it('updates marketingOptOut and GDPR-deletes user account cleanly', async () => {
      const user = await createUser(`gdpr_${Date.now()}@ghostboard.test`, 'GDPR User', 'pro');
      const session = await createSession(user.id);

      const postOptOut = new NextRequest('http://localhost:3000/api/profile/notifications', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          authorization: `Bearer ${session.token}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ marketingOptOut: true }),
      });
      const postRes = await notificationsPost(postOptOut);
      expect(postRes.status).toBe(200);
      expect((await postRes.json()).marketingOptOut).toBe(true);

      const getOptOut = new NextRequest('http://localhost:3000/api/profile/notifications', {
        headers: { authorization: `Bearer ${session.token}` },
      });
      const getRes = await notificationsGet(getOptOut);
      expect(getRes.status).toBe(200);
      expect((await getRes.json()).marketingOptOut).toBe(true);

      const delReq = new NextRequest('http://localhost:3000/api/auth/account', {
        method: 'DELETE',
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          authorization: `Bearer ${session.token}`,
          'cf-connecting-ip': nextSyntheticIp(),
        },
      });
      const delRes = await accountDelete(delReq);
      expect(delRes.status).toBe(200);
      expect((await delRes.json()).deleted).toBe(true);
      expect(await getUserById(user.id)).toBeNull();
    });

    it('validates CRO funnel analytics events on POST /api/analytics/funnel', async () => {
      const validReq = new NextRequest('http://localhost:3000/api/analytics/funnel', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ eventName: 'pricing_plan_selected', plan: 'pro_annual', locale: 'en' }),
      });
      const validRes = await funnelPost(validReq);
      expect(validRes.status).toBe(202);
      expect((await validRes.json()).accepted).toBe(true);

      const badEventReq = new NextRequest('http://localhost:3000/api/analytics/funnel', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ eventName: 'unlisted_event' }),
      });
      expect((await funnelPost(badEventReq)).status).toBe(400);

      const oversizedReq = new NextRequest('http://localhost:3000/api/analytics/funnel', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': nextSyntheticIp(),
        },
        body: JSON.stringify({ eventName: 'pricing_plan_selected', url: 'x'.repeat(3000) }),
      });
      expect((await funnelPost(oversizedReq)).status).toBe(413);
    });
  });
});
