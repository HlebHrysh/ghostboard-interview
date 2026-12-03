import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  sanitizeRelativePath,
  isSafeRelativePath,
  isSafeDesktopRedirectUri,
  sanitizeDesktopRedirectUri,
  buildDesktopRedirect,
  DEFAULT_POST_LOGIN_PATH,
} from '../src/lib/redirectSafety';
import {
  createDesktopHandshake,
  bindDesktopHandshake,
  consumeDesktopHandshake,
  pollDesktopHandshake,
} from '../src/lib/desktopHandshakeStore';
import { issueOneTimeCode, consumeOneTimeCode } from '../src/lib/oneTimeCodeStore';
import { GET as desktopPollGet } from '../src/app/api/auth/desktop-poll/route';
import { POST as companionTicketPost } from '../src/app/api/companion/ticket/route';
import { GET as companionStreamGet } from '../src/app/api/companion/stream/route';
import { POST as interviewCopilotPost } from '../src/app/api/ai/interview-copilot/route';
import { POST as dualStreamPost } from '../src/app/api/ai/dual-stream/route';
import {
  createUser,
  createSession,
  deleteUser,
  incrementUserTrialQuestions,
} from '../src/lib/serverDb';
import { resetRateLimits } from '../src/lib/rateLimit';
import { fulfillPaymentWebhook, resetPaymentStoreForTests } from '../src/lib/billing/paymentStore';
import { resetBillingCacheForTests } from '../src/lib/billing/cache';
import { resolveEffectivePlan } from '../src/lib/devGuard';
import { can, FREE_TRIAL_QUESTIONS } from '../src/lib/plans';

describe('redirectSafety — open redirect guards', () => {
  const evilPaths = [
    '//evil.com',
    '///evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'https://evil.com',
    'http://evil.com/x',
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'evil.com',
    '/ok\\..\\evil',
    '/path\nHost: evil.com',
    '/path\r\nSet-Cookie: a=b',
    '/x\u0000',
    '',
    '/' + 'a'.repeat(3000),
  ];
  for (const p of evilPaths) {
    it(`rejects relative path ${JSON.stringify(p.slice(0, 40))}`, () => {
      expect(sanitizeRelativePath(p)).toBe(DEFAULT_POST_LOGIN_PATH);
      expect(isSafeRelativePath(p)).toBe(false);
    });
  }
  it('rejects non-string input', () => {
    expect(sanitizeRelativePath(null)).toBe(DEFAULT_POST_LOGIN_PATH);
    expect(sanitizeRelativePath(undefined, '/home')).toBe('/home');
  });
  it('allows safe same-origin relative paths verbatim', () => {
    for (const p of ['/', '/profile', '/office?tab=audio', '/a/b/c#frag', '/search?q=a%2Fb']) {
      expect(sanitizeRelativePath(p)).toBe(p);
      expect(isSafeRelativePath(p)).toBe(true);
    }
  });

  const badDesktop = [
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'https://127.0.0.1:8080/cb',
    'http://evil.com:8080/cb',
    'http://127.0.0.1.evil.com:8080/cb',
    'http://127.0.0.1@evil.com:8080/cb',
    'http://user:pw@127.0.0.1:8080/cb',
    'http://127.0.0.1/cb',
    'http://127.0.0.1:0/cb',
    'http://127.0.0.1:99999/cb',
    'http://0.0.0.0:8080/cb',
    'http://[::1]:8080/cb',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'evilscheme://x',
    'ghostboard://user:pw@host',
    'ghostboard://ok\\evil',
    '',
  ];
  for (const u of badDesktop) {
    it(`rejects desktop redirect ${JSON.stringify(u)}`, () => {
      expect(isSafeDesktopRedirectUri(u)).toBe(false);
      expect(sanitizeDesktopRedirectUri(u)).toBeNull();
      expect(buildDesktopRedirect(u, { token: 't' })).toBeNull();
    });
  }
  for (const u of [
    'http://127.0.0.1:53682/callback',
    'http://localhost:3123/cb',
    'ghostboard://auth/callback',
    'ghostboard://callback',
  ]) {
    it(`allows desktop redirect ${u}`, () => {
      expect(isSafeDesktopRedirectUri(u)).toBe(true);
      expect(sanitizeDesktopRedirectUri(u)).toBe(u);
    });
  }
  it('buildDesktopRedirect encodes query values and cannot inject params', () => {
    const out = buildDesktopRedirect('http://127.0.0.1:5000/cb', { code: 'a&evil=1', skip: null })!;
    const u = new URL(out);
    expect(u.hostname).toBe('127.0.0.1');
    expect(u.searchParams.get('code')).toBe('a&evil=1');
    expect(u.searchParams.has('evil')).toBe(false);
    expect(u.searchParams.has('skip')).toBe(false);
  });
});

describe('Desktop handshake — single use', () => {
  const user = { id: 'u1', email: 'a@b.co', plan: 'free' };

  it('consumeDesktopHandshake releases the token exactly once', async () => {
    const hs = await createDesktopHandshake();
    await bindDesktopHandshake(hs.id, { token: 'session-token-1', user });
    const first = await consumeDesktopHandshake(hs.id);
    expect(first?.token).toBe('session-token-1');
    expect(await consumeDesktopHandshake(hs.id)).toBeNull();
    expect(await pollDesktopHandshake(hs.id)).toBeNull();
  });

  it('concurrent consumers: exactly one wins', async () => {
    const hs = await createDesktopHandshake();
    await bindDesktopHandshake(hs.id, { token: 'race-token', user });
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeDesktopHandshake(hs.id)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('pending handshake is not destroyed by a premature consume', async () => {
    const hs = await createDesktopHandshake();
    expect(await consumeDesktopHandshake(hs.id)).toBeNull();
    const polled = await pollDesktopHandshake(hs.id);
    expect(polled?.status).toBe('pending');
    await bindDesktopHandshake(hs.id, { token: 'late-token', user });
    expect((await consumeDesktopHandshake(hs.id))?.token).toBe('late-token');
  });

  it('empty / unknown ids return null', async () => {
    expect(await consumeDesktopHandshake('')).toBeNull();
    expect(await consumeDesktopHandshake('does-not-exist-123')).toBeNull();
  });

  it('GET /api/auth/desktop-poll: first poll 200 w/ token, second poll 404 w/o token', async () => {
    const hs = await createDesktopHandshake();
    await bindDesktopHandshake(hs.id, { token: 'route-token', user });
    const mk = () =>
      new NextRequest(`http://localhost:3000/api/auth/desktop-poll?handshake=${hs.id}`, {
        headers: { 'x-forwarded-for': '10.99.0.1' },
      });
    const r1 = await desktopPollGet(mk());
    expect(r1.status).toBe(200);
    expect((await r1.json()).token).toBe('route-token');
    const r2 = await desktopPollGet(mk());
    expect(r2.status).toBe(404);
    expect(JSON.stringify(await r2.json())).not.toContain('route-token');
  });
});

describe('Companion SSE ticket — single use & purpose-bound', () => {
  it('second redemption returns null', async () => {
    const { code } = await issueOneTimeCode('companion_sse', { token: 'tok' }, 30);
    expect(await consumeOneTimeCode('companion_sse', code)).toEqual({ token: 'tok' });
    expect(await consumeOneTimeCode('companion_sse', code)).toBeNull();
  });
  it('ticket cannot be redeemed under a different purpose (and the failed try does not burn it)', async () => {
    const { code } = await issueOneTimeCode('companion_sse', { token: 'tok2' }, 30);
    expect(await consumeOneTimeCode('desktop_auth', code)).toBeNull();
    expect(await consumeOneTimeCode('companion_sse', code)).toEqual({ token: 'tok2' });
  });
  it('expired tickets are rejected', async () => {
    const { code } = await issueOneTimeCode('companion_sse', { token: 'tok3' }, -1);
    expect(await consumeOneTimeCode('companion_sse', code)).toBeNull();
  });
  it('malformed / non-string codes are rejected', async () => {
    for (const bad of ['', 'short', 'a'.repeat(200), 'has space ' + 'a'.repeat(40), null, undefined, 42, {}]) {
      expect(await consumeOneTimeCode('companion_sse', bad)).toBeNull();
    }
  });
  it('concurrent redemption: exactly one wins', async () => {
    const { code } = await issueOneTimeCode('companion_sse', { token: 'race' }, 30);
    const res = await Promise.all(Array.from({ length: 15 }, () => consumeOneTimeCode('companion_sse', code)));
    expect(res.filter(Boolean)).toHaveLength(1);
  });
});

describe('Plan expiry & free trial quota', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();

  /** Mirrors the gate in /api/ai/interview-copilot. */
  function trialGate(user: { plan: string; planExpiresAt?: string | null; trialQuestionsUsed: number }) {
    const plan = resolveEffectivePlan({ id: 'quota-user', email: 'q@x.co', role: 'user', ...user });
    const isPaid = plan === 'pro' || plan === 'lifetime' || plan === 'emergency';
    return !isPaid && user.trialQuestionsUsed >= FREE_TRIAL_QUESTIONS ? 'TRIAL_LIMIT_REACHED' : 'OK';
  }

  it('free trial is 5 questions', () => {
    expect(FREE_TRIAL_QUESTIONS).toBe(5);
  });
  it('expired pro downgrades to free and loses paid features', () => {
    const plan = resolveEffectivePlan({ id: 'e1', role: 'user', plan: 'pro', planExpiresAt: past });
    expect(plan).toBe('free');
    expect(can(plan, 'unlimited_questions')).toBe(false);
    expect(can(plan, 'screenshot_ai')).toBe(false);
  });
  it('expired emergency pass also downgrades', () => {
    expect(resolveEffectivePlan({ id: 'e2', role: 'user', plan: 'emergency', planExpiresAt: past })).toBe('free');
  });
  it('active pro keeps pro; lifetime without expiry stays lifetime', () => {
    expect(resolveEffectivePlan({ id: 'e3', role: 'user', plan: 'pro', planExpiresAt: future })).toBe('pro');
    expect(resolveEffectivePlan({ id: 'e4', role: 'user', plan: 'lifetime' })).toBe('lifetime');
  });
  it('accepts numeric epoch and Date expiry values', () => {
    expect(resolveEffectivePlan({ id: 'e5', role: 'user', plan: 'pro', planExpiresAt: Date.now() - 1000 })).toBe('free');
    expect(resolveEffectivePlan({ id: 'e6', role: 'user', plan: 'pro', planExpiresAt: new Date(Date.now() - 1000) })).toBe('free');
  });
  it('expiry stored in candidateProfile._billing is honoured', () => {
    expect(
      resolveEffectivePlan({ id: 'e7', role: 'user', plan: 'pro', candidateProfile: { _billing: { planExpiresAt: past } } })
    ).toBe('free');
  });
  it('unknown plan strings normalise to free', () => {
    expect(resolveEffectivePlan({ id: 'e8', role: 'user', plan: 'enterprise-gold' })).toBe('free');
  });
  it('expired pro user is blocked after 5 trial questions, allowed before', () => {
    for (let used = 0; used < 5; used++) {
      expect(trialGate({ plan: 'pro', planExpiresAt: past, trialQuestionsUsed: used })).toBe('OK');
    }
    expect(trialGate({ plan: 'pro', planExpiresAt: past, trialQuestionsUsed: 5 })).toBe('TRIAL_LIMIT_REACHED');
    expect(trialGate({ plan: 'pro', planExpiresAt: past, trialQuestionsUsed: 50 })).toBe('TRIAL_LIMIT_REACHED');
  });
  it('active pro is never blocked by the trial counter', () => {
    expect(trialGate({ plan: 'pro', planExpiresAt: future, trialQuestionsUsed: 999 })).toBe('OK');
  });
});

describe('Route integration — Companion SSE ticket & Expired Pro AI quota', () => {
  const createdUserIds: string[] = [];
  let ipSeq = 10;
  const nextIp = () => `198.51.100.${(ipSeq = (ipSeq % 240) + 1)}`;

  beforeEach(() => {
    resetRateLimits();
    resetBillingCacheForTests();
    resetPaymentStoreForTests();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    while (createdUserIds.length > 0) {
      const uid = createdUserIds.pop()!;
      await deleteUser(uid).catch(() => {});
    }
  });

  it('POST /api/companion/ticket -> GET /api/companion/stream enforces single-use ticket and rejects raw ?token=', async () => {
    const user = await createUser(`sse_reg_${Date.now()}@ghostboard.test`, 'SSE User', 'pro');
    createdUserIds.push(user.id);
    const session = await createSession(user.id, 'web');

    // Raw session token in query param must be rejected
    const rawTokenRes = await companionStreamGet(
      new NextRequest(`http://localhost:3000/api/companion/stream?token=${encodeURIComponent(session.token)}`, {
        headers: { 'x-forwarded-for': nextIp() },
      })
    );
    expect(rawTokenRes.status).toBe(401);

    // Issue single-use ticket using Bearer token
    const ticketRes = await companionTicketPost(
      new NextRequest('http://localhost:3000/api/companion/ticket', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.token}`,
          'x-forwarded-for': nextIp(),
        },
      })
    );
    expect(ticketRes.status).toBe(200);
    const { ticket } = (await ticketRes.json()) as { ticket: string };
    expect(typeof ticket).toBe('string');

    // First redemption opens SSE stream (200), then immediately cancel body handle
    const streamRes1 = await companionStreamGet(
      new NextRequest(`http://localhost:3000/api/companion/stream?ticket=${encodeURIComponent(ticket)}`, {
        headers: { 'x-forwarded-for': nextIp() },
      })
    );
    expect(streamRes1.status).toBe(200);
    await streamRes1.body?.cancel();

    // Second redemption with the same ticket must fail (401)
    const streamRes2 = await companionStreamGet(
      new NextRequest(`http://localhost:3000/api/companion/stream?ticket=${encodeURIComponent(ticket)}`, {
        headers: { 'x-forwarded-for': nextIp() },
      })
    );
    expect(streamRes2.status).toBe(401);
  });

  it('expired pro user with 5 trial questions is blocked (403 TRIAL_LIMIT_REACHED) on interview-copilot and dual-stream before Gemini', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test_gemini_key_1234567890');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const user = await createUser(`exp_pro_${Date.now()}@ghostboard.test`, 'Expired Pro', 'free');
    createdUserIds.push(user.id);
    for (let i = 0; i < 5; i++) {
      await incrementUserTrialQuestions(user.id);
    }

    const pastIso = new Date(Date.now() - 3600_000).toISOString();
    await fulfillPaymentWebhook({
      provider: 'stripe',
      providerEventId: `evt_reg_exp_${Date.now()}`,
      invoiceId: `cs_reg_exp_${Date.now()}`,
      userId: user.id,
      email: user.email,
      targetPlan: 'pro',
      interval: 'monthly',
      amountMinor: 1500,
      currency: 'USD',
      signatureStatus: 'verified_stripe',
      explicitExpiresAt: pastIso,
    });

    const session = await createSession(user.id, 'web');

    const copilotRes = await interviewCopilotPost(
      new NextRequest('http://localhost:3000/api/ai/interview-copilot', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.token}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': nextIp(),
        },
        body: JSON.stringify({ question: 'How does PostgreSQL MVCC work?' }),
      })
    );
    expect(copilotRes.status).toBe(403);
    expect((await copilotRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

    const dualRes = await dualStreamPost(
      new NextRequest('http://localhost:3000/api/ai/dual-stream', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.token}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': nextIp(),
        },
        body: JSON.stringify({ question: 'How does PostgreSQL MVCC work?', patchSlot: 'full' }),
      })
    );
    expect(dualRes.status).toBe(403);
    expect((await dualRes.json()).code).toBe('TRIAL_LIMIT_REACHED');

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
