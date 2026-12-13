/**
 * Shared Gemini API Client with model fallback and robust error handling.
 */
import { logger } from './logger';
import { BoundedCache } from './boundedCache';

const log = logger.child({ component: 'geminiApi' });

export const FLASH_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

export const PRO_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-pro-preview',
  'gemini-flash-latest',
];

interface GeminiCandidatePart {
  text?: string;
  thought?: boolean;
}

interface GeminiCandidateLike {
  content?: {
    parts?: GeminiCandidatePart[];
  };
}

export function extractGeminiTextFromCandidate(candidate: GeminiCandidateLike | undefined): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  if (parts.length === 1) {
    const first = parts[0];
    return first && !first.thought ? first.text ?? '' : '';
  }
  let text = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part && !part.thought && part.text) {
      text += part.text;
    }
  }
  return text;
}

export const HEDGE_STAGGER_MS = 900;

/** In-process cache of models that rejected thinkingConfig to avoid repeated 400 retries */
export const modelsRejectingThinking = new Set<string>();

/** Model health tracking for low-latency smart routing */
interface ModelHealth {
  demotedUntil: number;
  lastLatencyMs?: number;
}
const modelHealthMap = new BoundedCache<string, ModelHealth>({
  maxEntries: 128,
  ttlMs: 10 * 60 * 1000,
});
let preferredFastModel: string | null = null;

export const MODEL_DEMOTION_TTL_MS = 60 * 1000; // 1-minute demotion on repeated errors

// In-memory Circuit Breaker: short 8s cooldown on 429/503 and 120s on 404
export const CIRCUIT_BREAKER_429_503_TTL_MS = 8_000;
export const CIRCUIT_BREAKER_404_TTL_MS = 120_000;
export const CIRCUIT_BREAKER_TTL_MS = 8_000;
const circuitBreakerMap = new BoundedCache<string, number>({
  maxEntries: 128,
  ttlMs: 10 * 60 * 1000,
});

export function isModelCircuitBroken(model: string): boolean {
  const deadUntil = circuitBreakerMap.get(model);
  return !!deadUntil && Date.now() < deadUntil;
}

export function tripModelCircuitBreaker(model: string, ttlMs: number = CIRCUIT_BREAKER_TTL_MS): void {
  circuitBreakerMap.set(model, Date.now() + ttlMs);
  modelHealthMap.set(model, {
    demotedUntil: Date.now() + ttlMs,
  });
  if (preferredFastModel === model) {
    preferredFastModel = null;
  }
}

export function resetModelCircuitBreaker(): void {
  circuitBreakerMap.clear();
}

export function getPreferredFastModel(): string | null {
  return preferredFastModel;
}

export function recordModelSuccess(model: string, latencyMs?: number): void {
  preferredFastModel = model;
  circuitBreakerMap.delete(model);
  modelHealthMap.set(model, { demotedUntil: 0, lastLatencyMs: latencyMs });
}

export function recordModelFailure(model: string): void {
  modelHealthMap.set(model, {
    demotedUntil: Date.now() + MODEL_DEMOTION_TTL_MS,
  });
  if (preferredFastModel === model) {
    preferredFastModel = null;
  }
}

export function resetModelHealth(): void {
  modelHealthMap.clear();
  circuitBreakerMap.clear();
  modelsRejectingThinking.clear();
  preferredFastModel = null;
}

export function getPrioritizedModels(pool: string[] = FLASH_MODELS): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const demoted: string[] = [];

  for (const m of pool) {
    if (isModelCircuitBroken(m)) {
      demoted.push(m);
      continue;
    }
    const health = modelHealthMap.get(m);
    if (health && health.demotedUntil > now) {
      demoted.push(m);
    } else {
      healthy.push(m);
    }
  }

  // Never-Dead Cooldown Bypass: if every model is circuit-broken or demoted, clear and return pool
  if (healthy.length === 0 && pool.length > 0) {
    resetModelHealth();
    return [...pool];
  }

  // If preferredFastModel is set, healthy, and not circuit-broken, move it to the very front
  if (preferredFastModel && healthy.includes(preferredFastModel) && !isModelCircuitBroken(preferredFastModel)) {
    const idx = healthy.indexOf(preferredFastModel);
    healthy.splice(idx, 1);
    healthy.unshift(preferredFastModel);
  }

  return [...healthy, ...demoted];
}

const QUOTE_EDGE_REGEX = /^["']|["']$/g;
const GEMINI_3_REGEX = /gemini-3/i;

function normalizeEnvApiKey(rawKey: string | undefined): string | null {
  if (!rawKey) return null;
  let clean = rawKey.trim();
  const eqIdx = clean.lastIndexOf('=');
  if (eqIdx !== -1) {
    clean = clean.slice(eqIdx + 1).trim() || clean;
  }
  clean = clean.replace(QUOTE_EDGE_REGEX, '').trim();
  return clean || null;
}

let cachedRawGeminiKey: string | undefined;
let cachedCleanGeminiKey: string | null = null;

export function getCleanGeminiKey(): string | null {
  const rawKey = process.env.GEMINI_API_KEY;
  if (rawKey === cachedRawGeminiKey) {
    return cachedCleanGeminiKey;
  }
  cachedRawGeminiKey = rawKey;
  cachedCleanGeminiKey = normalizeEnvApiKey(rawKey);
  return cachedCleanGeminiKey;
}

let cachedRawGroqKey: string | undefined;
let cachedCleanGroqKey: string | null = null;

export function getCleanGroqKey(): string | null {
  const rawKey = process.env.GROQ_API_KEY;
  if (rawKey === cachedRawGroqKey) {
    return cachedCleanGroqKey;
  }
  cachedRawGroqKey = rawKey;
  cachedCleanGroqKey = normalizeEnvApiKey(rawKey);
  return cachedCleanGroqKey;
}

export interface GeminiCallOptions {
  apiKey?: string;
  models?: string[];
  systemInstruction?: string;
  contents?: unknown[];
  prompt?: string;
  generationConfig?: Record<string, unknown>;
  /** Per-model request timeout in ms (default 6000). Lower = faster failover. */
  timeoutMs?: number;
  /** Disable thinking budget / use lowest safe thinking level (default: true for flash models) */
  zeroThinkingBudget?: boolean;
  /** Optional external abort signal for fast request cancellation */
  signal?: AbortSignal;
}

export function doesModelSupportThinkingBudget(model: string): boolean {
  if (!model) return false;
  const lower = model.toLowerCase();
  if (modelsRejectingThinking.has(model)) return false;
  if (lower.includes('lite') || lower.includes('-pro') || lower.includes('pro-')) return false;
  return true;
}

function getLowestSafeThinkingConfig(model: string): Record<string, unknown> {
  // Gemini 3.x models reject thinkingLevel:'minimal' on some endpoints (e.g. 3.8 Flash)
  // and deprecate thinkingBudget in favor of thinkingLevel: 'low'.
  if (GEMINI_3_REGEX.test(model)) {
    return { thinkingLevel: 'low' };
  }
  return { thinkingBudget: 0 };
}

function sanitizeGenerationConfigForModel(
  model: string,
  rawConfig: Record<string, unknown>,
  options?: { zeroThinkingBudget?: boolean; simplified?: boolean }
): Record<string, unknown> {
  const cfg: Record<string, unknown> = { ...rawConfig };

  if (
    cfg.thinkingConfig &&
    typeof cfg.thinkingConfig === 'object' &&
    (cfg.thinkingConfig as Record<string, unknown>).thinkingLevel === 'minimal'
  ) {
    const { thinkingLevel: _ignored, ...restThinking } = cfg.thinkingConfig as Record<string, unknown>;
    if (Object.keys(restThinking).length > 0) {
      cfg.thinkingConfig = restThinking;
    } else {
      delete cfg.thinkingConfig;
    }
  }

  if (options?.simplified || !doesModelSupportThinkingBudget(model)) {
    delete cfg.thinkingConfig;
  } else if (options?.zeroThinkingBudget !== false) {
    if (!cfg.thinkingConfig) {
      cfg.thinkingConfig = getLowestSafeThinkingConfig(model);
    } else if (GEMINI_3_REGEX.test(model) && typeof cfg.thinkingConfig === 'object') {
      const tc = cfg.thinkingConfig as Record<string, unknown>;
      if (tc.thinkingBudget === 0 && !tc.thinkingLevel) {
        cfg.thinkingConfig = { thinkingLevel: 'low' };
      }
    }
  }

  return cfg;
}

export function getFastStreamingGenerationConfig(
  modelOrTokens: string | number = 'gemini-3.8-flash',
  maybeTokens?: number
): Record<string, unknown> {
  const isLegacyNumber = typeof modelOrTokens === 'number';
  const model = isLegacyNumber ? 'gemini-3.8-flash' : modelOrTokens;
  const maxTokens = isLegacyNumber ? modelOrTokens : (maybeTokens ?? 850);
  const cfg: Record<string, unknown> = {
    temperature: isLegacyNumber ? 0.25 : 0.3,
    maxOutputTokens: maxTokens,
  };
  if (typeof model === 'string' && doesModelSupportThinkingBudget(model)) {
    cfg.thinkingConfig = getLowestSafeThinkingConfig(model);
  }
  return cfg;
}

export interface GeminiCallResult {
  ok: boolean;
  modelUsed?: string;
  data?: unknown;
  text?: string;
  error?: string;
  isQuotaError?: boolean;
  isDeniedError?: boolean;
}

export const GEMINI_OVERALL_DEADLINE_MS = 12_000;

export async function callGeminiWithFallback(options: GeminiCallOptions): Promise<GeminiCallResult> {
  if (options.signal?.aborted) {
    return {
      ok: false,
      error: 'Request aborted',
    };
  }

  const apiKey = (options.apiKey || '').trim() || getCleanGeminiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is not configured in .env.local',
    };
  }

  const prioritized = getPrioritizedModels(options.models || FLASH_MODELS);
  let unbroken = prioritized.filter((m) => !isModelCircuitBroken(m));

  // Never-Dead Cooldown Bypass: if all models in cascade are cooling down, reset and force live request
  if (unbroken.length === 0) {
    log.warn('All models on cooldown, clearing cooldown state and forcing live request (Never-Dead Cooldown Bypass)');
    resetModelCircuitBreaker();
    unbroken = prioritized;
  }
  const modelsToTry = unbroken;

  let lastError = 'No models available';
  let isQuota = false;
  let isDenied = false;
  let isInvalidKey = false;
  let isPrepayDepleted = false;

  const overallBudget = Math.max(GEMINI_OVERALL_DEADLINE_MS, (options.timeoutMs || 0) * 2);
  const deadline = Date.now() + overallBudget;

  // Hoist loop-invariant request payloads and headers across model fallback iterations
  const contentsPayload =
    options.contents || (options.prompt ? [{ role: 'user', parts: [{ text: options.prompt }] }] : []);
  const systemInstructionObj = options.systemInstruction
    ? { parts: [{ text: options.systemInstruction }] }
    : undefined;
  const requestHeaders = {
    'Content-Type': 'application/json',
    'x-goog-api-key': apiKey,
  };
  const buildRequestBody = (gCfg: Record<string, unknown>) =>
    JSON.stringify(
      systemInstructionObj
        ? { systemInstruction: systemInstructionObj, contents: contentsPayload, generationConfig: gCfg }
        : { contents: contentsPayload, generationConfig: gCfg }
    );

  for (const model of modelsToTry) {
    if (options.signal?.aborted) {
      lastError = 'Request aborted';
      break;
    }

    const now = Date.now();
    if (now >= deadline) {
      log.warn(`Overall Gemini fallback deadline (${overallBudget}ms) reached`);
      break;
    }

    const remainingTime = deadline - now;
    if (remainingTime <= 0) break;
    const baseTimeout =
      options.timeoutMs !== undefined
        ? modelsToTry.length > 1 && model === 'gemini-3.8-flash' && options.timeoutMs <= 2500
          ? Math.min(options.timeoutMs, 1400)
          : options.timeoutMs
        : 6000;
    const timeoutMs = Math.min(baseTimeout, remainingTime);
    if (remainingTime < 50) break;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const genConfig = sanitizeGenerationConfigForModel(
        model,
        {
          temperature: 0.25,
          maxOutputTokens: 1024,
          ...(options.generationConfig || {}),
        },
        { zeroThinkingBudget: options.zeroThinkingBudget }
      );

      let res = await fetch(url, {
        method: 'POST',
        headers: requestHeaders,
        body: buildRequestBody(genConfig),
        signal: controller.signal,
      });

      if (
        !res.ok &&
        res.status === 400 &&
        (genConfig.thinkingConfig || genConfig.topP !== undefined || genConfig.topK !== undefined)
      ) {
        let errBody = '';
        try {
          errBody = await res.text();
        } catch {}
        const isDeadKey = errBody.includes('API_KEY_INVALID') || errBody.includes('API key not valid');
        if (!isDeadKey) {
          if (genConfig.thinkingConfig) {
            modelsRejectingThinking.add(model);
          }
          delete genConfig.thinkingConfig;
          delete genConfig.topP;
          delete genConfig.topK;
          res = await fetch(url, {
            method: 'POST',
            headers: requestHeaders,
            body: buildRequestBody(genConfig),
            signal: controller.signal,
          });
        }
      }

      if (res.ok) {
        // P1-4: Read full response body BEFORE clearing timeout to prevent hanging on stalled body
        const data = (await res.json()) as {
          promptFeedback?: { blockReason?: string };
          candidates?: Array<{
            finishReason?: string;
            content?: {
              parts?: Array<{ text?: string }>;
            };
          }>;
        };
        clearTimeout(timeoutId);

        const blockReason = data?.promptFeedback?.blockReason;
        if (blockReason) {
          log.warn(`Model ${model} prompt blocked: ${blockReason}. Trying fallback model...`);
          lastError = `Prompt blocked: ${blockReason}`;
          continue;
        }

        const candidate = data?.candidates?.[0];
        const finishReason = candidate?.finishReason;
        const text = extractGeminiTextFromCandidate(candidate);

        if (!text || text.trim() === '') {
          log.warn(`Model ${model} returned empty text. Trying fallback model...`);
          lastError = 'Model returned empty response';
          continue;
        }

        // If response truncated at maxOutputTokens with broken JSON
        if (finishReason === 'MAX_TOKENS' && options.generationConfig?.responseMimeType === 'application/json') {
          try {
            JSON.parse(text);
          } catch {
            log.warn(`Model ${model} hit MAX_TOKENS with truncated JSON. Trying fallback model...`);
            lastError = 'Response truncated with invalid JSON';
            continue;
          }
        }

        recordModelSuccess(model);
        return {
          ok: true,
          modelUsed: model,
          data,
          text: text.trim(),
        };
      }

      // If not ok, read error body BEFORE clearing timeout
      let errBody = '';
      try {
        errBody = await res.text();
      } catch {
        // ignore
      }
      clearTimeout(timeoutId);

      const errMsg = `${res.statusText} ${errBody}`;
      lastError = errMsg;

      // Hard auth failures: fail fast without retrying remaining models
      if (res.status === 401 || res.status === 403) {
        isDenied = true;
        break;
      }

      // Check if API key is invalid
      if (res.status === 400 && (errMsg.includes('API_KEY_INVALID') || errMsg.includes('API key not valid'))) {
        isInvalidKey = true;
        break; // Key is dead, fail fast without hammering further models
      }

      // Check for Google Prepay zero-balance lock
      if (errMsg.includes('prepayment credits are depleted')) {
        isPrepayDepleted = true;
        break;
      }

      // Check if access is denied to project
      if (errMsg.includes('denied access') || errMsg.includes('PERMISSION_DENIED')) {
        isDenied = true;
        break;
      }

      // P1-4: On HTTP 400 caused by model-specific parameter rejection, trip cooldown & fall back; otherwise abort cascade
      if (res.status === 400) {
        const lowerErr = errMsg.toLowerCase();
        const isModelParamMismatch =
          lowerErr.includes('thinking') ||
          lowerErr.includes('top_p') ||
          lowerErr.includes('topp') ||
          lowerErr.includes('top_k') ||
          lowerErr.includes('topk') ||
          lowerErr.includes('unsupported') ||
          lowerErr.includes('not supported') ||
          lowerErr.includes('unknown name');
        if (isModelParamMismatch) {
          log.warn(`Model ${model} rejected generation parameter (HTTP 400). Tripping circuit breaker and trying fallback model...`, {
            model,
            errMsg,
          });
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
          continue;
        }
        log.warn(`Model ${model} returned HTTP 400 Bad Request. Aborting cascade for invalid request.`, { errMsg });
        break;
      }

      // Check if rate limited / quota exhausted on THIS specific model (429): trip 8s circuit breaker & try next model
      if (
        res.status === 429 ||
        errMsg.includes('Quota exceeded') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('free_tier_requests, limit: 0')
      ) {
        log.warn(`Model ${model} quota/rate limit reached (429). Tripping circuit breaker for ${CIRCUIT_BREAKER_429_503_TTL_MS / 1000}s. Trying fallback model...`, {
          model,
          status: res.status,
        });
        tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
        isQuota = true;
        continue;
      }

      // If model not found (404): trip 120s circuit breaker & try next model
      if (
        res.status === 404 ||
        errMsg.includes('not found') ||
        errMsg.includes('no longer available')
      ) {
        log.warn(`Model ${model} not found (status ${res.status}). Tripping circuit breaker for ${CIRCUIT_BREAKER_404_TTL_MS / 1000}s. Trying fallback...`, {
          model,
          status: res.status,
        });
        tripModelCircuitBreaker(model, CIRCUIT_BREAKER_404_TTL_MS);
        continue;
      }

      // If high demand (503) or upstream 5xx: trip 8s circuit breaker & try next model
      if (
        res.status === 503 ||
        res.status >= 500 ||
        errMsg.includes('high demand')
      ) {
        log.warn(`Model ${model} unavailable (status ${res.status}). Tripping circuit breaker for ${CIRCUIT_BREAKER_429_503_TTL_MS / 1000}s. Trying fallback...`, {
          model,
          status: res.status,
        });
        tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
        continue;
      }
    } catch (e: unknown) {
      clearTimeout(timeoutId);
      if (options.signal?.aborted) {
        lastError = 'Request aborted';
        break;
      }
      tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
      lastError = e instanceof Error ? e.message : 'Network error';
      log.warn(`Model ${model} request error: ${lastError}. Trying fallback...`, { model }, e);
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  let humanExplanation = lastError;
  if (isPrepayDepleted) {
    humanExplanation = 'Google AI Studio: увімкнено режим Prepay з $0 балансу. Перейдіть на aistudio.google.com/app/plan_information та перемкніть проєкт на "Pay-as-you-go" або "Free".';
  } else if (isInvalidKey) {
    humanExplanation = 'Помилка авторизації хмарного сервісу ШІ. Спробуйте оновити сторінку або зв’яжіться з підтримкою.';
  } else if (isQuota) {
    humanExplanation = 'Gemini API: Всі доступні моделі тимчасово вичерпали ліміт запитів (Rate limit 429). Спробуйте за хвилину.';
  } else if (isDenied) {
    humanExplanation = 'Gemini API: Доступ заборонено (Project denied access). Отримайте дійсний ключ.';
  }

  return {
    ok: false,
    error: humanExplanation,
    isQuotaError: isQuota,
    isDeniedError: isDenied,
  };
}

export interface HedgedStreamContender {
  model: string;
  firstChunk: string;
  remainingLines: string[];
  reader: ReadableStreamDefaultReader<Uint8Array>;
  decoder: TextDecoder;
  initialBuffer: string;
  type: 'groq' | 'gemini';
  ttftMs: number;
}

export type ConversationHistoryItem =
  | { speaker: string; text: string }
  | { question: string; answer?: string; shortHook?: string };

export interface HedgedStreamRaceOptions {
  contents: unknown[];
  systemInstruction?: string;
  systemPrompt: string;
  normalizedQuestion: string;
  userPrompt?: string;
  history?: Array<ConversationHistoryItem>;
  generationConfig?: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

function extractSseDataPayload(rawLine: string): string | null {
  const trimmed = rawLine.trim();
  if (!trimmed || !trimmed.startsWith('data:')) return null;
  let start = 5;
  while (start < trimmed.length && (trimmed.charCodeAt(start) === 32 || trimmed.charCodeAt(start) === 9)) {
    start++;
  }
  const payload = trimmed.slice(start).trim();
  return !payload || payload === '[DONE]' ? null : payload;
}

function extractSseDeltaText(jsonStr: string, type: 'groq' | 'gemini'): string {
  try {
    const parsed = JSON.parse(jsonStr);
    if (type === 'groq') {
      return parsed.choices?.[0]?.delta?.content || '';
    }
    return extractGeminiTextFromCandidate(parsed.candidates?.[0]);
  } catch {
    return '';
  }
}

export async function runHedgedStreamRace(
  options: HedgedStreamRaceOptions
): Promise<HedgedStreamContender | null> {
  if (options.signal?.aborted) {
    return null;
  }

  const startTime = Date.now();
  const apiKey = getCleanGeminiKey();
  const groqKey = getCleanGroqKey();

  if (!apiKey && !groqKey) {
    return null;
  }

  const maxTokens = options.maxTokens ?? 850;
  const temperature = options.temperature ?? 0.3;

  // Precompute invariant Gemini request metadata once outside contender retries
  const geminiHeaders = apiKey
    ? {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        Accept: 'text/event-stream',
      }
    : null;
  const systemInstructionObj = options.systemInstruction
    ? { parts: [{ text: options.systemInstruction }] }
    : undefined;

  let winnerDeclared = false;
  let resolveWinner!: (winner: HedgedStreamContender | null) => void;
  const winnerPromise = new Promise<HedgedStreamContender | null>((resolve) => {
    resolveWinner = resolve;
  });

  const activeControllers = new Map<string, AbortController>();
  const activeReaders = new Map<string, ReadableStreamDefaultReader<Uint8Array>>();
  let activeContendersCount = 0;
  let activeGeminiContendersCount = 0;
  let onContenderFinished: (() => void) | null = null;
  let wakeScheduler: (() => void) | null = null;
  let geminiAuthDead = false;
  let raceTimeoutId: ReturnType<typeof setTimeout> | null = null;

  const finishRace = (winner: HedgedStreamContender | null): boolean => {
    if (winnerDeclared) return false;
    winnerDeclared = true;
    if (raceTimeoutId) {
      clearTimeout(raceTimeoutId);
      raceTimeoutId = null;
    }
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
    for (const [id, ctrl] of activeControllers.entries()) {
      if (!winner || id !== winner.model) {
        try {
          ctrl.abort();
        } catch {}
      }
    }
    // Immediately cancel losing stream readers to release sockets & response buffers without waiting for finally
    for (const [id, r] of activeReaders.entries()) {
      if (!winner || id !== winner.model) {
        try {
          void r.cancel().catch(() => {});
        } catch {}
      }
    }
    activeReaders.clear();
    wakeScheduler?.();
    onContenderFinished?.();
    if (winner) {
      recordModelSuccess(winner.model, winner.ttftMs);
    }
    resolveWinner(winner);
    return true;
  };

  const declareWinner = (contender: HedgedStreamContender): boolean => finishRace(contender);

  const checkContendersDone = () => {
    if (activeContendersCount === 0 || winnerDeclared) {
      onContenderFinished?.();
    }
  };

  const onExternalAbort = () => {
    finishRace(null);
  };

  if (options.signal) {
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const startGroqContender = async () => {
    if (!groqKey || winnerDeclared) return;
    const modelName = 'Groq / Llama 3.3 70B';
    const ac = new AbortController();
    activeControllers.set(modelName, ac);
    activeContendersCount++;
    const contenderTimeoutId = setTimeout(() => {
      if (!winnerDeclared) {
        try {
          ac.abort();
        } catch {}
      }
    }, 4000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let won = false;

    try {
      const groqMessages: Array<{ role: string; content: string }> = [
        { role: 'system', content: options.systemPrompt },
      ];
      if (options.history && options.history.length > 0) {
        options.history.slice(-4).forEach((h) => {
          if ('speaker' in h) {
            groqMessages.push({
              role: h.speaker === 'interviewer' ? 'user' : 'assistant',
              content: `${h.speaker.toUpperCase()}: ${h.text}`,
            });
          } else if ('question' in h) {
            groqMessages.push({
              role: 'user',
              content: `INTERVIEWER: ${h.question}`,
            });
            const ans = (h.shortHook || h.answer || '').trim();
            if (ans) {
              groqMessages.push({
                role: 'assistant',
                content: `CANDIDATE: ${ans}`,
              });
            }
          }
        });
      }
      groqMessages.push({
        role: 'user',
        content: options.userPrompt || `INTERVIEW QUESTION: ${options.normalizedQuestion}`,
      });

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: groqMessages,
          stream: true,
          temperature,
          max_tokens: maxTokens,
        }),
        cache: 'no-store',
        signal: ac.signal,
      });

      if (!res.ok || !res.body) {
        recordModelFailure(modelName);
        return;
      }

      reader = res.body.getReader();
      activeReaders.set(modelName, reader);
      const decoder = new TextDecoder();
      let buffer = '';

      while (!winnerDeclared) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        if (buffer.indexOf('\n') === -1) continue;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (let i = 0; i < lines.length; i++) {
          const dataStr = extractSseDataPayload(lines[i]);
          if (!dataStr) continue;

          const deltaText = extractSseDeltaText(dataStr, 'groq');
          if (deltaText) {
            clearTimeout(contenderTimeoutId);
            const ttftMs = Date.now() - startTime;
            const claimed = declareWinner({
              model: modelName,
              firstChunk: deltaText,
              remainingLines: lines.slice(i + 1),
              reader,
              decoder,
              initialBuffer: buffer,
              type: 'groq',
              ttftMs,
            });
            if (claimed) {
              won = true;
            }
            return;
          }
        }
      }
    } catch {
      if (!winnerDeclared) {
        recordModelFailure(modelName);
      }
    } finally {
      clearTimeout(contenderTimeoutId);
      activeReaders.delete(modelName);
      if (reader && !won) {
        reader.cancel().catch(() => {});
      }
      activeControllers.delete(modelName);
      activeContendersCount--;
      checkContendersDone();
    }
  };

  const startGeminiContender = async (model: string, simplified = false) => {
    if (!apiKey || winnerDeclared || geminiAuthDead) return;
    const ac = new AbortController();
    activeControllers.set(model, ac);
    activeContendersCount++;
    activeGeminiContendersCount++;
    const contenderTimeoutId = setTimeout(() => {
      if (!winnerDeclared) {
        try {
          ac.abort();
        } catch {}
      }
    }, 3500);
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let won = false;

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
      const genConfig = sanitizeGenerationConfigForModel(
        model,
        {
          temperature,
          maxOutputTokens: maxTokens,
          ...(options.generationConfig || {}),
        },
        { simplified }
      );

      const headers = geminiHeaders!;

      const buildStreamBody = (gCfg: Record<string, unknown>) =>
        JSON.stringify(
          systemInstructionObj
            ? { systemInstruction: systemInstructionObj, contents: options.contents, generationConfig: gCfg }
            : { contents: options.contents, generationConfig: gCfg }
        );

      let res = await fetch(url, {
        method: 'POST',
        headers,
        body: buildStreamBody(genConfig),
        cache: 'no-store',
        signal: ac.signal,
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          geminiAuthDead = true;
          return;
        }
        if (res.status === 503 || res.status === 429 || res.status >= 500) {
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
          return;
        }
        if (res.status === 404) {
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_404_TTL_MS);
          return;
        }
        const errBody = await res.text().catch(() => '');
        const isDeadKey =
          errBody.includes('API_KEY_INVALID') ||
          errBody.includes('API key not valid') ||
          errBody.includes('PERMISSION_DENIED');
        if (isDeadKey) {
          geminiAuthDead = true;
          return;
        }
        if (
          res.status === 400 &&
          (genConfig.thinkingConfig || genConfig.topP !== undefined || genConfig.topK !== undefined)
        ) {
          if (genConfig.thinkingConfig) {
            modelsRejectingThinking.add(model);
          }
          delete genConfig.thinkingConfig;
          delete genConfig.topP;
          delete genConfig.topK;
          res = await fetch(url, {
            method: 'POST',
            headers,
            body: buildStreamBody(genConfig),
            cache: 'no-store',
            signal: ac.signal,
          });
        }
        if (!res.ok && res.status === 400) {
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
          return;
        }
      }

      if (!res.ok || !res.body) {
        if (res.status === 401 || res.status === 403) {
          geminiAuthDead = true;
        } else if (res.status === 429 || res.status === 503 || res.status >= 500) {
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
        } else if (res.status === 404) {
          tripModelCircuitBreaker(model, CIRCUIT_BREAKER_404_TTL_MS);
        }
        return;
      }

      reader = res.body.getReader();
      activeReaders.set(model, reader);
      const decoder = new TextDecoder();
      let buffer = '';

      while (!winnerDeclared) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        if (buffer.indexOf('\n') === -1) continue;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (let i = 0; i < lines.length; i++) {
          const jsonStr = extractSseDataPayload(lines[i]);
          if (!jsonStr) continue;

          const textChunk = extractSseDeltaText(jsonStr, 'gemini');
          if (textChunk) {
            clearTimeout(contenderTimeoutId);
            const ttftMs = Date.now() - startTime;
            const claimed = declareWinner({
              model,
              firstChunk: textChunk,
              remainingLines: lines.slice(i + 1),
              reader,
              decoder,
              initialBuffer: buffer,
              type: 'gemini',
              ttftMs,
            });
            if (claimed) {
              won = true;
            }
            return;
          }
        }
      }
    } catch {
      if (!winnerDeclared) {
        tripModelCircuitBreaker(model, CIRCUIT_BREAKER_429_503_TTL_MS);
      }
      if (preferredFastModel === model) {
        preferredFastModel = null;
      }
    } finally {
      clearTimeout(contenderTimeoutId);
      activeReaders.delete(model);
      if (reader && !won) {
        reader.cancel().catch(() => {});
      }
      activeControllers.delete(model);
      activeGeminiContendersCount = Math.max(0, activeGeminiContendersCount - 1);
      activeContendersCount--;
      checkContendersDone();
      if (!won && !winnerDeclared && !geminiAuthDead && activeGeminiContendersCount === 0) {
        wakeScheduler?.();
      }
    }
  };

  let prioritizedGemini = getPrioritizedModels(FLASH_MODELS);
  let unbrokenGemini = prioritizedGemini.filter((m) => !isModelCircuitBroken(m));
  if (unbrokenGemini.length === 0) {
    resetModelCircuitBreaker();
    unbrokenGemini = prioritizedGemini;
  }
  prioritizedGemini = unbrokenGemini;
  const launchedGemini = new Set<string>();
  let geminiIndex = 0;
  let groqLaunched = false;

  // COGS optimization: launch ONLY 1 primary contender at t=0 (Gemini primary if key configured, else Groq).
  // Never spawn 7 simultaneous LLM streams; escalate to at most 1 backup contender after 900ms or error.
  if (apiKey && geminiIndex < prioritizedGemini.length) {
    const primaryModel = prioritizedGemini[geminiIndex++];
    launchedGemini.add(primaryModel);
    void startGeminiContender(primaryModel);
  } else if (groqKey) {
    groqLaunched = true;
    void startGroqContender();
  }

  const pickNextBackupModel = (): string | null => {
    for (const fastCandidate of ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-flash-lite-latest']) {
      if (prioritizedGemini.includes(fastCandidate) && !launchedGemini.has(fastCandidate)) {
        return fastCandidate;
      }
    }
    while (geminiIndex < prioritizedGemini.length && launchedGemini.has(prioritizedGemini[geminiIndex])) {
      geminiIndex++;
    }
    return geminiIndex < prioritizedGemini.length ? prioritizedGemini[geminiIndex++] : null;
  };

  const waitForZeroContendersOrWinner = async () => {
    if (winnerDeclared || activeContendersCount === 0) return;
    await new Promise<void>((resolve) => {
      const check = () => {
        if (winnerDeclared || activeContendersCount === 0) {
          if (onContenderFinished === check) onContenderFinished = null;
          resolve();
        }
      };
      onContenderFinished = check;
      check();
    });
  };

  const MAX_HEDGE_CONTENDERS = 2; // 1 primary + at most 1 backup

  const hedgeScheduler = async () => {
    if (!winnerDeclared && !geminiAuthDead) {
      await new Promise<void>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const finishListener = () => {
          if (winnerDeclared || activeContendersCount === 0 || geminiAuthDead) {
            cleanup();
            resolve();
          }
        };
        const cleanup = () => {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
          if (onContenderFinished === finishListener) onContenderFinished = null;
          if (wakeScheduler === finishListener) wakeScheduler = null;
        };
        onContenderFinished = finishListener;
        wakeScheduler = finishListener;
        if (winnerDeclared || activeContendersCount === 0 || geminiAuthDead) {
          cleanup();
          resolve();
          return;
        }
        // 900ms First-Token Hedge: launch 1 backup contender only if primary hasn't yielded within 900ms
        timer = setTimeout(() => {
          cleanup();
          resolve();
        }, HEDGE_STAGGER_MS);
      });
    }

    if (!winnerDeclared) {
      if (activeContendersCount < MAX_HEDGE_CONTENDERS) {
        if (groqKey && !groqLaunched && geminiAuthDead) {
          groqLaunched = true;
          void startGroqContender();
        } else if (!geminiAuthDead && apiKey) {
          const backupModel = pickNextBackupModel();
          if (backupModel) {
            launchedGemini.add(backupModel);
            void startGeminiContender(backupModel);
          } else if (groqKey && !groqLaunched) {
            groqLaunched = true;
            void startGroqContender();
          }
        } else if (groqKey && !groqLaunched) {
          groqLaunched = true;
          void startGroqContender();
        }
      }
    }

    await waitForZeroContendersOrWinner();

    if (!winnerDeclared && activeContendersCount === 0) {
      if (!geminiAuthDead && apiKey) {
        resetModelHealth();
        const recoveryModel = pickNextBackupModel() || (launchedGemini.has('gemini-3.8-flash') ? 'gemini-3.5-flash-lite' : FLASH_MODELS[0]);
        if (recoveryModel && !launchedGemini.has(recoveryModel)) {
          await startGeminiContender(recoveryModel, true);
        }
      }
      if (!winnerDeclared && activeContendersCount === 0 && groqKey && !groqLaunched) {
        groqLaunched = true;
        await startGroqContender();
      }
      if (!winnerDeclared && activeContendersCount === 0) {
        finishRace(null);
      }
    }
  };

  void hedgeScheduler();

  raceTimeoutId = setTimeout(() => finishRace(null), 12000);
  return await winnerPromise;
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal?.aborted) {
    throw new Error('Stream aborted');
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;
  try {
    const racers: Array<Promise<ReadableStreamReadResult<Uint8Array>>> = [
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Stream chunk read timeout')), timeoutMs);
      }),
    ];
    if (signal) {
      racers.push(
        new Promise<never>((_, reject) => {
          onAbort = () => reject(new Error('Stream aborted'));
          signal.addEventListener('abort', onAbort, { once: true });
        })
      );
    }
    return await Promise.race(racers);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

export async function* iterateHedgedStreamChunks(
  winner: HedgedStreamContender,
  signal?: AbortSignal
): AsyncGenerator<string, void, unknown> {
  let completedNormally = false;
  try {
    if (winner.firstChunk) {
      yield winner.firstChunk;
    }

    if (winner.remainingLines && winner.remainingLines.length > 0) {
      for (const line of winner.remainingLines) {
        if (signal?.aborted) return;
        const jsonStr = extractSseDataPayload(line);
        if (!jsonStr) continue;
        const textChunk = extractSseDeltaText(jsonStr, winner.type);
        if (textChunk) {
          yield textChunk;
        }
      }
    }

    let buffer = winner.initialBuffer || '';
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await readChunkWithTimeout(winner.reader, 12_000, signal);
      if (done) {
        completedNormally = true;
        break;
      }

      buffer += winner.decoder.decode(value, { stream: true });
      if (buffer.indexOf('\n') === -1) continue;
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const jsonStr = extractSseDataPayload(line);
        if (!jsonStr) continue;
        const textChunk = extractSseDeltaText(jsonStr, winner.type);
        if (textChunk) {
          yield textChunk;
        }
      }
    }

    const tailPayload = extractSseDataPayload(buffer);
    if (tailPayload) {
      const textChunk = extractSseDeltaText(tailPayload, winner.type);
      if (textChunk) {
        yield textChunk;
      }
    }
  } finally {
    if (!completedNormally || signal?.aborted) {
      try {
        await winner.reader.cancel();
      } catch {}
    }
    try {
      winner.reader.releaseLock();
    } catch {}
  }
}

export async function callFastHedgedLlm(options: HedgedStreamRaceOptions): Promise<{
  ok: boolean;
  text?: string;
  modelUsed?: string;
  ttftMs?: number;
  error?: string;
}> {
  const winner = await runHedgedStreamRace(options);
  if (!winner) {
    return {
      ok: false,
      error: 'All AI models unavailable or timed out during hedged race.',
    };
  }

  let fullText = '';
  try {
    for await (const chunk of iterateHedgedStreamChunks(winner, options.signal)) {
      fullText += chunk;
    }
    return {
      ok: true,
      text: fullText,
      modelUsed: winner.model,
      ttftMs: winner.ttftMs,
    };
  } catch (err: unknown) {
    return {
      ok: fullText.length > 0,
      text: fullText,
      modelUsed: winner.model,
      ttftMs: winner.ttftMs,
      error: (err as Error)?.message,
    };
  }
}

/**
 * Fast direct text generation with Gemini using smart fallback cascade.
 * Used for live coding problem extraction and low-latency analysis.
 */
export async function generateFastTextWithGemini(prompt: string): Promise<string> {
  const res = await callGeminiWithFallback({
    prompt,
    timeoutMs: 7000,
  });
  if (!res.ok || !res.text) {
    throw new Error(res.error || 'Gemini fast text generation failed');
  }
  return res.text;
}

