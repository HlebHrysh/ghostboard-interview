import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  buildGhostboardSystemPrompt,
  buildLanguageInstruction,
  inferDomainAndRole,
  isLikelyContinuationFragment,
} from '../src/lib/aiPromptCore';
import {
  detectQuestionLanguage,
  detectCyrillicLanguage,
  hasTechnicalKeyword,
} from '../src/lib/techSpeechNormalizer';
import { evaluateSpeechIntent } from '../src/lib/speechIntentGate';
import { parseCopilotStreamChunk } from '../src/hooks/useCopilotAI';
import { DEFAULT_CANDIDATE_PROFILE } from '../src/components/CandidateProfileModal';
import { POST as dualStreamPost } from '../src/app/api/ai/dual-stream/route';
import { createUser, createSession, deleteUser } from '../src/lib/serverDb';
import { resetModelHealth } from '../src/lib/geminiApi';

describe('Interview Backend Zero-Fantasy, Own-Words & Trilingual Pipeline', () => {
  describe('1. Zero-Fantasy & Simple Own-Words Prompt Rules', () => {
    it('enforces zero-fantasy directive forbidding "в моем проекте..." and fake production stories', () => {
      const { systemPrompt } = buildGhostboardSystemPrompt({
        question: 'В чем разница между процессом и потоком?',
        outputLanguage: 'auto',
      });

      expect(systemPrompt).toContain('ZERO FANTASIES / NO FAKE PROJECTS');
      expect(systemPrompt).toContain('в моем проекте...');
      expect(systemPrompt).toContain('у моєму проєкті...');
      expect(systemPrompt).toContain('in my project...');
      expect(systemPrompt).toContain('своими словами');
      expect(systemPrompt).not.toContain('ALWAYS speak from FIRST PERSON');
      expect(systemPrompt).not.toContain('battle-tested production experience');
    });

    it('removes fake default pet projects and legacy "реальними кейсами" boilerplate from DEFAULT_CANDIDATE_PROFILE', () => {
      expect(DEFAULT_CANDIDATE_PROFILE.petProjects).toEqual([]);
      expect(DEFAULT_CANDIDATE_PROFILE.customNuances).not.toContain('реальними кейсами');

      const { systemPrompt } = buildGhostboardSystemPrompt({
        question: 'Что такое Event Loop?',
        profile: DEFAULT_CANDIDATE_PROFILE,
        outputLanguage: 'ru',
      });

      // Default boilerplate customContext & legacy customNuances are filtered out
      expect(systemPrompt).not.toContain('Software Engineer with strong fundamentals in clean architecture');
      expect(systemPrompt).not.toContain('реальними кейсами');
      expect(systemPrompt).not.toContain('Scalable Production Platform');
    });

    it('honors profile.level (junior / middle) and user-written customNuances', () => {
      const { systemPrompt, level } = buildGhostboardSystemPrompt({
        question: 'Что такое транзакция?',
        profile: {
          role: 'Backend Developer',
          level: 'middle',
          customNuances: 'Отвечай максимально просто и приводи короткий SQL пример',
        },
        outputLanguage: 'ru',
      });

      expect(level).toBe('Middle');
      expect(systemPrompt).toContain('Level: Middle');
      expect(systemPrompt).toContain('Отвечай максимально просто и приводи короткий SQL пример');

      const jr = buildGhostboardSystemPrompt({
        question: 'What is a closure?',
        profile: { level: 'junior' },
        outputLanguage: 'en',
      });
      expect(jr.level).toBe('Junior');
    });
  });

  describe('2. Trilingual Language & Domain Intelligence (RU / UK / EN)', () => {
    it('distinguishes Russian vs Ukrainian even without unique letters like і/ї/є/ґ/ы/э/ё', () => {
      expect(detectCyrillicLanguage('Что такое процесс?')).toBe('ru');
      expect(detectCyrillicLanguage('Що таке процес?')).toBe('uk');
      expect(detectQuestionLanguage('В чем разница между процессом и потоком?')).toBe('ru');
      expect(detectQuestionLanguage('У чому різниця між процесом і потоком?')).toBe('uk');
      expect(detectQuestionLanguage('What is the difference between a process and a thread?')).toBe('en');
    });

    it('keeps outputLanguage="auto" single-language for English, Russian, and Ukrainian questions', () => {
      const ru = buildLanguageInstruction('auto', 'uk', 'Как работает индекс в PostgreSQL?');
      expect(ru.targetLangCode).toBe('ru');
      expect(ru.isBilingual).toBe(false);
      expect(ru.instruction).toContain('Russian');

      const uk = buildLanguageInstruction('auto', 'uk', 'Що таке транзакція в базі даних?');
      expect(uk.targetLangCode).toBe('uk');
      expect(uk.isBilingual).toBe(false);
      expect(uk.instruction).toContain('Ukrainian');

      const en = buildLanguageInstruction('auto', 'uk', 'How does optimistic locking work?');
      expect(en.targetLangCode).toBe('en');
      expect(en.isBilingual).toBe(false);
      expect(en.instruction).toContain('Technical English');
    });

    it('supports bilingual_ru and bilingual_uk without fake "In production, I solve this" examples', () => {
      const biRu = buildLanguageInstruction('bilingual_ru', 'uk', 'What is optimistic locking?');
      expect(biRu.isBilingual).toBe(true);
      expect(biRu.instruction).toContain('Russian (Русский)');
      expect(biRu.instruction).not.toContain('In production, I solve this');

      const biUk = buildLanguageInstruction('bilingual_uk', 'ru', 'What is optimistic locking?');
      expect(biUk.isBilingual).toBe(true);
      expect(biUk.instruction).toContain('Ukrainian (Українська)');
      expect(biUk.instruction).not.toContain('In production, I solve this');
    });

    it('classifies Russian technical domains and speech intents cleanly', () => {
      expect(inferDomainAndRole('Расскажи о себе и своем опыте').domain).toBe('HR/Behavioral');
      expect(inferDomainAndRole('В чем разница между процессом и потоком?').domain).toBe('Backend');
      expect(inferDomainAndRole('Как спроектировать распределенный кэш?').domain).toBe('System Design');
      expect(hasTechnicalKeyword('Как работают замыкания и идемпотентность?')).toBe(true);

      const q1 = evaluateSpeechIntent('Чем отличается поток от процесса?', 100, '');
      expect(q1.decision).toBe('TRIGGER_NOW');

      const q2 = evaluateSpeechIntent('Индексы в PostgreSQL', 400, '');
      expect(q2.decision).toBe('TRIGGER_NOW');

      const q3 = evaluateSpeechIntent('Плюсы и минусы микросервисов', 100, '');
      expect(q3.decision).toBe('TRIGGER_NOW');
    });
  });

  describe('3. Continuation Fragment Guard & Hook Non-Truncation', () => {
    it('distinguishes incremental continuation constraints from independent standalone questions', () => {
      expect(isLikelyContinuationFragment('...если база под высокой нагрузкой?')).toBe(true);
      expect(isLikelyContinuationFragment('assuming we have no Redis?')).toBe(true);
      expect(isLikelyContinuationFragment('без использования кэша')).toBe(true);
      expect(isLikelyContinuationFragment('Что такое транзакция?')).toBe(false);
      expect(isLikelyContinuationFragment('What is an index in SQL?')).toBe(false);
      expect(isLikelyContinuationFragment('When should we use Redis?')).toBe(false);
    });

    it('preserves full hooks longer than 240 chars in parseCopilotStreamChunk', () => {
      const longHook =
        'Процесс — это изолированный экземпляр программы со своей отдельной памятью, а поток — это единица выполнения внутри процесса, которая делит с другими потоками общую кучу и ресурсы, поэтому переключение потоков обходится намного дешевле, но требует аккуратной синхронизации доступа к данным.';
      expect(longHook.length).toBeGreaterThan(240);

      const parsed = parseCopilotStreamChunk(
        `<<<META: Backend | Middle | RU>>>\n<<<PHASE_1:HOOK>>>\n${longHook}\n<<<END>>>`,
        true
      );
      expect(parsed.hook).toBe(longHook);
    });
  });

  describe('4. Dual-Stream API End-to-End Payload & Continuation Guard', () => {
    let proUser: { id: string; email: string } | null = null;
    let proToken = '';

    beforeEach(async () => {
      resetModelHealth();
      const email = `zero_fantasy_${Date.now()}@ghostboard.ai`;
      const user = await createUser(email, 'Zero Fantasy User', 'pro');
      const sess = await createSession(user.id);
      proUser = { id: user.id, email };
      proToken = sess.token;
    });

    afterEach(async () => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      resetModelHealth();
      if (proUser) {
        await deleteUser(proUser.id).catch(() => {});
        proUser = null;
      }
    });

    it('preserves candidateProfile.level and customNuances and does not merge two standalone questions within 2.5s', async () => {
      vi.stubEnv('GEMINI_API_KEY', 'test_gemini_key_123456');
      vi.stubEnv('GROQ_API_KEY', '');

      const capturedBodies: Array<Record<string, unknown>> = [];
      const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        if (init?.body && typeof init.body === 'string') {
          capturedBodies.push(JSON.parse(init.body));
        }
        const ssePayload =
          'data: ' +
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '<<<META: Backend | Middle | RU>>>\n<<<PHASE_1:HOOK>>>\nИндекс — это отдельная структура для быстрого поиска строк.\n<<<END>>>',
                    },
                  ],
                },
              },
            ],
          }) +
          '\n\n';
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(ssePayload));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      });
      vi.stubGlobal('fetch', mockFetch);

      const makeReq = (question: string) =>
        new NextRequest('http://localhost:3001/api/ai/dual-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${proToken}`,
          },
          body: JSON.stringify({
            question,
            outputLanguage: 'auto',
            candidateProfile: {
              role: 'Backend Developer',
              level: 'middle',
              customNuances: 'Отвечай просто своими словами без вымышленных проектов',
            },
          }),
        });

      const res1 = await dualStreamPost(makeReq('Что такое индекс в SQL?'));
      expect(res1.status).toBe(200);
      await res1.text();

      const res2 = await dualStreamPost(makeReq('Что такое транзакция?'));
      expect(res2.status).toBe(200);
      const sse2 = await res2.text();
      expect(sse2).toContain('event: complete');

      expect(capturedBodies.length).toBeGreaterThanOrEqual(2);
      const secondPayload = JSON.stringify(capturedBodies[1]);
      expect(secondPayload).toContain('Level: middle');
      expect(secondPayload).toContain('Отвечай просто своими словами без вымышленных проектов');
      expect(secondPayload).toContain('Что такое транзакция?');
      // Must NOT merge the prior independent question into the second question
      expect(secondPayload).not.toContain('Что такое индекс в SQL?, что такое транзакция?');
    });
  });
});
