import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  applyLevelEvent,
  getAudioLevels,
  subscribeHudEvents,
  injectHudEvent,
  type AudioLevels,
} from '../desktop/src/lib/hudBus';
import {
  LISTEN_MODE_META,
  LISTEN_MODE_ORDER,
} from '../desktop/src/lib/audioSession';
import {
  initialSession,
  sessionReducer,
  MAX_MESSAGES,
  type ChatMessage,
  type AnswerEntry,
} from '../desktop/src/lib/session';
import {
  DeepgramLiveClient,
  MAX_KEYTERMS,
  MAX_KEYTERM_TOKENS,
  buildDynamicKeyterms,
  buildDeepgramWebSocketUrl,
  getDeepgramFallbackUrl,
} from '../src/lib/deepgramLive';
import type { HudEvent } from '../desktop/src/types/hud';

describe('Adversarial Audio Bus, Session Isolation & Deepgram Resilience', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. Audio Level Normalization & NaN/Overflow Clamping (hudBus)', () => {
    it('clamps out-of-range, negative, NaN and Infinity audio levels into [0, 1]', () => {
      const target: AudioLevels = { interviewer: 0.4, candidate: 0.2, at: 0 };

      const overflowEv: HudEvent = {
        type: 'audioLevel',
        payload: { interlocutor: 250, candidate: -35 },
      };
      expect(applyLevelEvent(target, overflowEv, 1000)).toBe(true);
      expect(target.interviewer).toBe(1);
      expect(target.candidate).toBe(0);
      expect(target.at).toBe(1000);

      const nanEv: HudEvent = {
        type: 'audioLevel',
        payload: { interlocutor: Number.NaN, candidate: Number.POSITIVE_INFINITY },
      };
      expect(applyLevelEvent(target, nanEv, 2000)).toBe(true);
      expect(target.interviewer).toBe(0);
      expect(target.candidate).toBe(0);
    });

    it('normalizes 0..100 percentage payloads and source-tagged levels independently', () => {
      const target: AudioLevels = { interviewer: 0, candidate: 0, at: 0 };

      applyLevelEvent(
        target,
        { type: 'audioLevel', payload: { source: 'loopback', level: 65 } },
        10
      );
      expect(target.interviewer).toBeCloseTo(0.65, 5);

      applyLevelEvent(
        target,
        { type: 'audioLevel', payload: { source: 'microphone', level: 42 } },
        20
      );
      expect(target.candidate).toBeCloseTo(0.42, 5);
    });

    it('updates live audio snapshot and supports clean listener unsubscribe', () => {
      const received: HudEvent[] = [];
      const off = subscribeHudEvents((ev) => received.push(ev));

      injectHudEvent({
        type: 'audioLevel',
        payload: { interlocutor: 0.72, candidate: 0.15 },
      });
      expect(received).toHaveLength(1);
      expect(getAudioLevels().interviewer).toBeCloseTo(0.72, 5);

      off();
      injectHudEvent({
        type: 'audioLevel',
        payload: { interlocutor: 0.1 },
      });
      expect(received).toHaveLength(1);
    });
  });

  describe('2. Listen Mode Contract & Strict Speaker Isolation', () => {
    it('maintains strict 1:1 mapping for all listen isolation modes', () => {
      expect(LISTEN_MODE_ORDER).toEqual(['interviewer', 'dual', 'mic']);
      expect(LISTEN_MODE_META.interviewer.source).toBe('loopback');
      expect(LISTEN_MODE_META.interviewer.native).toBe('interviewer_only');
      expect(LISTEN_MODE_META.dual.source).toBe('dual');
      expect(LISTEN_MODE_META.dual.native).toBe('both');
      expect(LISTEN_MODE_META.mic.source).toBe('mic');
      expect(LISTEN_MODE_META.mic.native).toBe('mic_only');
    });

    it('isolates candidate utterances from interlocutor question linking and bounds message history', () => {
      let state = initialSession;

      state = sessionReducer(state, {
        type: 'transcript',
        speaker: '   ' as unknown as 'interviewer',
        text: '   ',
        isFinal: true,
        ts: 1000,
      });
      expect(state.messages).toHaveLength(0);

      state = sessionReducer(state, {
        type: 'transcript',
        speaker: 'candidate',
        text: 'I implemented distributed locking in Redis',
        isFinal: true,
        ts: 2000,
      });

      state = sessionReducer(state, {
        type: 'question',
        id: 'q-1',
        text: 'How do you handle lock expiration and fencing tokens?',
        ts: 2500,
      });

      const candidateMsg = state.messages.find((m: ChatMessage) => m.speaker === 'candidate');
      const interviewerMsg = state.messages.find((m: ChatMessage) => m.speaker === 'interviewer');
      const linkedAnswer = state.answers.find((a: AnswerEntry) => a.id === 'q-1');

      expect(candidateMsg?.answerId).toBeNull();
      expect(interviewerMsg?.answerId).toBe('q-1');
      expect(linkedAnswer?.messageId).toBe(interviewerMsg?.id);

      for (let i = 0; i < MAX_MESSAGES + 15; i++) {
        state = sessionReducer(state, {
          type: 'transcript',
          speaker: 'interviewer',
          text: `Follow-up question #${i}`,
          isFinal: true,
          ts: 10_000 + i * 5_000,
        });
      }
      expect(state.messages.length).toBeLessThanOrEqual(MAX_MESSAGES);
    });
  });

  describe('3. Deepgram Keyterm Guardrails & Bounded Reconnect Cap', () => {
    it('enforces MAX_KEYTERMS and MAX_KEYTERM_TOKENS bounds for Nova-3 URL generation', () => {
      const bloatedCv = Array.from({ length: 60 }, (_, idx) => `CustomFrameworkTechnology_${idx}`).join(', ');
      const terms = buildDynamicKeyterms(bloatedCv);

      expect(terms.length).toBeLessThanOrEqual(MAX_KEYTERMS);
      const tokenTotal = terms.reduce(
        (acc, t) => acc + t.split(/[\s_\-./\\]+/).filter(Boolean).length,
        0
      );
      expect(tokenTotal).toBeLessThanOrEqual(MAX_KEYTERM_TOKENS);

      const wsUrl = buildDeepgramWebSocketUrl('nova-3', 'multi', 16000, bloatedCv);
      expect(wsUrl).toContain('sample_rate=16000');
      expect(wsUrl).toContain('encoding=linear16');

      const fallback1 = getDeepgramFallbackUrl(wsUrl);
      expect(fallback1).toContain('model=nova-2');
      const fallback2 = getDeepgramFallbackUrl(fallback1);
      expect(fallback2).not.toContain('keyterm=');
      expect(fallback2).not.toContain('keywords=');
    });

    it('exposes MAX_RECONNECT_ATTEMPTS = 8 and stops reconnect loop once limit is reached', async () => {
      expect(DeepgramLiveClient.MAX_RECONNECT_ATTEMPTS).toBe(8);

      vi.useFakeTimers();
      const origWebSocket = globalThis.WebSocket;
      const statuses: string[] = [];
      const states: string[] = [];
      const errors: Error[] = [];
      let socketCreations = 0;

      class FailingMockWebSocket {
        static OPEN = 1;
        static CONNECTING = 0;
        static CLOSING = 2;
        static CLOSED = 3;
        readyState = 0;
        bufferedAmount = 0;
        onopen: (() => void) | null = null;
        onmessage: ((ev: MessageEvent) => void) | null = null;
        onerror: ((ev: Event) => void) | null = null;
        onclose: ((ev: CloseEvent) => void) | null = null;
        constructor() {
          socketCreations++;
          setTimeout(() => {
            this.readyState = 3;
            this.onclose?.({ code: 1006, reason: 'abnormal close' } as CloseEvent);
          }, 5);
        }
        send(): void {}
        close(): void {
          this.readyState = 3;
        }
      }

      globalThis.WebSocket = FailingMockWebSocket as unknown as typeof WebSocket;

      try {
        const client = new DeepgramLiveClient();
        await client.connect({
          apiKey: 'dg_test_key',
          maxReconnectAttempts: 2,
          onStatusChange: (s) => statuses.push(s),
          onStateChange: (s) => states.push(s),
          onError: (e) => {
            if (e instanceof Error) errors.push(e);
          },
        });

        await vi.advanceTimersByTimeAsync(20_000);

        expect(socketCreations).toBe(3); // 1 initial + 2 retries, never runaway loop
        expect(statuses).toContain('closed');
        expect(states).toContain('disconnected');
        expect(errors.some((e) => e.message.includes('Max Deepgram reconnect attempts reached'))).toBe(true);
        client.stop();
      } finally {
        globalThis.WebSocket = origWebSocket;
      }
    });
  });
});
