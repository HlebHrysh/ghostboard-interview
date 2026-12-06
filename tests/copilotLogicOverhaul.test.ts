import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabAudioCapture } from '../src/lib/tabAudioCapture';
import { InterviewerTurnAccumulator } from '../src/lib/interviewerTurnAccumulator';
import {
  initialSession,
  isViewingHistory,
  queuedAnswersCount,
  sessionReducer,
  viewedAnswer,
  type SessionState,
} from '../desktop/src/lib/session';

function createMockWebAudioEnv() {
  const createdGains: Array<{
    label: string;
    gain: { value: number };
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    connections: Set<unknown>;
  }> = [];
  const createdSources: Array<{
    stream: unknown;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    connections: Set<unknown>;
  }> = [];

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

  return { createdGains, createdSources, MockAudioContext };
}

describe('Pillar 1: TabAudioCapture interviewer-only default & live mic isolation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts in interviewer-only tab mode without opening mic, then toggles mic strictly onto candidateGainNode', async () => {
    const { createdGains, createdSources, MockAudioContext } = createMockWebAudioEnv();

    const tabAudioTrack = { stop: vi.fn(), enabled: true, readyState: 'live', onended: null as null | (() => void) };
    const tabVideoTrack = { label: 'Google Meet', stop: vi.fn(), readyState: 'live', onended: null as null | (() => void) };
    const mockTabStream = {
      getAudioTracks: () => [tabAudioTrack],
      getVideoTracks: () => [tabVideoTrack],
      getTracks: () => [tabAudioTrack, tabVideoTrack],
    };

    const micTrack = { stop: vi.fn(), enabled: true, readyState: 'live', onended: null as null | (() => void) };
    const mockMicStream = {
      getAudioTracks: () => [micTrack],
      getVideoTracks: () => [],
      getTracks: () => [micTrack],
    };

    const getUserMedia = vi.fn().mockResolvedValue(mockMicStream);
    const getDisplayMedia = vi.fn().mockResolvedValue(mockTabStream);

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
      mediaDevices: { getDisplayMedia, getUserMedia },
    });

    const capture = new TabAudioCapture();
    try {
      const startRes = await capture.startCapture({ source: 'tab', includeMic: false });
      expect(startRes.hasTabAudio).toBe(true);
      expect(startRes.isMicIncluded).toBe(false);
      expect(getUserMedia).not.toHaveBeenCalled();

      // [0]=interviewerGainNode, [1]=candidateGainNode
      const interviewerGainNode = createdGains[0];
      const candidateGainNode = createdGains[1];
      expect(createdSources).toHaveLength(1);
      expect(createdSources[0].connections.has(interviewerGainNode)).toBe(true);
      expect(createdSources[0].connections.has(candidateGainNode)).toBe(false);

      // Hot-enable candidate mic while tab capture stays live
      const enabled = await capture.enableMicrophone();
      expect(enabled).toBe(true);
      expect(getUserMedia).toHaveBeenCalledTimes(1);
      expect(createdSources).toHaveLength(2);
      const micSrc = createdSources[1];
      expect(micSrc.connections.has(candidateGainNode)).toBe(true);
      expect(micSrc.connections.has(interviewerGainNode)).toBe(false);

      // Simulate mic hardware disconnect in tab mode: interviewer capture MUST remain active
      micTrack.onended?.();
      expect(micTrack.stop).toHaveBeenCalled();
      expect(capture.isActive()).toBe(true);
      expect(tabAudioTrack.stop).not.toHaveBeenCalled();
    } finally {
      capture.stopCapture();
    }
  });
});

describe('Pillar 2: Zero-teleport Desktop session navigation & history pinning', () => {
  it('keeps user pinned on historical answer when new auto-questions stream in and updates queued count', () => {
    let state: SessionState = initialSession;
    state = sessionReducer(state, {
      type: 'transcript',
      speaker: 'interviewer',
      text: 'How does PostgreSQL MVCC work?',
      isFinal: true,
      ts: 1000,
    });
    state = sessionReducer(state, { type: 'question', id: 'q-1', text: 'How does PostgreSQL MVCC work?', ts: 1100 });
    state = sessionReducer(state, { type: 'chunk', id: 'q-1', token: 'MVCC uses row versions.', ts: 1200 });
    state = sessionReducer(state, { type: 'done', id: 'q-1', ts: 1300 });

    state = sessionReducer(state, {
      type: 'transcript',
      speaker: 'interviewer',
      text: 'Explain Redis eviction policies?',
      isFinal: true,
      ts: 10000,
    });
    state = sessionReducer(state, { type: 'question', id: 'q-2', text: 'Explain Redis eviction policies?', ts: 10100 });
    state = sessionReducer(state, { type: 'done', id: 'q-2', full: 'volatile-lru vs allkeys-lru', ts: 10200 });

    // User clicks q-1 to review historical answer
    state = sessionReducer(state, { type: 'select', answerId: 'q-1' });
    expect(state.viewAnswerId).toBe('q-1');
    expect(isViewingHistory(state)).toBe(true);
    expect(queuedAnswersCount(state)).toBe(1);

    // Incoming auto-question q-3 arrives -> must NOT steal active view away from q-1!
    state = sessionReducer(state, {
      type: 'transcript',
      speaker: 'interviewer',
      text: 'What is Raft consensus?',
      isFinal: true,
      ts: 25000,
    });
    state = sessionReducer(state, { type: 'question', id: 'q-3', text: 'What is Raft consensus?', ts: 25100 });
    state = sessionReducer(state, { type: 'chunk', id: 'q-3', token: 'Leader election', ts: 25200 });
    state = sessionReducer(state, { type: 'done', id: 'q-3', ts: 25300 });

    expect(viewedAnswer(state)?.id).toBe('q-1');
    expect(queuedAnswersCount(state)).toBe(2);

    // Clicking latest answer returns cleanly to live follow mode
    state = sessionReducer(state, { type: 'select', answerId: 'q-3' });
    expect(state.viewAnswerId).toBeNull();
    expect(isViewingHistory(state)).toBe(false);
    expect(queuedAnswersCount(state)).toBe(0);
  });

  it('pins manual ask on an older historical dialogue message and preserves pin across native id rename', () => {
    let state: SessionState = initialSession;
    state = sessionReducer(state, {
      type: 'transcript',
      speaker: 'interviewer',
      text: 'Tell me about B-Tree indexing',
      isFinal: true,
      ts: 1000,
    });
    const oldMsgId = state.messages[0].id;
    state = sessionReducer(state, {
      type: 'transcript',
      speaker: 'interviewer',
      text: 'And what about Event Loop?',
      isFinal: true,
      ts: 8000,
    });

    // User clicks "Запитати ШІ" on older message #0
    state = sessionReducer(state, {
      type: 'ask',
      answerId: 'ask-local-1',
      messageId: oldMsgId,
      text: 'Tell me about B-Tree indexing',
      modifier: null,
      source: 'manual',
      ts: 9000,
    });
    expect(state.viewAnswerId).toBe('ask-local-1');
    const initialSeq = viewedAnswer(state)?.seq;

    // Native stream announces q-direct-9001 and renames ask-local-1 -> viewAnswerId + seq stay rock-solid
    state = sessionReducer(state, {
      type: 'question',
      id: 'q-direct-9001',
      text: 'Tell me about B-Tree indexing',
      ts: 9050,
    });
    expect(state.viewAnswerId).toBe('q-direct-9001');
    expect(viewedAnswer(state)?.seq).toBe(initialSeq);
  });
});

describe('Pillar 3: InterviewerTurnAccumulator full-sentence EoT & declarative suppression', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('never fires mid-sentence on isFinal && !speechFinal and combines full question on completion', () => {
    const fired: Array<{ question: string; msgId?: string }> = [];
    const acc = new InterviewerTurnAccumulator({
      settleWithQuestionMarkMs: 280,
      settleWithoutQuestionMarkMs: 480,
      isFinalFallbackMs: 1150,
      onQuestionReady: (question, msgId) => fired.push({ question, msgId }),
    });

    // Clause 1 committed by Deepgram mid-sentence
    const r1 = acc.ingest('Як працює кешування в PostgreSQL і', true, false, 'm1', 1000);
    expect(r1.status).toBe('accumulating_mid_turn');
    vi.advanceTimersByTime(500);
    expect(fired).toHaveLength(0);

    // Clause 2 finishes sentence cleanly with speechFinal=true
    const r2 = acc.ingest('коли індекс B-Tree деградує?', true, true, 'm2', 1500);
    expect(r2.evaluation?.decision).toBe('TRIGGER_NOW');
    expect(r2.scheduledDelayMs).toBe(280);
    expect(fired).toHaveLength(0); // Still waiting for adaptive settle grace

    vi.advanceTimersByTime(280);
    expect(fired).toHaveLength(1);
    expect(fired[0].question).toBe('Як працює кешування в PostgreSQL і коли індекс B-Tree деградує?');
    expect(fired[0].msgId).toBe('m2');
  });

  it('cancels pending settle timer if speaker resumes talking within settle grace window', () => {
    const fired: string[] = [];
    const acc = new InterviewerTurnAccumulator({
      onQuestionReady: (q) => fired.push(q),
    });

    acc.ingest('Як би ти спроектував rate limiter?', true, true, 'm1', 1000);
    vi.advanceTimersByTime(200);
    expect(fired).toHaveLength(0);

    // Speaker adds trailing constraint -> interim cancels 280ms timer!
    acc.ingest('якщо в нас немає Redis', false, false, undefined, 1200);
    vi.advanceTimersByTime(300);
    expect(fired).toHaveLength(0);

    // Continuation finalizes
    acc.ingest('якщо в нас немає центрального Redis?', true, true, 'm2', 1500);
    vi.advanceTimersByTime(280);
    expect(fired).toHaveLength(1);
    expect(fired[0]).toContain('Як би ти спроектував rate limiter?');
    expect(fired[0]).toContain('немає центрального Redis?');
  });

  it('suppresses declarative remarks & setup premises, then attaches premise when real question completes', () => {
    const fired: string[] = [];
    const onNoise = vi.fn();
    const acc = new InterviewerTurnAccumulator({
      onQuestionReady: (q) => fired.push(q),
      onNoise,
    });

    // Ordinary statements & filler -> zero LLM triggers
    acc.ingest('Окей, зрозуміло, дякую', true, true, 'm0', 500);
    expect(onNoise).toHaveBeenCalledTimes(1);

    acc.ingest('У нас React і TypeScript на фронтенді', true, true, 'm1', 1500);
    acc.ingest('Ми працюємо як одна команда', true, true, 'm2', 2500);
    acc.ingest('Уяви, що у нас 10 мільйонів користувачів.', true, true, 'm3', 3500);
    vi.advanceTimersByTime(2000);
    expect(fired).toHaveLength(0);

    // Actual question arrives -> UtteranceEnd flushes immediately with premise preserved
    acc.ingest('Як би ти спроектував кеш?', true, true, 'm4', 4200);
    acc.handleUtteranceEnd(4300);
    expect(fired).toHaveLength(1);
    expect(fired[0]).toContain('10 мільйонів користувачів.');
    expect(fired[0]).toContain('Як би ти спроектував кеш?');
  });
});
