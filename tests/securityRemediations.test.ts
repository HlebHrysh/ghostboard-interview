import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as copilotPost, CopilotPayloadSchema } from '../src/app/api/ai/interview-copilot/route';
import { POST as dualStreamPost } from '../src/app/api/ai/dual-stream/route';
import { GET as deepgramGet, POST as deepgramPost } from '../src/app/api/ai/deepgram/route';
import { GET as screenshotGet, POST as screenshotPost } from '../src/app/api/ai/screenshot/route';
import { POST as arenaPost } from '../src/app/api/ai/arena/route';
import { POST as resumeParsePost } from '../src/app/api/resume/parse/route';
import { POST as adminAuthPost } from '../src/app/api/admin/auth/route';
import { GET as retentionGet } from '../src/app/api/cron/retention/route';
import { getClientIp } from '../src/lib/rateLimit';
import { createUser, createSession, deleteUser } from '../src/lib/serverDb';
import { cleanStreamText } from '../desktop/src/lib/answerStream';

describe('Security Audit Remediations & Zero-Trust Verifications', () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeAll(() => {
    process.env.CRON_SECRET = 'test_cron_secret_high_entropy_32_chars';
  });

  afterAll(() => {
    if (originalCronSecret) {
      process.env.CRON_SECRET = originalCronSecret;
    } else {
      delete process.env.CRON_SECRET;
    }
  });

  describe('Vector 1 & 2: Admin Authentication & Timing Attack Protection', () => {
    it('rejects empty or incorrect admin password with 401 using timing-safe comparison', async () => {
      const wrongReq = new NextRequest('http://localhost:3000/api/admin/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.11',
        },
        body: JSON.stringify({ password: 'wrong_password_attempt' }),
      });
      const res = await adminAuthPost(wrongReq);
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error).toMatch(/пароль|credentials/i);
    });

    it('rejects missing password payload with 400 Bad Request', async () => {
      const emptyReq = new NextRequest('http://localhost:3000/api/admin/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.12',
        },
        body: JSON.stringify({}),
      });
      const res = await adminAuthPost(emptyReq);
      expect(res.status).toBe(400);
    });

    it('rejects timing attack on cron retention endpoint with forged bearer token', async () => {
      const req = new NextRequest('http://localhost:3000/api/cron/retention', {
        method: 'GET',
        headers: { authorization: 'Bearer invalid_cron_secret_attacker' },
      });
      const res = await retentionGet(req);
      expect(res.status).toBe(401);
    });
  });

  describe('Vector 2: Elimination of Auth Bypasses and Free Pro Backdoors', () => {
    it('blocks x-ghostboard-client: desktop header from minting free Pro sessions', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/interview-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.21',
          'x-ghostboard-client': 'desktop',
        },
        body: JSON.stringify({ question: 'Explain how event loop works in Node.js' }),
      });
      const res = await copilotPost(req);
      expect(res.status).toBe(401);
    });

    it('blocks x-ghostboard-client: chrome-extension header from minting free sessions', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/interview-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.22',
          'x-ghostboard-client': 'chrome-extension',
        },
        body: JSON.stringify({ question: 'Solve two sum in Python' }),
      });
      const res = await copilotPost(req);
      expect(res.status).toBe(401);
    });

    it('blocks guest_demo_token query param from bypassing authentication', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/interview-copilot?token=guest_demo_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.23',
        },
        body: JSON.stringify({ question: 'Design URL shortener' }),
      });
      const res = await copilotPost(req);
      expect(res.status).toBe(401);
    });

    it('blocks token: "dual-stream-ui" Pro bypass in dual-stream route', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/dual-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.24',
        },
        body: JSON.stringify({
          question: 'What is distributed consensus?',
          token: 'dual-stream-ui',
        }),
      });
      const res = await dualStreamPost(req);
      expect(res.status).toBe(401);
    });

    it('blocks x-ghostboard-client: desktop-app header from minting free Pro sessions in dual-stream route in production', async () => {
      const prevEnv = process.env.NODE_ENV;
      try {
        (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
        const req = new NextRequest('http://localhost:3000/api/ai/dual-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'cf-connecting-ip': '198.51.100.28',
            'x-ghostboard-client': 'desktop-app',
          },
          body: JSON.stringify({ question: 'Explain TCP handshake' }),
        });
        const res = await dualStreamPost(req);
        expect(res.status).toBe(401);
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      }
    });

    it('validates bilingual options in CopilotPayloadSchema without schema rejection', () => {
      const parsedBilingual = CopilotPayloadSchema.safeParse({
        question: 'Explain the difference between process and thread',
        outputLanguage: 'bilingual',
      });
      expect(parsedBilingual.success).toBe(true);

      const parsedUk = CopilotPayloadSchema.safeParse({
        question: 'Explain the difference between process and thread',
        outputLanguage: 'bilingual_uk',
      });
      expect(parsedUk.success).toBe(true);
    });

    it('requires valid session for deepgram credentials GET and POST', async () => {
      const getReq = new NextRequest('http://localhost:3000/api/ai/deepgram', {
        headers: { 'cf-connecting-ip': '198.51.100.25' },
      });
      const getRes = await deepgramGet(getReq);
      expect(getRes.status).toBe(401);

      const postReq = new NextRequest('http://localhost:3000/api/ai/deepgram', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.26' },
      });
      const postRes = await deepgramPost(postReq);
      expect(postRes.status).toBe(401);
    });

    it('requires valid session for arena AI prompt execution', async () => {
      const req = new NextRequest('http://localhost:3000/api/ai/arena', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.27',
        },
        body: JSON.stringify({ message: 'Let us start the interview' }),
      });
      const res = await arenaPost(req);
      expect(res.status).toBe(401);
    });
  });

  describe('Vector 3 & 4: Screenshot API & Command Injection Elimination', () => {
    it('rejects unauthenticated requests to screenshot GET and POST', async () => {
      const getReq = new NextRequest('http://localhost:3000/api/ai/screenshot', {
        headers: { 'cf-connecting-ip': '198.51.100.31' },
      });
      const getRes = await screenshotGet(getReq);
      expect(getRes.status).toBe(401);

      const postReq = new NextRequest('http://localhost:3000/api/ai/screenshot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.32',
        },
        body: JSON.stringify({}),
      });
      const postRes = await screenshotPost(postReq);
      expect(postRes.status).toBe(401);
    });
  });

  describe('Vector 4: Safe File Upload & Magic Byte Enforcement', () => {
    it('rejects unauthenticated resume upload with 401 before parsing, and rejects bad magic bytes with 400 when authenticated', async () => {
      const fakePdf = Buffer.from('console.log("malicious code execution attempt");').toString('base64');
      const unauthReq = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.40',
        },
        body: JSON.stringify({ fileBase64: fakePdf, fileName: 'exploit.pdf' }),
      });
      expect((await resumeParsePost(unauthReq)).status).toBe(401);

      const testUser = await createUser(`remed_${Date.now()}@ghostboard.test`, 'Remediator', 'free');
      const testSess = await createSession(testUser.id);
      const req = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${testSess.token}`,
          'cf-connecting-ip': '198.51.100.41',
        },
        body: JSON.stringify({ fileBase64: fakePdf, fileName: 'exploit.pdf' }),
      });

      const res = await resumeParsePost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toMatch(/magic bytes/i);
    });

    it('rejects oversized base64 file exceeding 10MB limit when authenticated', async () => {
      const testUser = await createUser(`huge_${Date.now()}@ghostboard.test`, 'Huge Tester', 'free');
      const testSess = await createSession(testUser.id);
      const hugeBase64 = 'A'.repeat(16 * 1024 * 1024);
      const req = new NextRequest('http://localhost:3000/api/resume/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${testSess.token}`,
          'cf-connecting-ip': '198.51.100.42',
        },
        body: JSON.stringify({ fileBase64: hugeBase64, fileName: 'huge.pdf' }),
      });

      const res = await resumeParsePost(req);
      expect(res.status).toBe(413);
      const data = await res.json();
      expect(data.error).toMatch(/exceeds/i);
    });
  });

  describe('Vector 5: Client IP Resolution & Spoofing Defense', () => {
    it('ignores spoofed cf-connecting-ip when TRUST_CLOUDFLARE is unset and trusts it only when TRUST_CLOUDFLARE=true', () => {
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          'cf-connecting-ip': '203.0.113.195',
          'x-forwarded-for': '198.51.100.1, 10.0.0.1',
        },
      });
      vi.stubEnv('TRUST_PROXY', 'true');
      vi.stubEnv('TRUST_CLOUDFLARE', '');
      expect(getClientIp(req)).toBe('10.0.0.1');

      vi.stubEnv('TRUST_CLOUDFLARE', 'true');
      expect(getClientIp(req)).toBe('203.0.113.195');
      vi.unstubAllEnvs();
    });

    it('extracts last trusted hop from comma-separated x-forwarded-for when CF header absent', () => {
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          'x-forwarded-for': '198.51.100.42, 10.0.0.1, 192.168.1.1',
        },
      });
      const ip = getClientIp(req);
      // P0-4: Must extract the last hop (192.168.1.1), never the client-spoofed leftmost IP (198.51.100.42)
      expect(ip).toBe('192.168.1.1');
    });

    it('falls back to default safe IP when headers are missing or empty', () => {
      const req = new NextRequest('http://localhost:3000/api/test');
      const ip = getClientIp(req);
      expect(ip).toBe('127.0.0.1');
    });

    it('rejects spoofed x-ghostboard-client in production without valid session', async () => {
      const prevEnv = process.env.NODE_ENV;
      try {
        (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
        const req = new NextRequest('http://localhost:3000/api/ai/deepgram', {
          headers: { 'x-ghostboard-client': 'desktop-app' },
        });
        const res = await deepgramGet(req);
        expect(res.status).toBe(401);
        expect(res.headers.get('cache-control')).toContain('no-store');
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      }
    });

    it('blocks ?demo=1 auth bypass on GET /api/ai/deepgram in production', async () => {
      const prevEnv = process.env.NODE_ENV;
      try {
        (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
        const req = new NextRequest('http://localhost:3000/api/ai/deepgram?demo=1');
        const res = await deepgramGet(req);
        expect(res.status).toBe(401);
        expect(res.headers.get('cache-control')).toContain('no-store');
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      }
    });

    it('never leaks master key in production when Deepgram Projects API fails (returns 503) and deduplicates concurrent ephemeral key minting with TTL <= 60', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevKey = process.env.DEEPGRAM_API_KEY;
      const prevAllowMemDb = process.env.ALLOW_MEMORY_DB;
      const u1 = await createUser(`dg_fail_${Date.now()}@ghostboard.ai`, 'DG Fail', 'pro');
      const s1 = await createSession(u1.id);
      const u2 = await createUser(`dg_dedup_${Date.now()}@ghostboard.ai`, 'DG Dedup', 'pro');
      const s2 = await createSession(u2.id);

      try {
        (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
        process.env.ALLOW_MEMORY_DB = 'true';
        process.env.DEEPGRAM_API_KEY = 'dg_master_secret_never_leak_999';

        // 1. Upstream Projects failure -> 503, no master key leaked
        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({
            ok: false,
            status: 500,
            text: async () => 'upstream down',
          })
        );
        const failReq = new NextRequest('http://localhost:3000/api/ai/deepgram', {
          headers: { authorization: `Bearer ${s1.token}` },
        });
        const failRes = await deepgramGet(failReq);
        expect(failRes.status).toBe(503);
        const failBody = await failRes.json();
        expect(failBody.apiKey).toBeUndefined();
        expect(JSON.stringify(failBody)).not.toContain('dg_master_secret_never_leak_999');

        // 2. Concurrent dual-stream requests for same user share a single Projects + Keys minting roundtrip with TTL <= 60
        let projectsCalls = 0;
        let keysCalls = 0;
        let seenTtl = 0;
        vi.stubGlobal(
          'fetch',
          vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
            if (url.endsWith('/v1/projects')) {
              projectsCalls++;
              return {
                ok: true,
                status: 200,
                json: async () => ({ projects: [{ project_id: 'proj_1' }] }),
              };
            }
            if (url.includes('/keys')) {
              keysCalls++;
              const parsed = JSON.parse(String(init?.body || '{}'));
              seenTtl = parsed.time_to_live_in_seconds;
              await new Promise((r) => setTimeout(r, 25));
              return {
                ok: true,
                status: 200,
                json: async () => ({ key: 'ephemeral_scoped_60s_token' }),
              };
            }
            return { ok: false, status: 404 };
          })
        );

        const reqA = new NextRequest('http://localhost:3000/api/ai/deepgram', {
          headers: { authorization: `Bearer ${s2.token}` },
        });
        const reqB = new NextRequest('http://localhost:3000/api/ai/deepgram', {
          headers: { authorization: `Bearer ${s2.token}` },
        });
        const [resA, resB] = await Promise.all([deepgramGet(reqA), deepgramGet(reqB)]);

        expect(resA.status).toBe(200);
        expect(resB.status).toBe(200);
        expect(resA.headers.get('cache-control')).toContain('no-store');
        const [bodyA, bodyB] = await Promise.all([resA.json(), resB.json()]);
        expect(bodyA.apiKey).toBe('ephemeral_scoped_60s_token');
        expect(bodyB.apiKey).toBe('ephemeral_scoped_60s_token');
        expect(bodyA.isEphemeral).toBe(true);
        expect(bodyA.ttlSeconds).toBeLessThanOrEqual(60);
        expect(seenTtl).toBe(60);
        expect(projectsCalls).toBe(1);
        expect(keysCalls).toBe(1);
      } finally {
        vi.unstubAllGlobals();
        (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
        if (prevAllowMemDb === undefined) delete process.env.ALLOW_MEMORY_DB;
        else process.env.ALLOW_MEMORY_DB = prevAllowMemDb;
        if (prevKey === undefined) delete process.env.DEEPGRAM_API_KEY;
        else process.env.DEEPGRAM_API_KEY = prevKey;
        await deleteUser(u1.id).catch(() => {});
        await deleteUser(u2.id).catch(() => {});
      }
    });
  });

  describe('Vector 6: Stream Marker Cleaning & C++ Code Preservations', () => {
    it('preserves C++ stream operators and bitshift without truncation', () => {
      expect(cleanStreamText('std::cout <<')).toBe('std::cout <<');
      expect(cleanStreamText('int x = 1 << 4;')).toBe('int x = 1 << 4;');
      expect(cleanStreamText('std::cin >> x;')).toBe('std::cin >> x;');
    });

    it('cleans complete phase markers including hyphens and numbers', () => {
      const raw = '<<<PHASE_1:fast-resp>>>First part<<<PHASE-2:deep-dive>>>Second part<<<END>>>';
      const cleaned = cleanStreamText(raw);
      expect(cleaned).toContain('First part');
      expect(cleaned).toContain('Second part');
      expect(cleaned).not.toContain('PHASE');
      expect(cleaned).not.toContain('<<<');
    });

    it('strips incomplete trailing phase markers while streaming', () => {
      expect(cleanStreamText('Thinking... <<<PHASE_1:fast')).toBe('Thinking...');
      expect(cleanStreamText('Thinking... <<<')).toBe('Thinking...');
    });
  });
});

