import {
  IntentEvaluation,
  accumulateUtteranceSegments,
  deduplicateSttTranscript,
  evaluateSpeechIntent,
  isDanglingThought,
} from '@/lib/speechIntentGate';

export interface InterviewerTurnConfig {
  settleWithQuestionMarkMs?: number;
  settleWithoutQuestionMarkMs?: number;
  isFinalFallbackMs?: number;
  danglingWaitMs?: number;
  storyWindowMs?: number;
  onQuestionReady: (question: string, sourceMessageId?: string) => void;
  onNoise?: () => void;
}

export interface TurnIngestResult {
  status:
    | 'ignored_empty'
    | 'interim_holding'
    | 'accumulating_mid_turn'
    | 'evaluated';
  evaluation?: IntentEvaluation;
  scheduledDelayMs?: number;
}

interface StoryClause {
  text: string;
  timestamp: number;
}

const DEFAULT_SETTLE_WITH_QM_MS = 280;
const DEFAULT_SETTLE_NO_QM_MS = 480;
const DEFAULT_IS_FINAL_FALLBACK_MS = 1150;
const DEFAULT_DANGLING_WAIT_MS = 2000;
const DEFAULT_STORY_WINDOW_MS = 30000;

/**
 * Coordinates end-of-turn (EoT) buffering and adaptive settle gating for live interviewer
 * transcripts so multi-clause questions are assembled before hitting the LLM while
 * declarative statements and mid-sentence pauses do not waste requests.
 */
export class InterviewerTurnAccumulator {
  private readonly settleWithQuestionMarkMs: number;
  private readonly settleWithoutQuestionMarkMs: number;
  private readonly isFinalFallbackMs: number;
  private readonly danglingWaitMs: number;
  private readonly storyWindowMs: number;
  private readonly onQuestionReady: (question: string, sourceMessageId?: string) => void;
  private readonly onNoise?: () => void;

  private activeSegments: string[] = [];
  private storyClauses: StoryClause[] = [];
  private lastSourceMessageId?: string;
  private lastFinalAt = 0;

  private pendingQuestion: string | null = null;
  private pendingSourceMessageId?: string;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: InterviewerTurnConfig) {
    this.settleWithQuestionMarkMs = config.settleWithQuestionMarkMs ?? DEFAULT_SETTLE_WITH_QM_MS;
    this.settleWithoutQuestionMarkMs = config.settleWithoutQuestionMarkMs ?? DEFAULT_SETTLE_NO_QM_MS;
    this.isFinalFallbackMs = config.isFinalFallbackMs ?? DEFAULT_IS_FINAL_FALLBACK_MS;
    this.danglingWaitMs = config.danglingWaitMs ?? DEFAULT_DANGLING_WAIT_MS;
    this.storyWindowMs = config.storyWindowMs ?? DEFAULT_STORY_WINDOW_MS;
    this.onQuestionReady = config.onQuestionReady;
    this.onNoise = config.onNoise;
  }

  private clearSettleTimer() {
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }

  private clearFallbackTimer() {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private pruneStoryClauses(now: number) {
    this.storyClauses = this.storyClauses.filter(
      (clause) => now - clause.timestamp <= this.storyWindowMs
    );
  }

  private buildStoryContext(): string {
    const punctuated = this.storyClauses
      .map((c) => c.text.trim())
      .filter(Boolean)
      .map((t) => (/[.?!;:]$/.test(t) ? t : `${t}.`));
    return accumulateUtteranceSegments(punctuated);
  }

  private appendActiveSegment(clean: string, sourceMessageId?: string) {
    const last = this.activeSegments[this.activeSegments.length - 1];
    if (!last || last.toLowerCase() !== clean.toLowerCase()) {
      this.activeSegments.push(clean);
    }
    if (sourceMessageId) {
      this.lastSourceMessageId = sourceMessageId;
    }
  }

  private dispatchQuestion(question: string, sourceMessageId?: string) {
    this.clearSettleTimer();
    this.clearFallbackTimer();
    this.activeSegments = [];
    this.storyClauses = [];
    this.pendingQuestion = null;
    this.pendingSourceMessageId = undefined;
    this.lastSourceMessageId = undefined;
    this.onQuestionReady(question, sourceMessageId);
  }

  private armDanglingExpiry(now: number) {
    this.clearFallbackTimer();
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      if (this.activeSegments.length === 0) return;
      const stale = accumulateUtteranceSegments(this.activeSegments);
      this.activeSegments = [];
      this.lastSourceMessageId = undefined;
      if (stale) {
        this.pruneStoryClauses(now + this.danglingWaitMs);
        this.storyClauses.push({ text: stale, timestamp: now + this.danglingWaitMs });
      }
    }, this.danglingWaitMs);
  }

  private evaluateActiveTurn(now: number, fromUtteranceEnd: boolean): TurnIngestResult {
    this.clearSettleTimer();
    this.clearFallbackTimer();
    this.pruneStoryClauses(now);

    const turnText = accumulateUtteranceSegments(this.activeSegments);
    if (!turnText) {
      this.activeSegments = [];
      return { status: 'ignored_empty' };
    }

    const silenceMs = fromUtteranceEnd
      ? 1000
      : this.lastFinalAt > 0
      ? Math.max(0, now - this.lastFinalAt)
      : 350;
    this.lastFinalAt = now;

    // Include prior dangling or setup clauses cleanly via extractFocusedQuestion inside evaluateSpeechIntent
    const storyContext = this.buildStoryContext();
    const evaluation = evaluateSpeechIntent(turnText, storyContext, silenceMs);

    if (evaluation.decision === 'IGNORE_NOISE') {
      this.activeSegments = [];
      this.pendingQuestion = null;
      this.pendingSourceMessageId = undefined;
      this.onNoise?.();
      return { status: 'evaluated', evaluation };
    }

    if (evaluation.decision === 'WAIT_FOR_COMPLETION') {
      if (evaluation.reason === 'dangling_clause' && !fromUtteranceEnd) {
        // Hold dangling clause in activeSegments so the continuation attaches seamlessly
        this.armDanglingExpiry(now);
      } else {
        // Store declarative/story/premise context in sliding window without triggering LLM
        this.storyClauses.push({ text: turnText, timestamp: now });
        this.activeSegments = [];
        this.lastSourceMessageId = undefined;
        this.pendingQuestion = null;
        this.pendingSourceMessageId = undefined;
      }
      return { status: 'evaluated', evaluation };
    }

    // TRIGGER_NOW
    const targetQuestion = evaluation.normalizedQuestion || turnText;
    const targetMsgId = this.lastSourceMessageId;

    if (fromUtteranceEnd) {
      this.dispatchQuestion(targetQuestion, targetMsgId);
      return { status: 'evaluated', evaluation, scheduledDelayMs: 0 };
    }

    const endsCleanWithQm =
      targetQuestion.trim().endsWith('?') && !isDanglingThought(targetQuestion);
    const delayMs = endsCleanWithQm
      ? this.settleWithQuestionMarkMs
      : this.settleWithoutQuestionMarkMs;

    this.pendingQuestion = targetQuestion;
    this.pendingSourceMessageId = targetMsgId;
    this.settleTimer = setTimeout(() => {
      const q = this.pendingQuestion;
      const msgId = this.pendingSourceMessageId;
      if (q) {
        this.dispatchQuestion(q, msgId);
      }
    }, delayMs);

    return { status: 'evaluated', evaluation, scheduledDelayMs: delayMs };
  }

  /**
   * Feeds a live interviewer STT token into the turn state machine.
   * Never triggers LLM on interim or mid-turn (`isFinal && !speechFinal`) tokens.
   */
  ingest(
    rawText: string,
    isFinal: boolean,
    speechFinal: boolean,
    sourceMessageId?: string,
    now = Date.now()
  ): TurnIngestResult {
    const clean = deduplicateSttTranscript((rawText || '').trim());
    if (!clean) {
      return { status: 'ignored_empty' };
    }

    // Speaker emitted new speech -> cancel any pending fire so we finish hearing them out
    this.clearSettleTimer();
    this.clearFallbackTimer();
    this.pendingQuestion = null;
    this.pendingSourceMessageId = undefined;

    if (!isFinal && !speechFinal) {
      return { status: 'interim_holding' };
    }

    this.appendActiveSegment(clean, sourceMessageId);

    if (isFinal && !speechFinal) {
      // Hold mid-sentence commits until speechFinal, UtteranceEnd, or fallback window elapses
      this.fallbackTimer = setTimeout(() => {
        this.fallbackTimer = null;
        if (this.activeSegments.length > 0) {
          this.evaluateActiveTurn(now + this.isFinalFallbackMs, true);
        }
      }, this.isFinalFallbackMs);
      return { status: 'accumulating_mid_turn' };
    }

    return this.evaluateActiveTurn(now, false);
  }

  /**
   * Called when Deepgram emits an explicit `UtteranceEnd` event after confirmed silence.
   * Immediately flushes any pending settled question or evaluates buffered segments.
   */
  handleUtteranceEnd(now = Date.now()): boolean {
    if (this.pendingQuestion) {
      const q = this.pendingQuestion;
      const msgId = this.pendingSourceMessageId;
      this.dispatchQuestion(q, msgId);
      return true;
    }

    if (this.activeSegments.length > 0) {
      const res = this.evaluateActiveTurn(now, true);
      return res.evaluation?.decision === 'TRIGGER_NOW';
    }

    return false;
  }

  /**
   * Returns current accumulated active text (used for speculative warm prefetch / Enter manual trigger).
   */
  getActiveTurnText(): string {
    return accumulateUtteranceSegments(this.activeSegments);
  }

  /**
   * Returns rolling setup/context clauses buffered in the 30s window.
   */
  getStoryContextText(now = Date.now()): string {
    this.pruneStoryClauses(now);
    return this.buildStoryContext();
  }

  /**
   * Flushes all buffered context + active segments + optional live interim for manual Enter trigger.
   */
  flushManual(extraLiveTranscript?: string, now = Date.now()): string {
    this.clearSettleTimer();
    this.clearFallbackTimer();
    this.pruneStoryClauses(now);
    const combined = accumulateUtteranceSegments([
      ...this.storyClauses.map((c) => c.text),
      ...this.activeSegments,
      ...(extraLiveTranscript && extraLiveTranscript.trim() ? [extraLiveTranscript.trim()] : []),
    ]);
    this.activeSegments = [];
    this.storyClauses = [];
    this.pendingQuestion = null;
    this.pendingSourceMessageId = undefined;
    this.lastSourceMessageId = undefined;
    return combined;
  }

  /**
   * Resets all timers and accumulated utterance state.
   */
  reset() {
    this.clearSettleTimer();
    this.clearFallbackTimer();
    this.activeSegments = [];
    this.storyClauses = [];
    this.pendingQuestion = null;
    this.pendingSourceMessageId = undefined;
    this.lastSourceMessageId = undefined;
    this.lastFinalAt = 0;
  }
}
