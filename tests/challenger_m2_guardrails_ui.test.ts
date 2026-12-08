import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { VuBars, VuTrack } from '../desktop/src/ui/VuMeter';
import { AnswerView, EyelineAnswer } from '../desktop/src/hud/AnswerView';
import {
  initialSession,
  sessionReducer,
  viewedAnswer,
  latestAnswer,
  MAX_ANSWERS,
  type AnswerEntry,
} from '../desktop/src/lib/session';
import {
  DualStreamClient,
  DesktopApiAuthError,
} from '../desktop/src/lib/streamClient';

describe('Challenger Guardrails, VuMeter SSR, Upgrade CTA & Stream Auth Enforcement', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. VuMeter SSR & Accessibility Contracts', () => {
    it('renders accessible VuBars and VuTrack with zero runtime DOM dependency during SSR', () => {
      const barsHtml = renderToString(
        React.createElement(VuBars, {
          channel: 'interviewer',
          bars: 7,
          large: true,
          tone: 'ok',
          label: 'Interviewer channel meter',
        })
      );
      expect(barsHtml).toContain('role="img"');
      expect(barsHtml).toContain('aria-label="Interviewer channel meter"');
      expect(barsHtml).toContain('vu-lg');

      const trackHtml = renderToString(
        React.createElement(VuTrack, {
          channel: 'candidate',
          label: 'Candidate mic level',
        })
      );
      expect(trackHtml).toContain('role="img"');
      expect(trackHtml).toContain('aria-label="Candidate mic level"');
      expect(trackHtml).toContain('vu-track');
      expect(trackHtml).toContain('0 dB');
    });
  });

  describe('2. Session Guardrails: <<<IGNORE>>> Pruning & Trial Error Propagation', () => {
    it('drops ambient/noise answers immediately when <<<IGNORE>>> arrives in chunk or done', () => {
      let state = sessionReducer(initialSession, {
        type: 'question',
        id: 'q-noise',
        text: 'Uh huh yeah sounds good',
        ts: 1000,
      });
      expect(state.answers).toHaveLength(1);

      state = sessionReducer(state, {
        type: 'chunk',
        id: 'q-noise',
        token: '<<<IGNORE>>>',
        ts: 1050,
      });
      expect(state.answers).toHaveLength(0);

      state = sessionReducer(state, {
        type: 'question',
        id: 'q-noise-2',
        text: 'One second please',
        ts: 2000,
      });
      state = sessionReducer(state, {
        type: 'done',
        id: 'q-noise-2',
        full: '<<<IGNORE>>>',
        ts: 2100,
      });
      expect(state.answers).toHaveLength(0);
    });

    it('preserves errorCode and upgradeRequired when fail action triggers trial/tier limit', () => {
      let state = sessionReducer(initialSession, {
        type: 'ask',
        answerId: 'ask-limit',
        messageId: null,
        text: 'Explain Raft consensus',
        modifier: 'normal',
        source: 'manual',
        ts: 5000,
      });

      state = sessionReducer(state, {
        type: 'fail',
        id: 'ask-limit',
        message: 'Тріал-ліміт вичерпано. Перейдіть на Pro.',
        errorCode: 'TRIAL_LIMIT_REACHED',
        upgradeRequired: true,
      });

      const current = viewedAnswer(state);
      expect(current?.status).toBe('error');
      expect(current?.errorCode).toBe('TRIAL_LIMIT_REACHED');
      expect(current?.upgradeRequired).toBe(true);
    });

    it('caps total answers at MAX_ANSWERS without breaking latestAnswer selector', () => {
      let state = initialSession;
      for (let i = 0; i < MAX_ANSWERS + 12; i++) {
        state = sessionReducer(state, {
          type: 'question',
          id: `q-${i}`,
          text: `Question ${i}`,
          ts: 1000 + i * 3000,
        });
      }
      expect(state.answers).toHaveLength(MAX_ANSWERS);
      expect(latestAnswer(state)?.id).toBe(`q-${MAX_ANSWERS + 11}`);
    });
  });

  describe('3. HUD AnswerView & EyelineAnswer Upgrade CTA Rendering', () => {
    it('renders Upgrade to Pro CTA when answer fails with TRIAL_LIMIT_REACHED or TIER_REQUIRED', () => {
      const trialAnswer: AnswerEntry = {
        id: 'ans-trial',
        seq: 1,
        messageId: null,
        question: 'Design rate limiter',
        raw: '',
        status: 'error',
        startedAt: 1000,
        ttftMs: null,
        totalMs: null,
        modifier: null,
        error: 'Тріал-ліміт вичерпано. Оновіться до Pro.',
        errorCode: 'TRIAL_LIMIT_REACHED',
        upgradeRequired: true,
        source: 'manual',
      };

      const splitHtml = renderToString(
        React.createElement(AnswerView, {
          answer: trialAnswer,
          onRetry: () => {},
        })
      );
      expect(splitHtml).toContain('role="alert"');
      expect(splitHtml).toContain('Потрібно оновити план');
      expect(splitHtml).toContain('Оновити до Pro');

      const eyelineHtml = renderToString(
        React.createElement(EyelineAnswer, {
          answer: { ...trialAnswer, errorCode: 'TIER_REQUIRED' },
        })
      );
      expect(eyelineHtml).toContain('role="alert"');
      expect(eyelineHtml).toContain('Оновити до Pro');
    });

    it('does not show Upgrade CTA for ordinary non-billing transport errors', () => {
      const genericErrAnswer: AnswerEntry = {
        id: 'ans-net',
        seq: 2,
        messageId: null,
        question: 'Explain B-Trees',
        raw: '',
        status: 'error',
        startedAt: 2000,
        ttftMs: null,
        totalMs: null,
        modifier: null,
        error: 'Тимчасова помилка мережі (503)',
        errorCode: '503',
        upgradeRequired: false,
        source: 'manual',
      };

      const html = renderToString(
        React.createElement(AnswerView, {
          answer: genericErrAnswer,
          onRetry: () => {},
        })
      );
      expect(html).toContain('Не вдалося отримати відповідь');
      expect(html).not.toContain('Оновити до Pro');
      expect(html).toContain('Ще раз');
    });
  });

  describe('4. DualStreamClient Never Falls Back on HTTP 401/403 Paywall Blocks', () => {
    it('throws DesktopApiAuthError on HTTP 403 TRIAL_LIMIT_REACHED and skips heuristic fallback', async () => {
      const client = new DualStreamClient('https://ghostboard.ai');
      const originalFetch = globalThis.fetch;
      const onError = vi.fn();
      const onComplete = vi.fn();

      globalThis.fetch = vi.fn(async () => {
        return new Response(
          JSON.stringify({
            code: 'TRIAL_LIMIT_REACHED',
            error: 'Free trial quota reached. Upgrade to Pro.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }) as unknown as typeof fetch;

      try {
        await expect(
          client.requestStream(
            { question: 'Explain consistent hashing' },
            { onError, onComplete }
          )
        ).rejects.toThrow(DesktopApiAuthError);
        expect(onError).toHaveBeenCalledTimes(1);
        expect(onComplete).not.toHaveBeenCalled();
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
