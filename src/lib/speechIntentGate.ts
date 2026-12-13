/**
 * Speech Intent Gate (Pure Zero-Latency Intelligence Module)
 *
 * Classifies spoken transcript utterances into actionable interview questions
 * versus incomplete dangling thoughts, conversational filler, or webinar chatter.
 *
 * Guarantees:
 * - 0 external dependencies.
 * - < 0.1ms execution time.
 * - Trilingual support (English, Ukrainian, Russian).
 */

export type IntentDecision = 'TRIGGER_NOW' | 'WAIT_FOR_COMPLETION' | 'IGNORE_NOISE';

export interface IntentEvaluation {
  decision: IntentDecision;
  score: number;
  normalizedQuestion: string;
  reason: string;
  recommendedWaitMs: number;
  guardrailToken?: '<<<IGNORE>>>';
}

const NOISE_OR_GREETING_RE =
  /^(?:(?:привіт|привіт усім|добрий день|доброго дня|вітаю|алло|раз два|як чути|як мене чути|чи добре чути|зараз розшарю|секунду|угу|ага|так-так|окей|ок|добре|зрозуміло|гаразд|дякую|hello|hi there|can you hear me|let me share|one second|uh huh|yeah|okay|ok|got it|sounds good|makes sense|thank you|thanks|здравствуйте|привет|как слышно|понятно|хорошо|ладно|спасибо)[\s!.,?]*)+$/i;

const WEBINAR_CHATTER_RE =
  /(?:^|[\s.,!?])(вітаю всіх на нашому вебінарі|сьогодні на стрімі|підписуйтесь на канал|пишіть плюсики в чат|поставте плюс у чаті|запис вебінару буде|поки всі збираються|напишіть у чаті з якого ви міста|welcome everyone to today's webinar|drop a plus in the chat|don't forget to like and subscribe|while we wait for others to join|recording will be sent after the webinar|type in the chat where you are joining from|всем привет на нашем вебинаре|поставьте плюсики в чат|подписывайтесь на канал|запись эфира будет доступна)(?:$|[\s.,!?])/i;

const STORYTELLING_FIRST_PERSON_RE =
  /(?:^|[\s.,!?])(у нашій компанії|в нашій команді|ми в компанії|ми зараз робимо|наш продукт|наш клієнт|я працюю в|сьогодні ми поговоримо|план нашої співбесіди|давайте я розповім про нас|in our company|our team builds|we are currently working on|let me tell you about our|today we will cover|в нашей компании|мы в команде|сейчас я расскажу о нас)(?:$|[\s.,!?])/i;

export const PREMISE_SETUP_RE =
  /(?:^|[.!;—:\n]\s*)(?:(?:а|ну|окей|ок|добре|ладно|так|so|okay|ok|well|alright|now)[\s,]+)?(уяви(?:\s+собі)?(?:\s*,?\s*що)?|припустимо(?:\s*,?\s*що)?|скажімо(?:\s*,?\s*у\s+нас)?|нехай(?:\s+у\s+нас)?|представь(?:\s+себе)?(?:\s*,?\s*что)?|допустим(?:\s*,?\s*что|\s+у\s+нас)?|скажем(?:\s*,?\s*у\s+нас)?|imagine(?:\s+that|\s+we\s+have|\s+a)?|suppose(?:\s+we\s+have|\s+that)?|let's\s+say(?:\s+we\s+have)?|given\s+that)(?:$|[\s.,!?;])/i;

const DECLARATIVE_NON_QUESTION_RE =
  /(?:^|[.!;—:\n]\s*)(?:(?:а|ну|окей|ок|добре|ладно|так|so|okay|ok|well|alright|now)[\s,]+)?(як я (?:вже )?казав|як ви знаєте|як ти знаєш|як бачиш|як бачите|як правило|що стосується|у нас є|у нас в|ми використовуємо|ми працюємо|ми перейшли на|ми розгорнули|зараз я покажу|я покажу|давай подивимось|давайте перейдемо|окей[, ]+зрозуміло|добре[, ]+дякую|уяви(?:\s+собі)?(?:\s*,?\s*що)?|припустимо(?:\s*,?\s*що)?|скажімо(?:\s*,?\s*у\s+нас)?|как я (?:уже )?говорил|как вы знаете|как ты знаешь|как видишь|как правило|что касается|у нас есть|мы используем|мы работаем|мы переехали на|мы развернули|я сейчас покажу|сейчас покажу|давай посмотрим|давайте перейдем|давайте перейдём|окей[, ]+понятно|хорошо[, ]+спасибо|представь(?:\s+себе)?(?:\s*,?\s*что)?|допустим(?:\s*,?\s*что|\s+у\s+нас)?|as i (?:mentioned|said)|as you know|usually we|we use|we are using|we migrated to|we have a|our stack is|our architecture|let me show you|let me explain|i will show you|i'm going to show|let's move on to|okay[, ]+got it|sounds good|makes sense|imagine(?:\s+that|\s+we\s+have)?|suppose(?:\s+we\s+have|\s+that)?|let's\s+say(?:\s+we\s+have)?)(?:$|[\s.,!?;])/i;

const DECLARATIVE_SUBJECT_OR_VERB_RE =
  /(?:^|[\s.,!?])(я|ми|ти|ви|він|вона|вони|у нас|у мене|наш|наша|наше|наші|цей|ця|це|мы|вы|он|она|они|у меня|наш|наша|наше|наши|этот|эта|это|i|i'm|we|we're|we've|my|our|ours|they|their|he|she|it's|that's|this|that|використову\S*|працю\S*|розробля\S*|перейшли|розгорнули|будуємо|маємо|использу\S*|работа\S*|разрабатыва\S*|переехали|развернули|строим|имеем|use|using|used|work|working|built|build|migrated|moved|deployed|have|has|had|are|were|is)(?:$|[\s.,!?])/i;

const DANGLING_ENDING_RE =
  /(?:^|\s)(і|й|та|або|чи|але|проте|однак|тому|тому що|бо|оскільки|якщо|коли|щоб|хоча|який|яка|яке|які|про|для|на|в|у|з|із|зі|від|до|за|під|над|між|через|при|це все-таки|основна|наприклад|тобто|буде|будет|will be|and|or|but|because|since|although|though|while|if|when|where|that|which|with|without|for|to|in|into|on|of|from|by|about|as|such as|like|whether|и|или|но|однако|потому|потому что|так как|если|когда|чтобы|хотя|который|которая|которое|которые|о|об|во|со|из|от|под|между|например|то есть)\s*[.,…-]*$/i;

const QUESTION_OPENER_RE =
  /(?:^|[.!;—:\n]\s*)(?:(?:а|ну|окей|ок|добре|ладно|так|so|okay|ok|well|alright|now|next)[\s,]+){0,2}(як\s+(?:ти|ви|би|це|саме|можна|працю\S*|влаштова\S*|виріш\S*|реалізу\S*|оптимізу\S*|забезпеч\S*|організу\S*|відбува\S*|перевір\S*|тестува\S*|зберіга\S*|масштабу\S*|налашту\S*|поводиться)|чому|навіщо|що\s+таке|що\s+буде|що\s+це|що\s+означає|що\s+відбувається|а\s+чому|а\s+як|а\s+які|які\s+мінуси|які\s+плюси|які\s+переваги|які\s+недоліки|у\s+чому\s+різниця|в\s+чому\s+різниця|яка\s+різниця|чим\s+відрізня\S*|для\s+чого|коли\s+використовувати|розкажи|розкажіть|розповіси|поясни|поясніть|назви|назвіть|наведи|наведіть|опиши|опишіть|порівняй|порівняйте|спроектуй|спроектуйте|спроєктуй|спроєктуйте|напиши|напишіть|чи\s+можеш|чи\s+можете|чи\s+знаєш|чи\s+знаєте|чи\s+використовував|чи\s+працював|how\s+(?:does|do|did|would|can|could|should|will|is|are|to|many|much|long|far|about|you|we)\b|how's\b|why\b|what\s+(?:is|are|happens|does|do|would)\b|what's(?:\s+the\s+difference)?\b|explain\b|describe\b|tell\s+me\b|walk\s+me\s+through\b|compare\b|design\b|implement\b|write\b|show\b|when\s+(?:would\s+you|do\s+you|should)\b|can\s+you\b|could\s+you\b|would\s+you\b|как\s+(?:ты|вы|бы|это|именно|можно|работа\S*|устроен\S*|решить|реализовать|оптимизировать|обеспечить|организовать|происходит|проверить|тестировать|хранить|масштабировать|настроить|себя\s+ведёт|себя\s+ведет)|почему|зачем|что\s+такое|что\s+будет|что\s+это|что\s+означает|что\s+происходит|а\s+почему|а\s+как|а\s+какие|какие\s+минусы|какие\s+плюсы|какие\s+преимущества|какие\s+недостатки|в\s+чем\s+разница|в\s+чём\s+разница|какая\s+разница|чем\s+отлича\S*|для\s+чего|когда\s+использовать|расскажи|расскажите|объясни|объясните|приведи|приведите|сравни|сравните|спроектируй|спроектируйте|назови|назовите|опиши|опишите|напиши|напишите)(?:$|[\s.,!?;])/i;

const QUESTION_ANYWHERE_RE =
  /(?:^|[\s.,!?])(як ти вважаєш|як ви вважаєте|чи використовував|чи працював|чи знаєш|що думаєш про|які мінуси|які плюси|плюси і мінуси|плюси та мінуси|покажи код|що буде якщо|а якщо|напиши код|what do you think|have you used|have you worked with|do you know|how do you handle|how does .* work|write code|show code|pros and cons|trade-offs|как ты думаешь|работал ли ты|использовал ли|в чём разница|в чем разница|чем отличается|плюсы и минусы|какие плюсы|какие минусы|покажи код|что будет если|а если)(?:$|[\s.,!?])/i;

const SHORT_FOLLOW_UP_RE =
  /^(?:why|how|what|when|where|чому|як|навіщо|що це|а чому|а як|а які мінуси|які мінуси|плюси і мінуси|які плюси|write code|write code for this|show code|покажи код|напиши код|а якщо так|почему|зачем|как|а какие минусы|плюсы и минусы|какие плюсы|какие минусы|а если так|а почему так)\s*[?.!]*$/i;

const TECH_TOPIC_RE =
  /(?:^|[\s.,!?])(react|next\.?js|node\.?js|typescript|javascript|python|rust|go|golang|java|c\+\+|sql|postgres|postgresql|mysql|mongodb|redis|kafka|rabbitmq|docker|kubernetes|k8s|nginx|fastapi|django|celery|pydantic|mvcc|vacuum|wal|gil|mro|dunder|orm|nosql|terraform|helm|prometheus|grafana|aws|gcp|azure|ci\/cd|git|linux|rest|graphql|grpc|websocket|http|tcp|udp|dns|tls|jwt|oauth|cors|csrf|xss|ssr|csr|isr|dom|virtual dom|event loop|promise|async|thread|process|mutex|deadlock|garbage collect|memory leak|index|b-tree|acid|cap|sharding|replication|partition|load balanc|rate limit|cache|microservice|monolith|solid|oop|fp|big o|hash map|binary tree|code|індекс|потік|процес|пам'ят|памʼят|кеш|транзакц|база даних|архітектур|алгоритм|складність|код|мінуси|плюси|замикан|ідемпотент|индекс|поток|процесс|памят|кэш|блокировк|очеред|микросервис|контейнер|замыкан|идемпотент|транзакц|база данных|базы данных|архитектур|алгоритм|сложност|минусы|плюсы)(?:$|[\s.,!?])/i;

const WS_RE = /\s+/g;
const WS_SPLIT_RE = /\s+/;
const EDGE_PUNCT_RE = /^[.,!?;:()[\]{}"'`~–—]+|[.,!?;:()[\]{}"'`~–—]+$/g;
const PUNCT_TO_SPACE_RE = /[.,!?;:()[\]{}"'`~–—]+/g;
const SENTENCE_SPLIT_RE = /(?<=[.?!])\s+/;
const TRAILING_PUNCT_RE = /[.?!;:]$/;

const normWord = (w: string): string => w.toLowerCase().replace(EDGE_PUNCT_RE, '');

const normClean = (s: string): string =>
  s
    .toLowerCase()
    .replace(PUNCT_TO_SPACE_RE, ' ')
    .replace(WS_RE, ' ')
    .trim();

const MAX_INTENT_CACHE = 64;
const dedupCache = new Map<string, string>();
const intentEvalCache = new Map<string, IntentEvaluation>();

function intentLruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const val = cache.get(key);
  if (val !== undefined) {
    cache.delete(key);
    cache.set(key, val);
  }
  return val;
}

function intentLruSet<V>(cache: Map<string, V>, key: string, val: V): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_INTENT_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, val);
}

/**
 * Deduplicates repeated STT loops (e.g. "how does how does", "can you explain can you explain")
 * within a single transcript or across joined segments.
 */
export function deduplicateSttTranscript(raw: string): string {
  const collapsed = (raw || '').replace(WS_RE, ' ').trim();
  if (!collapsed) return '';

  const canCache = collapsed.length <= 1024;
  if (canCache) {
    const cached = intentLruGet(dedupCache, collapsed);
    if (cached !== undefined) return cached;
  }

  const tokens = collapsed.split(' ');
  if (tokens.length < 2) {
    if (canCache) intentLruSet(dedupCache, collapsed, collapsed);
    return collapsed;
  }

  // Pre-normalize tokens once instead of inside every k-window comparison
  const normTokens = tokens.map(normWord);
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let skipped = false;
    const maxWindow = Math.min(8, Math.floor((tokens.length - i) / 2));
    for (let k = maxWindow; k >= 1; k--) {
      let match = true;
      for (let j = 0; j < k; j++) {
        const a = normTokens[i + j];
        const b = normTokens[i + k + j];
        if (!a || a !== b) {
          match = false;
          break;
        }
      }
      if (match) {
        for (let j = 0; j < k; j++) {
          out.push(tokens[i + j]);
        }
        let nextIdx = i + k;
        while (nextIdx + k <= tokens.length) {
          let repeatMatch = true;
          for (let j = 0; j < k; j++) {
            if (normTokens[i + j] !== normTokens[nextIdx + j]) {
              repeatMatch = false;
              break;
            }
          }
          if (repeatMatch) {
            nextIdx += k;
          } else {
            break;
          }
        }
        i = nextIdx;
        skipped = true;
        break;
      }
    }
    if (!skipped) {
      out.push(tokens[i]);
      i += 1;
    }
  }

  const res = out.join(' ').trim();
  if (canCache) intentLruSet(dedupCache, collapsed, res);
  return res;
}

/**
 * Sliding utterance accumulator: merges buffered segments with an incoming segment while
 * deduplicating overlapping prefixes/suffixes and repeated STT loops.
 */
export function accumulateUtteranceSegments(segments: string[], incoming?: string): string {
  const all = [...segments, ...(incoming ? [incoming] : [])]
    .map((s) => deduplicateSttTranscript(s))
    .filter(Boolean);
  if (all.length === 0) return '';

  let acc = all[0];
  for (let idx = 1; idx < all.length; idx++) {
    const next = all[idx];
    const accNorm = normClean(acc);
    const nextNorm = normClean(next);
    if (!nextNorm) continue;
    if (accNorm === nextNorm || accNorm.endsWith(nextNorm)) {
      continue;
    }
    if (nextNorm.startsWith(accNorm)) {
      acc = next;
      continue;
    }

    const accWords = acc.split(WS_SPLIT_RE);
    const nextWords = next.split(WS_SPLIT_RE);
    const maxOverlap = Math.min(6, accWords.length, nextWords.length);
    let overlap = 0;
    for (let k = maxOverlap; k >= 1; k--) {
      const suffix = normClean(accWords.slice(-k).join(' '));
      const prefix = normClean(nextWords.slice(0, k).join(' '));
      if (suffix && suffix === prefix) {
        overlap = k;
        break;
      }
    }

    if (overlap > 0) {
      acc = `${acc} ${nextWords.slice(overlap).join(' ')}`.trim();
    } else {
      acc = `${acc} ${next}`.trim();
    }
  }

  return deduplicateSttTranscript(acc);
}

export function evaluateSpeechIntent(
  rawTranscript: string,
  silenceMsOrContext: number | string = 250,
  contextOrSilenceMs: string | number = ''
): IntentEvaluation {
  const silenceMs =
    typeof silenceMsOrContext === 'number'
      ? silenceMsOrContext
      : typeof contextOrSilenceMs === 'number'
      ? contextOrSilenceMs
      : 250;
  const contextWindowText =
    typeof silenceMsOrContext === 'string'
      ? silenceMsOrContext
      : typeof contextOrSilenceMs === 'string'
      ? contextOrSilenceMs
      : '';

  const text = deduplicateSttTranscript(rawTranscript);
  if (!text) {
    return {
      decision: 'IGNORE_NOISE',
      score: 0,
      normalizedQuestion: '',
      reason: 'empty',
      recommendedWaitMs: 0,
      guardrailToken: '<<<IGNORE>>>',
    };
  }

  // Quantize silenceMs on threshold (only >=350 vs <350 alters behavior in Case B) for high cache hit rate
  const silenceBucket = silenceMs >= 350 ? '1' : '0';
  const canCache = text.length <= 1024 && contextWindowText.length <= 1024;
  const cacheKey = canCache ? `${silenceBucket}\0${contextWindowText}\0${text}` : '';
  if (canCache) {
    const cached = intentLruGet(intentEvalCache, cacheKey);
    if (cached !== undefined) return cached;
  }

  const computeEval = (): IntentEvaluation => {
    const words = text.split(' ').filter(Boolean);
    const wordCount = words.length;

    // 1. Pure noise, greeting, or background webinar chatter check
    const isWebinar = WEBINAR_CHATTER_RE.test(text);
    if (isWebinar || NOISE_OR_GREETING_RE.test(text)) {
      return {
        decision: 'IGNORE_NOISE',
        score: -10,
        normalizedQuestion: '',
        reason: isWebinar ? 'webinar_chatter' : 'greeting_or_noise',
        recommendedWaitMs: 2000,
        guardrailToken: '<<<IGNORE>>>',
      };
    }

    const sentences = text.split(SENTENCE_SPLIT_RE).filter(Boolean);
    const hasQuestionMark = text.includes('?');
    const endsWithQuestionMark = text.endsWith('?');
    const hasQuestionOpener =
      sentences.some((s) => QUESTION_OPENER_RE.test(s) && !PREMISE_SETUP_RE.test(s.split(',')[0] || s)) ||
      QUESTION_OPENER_RE.test(text);
    const hasQuestionAnywhere = QUESTION_ANYWHERE_RE.test(text);
    const isShortFollowUp = SHORT_FOLLOW_UP_RE.test(text);
    const hasTechKeyword = TECH_TOPIC_RE.test(text);
    const isStorytelling = STORYTELLING_FIRST_PERSON_RE.test(text);
    const isPremiseSetup = PREMISE_SETUP_RE.test(text);
    const isDeclarative =
      DECLARATIVE_NON_QUESTION_RE.test(text) &&
      !sentences.some((s) => s.includes('?') || QUESTION_OPENER_RE.test(s) || QUESTION_ANYWHERE_RE.test(s));
    const hasDeclarativeSubjectOrVerb = DECLARATIVE_SUBJECT_OR_VERB_RE.test(text);
    const endsWithDanglingWord = DANGLING_ENDING_RE.test(text);

    // Strict dangling clause guardrail: buffer any segment ending on a dangling conjunction/preposition
    if (endsWithDanglingWord && !endsWithQuestionMark) {
      return {
        decision: 'WAIT_FOR_COMPLETION',
        score: -25,
        normalizedQuestion: text,
        reason: 'dangling_clause',
        recommendedWaitMs: 1200,
      };
    }

    // Non-question declarative remarks or open setup premises (no question clause yet) -> buffer as context
    if (isDeclarative && !hasQuestionMark && !hasQuestionAnywhere) {
      return {
        decision: 'WAIT_FOR_COMPLETION',
        score: -15,
        normalizedQuestion: text,
        reason: isPremiseSetup ? 'premise_setup' : 'declarative_statement',
        recommendedWaitMs: 1600,
      };
    }

    let score = 0;
    if (hasQuestionMark) score += 55;
    if (hasQuestionOpener) score += 50;
    if (hasQuestionAnywhere) score += 45;
    if (isShortFollowUp) score += 55;
    if (hasTechKeyword) score += 25;
    if (wordCount >= 4 && wordCount <= 45) score += 10;

    // Penalties for pure company monologue
    if (isStorytelling && !hasQuestionMark && !hasQuestionOpener && !hasQuestionAnywhere) score -= 50;
    if (wordCount < 2 && !hasTechKeyword && !isShortFollowUp) score -= 40;

    // Case A: Clear question, short follow-up, or explicit technical prompt -> FIRE!
    if (
      score >= 45 ||
      isShortFollowUp ||
      (hasQuestionMark && wordCount >= 2) ||
      (hasQuestionOpener && wordCount >= 2 && !endsWithDanglingWord) ||
      (hasTechKeyword && !endsWithDanglingWord && (hasQuestionOpener || hasQuestionAnywhere || hasQuestionMark))
    ) {
      const extracted = extractFocusedQuestion(text, contextWindowText);
      return {
        decision: 'TRIGGER_NOW',
        score,
        normalizedQuestion: extracted,
        reason: 'verified_question',
        recommendedWaitMs: 0,
      };
    }

    // Case B: Pure bare standalone tech concept spoken after silence >= 350ms
    // (e.g. "PostgreSQL MVCC vacuum", NOT "У нас React і TypeScript" or "Ми використовуємо Redis")
    if (
      hasTechKeyword &&
      wordCount >= 2 &&
      wordCount <= 5 &&
      !isStorytelling &&
      !isDeclarative &&
      !hasDeclarativeSubjectOrVerb &&
      !endsWithDanglingWord &&
      silenceMs >= 350
    ) {
      return {
        decision: 'TRIGGER_NOW',
        score: score + 25,
        normalizedQuestion: text,
        reason: 'standalone_tech_topic',
        recommendedWaitMs: 0,
      };
    }

    // Case C: Storytelling monologue or mid-sentence pause -> DO NOT CALL GEMINI YET! Wait & accumulate.
    return {
      decision: 'WAIT_FOR_COMPLETION',
      score,
      normalizedQuestion: text,
      reason: isStorytelling
        ? 'interviewer_storytelling'
        : isPremiseSetup
        ? 'premise_setup'
        : endsWithDanglingWord
        ? 'dangling_clause'
        : 'no_question_intent_yet',
      recommendedWaitMs: endsWithDanglingWord ? 1200 : 1600,
    };
  };

  const result = computeEval();
  if (canCache) intentLruSet(intentEvalCache, cacheKey, result);
  return result;
}

/**
 * If the interviewer spoke for 40 seconds telling a background story and ended with the actual question
 * in the last 1-2 sentences, extract the question plus concise context so Gemini answers the question, not the story.
 */
export function extractFocusedQuestion(latestChunk: string, rollingContext = ''): string {
  const cleanLatest = latestChunk.trim();
  if (!cleanLatest) return '';

  let cleanRolling = rollingContext.trim();
  if (cleanRolling && cleanRolling.toLowerCase().endsWith(cleanLatest.toLowerCase())) {
    cleanRolling = cleanRolling.slice(0, cleanRolling.length - cleanLatest.length).trim();
  }

  const combined = cleanRolling
    ? `${TRAILING_PUNCT_RE.test(cleanRolling) ? cleanRolling : `${cleanRolling}.`} ${cleanLatest}`
        .replace(WS_RE, ' ')
        .trim()
    : cleanLatest;
  const sentences = combined.split(SENTENCE_SPLIT_RE).filter(Boolean);
  if (sentences.length <= 2) {
    if (cleanRolling && sentences.length === 2 && PREMISE_SETUP_RE.test(sentences[0])) {
      return `${sentences[0]} ${cleanLatest}`.trim();
    }
    return cleanLatest;
  }

  // Find the last sentence(s) that contain a question or imperative opener
  for (let i = sentences.length - 1; i >= Math.max(0, sentences.length - 3); i--) {
    const s = sentences[i];
    if (s.includes('?') || QUESTION_OPENER_RE.test(s) || QUESTION_ANYWHERE_RE.test(s)) {
      const prefixContext = sentences.slice(Math.max(0, i - 1), i).join(' ');
      if (
        prefixContext &&
        (STORYTELLING_FIRST_PERSON_RE.test(prefixContext) || DECLARATIVE_NON_QUESTION_RE.test(prefixContext)) &&
        !PREMISE_SETUP_RE.test(prefixContext)
      ) {
        return sentences.slice(i).join(' ').trim();
      }
      return prefixContext ? `${prefixContext} ${sentences.slice(i).join(' ')}`.trim() : sentences.slice(i).join(' ').trim();
    }
  }
  return cleanLatest;
}

// ---------------------------------------------------------------------------
// Backward-compatible helpers for existing callers and test suites
// ---------------------------------------------------------------------------

export interface SpeechIntentClassification {
  isActionable: boolean;
  intent: 'question' | 'filler' | 'dangling' | 'statement';
  confidence: number;
}

const CONVERSATIONAL_FILLER = new Set([
  'uh', 'um', 'ah', 'er', 'hmm', 'yeah', 'yes', 'yep', 'nope', 'no', 'okay', 'ok',
  'right', 'cool', 'sure', 'fine', 'got it', 'i see', 'makes sense',
  'ну', 'е-е', 'ем', 'гм', 'ага', 'угу', 'так', 'ні', 'ясно', 'зрозуміло', 'добре',
  'гаразд', 'точно', 'звісно',
  'ну', 'эм', 'хм', 'ага', 'угу', 'да', 'нет', 'ясно', 'понятно', 'хорошо', 'ладно',
]);

const DANGLING_CONJUNCTIONS = new Set([
  'and', 'or', 'but', 'because', 'so', 'although', 'though', 'while', 'if', 'when',
  'then', 'that', 'which', 'where', 'like', 'such as',
  'і', 'й', 'та', 'але', 'чи', 'або', 'тому що', 'бо', 'якщо', 'коли', 'хоча', 'що',
  'який', 'де', 'як-от',
  'и', 'а', 'но', 'или', 'потому что', 'так как', 'если', 'когда', 'хотя', 'что',
  'который', 'где',
]);

const QUESTION_STARTERS = new Set([
  'how', 'what', 'why', 'when', 'where', 'which', 'who', 'can', 'could', 'would',
  'should', 'is', 'are', 'do', 'does', 'did', 'explain', 'describe', 'tell', 'walk',
  'як', 'що', 'чому', 'коли', 'де', 'який', 'хто', 'чи', 'поясніть', 'розкажіть', 'опишіть',
  'как', 'что', 'почему', 'зачем', 'когда', 'где', 'какой', 'кто', 'объясните', 'расскажите', 'опишите',
]);

function cleanSpeech(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/[.,!?;:()[\]{}"'`~–—]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isFillerOrBanter(text: string): boolean {
  const raw = (text || '').trim();
  if (!raw) return true;
  if (NOISE_OR_GREETING_RE.test(raw) || WEBINAR_CHATTER_RE.test(raw)) return true;

  const cleaned = cleanSpeech(raw);
  if (!cleaned) return true;
  if (CONVERSATIONAL_FILLER.has(cleaned)) return true;

  const words = cleaned.split(' ');
  if (words.length <= 2 && words.every((w) => CONVERSATIONAL_FILLER.has(w))) {
    return true;
  }
  return false;
}

export function isDanglingThought(text: string): boolean {
  const cleaned = cleanSpeech(text);
  if (!cleaned) return false;

  const words = cleaned.split(' ');
  const lastWord = words[words.length - 1];
  const lastTwo = words.slice(-2).join(' ');

  if (DANGLING_CONJUNCTIONS.has(lastWord) || DANGLING_CONJUNCTIONS.has(lastTwo)) {
    return true;
  }
  return DANGLING_ENDING_RE.test(text);
}

export function isActionableIntent(text: string): boolean {
  const raw = (text || '').trim();
  if (raw.length < 3) return false;
  if (isFillerOrBanter(raw)) return false;
  if (isDanglingThought(raw)) return false;

  if (raw.includes('?')) return true;

  const cleaned = cleanSpeech(raw);
  const words = cleaned.split(' ');

  if (words.length > 0 && QUESTION_STARTERS.has(words[0])) {
    return true;
  }

  if (words.length >= 2) {
    const twoWordStarter = `${words[0]} ${words[1]}`;
    if (twoWordStarter === 'tell me' || twoWordStarter === 'walk through' || twoWordStarter === 'can you') {
      return true;
    }
  }

  return words.length >= 4;
}

export function classifySpeechIntent(text: string): SpeechIntentClassification {
  const raw = (text || '').trim();
  if (!raw || isFillerOrBanter(raw)) {
    return { isActionable: false, intent: 'filler', confidence: 0.95 };
  }

  if (isDanglingThought(raw)) {
    return { isActionable: false, intent: 'dangling', confidence: 0.9 };
  }

  const cleaned = cleanSpeech(raw);
  const words = cleaned.split(' ');
  const hasQuestionMark = raw.includes('?');
  const startsWithQuestion = words.length > 0 && QUESTION_STARTERS.has(words[0]);

  if (hasQuestionMark || startsWithQuestion) {
    return { isActionable: true, intent: 'question', confidence: 0.95 };
  }

  if (words.length >= 4) {
    return { isActionable: true, intent: 'statement', confidence: 0.85 };
  }

  return { isActionable: false, intent: 'filler', confidence: 0.7 };
}

