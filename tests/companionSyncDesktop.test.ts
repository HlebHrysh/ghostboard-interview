import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createCompanionSyncController } from '../src/hooks/useCompanionSync';
import { interviewSyncStore, type SyncQAItem } from '../src/lib/interviewSyncStore';
import {
  initialSession,
  sessionReducer,
  isViewingHistory,
  viewedAnswer,
  queuedAnswersCount,
} from '../desktop/src/lib/session';

describe('Companion Sync Controller, Sync Store & Desktop History Paging', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    interviewSyncStore.clear('test-sync-user');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. createCompanionSyncController Lifecycle & Polling Guard', () => {
    it('hydrates once on start, stops fallback polling when SSE opens, and resumes only on SSE error', async () => {
      vi.useFakeTimers();
      const capturedSse: { current?: { onOpen: () => void; onError: () => void } } = {};
      const disposeSse = vi.fn();
      const fetchSync = vi.fn(async () => {});
      let hidden = false;

      const controller = createCompanionSyncController({
        fetchSync,
        connectSse: async (cb) => {
          capturedSse.current = cb;
          return disposeSse;
        },
        isDocumentHidden: () => hidden,
        fallbackPollIntervalMs: 500,
        sseConnectGraceMs: 400,
      });

      controller.start();
      await Promise.resolve();
      expect(fetchSync).toHaveBeenCalledTimes(1);

      capturedSse.current?.onOpen();
      expect(controller.isSseConnected()).toBe(true);
      expect(controller.isFallbackPollingActive()).toBe(false);

      await vi.advanceTimersByTimeAsync(2000);
      expect(fetchSync).toHaveBeenCalledTimes(1);

      capturedSse.current?.onError();
      expect(controller.isSseConnected()).toBe(false);
      expect(controller.isFallbackPollingActive()).toBe(true);

      await vi.advanceTimersByTimeAsync(1100);
      expect(fetchSync.mock.calls.length).toBeGreaterThanOrEqual(3);

      const callsBeforeHidden = fetchSync.mock.calls.length;
      hidden = true;
      await vi.advanceTimersByTimeAsync(1500);
      expect(fetchSync.mock.calls.length).toBe(callsBeforeHidden);

      hidden = false;
      controller.onVisibilityChange(true);
      await Promise.resolve();
      expect(fetchSync.mock.calls.length).toBe(callsBeforeHidden + 1);

      controller.dispose();
      expect(disposeSse).toHaveBeenCalledTimes(1);
      expect(controller.isFallbackPollingActive()).toBe(false);
    });
  });

  describe('2. interviewSyncStore Multi-Device State Transitions', () => {
    it('persists Q&A cards, freeze/panic flags and STT health cleanly', () => {
      const qa: SyncQAItem = {
        id: 'qa_sync_1',
        question: 'What is MVCC in PostgreSQL?',
        startHook: 'PostgreSQL uses multi-version concurrency control so readers never block writers.',
        quickAnswer: 'Snapshot isolation via xmin/xmax tuple headers.',
        hints: ['Readers see consistent snapshot', 'VACUUM reclaims dead tuples'],
        tag: '#Database',
        timestamp: 1700000000000,
      };

      interviewSyncStore.addOrUpdateQA(qa, 'qa_sync_1', 'test-sync-user');
      interviewSyncStore.setFrozen(true, 'test-sync-user');
      interviewSyncStore.setPanic(false, 'test-sync-user');
      interviewSyncStore.setSttStatus('connected', 'test-sync-user');
      interviewSyncStore.registerDevice('phone', true, 'test-sync-user');

      const state = interviewSyncStore.getState('test-sync-user');
      expect(state.qas).toHaveLength(1);
      expect(state.activeId).toBe('qa_sync_1');
      expect(state.isFrozen).toBe(true);
      expect(state.isPanic).toBe(false);
      expect(state.sttStatus).toBe('connected');
      expect(state.connectedDevices?.phone).toBe(true);
    });
  });

  describe('3. Desktop Session Paused/History Pinning & Queued Counter', () => {
    it('pins older answers on select/togglePause and counts incoming queued answers accurately', () => {
      let state = initialSession;

      state = sessionReducer(state, {
        type: 'question',
        id: 'q-1',
        text: 'Explain HTTP/3 QUIC',
        ts: 1000,
      });
      state = sessionReducer(state, {
        type: 'done',
        id: 'q-1',
        full: 'QUIC runs over UDP with 0-RTT handshake.',
        ts: 1500,
      });

      state = sessionReducer(state, {
        type: 'question',
        id: 'q-2',
        text: 'Compare gRPC and REST',
        ts: 5000,
      });
      state = sessionReducer(state, {
        type: 'done',
        id: 'q-2',
        full: 'gRPC uses HTTP/2 multiplexing and Protobuf binary framing.',
        ts: 5500,
      });

      expect(isViewingHistory(state)).toBe(false);
      expect(queuedAnswersCount(state)).toBe(0);

      state = sessionReducer(state, { type: 'select', answerId: 'q-1' });
      expect(isViewingHistory(state)).toBe(true);
      expect(viewedAnswer(state)?.id).toBe('q-1');
      expect(queuedAnswersCount(state)).toBe(1);

      state = sessionReducer(state, {
        type: 'setLineExplanation',
        answerId: 'q-1',
        lineKey: '1:return',
        entry: { status: 'done', text: 'Early exit avoids nested branching.' },
      });
      expect(viewedAnswer(state)?.lineExplanations?.['1:return']?.text).toContain('Early exit');

      state = sessionReducer(state, { type: 'togglePause' });
      expect(state.paused).toBe(true);

      state = sessionReducer(state, { type: 'select', answerId: null });
      expect(state.paused).toBe(false);
      expect(isViewingHistory(state)).toBe(false);
      expect(viewedAnswer(state)?.id).toBe('q-2');
    });
  });
});
