import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithFallback, FLASH_MODELS, getCleanGeminiKey } from '@/lib/geminiApi';
import { syncStore } from '@/lib/interviewSyncStore';
import { validateOrigin, checkRateLimit } from '@/lib/rateLimit';
import { getSessionUser } from '@/lib/serverDb';
import { can } from '@/lib/plans';
import { logger } from '@/lib/logger';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { corsPreflight, withCors } from '@/lib/cors';
import { BoundedCache } from '@/lib/boundedCache';

const log = logger.child({ component: 'screenshotAi' });

// User-partitioned cache for latest screenshot analysis (strictly isolated per user)
interface CachedScreenshot {
  qa: Record<string, unknown>;
  timestamp: number;
}
const MAX_CACHED_USERS = 500;
const userScreenshotCache = new BoundedCache<string, CachedScreenshot>({
  maxEntries: MAX_CACHED_USERS,
  ttlMs: 30 * 60 * 1000,
});

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const DATA_URL_PREFIX_RE = /^data:[^;]+;base64,/;
const MARKDOWN_JSON_START_RE = /^```json\s*/i;
const MARKDOWN_FENCE_END_RE = /\s*```$/;
const WHITESPACE_GLOBAL_RE = /\s+/g;

const SCREENSHOT_LANG_DESCRIPTIONS: Record<string, string> = {
  uk: 'Ukrainian (Українською мовою). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Ukrainian. Keep industry-standard tech terms in English.',
  en: 'English (Clear, natural conversational Technical English at B2 level - straightforward to pronounce and speak, without over-complicated academic vocabulary). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in English.',
  ru: 'Russian (Русский язык). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Russian. Keep industry-standard tech terms in English.',
  pl: 'Polish (Polski). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Polish. Keep industry-standard tech terms in English.',
  de: 'German (Deutsch). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in German. Keep industry-standard tech terms in English.',
  fr: 'French (Français). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in French. Keep industry-standard tech terms in English.',
  es: 'Spanish (Español). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Spanish. Keep industry-standard tech terms in English.',
  pt: 'Portuguese (Português). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Portuguese. Keep industry-standard tech terms in English.',
  it: 'Italian (Italiano). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Italian. Keep industry-standard tech terms in English.',
  cs: 'Czech (Čeština). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Czech. Keep industry-standard tech terms in English.',
  nl: 'Dutch (Nederlands). All explanations, code breakdown, bugs, improvements, hints, and deliveryTip must be strictly in Dutch. Keep industry-standard tech terms in English.',
};

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, POST, OPTIONS');
}

export async function GET(req: NextRequest) {
  // Auth guard: only authenticated sessions can poll screenshot cache
  const token = extractSessionToken(req);

  if (!token) {
    const rateLimit = await checkRateLimit(req, 60, 60000, 'screenshot_poll');
    if (!rateLimit.allowed) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Rate limit exceeded' },
          { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
        ),
        'GET, POST, OPTIONS'
      );
    }
    return withCors(req, NextResponse.json({ error: 'Unauthorized' }, { status: 401 }), 'GET, POST, OPTIONS');
  }

  const [rateLimit, user] = await Promise.all([
    checkRateLimit(req, 60, 60000, 'screenshot_poll'),
    getSessionUser(token),
  ]);

  if (!rateLimit.allowed) {
    return withCors(
      req,
      NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      ),
      'GET, POST, OPTIONS'
    );
  }

  if (!user) {
    return withCors(req, NextResponse.json({ error: 'Unauthorized' }, { status: 401 }), 'GET, POST, OPTIONS');
  }
  if (user.isBanned) {
    return withCors(
      req,
      NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 }),
      'GET, POST, OPTIONS'
    );
  }

  const effectivePlanGet = resolveEffectivePlan(user);
  const isProGet = effectivePlanGet === 'pro' || effectivePlanGet === 'lifetime' || effectivePlanGet === 'emergency';
  if (!isProGet) {
    return withCors(
      req,
      NextResponse.json({ error: 'Pro subscription required for OCR sync', code: 'TIER_REQUIRED' }, { status: 403 }),
      'GET, POST, OPTIONS'
    );
  }

  const { searchParams } = new URL(req.url);
  const since = Number(searchParams.get('since') || 0);

  const userEntry = userScreenshotCache.get(user.id);
  if (userEntry && userEntry.timestamp > since) {
    return withCors(
      req,
      NextResponse.json({
        hasUpdate: true,
        timestamp: userEntry.timestamp,
        qa: userEntry.qa,
      }),
      'GET, POST, OPTIONS'
    );
  }

  return withCors(req, NextResponse.json({ hasUpdate: false }), 'GET, POST, OPTIONS');
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return withCors(req, NextResponse.json({ error: 'Origin mismatch' }, { status: 403 }), 'GET, POST, OPTIONS');
    }

    const token = extractSessionToken(req);

    if (!token) {
      return withCors(
        req,
        NextResponse.json({ error: 'Unauthorized: Authentication required.' }, { status: 401 }),
        'GET, POST, OPTIONS'
      );
    }

    const [user, rateLimit, body] = await Promise.all([
      getSessionUser(token),
      checkRateLimit(req, 10, 60000, 'screenshot_ai'),
      req.json().catch(() => ({})),
    ]);

    if (!user) {
      return withCors(
        req,
        NextResponse.json({ error: 'Unauthorized: Invalid session.' }, { status: 401 }),
        'GET, POST, OPTIONS'
      );
    }
    if (user.isBanned) {
      return withCors(
        req,
        NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 }),
        'GET, POST, OPTIONS'
      );
    }

    const effectivePlan = resolveEffectivePlan(user);
    const isPro = can(effectivePlan, 'screenshot_ai');
    if (!isPro) {
      return withCors(
        req,
        NextResponse.json(
          {
            error: 'Функція аналізу скріншотів (OCR) доступна лише у Pro та Lifetime планах. Оновіть ваш план для доступу.',
            code: 'TIER_REQUIRED',
            plan: effectivePlan,
          },
          { status: 403 }
        ),
        'GET, POST, OPTIONS'
      );
    }

    if (!rateLimit.allowed) {
      return withCors(
        req,
        NextResponse.json(
          { error: `Забагато запитів на аналіз скріншотів. Зачекайте ${rateLimit.retryAfterSec} сек.` },
          { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
        ),
        'GET, POST, OPTIONS'
      );
    }

    const { locale = 'uk', outputLanguage, helperLanguage = 'uk', candidateProfile, sessionMode = 'interview' } = body;
    const imageBase64: string | undefined = body.imageBase64;
    const mimeType: string = body.mimeType || 'image/png';

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return withCors(
        req,
        NextResponse.json(
          { error: 'imageBase64 parameter is required. Capture must be performed on the client.' },
          { status: 400 }
        ),
        'GET, POST, OPTIONS'
      );
    }

    const cleanKey = getCleanGeminiKey();
    if (!cleanKey) {
      return withCors(
        req,
        NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 500 }),
        'GET, POST, OPTIONS'
      );
    }

    // Security & OOM prevention: enforce max 14MB base64 (~10MB raw image)
    if (imageBase64.length > 14 * 1024 * 1024) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Розмір зображення завеликий (максимум 10 МБ).' },
          { status: 413 }
        ),
        'GET, POST, OPTIONS'
      );
    }

    // Strip data URL prefix if present & validate MIME type
    const rawCleanMime = (typeof mimeType === 'string' ? mimeType : 'image/png').split(';')[0].trim().toLowerCase();
    const cleanMime = rawCleanMime === 'image/jpg' ? 'image/jpeg' : rawCleanMime;
    if (!ALLOWED_IMAGE_MIMES.has(cleanMime)) {
      return withCors(
        req,
        NextResponse.json({ error: 'Unsupported image MIME type' }, { status: 400 }),
        'GET, POST, OPTIONS'
      );
    }
    const cleanBase64 = imageBase64.replace(DATA_URL_PREFIX_RE, '').trim();

    const effectiveLang = outputLanguage || locale || 'uk';
    const outputLangDesc =
      effectiveLang === 'bilingual'
        ? `BILINGUAL PROMPTER MODE:
- Spoken "quickAnswer", "summary", and "hints" must be formulated in natural, clear Technical English (B2 level - effortless to speak aloud).
- Immediately beside or beneath each spoken sentence and bullet point in "quickAnswer" and "hints", provide a short, clear hint/gist in parentheses in Ukrainian (or ${helperLanguage}): e.g. "(Суть: використання O(N) алгоритму для обходу дерева)".`
        : SCREENSHOT_LANG_DESCRIPTIONS[effectiveLang] || SCREENSHOT_LANG_DESCRIPTIONS['en'];
    const candidateRole = candidateProfile?.role?.trim() || 'Software Engineer';
    const candidateLevel = candidateProfile?.level || (candidateProfile?.age ? (candidateProfile.age >= 28 ? 'Senior' : candidateProfile.age >= 23 ? 'Middle' : 'Junior') : 'Middle');
    const techStackStr = Array.isArray(candidateProfile?.techStack) && candidateProfile.techStack.length > 0
      ? candidateProfile.techStack.join(', ')
      : 'Python, TypeScript, PostgreSQL, Docker, Git';
    
    const jobDescriptionStr = candidateProfile?.jobDescription || '';
    const cvContextStr = candidateProfile?.cvContext || '';

    const personaDefinition = sessionMode === 'meeting'
      ? `You are a world-class Senior Staff Software Engineer pairing with a colleague during a live coding session, standup, or architecture review.`
      : `You are a world-class Senior Staff Software Engineer and Technical Interview Copilot.
The user is sitting in a live technical interview for the position: "${candidateRole}" (${candidateLevel}).`;

    const systemPrompt = `${personaDefinition} A screenshot of the PC screen has just been captured.
The screen may display:
- Code in an editor/IDE (VS Code, PyCharm, WebStorm, etc.)
- A coding challenge or LeetCode/HackerRank algorithm problem
- A terminal error traceback, logs, or debugging output
- A SQL query, database schema, or architectural diagram
- Or simply a non-technical window (empty desktop, browser tab without code)

CANDIDATE'S TARGET VACANCY & ACTIVE STACK:
- Target Role: ${candidateRole} (${candidateLevel})
- Stack: ${techStackStr}
${jobDescriptionStr ? `- JOB DESCRIPTION: ${jobDescriptionStr}` : ''}
${cvContextStr ? `- CV CONTEXT: ${cvContextStr}` : ''}

TARGET ROLE ALIGNMENT:
Formulate code solutions, bug analysis, and complexity tradeoffs tailored to the idioms, standard libraries, and architectural expectations of a ${candidateLevel} ${candidateRole}.
${jobDescriptionStr || cvContextStr ? 'CRITICAL MATCHING RULE: Align your code review and answers with the company requirements in the Job Description. Reference the candidate\'s CV Context to back up points where relevant.' : ''}

YOUR MISSION:
Analyze the image with technical accuracy and express it in a NATURAL, HUMAN, CONVERSATIONAL developer tone.
CRITICAL STYLE & TONE DIRECTIVE (ЖИВА МОВА, А НЕ АГРЕСИВНИЙ РОБОТ):
- DO NOT sound like an aggressive AI auditor or textbook!
- Sound like a sharp, chill senior developer looking at the screen and explaining it clearly to a peer.
- The tone should be natural, conversational tech speech in the TARGET LANGUAGE. Use standard English for industry terms.

OUTPUT LANGUAGE REQUIREMENT: ${outputLangDesc}

If code or an algorithm/technical problem is found:
1. "language": Exact language/framework (e.g. Python, FastAPI, TypeScript, PostgreSQL SQL, Go, etc.).
2. "topic": Clear 2-4 word topic (e.g. "FastAPI Celery Queue", "Binary Tree BFS", "PostgreSQL Index Scan").
3. "summary": Detailed, clear explanation of HOW THIS PROGRAM WORKS in natural human speech (what the program does, how data flows).
4. "quickAnswer": 1-2 natural, spoken sentences summarizing the core idea for the interview.
5. "lineByLine": Array of objects explaining key lines or critical blocks in plain developer terms:
   [
     {"lines": "1-5", "code": "def process_event(...):", "explanation": "What this line or block specifically does"}
   ]
6. "bugsAndFlaws": Array of realistic bugs, vulnerabilities, race conditions, unhandled exceptions, or performance issues.
7. "howToImprove": Array of practical improvements and optimizations.
8. "hints": 3 high-impact bullet points with **bold technical keywords** (Big-O, internal mechanics).
9. "codeSnippet": Clean, refactored version of the code that fixes issues.
10. "deliveryTip": How to talk about this code smoothly during the interview.

If NO code, algorithm, or technical problem is visible:
Set "codeFound": false and explain what is visible instead.

OUTPUT FORMAT:
Respond ONLY with a valid JSON object adhering strictly to this schema:
{
  "codeFound": true,
  "language": "string",
  "topic": "string",
  "summary": "string (детально як працює програма)",
  "quickAnswer": "string (1-2 речення: найголовніша суть)",
  "lineByLine": [
    {
      "lines": "рядок або діапазон",
      "code": "фрагмент коду",
      "explanation": "що робить цей рядок"
    }
  ],
  "bugsAndFlaws": [
    "string (опис знайденої помилки або потенційного ризику)"
  ],
  "howToImprove": [
    "string (як оптимізувати чи переписати краще)"
  ],
  "hints": [
    "string (теза 1 з Big-O та **термінами**)",
    "string (теза 2)",
    "string (теза 3)"
  ],
  "codeSnippet": "string (готовий виправлений код)",
  "complexity": "string (наприклад: Time: O(N), Space: O(1))",
  "deliveryTip": "string"
}

Language for output: ${outputLangDesc}.
Do not wrap JSON in backticks or markdown fences. Output pure JSON only.`;

    const result = await callGeminiWithFallback({
      models: FLASH_MODELS,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: cleanBase64,
              },
            },
            {
              text: systemPrompt,
            },
          ],
        },
      ],
      signal: req.signal,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.25,
        maxOutputTokens: 3072,
      },
    });

    if (!result.ok || !result.text) {
      log.error('[Screenshot API] Gemini call failed', { error: result.error });
      return withCors(
        req,
        NextResponse.json(
          {
            error: result.error || 'Failed to analyze screenshot.',
            codeFound: false,
          },
          { status: 502 }
        ),
        'GET, POST, OPTIONS'
      );
    }

    try {
      const cleanJson = result.text.replace(MARKDOWN_JSON_START_RE, '').replace(MARKDOWN_FENCE_END_RE, '').trim();
      const parsed = JSON.parse(cleanJson);

      // Save to user-partitioned bounded cache so laptop/teleprompter can fetch it
      userScreenshotCache.set(user.id, {
        qa: {
          ...parsed,
          capturedAt: Date.now(),
        },
        timestamp: Date.now(),
      });

      // Push to unified interview sync store for multi-device live sync
      const qaId = `ss_${Date.now()}`;
      await syncStore.addOrUpdateQA(
        {
          id: qaId,
          question: parsed.topic
            ? `📸 ${parsed.topic} ${parsed.language && parsed.language !== 'none' ? `(${parsed.language})` : ''}`
            : `📸 Аналіз коду з екрана ПК`,
          startHook: parsed.quickAnswer || parsed.summary,
          quickAnswer: parsed.quickAnswer || parsed.summary,
          hints: parsed.hints && parsed.hints.length > 0 ? parsed.hints : ['Знімок екрана ПК проаналізовано.'],
          codeSnippet: parsed.codeSnippet,
          deliveryTip: parsed.deliveryTip,
          tag: parsed.language && parsed.language !== 'none' ? `#${parsed.language.replace(WHITESPACE_GLOBAL_RE, '')}` : '#CodeReview',
          summary: parsed.summary,
          lineByLine: parsed.lineByLine,
          bugsAndFlaws: parsed.bugsAndFlaws,
          howToImprove: parsed.howToImprove,
          complexity: parsed.complexity,
          codeFound: parsed.codeFound,
          language: parsed.language,
          timestamp: Date.now(),
        },
        qaId,
        user.id
      );

      return withCors(
        req,
        NextResponse.json({
          success: true,
          ...parsed,
        }),
        'GET, POST, OPTIONS'
      );
    } catch (parseErr) {
      log.error('[Screenshot API] Failed to parse JSON', undefined, parseErr);
      return withCors(
        req,
        NextResponse.json(
          {
            success: false,
            error: 'AI returned an invalid screenshot analysis format. Please retry.',
            retryable: true,
          },
          { status: 502 }
        ),
        'GET, POST, OPTIONS'
      );
    }
  } catch (err: unknown) {
    log.error('[Screenshot API] Fatal error', undefined, err);
    return withCors(
      req,
      NextResponse.json({ error: 'Server error' }, { status: 500 }),
      'GET, POST, OPTIONS'
    );
  }
}
