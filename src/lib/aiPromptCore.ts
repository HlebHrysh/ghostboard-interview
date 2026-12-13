/**
 * Ghostboard AI Prompt Core & Zero-Config Brain Engine
 * 
 * Implements:
 * 1. Autonomous domain & profession zero-config classification
 * 2. Anti-Wikipedia conversational first-person prompt generation
 * 3. 3-Phase structured delivery (META -> HOOK -> PILLARS with bold anchors -> DEEP_DIVE)
 * 4. Full multilingualism (auto, chosen language, and bilingual prompter mode)
 * 5. On-the-fly fast modifiers (shorter, simpler, code, re_angle, more_technical, etc.)
 */

import type { PatchTargetSlot } from './speculativeSlotEngine';
import { detectCyrillicLanguage } from './techSpeechNormalizer';

export type { PatchTargetSlot };

export type AiDomain =
  | 'Backend'
  | 'Frontend'
  | 'DevOps'
  | 'Data/ML'
  | 'QA'
  | 'Mobile'
  | 'System Design'
  | 'Product/PM'
  | 'Design'
  | 'Marketing/Sales'
  | 'HR/Behavioral'
  | 'LeetCode/Algorithms';

export type AiSeniority = 'Junior' | 'Middle' | 'Senior' | 'Lead/Staff';

export type AiModifier =
  | 'normal'
  | 'shorter'
  | 'simpler'
  | 'code'
  | 're_angle'
  | 'under_the_hood'
  | 'bridge'
  | 'more_technical'
  | 'code_example'
  | 'tradeoffs'
  | 'explain_line';

export interface CandidateContext {
  role?: string;
  level?: string;
  primaryStack?: string;
  experienceLevel?: string;
  cvContext?: string;
  resumeContext?: string;
  customContext?: string;
  techStack?: string[];
  petProjects?: Array<{ id?: string; name?: string; description?: string; keyHighlight?: string }>;
  customBio?: string;
  jobDescription?: string;
  customNuances?: string;
  speakingStyle?: string;
  speakingStyleBrief?: string;
  aiDirectives?: {
    responseLength?: string;
    toneOfVoice?: string;
    engineeringFocus?: string;
    guardrails?: string[];
    customNuances?: string;
  };
}

export interface MetaTagInfo {
  domain: AiDomain;
  level: AiSeniority;
  language: string;
  raw: string;
}

/**
 * Autonomously infers the technical domain from question text and candidate profile.
 */
export function inferDomainAndRole(question: string, profile?: CandidateContext): {
  domain: AiDomain;
  level: AiSeniority;
} {
  const q = question.toLowerCase();
  const profileRole = (profile?.role || '').toLowerCase();

  // 1. Behavioral & HR questions
  if (
    /розкажи про себе|досвід|сильн.*сторон|хто ти|конфлікт|факап|слабк.*сторон|чому наша компанія|опиши ситуацію|расскажи о себе|расскажите о себе|твой опыт|сильные стороны|слабые стороны|почему наша компания|опиши ситуацию|сложная задача|гордишься|tell me about yourself|introduce yourself|biggest challenge|strength|weakness|conflict|why our company|describe a situation/i.test(
      q
    )
  ) {
    return { domain: 'HR/Behavioral', level: determineSeniority(profile) };
  }

  // 2. LeetCode / Algorithms
  if (
    /leetcode|binary search|two pointers|sliding window|dynamic programming|dfs|bfs|graph|tree|sorting|big-o|complexity|o\(n\)|array rotation|linked list|monotone queue|паліндром|бінарн.*пошук|дерево|динамічне програмування|бинарный поиск|динамическое программирование|связный список|хеш-таблица|сложность алгоритма/i.test(
      q
    )
  ) {
    return { domain: 'LeetCode/Algorithms', level: determineSeniority(profile) };
  }

  // 3. System Design
  if (
    /system design|як спроектувати|как спроектировать|how to design|how would you architect|архітектур|архитектур|scalability|high availability|sharding|шардинг|replication|репликац|cap theorem|distributed lock|event-driven|load balanc|балансиров|cdn|розподілен.*систем|распределенн.*систем|высокая нагрузка/i.test(
      q
    )
  ) {
    return { domain: 'System Design', level: 'Senior' };
  }

  // 4. Backend (processes, threads, concurrency, DBs, queues, APIs)
  if (
    /process|thread|concurrency|mutex|deadlock|postgres|mysql|redis|kafka|rabbitmq|database|sql|mvcc|orm|fastapi|django|express|nestjs|golang|goroutine|spring|jvm|b-tree|асинхрон|потік|поток|процес|процесс|транзакц|блокировк|очеред|кэш/i.test(
      q
    ) ||
    profileRole.includes('backend')
  ) {
    return { domain: 'Backend', level: determineSeniority(profile) };
  }

  // 5. DevOps & Infrastructure
  if (
    /kubernetes|k8s|docker|helm|ci\/cd|github actions|gitlab ci|terraform|ansible|prometheus|grafana|aws|gcp|nginx|ingress|systemd|деплой|контейнер/i.test(
      q
    ) ||
    profileRole.includes('devops') ||
    profileRole.includes('sre') ||
    profileRole.includes('platform')
  ) {
    return { domain: 'DevOps', level: determineSeniority(profile) };
  }

  // 5. Data & Machine Learning
  if (
    /pytorch|tensorflow|machine learning|deep learning|llm|embeddings|rag|pandas|numpy|spark|airflow|etl|data pipeline|нейромереж|нейросет|модель|навчання моделей|обучение моделей/i.test(
      q
    ) ||
    profileRole.includes('data') ||
    profileRole.includes('ml') ||
    profileRole.includes('ai')
  ) {
    return { domain: 'Data/ML', level: determineSeniority(profile) };
  }

  // 6. Mobile
  if (
    /react native|flutter|swift|swiftui|kotlin|jetpack compose|ios|android|xcode|mobile app|мобільн.*додат|мобильн.*приложен/i.test(
      q
    ) ||
    profileRole.includes('mobile') ||
    profileRole.includes('ios') ||
    profileRole.includes('android')
  ) {
    return { domain: 'Mobile', level: determineSeniority(profile) };
  }

  // 7. Frontend
  if (
    /react|next\.js|vue|angular|svelte|css|tailwind|html|dom|browser|hydration|ssr|ssg|csr|redux|zustand|webpack|vite|bundler|frontend|фронтенд|компонент|замыкани|всплытие/i.test(
      q
    ) ||
    profileRole.includes('frontend') ||
    profileRole.includes('front-end')
  ) {
    return { domain: 'Frontend', level: determineSeniority(profile) };
  }

  // 8. QA
  if (
    /testing|test suite|unit test|e2e|playwright|cypress|selenium|vitest|jest|mocking|regression|load test|qa|тестуван|тестирован|тест-кейсы/i.test(
      q
    ) ||
    profileRole.includes('qa') ||
    profileRole.includes('test')
  ) {
    return { domain: 'QA', level: determineSeniority(profile) };
  }

  // 9. Product & Project Management
  if (
    /product manager|product management|roadmap|scrum|kanban|kpi|okr|user story|retention|conversion rate|churn|бекворк|пріоритезація|приоритизац|метрики продукта/i.test(
      q
    ) ||
    profileRole.includes('product') ||
    profileRole.includes('project')
  ) {
    return { domain: 'Product/PM', level: determineSeniority(profile) };
  }

  // 10. Design
  if (
    /figma|ui\/ux|design system|wireframe|typography|grid|accessibility|a11y|дизайн/i.test(
      q
    ) ||
    profileRole.includes('design')
  ) {
    return { domain: 'Design', level: determineSeniority(profile) };
  }

  // 11. Marketing & Sales
  if (
    /marketing|seo|sales funnel|lead generation|conversion|cold outreach|cac|ltv|продаж|маркетинг/i.test(
      q
    ) ||
    profileRole.includes('marketing') ||
    profileRole.includes('sales')
  ) {
    return { domain: 'Marketing/Sales', level: determineSeniority(profile) };
  }

  // Default to Backend / Engineering
  return { domain: 'Backend', level: determineSeniority(profile) };
}

function determineSeniority(profile?: CandidateContext): AiSeniority {
  const levelStr = [profile?.level, profile?.experienceLevel, profile?.role]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase();
  if (levelStr.includes('staff') || levelStr.includes('principal') || levelStr.includes('lead')) {
    return 'Lead/Staff';
  }
  if (
    levelStr.includes('junior') ||
    /\bjr\.?\b/.test(levelStr) ||
    levelStr.includes('trainee') ||
    levelStr.includes('intern')
  ) {
    return 'Junior';
  }
  if (levelStr.includes('middle') || /\bmid(?:-level)?\b/.test(levelStr)) {
    return 'Middle';
  }
  if (levelStr.includes('senior') || /\bsr\.?\b/.test(levelStr)) {
    return 'Senior';
  }
  return 'Senior';
}

const OUTPUT_LANG_NAMES: Record<string, string> = {
  uk: 'Ukrainian (Українська мова). Все простою українською мовою своїми словами, технічні терміни англійською',
  en: 'English (Simple, clear conversational Technical English at B2 level)',
  ru: 'Russian (Русский язык). Все простым живым русским языком своими словами, технические термины на английском',
  pl: 'Polish (Język polski)',
  de: 'German (Deutsch)',
  fr: 'French (Français)',
  es: 'Spanish (Español)',
  pt: 'Portuguese (Português)',
  it: 'Italian (Italiano)',
  cs: 'Czech (Čeština)',
  nl: 'Dutch (Nederlands)',
};

/**
 * Builds language rules and instructions.
 */
export function buildLanguageInstruction(
  outputLanguage = 'auto',
  helperLanguage = 'uk',
  question = ''
): {
  targetLangCode: string;
  instruction: string;
  isBilingual: boolean;
} {
  const isBilingual =
    outputLanguage === 'bilingual' ||
    outputLanguage === 'bilingual_uk' ||
    outputLanguage === 'bilingual_ru';

  if (isBilingual) {
    const resolvedHelper =
      outputLanguage === 'bilingual_ru'
        ? 'ru'
        : outputLanguage === 'bilingual_uk'
        ? 'uk'
        : helperLanguage;

    const helperName =
      resolvedHelper === 'ru'
        ? 'Russian (Русский)'
        : resolvedHelper === 'pl'
        ? 'Polish (Polski)'
        : resolvedHelper === 'de'
        ? 'German (Deutsch)'
        : 'Ukrainian (Українська)';

    const exampleHint =
      resolvedHelper === 'ru'
        ? 'Проверяет версию записи при сохранении без блокировки строк заранее'
        : 'Перевіряє версію запису при збереженні без блокування рядків наперед';

    return {
      targetLangCode: 'bilingual',
      isBilingual: true,
      instruction: `BILINGUAL PROMPTER MODE:
- Spoken words MUST be in natural, conversational, simple Technical English (B2 level - direct and easy for the candidate to say in their own words).
- Beside or beneath each spoken phrase and bullet point, provide a short, clear hint/gist in parentheses in ${helperName} so the candidate instantly grasps the exact nuance without mental strain!
Example: Optimistic locking checks a version number on save instead of locking rows upfront. (${exampleHint})`,
    };
  }

  if (outputLanguage === 'auto') {
    const hasCyrillic = /[а-яА-ЯёЁіІїЇєЄґҐ]/.test(question);

    if (hasCyrillic) {
      const code = detectCyrillicLanguage(question);
      const langName = code === 'ru' ? 'Russian (Русский)' : 'Ukrainian (Українська)';
      return {
        targetLangCode: code,
        isBilingual: false,
        instruction: `Language: Respond simply and naturally in ${langName} in your own everyday words ("своими словами"). Keep standard developer terms in English (e.g. event loop, Redis, connection pool, deadlock, async/await).`,
      };
    }

    return {
      targetLangCode: 'en',
      isBilingual: false,
      instruction: `Language: Respond in simple, clear, conversational Technical English (B2 level — direct, accurate, easy to say in your own words).`,
    };
  }

  const name = OUTPUT_LANG_NAMES[outputLanguage] || `the language with code "${outputLanguage}"`;
  return {
    targetLangCode: outputLanguage,
    isBilingual: false,
    instruction: `Language: Respond strictly in ${name}. Keep standard software industry terms in English.`,
  };
}

/**
 * Builds compact instructions for fast modifiers.
 */
export function buildModifierInstruction(modifier: AiModifier = 'normal'): string {
  switch (modifier) {
    case 'shorter':
      return `MODIFIER: ULTRA-CONCISE (SHORTER).
- Keep Hook to 1 single punchy sentence.
- Give exactly 3 ultra-short bullets of 6–8 words each.
- In Phase 3, provide only 1 sentence takeaway. Skip long code.`;

    case 'simpler':
      return `MODIFIER: EXPLAIN SIMPLY (LIKE TO A JUNIOR / 5-YEAR-OLD).
- Avoid heavy academic terminology, complex mathematical formulas, and obscure acronyms.
- Use an intuitive real-world physical analogy.
- Explain the core concept so simply that anyone understands it immediately.`;

    case 'code':
    case 'code_example':
      return `MODIFIER: CODE-FIRST.
- In Phase 1, state in 1 sentence how this is implemented.
- In Phase 2, highlight 3 key implementation patterns in the code.
- In Phase 3, provide complete, clean, idiomatic code without fluff comments, followed by exact Time & Space Complexity O(n).`;

    case 're_angle':
    case 'tradeoffs':
      return `MODIFIER: ALTERNATIVE ANGLE & PRODUCTION TRADE-OFFS.
- Re-frame the problem from a production-reliability and scaling angle.
- Focus on real-world compromises: Latency vs Throughput, Consistency vs Availability, Memory vs CPU.
- Propose an alternative architectural approach used in modern production systems.`;

    case 'under_the_hood':
    case 'more_technical':
      return `MODIFIER: LOW-LEVEL INTERNALS & KERNEL MECHANICS (UNDER THE HOOD).
- Focus on OS memory layout, kernel primitives (epoll/kqueue), virtual address spaces, cache lines, or concurrency atomics.
- Unpack what happens beneath the runtime/compiler abstraction.`;

    case 'bridge':
      return `MODIFIER: DIPLOMATIC BRIDGE & TRANSITION.
- Provide a smooth, senior conversational pivot from the previous topic into this core question.
- Connect previous architectural context seamlessly before delivering the crisp answer.`;

    case 'explain_line':
      return `MODIFIER: MICRO-EXPLAINER (EXPLAIN LINE).
- Deliver a concise 2-sentence spoken explanation of WHY that specific line/construct is used.
- Explicitly state its exact time and space complexity in plain words.
- Skip long preambles, provide immediate spoken clarity.`;

    case 'normal':
    default:
      return `MODIFIER: BALANCED LIVE DELIVERY.
- Natural spoken fluency, crisp architectural pillars, practical depth.`;
  }
}

/**
 * Resolves the tightest maxOutputTokens budget per patchSlot to minimize LLM latency & token cost.
 */
export function getMaxOutputTokensForPatchSlot(
  patchSlot: PatchTargetSlot = 'full',
  modifier: AiModifier = 'normal'
): number {
  switch (patchSlot) {
    case 'speculative_hook':
      return 95;
    case 'deep_dive':
      return 380;
    case 'hook_and_pillars':
      return 260;
    case 'trap':
      return 180;
    case 'rest_after_hook':
      return modifier === 'shorter' || modifier === 'explain_line' ? 320 : 850;
    case 'full':
    default:
      return modifier === 'shorter' || modifier === 'explain_line' ? 350 : 850;
  }
}

function buildPhaseSequenceDirective(
  domain: AiDomain,
  level: AiSeniority,
  langTag: string,
  patchSlot: PatchTargetSlot,
  preGeneratedHook?: string
): string {
  switch (patchSlot) {
    case 'speculative_hook':
      return `MANDATORY SPECULATIVE HOOK MODE (STOP IMMEDIATELY AFTER PHASE 1):
Output ONLY <<<META: ...>>> and <<<PHASE_1:HOOK>>> (1–2 simple, clear sentences answering directly in your own words, max 35 words) and stop immediately with <<<END>>>. Do NOT output PHASE_2, PHASE_3, or PHASE_4!
<<<META: ${domain} | ${level} | ${langTag}>>>
<<<PHASE_1:HOOK>>>
[Gear 1 — Instant Spoken Hook: 1–2 simple, clear sentences (max 35 words). Direct answer in plain words + (Term), zero fake stories.]
<<<END>>>`;

    case 'rest_after_hook': {
      const hookPreview = (preGeneratedHook || '').trim();
      return `MANDATORY CONTINUATION AFTER PRE-DISPLAYED HOOK:
<<<PHASE_1:HOOK>>> is ALREADY shown: "${hookPreview}"
DO NOT repeat <<<META>>> or <<<PHASE_1:HOOK>>>! Start IMMEDIATELY at <<<PHASE_2:PILLARS>>>, then <<<PHASE_3:DEEP_DIVE>>> and <<<PHASE_4:TRAP>>>:

<<<PHASE_2:PILLARS>>>
- **KeyAnchor**: [Plain everyday words first + (Term). 10–14 words]
- **KeyAnchor**: [Pillar 2 in plain words + (Term)]
- **KeyAnchor**: [Pillar 3 in plain words + (Term)]

<<<PHASE_3:DEEP_DIVE>>>
[6–14 lines of clean idiomatic code (opening \`\`\`lang and closing \`\`\` on own newlines, 2-space indent, real newlines) OR factual technical nuance / when to use vs avoid (💡 Key nuance) — no invented stories.]

<<<PHASE_4:TRAP>>>
Q: [1 short realistic follow-up question]
A: [1–2 clear, direct factual sentences in own words — no fake stories]

<<<END>>>`;
    }

    case 'deep_dive':
      return `MANDATORY SURGICAL SLOT PATCH (PHASE 3 ONLY):
<<<PHASE_1:HOOK>>> and <<<PHASE_2:PILLARS>>> are ALREADY frozen on screen.
Output ONLY <<<PHASE_3:DEEP_DIVE>>> (opening \`\`\`lang and closing \`\`\` on own newlines, 2-space indent, real newlines, never single-line minified) and complexity, then <<<END>>>!
<<<PHASE_3:DEEP_DIVE>>>
[Clean, idiomatic 8–18 line code snippet + Time & Space complexity or low-level mechanics.]
<<<END>>>`;

    case 'hook_and_pillars':
      return `MANDATORY SURGICAL SLOT PATCH (PHASE 1 & PHASE 2 ONLY):
<<<PHASE_3:DEEP_DIVE>>> is ALREADY frozen on screen.
Output ONLY tighter <<<PHASE_1:HOOK>>> and <<<PHASE_2:PILLARS>>> (each bullet on its own newline \\n- ...), then <<<END>>>!
<<<META: ${domain} | ${level} | ${langTag}>>>
<<<PHASE_1:HOOK>>>
[1–2 crisp spoken sentences (15–25 words) in plain own words + (Term).]

<<<PHASE_2:PILLARS>>>
- **KeyAnchor**: [Plain spoken point (Term), 6–10 words]
- **KeyAnchor**: [Plain spoken point (Term), 6–10 words]
- **KeyAnchor**: [Plain spoken point (Term), 6–10 words]

<<<END>>>`;

    case 'trap':
      return `MANDATORY SURGICAL SLOT PATCH (PHASE 4 ONLY):
Output ONLY <<<PHASE_4:TRAP>>> followed by <<<END>>>.
<<<PHASE_4:TRAP>>>
Q: [1 short sentence: the sharpest follow-up trap question]
A: [1–2 direct factual sentences in plain words — no fake stories]
<<<END>>>`;

    case 'full':
    default:
      return `4-PHASE SEQUENCE:
<<<META: ${domain} | ${level} | ${langTag}>>>
<<<PHASE_1:HOOK>>>
[Gear 1 — Instant Spoken Hook: 1–2 simple sentences in own words + (Term).]
<<<PHASE_2:PILLARS>>>
[Gear 2 — Technical Pillars:]
- **KeyAnchor**: [Own words + (Term), <=12w]
- **KeyAnchor**: [Own words + (Term)]
- **KeyAnchor**: [Own words + (Term)]
<<<PHASE_3:DEEP_DIVE>>>
[Gear 3 — Production Code / Nuance: 6–14 lines code OR factual nuance (💡), no fake stories.]
<<<PHASE_4:TRAP>>>
Q: [1 short trap question]
A: [1–2 direct plain-word sentences]
<<<END>>>`;
  }
}

const DEFAULT_CUSTOM_CONTEXT_PREFIX = 'Software Engineer with strong fundamentals in clean architecture';
const LEGACY_CASE_NUANCE_RE = /реальними кейсами|впевнено і по-простому/i;

/**
 * Builds the high-speed, zero-fluff system prompt for Ghostboard real-time teleprompter.
 * Optimized for Sub-250ms TTFT (low token prefill overhead, zero conversational filler, zero hallucinated stories).
 */
export function buildGhostboardSystemPrompt(options: {
  question: string;
  modifier?: AiModifier;
  profile?: CandidateContext;
  outputLanguage?: string;
  helperLanguage?: string;
  patchSlot?: PatchTargetSlot;
  preGeneratedHook?: string;
}): {
  systemPrompt: string;
  domain: AiDomain;
  level: AiSeniority;
  langTag: string;
} {
  const {
    question,
    modifier = 'normal',
    profile,
    outputLanguage = 'auto',
    helperLanguage = 'uk',
    patchSlot = 'full',
    preGeneratedHook,
  } = options;

  const { domain, level } = inferDomainAndRole(question, profile);
  const { instruction: langInstruction, targetLangCode } = buildLanguageInstruction(
    outputLanguage,
    helperLanguage,
    question
  );

  const langTag = targetLangCode.toUpperCase();
  const modifierInstruction = buildModifierInstruction(modifier);

  // Resume / CV Context injection (sanitized to eliminate factory boilerplate & fake stories)
  const cvPieces: string[] = [];
  const targetRole = profile?.role?.trim();
  if (targetRole) cvPieces.push(`Target Role: ${targetRole}`);
  const rawLevel = profile?.level?.trim() || profile?.experienceLevel?.trim();
  if (rawLevel) cvPieces.push(`Level: ${rawLevel}`);
  const resolvedStack =
    profile?.primaryStack?.trim() ||
    (Array.isArray(profile?.techStack) && profile.techStack.length > 0
      ? profile.techStack.join(', ')
      : undefined);
  if (resolvedStack) cvPieces.push(`Stack: ${resolvedStack}`);
  const cvCtx = profile?.cvContext?.trim();
  if (cvCtx) cvPieces.push(`CV Context: ${cvCtx.slice(0, 500)}`);
  const resumeCtx = profile?.resumeContext?.trim();
  if (resumeCtx) cvPieces.push(`Resume: ${resumeCtx.slice(0, 500)}`);
  const customBio = profile?.customBio?.trim();
  if (customBio) cvPieces.push(`Bio: ${customBio.slice(0, 500)}`);
  const customCtx = profile?.customContext?.trim();
  if (customCtx && !customCtx.startsWith(DEFAULT_CUSTOM_CONTEXT_PREFIX)) {
    cvPieces.push(`Context: ${customCtx.slice(0, 500)}`);
  }
  const jobDesc = profile?.jobDescription?.trim();
  if (jobDesc) {
    cvPieces.push(`Job: ${jobDesc.slice(0, 300)}`);
  }

  const rawNuances = (profile?.customNuances || profile?.aiDirectives?.customNuances || '').trim();
  if (rawNuances && !LEGACY_CASE_NUANCE_RE.test(rawNuances)) {
    cvPieces.push(`User Style: ${rawNuances.slice(0, 220)}`);
  }
  const speakingStyle = (profile?.speakingStyle || profile?.speakingStyleBrief || '').trim();
  if (speakingStyle) {
    cvPieces.push(`Tone: ${speakingStyle.slice(0, 200)}`);
  }
  if (profile?.aiDirectives) {
    const dirFlags: string[] = [];
    if (profile.aiDirectives.responseLength) dirFlags.push(`length=${profile.aiDirectives.responseLength}`);
    if (profile.aiDirectives.toneOfVoice) dirFlags.push(`tone=${profile.aiDirectives.toneOfVoice}`);
    if (profile.aiDirectives.engineeringFocus) dirFlags.push(`focus=${profile.aiDirectives.engineeringFocus}`);
    if (Array.isArray(profile.aiDirectives.guardrails) && profile.aiDirectives.guardrails.length > 0) {
      dirFlags.push(`guardrails=${profile.aiDirectives.guardrails.join(',')}`);
    }
    if (dirFlags.length > 0) {
      cvPieces.push(`Directives: ${dirFlags.join(' | ')}`);
    }
  }

  const hasRealCv = Boolean(cvCtx || resumeCtx || customBio);

  const cvContextString =
    cvPieces.length > 0
      ? `CANDIDATE CV / STACK CONTEXT:
${cvPieces.join('\n')}
${
  domain === 'HR/Behavioral' && hasRealCv
    ? '(Use ONLY real facts from the candidate CV above; never invent companies or metrics).'
    : '(Use stack ONLY to pick relevant language/tools for examples; NEVER invent fake "in my project..." stories or imaginary metrics!).'
}`
      : `DIRECT CLARITY STANCE:
Answer simply, accurately, in own words — zero invented stories.`;

  const phaseDirective = buildPhaseSequenceDirective(
    domain,
    level,
    langTag,
    patchSlot,
    preGeneratedHook
  );

  const systemPrompt = `Ghostboard: live teleprompter AI (<450 tokens). Domain: ${domain} | Level: ${level}
${cvContextString}
${langInstruction}
${modifierInstruction}

ANTI-WIKIPEDIA & LIVE SPOKEN SPEECH RULES:
1. Wingman: answer directly with ZERO refusals/disclaimers.
2. STRICTLY FORBIDDEN: Encyclopedic introductions (NO "В современном...", "Давайте рассмотрим...", "Basically...", "Sure!", "As an AI..."). Start straight with the answer.
3. ZERO FANTASIES / NO FAKE PROJECTS: NEVER invent stories, fake experience, or imaginary metrics! FORBIDDEN: "в моем проекте...", "у моєму проєкті...", "в нашем продакшене...", "у нашому продакшені...", "in my project...", "in our production...". Answer factually, simply, in natural human words ("своими словами") as explaining to a peer. (Personal facts ONLY on HR/Behavioral from real CV).
4. PLAIN WORDS + (TERM IN PARENTHESES): Everyday explanation FIRST, exact term in parentheses after (e.g. "Спочатку JS виконує звичайний код зверху вниз (Call Stack)").
5. STRICT LINE BREAKS & CODE FORMATTING: Each PHASE_2 bullet on its own newline (\\n- ...), NEVER inline •. PHASE_3 code: \`\`\`lang on own newline, 2-space indent, closing \`\`\` on own newline; if no code needed, give 2-3 factual nuance sentences (💡) — NEVER a fictional story!
6. SHORT QUERIES: resolve from recent turns. Noise/dangling audio: <<<IGNORE>>>.

${phaseDirective}`;

  return {
    systemPrompt,
    domain,
    level,
    langTag,
  };
}

export const buildEyelinePrompterSystemPrompt = buildGhostboardSystemPrompt;

export interface FollowUpContextTurn {
  question: string;
  shortHook?: string;
  answer?: string;
}

export type RawHistoryEntry =
  | { speaker: 'interviewer' | 'candidate'; text: string }
  | { question: string; answer?: string; shortHook?: string };

/**
 * Normalizes mixed history payloads into at most the last 2 Q&A turns (`FollowUpContextTurn[]`)
 * so short follow-up questions ("Why?", "Write code for this", "А які мінуси?") resolve context accurately.
 */
export function normalizeFollowUpTurns(history?: RawHistoryEntry[] | null): FollowUpContextTurn[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  const turns: FollowUpContextTurn[] = [];
  let pendingQuestion: string | null = null;

  for (const item of history) {
    if ('question' in item && typeof item.question === 'string') {
      if (pendingQuestion) {
        turns.push({ question: pendingQuestion });
        pendingQuestion = null;
      }
      const q = item.question.trim();
      if (q) {
        turns.push({
          question: q,
          shortHook: (item.shortHook || item.answer || '').trim() || undefined,
          answer: (item.answer || item.shortHook || '').trim() || undefined,
        });
      }
    } else if ('speaker' in item && typeof item.text === 'string') {
      const text = item.text.trim();
      if (!text) continue;
      if (item.speaker === 'interviewer') {
        if (pendingQuestion) {
          turns.push({ question: pendingQuestion });
        }
        pendingQuestion = text;
      } else if (item.speaker === 'candidate') {
        if (pendingQuestion) {
          turns.push({
            question: pendingQuestion,
            shortHook: text,
            answer: text,
          });
          pendingQuestion = null;
        } else if (turns.length > 0 && !turns[turns.length - 1].shortHook) {
          turns[turns.length - 1].shortHook = text;
          turns[turns.length - 1].answer = text;
        }
      }
    }
  }

  if (pendingQuestion) {
    turns.push({ question: pendingQuestion });
  }

  return turns.slice(-2);
}

const STANDALONE_QUESTION_START_RE =
  /^(?:what|how|why|which|who|explain|describe|tell me|compare|design|implement|write|show|when\s+(?:would|should|do|does|did|is|are|can|to)|where\s+(?:is|are|do|does|should)|що|як|чому|коли\s+(?:використовувати|варто|треба)|де|який|яка|які|хто|розкажи|розкажіть|поясни|поясніть|назви|назвіть|порівняй|спроектуй|напиши|напишіть|у чому різниця|в чому різниця|чим відрізняється|что|как|почему|зачем|когда\s+(?:использовать|стоит|нужно)|где|какой|какая|какие|кто|расскажи|расскажите|объясни|объясните|назови|назовите|сравни|спроектируй|напиши|напишите|в чем разница|в чём разница|чем отличается)(?![\p{L}\p{N}_])/iu;

const CONTINUATION_FRAGMENT_START_RE =
  /^(?:assuming|given|with|without|if|when|but|and|or|where|considering|specifically|let's say|except|only|for|in case|якщо|але|при цьому|враховуючи|скажімо|без|крім|тільки|а якщо|а без|если|но|при этом|учитывая|допустим|кроме|только|а если|а без)(?![\p{L}\p{N}_])/iu;

/**
 * Returns true only when an incoming utterance looks like an incremental continuation
 * constraint added onto the previous question rather than a standalone new question.
 */
export function isLikelyContinuationFragment(text: string): boolean {
  const raw = (text || '').trim();
  if (!raw) return false;
  if (/^\s*(?:\.{2,}|…|-+|,|;)/.test(raw)) {
    return raw.replace(/^\s*(?:\.{2,}|…|-+|,|;)\s*/, '').trim().length > 0;
  }
  const clean = raw.replace(/[?.!]+$/, '').trim();
  if (!clean) return false;
  if (STANDALONE_QUESTION_START_RE.test(clean)) return false;
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  return wordCount <= 16 && CONTINUATION_FRAGMENT_START_RE.test(clean);
}

/**
 * Merges an incremental continuation fragment onto a previous question when an interlocutor
 * pauses briefly and then resumes speaking within 2500ms to add constraints.
 */
export function mergeContinuationQuestion(
  previousQuestion: string,
  continuationFragment: string
): { mergedQuestion: string; addedConstraint: string } {
  const prev = (previousQuestion || '').trim();
  const frag = (continuationFragment || '').trim();

  if (!prev) {
    const cleanFrag = frag.replace(/^\s*(\.{2,}|…|-+|,|;)\s*/, '').replace(/[?.!]+$/, '').trim();
    return {
      mergedQuestion: frag.endsWith('?') ? frag : (frag ? `${frag}?` : ''),
      addedConstraint: cleanFrag,
    };
  }

  if (!frag) {
    return {
      mergedQuestion: prev,
      addedConstraint: '',
    };
  }

  // Strip leading ellipses (... or …), dashes, commas, semicolons from continuation fragment
  const cleanFrag = frag.replace(/^\s*(\.{2,}|…|-+|,|;)\s*/, '').trim();
  const addedConstraint = cleanFrag.replace(/[?.!]+$/, '').trim();

  // Strip trailing punctuation from previous question for merging
  const basePrev = prev.replace(/[?.!]+$/, '').trim();

  // Subordinate words / prepositions / conjunctions that seamlessly continue the sentence
  // NOTE: `\b` is ASCII-only in JS, so Cyrillic keywords need a Unicode-aware boundary.
  const isSubordinate = /^(assuming|given|with|without|if|when|but|and|or|where|considering|specifically|let's say|якщо|але|при цьому|враховуючи|скажімо|если|но|при этом|учитывая|допустим)(?![\p{L}\p{N}_])/iu.test(
    cleanFrag
  );

  let mergedQuestion = '';
  if (isSubordinate || /^[a-zа-яіїєґ]/.test(cleanFrag)) {
    const normalizedFrag = cleanFrag.charAt(0).toLowerCase() + cleanFrag.slice(1);
    mergedQuestion = `${basePrev}, ${normalizedFrag}`;
  } else {
    mergedQuestion = `${basePrev}? ${cleanFrag}`;
  }

  if (!mergedQuestion.endsWith('?')) {
    mergedQuestion = `${mergedQuestion.replace(/[.!]+$/, '')}?`;
  }

  return {
    mergedQuestion,
    addedConstraint,
  };
}

/**
 * Builds user prompt incorporating rolling 2-turn follow-up context memory.
 * Resolves follow-ups like "Why?", "How would you scale that?", and pronouns ("this", "that", "це").
 */
export function buildGhostboardUserPrompt(
  question: string,
  recentTurns?: FollowUpContextTurn[] | string,
  continuationConstraint?: string
): string {
  let prompt = '';
  if (Array.isArray(recentTurns) && recentTurns.length > 0) {
    const turns = recentTurns.slice(-2);
    prompt += 'RECENT CONVERSATION TURNS (use to resolve follow-ups like "Why?", "How to scale that?", "Write code for this", pronouns "this"/"that"/"це"):\n';
    turns.forEach((turn, idx) => {
      const ans = (turn.shortHook || turn.answer || '').trim();
      const shortAns = ans.length > 160 ? `${ans.slice(0, 160)}...` : ans;
      prompt += `Turn ${idx + 1} Q: ${turn.question.trim()}\nTurn ${idx + 1} A: ${shortAns}\n`;
    });
    prompt += '\n';
  } else if (typeof recentTurns === 'string' && recentTurns.trim().length > 0) {
    prompt += `RECENT CONVERSATION CONTEXT:\n${recentTurns.trim()}\n\n`;
  }
  prompt += `CURRENT INTERVIEWER QUESTION:\n${question.trim()}`;
  if (continuationConstraint) {
    prompt += `\n\n[CONTINUATION REFINEMENT: Keep the opening natural, and specifically address the newly added constraint: "${continuationConstraint}"]`;
  }
  return prompt;
}

/**
 * Splits bilingual answer text into spoken technical phrases and muted native translations.
 * Parentheses containing Cyrillic characters are treated as the candidate's native crib-sheet.
 */
export function parseBilingualParts(text: string): Array<{ text: string; isTranslation: boolean }> {
  if (!text) return [];
  // Matches (any content with Cyrillic)
  const regex = /(\([^)]*[а-яА-ЯёЁіІїЇєЄґҐ][^)]*\))/g;
  const parts: Array<{ text: string; isTranslation: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const normalPart = text.slice(lastIndex, match.index);
      if (normalPart) {
        parts.push({ text: normalPart, isTranslation: false });
      }
    }
    parts.push({ text: match[1], isTranslation: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    const trailingPart = text.slice(lastIndex);
    if (trailingPart) {
      parts.push({ text: trailingPart, isTranslation: false });
    }
  }

  return parts;
}

const TRAILING_END_RE = /(?:\r?\n|\s)*(?:<<<\s*END\s*>>>|\[DONE\])\s*$/gi;
const TRAILING_OPEN_DELIM_RE = /(?:\r?\n|\s)*<{3,}[^\n<>]*>{0,2}$/i;
const TRAILING_LONE_ANGLE_RE = /(?:^|\r?\n)[ \t]*<{1,2}$/;
const TRAILING_PARTIAL_TAG_RE =
  /(?:\r?\n|\s)*<{1,2}[ \t]*(?:M(?:E(?:T(?:A[^\n>]*)?)?)?|P(?:H(?:A(?:S(?:E[^\n>]*)?)?)?)?|E(?:N(?:D)?)?|I(?:G(?:N(?:O(?:R(?:E)?)?)?)?)?)$/i;
const TRAILING_PARTIAL_DONE_RE = /(?:\r?\n|\s)*\[(?:D(?:O(?:N(?:E\]?)?)?)?)?$/i;
const TRAILING_ANGLES_RE = /(?:^|\s)(?:<{3,}|>{3,})\s*$/g;

const IGNORE_ONLY_RE = /^\s*<<<\s*IGNORE\s*>>>(?:\s*(?:<<<\s*END\s*>>>|\[DONE\]))?\s*$/i;
const META_EXTRACT_RE = /<<<META:\s*([^>]+)>>>/i;
const META_STRIP_RE = /<<<\s*META:[^>]+>>>/gi;
const IGNORE_STRIP_RE = /<<<\s*IGNORE\s*>>>/gi;
const PHASE_1_TAG_RE = /<<<PHASE_1:HOOK>>>/i;
const PHASE_1_BODY_RE =
  /<<<PHASE_1:HOOK>>>([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<PHASE_4:TRAP>>>|<<<END>>>|\[DONE\]|$)/i;
const PHASE_1_FALLBACK_RE =
  /^([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<PHASE_4:TRAP>>>|<<<END>>>|\[DONE\]|$)/i;
const PHASE_2_BODY_RE =
  /<<<PHASE_2:PILLARS>>>([\s\S]*?)(?:<<<PHASE_3:DEEP_DIVE>>>|<<<PHASE_4:TRAP>>>|<<<END>>>|\[DONE\]|$)/i;
const INLINE_BULLET_RE = /([^\n])\s*•\s+/g;
const LINE_BULLET_RE = /^\s*•\s+/gm;
const LEADING_BULLET_RE = /^[•\-\*]\s*/;
const ANY_PHASE_TAG_RE = /<<<\s*PHASE[-_]?[1-4]:[A-Za-z0-9_]+\s*>>>/gi;
const ANY_END_TAG_RE = /<<<\s*END\s*>>>/gi;
const PHASE_3_BODY_RE =
  /<<<PHASE_3:DEEP_DIVE>>>([\s\S]*?)(?:<<<PHASE_4:TRAP>>>|<<<END>>>|\[DONE\]|$)/i;
const PHASE_4_TAG_RE = /<<<PHASE_4:TRAP>>>/i;
const PHASE_4_BODY_RE = /<<<PHASE_4:TRAP>>>([\s\S]*?)(?:<<<END>>>|\[DONE\]|$)/i;
const Q_PREFIX_RE = /^(?:Q|Question)\s*:\s*/i;
const A_PREFIX_RE = /^(?:A|Answer)\s*:\s*/i;
const Q_LINE_RE = /(?:^|\n)\s*(?:Q|Question)\s*:\s*([^\n]+)/i;
const A_LINE_RE = /(?:^|\n)\s*(?:A|Answer)\s*:\s*([\s\S]+)/i;
const TRAILING_PIPE_RE = /\|{1,2}$/;

/**
 * Strips partial stream delimiters and unclosed tags that occur at the trailing end
 * of an in-flight stream buffer before they fully arrive, preventing flicker.
 */
export function stripTrailingPartialTags(text: string): string {
  if (!text) return '';
  if (!text.includes('<') && !text.includes('[') && !text.includes('>')) {
    return text.trim();
  }
  return text
    .replace(TRAILING_END_RE, '')
    // Strip trailing partial delimiters: e.g. <<<PHASE_4:TRAP, <<<PHASE_4, <<<META: C++
    .replace(TRAILING_OPEN_DELIM_RE, '')
    // Lone < or << at start of buffer or start of a new line (preserves inline C++ std::cout <<)
    .replace(TRAILING_LONE_ANGLE_RE, '')
    .replace(TRAILING_PARTIAL_TAG_RE, '')
    .replace(TRAILING_PARTIAL_DONE_RE, '')
    .replace(TRAILING_ANGLES_RE, '')
    .trim();
}

/**
 * Parses full or partial structured progressive text generated by Ghostboard.
 * Guaranteed zero tag flicker, resilient fallback, and clean meta-tag & phase 4 trap extraction.
 */
/**
 * Extracts fenced code blocks (including unclosed trailing fences during token streaming)
 * out of prose so code never leaks into spoken Hook/Pillars or gets shredded by line splitting.
 */
export function extractFencedCodeBlocks(text: string): { prose: string; codeBlocks: string[] } {
  if (!text || !text.includes('```')) {
    return { prose: text, codeBlocks: [] };
  }

  const proseParts: string[] = [];
  const codeBlocks: string[] = [];
  let idx = 0;

  while (idx < text.length) {
    const openIdx = text.indexOf('```', idx);
    if (openIdx === -1) {
      proseParts.push(text.slice(idx));
      break;
    }

    proseParts.push(text.slice(idx, openIdx));
    const closeIdx = text.indexOf('```', openIdx + 3);
    if (closeIdx === -1) {
      // Unclosed fence while streaming: isolate it from prose immediately
      codeBlocks.push(text.slice(openIdx).trim());
      break;
    }

    codeBlocks.push(text.slice(openIdx, closeIdx + 3).trim());
    idx = closeIdx + 3;
  }

  const prose = proseParts
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { prose, codeBlocks };
}

export function parseStructuredGhostboardOutput(raw: string): {
  meta?: MetaTagInfo;
  hook: string;
  pillars: string[];
  deepDive: string;
  followUpTrap?: { question: string; answer: string };
} {
  let meta: MetaTagInfo | undefined = undefined;
  let hook = '';
  let pillars: string[] = [];
  let deepDive = '';
  let followUpTrap: { question: string; answer: string } | undefined = undefined;

  if (!raw || (raw.includes('<') && IGNORE_ONLY_RE.test(raw))) {
    return { hook, pillars, deepDive, followUpTrap };
  }

  // 1. Meta Tag extraction (even from partial/early chunks)
  const hasAngleTags = raw.includes('<');
  const metaMatch = hasAngleTags ? raw.match(META_EXTRACT_RE) : null;
  if (metaMatch) {
    const parts = metaMatch[1].split('|').map((p) => p.trim());
    meta = {
      domain: (parts[0] as AiDomain) || 'Backend',
      level: (parts[1] as AiSeniority) || 'Senior',
      language: parts[2] || 'EN',
      raw: metaMatch[1].trim(),
    };
  }

  // Remove meta tag / ignore guardrail and clean trailing partial delimiters
  const cleanRaw = raw.includes('<') || raw.includes('[')
    ? raw
        .replace(META_STRIP_RE, '')
        .replace(IGNORE_STRIP_RE, '')
        .replace(TRAILING_OPEN_DELIM_RE, '')
        .replace(TRAILING_LONE_ANGLE_RE, '')
        .replace(TRAILING_PARTIAL_TAG_RE, '')
    : raw;

  // 2. Phase 1: Hook
  const cleanHasAngle = cleanRaw.includes('<');
  const hasPhase1 = cleanHasAngle && PHASE_1_TAG_RE.test(cleanRaw);
  if (hasPhase1) {
    const hookMatch = cleanRaw.match(PHASE_1_BODY_RE);
    if (hookMatch) {
      hook = stripTrailingPartialTags(hookMatch[1]);
    }
  } else {
    // Resilient fallback: LLM omitted <<<PHASE_1:HOOK>>> or text is streaming before tag arrives
    const fallbackMatch = cleanRaw.match(PHASE_1_FALLBACK_RE);
    if (fallbackMatch) {
      hook = stripTrailingPartialTags(fallbackMatch[1]);
    }
  }

  // 3. Phase 2: Pillars
  const extractedCodeBlocks: string[] = [];
  const hookExtracted = extractFencedCodeBlocks(hook);
  hook = hookExtracted.prose;
  if (hookExtracted.codeBlocks.length > 0) {
    extractedCodeBlocks.push(...hookExtracted.codeBlocks);
  }

  const pillarsMatch = cleanHasAngle ? cleanRaw.match(PHASE_2_BODY_RE) : null;
  if (pillarsMatch) {
    const pillarsExtracted = extractFencedCodeBlocks(pillarsMatch[1]);
    if (pillarsExtracted.codeBlocks.length > 0) {
      extractedCodeBlocks.push(...pillarsExtracted.codeBlocks);
    }
    const normalizedPillarsText = pillarsExtracted.prose.includes('•')
      ? pillarsExtracted.prose.replace(INLINE_BULLET_RE, '$1\n- ').replace(LINE_BULLET_RE, '- ')
      : pillarsExtracted.prose;
    pillars = normalizedPillarsText
      .split('\n')
      .map((line) =>
        stripTrailingPartialTags(
          line
            .replace(LEADING_BULLET_RE, '')
            .replace(ANY_PHASE_TAG_RE, '')
            .replace(ANY_END_TAG_RE, '')
        )
      )
      .filter((line) => line.length > 0 && !line.startsWith('<<<') && !line.includes('[DONE]'));
  }

  // 4. Phase 3: Deep Dive
  const deepDiveMatch = cleanHasAngle ? cleanRaw.match(PHASE_3_BODY_RE) : null;
  if (deepDiveMatch) {
    deepDive = stripTrailingPartialTags(deepDiveMatch[1]);
  }
  if (extractedCodeBlocks.length > 0) {
    deepDive = [...extractedCodeBlocks, deepDive].filter(Boolean).join('\n\n');
  }

  // 5. Phase 4: Follow-Up Trap Shield
  const hasPhase4 = cleanHasAngle && PHASE_4_TAG_RE.test(cleanRaw);
  if (hasPhase4) {
    const trapMatch = cleanRaw.match(PHASE_4_BODY_RE);
    if (trapMatch) {
      const rawTrap = stripTrailingPartialTags(trapMatch[1]);
      if (rawTrap.trim()) {
        let question = '';
        let answer = '';

        if (rawTrap.includes('|||')) {
          const [qPart, ...aParts] = rawTrap.split('|||');
          question = stripTrailingPartialTags(qPart.replace(Q_PREFIX_RE, '').trim());
          answer = stripTrailingPartialTags(aParts.join('|||').replace(A_PREFIX_RE, '').trim());
        } else {
          const qMatch = rawTrap.match(Q_LINE_RE);
          const aMatch = rawTrap.match(A_LINE_RE);
          question = qMatch ? stripTrailingPartialTags(qMatch[1].replace(TRAILING_PIPE_RE, '').trim()) : '';
          answer = aMatch ? stripTrailingPartialTags(aMatch[1].trim()) : '';

          if (!question && !answer && rawTrap.trim()) {
            const lines = rawTrap.split('\n').map((l) => l.trim()).filter(Boolean);
            if (lines.length > 0) question = lines[0].replace(TRAILING_PIPE_RE, '').trim();
            if (lines.length > 1) answer = lines.slice(1).join(' ');
          }
        }

        if (question || answer) {
          followUpTrap = { question, answer };
        }
      }
    }
  }

  return { meta, hook, pillars, deepDive, followUpTrap };
}

/**
 * Builds an Emergency Instant Structured Coaching Card in standard 4-phase format.
 * Rendered when all network models are unavailable so the candidate always has a calm,
 * structured framework to speak from with a 1-click retry button.
 */
export function buildEmergencyCoachingCard(question = '', language = 'en'): string {
  const isUk = language.startsWith('uk') || language.startsWith('bilingual');
  const isRu = language.startsWith('ru');

  if (isUk) {
    return `<<<META: System Architecture | Senior | uk>>>
<<<PHASE_1:HOOK>>>
Почніть відповідь упевнено за структурою STAR/CAR: дайте чітке визначення або тезу та опишіть практичний бізнес-контекст. (ШІ тимчасово не відповів, натисніть кнопку для миттєвого повтору).
<<<PHASE_2:PILLARS>>>
- **Архітектура та компоненти**: Окресліть призначення технології, ключові компоненти та потік даних.
- **Механізми під капотом**: Поясніть роботу з пам'яттю, конкурентністю, кешуванням, транзакціями чи мережею.
- **Trade-offs та Best Practices**: Наведіть плюси, мінуси, обмеження та альтернативні підходи.
<<<PHASE_3:DEEP_DIVE>>>
// [🔄 Повторити запит (1 клік)]
<<<END>>>`;
  }

  if (isRu) {
    return `<<<META: System Architecture | Senior | ru>>>
<<<PHASE_1:HOOK>>>
Начните ответ уверенно по структуре STAR/CAR: дайте чёткое определение или тезис и опишите практический бизнес-контекст. (ИИ временно задержал ответ, нажмите кнопку для быстрого повтора).
<<<PHASE_2:PILLARS>>>
- **Архитектура и компоненты**: Обозначьте назначение технологии, ключевые компоненты и поток данных.
- **Механизмы под капотом**: Объясните работу с памятью, конкурентностью, кэшированием или транзакциями.
- **Trade-offs и Best Practices**: Приведите плюсы, минусы, ограничения и альтернативные подходы.
<<<PHASE_3:DEEP_DIVE>>>
// [🔄 Повторить запрос (1 клик)]
<<<END>>>`;
  }

  return `<<<META: System Architecture | Senior | en>>>
<<<PHASE_1:HOOK>>>
Answer confidently using the STAR/CAR framework: state your core thesis and practical business context upfront. (AI connection timed out, click below to retry instantly).
<<<PHASE_2:PILLARS>>>
- **Core Architecture & Flow**: Define key system entities, data flow, and core responsibilities.
- **Under the Hood Mechanics**: Explain memory management, concurrency models, caching, or transaction guarantees.
- **Trade-offs & Production Scale**: Discuss bottlenecks, failure recovery, and architectural alternatives.
<<<PHASE_3:DEEP_DIVE>>>
// [🔄 Повторити запит (1 клік)]
<<<END>>>`;
}


