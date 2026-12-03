import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { HOME_I18N } from '../src/lib/homeI18n';
import { BILLING_PLANS, FREE_TIER_QUOTAS, formatMoney } from '../src/lib/billing/plans';
import {
  calculateVerifiedRevenueMetrics,
  clearAdminMetricsCache,
  computeLatencyPercentilesFromSessions,
  getAdminMetrics,
} from '../src/lib/adminMetrics';
import {
  createUser,
  createSession,
  deleteUser,
  logPayment,
  recordUserActivity,
} from '../src/lib/serverDb';
import { GET as devicesGET } from '../src/app/api/sessions/devices/route';
import {
  POST as historyPOST,
  GET as historyGET,
  DELETE as historyDELETE,
} from '../src/app/api/sessions/history/route';
import { POST as profileCheatSheetPOST } from '../src/app/api/profile/cheat-sheet/route';
import { POST as scorecardCheatSheetPOST } from '../src/app/api/scorecard/cheat-sheet/route';
import { applyCompanionModifier } from '../src/app/api/companion/modifierHelper';
import { buildScorecardFromSession } from '../src/app/scorecard/[slug]/scorecardUtils';
import { buildDualStreamDevPayload } from '../src/components/dev/devShared';
import { normalizeLiveMonitorQA } from '../src/components/cabinet/LiveCopilotMonitor';
import {
  readStoredCopilotSettings,
  getExplainLineErrorMessage,
} from '../src/hooks/useCopilotAI';
import { captureFrameFromVideoTrack } from '../src/hooks/useScreenshotAI';

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Sprint 3 Stream B — Product Honesty, Single-Source Pricing & Real Flows', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const createdUserIds: string[] = [];

  beforeEach(() => {
    clearAdminMetricsCache();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    while (createdUserIds.length > 0) {
      const uid = createdUserIds.pop();
      if (uid) {
        await deleteUser(uid).catch(() => {});
      }
    }
  });

  describe('1. Single-Source Pricing Alignment (src/lib/billing/plans.ts)', () => {
    const proMonthlyUsd = formatMoney(BILLING_PLANS.pro_monthly.amountsMinor.USD, 'USD');
    const lifetimeUsd = formatMoney(BILLING_PLANS.lifetime.amountsMinor.USD, 'USD');
    const discountStr = String(BILLING_PLANS.pro_annual.discountPercent);

    it('reconciles all 10 HOME_I18N locales with BILLING_PLANS and eliminates obsolete pricing tiers', () => {
      const serialized = JSON.stringify(HOME_I18N);
      expect(serialized).not.toMatch(/Offer Pack/i);
      expect(serialized).not.toMatch(/Job Hunter/i);
      expect(serialized).not.toMatch(/Emergency Pass/i);
      expect(serialized).not.toMatch(/\$29\b|\b29\$|\$49\b|\b49\$|\$14\.99/);
      expect(serialized).not.toContain('30%');
      expect(serialized).not.toContain('30 %');

      for (const [locale, t] of Object.entries(HOME_I18N)) {
        expect(t.pricing.sandbox.price, `${locale} free price`).toBe('$0');
        expect(t.pricing.offerPack.price, `${locale} pro price`).toBe(proMonthlyUsd);
        expect(t.pricing.unlimited.price, `${locale} lifetime price`).toBe(lifetimeUsd);
        expect(t.pricing.billingAnnual, `${locale} annual discount`).toContain(discountStr);
        expect(t.pricing.discountBadge, `${locale} discount badge`).toContain(discountStr);
        expect(
          t.pricing.sandbox.features.join(' '),
          `${locale} free trial questions`
        ).toContain(String(FREE_TIER_QUOTAS.aiAnswers));
      }
    });

    it('uses BILLING_PLANS in pricing UI, trial limit modal, admin users, download checksums, and monitor', () => {
      const pricingSection = readRepoFile('src/components/home/TransparentPricingSection.tsx');
      expect(pricingSection).toContain("from '@/lib/billing/plans'");
      expect(pricingSection).not.toContain('Offer Pack');
      expect(pricingSection).not.toContain('$29');

      const trialModal = readRepoFile('src/components/interview/TrialLimitModal.tsx');
      expect(trialModal).toContain("from '@/lib/billing/plans'".replace(/'/g, '"'));
      expect(trialModal).not.toContain('emergency_pass');
      expect(trialModal).not.toContain('Emergency Pass');
      expect(trialModal).not.toContain('$14.99');

      const adminUsers = readRepoFile('src/app/admin/users/page.tsx');
      expect(adminUsers).toContain("from '@/lib/billing/plans'".replace(/'/g, '"'));
      expect(adminUsers).not.toContain('$99-149');
      expect(adminUsers).not.toContain('$15-25/mo');

      const downloadPage = readRepoFile('src/app/download/page.tsx');
      expect(downloadPage).not.toContain('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
      expect(downloadPage).not.toContain('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      expect(downloadPage).not.toContain('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
      expect(downloadPage).toContain('SHA256SUMS.txt');

      const monitor = readRepoFile('src/components/cabinet/LiveCopilotMonitor.tsx');
      expect(monitor).not.toContain('Redskopt');
    });
  });

  describe('2. Admin Metrics Revenue Verification & Honest Telemetry', () => {
    it('calculates gross revenue and MRR strictly from settled Payment rows without double-counting', () => {
      const now = Date.now();
      const metrics = calculateVerifiedRevenueMetrics([
        {
          id: 'pay_1',
          userId: 'u_pro_monthly',
          email: 'a@example.com',
          plan: 'pro_monthly',
          amountCents: 1500,
          timestamp: now - 1000,
          status: 'succeeded',
        },
        {
          id: 'pay_2',
          userId: 'u_pro_annual',
          email: 'b@example.com',
          plan: 'pro_annual',
          amountCents: 14400,
          timestamp: now - 500,
          status: 'succeeded',
        },
        {
          id: 'pay_3',
          userId: 'u_lifetime',
          email: 'c@example.com',
          plan: 'lifetime',
          amountCents: 7900,
          timestamp: now,
          status: 'succeeded',
        },
        {
          id: 'pay_refunded',
          userId: 'u_refund',
          email: 'd@example.com',
          plan: 'pro_monthly',
          amountCents: 1500,
          timestamp: now,
          status: 'refunded',
        },
        {
          id: 'pay_failed',
          userId: 'u_fail',
          email: 'e@example.com',
          plan: 'lifetime',
          amountCents: 7900,
          timestamp: now,
          status: 'failed',
        },
      ]);

      expect(metrics.settledPaymentsCount).toBe(3);
      expect(metrics.totalRevenueCents).toBe(1500 + 14400 + 7900);
      expect(metrics.mrrCents).toBe(1500 + 1200);
    });

    it('never fabricates revenue for unpaid VIP users, nor fake 1.12s/1.78s/0.2%/14.8% admin numbers', async () => {
      const vipUser = await createUser(`vip_nontrivial_${Date.now()}@example.com`, 'VIP Grant', 'lifetime');
      createdUserIds.push(vipUser.id);
      await recordUserActivity(vipUser.id);

      const paidUser = await createUser(`paid_real_${Date.now()}@example.com`, 'Real Buyer', 'pro');
      createdUserIds.push(paidUser.id);
      await logPayment({
        userId: paidUser.id,
        email: paidUser.email,
        plan: 'pro',
        amountCents: 1500,
        status: 'succeeded',
      });

      const res = await getAdminMetrics('30d', undefined, undefined, true);

      // Only the verified payment contributes revenue/MRR — unpaid lifetime VIP adds $0
      expect(res.summary.totalRevenueCents).toBeGreaterThanOrEqual(1500);
      expect(res.summary.totalRevenueCents).not.toBe(1500 + 9900 + 1900);
      expect(res.summary.mrrCents).not.toBe(2 * 1900);

      // No fabricated defaults when telemetry samples / baseline history are absent
      expect(res.summary.aiLatencyP50).toBeNull();
      expect(res.summary.aiLatencyP95).toBeNull();
      expect(res.summary.systemErrorRate).toBeNull();
      expect(res.summary.userGrowthPercent).not.toBe(14.8);
    });

    it('computes real P50/P95 latency seconds from measured ttftMs items', () => {
      const empty = computeLatencyPercentilesFromSessions([]);
      expect(empty.aiLatencyP50).toBeNull();
      expect(empty.aiLatencyP95).toBeNull();

      const samples = Array.from({ length: 20 }, (_, i) => ({
        ttftMs: (i + 1) * 100, // 100ms..2000ms
      }));
      const computed = computeLatencyPercentilesFromSessions([{ items: samples }]);
      expect(computed.aiLatencyP50).toBe(1.0);
      expect(computed.aiLatencyP95).toBe(1.9);
    });
  });

  describe('3. Honest Device Session Metadata', () => {
    it('does not fabricate fake IPs, Kyiv location, or spoofed browsers for non-current sessions', async () => {
      const user = await createUser(`devices_honest_${Date.now()}@example.com`, 'Dev Owner');
      createdUserIds.push(user.id);

      const currentWeb = await createSession(user.id, 'web');
      await createSession(user.id, 'desktop');
      await createSession(user.id, 'phone');

      const req = new NextRequest('http://localhost:3000/api/sessions/devices', {
        method: 'GET',
        headers: {
          cookie: `ghostboard_session=${currentWeb.token}`,
          'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0.0.0 Safari/537.36',
        },
      });

      const res = await devicesGET(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.sessions.length).toBe(3);

      const nonCurrent = data.sessions.filter((s: { isCurrent: boolean }) => !s.isCurrent);
      expect(nonCurrent.length).toBe(2);

      for (const s of nonCurrent) {
        expect(s.ip).toBe('Unknown');
        expect(s.os).toBe('Unknown');
        expect(s.location).toBe('Unknown');
        expect(s.clientName).not.toContain('Safari on iOS');
      }

      const serialized = JSON.stringify(data.sessions);
      expect(serialized).not.toContain('192.168.1.104');
      expect(serialized).not.toContain('10.0.0.42');
      expect(serialized).not.toContain('Kyiv, Ukraine');
    });
  });

  describe('4. Server-Side Session Deletion with Ownership Checks', () => {
    it('persists session creation and deletion across GET reloads and blocks cross-user DELETE', async () => {
      const userA = await createUser(`owner_a_${Date.now()}@example.com`, 'Owner A');
      const userB = await createUser(`other_b_${Date.now()}@example.com`, 'Owner B');
      createdUserIds.push(userA.id, userB.id);

      const sessA = await createSession(userA.id, 'web');
      const sessB = await createSession(userB.id, 'web');

      const createReq = new NextRequest('http://localhost:3000/api/sessions/history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `ghostboard_session=${sessA.token}`,
        },
        body: JSON.stringify({
          title: 'Distributed Systems Round',
          durationSec: 420,
          items: [{ id: 'q1', question: 'Explain Raft consensus' }],
        }),
      });
      const createRes = await historyPOST(createReq);
      expect(createRes.status).toBe(200);
      const created = await createRes.json();
      const sessionId = created.session.id as string;
      expect(sessionId).toBeTruthy();

      // User B cannot delete User A's session
      const badDeleteReq = new NextRequest(
        `http://localhost:3000/api/sessions/history?id=${encodeURIComponent(sessionId)}`,
        {
          method: 'DELETE',
          headers: { cookie: `ghostboard_session=${sessB.token}` },
        }
      );
      const badDeleteRes = await historyDELETE(badDeleteReq);
      expect(badDeleteRes.status).toBe(404);

      // User A deletes own session
      const deleteReq = new NextRequest(
        `http://localhost:3000/api/sessions/history?id=${encodeURIComponent(sessionId)}`,
        {
          method: 'DELETE',
          headers: { cookie: `ghostboard_session=${sessA.token}` },
        }
      );
      const deleteRes = await historyDELETE(deleteReq);
      expect(deleteRes.status).toBe(200);
      const deleteData = await deleteRes.json();
      expect(deleteData.deletedId).toBe(sessionId);

      // Reload confirms session is permanently removed
      const reloadReq = new NextRequest('http://localhost:3000/api/sessions/history', {
        method: 'GET',
        headers: { cookie: `ghostboard_session=${sessA.token}` },
      });
      const reloadRes = await historyGET(reloadReq);
      expect(reloadRes.status).toBe(200);
      const reloadData = await reloadRes.json();
      expect(
        reloadData.history.some((s: { id: string }) => s.id === sessionId)
      ).toBe(false);
    });
  });

  describe('5. Real AI Cheat-Sheets, Honest Scorecards & Companion Modifiers', () => {
    it('calls Gemini API for /api/profile/cheat-sheet and /api/scorecard/cheat-sheet when configured', async () => {
      process.env.GEMINI_API_KEY = 'test-sprint3-key';

      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          const isScorecard = String(url).includes('generateContent');
          const profilePayload = {
            readinessScore: 91,
            elevatorPitch: {
              hook: 'Staff Rust & Distributed Systems Engineer',
              body: 'Architected Raft storage engines in Rust and Tokio.',
              metricsHighlighted: ['99.99% durability', 'p99 < 4ms', 'Zero OOM'],
              conclusion: 'Ready to lead your core storage team.',
            },
            trickyQuestions: Array.from({ length: 10 }, (_, idx) => ({
              id: `ai_q_${idx + 1}`,
              category: 'Rust Internals',
              question: `How does Pin<Box<T>> interact with self-referential futures (#${idx + 1})?`,
              whyTheyAsk: 'Tests async soundness',
              leadHook: 'Pin prevents moving a value after its self-referential pointer is taken.',
              keyPillars: ['Unpin auto-trait', 'Poll state machine', 'Soundness invariants'],
              pitfall: 'Assuming Pin prevents mutation',
            })),
            systemDesign: [
              {
                title: 'WAL Storage Engine',
                pattern: 'Segmented Log + mmap',
                tradeoffs: 'Fast sequential writes vs compaction pause',
                bestPractices: ['CRC32 per frame', 'fsync batching'],
              },
            ],
            redFlags: [{ mistake: 'Blocking tokio thread', fix: 'Use spawn_blocking' }],
            reverseQuestions: ['How do you test linearizability?'],
            // Also valid scorecard remediation fields
            executiveSummary: 'Strong ownership semantics; refine lock-free ABA explanation.',
            remediations: [
              {
                originalQuestion: 'How do you prevent ABA in lock-free stacks?',
                category: 'Concurrency',
                seniorHook: 'Use hazard pointers or epoch-based reclamation alongside tagged CAS.',
                idealAnswer: 'Compare-and-swap compares bitwise values, so pair pointers with monotonic generation counters.',
                interviewerFollowupTrap: 'What if counter wraps at 32 bits?',
                takeaway: 'Cite crossbeam-epoch in Rust.',
              },
            ],
            actionPlan: [
              'Implement epoch-based reclamation benchmark',
              'Contrast hazard pointers vs EBR latency',
              'Review acquire/release memory ordering',
            ],
          };
          void isScorecard;
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(profilePayload) }] } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Not found', { status: 404 });
      });

      vi.stubGlobal('fetch', mockFetch);

      const profileReq = new NextRequest('http://localhost:3000/api/profile/cheat-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'Staff Rust Engineer',
          level: 'staff',
          techStack: ['Rust', 'Tokio', 'Raft'],
          locale: 'en',
        }),
      });
      const profileRes = await profileCheatSheetPOST(profileReq);
      expect(profileRes.status).toBe(200);
      const profileData = await profileRes.json();
      expect(profileData.cheatSheet.source).toBe('ai');
      expect(profileData.cheatSheet.trickyQuestions[0].question).toContain('Pin<Box<T>>');

      const scReq = new NextRequest('http://localhost:3000/api/scorecard/cheat-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'rust-round-1',
          overallScore: 76,
          items: [{ question: 'How do you prevent ABA in lock-free stacks?', tag: '#Concurrency' }],
          locale: 'en',
        }),
      });
      const scRes = await scorecardCheatSheetPOST(scReq);
      expect(scRes.status).toBe(200);
      const scData = await scRes.json();
      expect(scData.cheatSheet.source).toBe('ai');
      expect(scData.cheatSheet.remediations[0].seniorHook).toContain('hazard pointers');
      expect(mockFetch).toHaveBeenCalled();
    });

    it('rejects empty scorecard cheat-sheet requests with 400 instead of returning hardcoded WebSocket/V8 stubs', async () => {
      const req = new NextRequest('http://localhost:3000/api/scorecard/cheat-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'nonexistent_empty_slug',
          items: [],
          locale: 'en',
        }),
      });
      const res = await scorecardCheatSheetPOST(req);
      expect(res.status).toBe(400);
    });

    it('returns honest 503/502 errors in production when Gemini API is unconfigured or fails', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      delete process.env.GEMINI_API_KEY;
      try {
        const missingKeyReq = new NextRequest('http://localhost:3000/api/scorecard/cheat-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: 'prod_check_1',
            items: [{ question: 'Explain Raft leader election', tag: '#Distributed' }],
            locale: 'en',
          }),
        });
        const missingKeyRes = await scorecardCheatSheetPOST(missingKeyReq);
        expect(missingKeyRes.status).toBe(503);

        process.env.GEMINI_API_KEY = 'prod-bad-key';
        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue(new Response('Upstream outage', { status: 503 }))
        );
        const upstreamErrReq = new NextRequest('http://localhost:3000/api/scorecard/cheat-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: 'prod_check_2',
            items: [{ question: 'Explain Raft leader election', tag: '#Distributed' }],
            locale: 'en',
          }),
        });
        const upstreamErrRes = await scorecardCheatSheetPOST(upstreamErrReq);
        expect(upstreamErrRes.status).toBe(502);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('builds scorecards honestly from stored scores/track/level without Senior/Ukrainian/synthetic offsets', () => {
      const result = buildScorecardFromSession('sess_junior', {
        title: 'Junior Go Screening',
        timestamp: Date.now(),
        durationSec: 900,
        questionsCount: 2,
        items: [
          {
            question: 'Explain goroutine scheduling',
            tag: '#Golang',
            meta: { domain: 'Backend Go', level: 'Junior' },
            scores: {
              technicalAccuracy: 64,
              architecturalVision: 58,
              communication: 72,
              stressResilience: 70,
              thinkingSpeed: 66,
            },
            feedback: 'Solid basics on M:N scheduler; deepen channel closing patterns.',
          },
        ],
      });

      expect(result.hasStoredEvaluation).toBe(true);
      expect(result.scorecardData.level).toBe('Junior');
      expect(result.scorecardData.trackName).toBe('Backend Go');
      expect(result.scorecardData.scores.technicalAccuracy).toBe(64);
      expect(result.scorecardData.scores.architecturalVision).toBe(58);
      expect(result.scorecardData.overallScore).toBe(66);
      expect(result.scorecardData.summaryFeedback).toContain('M:N scheduler');

      // Unscored copilot session stays unrated instead of fabricating >=75 Senior score
      const unscored = buildScorecardFromSession('sess_unscored', {
        title: 'Practice Session',
        timestamp: Date.now(),
        durationSec: 300,
        questionsCount: 1,
        items: [{ question: 'What is CORS?' }],
      });
      expect(unscored.hasStoredEvaluation).toBe(false);
      expect(unscored.scorecardData.overallScore).toBe(0);
      expect(unscored.scorecardData.level).toBe('Not Specified');
      expect(unscored.scorecardData.summaryFeedback).not.toContain('Кандидат продемонстрував');
    });

    it('wires companion modifiers to LLM regeneration when key is set, without slice/prefix hacks when offline', async () => {
      const longAnswer = 'A'.repeat(240) + ' full explanation without truncation.';
      const baseQA = {
        id: 'qa_mod_1',
        question: 'Explain consistent hashing',
        startHook: longAnswer,
        quickAnswer: longAnswer,
        hints: ['Ring topology', 'Virtual nodes', 'Replication factor'],
      };

      // Offline fallback: must preserve full text (no .slice(0, 160) or "Простими словами:")
      delete process.env.GEMINI_API_KEY;
      const offline = await applyCompanionModifier({
        action: 'MAKE_CONCISE',
        activeQA: baseQA,
      });
      expect(offline.regenerated).toBe(false);
      expect(offline.modifierDispatched).toBe('shorter');
      expect(offline.updatedQA.startHook).toBe(longAnswer);

      const offlineSimple = await applyCompanionModifier({
        action: 'SIMPLIFY',
        activeQA: baseQA,
      });
      expect(offlineSimple.updatedQA.quickAnswer).not.toMatch(/^Простими словами:/);

      // Online LLM regeneration
      process.env.GEMINI_API_KEY = 'test-mod-key';
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: [
                          '<<<META:domain=Backend|level=Senior|lang=EN>>>',
                          '<<<PHASE_1:HOOK>>>Keys and nodes share a hash ring so adding a node moves only 1/N keys.<<<PHASE_2:PILLARS>>>',
                          '- Map servers with virtual nodes to keep key variance low.',
                          '- Clockwise lookup locates owning shard in O(log V).',
                        ].join('\n'),
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        )
      );

      const online = await applyCompanionModifier({
        action: 'RE_ANGLE',
        activeQA: baseQA,
        outputLanguage: 'en',
      });
      expect(online.regenerated).toBe(true);
      expect(online.modifierDispatched).toBe('re_angle');
      expect(online.updatedQA.startHook).toContain('hash ring');
      expect(online.updatedQA.hints.length).toBe(2);
    });
  });

  describe('6. Dev Payloads, LiveMonitor Mapping, Settings Sync & Screenshot Memory Safety', () => {
    it('builds valid /api/ai/dual-stream payloads without invalid mode field', () => {
      const concisePayload = buildDualStreamDevPayload({
        question: 'Explain Raft',
        mode: 'concise',
        language: 'en',
      });
      expect(concisePayload).toEqual({
        question: 'Explain Raft',
        directorModifier: 'shorter',
        isConcise: true,
        outputLanguage: 'en',
      });
      expect('mode' in concisePayload).toBe(false);

      const deepPayload = buildDualStreamDevPayload({
        question: 'Explain Raft',
        mode: 'deep',
        language: 'auto',
      });
      expect(deepPayload.directorModifier).toBe('more_technical');
      expect(deepPayload.isConcise).toBe(false);
    });

    it('maps canonical SyncQAItem fields to non-blank LiveCopilotMonitor cards', () => {
      const normalized = normalizeLiveMonitorQA({
        id: 'qa_live_1',
        question: 'How does PostgreSQL MVCC work?',
        startHook: 'Readers never block writers using tuple xmin/xmax visibility.',
        quickAnswer: 'Each row version carries xmin/xmax transaction IDs.',
        hints: ['Snapshot isolation', 'VACUUM cleans dead tuples'],
        codeSnippet: 'SELECT xmin, xmax FROM accounts;',
        language: 'sql',
      });

      expect(normalized.shortAnswer).toContain('xmin/xmax');
      expect(normalized.bullets).toEqual(['Snapshot isolation', 'VACUUM cleans dead tuples']);
      expect(normalized.code).toBe('SELECT xmin, xmax FROM accounts;');
      expect(normalized.lang).toBe('sql');
    });

    it('reads copilot settings from localStorage and returns honest explain_line error messages', () => {
      const store: Record<string, string> = {
        ghostboard_ai_mode: 'deep',
        ghostboard_concise_mode: 'false',
      };
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (k: string) => store[k] ?? null,
        },
      });

      expect(readStoredCopilotSettings(true)).toEqual({
        aiMode: 'deep',
        isConcise: false,
      });

      const errUk = getExplainLineErrorMessage('uk');
      expect(errUk).not.toContain('O(1)');
      expect(errUk.length).toBeGreaterThan(10);
    });

    it('always calls bitmap.close() in captureFrameFromVideoTrack even if canvas fails and never sends captureHost', async () => {
      const closeSpy = vi.fn();
      vi.stubGlobal(
        'ImageCapture',
        class {
          async grabFrame() {
            return { width: 100, height: 100, close: closeSpy };
          }
        }
      );
      vi.stubGlobal('document', {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => null, // Simulate canvas context failure
        }),
      });

      const track = { readyState: 'live' } as unknown as MediaStreamTrack;
      const result = await captureFrameFromVideoTrack(track);
      expect(result).toBeNull();
      expect(closeSpy).toHaveBeenCalledTimes(1);

      const hookSrc = readRepoFile('src/hooks/useScreenshotAI.ts');
      expect(hookSrc).not.toContain('captureHost');
    });
  });
});
