import { useState, useRef, useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { InterviewQAItem } from '@/types/interview';
import { normalizeTechnicalSpeech, hasTechnicalKeyword, isFillerOrNoise } from '@/lib/techSpeechNormalizer';
import { CandidateProfile } from '@/components/CandidateProfileModal';
import { parseStructuredGhostboardOutput, mergeContinuationQuestion, buildEmergencyCoachingCard } from '@/lib/aiPromptCore';
import { matchSpokenTranscriptToPillars } from '@/lib/voiceAnchorTracker';
import {
  evaluateSpeechIntent,
  deduplicateSttTranscript,
  accumulateUtteranceSegments,
} from '@/lib/speechIntentGate';
import { InterviewerTurnAccumulator } from '@/lib/interviewerTurnAccumulator';
import {
  PatchTargetSlot,
  SpeculativeHookEntry,
  StructuredAnswerSlots,
  isSpeculativeHookValid,
  mergeSurgicalAnswerSlots,
  resolvePatchSlotForModifier,
  tokenizeSignificantWords,
} from '@/lib/speculativeSlotEngine';

const SPECULATIVE_DEBOUNCE_MS = 280;
const SPECULATIVE_CACHE_TTL_MS = 20000;
const STREAM_UI_BATCH_MS = 50;
const MAX_INTERVIEW_QAS = 80;
const MAX_CHUNK_LRU = 64;
const MAX_STRIP_LRU = 128;

const IGNORE_TAG_RE = /<<<\s*IGNORE\s*>>>/i;
const IGNORE_LEADING_PARTIAL_RE = /^\s*<<<\s*IGNORE\b/i;
const CTRL_META_RE = /<<<\s*META:[^>]*>>>/gi;
const CTRL_PHASE_RE = /<<<\s*PHASE[-_]?[1-4](?:\s*:\s*[A-Za-z0-9_\- ]*)?\s*>>>/gi;
const CTRL_END_RE = /<<<\s*END\s*>>>/gi;
const CTRL_DONE_RE = /\[DONE\]/gi;
const CTRL_GENERIC_TAG_RE = /<<<[^>\n]{1,120}>>>/g;
const CTRL_TRAILING_OPEN_LT_RE = /(?:\r?\n|\s)*<{3,}[^>\n]*>{0,2}$/;
const CTRL_TRAILING_PARTIAL_KW_RE =
  /(?:\r?\n|\s)*<{1,2}\s*(?:M(?:E(?:T(?:A[^\n>]*)?)?)?|P(?:H(?:A(?:S(?:E[^\n>]*)?)?)?)?|E(?:N(?:D)?)?|I(?:G(?:N(?:O(?:R(?:E)?)?)?)?)?)?$/i;
const CTRL_TRAILING_DONE_RE = /(?:\r?\n|\s)*\[(?:D(?:O(?:N(?:E\]?)?)?)?)?$/i;
const CTRL_TRAILING_GT_RE = /(?:\r?\n|\s)*>{3,}\s*$/g;

const CHUNK_TAIL_LT_RE = /(?:\r?\n|\s)*<{3,}[^>\n]*>{0,2}$/;
const CHUNK_NORM_P1_RE = /<<<\s*PHASE[-_]?1\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const CHUNK_NORM_P2_RE = /<<<\s*PHASE[-_]?2\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const CHUNK_NORM_P3_RE = /<<<\s*PHASE[-_]?3\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const CHUNK_NORM_P4_RE = /<<<\s*PHASE[-_]?4\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const HAS_PHASE_TAG_RE = /<<<\s*PHASE/i;

const QUESTION_TRIGGERS = [
  'як', 'чому', 'що', 'коли', 'де', 'який', 'яка', 'які', 'яке', 'чим', 'для чого', 'навіщо', 'хто', 'скільки',
  'чи можна', 'чи варто', 'чи треба', 'чи маєте', 'чи знаєте', 'чи працювали', 'чи стикалися', 'чи доводилося', 'чи використовували',
  'розкажіть', 'розкажи', 'поясніть', 'поясни', 'опишіть', 'опиши', 'наведіть', 'наведи', 'підкажіть', 'скажіть', 'поділіться',
  'різниця', 'відрізняється', 'як би ви', 'як би ти', 'який досвід', 'досвід з', 'досвід роботи', 'архітектур', 'патерн', 'проблем', 'стек',
  'мінуси', 'плюси', 'напиши код', 'напишіть код',
  'как', 'почему', 'что такое', 'что', 'когда', 'где', 'какой', 'какая', 'какие', 'чем', 'зачем', 'для чего', 'кто', 'сколько',
  'можно ли', 'стоит ли', 'нужно ли', 'сталкивались ли', 'доводилось ли', 'использовали ли', 'знаете ли', 'был ли опыт',
  'расскажите', 'расскажи', 'объясните', 'объясни', 'опишите', 'опиши', 'приведите', 'приведи', 'подскажите', 'скажите', 'поделитесь',
  'в чем разница', 'в чём разница', 'чем отличается', 'как бы вы', 'как бы ты', 'какой опыт', 'опыт работы', 'минусы', 'плюсы',
  'how', 'why', 'what', 'when', 'where', 'which', 'who',
  'can you', 'could you', 'would you', 'do you', 'did you', 'have you',
  'tell me', 'tell us', 'explain', 'describe', 'difference', 'compare',
  'experience with', 'architecture', 'under the hood', 'best practice',
  'write code', 'show code', 'implement', 'trade-off', 'tradeoffs', 'pros', 'cons', 'scale',
];

const ANSWER_OPENERS = [
  'я думаю', 'я вважаю', 'у моєму проєкті', 'я використовував', 'на мою думку',
  'у мене був досвід', 'я робив', 'ми робили', 'я налаштовував', 'я писав', 'так, звісно',
  'i think', 'in my project', 'i used', 'in my experience', 'i have worked',
  'i would say', 'as far as i know', 'i built', 'we built', 'yes, exactly',
  'в моем проекте', 'я использовал', 'по моему мнению', 'я считаю', 'мы делали',
];

const stripControlCache = new Map<string, string>();
const parsedChunkCache = new Map<string, ParsedCopilotStreamChunk>();

function hookLruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const val = cache.get(key);
  if (val !== undefined) {
    cache.delete(key);
    cache.set(key, val);
  }
  return val;
}

function hookLruSet<V>(cache: Map<string, V>, key: string, val: V, limit: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, val);
}

export function isIgnoreControlResponse(raw: string, isFinal = false): boolean {
  if (!raw) return false;
  if (IGNORE_TAG_RE.test(raw)) return true;
  if (isFinal && IGNORE_LEADING_PARTIAL_RE.test(raw)) return true;
  return false;
}

export function stripControlTagsAndPartialDelimiters(text: string): string {
  if (!text) return '';
  if (!text.includes('<') && !text.includes('>') && !text.includes('[')) {
    return text.trim();
  }
  if (text.length <= 16384) {
    const cached = hookLruGet(stripControlCache, text);
    if (cached !== undefined) return cached;
  }

  const cleaned = text
    .replace(CTRL_META_RE, '')
    .replace(CTRL_PHASE_RE, '')
    .replace(IGNORE_TAG_RE.source ? /<<<\s*IGNORE\s*>>>/gi : IGNORE_TAG_RE, '')
    .replace(CTRL_END_RE, '')
    .replace(CTRL_DONE_RE, '')
    .replace(CTRL_GENERIC_TAG_RE, '')
    // Strip trailing partial control-tag prefixes (including '/' in domains like Data/ML | Lead/Staff)
    .replace(CTRL_TRAILING_OPEN_LT_RE, '')
    .replace(CTRL_TRAILING_PARTIAL_KW_RE, '')
    .replace(CTRL_TRAILING_DONE_RE, '')
    .replace(CTRL_TRAILING_GT_RE, '')
    .trim();

  if (text.length <= 16384) {
    hookLruSet(stripControlCache, text, cleaned, MAX_STRIP_LRU);
  }
  return cleaned;
}

export interface ParsedCopilotStreamChunk {
  ignored: boolean;
  hasVisibleContent: boolean;
  meta: ReturnType<typeof parseStructuredGhostboardOutput>['meta'];
  hook: string;
  pillars: string[];
  deepDive: string;
  followUpTrap?: { question: string; answer: string };
}

export function parseCopilotStreamChunk(
  raw: string,
  isFinal = false
): ParsedCopilotStreamChunk {
  if (!raw) {
    return {
      ignored: false,
      hasVisibleContent: false,
      meta: undefined,
      hook: '',
      pillars: [],
      deepDive: '',
      followUpTrap: undefined,
    };
  }

  const cacheKey = raw.length <= 20480 ? `${isFinal ? '1' : '0'}\0${raw}` : '';
  if (cacheKey) {
    const cached = hookLruGet(parsedChunkCache, cacheKey);
    if (cached !== undefined) return cached;
  }

  if (isIgnoreControlResponse(raw, isFinal)) {
    const ignoredRes: ParsedCopilotStreamChunk = {
      ignored: true,
      hasVisibleContent: false,
      meta: undefined,
      hook: '',
      pillars: [],
      deepDive: '',
      followUpTrap: undefined,
    };
    if (cacheKey) hookLruSet(parsedChunkCache, cacheKey, ignoredRes, MAX_CHUNK_LRU);
    return ignoredRes;
  }

  // Strip trailing unclosed control-tag prefixes before structured parsing so partial tags never leak into hook/pillars
  const rawForParser = raw.includes('<')
    ? raw
        .replace(CHUNK_TAIL_LT_RE, '')
        .replace(CTRL_TRAILING_PARTIAL_KW_RE, '')
        .replace(CHUNK_NORM_P1_RE, '<<<PHASE_1:HOOK>>>')
        .replace(CHUNK_NORM_P2_RE, '<<<PHASE_2:PILLARS>>>')
        .replace(CHUNK_NORM_P3_RE, '<<<PHASE_3:DEEP_DIVE>>>')
        .replace(CHUNK_NORM_P4_RE, '<<<PHASE_4:TRAP>>>')
    : raw;

  const structured = parseStructuredGhostboardOutput(rawForParser);
  let hook = stripControlTagsAndPartialDelimiters(structured.hook);
  const pillars = structured.pillars
    .map((p) => stripControlTagsAndPartialDelimiters(p))
    .filter((p) => p.length > 0);
  const deepDive = stripControlTagsAndPartialDelimiters(structured.deepDive);
  const followUpTrap = structured.followUpTrap
    ? {
        question: stripControlTagsAndPartialDelimiters(structured.followUpTrap.question),
        answer: stripControlTagsAndPartialDelimiters(structured.followUpTrap.answer),
      }
    : undefined;

  if (!hook && !raw.trimStart().startsWith('<') && !HAS_PHASE_TAG_RE.test(raw)) {
    hook = stripControlTagsAndPartialDelimiters(raw);
  }

  const hasVisibleContent = Boolean(
    hook ||
      pillars.length > 0 ||
      deepDive ||
      (followUpTrap && (followUpTrap.question || followUpTrap.answer))
  );

  const parsedResult: ParsedCopilotStreamChunk = {
    ignored: false,
    hasVisibleContent,
    meta: structured.meta,
    hook,
    pillars,
    deepDive,
    followUpTrap:
      followUpTrap && (followUpTrap.question || followUpTrap.answer)
        ? followUpTrap
        : undefined,
  };
  if (cacheKey) hookLruSet(parsedChunkCache, cacheKey, parsedResult, MAX_CHUNK_LRU);
  return parsedResult;
}

export interface StreamUiBatcher {
  schedule: (immediate?: boolean) => void;
  flushNow: () => void;
  cancel: () => void;
}

export function createStreamUiBatcher(
  onFlush: () => void,
  intervalMs = STREAM_UI_BATCH_MS
): StreamUiBatcher {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let lastFlushAt = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const runFlush = () => {
    clearTimer();
    dirty = false;
    lastFlushAt = Date.now();
    onFlush();
  };

  return {
    schedule(immediate = false) {
      if (immediate) {
        runFlush();
        return;
      }
      dirty = true;
      if (timer !== null) return;
      const elapsed = lastFlushAt > 0 ? Date.now() - lastFlushAt : intervalMs;
      const delay = Math.max(0, intervalMs - elapsed);
      timer = setTimeout(() => {
        timer = null;
        if (!dirty) return;
        dirty = false;
        lastFlushAt = Date.now();
        onFlush();
      }, delay);
    },
    flushNow() {
      clearTimer();
      if (!dirty) return;
      dirty = false;
      lastFlushAt = Date.now();
      onFlush();
    },
    cancel() {
      clearTimer();
      dirty = false;
    },
  };
}

async function consumeDualStreamSSE(
  body: ReadableStream<Uint8Array>,
  handlers: {
    onTelemetry?: (data: { ttftMs?: number; model?: string }) => void;
    onChunk?: (text: string) => 'stop' | void | Promise<'stop' | void>;
    onError?: (message: string) => void;
  }
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'chunk';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let lineStart = 0;
      let nlIdx: number;

      while ((nlIdx = buffer.indexOf('\n', lineStart)) !== -1) {
        const trimmed = buffer.slice(lineStart, nlIdx).trim();
        lineStart = nlIdx + 1;

        if (!trimmed) {
          currentEvent = 'chunk';
          continue;
        }

        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.slice(6).trim();
          continue;
        }

        if (trimmed.startsWith('data:')) {
          const jsonStr = trimmed.slice(5).trim();
          if (jsonStr === '[DONE]') continue;

          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(jsonStr) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (currentEvent === 'telemetry') {
            handlers.onTelemetry?.(parsed as { ttftMs?: number; model?: string });
          } else if (currentEvent === 'chunk' && typeof parsed.text === 'string' && parsed.text) {
            const action = await handlers.onChunk?.(parsed.text);
            if (action === 'stop') {
              try {
                await reader.cancel();
              } catch {}
              return;
            }
          } else if (currentEvent === 'error') {
            throw new Error(typeof parsed.message === 'string' ? parsed.message : 'Stream error');
          }
        }
      }

      if (lineStart > 0) {
        buffer = lineStart < buffer.length ? buffer.slice(lineStart) : '';
      }
    }
  } finally {
    reader.releaseLock();
  }
}

interface CopilotMessages {
  analyzing: (q: string) => string;
  ready: string;
  busy: string;
  noTranscript: string;
  answerFailed: string;
  genFailed: string;
  timeout: string;
  queued: (n: number) => string;
  refined: string;
  refineFailed: string;
  updating: string;
  defaultHints: string[];
  refineLabels: Record<string, string>;
}

const MESSAGES: Record<string, CopilotMessages> = {
  uk: {
    analyzing: (q) => `⚡ ШІ аналізує «${q}...»`,
    ready: '✅ Відповідь готова!',
    busy: '⚡ ШІ вже аналізує та формує відповідь...',
    noTranscript: '⏳ Немає накопиченого тексту запитання. Зачекайте, поки співрозмовник озвучить запитання.',
    answerFailed: 'Помилка отримання відповіді',
    genFailed: 'Помилка генерації відповіді',
    timeout: 'ШІ відповідає надто довго. Спробуйте ще раз [Enter].',
    queued: (n) => `⚡ ШІ дав відповідь на нове питання (+${n} у черзі). Перегляд зафіксовано. [Space] для переходу.`,
    refined: 'Відповідь скориговано!',
    refineFailed: 'Не вдалося скоригувати відповідь',
    updating: 'Оновлюю відповідь...',
    defaultHints: ['Поясни базовий принцип роботи простими словами', 'Ключові компроміси та коли це варто використовувати'],
    refineLabels: {
      under_the_hood: '⚙️ Поглиблюю механіку "Під капотом"...',
      code: '💻 Генерую практичний код...',
      shorter: '✂️ Стискаю до ключової тези...',
      simpler: '💡 Пояснюю простіше, на пальцях...',
      re_angle: '🔄 Переосмислюю під іншим кутом...',
    },
  },
  ru: {
    analyzing: (q) => `⚡ ИИ анализирует «${q}...»`,
    ready: '✅ Ответ готов!',
    busy: '⚡ ИИ уже анализирует и формирует ответ...',
    noTranscript: '⏳ Нет накопленного текста вопроса. Подождите, пока собеседник задаст вопрос.',
    answerFailed: 'Ошибка получения ответа',
    genFailed: 'Ошибка генерации ответа',
    timeout: 'ИИ отвечает слишком долго. Попробуйте ещё раз [Enter].',
    queued: (n) => `⚡ ИИ ответил на новый вопрос (+${n} в очереди). Просмотр зафиксирован. [Space] для перехода.`,
    refined: 'Ответ скорректирован!',
    refineFailed: 'Не удалось скорректировать ответ',
    updating: 'Обновляю ответ...',
    defaultHints: ['Объясни базовый принцип работы простыми словами', 'Ключевые компромиссы и когда это стоит использовать'],
    refineLabels: {
      under_the_hood: '⚙️ Углубляю механику «под капотом»...',
      code: '💻 Генерирую практический код...',
      shorter: '✂️ Сжимаю до ключевого тезиса...',
      simpler: '💡 Объясняю проще, на пальцах...',
      re_angle: '🔄 Переосмысляю под другим углом...',
    },
  },
  en: {
    analyzing: (q) => `⚡ AI is analyzing "${q}..."`,
    ready: '✅ Answer ready!',
    busy: '⚡ AI is already generating an answer...',
    noTranscript: '⏳ No question captured yet. Wait for the interviewer to finish speaking.',
    answerFailed: 'Failed to get an answer',
    genFailed: 'Answer generation failed',
    timeout: 'AI is taking too long. Try again with [Enter].',
    queued: (n) => `⚡ AI answered a new question (+${n} queued). View is frozen. Press [Space] to jump.`,
    refined: 'Answer refined!',
    refineFailed: 'Could not refine the answer',
    updating: 'Updating answer...',
    defaultHints: ['Explain the core mechanism in simple words', 'Key trade-offs and when to use this approach'],
    refineLabels: {
      under_the_hood: '⚙️ Digging into the internals...',
      code: '💻 Generating practical code...',
      shorter: '✂️ Condensing to the key point...',
      simpler: '💡 Simplifying explanation...',
      re_angle: '🔄 Rethinking from another angle...',
    },
  },
};

function getMsg(lang: string | undefined): CopilotMessages {
  return MESSAGES[lang || ''] || MESSAGES.en;
}

export function readStoredCopilotSettings(fallbackConcise = true): {
  aiMode: 'fast' | 'deep';
  isConcise: boolean;
} {
  if (typeof window === 'undefined') {
    return { aiMode: 'fast', isConcise: fallbackConcise };
  }
  try {
    const rawAiMode = window.localStorage.getItem('ghostboard_ai_mode');
    const rawConcise = window.localStorage.getItem('ghostboard_concise_mode');
    return {
      aiMode: rawAiMode === 'deep' ? 'deep' : 'fast',
      isConcise:
        rawConcise === 'true'
          ? true
          : rawConcise === 'false'
            ? false
            : fallbackConcise,
    };
  } catch {
    return { aiMode: 'fast', isConcise: fallbackConcise };
  }
}

export function getExplainLineErrorMessage(lang?: string): string {
  if (lang === 'uk' || lang === 'ua' || lang === 'bilingual' || lang === 'bilingual_uk') {
    return 'Не вдалося отримати пояснення рядка від ШІ. Спробуйте натиснути ще раз.';
  }
  if (lang === 'ru' || lang === 'bilingual_ru') {
    return 'Не удалось получить объяснение строки от ИИ. Попробуйте нажать ещё раз.';
  }
  return 'Unable to generate line explanation right now. Please try again.';
}

export type ListenIsolationMode = 'interviewer_only' | 'both' | 'both_split' | 'mic_only';

/**
 * Hardware audio isolation guard: when `interviewer_only` is active, immediately calls
 * `track.stop()` on every active microphone track so the user's voice in the room cannot be captured.
 */
export function enforceMicrophoneIsolation(
  mode: ListenIsolationMode,
  micStream?: MediaStream | null
): void {
  if (mode === 'interviewer_only' && micStream) {
    try {
      micStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
    } catch {}
  }
}

interface UseCopilotAIOptions {
  speechLanguageRef: React.MutableRefObject<string>;
  outputLanguageRef: React.MutableRefObject<string>;
  candidateProfileRef: React.MutableRefObject<CandidateProfile>;
  isConciseRef: React.MutableRefObject<boolean>;
  triggerModeRef: React.MutableRefObject<'auto' | 'enter'>;
  hudBroadcastRef: React.MutableRefObject<BroadcastChannel | null>;
  isFrozenRef: React.MutableRefObject<boolean>;
  sessionModeRef: React.MutableRefObject<'interview' | 'meeting'>;
  sessionDuration: number;
  sessionDurationRef?: React.MutableRefObject<number>;
  listenModeRef?: React.MutableRefObject<ListenIsolationMode>;
  micStreamRef?: React.MutableRefObject<MediaStream | null>;
  userPlanRef?: React.MutableRefObject<'free' | 'pro' | 'lifetime' | string>;
}

export function useCopilotAI({
  speechLanguageRef,
  outputLanguageRef,
  candidateProfileRef,
  isConciseRef,
  triggerModeRef,
  hudBroadcastRef,
  isFrozenRef,
  sessionModeRef,
  sessionDuration,
  sessionDurationRef: externalDurationRef,
  listenModeRef,
  micStreamRef,
  userPlanRef,
}: UseCopilotAIOptions) {
  const [interviewQAs, setInterviewQAs] = useState<InterviewQAItem[]>([]);
  const interviewQAsRef = useRef<InterviewQAItem[]>([]);
  interviewQAsRef.current = interviewQAs;
  const [activeQAId, setActiveQAId] = useState<string | null>(null);
  const activeQAIdRef = useRef<string | null>(null);
  const [pinnedQAId, setPinnedQAId] = useState<string | null>(null);
  const pinnedQAIdRef = useRef<string | null>(null);
  const [isCopilotGenerating, setIsCopilotGenerating] = useState(false);
  
  const pendingFragmentsRef = useRef<string[]>([]);
  const interviewerStoryBufferRef = useRef<string>('');
  const interviewerStoryClausesRef = useRef<Array<{ text: string; timestamp: number }>>([]);
  const lastInterviewerSpeechTimeRef = useRef<number>(0);
  const lastAutoVoiceTriggerTimeRef = useRef<number>(0);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const handleTurnQuestionReadyRef = useRef<(question: string, sourceMessageId?: string) => void>(() => {});
  const turnAccumulatorRef = useRef<InterviewerTurnAccumulator | null>(null);
  if (!turnAccumulatorRef.current) {
    turnAccumulatorRef.current = new InterviewerTurnAccumulator({
      onQuestionReady: (q, msgId) => handleTurnQuestionReadyRef.current(q, msgId),
      onNoise: () => abortSpeculativePrefetch(),
    });
  }
  const isCopilotGeneratingRef = useRef<boolean>(false);
  const lastQATimestampRef = useRef<number>(0);
  const lastQATextRef = useRef<string>('');
  const [pendingNewCount, setPendingNewCount] = useState<number>(0);
  const pendingNewCountRef = useRef<number>(0);
  const internalDurationRef = useRef<number>(sessionDuration);
  if (!externalDurationRef) {
    internalDurationRef.current = sessionDuration;
  }
  const sessionDurationRef = externalDurationRef || internalDurationRef;

  const [speculativeHitMap, setSpeculativeHitMap] = useState<Record<string, boolean>>({});
  const [patchingSlotMap, setPatchingSlotMap] = useState<Record<string, PatchTargetSlot>>({});
  const speculativeHookCacheRef = useRef<SpeculativeHookEntry | null>(null);
  const speculativeDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const speculativeAbortRef = useRef<AbortController | null>(null);
  const speculativeInFlightQuestionRef = useRef<string | null>(null);
  const refineAbortRef = useRef<AbortController | null>(null);
  const mainStreamAbortRef = useRef<AbortController | null>(null);
  const followUpRetryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const aiModeRef = useRef<'fast' | 'deep'>('fast');

  useEffect(() => {
    const applyStoredPrefs = () => {
      const prefs = readStoredCopilotSettings(isConciseRef.current);
      aiModeRef.current = prefs.aiMode;
      isConciseRef.current = prefs.isConcise;
    };
    applyStoredPrefs();

    const onSettingsChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ aiMode?: 'fast' | 'deep'; conciseMode?: boolean }>)?.detail;
      if (detail?.aiMode === 'fast' || detail?.aiMode === 'deep') {
        aiModeRef.current = detail.aiMode;
      }
      if (typeof detail?.conciseMode === 'boolean') {
        isConciseRef.current = detail.conciseMode;
      }
    };

    window.addEventListener('storage', applyStoredPrefs);
    window.addEventListener('ghostboard:settings-changed', onSettingsChanged);

    const profileController = new AbortController();
    fetch('/api/profile/context', { cache: 'no-store', signal: profileController.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || profileController.signal.aborted) return;
        const serverProfile =
          data.candidateProfile && typeof data.candidateProfile === 'object'
            ? (data.candidateProfile as Partial<CandidateProfile> & {
                copilotSettings?: { aiMode?: 'fast' | 'deep'; conciseMode?: boolean };
              })
            : null;
        if (serverProfile) {
          candidateProfileRef.current = {
            ...candidateProfileRef.current,
            ...serverProfile,
            ...(typeof data.resumeContext === 'string' &&
            data.resumeContext.trim() &&
            !serverProfile.cvContext
              ? { cvContext: data.resumeContext }
              : {}),
          };
          if (serverProfile.copilotSettings) {
            if (
              serverProfile.copilotSettings.aiMode === 'fast' ||
              serverProfile.copilotSettings.aiMode === 'deep'
            ) {
              aiModeRef.current = serverProfile.copilotSettings.aiMode;
            }
            if (typeof serverProfile.copilotSettings.conciseMode === 'boolean') {
              isConciseRef.current = serverProfile.copilotSettings.conciseMode;
            }
          }
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('storage', applyStoredPrefs);
      window.removeEventListener('ghostboard:settings-changed', onSettingsChanged);
      profileController.abort();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (speculativeDebounceRef.current) clearTimeout(speculativeDebounceRef.current);
      if (followUpRetryTimerRef.current) clearTimeout(followUpRetryTimerRef.current);
      turnAccumulatorRef.current?.reset();
      mainStreamAbortRef.current?.abort();
      speculativeAbortRef.current?.abort();
      refineAbortRef.current?.abort();
      isCopilotGeneratingRef.current = false;
    };
  }, [candidateProfileRef, isConciseRef]);

  const selectQA = useCallback(
    (qaId: string | null) => {
      setActiveQAId(qaId);
      activeQAIdRef.current = qaId;
      const latestId = interviewQAsRef.current[0]?.id ?? null;
      if (qaId && latestId && qaId !== latestId) {
        pinnedQAIdRef.current = qaId;
        setPinnedQAId(qaId);
      } else if (!isFrozenRef.current) {
        pinnedQAIdRef.current = null;
        setPinnedQAId(null);
        pendingNewCountRef.current = 0;
        setPendingNewCount(0);
      }
    },
    [isFrozenRef]
  );

  const returnToLive = useCallback(() => {
    pinnedQAIdRef.current = null;
    setPinnedQAId(null);
    pendingNewCountRef.current = 0;
    setPendingNewCount(0);
    const latestId = interviewQAsRef.current[0]?.id ?? null;
    setActiveQAId(latestId);
    activeQAIdRef.current = latestId;
  }, []);

  const abortInFlight = useCallback(() => {
    if (followUpRetryTimerRef.current) {
      clearTimeout(followUpRetryTimerRef.current);
      followUpRetryTimerRef.current = null;
    }
    if (mainStreamAbortRef.current) {
      mainStreamAbortRef.current.abort();
      mainStreamAbortRef.current = null;
    }
    isCopilotGeneratingRef.current = false;
    setIsCopilotGenerating(false);
  }, []);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const buildRecentHistory = useCallback(() => {
    return interviewQAsRef.current
      .slice(0, 2)
      .reverse()
      .flatMap((qa) => [
        { speaker: 'interviewer' as const, text: qa.question },
        { speaker: 'candidate' as const, text: qa.quickAnswer || qa.startHook || '' },
      ])
      .filter((h) => h.text.trim().length > 0);
  }, []);

  const clearSpeculativeDebounce = useCallback(() => {
    if (speculativeDebounceRef.current) {
      clearTimeout(speculativeDebounceRef.current);
      speculativeDebounceRef.current = null;
    }
  }, []);

  const abortSpeculativePrefetch = useCallback(() => {
    clearSpeculativeDebounce();
    if (speculativeAbortRef.current) {
      speculativeAbortRef.current.abort();
      speculativeAbortRef.current = null;
    }
    speculativeInFlightQuestionRef.current = null;
    speculativeHookCacheRef.current = null;
  }, [clearSpeculativeDebounce]);

  const startSpeculativeHookPrefetch = useCallback(
    async (interimQuestion: string) => {
      if (userPlanRef?.current === 'free') return;
      const cleanQ = interimQuestion.trim();
      if (!cleanQ || isCopilotGeneratingRef.current) return;

      if (
        speculativeInFlightQuestionRef.current &&
        isSpeculativeHookValid(speculativeInFlightQuestionRef.current, cleanQ)
      ) {
        return;
      }

      const existingCache = speculativeHookCacheRef.current;
      if (
        existingCache &&
        Date.now() - existingCache.createdAt < SPECULATIVE_CACHE_TTL_MS &&
        isSpeculativeHookValid(existingCache.interimQuestion, cleanQ)
      ) {
        return;
      }

      if (speculativeAbortRef.current) {
        speculativeAbortRef.current.abort();
      }

      const controller = new AbortController();
      speculativeAbortRef.current = controller;
      speculativeInFlightQuestionRef.current = cleanQ;

      const timeoutId = setTimeout(() => controller.abort(), 6000);
      let rawHookStream = '';

      try {
        const res = await fetch('/api/ai/dual-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-ghostboard-client': 'studio-session',
          },
          signal: controller.signal,
          body: JSON.stringify({
            question: cleanQ,
            history: buildRecentHistory(),
            outputLanguage: outputLanguageRef.current.startsWith('bilingual')
              ? 'bilingual'
              : outputLanguageRef.current,
            helperLanguage: outputLanguageRef.current === 'bilingual_ru' ? 'ru' : 'uk',
            candidateProfile: candidateProfileRef.current,
            isConcise: isConciseRef.current,
            directorModifier: aiModeRef.current === 'deep' ? 'more_technical' : 'normal',
            patchSlot: 'speculative_hook',
            maxOutputTokens: 90,
          }),
        });

        if (!res.ok || !res.body) return;

        await consumeDualStreamSSE(res.body, {
          onChunk: (chunkText) => {
            if (controller.signal.aborted) return 'stop';
            rawHookStream += chunkText;
            if (isIgnoreControlResponse(rawHookStream, false)) {
              speculativeHookCacheRef.current = null;
              return 'stop';
            }
            const parsed = parseCopilotStreamChunk(rawHookStream, false);
            if (parsed.ignored) {
              speculativeHookCacheRef.current = null;
              return 'stop';
            }
            if (parsed.hook.length > 0) {
              speculativeHookCacheRef.current = {
                interimQuestion: cleanQ,
                normalizedTokens: tokenizeSignificantWords(cleanQ),
                rawHookStream,
                meta: parsed.meta?.raw || '',
                hook: parsed.hook,
                createdAt: Date.now(),
              };
            }
          },
        });
      } catch {
        // Speculative prefetch runs silently in background; never surface errors.
      } finally {
        clearTimeout(timeoutId);
        if (speculativeAbortRef.current === controller) {
          speculativeAbortRef.current = null;
          speculativeInFlightQuestionRef.current = null;
        }
      }
    },
    [buildRecentHistory, candidateProfileRef, isConciseRef, outputLanguageRef, userPlanRef]
  );

  const runAggregatedQuestion = async (
    overrideText?: string,
    isManualEnter?: boolean,
    sourceMessageId?: string
  ) => {
    if (isCopilotGeneratingRef.current && !overrideText) return;

    const rawFragments = accumulateUtteranceSegments(pendingFragmentsRef.current);
    const textToAnalyze = overrideText ? deduplicateSttTranscript(overrideText) : rawFragments;

    if (!textToAnalyze || textToAnalyze.length < 3) return;
    const cleanText = normalizeTechnicalSpeech(textToAnalyze);
    const lower = cleanText.toLowerCase();

    if (!overrideText && !isManualEnter && isFillerOrNoise(cleanText)) {
      return;
    }

    const hasQuestionSign = cleanText.includes('?');
    const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
    const hasTriggerWord = QUESTION_TRIGGERS.some((t) => lower.includes(t));
    const hasTechTerm = hasTechnicalKeyword(cleanText);

    const isAnswerDeclaration =
      !hasQuestionSign && ANSWER_OPENERS.some((op) => lower.startsWith(op) || lower.includes(op));
    if (isAnswerDeclaration && !overrideText && !isManualEnter) return;

    const isQuestionPrompt = isManualEnter || overrideText || (hasQuestionSign && wordCount >= 1) || (hasTriggerWord && wordCount >= 2) || (hasTechTerm && wordCount >= 2);
    
    if (!isQuestionPrompt) {
      if (pendingFragmentsRef.current.length > 30) {
        pendingFragmentsRef.current = pendingFragmentsRef.current.slice(-15);
      }
      return;
    }

    const now = Date.now();

    let targetQuestion = cleanText;
    let isContinuationMerged = false;
    let previousQuestionText: string | undefined = undefined;
    let replacedPrematureId: string | undefined = undefined;

    if (!isManualEnter) {
      const elapsedSinceLastCall = now - lastQATimestampRef.current;
      if (elapsedSinceLastCall < 2500 && interviewQAsRef.current.length > 0) {
        const lastQA = interviewQAsRef.current[0];
        const merged = mergeContinuationQuestion(lastQA.question, cleanText);
        if (merged.addedConstraint) {
          if (mainStreamAbortRef.current) {
            mainStreamAbortRef.current.abort();
            mainStreamAbortRef.current = null;
          }
          targetQuestion = merged.mergedQuestion;
          isContinuationMerged = true;
          previousQuestionText = lastQA.question;
          if (elapsedSinceLastCall <= 1500 || lastQA.isStreaming) {
            replacedPrematureId = lastQA.id;
          }
        }
      } else if (!overrideText && elapsedSinceLastCall < 4000) {
        if (lastQATextRef.current && (lower === lastQATextRef.current || (lower.length > 10 && lastQATextRef.current.includes(lower)))) {
          return;
        }
      }
    }

    const previousLastQATimestamp = lastQATimestampRef.current;
    const previousLastQAText = lastQATextRef.current;
    const replacedPrematureQA = replacedPrematureId
      ? interviewQAsRef.current.find((q) => q.id === replacedPrematureId) || null
      : null;

    pendingFragmentsRef.current = [];
    interviewerStoryClausesRef.current = [];
    interviewerStoryBufferRef.current = '';
    lastQATimestampRef.current = now;
    lastQATextRef.current = targetQuestion.toLowerCase();
    isCopilotGeneratingRef.current = true;
    setIsCopilotGenerating(true);

    hudBroadcastRef.current?.postMessage({
      type: 'STATUS',
      isProcessing: true,
      isListening: true,
    });

    const msg = getMsg(outputLanguageRef.current);
    const toastId = overrideText
      ? toast.loading(msg.analyzing(overrideText.slice(0, 35)), { id: 'copilot-gen' })
      : null;

    // Rolling 2-turn history for follow-up context resolution
    const recentHistory = buildRecentHistory();

    // Check Speculative Hook Cache (Idea #1: 0ms TTFT Hit)
    clearSpeculativeDebounce();
    const cachedSpec = speculativeHookCacheRef.current;
    const isSpecCacheFresh = cachedSpec ? now - cachedSpec.createdAt < SPECULATIVE_CACHE_TTL_MS : false;
    const isSpeculativeHit = Boolean(
      !isContinuationMerged &&
        cachedSpec &&
        isSpecCacheFresh &&
        cachedSpec.hook.trim().length > 0 &&
        isSpeculativeHookValid(cachedSpec.interimQuestion, targetQuestion)
    );
    const hitSpecEntry = isSpeculativeHit ? cachedSpec : null;

    // Consume or invalidate speculative cache and cancel any stale speculative request
    speculativeHookCacheRef.current = null;
    if (speculativeAbortRef.current) {
      speculativeAbortRef.current.abort();
      speculativeAbortRef.current = null;
    }
    speculativeInFlightQuestionRef.current = null;

    const cachedParsedMeta = hitSpecEntry
      ? parseCopilotStreamChunk(hitSpecEntry.rawHookStream, true).meta
      : undefined;
    const sanitizedSpecHook = hitSpecEntry
      ? stripControlTagsAndPartialDelimiters(hitSpecEntry.hook)
      : '';
    const speculativeBaseSlots: StructuredAnswerSlots | null =
      hitSpecEntry && sanitizedSpecHook
        ? {
            meta: hitSpecEntry.meta || cachedParsedMeta?.raw,
            hook: sanitizedSpecHook,
            pillars: [],
            deepDive: '',
          }
        : null;

    const previousActiveQAId = activeQAIdRef.current;
    const qaId = replacedPrematureId || `qa_${now}`;
    const hasInitialSpec = Boolean(speculativeBaseSlots);
    const initialQA: InterviewQAItem = {
      id: qaId,
      sourceMessageId,
      timestamp: now,
      timecode: formatTime(sessionDurationRef.current),
      question: targetQuestion,
      startHook: sanitizedSpecHook,
      quickAnswer: sanitizedSpecHook,
      nativeTranslation: null,
      hints: [],
      meta: cachedParsedMeta,
      tag: '#InterviewQA',
      isStreaming: true,
      ttftMs: hasInitialSpec ? 0 : undefined,
      isContinuationMerged,
      completedPillarIndices: [],
      activePillarIndex: 0,
    };

    let qaCommitted = false;
    let incrementedPendingForThisQA = false;

    const commitOrUpdateQA = (item: InterviewQAItem) => {
      if (!qaCommitted) {
        qaCommitted = true;
        setInterviewQAs((prev) =>
          [
            item,
            ...(replacedPrematureId ? prev.filter((q) => q.id !== replacedPrematureId) : prev),
          ].slice(0, MAX_INTERVIEW_QAS)
        );
        const isManualHistorical = Boolean(
          isManualEnter && sourceMessageId && (pinnedQAIdRef.current !== null || isFrozenRef.current)
        );
        const isViewLocked = isFrozenRef.current || pinnedQAIdRef.current !== null;

        if (!isManualEnter && isViewLocked) {
          const nextPending = pendingNewCountRef.current + 1;
          pendingNewCountRef.current = nextPending;
          setPendingNewCount(nextPending);
          incrementedPendingForThisQA = true;
          if (isFrozenRef.current) {
            toast.info(msg.queued(nextPending), {
              id: 'freeze-queue-toast',
              duration: 4000,
            });
          }
        } else {
          setActiveQAId(qaId);
          activeQAIdRef.current = qaId;
          if (isManualHistorical) {
            pinnedQAIdRef.current = qaId;
            setPinnedQAId(qaId);
          }
        }
      } else {
        setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? item : q)));
      }

      hudBroadcastRef.current?.postMessage({
        type: 'NEW_QA',
        qa: item,
      });
    };

    const discardIgnoredQA = () => {
      if (toastId) toast.dismiss(toastId);
      lastQATimestampRef.current = previousLastQATimestamp;
      lastQATextRef.current = previousLastQAText;

      if (!qaCommitted) {
        return;
      }

      setInterviewQAs((prev) => {
        const withoutCurrent = prev.filter((q) => q.id !== qaId);
        if (replacedPrematureQA && !withoutCurrent.some((q) => q.id === replacedPrematureQA.id)) {
          return [replacedPrematureQA, ...withoutCurrent];
        }
        return withoutCurrent;
      });

      if (activeQAIdRef.current === qaId) {
        const restoreId = replacedPrematureQA?.id ?? previousActiveQAId;
        setActiveQAId(restoreId);
        activeQAIdRef.current = restoreId;
      }

      if (incrementedPendingForThisQA) {
        const nextPending = Math.max(0, pendingNewCountRef.current - 1);
        pendingNewCountRef.current = nextPending;
        setPendingNewCount(nextPending);
      }

      if (hasInitialSpec) {
        setSpeculativeHitMap((prev) => {
          if (!(qaId in prev)) return prev;
          const next = { ...prev };
          delete next[qaId];
          return next;
        });
      }
    };

    if (hasInitialSpec) {
      setSpeculativeHitMap((prev) => {
        const keys = Object.keys(prev);
        if (keys.length >= 40) {
          const next: Record<string, boolean> = {};
          for (const k of keys.slice(-24)) next[k] = prev[k];
          next[qaId] = true;
          return next;
        }
        return { ...prev, [qaId]: true };
      });
      commitOrUpdateQA(initialQA);
    }

    const requestStartMs = performance.now();
    let firstTokenTime: number | null = hasInitialSpec ? requestStartMs : null;
    let accumulatedText = '';
    let measuredTtft: number | undefined = hasInitialSpec ? 0 : undefined;

    if (mainStreamAbortRef.current) {
      mainStreamAbortRef.current.abort();
    }
    const streamController = new AbortController();
    mainStreamAbortRef.current = streamController;
    const streamTimeoutId = setTimeout(() => streamController.abort(), 25000);
    let activeBatcher: StreamUiBatcher | null = null;

    try {
      const res = await fetch('/api/ai/dual-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ghostboard-client': 'studio-session',
        },
        signal: streamController.signal,
        body: JSON.stringify({
          question: targetQuestion,
          previousQuestion: previousQuestionText,
          isContinuation: isContinuationMerged,
          history: recentHistory,
          outputLanguage: outputLanguageRef.current.startsWith('bilingual')
            ? 'bilingual'
            : outputLanguageRef.current,
          helperLanguage: outputLanguageRef.current === 'bilingual_ru' ? 'ru' : 'uk',
          candidateProfile: candidateProfileRef.current,
          isConcise: isConciseRef.current,
          directorModifier: aiModeRef.current === 'deep' ? 'more_technical' : 'normal',
          patchSlot: speculativeBaseSlots ? 'rest_after_hook' : 'full',
          ...(speculativeBaseSlots ? { preGeneratedHook: speculativeBaseSlots.hook } : {}),
        }),
      });

      if (res.ok && res.body) {
        let ignoredByGuardrail = false;
        let hasFlushedFirstVisible = hasInitialSpec;
        let lastFlushFingerprint = '';

        const flushStreamState = () => {
          if (streamController.signal.aborted || mainStreamAbortRef.current !== streamController) {
            return;
          }
          const parsed = parseCopilotStreamChunk(accumulatedText, false);
          if (parsed.ignored) {
            ignoredByGuardrail = true;
            return;
          }
          if (!speculativeBaseSlots && !parsed.hasVisibleContent) {
            return;
          }

          const mergedSlots = speculativeBaseSlots
            ? mergeSurgicalAnswerSlots(
                speculativeBaseSlots,
                {
                  meta: parsed.meta?.raw,
                  hook: parsed.hook,
                  pillars: parsed.pillars,
                  deepDive: parsed.deepDive,
                  followUpTrap: parsed.followUpTrap,
                },
                'rest_after_hook'
              )
            : null;

          const resolvedHook = mergedSlots ? mergedSlots.hook : parsed.hook;
          const resolvedPillars = mergedSlots ? mergedSlots.pillars : parsed.pillars;
          const resolvedDeepDive = mergedSlots ? mergedSlots.deepDive : parsed.deepDive;
          const resolvedTrap = mergedSlots ? mergedSlots.followUpTrap : parsed.followUpTrap;

          const fingerprint = `${resolvedHook}\0${resolvedPillars.join('\x01')}\0${resolvedDeepDive}\0${resolvedTrap?.question ?? ''}\0${resolvedTrap?.answer ?? ''}\0${parsed.meta?.raw ?? ''}`;
          if (fingerprint === lastFlushFingerprint) {
            return;
          }
          lastFlushFingerprint = fingerprint;

          const updatedQA: InterviewQAItem = {
            id: qaId,
            sourceMessageId,
            timestamp: now,
            timecode: formatTime(sessionDurationRef.current),
            question: targetQuestion,
            startHook: resolvedHook,
            quickAnswer: resolvedHook,
            hints: resolvedPillars.length > 0 ? resolvedPillars : resolvedHook ? [] : msg.defaultHints,
            pillars: resolvedPillars.length > 0 ? resolvedPillars : undefined,
            codeSnippet: resolvedDeepDive || undefined,
            deepDive: resolvedDeepDive || undefined,
            followUpTrap: resolvedTrap,
            isContinuationMerged,
            completedPillarIndices: [],
            activePillarIndex: 0,
            meta: parsed.meta || cachedParsedMeta,
            tag: '#InterviewQA',
            ttftMs: measuredTtft,
            isStreaming: true,
          };

          commitOrUpdateQA(updatedQA);
        };

        const batcher = createStreamUiBatcher(flushStreamState, STREAM_UI_BATCH_MS);
        activeBatcher = batcher;

        await consumeDualStreamSSE(res.body, {
          onTelemetry: (parsed) => {
            if (measuredTtft === undefined) {
              measuredTtft = parsed.ttftMs || Math.round(performance.now() - requestStartMs);
            }
          },
          onChunk: (chunkText) => {
            accumulatedText += chunkText;

            if (isIgnoreControlResponse(accumulatedText, false)) {
              ignoredByGuardrail = true;
              batcher.cancel();
              return 'stop';
            }

            if (!hasFlushedFirstVisible) {
              const firstParsed = parseCopilotStreamChunk(accumulatedText, false);
              if (firstParsed.ignored) {
                ignoredByGuardrail = true;
                batcher.cancel();
                return 'stop';
              }
              if (!firstParsed.hasVisibleContent) {
                return;
              }
              hasFlushedFirstVisible = true;
              if (!firstTokenTime) {
                firstTokenTime = performance.now();
                measuredTtft = Math.round(firstTokenTime - requestStartMs);
              }
              batcher.schedule(true);
              return;
            }

            batcher.schedule(false);
          },
        });

        batcher.cancel();
        if (mainStreamAbortRef.current !== streamController) {
          return;
        }

        const finalParsed = parseCopilotStreamChunk(accumulatedText, true);
        if (
          ignoredByGuardrail ||
          finalParsed.ignored ||
          (!speculativeBaseSlots && !finalParsed.hasVisibleContent)
        ) {
          discardIgnoredQA();
          return;
        }

        const finalMerged = speculativeBaseSlots
          ? mergeSurgicalAnswerSlots(
              speculativeBaseSlots,
              {
                meta: finalParsed.meta?.raw,
                hook: finalParsed.hook,
                pillars: finalParsed.pillars,
                deepDive: finalParsed.deepDive,
                followUpTrap: finalParsed.followUpTrap,
              },
              'rest_after_hook'
            )
          : null;

        const finalHook = finalMerged ? finalMerged.hook : finalParsed.hook;
        const finalQuickAnswer = finalMerged ? finalMerged.hook : finalParsed.hook;
        const finalPillars = finalMerged ? finalMerged.pillars : finalParsed.pillars;
        const finalDeepDive = finalMerged ? finalMerged.deepDive : finalParsed.deepDive;
        const finalTrap = finalMerged ? finalMerged.followUpTrap : finalParsed.followUpTrap;

        const finalQA: InterviewQAItem = {
          id: qaId,
          sourceMessageId,
          timestamp: now,
          timecode: formatTime(sessionDurationRef.current),
          question: targetQuestion,
          startHook: finalHook,
          quickAnswer: finalQuickAnswer,
          nativeTranslation: null,
          hints: finalPillars.length > 0 ? finalPillars : msg.defaultHints,
          pillars: finalPillars.length > 0 ? finalPillars : undefined,
          tag: '#InterviewQA',
          codeSnippet: finalDeepDive || undefined,
          deepDive: finalDeepDive || undefined,
          followUpTrap: finalTrap,
          isContinuationMerged,
          completedPillarIndices: [],
          activePillarIndex: 0,
          meta: finalParsed.meta || cachedParsedMeta,
          ttftMs: measuredTtft !== undefined ? measuredTtft : Math.round(performance.now() - requestStartMs),
          isStreaming: false,
        };

        commitOrUpdateQA(finalQA);

        if (toastId) {
          toast.success(msg.ready, { id: 'copilot-gen' });
        }

        fetch('/api/ai/interview-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'ADD_OR_UPDATE_QA',
            qa: finalQA,
            activeId:
              isFrozenRef.current || pinnedQAIdRef.current !== null
                ? activeQAIdRef.current
                : finalQA.id,
          }),
        }).catch(() => {});

        return finalQA;
      } else {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 403 && (errData.code === 'TRIAL_LIMIT_REACHED' || errData.error?.includes('Trial limit'))) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('ghostboard:show_paywall'));
          }
          toast.error(errData.error || 'Trial limit reached', { id: 'copilot-gen' });
          discardIgnoredQA();
        } else {
          const fallbackRaw = buildEmergencyCoachingCard(targetQuestion, outputLanguageRef.current);
          const fallbackStructured = parseCopilotStreamChunk(fallbackRaw, true);
          const emergencyQA: InterviewQAItem = {
            id: qaId,
            sourceMessageId,
            timestamp: now,
            timecode: formatTime(sessionDurationRef.current),
            question: targetQuestion,
            startHook: fallbackStructured.hook,
            quickAnswer: fallbackStructured.hook,
            hints: fallbackStructured.pillars.length > 0 ? fallbackStructured.pillars : msg.defaultHints,
            pillars: fallbackStructured.pillars,
            deepDive: fallbackStructured.deepDive || undefined,
            codeSnippet: fallbackStructured.deepDive || undefined,
            followUpTrap: fallbackStructured.followUpTrap,
            isContinuationMerged,
            completedPillarIndices: [],
            activePillarIndex: 0,
            meta: fallbackStructured.meta || cachedParsedMeta,
            tag: '#InterviewQA',
            ttftMs: Math.round(performance.now() - requestStartMs),
            isStreaming: false,
          };
          commitOrUpdateQA(emergencyQA);
          if (toastId) toast.dismiss(toastId);
        }
      }
    } catch (err) {
      activeBatcher?.cancel();
      if (mainStreamAbortRef.current !== streamController) {
        return;
      }
      console.error('Interview copilot error:', err);
      const fallbackRaw = buildEmergencyCoachingCard(targetQuestion, outputLanguageRef.current);
      const fallbackStructured = parseCopilotStreamChunk(fallbackRaw, true);
      if (!qaCommitted) {
        commitOrUpdateQA({
          id: qaId,
          sourceMessageId,
          timestamp: now,
          timecode: formatTime(sessionDurationRef.current),
          question: targetQuestion,
          startHook: fallbackStructured.hook,
          quickAnswer: fallbackStructured.hook,
          hints: fallbackStructured.pillars.length > 0 ? fallbackStructured.pillars : msg.defaultHints,
          pillars: fallbackStructured.pillars,
          deepDive: fallbackStructured.deepDive || undefined,
          codeSnippet: fallbackStructured.deepDive || undefined,
          followUpTrap: fallbackStructured.followUpTrap,
          isContinuationMerged,
          completedPillarIndices: [],
          activePillarIndex: 0,
          meta: fallbackStructured.meta || cachedParsedMeta,
          tag: '#InterviewQA',
          ttftMs: Math.round(performance.now() - requestStartMs),
          isStreaming: false,
        });
      } else {
        setInterviewQAs((prev) =>
          prev.map((q) =>
            q.id === qaId && (!q.quickAnswer || q.isStreaming)
              ? {
                  ...q,
                  startHook: q.startHook || fallbackStructured.hook,
                  quickAnswer: q.quickAnswer || fallbackStructured.hook,
                  hints: q.pillars?.length ? q.pillars : fallbackStructured.pillars,
                  pillars: q.pillars?.length ? q.pillars : fallbackStructured.pillars,
                  deepDive: q.deepDive || fallbackStructured.deepDive || undefined,
                  codeSnippet: q.codeSnippet || fallbackStructured.deepDive || undefined,
                  followUpTrap: q.followUpTrap || fallbackStructured.followUpTrap,
                  meta: q.meta || fallbackStructured.meta || cachedParsedMeta,
                  isStreaming: false,
                }
              : q
          )
        );
      }
      if (toastId) toast.dismiss(toastId);
    } finally {
      activeBatcher?.cancel();
      clearTimeout(streamTimeoutId);
      if (mainStreamAbortRef.current === streamController) {
        mainStreamAbortRef.current = null;
        isCopilotGeneratingRef.current = false;
        setIsCopilotGenerating(false);
        hudBroadcastRef.current?.postMessage({
          type: 'STATUS',
          isProcessing: false,
          isListening: true,
        });
        if (pendingFragmentsRef.current.length > 0 && triggerModeRef.current === 'auto') {
          if (followUpRetryTimerRef.current) {
            clearTimeout(followUpRetryTimerRef.current);
          }
          followUpRetryTimerRef.current = setTimeout(() => {
            followUpRetryTimerRef.current = null;
            void processAggregatedQuestionRef.current();
          }, 500);
        }
      }
    }
  };

  const processAggregatedQuestionRef = useRef(runAggregatedQuestion);
  processAggregatedQuestionRef.current = runAggregatedQuestion;
  const processAggregatedQuestion = useCallback(
    (overrideText?: string, isManualEnter?: boolean, sourceMessageId?: string) =>
      processAggregatedQuestionRef.current(overrideText, isManualEnter, sourceMessageId),
    []
  );

  const handleIncomingTranscript = useCallback((
    text: string,
    isFinal: boolean,
    speechFinal: boolean,
    speaker: 'interviewer' | 'candidate' = 'interviewer',
    sourceMessageId?: string
  ) => {
    if (!text || !text.trim()) return null;
    const clean = deduplicateSttTranscript(text.trim());
    if (!clean) return null;

    const currentMode: ListenIsolationMode = listenModeRef?.current || 'both';
    if (currentMode === 'interviewer_only' && micStreamRef?.current) {
      enforceMicrophoneIsolation('interviewer_only', micStreamRef.current);
    }

    // 🛡️ CRITICAL GUARDRAIL: Only ever process speech from verified 'interviewer' (Tab/Screen audio) for AI questions.
    // Candidate microphone speech is strictly rejected from entering AI question generation!
    if (speaker !== 'interviewer' || currentMode === 'mic_only') {
      if (currentMode === 'interviewer_only') {
        return null;
      }
      // Acoustic Echo Gate: suppress candidate mic bleed if interlocutor had active speech within the last 250ms
      if (Date.now() - lastInterviewerSpeechTimeRef.current <= 250) {
        return null;
      }
      // 🎤 Live Voice Karaoke: match candidate spoken words against active AI pillars
      const activeQA = interviewQAsRef.current.find(
        (q) => q.id === (activeQAIdRef.current || interviewQAsRef.current[0]?.id)
      );
      const pillars = activeQA?.hints || activeQA?.pillars;
      if (activeQA && Array.isArray(pillars) && pillars.length > 0) {
        const tracker = matchSpokenTranscriptToPillars(
          clean,
          pillars,
          activeQA.completedPillarIndices || []
        );
        const hasNewCompletion =
          tracker.completedIndices.length !== (activeQA.completedPillarIndices || []).length ||
          tracker.activeIndex !== activeQA.activePillarIndex;

        if (hasNewCompletion) {
          const updatedQA: InterviewQAItem = {
            ...activeQA,
            completedPillarIndices: tracker.completedIndices,
            activePillarIndex: tracker.activeIndex,
          };
          setInterviewQAs((prev) => prev.map((q) => (q.id === activeQA.id ? updatedQA : q)));
          hudBroadcastRef.current?.postMessage({
            type: 'NEW_QA',
            qa: updatedQA,
          });
          fetch('/api/ai/interview-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'ADD_OR_UPDATE_QA',
              qa: updatedQA,
              activeId: activeQAIdRef.current || activeQA.id,
            }),
          }).catch(() => {});
        }
      }
      return null;
    }

    const speechNow = Date.now();
    lastInterviewerSpeechTimeRef.current = speechNow;

    // Task 3.3: If the speaker resumes talking within 1500ms after a short pause, abort the premature in-flight stream
    if (
      isCopilotGeneratingRef.current &&
      lastQATimestampRef.current > 0 &&
      speechNow - lastQATimestampRef.current <= 1500
    ) {
      abortInFlight();
    }

    // Feed unified turn accumulator FIRST (always cancels pending settle timers when new tokens arrive)
    const acc = turnAccumulatorRef.current;
    const ingestResult = acc
      ? acc.ingest(clean, isFinal, speechFinal, sourceMessageId, speechNow)
      : null;

    if (!isFinal && !speechFinal) {
      // Speculative Hook Prefetch Engine during Interim Speech (skip on Free plan)
      if (userPlanRef?.current === 'free') {
        return null;
      }
      const activePrefix = acc ? accumulateUtteranceSegments([acc.getActiveTurnText()], clean) : clean;
      const normalizedInterim = normalizeTechnicalSpeech(activePrefix);
      const interimWords = normalizedInterim.split(/\s+/).filter(Boolean);
      if (interimWords.length >= 6 && !isCopilotGeneratingRef.current) {
        const interimEval = evaluateSpeechIntent(
          normalizedInterim,
          acc?.getStoryContextText(speechNow) || interviewerStoryBufferRef.current,
          200
        );
        if (interimEval.decision === 'TRIGGER_NOW' && interimEval.score >= 50) {
          const candidateQuestion = interimEval.normalizedQuestion || normalizedInterim;
          const activeInFlight = speculativeInFlightQuestionRef.current;
          const cachedEntry = speculativeHookCacheRef.current;
          const alreadyValidInFlight =
            activeInFlight && isSpeculativeHookValid(activeInFlight, candidateQuestion);
          const alreadyValidCached =
            cachedEntry &&
            Date.now() - cachedEntry.createdAt < SPECULATIVE_CACHE_TTL_MS &&
            isSpeculativeHookValid(cachedEntry.interimQuestion, candidateQuestion);

          if (!alreadyValidInFlight && !alreadyValidCached) {
            clearSpeculativeDebounce();
            speculativeDebounceRef.current = setTimeout(() => {
              void startSpeculativeHookPrefetch(candidateQuestion);
            }, SPECULATIVE_DEBOUNCE_MS);
          }
        }
      }
      return null;
    }

    // Keep legacy refs mirrored for external readers
    interviewerStoryBufferRef.current = acc?.getStoryContextText(speechNow) || '';
    if (acc && triggerModeRef.current === 'enter') {
      const curr = acc.getActiveTurnText();
      pendingFragmentsRef.current = curr ? [curr] : [];
    }

    if (ingestResult?.status === 'accumulating_mid_turn') {
      // Mid-turn isFinal && !speechFinal: wait for speaker to finish their sentence
      return {
        decision: 'WAIT_FOR_COMPLETION' as const,
        evaluation: {
          decision: 'WAIT_FOR_COMPLETION' as const,
          score: 0,
          normalizedQuestion: acc?.getActiveTurnText() || clean,
          reason: 'mid_turn_buffering',
          recommendedWaitMs: 1150,
        },
      };
    }

    const evaluation = ingestResult?.evaluation;
    if (!evaluation) return null;

    if (evaluation.decision === 'IGNORE_NOISE') {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      abortSpeculativePrefetch();
      return { decision: 'IGNORE_NOISE' as const, evaluation, guardrailToken: '<<<IGNORE>>>' as const };
    }

    if (evaluation.decision === 'WAIT_FOR_COMPLETION') {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      return { decision: 'WAIT_FOR_COMPLETION' as const, evaluation };
    }

    return { decision: 'TRIGGER_NOW' as const, evaluation };
  }, [abortInFlight, abortSpeculativePrefetch, clearSpeculativeDebounce, hudBroadcastRef, listenModeRef, micStreamRef, startSpeculativeHookPrefetch, triggerModeRef, userPlanRef]);

  handleTurnQuestionReadyRef.current = (targetQuestion: string, srcMsgId?: string) => {
    const now = Date.now();
    interviewerStoryClausesRef.current = [];
    interviewerStoryBufferRef.current = '';
    clearSpeculativeDebounce();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (triggerModeRef.current === 'auto') {
      const elapsedSinceLastAuto = now - lastAutoVoiceTriggerTimeRef.current;
      const isShortPauseContinuation =
        lastQATimestampRef.current > 0 &&
        now - lastQATimestampRef.current <= 1500 &&
        interviewQAsRef.current.length > 0 &&
        mergeContinuationQuestion(interviewQAsRef.current[0].question, targetQuestion).addedConstraint;

      if (isShortPauseContinuation) {
        pendingFragmentsRef.current = [];
        abortInFlight();
      } else if (elapsedSinceLastAuto < 2200 || isCopilotGeneratingRef.current) {
        pendingFragmentsRef.current = [targetQuestion];
        if (!isCopilotGeneratingRef.current) {
          const waitMs = Math.max(150, 2200 - elapsedSinceLastAuto);
          if (followUpRetryTimerRef.current) clearTimeout(followUpRetryTimerRef.current);
          followUpRetryTimerRef.current = setTimeout(() => {
            followUpRetryTimerRef.current = null;
            void processAggregatedQuestion(undefined, false, srcMsgId);
          }, waitMs);
        }
        return;
      } else {
        pendingFragmentsRef.current = [];
      }
      lastAutoVoiceTriggerTimeRef.current = now;
      void processAggregatedQuestion(targetQuestion, false, srcMsgId);
    } else {
      pendingFragmentsRef.current = [targetQuestion];
    }
  };

  const handleUtteranceEnd = useCallback(() => {
    turnAccumulatorRef.current?.handleUtteranceEnd();
  }, []);

  const resetTurnState = useCallback(() => {
    turnAccumulatorRef.current?.reset();
    pendingFragmentsRef.current = [];
    interviewerStoryBufferRef.current = '';
    interviewerStoryClausesRef.current = [];
    pinnedQAIdRef.current = null;
    setPinnedQAId(null);
    pendingNewCountRef.current = 0;
    setPendingNewCount(0);
  }, []);

  const handleManualEnterTrigger = useCallback((liveTranscript: string) => {
    const msg = getMsg(outputLanguageRef.current);
    if (isCopilotGeneratingRef.current) {
      toast.info(msg.busy, { id: 'copilot-busy' });
      return;
    }

    const flushed = turnAccumulatorRef.current?.flushManual(liveTranscript) || '';
    const storyTexts = interviewerStoryClausesRef.current.map((c) => c.text);
    const combinedText =
      flushed ||
      accumulateUtteranceSegments([
        ...storyTexts,
        ...pendingFragmentsRef.current,
        ...(liveTranscript && liveTranscript.trim() ? [liveTranscript.trim()] : []),
      ]);

    if (!combinedText || combinedText.length < 3 || isFillerOrNoise(combinedText)) {
      toast.info(msg.noTranscript, {
        id: 'no-transcript-enter',
      });
      return;
    }

    interviewerStoryClausesRef.current = [];
    interviewerStoryBufferRef.current = '';
    processAggregatedQuestionRef.current(combinedText, true);
  }, [outputLanguageRef]);

  const runRefineQA = async (
    qaId: string,
    refinement: 'under_the_hood' | 'code' | 'shorter' | 're_angle' | 'simpler'
  ) => {
    const existing = interviewQAsRef.current.find((q) => q.id === qaId);
    if (!existing) return;

    const msg = getMsg(outputLanguageRef.current);
    const labels: Record<string, string> = msg.refineLabels;

    const modifierMap: Record<string, string> = {
      under_the_hood: 'more_technical',
      code: 'code',
      shorter: 'shorter',
      re_angle: 're_angle',
      simpler: 'simpler',
    };
    const directorModifier = modifierMap[refinement] || 'normal';
    const slotMode = resolvePatchSlotForModifier(directorModifier);

    const existingSlots: StructuredAnswerSlots = {
      meta: existing.meta?.raw,
      hook: existing.startHook || existing.quickAnswer || '',
      pillars: existing.pillars || existing.hints || [],
      deepDive: existing.codeSnippet || existing.deepDive || '',
      followUpTrap: existing.followUpTrap,
    };

    if (refineAbortRef.current) {
      refineAbortRef.current.abort();
    }
    const controller = new AbortController();
    refineAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    const isSuperseded = () => refineAbortRef.current !== controller;

    // Idea #4: Surgical Slot Patching — keep existing answer frozen in state (no UI wipe or jump)
    setPatchingSlotMap((prev) => ({ ...prev, [qaId]: slotMode }));
    const streamingPlaceholderQA: InterviewQAItem = {
      ...existing,
      isStreaming: true,
    };
    setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? streamingPlaceholderQA : q)));
    hudBroadcastRef.current?.postMessage({ type: 'NEW_QA', qa: streamingPlaceholderQA });
    toast.loading(labels[refinement] || msg.updating, { id: 'copilot-refine' });

    const clearPatching = () => {
      setPatchingSlotMap((prev) => {
        if (!(qaId in prev)) return prev;
        const next = { ...prev };
        delete next[qaId];
        return next;
      });
    };

    const restore = () => {
      if (isSuperseded()) return;
      clearPatching();
      setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? existing : q)));
      hudBroadcastRef.current?.postMessage({ type: 'NEW_QA', qa: existing });
    };

    const recentHistory = buildRecentHistory();
    let activeRefineBatcher: StreamUiBatcher | null = null;

    try {
      const res = await fetch('/api/ai/dual-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ghostboard-client': 'studio-session',
        },
        signal: controller.signal,
        body: JSON.stringify({
          question: existing.question,
          history: recentHistory,
          directorModifier,
          patchSlot: slotMode,
          outputLanguage: outputLanguageRef.current.startsWith('bilingual')
            ? 'bilingual'
            : outputLanguageRef.current,
          helperLanguage: outputLanguageRef.current === 'bilingual_ru' ? 'ru' : 'uk',
          candidateProfile: candidateProfileRef.current,
          isConcise: isConciseRef.current,
        }),
      });

      if (res.ok && res.body) {
        let accumulatedText = '';
        let ignoredByGuardrail = false;
        let hasFlushedFirstRefine = false;
        let lastRefineFingerprint = '';

        const flushRefineState = () => {
          if (isSuperseded()) return;
          const parsed = parseCopilotStreamChunk(accumulatedText, false);
          if (parsed.ignored) {
            ignoredByGuardrail = true;
            return;
          }
          if (!parsed.hasVisibleContent) return;

          const incomingSlots: StructuredAnswerSlots = {
            meta: parsed.meta?.raw,
            hook: parsed.hook,
            pillars: parsed.pillars,
            deepDive: parsed.deepDive,
            followUpTrap: parsed.followUpTrap,
          };
          const merged = mergeSurgicalAnswerSlots(existingSlots, incomingSlots, slotMode);
          const resolvedHook = merged.hook;
          const resolvedPillars =
            merged.pillars.length > 0 ? merged.pillars : slotMode === 'full' ? existing.hints : [];

          const fingerprint = `${resolvedHook}\0${resolvedPillars.join('\x01')}\0${merged.deepDive}\0${merged.followUpTrap?.question ?? ''}\0${merged.followUpTrap?.answer ?? ''}\0${parsed.meta?.raw ?? ''}`;
          if (fingerprint === lastRefineFingerprint) {
            return;
          }
          lastRefineFingerprint = fingerprint;

          const updatedQA: InterviewQAItem = {
            ...existing,
            startHook: resolvedHook,
            quickAnswer: resolvedHook,
            hints: resolvedPillars.length > 0 ? resolvedPillars : existing.hints,
            pillars: merged.pillars.length > 0 ? merged.pillars : existing.pillars,
            codeSnippet: merged.deepDive || undefined,
            deepDive: merged.deepDive || undefined,
            followUpTrap: merged.followUpTrap,
            meta: parsed.meta || existing.meta,
            isStreaming: true,
          };
          setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? updatedQA : q)));
          hudBroadcastRef.current?.postMessage({ type: 'NEW_QA', qa: updatedQA });
        };

        const refineBatcher = createStreamUiBatcher(flushRefineState, STREAM_UI_BATCH_MS);
        activeRefineBatcher = refineBatcher;

        await consumeDualStreamSSE(res.body, {
          onChunk: (chunkText) => {
            if (isSuperseded()) {
              refineBatcher.cancel();
              return 'stop';
            }
            accumulatedText += chunkText;
            if (isIgnoreControlResponse(accumulatedText, false)) {
              ignoredByGuardrail = true;
              refineBatcher.cancel();
              return 'stop';
            }
            if (!hasFlushedFirstRefine) {
              const firstParsed = parseCopilotStreamChunk(accumulatedText, false);
              if (firstParsed.ignored) {
                ignoredByGuardrail = true;
                refineBatcher.cancel();
                return 'stop';
              }
              if (!firstParsed.hasVisibleContent) return;
              hasFlushedFirstRefine = true;
              refineBatcher.schedule(true);
              return;
            }
            refineBatcher.schedule(false);
          },
        });

        refineBatcher.cancel();
        if (isSuperseded()) return;

        const finalParsed = parseCopilotStreamChunk(accumulatedText, true);
        if (ignoredByGuardrail || finalParsed.ignored || !finalParsed.hasVisibleContent) {
          restore();
          toast.dismiss('copilot-refine');
          return;
        }

        const finalIncoming: StructuredAnswerSlots = {
          meta: finalParsed.meta?.raw,
          hook: finalParsed.hook,
          pillars: finalParsed.pillars,
          deepDive: finalParsed.deepDive,
          followUpTrap: finalParsed.followUpTrap,
        };
        const finalMerged = mergeSurgicalAnswerSlots(existingSlots, finalIncoming, slotMode);

        const finalQA: InterviewQAItem = {
          ...existing,
          timestamp: Date.now(),
          startHook: finalMerged.hook || existing.startHook,
          quickAnswer: finalMerged.hook || existing.quickAnswer,
          hints: finalMerged.pillars.length > 0 ? finalMerged.pillars : existing.hints,
          pillars: finalMerged.pillars.length > 0 ? finalMerged.pillars : existing.pillars,
          codeSnippet: finalMerged.deepDive || undefined,
          deepDive: finalMerged.deepDive || undefined,
          followUpTrap: finalMerged.followUpTrap,
          meta: finalParsed.meta || existing.meta,
          isStreaming: false,
        };
        clearPatching();
        setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? finalQA : q)));
        hudBroadcastRef.current?.postMessage({ type: 'NEW_QA', qa: finalQA });
        fetch('/api/ai/interview-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ADD_OR_UPDATE_QA', qa: finalQA, activeId: finalQA.id }),
        }).catch(() => {});
        toast.success(msg.refined, { id: 'copilot-refine' });
        return;
      }

      // Fallback to legacy endpoint if dual-stream not ok
      const legacyRes = await fetch('/api/ai/interview-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: existing.question,
          existingQA: existing,
          history: recentHistory,
          refinement,
          locale: speechLanguageRef.current,
          outputLanguage: outputLanguageRef.current.startsWith('bilingual')
            ? 'bilingual'
            : outputLanguageRef.current,
          helperLanguage: outputLanguageRef.current === 'bilingual_ru' ? 'ru' : 'uk',
          candidateProfile: candidateProfileRef.current,
          isConcise: isConciseRef.current,
          sessionMode: sessionModeRef.current,
        }),
      });

      if (isSuperseded()) return;

      const data = legacyRes.ok ? await legacyRes.json().catch(() => null) : null;
      if (data && data.quickAnswer) {
        const legacyMerged = mergeSurgicalAnswerSlots(
          existingSlots,
          {
            hook: data.startHook || data.quickAnswer || '',
            pillars: Array.isArray(data.hints) ? data.hints : [],
            deepDive: data.codeSnippet || '',
            followUpTrap: existing.followUpTrap,
          },
          slotMode
        );
        const finalQA: InterviewQAItem = {
          ...existing,
          timestamp: Date.now(),
          question: data.question || existing.question,
          startHook: legacyMerged.hook,
          quickAnswer: legacyMerged.hook,
          hints: legacyMerged.pillars.length > 0 ? legacyMerged.pillars : existing.hints,
          pillars: legacyMerged.pillars.length > 0 ? legacyMerged.pillars : existing.pillars,
          codeSnippet: legacyMerged.deepDive || undefined,
          deepDive: legacyMerged.deepDive || undefined,
          deliveryTip: data.deliveryTip || existing.deliveryTip,
          tag: data.tag || existing.tag,
          confidenceScore: data.confidenceScore ?? existing.confidenceScore,
          docReference: data.docReference || existing.docReference,
          isStreaming: false,
        };
        clearPatching();
        setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? finalQA : q)));
        hudBroadcastRef.current?.postMessage({ type: 'NEW_QA', qa: finalQA });
        fetch('/api/ai/interview-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ADD_OR_UPDATE_QA', qa: finalQA, activeId: finalQA.id }),
        }).catch(() => {});
        toast.success(msg.refined, { id: 'copilot-refine' });
      } else {
        restore();
        toast.error(msg.refineFailed, { id: 'copilot-refine' });
      }
    } catch (err) {
      activeRefineBatcher?.cancel();
      if (isSuperseded()) return;
      console.error('Failed to refine answer:', err);
      restore();
      toast.error(msg.refineFailed, { id: 'copilot-refine' });
    } finally {
      activeRefineBatcher?.cancel();
      clearTimeout(timeoutId);
      if (refineAbortRef.current === controller) {
        refineAbortRef.current = null;
      }
    }
  };

  const handleRefineQARef = useRef(runRefineQA);
  handleRefineQARef.current = runRefineQA;
  const handleRefineQA = useCallback(
    (qaId: string, refinement: 'under_the_hood' | 'code' | 'shorter' | 're_angle' | 'simpler') =>
      handleRefineQARef.current(qaId, refinement),
    []
  );

  const togglePillarCompletion = useCallback((qaId: string, pillarIndex: number) => {
    setInterviewQAs((prev) =>
      prev.map((qa) => {
        if (qa.id !== qaId) return qa;
        const currentCompleted = new Set(qa.completedPillarIndices || []);
        if (currentCompleted.has(pillarIndex)) {
          currentCompleted.delete(pillarIndex);
        } else {
          currentCompleted.add(pillarIndex);
        }
        const updatedCompleted = Array.from(currentCompleted).sort((a, b) => a - b);
        const totalPillars = (qa.hints || qa.pillars || []).length;
        let nextActive = 0;
        for (let i = 0; i < totalPillars; i++) {
          if (!currentCompleted.has(i)) {
            nextActive = i;
            break;
          }
        }
        const updated: InterviewQAItem = {
          ...qa,
          completedPillarIndices: updatedCompleted,
          activePillarIndex: nextActive,
        };
        hudBroadcastRef.current?.postMessage({
          type: 'NEW_QA',
          qa: updated,
        });
        fetch('/api/ai/interview-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'ADD_OR_UPDATE_QA',
            qa: updated,
            activeId: activeQAIdRef.current || qa.id,
          }),
        }).catch(() => {});
        return updated;
      })
    );
  }, [hudBroadcastRef]);

  const handleExplainLine = useCallback(
    async (qaId: string, lineIndex: number, lineText: string) => {
      const qa = interviewQAsRef.current.find((q) => q.id === qaId);
      if (!qa || !lineText || !lineText.trim()) return;
      const existingExplain = qa.lineExplanations?.[lineIndex];
      const errMsg = getExplainLineErrorMessage(outputLanguageRef.current);
      if (
        existingExplain &&
        existingExplain !== getExplainLineErrorMessage('uk') &&
        existingExplain !== getExplainLineErrorMessage('ru') &&
        existingExplain !== getExplainLineErrorMessage('en')
      ) {
        return;
      }

      const pendingQA: InterviewQAItem = {
        ...qa,
        lineExplanations: {
          ...(qa.lineExplanations || {}),
          [lineIndex]: '⚡ Генерую пояснення рядка (explain_line)...',
        },
      };
      setInterviewQAs((prev) => prev.map((q) => (q.id === qaId ? pendingQA : q)));

      const explainController = new AbortController();
      const explainTimeoutId = setTimeout(() => explainController.abort(), 12_000);
      try {
        const res = await fetch('/api/ai/dual-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-ghostboard-client': 'studio-session',
          },
          signal: explainController.signal,
          body: JSON.stringify({
            question: `Поясни цей рядок коду: "${lineText.trim()}". Надай 2 стислих речення: суть та часову/просторову складність.`,
            directorModifier: 'explain_line',
            outputLanguage: outputLanguageRef.current.startsWith('bilingual')
              ? 'bilingual'
              : outputLanguageRef.current,
          }),
        });

        if (res.ok && res.body) {
          let accumulated = '';
          await consumeDualStreamSSE(res.body, {
            onChunk: (chunkText) => {
              accumulated += chunkText;
            },
          });
          const parsedExplain = parseCopilotStreamChunk(accumulated, true);
          const explanation = parsedExplain.ignored
            ? ''
            : (
                parsedExplain.hook ||
                stripControlTagsAndPartialDelimiters(accumulated).slice(0, 600)
              ).trim();

          if (explanation) {
            setInterviewQAs((prev) =>
              prev.map((q) => {
                if (q.id !== qaId) return q;
                return {
                  ...q,
                  lineExplanations: {
                    ...(q.lineExplanations || {}),
                    [lineIndex]: explanation,
                  },
                };
              })
            );
            return;
          }
        }
      } catch {
        // Handled cleanly below with honest user-facing retry message
      } finally {
        clearTimeout(explainTimeoutId);
      }

      toast.error(errMsg, { id: `explain-line-err-${lineIndex}` });
      setInterviewQAs((prev) =>
        prev.map((q) => {
          if (q.id !== qaId) return q;
          return {
            ...q,
            lineExplanations: {
              ...(q.lineExplanations || {}),
              [lineIndex]: errMsg,
            },
          };
        })
      );
    },
    [outputLanguageRef]
  );

  const isViewingHistory = Boolean(
    pinnedQAId && interviewQAs[0]?.id && pinnedQAId !== interviewQAs[0].id
  );

  return {
    interviewQAs,
    setInterviewQAs,
    activeQAId,
    setActiveQAId,
    activeQAIdRef,
    pinnedQAId,
    pinnedQAIdRef,
    isViewingHistory,
    selectQA,
    returnToLive,
    handleUtteranceEnd,
    resetTurnState,
    isCopilotGenerating,
    isCopilotGeneratingRef,
    pendingFragmentsRef,
    interviewerStoryBufferRef,
    debounceTimerRef,
    processAggregatedQuestion,
    handleManualEnterTrigger,
    handleRefineQA,
    handleIncomingTranscript,
    pendingNewCount,
    setPendingNewCount,
    pendingNewCountRef,
    togglePillarCompletion,
    handleExplainLine,
    speculativeHitMap,
    patchingSlotMap,
    speculativeHookCacheRef,
    abortInFlight,
    lastInterviewerSpeechTimeRef,
  };
}
