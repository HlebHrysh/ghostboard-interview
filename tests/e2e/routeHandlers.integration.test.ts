/**
 * Real route-handler integration tests (no synthetic mocks).
 *
 * Every step imports and invokes the actual Next.js App Router handlers from `src/app/api/**`
 * against the real in-memory serverDb / rate limiter / billing fulfillment engine:
 *
 *   register -> me -> desktop init/bind/poll -> dual-stream quota -> updates -> billing webhook idempotency
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'node:crypto';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as desktopInitPost } from '@/app/api/auth/desktop-init/route';
import { POST as desktopBindPost } from '@/app/api/auth/desktop-bind/route';
import { GET as desktopPollGet } from '@/app/api/auth/desktop-poll/route';
import { POST as dualStreamPost } from '@/app/api/ai/dual-stream/route';
import { GET as updatesGet } from '@/app/api/desktop/updates/[target]/[arch]/[version]/route';
import { POST as billingWebhookPost } from '@/app/api/billing/webhook/route';
import { getSessionUser, incrementUserTrialQuestions } from '@/lib/serverDb';
import { signSandboxPayload } from '@/lib/billing/sandbox';

const ORIGIN = 'http://localhost:3001';

let ipCounter = 100;
function headers(extra: Record<string, string> = {}): Record<string, string> {
  ipCounter += 1;
  return {
    'content-type': 'application/json',
    host: 'localhost:3001',
    origin: ORIGIN,
    // unique client IP per request so the real rate limiter never cross-contaminates steps
    'x-forwarded-for': `10.77.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`,
    ...extra,
  };
}

function req(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? 'GET',
    headers: headers(init.headers),
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

describe('Real route-handler integration: auth -> desktop -> quota -> updates -> billing', () => {
  const unique = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const email = `e2e.${unique}@example.com`;
  const password = 'Sup3r-secret-pass!';
  const envBackup: Record<string, string | undefined> = {};

  let webToken = '';
  let userId = '';

  beforeAll(() => {
    for (const k of ['DESKTOP_LATEST_VERSION', 'DESKTOP_RELEASE_SIGNATURE', 'DESKTOP_RELEASE_BASE_URL', 'DESKTOP_RELEASE_URL']) {
      envBackup[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterAll(() => {
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  // ───────────────────────── 1. register -> me ─────────────────────────
  describe('POST /api/auth/register -> GET /api/auth/me', () => {
    it('rejects invalid email and weak password', async () => {
      const bad = await registerPost(req('/api/auth/register', { method: 'POST', body: { email: 'nope', password } }));
      expect(bad.status).toBe(400);
      expect((await bad.json()).code).toBe('INVALID_EMAIL');

      const weak = await registerPost(req('/api/auth/register', { method: 'POST', body: { email, password: '123' } }));
      expect(weak.status).toBe(400);
      expect((await weak.json()).code).toBe('WEAK_PASSWORD');
    });

    it('registers a new web user, sets an httpOnly session cookie, and /me resolves it', async () => {
      const res = await registerPost(
        req('/api/auth/register', { method: 'POST', body: { email, password, name: 'E2E User' } })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.user.email).toBe(email);
      expect(json.user.plan).toBe('free');
      userId = json.user.id;

      const setCookie = res.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('ghostboard_session=');
      expect(setCookie.toLowerCase()).toContain('httponly');
      webToken = /ghostboard_session=([^;]+)/.exec(setCookie)![1];

      const me = await meGet(req('/api/auth/me', { headers: { cookie: `ghostboard_session=${webToken}` } }));
      expect(me.status).toBe(200);
      const meJson = await me.json();
      expect(meJson.authenticated).toBe(true);
      expect(meJson.user.id).toBe(userId);
      expect(meJson.user.email).toBe(email);
    });

    it('rejects duplicate registration with EMAIL_TAKEN (no silent login into existing account)', async () => {
      const res = await registerPost(req('/api/auth/register', { method: 'POST', body: { email, password } }));
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('EMAIL_TAKEN');
    });

    it('/me reports unauthenticated for missing and bogus tokens', async () => {
      const none = await meGet(req('/api/auth/me'));
      expect((await none.json()).authenticated).toBe(false);

      const bogus = await meGet(req('/api/auth/me', { headers: { authorization: 'Bearer not-a-real-token' } }));
      expect((await bogus.json()).authenticated).toBe(false);
    });
  });

  // ───────────────────────── 2. desktop handshake ─────────────────────────
  describe('desktop handshake init -> bind -> poll', () => {
    it('refuses bind without a session and without a valid handshake', async () => {
      const init = await desktopInitPost(req('/api/auth/desktop-init', { method: 'POST' }));
      expect(init.status).toBe(200);
      const { handshakeId } = await init.json();

      const unauth = await desktopBindPost(req('/api/auth/desktop-bind', { method: 'POST', body: { handshakeId } }));
      expect(unauth.status).toBe(401);
      expect((await unauth.json()).code).toBe('AUTH_REQUIRED');

      const missing = await desktopBindPost(
        req('/api/auth/desktop-bind', { method: 'POST', body: {}, headers: { authorization: `Bearer ${webToken}` } })
      );
      expect(missing.status).toBe(400);
    });

    it('completes the loop and releases the desktop token exactly once', async () => {
      const init = await desktopInitPost(req('/api/auth/desktop-init', { method: 'POST' }));
      const initJson = await init.json();
      const { handshakeId } = initJson;
      expect(initJson.loginUrl).toContain(`handshake=${handshakeId}`);

      const pending = await desktopPollGet(req(`/api/auth/desktop-poll?handshake=${handshakeId}`));
      expect(pending.status).toBe(200);
      expect((await pending.json()).ready).toBe(false);

      const bind = await desktopBindPost(
        req('/api/auth/desktop-bind', {
          method: 'POST',
          body: { handshakeId },
          headers: { cookie: `ghostboard_session=${webToken}` },
        })
      );
      expect(bind.status).toBe(200);
      const bindJson = await bind.json();
      expect(bindJson.success).toBe(true);
      expect(bindJson.deepLink).toContain('ghostboard://auth?token=');

      const ready = await desktopPollGet(req(`/api/auth/desktop-poll?handshake=${handshakeId}`));
      expect(ready.status).toBe(200);
      const readyJson = await ready.json();
      expect(readyJson.ready).toBe(true);
      expect(readyJson.user.email).toBe(email);
      expect(readyJson.token).toBeTruthy();
      // Dedicated desktop session, distinct from the web cookie, and valid against /me.
      expect(readyJson.token).not.toBe(webToken);

      const me = await meGet(req('/api/auth/me', { headers: { authorization: `Bearer ${readyJson.token}` } }));
      expect((await me.json()).user.id).toBe(userId);

      // One-time release: second poll can never obtain the token again.
      const again = await desktopPollGet(req(`/api/auth/desktop-poll?handshake=${handshakeId}`));
      expect(again.status).toBeGreaterThanOrEqual(400);
      expect((await again.json()).token).toBeUndefined();
    });

    it('rejects malformed and unknown handshake ids on poll', async () => {
      const malformed = await desktopPollGet(req('/api/auth/desktop-poll?handshake=x'));
      expect(malformed.status).toBe(400);
      const unknown = await desktopPollGet(req('/api/auth/desktop-poll?handshake=unknown-handshake-id-123'));
      expect(unknown.status).toBe(404);
      expect((await unknown.json()).code).toBe('HANDSHAKE_NOT_FOUND');
    });
  });

  // ───────────────────────── 3. dual-stream quota ─────────────────────────
  describe('POST /api/ai/dual-stream quota enforcement', () => {
    it('rejects unauthenticated requests with 401 AUTH_REQUIRED', async () => {
      const res = await dualStreamPost(
        req('/api/ai/dual-stream', { method: 'POST', body: { question: 'What is a closure?' } })
      );
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('AUTH_REQUIRED');
    });

    it('blocks a free user with TRIAL_LIMIT_REACHED once 5 trial questions are consumed (before any LLM call)', async () => {
      for (let i = 0; i < 5; i++) {
        await incrementUserTrialQuestions(userId);
      }
      const fresh = await getSessionUser(webToken);
      expect(fresh?.trialQuestionsUsed).toBeGreaterThanOrEqual(5);

      const res = await dualStreamPost(
        req('/api/ai/dual-stream', {
          method: 'POST',
          body: { question: 'Explain the GIL in Python.' },
          headers: { authorization: `Bearer ${webToken}` },
        })
      );
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.code).toBe('TRIAL_LIMIT_REACHED');
    });
  });

  // ───────────────────────── 4. desktop updates ─────────────────────────
  describe('GET /api/desktop/updates/[target]/[arch]/[version]', () => {
    const call = (target: string, arch: string, version: string) =>
      updatesGet(req(`/api/desktop/updates/${target}/${arch}/${version}`), {
        params: Promise.resolve({ target, arch, version }),
      });

    it('returns 204 when no release is configured', async () => {
      delete process.env.DESKTOP_LATEST_VERSION;
      expect((await call('darwin', 'aarch64', '1.0.0')).status).toBe(204);
    });

    it('returns a Tauri manifest when a newer version exists and 204 when up to date', async () => {
      process.env.DESKTOP_LATEST_VERSION = '1.4.0';
      process.env.DESKTOP_RELEASE_SIGNATURE = 'c2lnbmF0dXJl';
      try {
        const res = await call('darwin', 'aarch64', '1.3.0');
        expect(res.status).toBe(200);
        const manifest = await res.json();
        expect(manifest.version).toBe('1.4.0');
        expect(manifest.signature).toBe('c2lnbmF0dXJl');
        expect(manifest.url).toBe('https://ghostboard.ai/releases/desktop/v1.4.0/Ghostboard_1.4.0_aarch64.dmg');

        expect((await call('darwin', 'aarch64', '1.4.0')).status).toBe(204);
        expect((await call('darwin', 'aarch64', '2.0.0')).status).toBe(204);
      } finally {
        delete process.env.DESKTOP_LATEST_VERSION;
        delete process.env.DESKTOP_RELEASE_SIGNATURE;
      }
    });

    it('rejects path-traversal style target/arch slugs with 400', async () => {
      const res = await call('..%2f..', 'x86_64', '1.0.0');
      expect(res.status).toBe(400);
    });
  });

  // ───────────────────────── 5. billing webhook idempotency ─────────────────────────
  describe('POST /api/billing/webhook (sandbox) idempotency', () => {
    const buildPayload = (eventId: string, invoiceId: string) => ({
      eventId,
      invoiceId,
      reference: `ref_${invoiceId}`,
      status: 'paid' as const,
      userId,
      email,
      planId: 'pro_monthly',
      targetPlan: 'pro' as const,
      interval: 'monthly' as const,
      currency: 'USD' as const,
      amountMinor: 1900,
      threeDsStatus: 'authenticated' as const,
      timestamp: new Date().toISOString(),
    });

    const send = (raw: string, signature: string | null) =>
      billingWebhookPost(
        new NextRequest(`${ORIGIN}/api/billing/webhook?provider=sandbox`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(signature ? { 'x-sandbox-signature': signature } : {}),
          },
          body: raw,
        })
      );

    it('rejects unsigned and wrongly signed webhooks and does not upgrade the user', async () => {
      const raw = JSON.stringify(buildPayload(`evt_bad_${unique}`, `inv_bad_${unique}`));
      const unsigned = await send(raw, null);
      expect(unsigned.status).toBeGreaterThanOrEqual(400);

      const forged = await send(raw, crypto.createHmac('sha256', 'wrong-secret').update(raw).digest('hex'));
      expect(forged.status).toBeGreaterThanOrEqual(400);

      const user = await getSessionUser(webToken);
      expect(user?.plan).toBe('free');
    });

    it('fulfills a signed paid event once; a replay is an idempotent no-op', async () => {
      const raw = JSON.stringify(buildPayload(`evt_ok_${unique}`, `inv_ok_${unique}`));
      const sig = signSandboxPayload(raw);

      const first = await send(raw, sig);
      expect(first.status).toBe(200);
      const firstJson = await first.json();
      expect(firstJson.received).toBe(true);
      expect(firstJson.plan).toBe('pro');
      expect(firstJson.idempotentDuplicate ?? false).toBe(false);

      const replay = await send(raw, sig);
      expect(replay.status).toBe(200);
      const replayJson = await replay.json();
      expect(replayJson.idempotentDuplicate || replayJson.alreadyProcessed).toBe(true);
      expect(replayJson.paymentId).toBe(firstJson.paymentId);

      const upgraded = await meGet(req('/api/auth/me', { headers: { cookie: `ghostboard_session=${webToken}` } }));
      expect((await upgraded.json()).user.plan).toBe('pro');
    });

    it('ignores non-paid / failed-3DS events without fulfilling', async () => {
      const payload = { ...buildPayload(`evt_fail_${unique}`, `inv_fail_${unique}`), status: 'failed' as const };
      const raw = JSON.stringify(payload);
      const res = await send(raw, signSandboxPayload(raw));
      expect(res.status).toBe(200);
      expect((await res.json()).ignored).toBe(true);
    });
  });
});
