import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { isCopilotPerformanceRoute } from '../src/components/ui/GhostFx';
import {
  isIgnoreControlResponse,
  stripControlTagsAndPartialDelimiters,
  parseCopilotStreamChunk,
  createStreamUiBatcher,
} from '../src/hooks/useCopilotAI';
import {
  createTranscriptSyncDispatcher,
  INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS,
} from '../src/hooks/useAudioCapture';
import { createCompanionSyncController } from '../src/hooks/useCompanionSync';
import { TabAudioCapture, resolveMicRoutingPlan } from '../src/lib/tabAudioCapture';
import { CopilotPayloadSchema } from '../src/app/api/ai/interview-copilot/route';
import { shouldIgnoreCompanionQA } from '../src/app/companion/[sessionId]/page';

describe('Sprint 2 Stream C — Web Copilot, Companion Sync, Audio Routing & Extension', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('1. RootLayout Performance & Copilot FX Gating', () => {
    it('removes unconditional cookies() and getServerDeveloperUser() calls from RootLayout', () => {
      const layoutSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/app/layout.tsx'),
        'utf8'
      );
      expect(layoutSrc).not.toMatch(/\bcookies\s*\(/);
      expect(layoutSrc).not.toContain('getServerDeveloperUser');
      expect(layoutSrc).toContain('<DeveloperDockLoader');
      expect(layoutSrc).toMatch(/export default function RootLayout\s*\(/);
    });

    it('detects active copilot routes for skipping heavy BlackHoleCanvas / GhostFx loops', () => {
      expect(isCopilotPerformanceRoute('/interview')).toBe(true);
      expect(isCopilotPerformanceRoute('/interview/dual-stream')).toBe(true);
      expect(isCopilotPerformanceRoute('/companion')).toBe(true);
      expect(isCopilotPerformanceRoute('/companion/abc123')).toBe(true);

      expect(isCopilotPerformanceRoute('/')).toBe(false);
      expect(isCopilotPerformanceRoute('/pricing')).toBe(false);
      expect(isCopilotPerformanceRoute('/cabinet')).toBe(false);
      expect(isCopilotPerformanceRoute('/guide')).toBe(false);
      expect(isCopilotPerformanceRoute('/auth/login')).toBe(false);
      expect(isCopilotPerformanceRoute(null)).toBe(false);
    });

    it('gates global CommandPalette and FloatingThemeToggle off active copilot routes', () => {
      const paletteSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/components/singularity/CommandPalette.tsx'),
        'utf8'
      );
      const themeToggleSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/components/singularity/FloatingThemeToggle.tsx'),
        'utf8'
      );
      expect(paletteSrc).toContain('isCopilotPerformanceRoute');
      expect(paletteSrc).toMatch(/if\s*\(\s*skipOnCopilot\s*\)/);
      expect(themeToggleSrc).toContain('isCopilotPerformanceRoute');
    });
  });

  describe('2. Copilot Stream Tag Suppression, <<<IGNORE>>> Handling & UI Batching', () => {
    it('suppresses partial/unclosed control tags so raw <<<META or <<<PHASE never flash on screen', () => {
      const partials = [
        '<',
        '<<',
        '<<<',
        '<<<META: Data/ML | Lead/Staff | EN',
        '<<<META: Backend | Senior | EN>>>\n<<<PHASE_1:HO',
        '<<<META: Backend | Senior | EN>>>\n<<<PHASE_1:HOOK>>>',
        '<<<IG',
        '<<<IGNORE',
      ];

      for (const raw of partials) {
        const parsed = parseCopilotStreamChunk(raw, false);
        expect(parsed.ignored).toBe(false);
        expect(parsed.hasVisibleContent).toBe(false);
        expect(parsed.hook).toBe('');
        expect(parsed.pillars).toEqual([]);
        expect(parsed.deepDive).toBe('');
      }
    });

    it('parses complete phased output cleanly, strips partial trailing tags, and preserves code/math <', () => {
      const midStream = [
        '<<<META: Backend | Senior | EN>>>',
        '<<<PHASE_1:HOOK>>>',
        'Optimistic locking checks a version column on commit.',
        '<<<PHASE_2:PILLARS>>>',
        '- **Zero Lock Hold**: Reads stay non-blocking while x < 10 retries succeed.',
        '<<<PHASE_3:DEEP_DIVE>>>',
        '```cpp',
        'vector<int> ids = {1, 2, 3};',
        'if (ids.size() < 10) return;',
        '```',
        '<<<PHASE_4:TR',
      ].join('\n');

      const parsed = parseCopilotStreamChunk(midStream, false);
      expect(parsed.ignored).toBe(false);
      expect(parsed.hasVisibleContent).toBe(true);
      expect(parsed.meta?.domain).toBe('Backend');
      expect(parsed.meta?.level).toBe('Senior');
      expect(parsed.hook).toBe('Optimistic locking checks a version column on commit.');
      expect(parsed.pillars).toHaveLength(1);
      expect(parsed.pillars[0]).toContain('x < 10');
      expect(parsed.deepDive).toContain('vector<int>');
      expect(parsed.deepDive).toContain('ids.size() < 10');
      expect(parsed.deepDive).not.toContain('<<<PHASE_4');

      expect(stripControlTagsAndPartialDelimiters('if (x < 10) a << 2\n<<<END')).toBe(
        'if (x < 10) a << 2'
      );
    });

    it('detects <<<IGNORE>>> control responses cleanly without surfacing ignore markers', () => {
      expect(isIgnoreControlResponse('<<<IGNORE>>>')).toBe(true);
      expect(isIgnoreControlResponse('  <<< IGNORE >>>  ')).toBe(true);
      expect(isIgnoreControlResponse('<<<META: Backend | Senior | EN>>>\n<<<IGNORE>>>')).toBe(true);
      expect(isIgnoreControlResponse('<<<IGNORE', false)).toBe(false);
      expect(isIgnoreControlResponse('<<<IGNORE', true)).toBe(true);

      const parsed = parseCopilotStreamChunk('<<<META: Backend | Senior | EN>>>\n<<<IGNORE>>>', true);
      expect(parsed.ignored).toBe(true);
      expect(parsed.hasVisibleContent).toBe(false);
      expect(parsed.hook).toBe('');

      // Companion QA ignore & empty/tag-only payload guard
      expect(shouldIgnoreCompanionQA({ quickAnswer: '<<<IGNORE>>>' })).toBe(true);
      expect(shouldIgnoreCompanionQA({ startHook: '<<<IGNORE>>>', quickAnswer: '' })).toBe(true);
      expect(shouldIgnoreCompanionQA({ answer: '<<<META: Backend | Senior | EN>>>\n<<<IGNORE>>>' })).toBe(true);
      expect(
        shouldIgnoreCompanionQA({
          startHook: '<<<META: Backend | Senior | EN>>>\n<<<PHASE_1:HOOK>>>',
          quickAnswer: '',
          hints: [],
        })
      ).toBe(true);
      expect(
        shouldIgnoreCompanionQA({
          id: 'qa_1',
          question: 'What is Raft?',
          startHook: 'Raft elects a leader via randomized election timeouts.',
          quickAnswer: 'Raft elects a leader via randomized election timeouts.',
          hints: ['Term numbers enforce monotonic epochs'],
        })
      ).toBe(false);
    });

    it('batches high-frequency SSE token updates via createStreamUiBatcher while keeping first token immediate', () => {
      vi.useFakeTimers();
      vi.setSystemTime(1000);

      const flushSpy = vi.fn();
      const batcher = createStreamUiBatcher(flushSpy, 50);

      // First visible token flushes immediately (0ms TTFT)
      batcher.schedule(true);
      expect(flushSpy).toHaveBeenCalledTimes(1);

      // Burst of 10 tokens inside 50ms window coalesces into 1 scheduled commit
      for (let i = 0; i < 10; i++) {
        vi.advanceTimersByTime(3);
        batcher.schedule(false);
      }
      expect(flushSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(25);
      expect(flushSpy).toHaveBeenCalledTimes(2);

      // flushNow drains dirty pending state immediately
      batcher.schedule(false);
      batcher.flushNow();
      expect(flushSpy).toHaveBeenCalledTimes(3);

      // cancel prevents any queued flush from firing
      batcher.schedule(false);
      batcher.cancel();
      vi.advanceTimersByTime(100);
      expect(flushSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe('3. Interim Transcript Sync Debouncing (useAudioCapture)', () => {
    it('coalesces rapid interim transcripts, deduplicates identical text, and flushes immediately on final', () => {
      vi.useFakeTimers();
      const sendSpy = vi.fn();
      const dispatcher = createTranscriptSyncDispatcher(
        sendSpy,
        INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS
      );

      // Rapid interim burst
      dispatcher.push('How', false, false);
      vi.advanceTimersByTime(100);
      dispatcher.push('How does', false, false);
      vi.advanceTimersByTime(100);
      dispatcher.push('How does Postgres MVCC', false, false);
      expect(sendSpy).not.toHaveBeenCalled();

      // Debounce fires once with the latest interim phrase
      vi.advanceTimersByTime(INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS);
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy).toHaveBeenLastCalledWith('How does Postgres MVCC');

      // Identical consecutive interim does not re-send
      dispatcher.push('How does Postgres MVCC', false, false);
      vi.advanceTimersByTime(INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS);
      expect(sendSpy).toHaveBeenCalledTimes(1);

      // Final transcript cancels any pending interim timer and sends immediately
      dispatcher.push('How does Postgres MVCC work', false, false);
      dispatcher.push('How does Postgres MVCC work in practice?', true, true);
      expect(sendSpy).toHaveBeenCalledTimes(2);
      expect(sendSpy).toHaveBeenLastCalledWith('How does Postgres MVCC work in practice?');

      vi.advanceTimersByTime(INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS);
      expect(sendSpy).toHaveBeenCalledTimes(2);

      // cancel prevents pending interim flush; reset clears deduplication state
      dispatcher.push('Next question', false, false);
      dispatcher.cancel();
      vi.advanceTimersByTime(INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS);
      expect(sendSpy).toHaveBeenCalledTimes(2);

      dispatcher.reset();
      dispatcher.push('How does Postgres MVCC work in practice?', true, true);
      expect(sendSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe('4. Companion SSE Polling Suppression (useCompanionSync)', () => {
    it('suppresses fallback polling while SSE is connected and resumes only when disconnected & visible', async () => {
      vi.useFakeTimers();
      let hidden = false;
      const fetchSync = vi.fn().mockResolvedValue(undefined);
      let sseCallbacks: { onOpen: () => void; onError: () => void } | null = null;
      const closeSpy = vi.fn();

      const controller = createCompanionSyncController({
        fetchSync,
        connectSse: async (cbs) => {
          sseCallbacks = cbs;
          return closeSpy;
        },
        isDocumentHidden: () => hidden,
        fallbackPollIntervalMs: 1000,
        sseConnectGraceMs: 1500,
      });

      controller.start();
      await Promise.resolve();
      expect(fetchSync).toHaveBeenCalledTimes(1); // 1 initial hydration call

      // SSE opens before grace period expires -> ZERO polling
      sseCallbacks!.onOpen();
      expect(controller.isSseConnected()).toBe(true);
      expect(controller.isFallbackPollingActive()).toBe(false);

      await vi.advanceTimersByTimeAsync(10000);
      expect(fetchSync).toHaveBeenCalledTimes(1);

      // SSE drops -> fallback polling starts
      sseCallbacks!.onError();
      expect(controller.isSseConnected()).toBe(false);
      expect(controller.isFallbackPollingActive()).toBe(true);

      await vi.advanceTimersByTimeAsync(2100);
      expect(fetchSync).toHaveBeenCalledTimes(3);

      // Hidden tab pauses polling
      hidden = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(fetchSync).toHaveBeenCalledTimes(3);

      // Returning visible triggers immediate catch-up poll when SSE is still down
      hidden = false;
      controller.onVisibilityChange(true);
      await Promise.resolve();
      expect(fetchSync).toHaveBeenCalledTimes(4);

      // SSE reconnects -> polling stops immediately again
      sseCallbacks!.onOpen();
      expect(controller.isFallbackPollingActive()).toBe(false);
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetchSync).toHaveBeenCalledTimes(4);

      controller.dispose();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Fallback Microphone Isolation & Routing (tabAudioCapture)', () => {
    it('never routes fallback mic to interviewerGainNode when tab audio is unavailable', () => {
      expect(resolveMicRoutingPlan('tab', false, true)).toEqual({
        routeMicToInterviewer: false,
        startInterviewerStt: false,
        startCandidateStt: true,
      });
      expect(resolveMicRoutingPlan('tab', true, true)).toEqual({
        routeMicToInterviewer: false,
        startInterviewerStt: true,
        startCandidateStt: true,
      });
      expect(resolveMicRoutingPlan('mic', false, true)).toEqual({
        routeMicToInterviewer: true,
        startInterviewerStt: true,
        startCandidateStt: false,
      });
    });

    it('keeps micSourceNode isolated from interviewerGainNode when getDisplayMedia is rejected in tab mode', async () => {
      const createdGains: Array<{ label: string; gain: { value: number }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; connections: Set<unknown> }> = [];
      const createdSources: Array<{ stream: unknown; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; connections: Set<unknown> }> = [];

      const makeConnectable = () => {
        const connections = new Set<unknown>();
        return {
          connections,
          connect: vi.fn((dest: unknown) => {
            connections.add(dest);
          }),
          disconnect: vi.fn(),
        };
      };

      class MockAudioContext {
        state: AudioContextState = 'running';
        destination = { kind: 'destination' };
        resume = vi.fn().mockResolvedValue(undefined);
        close = vi.fn().mockResolvedValue(undefined);
        createMediaStreamDestination = vi.fn(() => ({
          ...makeConnectable(),
          stream: { getAudioTracks: () => [], getVideoTracks: () => [], getTracks: () => [] },
        }));
        createAnalyser = vi.fn(() => ({
          ...makeConnectable(),
          fftSize: 64,
          getFloatTimeDomainData: vi.fn(),
        }));
        createGain = vi.fn(() => {
          const node = {
            ...makeConnectable(),
            label: `gain_${createdGains.length}`,
            gain: { value: 1 },
          };
          createdGains.push(node);
          return node;
        });
        createMediaStreamSource = vi.fn((stream: unknown) => {
          const src = { ...makeConnectable(), stream };
          createdSources.push(src);
          return src;
        });
      }

      const micTrack = { stop: vi.fn(), enabled: true, onended: null as null | (() => void) };
      const mockMicStream = {
        getAudioTracks: () => [micTrack],
        getVideoTracks: () => [],
        getTracks: () => [micTrack],
      };

      vi.stubGlobal('window', {
        AudioContext: MockAudioContext,
        dispatchEvent: vi.fn(),
      });
      vi.stubGlobal('CustomEvent', class MockCustomEvent {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      });
      vi.stubGlobal('navigator', {
        mediaDevices: {
          getDisplayMedia: vi.fn().mockRejectedValue(
            Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
          ),
          getUserMedia: vi.fn().mockResolvedValue(mockMicStream),
        },
      });

      const capture = new TabAudioCapture();
      try {
        const result = await capture.startCapture({
          source: 'tab',
          includeMic: true,
        });

        expect(result.hasTabAudio).toBe(false);
        expect(result.isMicIncluded).toBe(true);
        // Gain order in startCapture: [0]=interviewerGainNode, [1]=candidateGainNode
        const interviewerGainNode = createdGains[0];
        const candidateGainNode = createdGains[1];
        expect(createdSources).toHaveLength(1);
        const micSourceNode = createdSources[0];
        expect(micSourceNode.connections.has(candidateGainNode)).toBe(true);
        expect(micSourceNode.connections.has(interviewerGainNode)).toBe(false);
      } finally {
        capture.stopCapture();
      }
    });
  });

  describe('6. Browser Extension Compatibility (interview-copilot schema & clamping)', () => {
    const backgroundPath = path.join(process.cwd(), 'extension/background.js');
    const contentPath = path.join(process.cwd(), 'extension/content.js');

    beforeEach(() => {
      vi.resetModules();
    });

    it('clamps oversized prompts and uses sessionMode: "interview" matching CopilotPayloadSchema', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const bg = require(backgroundPath);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const content = require(contentPath);

      const hugePrompt = 'Design a distributed cache. '.repeat(500);
      expect(hugePrompt.length).toBeGreaterThan(3000);

      const contentClamped = content.clampCopilotQuestion(hugePrompt);
      expect(contentClamped.length).toBeLessThanOrEqual(3000);
      expect(contentClamped).toContain('...[truncated]');

      const requestPayload = bg.buildCopilotRequestPayload(
        {
          title: 'Distributed Cache',
          question: hugePrompt,
          sessionMode: 'coding', // legacy invalid mode must normalize to 'interview'
        },
        'en'
      );

      expect(requestPayload.sessionMode).toBe('interview');
      expect(requestPayload.question.length).toBeLessThanOrEqual(3000);
      expect(CopilotPayloadSchema.safeParse(requestPayload).success).toBe(true);
    });

    it('deliverProblem posts schema-valid payload with sessionMode: "interview" to /api/ai/interview-copilot', async () => {
      const fetchCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
      vi.stubGlobal('chrome', {
        storage: {
          sync: {
            get: vi.fn().mockResolvedValue({
              apiUrl: 'http://localhost:3001',
              outputLanguage: 'en',
              authToken: '',
            }),
          },
          local: {
            set: vi.fn(),
          },
        },
      });
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string, init?: { body?: string }) => {
          fetchCalls.push({
            url,
            body: init?.body ? JSON.parse(init.body) : {},
          });
          return {
            ok: true,
            status: 200,
            json: async () => ({
              quickAnswer: 'Use a doubly linked list and hash map.',
              startHook: 'We achieve O(1) get and put.',
              hints: ['Hash map for lookup', 'Doubly linked list for eviction'],
            }),
          };
        })
      );

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { deliverProblem } = require(backgroundPath);
      const hugeQuestion = 'A'.repeat(10000);

      const result = await deliverProblem({
        platform: 'LeetCode',
        title: '146. LRU Cache',
        question: hugeQuestion,
        tag: '#LeetCode [Medium]',
      });

      expect(result.success).toBe(true);
      const copilotCall = fetchCalls.find((c) => c.url.endsWith('/api/ai/interview-copilot'));
      expect(copilotCall).toBeDefined();
      expect(copilotCall!.body.sessionMode).toBe('interview');
      expect(String(copilotCall!.body.question).length).toBeLessThanOrEqual(3000);
      expect(CopilotPayloadSchema.safeParse(copilotCall!.body).success).toBe(true);
    });
  });

  describe('7. Dead Code Hygiene', () => {
    it('confirms unused FeatureGate component has been removed', () => {
      expect(
        fs.existsSync(path.join(process.cwd(), 'src/components/ui/FeatureGate.tsx'))
      ).toBe(false);
    });
  });
});
