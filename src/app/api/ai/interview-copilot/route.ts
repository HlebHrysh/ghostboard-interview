import { consumeUserTrialQuestion, getSessionUser } from '@/lib/serverDb';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { callGeminiWithFallback, FLASH_MODELS, getCleanGeminiKey } from '@/lib/geminiApi';
import { normalizeTechnicalSpeech, detectQuestionLanguage, isolateTargetQuestionHeuristics } from '@/lib/techSpeechNormalizer';
import { validateOrigin, checkRateLimit, getSafeCorsHeaders } from '@/lib/rateLimit';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/plans';
import { logger } from '@/lib/logger';
import { syncStore } from '@/lib/interviewSyncStore';

const log = logger.child({ component: 'interviewCopilot' });

const COPILOT_LANG_DIRECTIVES: Record<string, string> = {
  uk: `OUTPUT LANGUAGE: STRICTLY UKRAINIAN (Українська мова).
      - ALWAYS formulate all answer fields ("startHook", "quickAnswer", "hints", "deliveryTip") strictly in NATURAL, CONVERSATIONAL UKRAINIAN.
      - NEVER output in Russian!
      - Keep standard English technical terms intact (e.g. FastAPI, PostgreSQL, Celery, Redis, SQL, Docker, REST).`,
  en: `OUTPUT LANGUAGE: STRICTLY ENGLISH (Natural, Clear Technical English at B2 level).
      - Formulate ALL answer fields strictly in CLEAR, NATURAL, CONVERSATIONAL TECHNICAL ENGLISH (B2 level).
      - Keep sentences direct, punchy, confident, and easy to speak during an interview.`,
  ru: `OUTPUT LANGUAGE: STRICTLY RUSSIAN (Русский язык).
      - Formulate ALL answer fields strictly in CLEAR, NATURAL, CONVERSATIONAL TECHNICAL RUSSIAN (B2 level).
      - Keep standard English technical terms intact (e.g. FastAPI, PostgreSQL, Celery, Redis, Docker, REST).`,
  pl: `OUTPUT LANGUAGE: STRICTLY POLISH (język polski).
      - Formulate ALL answer fields in natural, conversational Polish (B2 level). Keep English technical terms intact.`,
  de: `OUTPUT LANGUAGE: STRICTLY GERMAN (Deutsch).
      - Formulate ALL answer fields in natural, clear German (B2 level). Keep English technical terms intact.`,
  fr: `OUTPUT LANGUAGE: STRICTLY FRENCH (Français).
      - Formulate ALL answer fields in natural, clear French (B2 level). Keep English technical terms intact.`,
  es: `OUTPUT LANGUAGE: STRICTLY SPANISH (Español).
      - Formulate ALL answer fields in natural, clear Spanish (B2 level). Keep English technical terms intact.`,
  pt: `OUTPUT LANGUAGE: STRICTLY PORTUGUESE (Português).
      - Formulate ALL answer fields in natural, clear Portuguese (B2 level). Keep English technical terms intact.`,
  it: `OUTPUT LANGUAGE: STRICTLY ITALIAN (Italiano).
      - Formulate ALL answer fields in natural, clear Italian (B2 level). Keep English technical terms intact.`,
  cs: `OUTPUT LANGUAGE: STRICTLY CZECH (Čeština).
      - Formulate ALL answer fields in natural, clear Czech (B2 level). Keep English technical terms intact.`,
  nl: `OUTPUT LANGUAGE: STRICTLY DUTCH (Nederlands).
      - Formulate ALL answer fields in natural, clear Dutch (B2 level). Keep English technical terms intact.`,
  bilingual: `OUTPUT LANGUAGE: BILINGUAL DUAL-STREAM PROMPTER MODE.
      - Primary spoken fields ("startHook", "quickAnswer", "hints", "deliveryTip") must be formulated in NATURAL, CONVERSATIONAL TECHNICAL ENGLISH (B2 level - effortless to speak aloud).
      - In addition, provide concise native hints/gist in Ukrainian in parentheses or in "nativeTranslation" so the candidate can instantly grasp the essence without cognitive fatigue.`,
  bilingual_uk: `OUTPUT LANGUAGE: BILINGUAL (ENGLISH + UKRAINIAN).
      - Primary spoken fields must be in CLEAR TECHNICAL ENGLISH (B2 level).
      - Accompany with Ukrainian context in parentheses or nativeTranslation.`,
  bilingual_ru: `OUTPUT LANGUAGE: BILINGUAL (ENGLISH + RUSSIAN).
      - Primary spoken fields must be in CLEAR TECHNICAL ENGLISH (B2 level).
      - Accompany with Russian context in parentheses or nativeTranslation.`,
};

const COPILOT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    question: { type: 'STRING' },
    startHook: { type: 'STRING' },
    quickAnswer: { type: 'STRING' },
    nativeTranslation: { type: 'STRING', nullable: true },
    hints: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    codeSnippet: { type: 'STRING', nullable: true },
    deliveryTip: { type: 'STRING', nullable: true },
    tag: { type: 'STRING' },
    confidenceScore: { type: 'NUMBER' },
    docReference: { type: 'STRING', nullable: true },
  },
  required: ['question', 'startHook', 'quickAnswer', 'hints', 'tag', 'confidenceScore'],
};

const INTRO_QUESTION_RE =
  /про себе|досвід|розкажи про|сильн.*сторон|хто ти|вас звати|резюме|tell.*about yourself|introduce yourself|your background|strengths/i;
const NULLISH_FIELD_RE = /^(?:null|none|undefined|n\/a)$/i;
const JSON_FENCE_RE = /^\s*```(?:json)?\s*|\s*```\s*$/gi;
const JSON_OBJECT_RE = /\{[\s\S]*\}/;
const BEARER_PREFIX_RE = /^Bearer\s+/i;

function sanitizeOptionalField(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || NULLISH_FIELD_RE.test(trimmed)) return undefined;
  return trimmed;
}

export const CopilotPayloadSchema = z.object({
  question: z.string().trim().min(1, 'Question cannot be empty').max(3000, 'Question exceeds maximum length'),
  locale: z.string().optional().default('auto'),
  outputLanguage: z
    .enum(['uk', 'en', 'ru', 'pl', 'de', 'fr', 'es', 'pt', 'it', 'cs', 'nl', 'bilingual', 'bilingual_uk', 'bilingual_ru', 'auto'])
    .optional()
    .default('uk'),
  nativeLanguage: z.string().optional().default('auto'),
  candidateProfile: z.any().optional(),
  history: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
      })
    )
    .optional()
    .default([]),
  refinement: z.string().optional(),
  existingQA: z.any().optional(),
  isConcise: z.boolean().optional().default(false),
  triggerMode: z.enum(['auto', 'enter']).optional().default('auto'),
  sessionMode: z.enum(['interview', 'meeting']).optional().default('interview'),
});

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getSafeCorsHeaders(req, 'POST, OPTIONS'),
  });
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403 });
    }

    const token =
      req.cookies.get("ghostboard_session")?.value ||
      req.headers.get("authorization")?.replace(BEARER_PREFIX_RE, '');

    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized. Please login to use Copilot.", code: "AUTH_REQUIRED" },
        { status: 401 }
      );
    }

    // Parallelize auth lookup, rate limit check, and request JSON parsing
    const [user, rateLimit, rawBody] = await Promise.all([
      getSessionUser(token),
      checkRateLimit(req, 25, 60000, 'copilot_ai'),
      req.json().catch(() => ({})),
    ]);

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Please login to use Copilot.", code: "AUTH_REQUIRED" },
        { status: 401 }
      );
    }

    if (user.isBanned) {
      return NextResponse.json(
        { error: "Your account has been suspended.", code: "ACCOUNT_SUSPENDED" },
        { status: 403 }
      );
    }

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Ліміт запитів до ШІ перевищено. Зачекайте ${rateLimit.retryAfterSec} сек.` },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const effectivePlan = resolveEffectivePlan(user);
    const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';

    if (!isPro && Number(user.trialQuestionsUsed || 0) >= FREE_TRIAL_QUESTIONS) {
      return NextResponse.json(
        {
          error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Please upgrade to Pro or Lifetime Plan.`,
          code: "TRIAL_LIMIT_REACHED"
        },
        { status: 403 }
      );
    }

    const parseResult = CopilotPayloadSchema.safeParse(rawBody);

    if (!parseResult.success) {
      const errorMsg = parseResult.error.issues.map((e) => e.message).join(', ');
      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    if (!isPro) {
      const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
      if (!trial.allowed) {
        return NextResponse.json(
          {
            error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Please upgrade to Pro or Lifetime Plan.`,
            code: "TRIAL_LIMIT_REACHED"
          },
          { status: 403 }
        );
      }
    }

    const {
      question,
      locale,
      outputLanguage,
      nativeLanguage,
      candidateProfile,
      history,
      refinement,
      existingQA,
      isConcise,
      triggerMode,
      sessionMode,
    } = parseResult.data;

    // Security & DoS prevention: enforce sane length limit
    const safeRawQuestion = question.trim().slice(0, 2500);
    const normalizedQuestion = normalizeTechnicalSpeech(safeRawQuestion);
    const heuristic = isolateTargetQuestionHeuristics(normalizedQuestion);
    const LANG_DIRECTIVES = COPILOT_LANG_DIRECTIVES;

    // Determine effective output language
    let effectiveOutputLang = outputLanguage || 'uk';
    if (effectiveOutputLang === 'auto') {
      const detected = detectQuestionLanguage(normalizedQuestion, locale);
      effectiveOutputLang = detected;
    }

    let effectiveNativeLang = nativeLanguage || 'auto';
    if (effectiveNativeLang === 'auto') {
      effectiveNativeLang = effectiveOutputLang === 'en' ? 'uk' : effectiveOutputLang;
    }

    const languageDirective = LANG_DIRECTIVES[effectiveOutputLang] || LANG_DIRECTIVES['en'];
    const translationDirective = (effectiveNativeLang && effectiveNativeLang !== effectiveOutputLang)
      ? `\nBILINGUAL DUAL-STREAM CRIB-SHEET DIRECTIVE:
- Candidate's native language is "${effectiveNativeLang}", while the spoken interview answer must be in "${effectiveOutputLang}".
- In "nativeTranslation": provide an accurate, high-clarity 1-2 sentence translation or gist in ${effectiveNativeLang} so the candidate can instantly understand subtle technical nuances without mental strain.`
      : '';
    const isEn = effectiveOutputLang === 'en';
    const isRu = effectiveOutputLang === 'ru';
    const geminiApiKey = getCleanGeminiKey();

    const candidateRole = candidateProfile?.role?.trim() || 'Software Engineer';
    const candidateLevel = candidateProfile?.level || (candidateProfile?.age ? (candidateProfile.age >= 28 ? 'senior' : candidateProfile.age >= 23 ? 'middle' : 'junior') : 'middle');
    const techStackStr = Array.isArray(candidateProfile?.techStack) && candidateProfile.techStack.length > 0
      ? candidateProfile.techStack.join(', ')
      : 'TypeScript, JavaScript, React, Next.js, Node.js, Python, PostgreSQL, Docker, REST API, Git';
    const realPetProjects = Array.isArray(candidateProfile?.petProjects)
      ? candidateProfile.petProjects.filter(
          (p: { id?: string; name?: string; description?: string; keyHighlight?: string }) =>
            p && p.id !== 'proj_default_1' && p.name && p.name !== 'High-Performance Web Platform'
        )
      : [];
    const petProjectsStr =
      realPetProjects.length > 0
        ? realPetProjects
            .map((p: { name?: string; description?: string; keyHighlight?: string }) =>
              `- ${p.name}: ${p.description}${p.keyHighlight ? ` (Key highlight: ${p.keyHighlight})` : ''}`
            )
            .join('\n')
        : '';
    const rawCustomCtx = (candidateProfile?.customContext || '').trim();
    const customContextStr =
      rawCustomCtx && !rawCustomCtx.startsWith('Software Engineer with strong fundamentals in clean architecture')
        ? rawCustomCtx
        : '';
    
    const jobDescriptionStr = candidateProfile?.jobDescription || '';
    const cvContextStr = [candidateProfile?.cvContext, user?.resumeContext].filter(Boolean).join('\n\n');
    const rawCustomNuances = (
      candidateProfile?.customNuances ||
      candidateProfile?.aiDirectives?.customNuances ||
      ''
    ).trim();
    const customNuancesStr = /реальними кейсами|впевнено і по-простому/i.test(rawCustomNuances)
      ? ''
      : rawCustomNuances;
    const speakingStyleStr = (
      candidateProfile?.speakingStyle ||
      candidateProfile?.speakingStyleBrief ||
      ''
    ).trim();

    const aiDirectives = candidateProfile?.aiDirectives;
    let compiledAiDirectives = '';
    if (aiDirectives) {
      const dirParts: string[] = [];
      if (aiDirectives.responseLength === 'ultra-concise') dirParts.push('• LENGTH: ULTRA-CONCISE (1-2 sentences max).');
      else if (aiDirectives.responseLength === 'bullets') dirParts.push('• STRUCTURE: BULLET POINTS ONLY (3 structured bullets with bold keywords).');
      else if (aiDirectives.responseLength === 'structured') dirParts.push('• STRUCTURE: STRUCTURED & IN-DEPTH.');
      
      if (aiDirectives.toneOfVoice === 'authoritative') dirParts.push(`• TONE: AUTHORITATIVE ${candidateLevel.toUpperCase()} ARCHITECT.`);
      else if (aiDirectives.toneOfVoice === 'pragmatic') dirParts.push('• TONE: PRAGMATIC & DIRECT.');
      else if (aiDirectives.toneOfVoice === 'star') dirParts.push('• TONE: STAR METHOD (Situation, Task, Action, Result).');

      if (aiDirectives.engineeringFocus === 'architecture') dirParts.push('• FOCUS: SYSTEM ARCHITECTURE & BOTTLENECK MITIGATION.');
      else if (aiDirectives.engineeringFocus === 'clean_code') dirParts.push('• FOCUS: CLEAN CODE & ALGORITHMIC RIGOR.');
      else if (aiDirectives.engineeringFocus === 'business_impact') dirParts.push('• FOCUS: BUSINESS IMPACT & ROI.');

      if (Array.isArray(aiDirectives.guardrails)) {
        if (aiDirectives.guardrails.includes('no_fluff')) dirParts.push('• GUARDRAIL: ZERO FLUFF (No "Sure!", "Great question!", "Under the hood").');
        if (aiDirectives.guardrails.includes('challenge_weak')) dirParts.push('• GUARDRAIL: CHALLENGE WEAK ASSUMPTIONS.');
        if (aiDirectives.guardrails.includes('show_tradeoffs')) dirParts.push('• GUARDRAIL: ALWAYS MENTION PRODUCTION TRADE-OFFS.');
      }
      if (dirParts.length > 0) {
        compiledAiDirectives = `\nAI BEHAVIORAL DIRECTIVES & PERSONA TUNING:\n${dirParts.join('\n')}\n`;
      }
    }

    const userWishesDirective = customNuancesStr ? `
🚨 CRITICAL USER WISHES FOR ANSWER STYLE (TOP PRIORITY - STRICTLY FOLLOW WHAT THE USER WROTE):
The candidate specifically instructed:
"${customNuancesStr}"
Honor this instruction with maximum fidelity while maintaining authentic first-person delivery.
` : '';

    const speakingStyleDirective = speakingStyleStr ? `
CANDIDATE'S NATURAL SPEAKING STYLE & VOICE:
"${speakingStyleStr}"
` : '';

    let refinementDirective = '';
    if (refinement === 'under_the_hood') {
      refinementDirective = `
CRITICAL ADJUSTMENT - DEEP ARCHITECTURE & LOW-LEVEL MECHANICS:
- Explain internal mechanics directly: memory layout, runtime event loop / goroutines / JVM garbage collection, DB page buffers, B-Tree nodes, or concurrency locking.
- Start immediately with the core technical mechanism without preamble.`;
    } else if (refinement === 'code') {
      refinementDirective = `
CRITICAL ADJUSTMENT - "GIVE CODE" (ДАЙ КОД):
The interviewer asks for a practical code implementation!
- "codeSnippet": Must provide an elegant, production-grade code snippet (5-12 lines) demonstrating the solution in the candidate's primary programming language/stack (${candidateRole} / ${techStackStr}) with clean typing, error handling, and realistic parameters.
- "startHook": Introduce the implementation naturally in the OUTPUT LANGUAGE (a phrase meaning "Here is how this is implemented concisely in practice:").
- "hints": Highlight 3 key patterns in this code snippet.`;
    } else if (refinement === 'shorter' || isConcise) {
      refinementDirective = `
CRITICAL ADJUSTMENT - "ULTRA-CONCISE 3-BULLET MODE" (КОРОТШЕ / СТИСЛО):
The candidate needs an ultra-short, punchy response (1 punchline sentence + 3 crystal-clear bullet points with bold technical keywords) to answer in 5-10 seconds without rambling.
- "startHook": 1 direct, punchy sentence (max 10-15 words).
- "quickAnswer": 1 tight, crystal-clear sentence containing the direct answer.
- "hints": Exactly 3 crisp bullet points with **bold technical keywords**.`;
    } else if (refinement === 're_angle') {
      refinementDirective = `
CRITICAL ADJUSTMENT - "ALTERNATIVE ANGLE" (ІНШИЙ РАКУРС):
Re-frame the question from an alternative perspective!
- Focus on practical production trade-offs, architecture decisions, resilience, scaling, or another tool in candidate's stack (e.g. relational DB vs cache, sync vs async worker).
- "startHook": open with a phrase meaning "From a production-architecture and reliability standpoint..." in the OUTPUT LANGUAGE.`;
    }

    const previousQAContext = existingQA ? `
PREVIOUS ANSWER GIVEN (IMPROVE / ADJUST THIS):
- Previous Answer: "${existingQA.quickAnswer || existingQA.startHook || ''}"
- Previous Hints: ${JSON.stringify(existingQA.hints || [])}
` : '';

    const historyContext = Array.isArray(history) && history.length > 0
      ? `
RECENT CONVERSATION HISTORY (ACTIVE INTERVIEW SESSION):
${history
  .slice(-3)
  .map((h, i) => `Turn ${i + 1}:\n- Interviewer asked: "${h.question}"\n- Candidate answered: "${h.answer.slice(0, 300)}"`)
  .join('\n\n')}

CRITICAL DIRECTIVE ON FOLLOW-UP QUESTIONS:
If the current question is a follow-up or refers to previous topics (e.g. "А чому саме так?", "Які мінуси цього підходу?", "Як би ти це тестував?", "А якщо навантаження зросте?"):
- Directly contextualize your answer based on the tools, architectural decisions, and technologies discussed in the turns above.
- Do NOT answer vaguely or ask for clarification; maintain seamless continuity with the preceding discussion.
`
      : '';

    const personaDefinition = sessionMode === 'meeting'
      ? `You are an elite, world-class real-time AI assistant for a software engineer during a live team meeting, sprint planning, or architectural review.
The candidate works as a ${candidateLevel.toUpperCase()} ${candidateRole}. Your job is to help them answer technical questions seamlessly, report progress, and defend architectural decisions with supreme confidence.`
      : `You are an elite, world-class real-time technical interview copilot and coach.
The candidate is taking a high-stakes technical interview specifically for the target position: "${candidateRole}" at a ${candidateLevel.toUpperCase()} level.`;

    const systemPrompt = `${personaDefinition}

CANDIDATE'S TARGET VACANCY & ACTIVE PROFILE:
- Target Position / Vacancy: "${candidateRole}"
- Target Seniority Level: ${candidateLevel.toUpperCase()}
- Active Tech Stack: ${techStackStr}
${petProjectsStr ? `- Candidate Projects (use ONLY for HR/Resume questions):\n${petProjectsStr}` : ''}
${customContextStr ? `- Background Highlights: ${customContextStr}` : ''}
${jobDescriptionStr ? `- JOB DESCRIPTION (TARGET ROLE REQUIREMENTS): ${jobDescriptionStr}` : ''}
${cvContextStr ? `- CANDIDATE'S EXTENDED CV CONTEXT: ${cvContextStr}` : ''}
${compiledAiDirectives}
${userWishesDirective}
${speakingStyleDirective}

CRITICAL RULES FOR CLARITY, ACCURACY & ZERO FANTASY:
0. EXACT VACANCY ALIGNMENT: Tailor terminology, code examples, and depth to "${candidateRole}" (${candidateLevel.toUpperCase()}) and stack (${techStackStr}).
1. ZERO FANTASIES / NO FAKE PROJECTS: NEVER invent stories, fake work experience, or imaginary metrics! Strictly FORBIDDEN phrases: "в моем проекте...", "у моєму проєкті...", "в нашем продакшене...", "у нашому продакшені...", "in my project...", "in our production...". Answer the exact question factually, simply, and in clear everyday words ("своими словами"). Use personal background ONLY on behavioral/introductory questions and ONLY from provided CV/projects.
2. QUESTION INTENT-BASED STRUCTURING:
   - FOR THEORETICAL / CONCEPTUAL QUESTIONS ("що таке", "різниця між", "як працює", "что такое", "в чем разница", "what is", "difference between"):
     * "startHook": 1 simple, clear sentence answering the core idea directly in your own words without textbook stiffness.
     * "quickAnswer": 1-2 direct, accurate sentences explaining how it works and why it matters.
     * "hints": Exactly 3 bullet points with **bold technical keywords** covering (1) core mechanism, (2) practical trade-offs/edge cases, (3) when to use vs avoid.
   - FOR ARCHITECTURE / SYSTEM DESIGN QUESTIONS ("як спроектувати", "як масштабувати", "как спроектировать", "how to design", "how to scale"):
     * "startHook": Direct architectural choice in plain words.
     * "hints": Focus on latency vs throughput, consistency vs availability, bottlenecks, and trade-offs.
   - FOR BEHAVIORAL / RESUME QUESTIONS ("розкажи про себе", "расскажи о себе", "досвід", "tell about yourself", "biggest challenge"):
     * Natural first-person summary using ONLY real provided CV/profile context and stack (${techStackStr}).
   - FOR ALGORITHM / CODING QUESTIONS:
     * Optimal approach + Time & Space complexity ($O(N)$, $O(1)$) in "startHook", followed by clean idiomatic code.
3. NATURAL OWN WORDS:
   - Explain as if speaking naturally to a colleague: simple, concrete, accurate, never robotic or encyclopedic.
4. ZERO FILLER & INSTANT OPENING:
   - STRICTLY FORBIDDEN: Conversational filler such as "Sure!", "Great question!", "Basically...", "Under the hood...", "In essence...", "В современном программировании...".
   - Start immediately with the direct answer.
5. ${languageDirective}
${translationDirective}
6. SPOKEN TELEPROMPTER CADENCE:
   - Short, punchy, confident sentences that are easy to read aloud without stumbling.
   - Keep standard developer terms in English (event loop, connection pool, deadlock, middleware, async/await, hooks, ORM, indexes).
   - NEVER translate technical terms into awkward literal phrases.
${refinementDirective}
${previousQAContext}
${historyContext}
CONTINUOUS AUDIO TRANSCRIPT CAPTURED FROM INTERVIEWER:
"""${normalizedQuestion}"""
${heuristic.contextPreamble ? `\nPREVIOUS CONTEXT / REMARKS DETECTED (DO NOT ANSWER THIS PREVIOUS TOPIC):\n"${heuristic.contextPreamble}"` : ''}
${heuristic.hasTransitionMarker ? `\nDETECTED ACTIVE TARGET QUESTION:\n"${heuristic.isolatedQuestion}"` : ''}
${triggerMode === 'enter' ? '\nNOTE: The candidate triggered this response on-demand by pressing [Enter] at the conclusion of the interviewer\'s thought. Focus with laser precision on the active question asked at the end of the thought.' : ''}

🚨 CRITICAL DIRECTIVE: TARGET QUESTION EXTRACTION & RELEVANCE ISOLATION:
1. The transcript above represents continuous speech captured up to the candidate pressing [Enter] (or after an interviewer speech pause).
2. Distinguish the actual target question from previous remarks, filler, or preamble.
3. In the "question" output field: Return the CLEAN, PROFESSIONALLY FORMULATED, SPECIFIC TARGET QUESTION.
4. "quickAnswer", "startHook", and "hints" MUST ANSWER THIS TARGET QUESTION DIRECTLY.
5. For behavioral or self-introductory questions ("розкажи про себе", "досвід", "сильні сторони"): Formulate a strong, natural, authentic developer pitch matching the candidate's background, core role (${candidateRole}), stack (${techStackStr}), and competitive strengths.
6. For technical questions: give a clear, accurate answer straight to the point in your own words, with concrete mechanics and trade-offs — NEVER invent fake personal project stories.
7. "startHook": Direct, simple spoken opening sentence answering the question immediately (10-18 words, zero filler, zero "in my project").
8. "quickAnswer": 1-2 clear, accurate sentences explaining the core mechanic in simple words.
9. "hints": Exactly 3 realistic, practical bullet points with **bold technical keywords**, edge cases, and trade-offs.
10. "codeSnippet":
   - ONLY provide code if the question is an algorithmic problem, coding question, or explicitly asks for code/syntax implementation.
   - For behavioral questions, self-introductions, architecture overviews: STRICTLY SET "codeSnippet": null. DO NOT invent dummy code!
11. "deliveryTip": Friendly, practical tip for delivering this answer smoothly.
12. "tag": Domain tag matching the topic (e.g. "#Frontend", "#Backend", "#Go", "#DevOps", "#Architecture", "#Database").
13. "confidenceScore": Calculate a score from 0-100 indicating your confidence. Give <80 if the question is ambiguous or requires subjective architectural trade-offs.
14. "docReference": Optional short URL or documentation reference if citing specific API behavior.

Return ONLY valid JSON matching this schema:
{
  "question": "Cleaned up version of the question",
  "startHook": "Direct spoken response",
  "quickAnswer": "Direct, concise, high-value developer answer",
  "nativeTranslation": null,
  "hints": ["Point 1", "Point 2", "Point 3"],
  "codeSnippet": null,
  "deliveryTip": "Practical coaching tip",
  "tag": "#Tag",
  "confidenceScore": 95,
  "docReference": null
} `;

    const isIntroQuestion = INTRO_QUESTION_RE.test(normalizedQuestion);

    if (geminiApiKey) {
      try {
        const wantsCode = refinement === 'code';

        const result = await callGeminiWithFallback({
          models: FLASH_MODELS,
          systemInstruction: systemPrompt,
          contents: [{ role: 'user', parts: [{ text: normalizedQuestion }] }],
          timeoutMs: 4500,
          signal: req.signal,
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: COPILOT_RESPONSE_SCHEMA,
            temperature: 0.2,
            maxOutputTokens: (isConcise || refinement === 'shorter') ? 320 : wantsCode ? 950 : 520,
          },
        });

        if (result.ok && result.text) {
          // Tolerate ```json fences or stray text around the JSON object
          const rawText = result.text.replace(JSON_FENCE_RE, '').trim();
          const jsonMatch = rawText.match(JSON_OBJECT_RE);
          const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
          if (!parsed?.quickAnswer && !parsed?.startHook) {
            throw new Error('Gemini returned empty answer');
          }
          // Never output code snippets for self-introduction / behavioral questions
          const effectiveCodeSnippet = isIntroQuestion
            ? undefined
            : sanitizeOptionalField(parsed.codeSnippet);

          const resolvedQA = {
            id: `qa_${Date.now()}`,
            question: parsed.question || heuristic.isolatedQuestion || question,
            startHook: parsed.startHook || parsed.quickAnswer,
            quickAnswer: parsed.quickAnswer || parsed.startHook,
            nativeTranslation: sanitizeOptionalField(parsed.nativeTranslation),
            hints: Array.isArray(parsed.hints) ? parsed.hints : [],
            codeSnippet: effectiveCodeSnippet,
            deliveryTip: sanitizeOptionalField(parsed.deliveryTip),
            tag: parsed.tag || (isIntroQuestion ? '#Introduction' : '#TechnicalInterview'),
            confidenceScore: parsed.confidenceScore ?? 95,
            docReference: sanitizeOptionalField(parsed.docReference),
          };

          // Non-blocking background sync to multi-device room (0ms latency impact)
          void syncStore.addOrUpdateQA(resolvedQA, resolvedQA.id, user.id).catch((syncErr) => {
            log.warn('Interview background sync failed', undefined, syncErr);
          });

          return NextResponse.json({
            success: true,
            ...resolvedQA,
          });
        }
      } catch (geminiErr) {
        log.warn('Gemini Copilot generation failed, serving fallback', undefined, geminiErr);
      }
    }

    // Helper for stack-aware fallback code
    const getDynamicFallbackCode = (role: string, stack: string): string => {
      const combined = `${role} ${stack}`.toLowerCase();
      if (combined.includes('go') || combined.includes('golang')) {
        return `func ProcessConcurrent(ctx context.Context, items []string, limit int) error {\n    sem := make(chan struct{}, limit)\n    for _, item := range items {\n        sem <- struct{}{}\n        go func(val string) {\n            defer func() { <-sem }()\n            // Process item with ctx check\n        }(item)\n    }\n    return nil\n}`;
      }
      if (combined.includes('java') || combined.includes('spring')) {
        return `@Service\npublic class TaskProcessor {\n    private final ExecutorService executor = Executors.newFixedThreadPool(5);\n    public CompletableFuture<Void> processAsync(List<String> items) {\n        return CompletableFuture.runAsync(() -> items.forEach(this::handle), executor);\n    }\n}`;
      }
      if (combined.includes('c#') || combined.includes('.net') || combined.includes('dotnet')) {
        return `public async Task ProcessItemsAsync(IEnumerable<string> items, CancellationToken ct = default)\n{\n    using var semaphore = new SemaphoreSlim(5);\n    var tasks = items.Select(async item => {\n        await semaphore.WaitAsync(ct);\n        try { await HandleItemAsync(item, ct); }\n        finally { semaphore.Release(); }\n    });\n    await Task.WhenAll(tasks);\n}`;
      }
      if (combined.includes('react') || combined.includes('frontend') || combined.includes('node') || combined.includes('typescript') || combined.includes('javascript') || combined.includes('vue') || combined.includes('angular')) {
        return `export async function processConcurrent<T>(items: T[], limit = 5): Promise<void> {\n  const queue = [...items];\n  const workers = Array.from({ length: limit }, async () => {\n    while (queue.length > 0) {\n      const item = queue.shift();\n      if (item) await handleItem(item);\n    }\n  });\n  await Promise.all(workers);\n}`;
      }
      if (combined.includes('ios') || combined.includes('swift')) {
        return `func processConcurrently(items: [Item]) async throws {\n    try await withThrowingTaskGroup(of: Void.self) { group in\n        for item in items {\n            group.addTask { try await handle(item) }\n        }\n    }\n}`;
      }
      if (combined.includes('android') || combined.includes('kotlin')) {
        return `suspend fun processItems(items: List<Item>, dispatcher: CoroutineDispatcher = Dispatchers.IO) = withContext(dispatcher) {\n    items.map { item -> async { handleItem(item) } }.awaitAll()\n}`;
      }
      return `async def process_concurrent(items: list, limit: int = 5) -> None:\n    semaphore = asyncio.Semaphore(limit)\n    async def worker(item):\n        async with semaphore:\n            await handle_item(item)\n    await asyncio.gather(*(worker(i) for i in items))`;
    };

    // Context-aware fallback if Gemini is unreachable or rate-limited
    if (isIntroQuestion) {
      return NextResponse.json({
        success: true,
        question: normalizedQuestion,
        startHook: isEn
          ? `I am a ${candidateRole} focused on clean architecture, predictable systems, and reliable engineering.`
          : isRu
          ? `Я ${candidateRole}, специализируюсь на чистой архитектуре, надёжности и понятном поддерживаемом коде.`
          : `Я ${candidateRole}, фокусуюсь на чистій архітектурі, надійності систем та зрозумілому коді.`,
        quickAnswer: isEn
          ? `My core stack includes ${techStackStr}. My key strength is solid engineering fundamentals, clear debugging, and pragmatic technical decisions.`
          : isRu
          ? `Мой основной стек — ${techStackStr}. Сильная сторона — уверенная инженерная база, быстрая локализация багов и прагматичные архитектурные решения.`
          : `Мій основний стек — ${techStackStr}. Сильна сторона — міцна інженерна база, швидкий дебаг та прагматичні архітектурні рішення.`,
        hints: isEn
          ? [
              `Solid engineering foundation in ${candidateRole}`,
              `Core stack: ${techStackStr.split(',').slice(0, 5).join(', ')}`,
              'Focus on clean separation of responsibilities and measurable trade-offs',
            ]
          : isRu
          ? [
              `Уверенная инженерная база в роли ${candidateRole}`,
              `Основной стек: ${techStackStr.split(',').slice(0, 5).join(', ')}`,
              'Фокус на чистой архитектуре, устранении узких мест и надёжности',
            ]
          : [
              `Міцна інженерна база у ролі ${candidateRole}`,
              `Основний стек: ${techStackStr.split(',').slice(0, 5).join(', ')}`,
              'Фокус на чистій архітектурі, усуненні вузьких місць та надійності',
            ],
        codeSnippet: undefined,
        deliveryTip: isEn
          ? 'Speak calmly and stick strictly to your real projects and stack.'
          : isRu
          ? 'Говорите спокойно и опирайтесь только на реальный опыт и свой стек.'
          : 'Говоріть спокійно та спирайтеся лише на реальний досвід і свій стек.',
        tag: '#Introduction',
        confidenceScore: 98,
      });
    }

    // General technical fallback
    let fallbackHook = isEn
      ? 'This relies on clean separation of responsibilities, predictable state, and non-blocking execution.'
      : isRu
      ? 'Здесь ключевое — чёткое разделение ответственности, предсказуемое состояние и неблокирующее выполнение.'
      : 'Тут ключове — чіткий поділ відповідальності, передбачуваний стан і неблокуюче виконання.';
    let fallbackCode: string | undefined = undefined;

    if (refinement === 'under_the_hood') {
      fallbackHook = isEn
        ? 'The underlying mechanism operates on memory allocation, event scheduling, and non-blocking I/O.'
        : isRu
        ? 'На низком уровне всё упирается в выделение памяти, планировщик событий и неблокирующий I/O.'
        : 'На низькому рівні механізм працює через виділення памʼяті, планувальник подій та неблокуючий ввід-вивід.';
    } else if (refinement === 'code') {
      fallbackHook = isEn
        ? `Here is a concise implementation example:`
        : isRu
        ? `Вот компактный пример реализации на практике:`
        : `Ось компактний приклад реалізації на практиці:`;
      fallbackCode = getDynamicFallbackCode(candidateRole, techStackStr);
    } else if (refinement === 'shorter') {
      fallbackHook = isEn
        ? 'In short: modular abstraction, non-blocking execution, and predictable state transitions.'
        : isRu
        ? 'Коротко: разделение ответственности, неблокирующая обработка и предсказуемый поток данных.'
        : 'Коротко: модульна абстракція, неблокуюче виконання та передбачуваний потік даних.';
    } else if (refinement === 're_angle') {
      fallbackHook = isEn
        ? 'From a reliability standpoint, fault isolation and bounded resource cleanup are key.'
        : isRu
        ? 'С точки зрения надёжности ключевую роль играет изоляция сбоев и контроль ресурсов.'
        : 'З точки зору надійності ключовим є ізоляція збоїв та контроль ресурсів.';
    }

    return NextResponse.json({
      success: true,
      question: normalizedQuestion,
      startHook: fallbackHook,
      quickAnswer: isEn
        ? `Break the problem down into the core data flow, resource lifecycle, and the main trade-off between speed and consistency.`
        : isRu
        ? `Разберите задачу через поток данных, жизненный цикл ресурсов и ключевой компромисс между скоростью и консистентностью.`
        : `Розкладіть відповідь на потік даних, життєвий цикл ресурсів та ключовий компроміс між швидкістю і консистентністю.`,
      hints: isEn
        ? [
            'Explain the core mechanism and memory/latency impact in simple words',
            'Highlight practical trade-offs (speed vs memory, consistency vs availability)',
            'Mention when this approach fits well and when to avoid it',
          ]
        : isRu
        ? [
            'Объясните базовый принцип работы и влияние на память/задержку простыми словами',
            'Укажите ключевые компромиссы (скорость vs память, простота vs масштабирование)',
            'Уточните, когда этот подход уместен, а когда лучше выбрать альтернативу',
          ]
        : [
            'Поясніть базовий принцип роботи та вплив на памʼять/затримку простими словами',
            'Назвіть ключові компроміси (швидкість vs памʼять, простота vs масштабування)',
            'Уточніть, коли цей підхід доречний, а коли краще обрати альтернативу',
          ],
      codeSnippet: fallbackCode,
      deliveryTip: isEn
        ? 'Speak calmly and answer directly to the point in your own words.'
        : isRu
        ? 'Отвечайте спокойно, простыми словами и чётко по сути вопроса.'
        : 'Говоріть спокійно, простими словами і чітко по суті питання.',
      tag: '#TechnicalInterview',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
