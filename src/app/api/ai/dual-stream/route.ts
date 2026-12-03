import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser, DbUser, incrementUserTrialQuestions } from '@/lib/serverDb';
import {
  FLASH_MODELS,
  getCleanGeminiKey,
  getCleanGroqKey,
  modelsRejectingThinking,
  getPrioritizedModels,
  recordModelSuccess,
  recordModelFailure,
  runHedgedStreamRace,
  iterateHedgedStreamChunks,
} from '@/lib/geminiApi';
import { normalizeTechnicalSpeech } from '@/lib/techSpeechNormalizer';
import { checkRateLimit, getSafeCorsHeaders, validateOrigin, validateStrictSameOrigin } from '@/lib/rateLimit';
import { resolveEffectivePlan } from '@/lib/devGuard';
import {
  buildGhostboardSystemPrompt,
  getMaxOutputTokensForPatchSlot,
  parseStructuredGhostboardOutput,
  mergeContinuationQuestion,
  buildEmergencyCoachingCard,
  normalizeFollowUpTurns,
  AiModifier,
  PatchTargetSlot,
} from '@/lib/aiPromptCore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FastUser = DbUser | { id: string; email: string; plan: string; createdAt: Date };

interface CachedUserRecord {
  user: FastUser;
  cachedAt: number;
}
const sessionUserCache = new Map<string, CachedUserRecord>();
const USER_CACHE_TTL_MS = 10 * 60 * 1000; // 10-minute in-memory cache for 0ms pre-flight
const MAX_USER_CACHE_SIZE = 500;

function pruneUserCache(now: number) {
  if (sessionUserCache.size > MAX_USER_CACHE_SIZE) {
    for (const [key, record] of sessionUserCache.entries()) {
      if (now - record.cachedAt >= USER_CACHE_TTL_MS) {
        sessionUserCache.delete(key);
      }
    }
    if (sessionUserCache.size > MAX_USER_CACHE_SIZE) {
      const excess = sessionUserCache.size - MAX_USER_CACHE_SIZE;
      let count = 0;
      for (const key of sessionUserCache.keys()) {
        sessionUserCache.delete(key);
        count++;
        if (count >= excess) break;
      }
    }
  }
}

async function resolveSessionUserFast(token: string | undefined): Promise<FastUser | null> {
  if (!token) return null;
  const now = Date.now();
  const cached = sessionUserCache.get(token);
  if (cached && now - cached.cachedAt < USER_CACHE_TTL_MS) {
    return cached.user;
  }
  const user = await getSessionUser(token);
  if (user) {
    pruneUserCache(now);
    sessionUserCache.set(token, { user, cachedAt: now });
  }
  return user;
}

const ALLOWED_MODIFIERS = [
  'normal',
  'shorter',
  'simpler',
  'code',
  're_angle',
  'under_the_hood',
  'bridge',
  'more_technical',
  'code_example',
  'tradeoffs',
  'explain_line',
] as const;

const ALLOWED_PATCH_SLOTS = [
  'full',
  'speculative_hook',
  'rest_after_hook',
  'hook_and_pillars',
  'deep_dive',
  'trap',
] as const;

interface RecentQuestionRecord {
  question: string;
  timestamp: number;
}
const recentQuestionCache = new Map<string, RecentQuestionRecord>();

const DualStreamPayloadSchema = z.object({
  question: z.string().trim().min(1, 'Question cannot be empty').max(3000),
  previousQuestion: z.string().optional(),
  continuationFragment: z.string().optional(),
  isContinuation: z.boolean().optional(),
  patchSlot: z.enum(ALLOWED_PATCH_SLOTS).optional().default('full'),
  preGeneratedHook: z.string().max(1500).optional(),
  history: z
    .array(
      z.union([
        z.object({
          speaker: z.enum(['interviewer', 'candidate']),
          text: z.string(),
        }),
        z.object({
          question: z.string(),
          answer: z.string().optional(),
          shortHook: z.string().optional(),
        }),
      ])
    )
    .optional()
    .default([]),
  directorModifier: z.enum(ALLOWED_MODIFIERS).optional().default('normal'),
  modifier: z.enum(ALLOWED_MODIFIERS).optional(),
  mode: z.enum(ALLOWED_MODIFIERS).optional(),
  isConcise: z.boolean().optional().default(false),
  candidateProfile: z
    .object({
      role: z.string().optional(),
      primaryStack: z.string().optional(),
      experienceLevel: z.string().optional(),
      cvContext: z.string().optional(),
      resumeContext: z.string().optional(),
      customContext: z.string().optional(),
      techStack: z.array(z.string()).optional(),
      petProjects: z.array(z.any()).optional(),
      customBio: z.string().optional(),
    })
    .optional(),
  outputLanguage: z.string().optional().default('en'),
  helperLanguage: z.string().optional().default('uk'),
});

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getSafeCorsHeaders(
      req,
      'POST, OPTIONS',
      'Content-Type, Authorization, x-ghostboard-client, x-ghostboard-demo'
    ),
  });
}

export async function POST(req: NextRequest) {
  const requestStartTime = Date.now();
  const corsHeaders = getSafeCorsHeaders(
    req,
    'POST, OPTIONS',
    'Content-Type, Authorization, x-ghostboard-client, x-ghostboard-demo'
  );

  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403, headers: corsHeaders });
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

    const isDesktopClient =
      req.headers.get('x-ghostboard-client') === 'desktop-app' ||
      req.headers.get('origin')?.startsWith('tauri://') ||
      req.headers.get('origin')?.includes('tauri.localhost');

    const isDev = process.env.NODE_ENV !== 'production';
    const clientHeader = req.headers.get('x-ghostboard-client');
    const isLoopbackIp = (ip: string | null | undefined): boolean => {
      if (!ip) return true;
      const normalized = ip.trim().toLowerCase();
      return (
        normalized === '127.0.0.1' ||
        normalized === '::1' ||
        normalized === '::ffff:127.0.0.1' ||
        normalized === 'localhost'
      );
    };
    const cfIp = req.headers.get('cf-connecting-ip');
    const forwardedFor = req.headers.get('x-forwarded-for');
    const forwardedIps = forwardedFor
      ? forwardedFor.split(',').map((h) => h.trim()).filter(Boolean)
      : [];
    const isExternalClientIp = Boolean(
      (cfIp && !isLoopbackIp(cfIp)) || forwardedIps.some((ip) => !isLoopbackIp(ip))
    );
    const isStudioOrHudDev =
      isDev &&
      !isExternalClientIp &&
      (clientHeader === 'studio-session' ||
        clientHeader === 'desktop-hud' ||
        clientHeader === 'desktop-app');
    const isDemo =
      req.nextUrl.searchParams.get('demo') === '1' ||
      req.headers.get('x-ghostboard-demo') === 'true';

    const realUser = token ? await getSessionUser(token) : null;
    if (!realUser && isDemo && !isDev) {
      return NextResponse.json(
        { error: 'Unauthorized. Demo mode requires authentication in production.', code: 'AUTH_REQUIRED' },
        { status: 401, headers: corsHeaders }
      );
    }

    const isUnauthenticatedDemo = !realUser && isDemo && isDev;
    if (isUnauthenticatedDemo && !validateStrictSameOrigin(req)) {
      return NextResponse.json(
        { error: 'Demo requests must originate from the Ghostboard app', code: 'ORIGIN_MISMATCH' },
        { status: 403, headers: corsHeaders }
      );
    }

    let user: FastUser | null = realUser;
    if (!user && isDev && (isUnauthenticatedDemo || isStudioOrHudDev)) {
      user = {
        id: isUnauthenticatedDemo ? 'demo-guest-user' : 'studio-dev-user',
        email: isUnauthenticatedDemo ? 'guest@ghostboard.local' : 'studio@ghostboard.local',
        plan: isUnauthenticatedDemo ? 'free' : 'pro',
        createdAt: new Date(),
      };
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized. Please sign in to access Dual-Stream Copilot.', code: 'AUTH_REQUIRED' },
        {
          status: 401,
          headers: corsHeaders,
        }
      );
    }

    if ('isBanned' in user && user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: corsHeaders }
      );
    }

    if (isUnauthenticatedDemo) {
      const demoHourlyLimit = await checkRateLimit(req, 12, 3600000, 'dual_stream_demo_hourly');
      if (!demoHourlyLimit.allowed) {
        return NextResponse.json(
          {
            error: `Demo hourly limit reached. Please wait ${demoHourlyLimit.retryAfterSec}s or sign up for full access.`,
            code: 'RATE_LIMITED',
          },
          { status: 429, headers: { ...corsHeaders, 'Retry-After': String(demoHourlyLimit.retryAfterSec) } }
        );
      }
    }

    const effectivePlan = resolveEffectivePlan(user as Parameters<typeof resolveEffectivePlan>[0]);
    const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
    const trialQuestionsUsed = Number(
      ('trialQuestionsUsed' in user ? (user as { trialQuestionsUsed?: number }).trialQuestionsUsed : 0) || 0
    );

    if (!isPro && user.id !== 'demo-guest-user' && trialQuestionsUsed >= 5) {
      return NextResponse.json(
        {
          error: 'Trial limit reached (5 questions). Please upgrade to an Emergency Pass or Pro Plan.',
          code: 'TRIAL_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const rateLimit = await checkRateLimit(
      req,
      isDemo ? 5 : 40,
      60000,
      isDemo ? 'dual_stream_demo' : 'dual_stream_ai'
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: isDemo
            ? `Demo rate limit reached. Please wait ${rateLimit.retryAfterSec}s or sign up for full access.`
            : `Rate limit exceeded. Please wait ${rateLimit.retryAfterSec}s.`,
        },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const rawBody = await req.json().catch(() => ({}));

    // Normalize modifier aliases before validation
    const effectiveModifier =
      rawBody.directorModifier || rawBody.modifier || rawBody.mode || 'normal';
    rawBody.directorModifier = effectiveModifier;

    const parseResult = DualStreamPayloadSchema.safeParse(rawBody);

    if (!parseResult.success) {
      const err = parseResult.error.issues.map((i) => i.message).join(', ');
      return NextResponse.json({ error: err }, { status: 400 });
    }

    const {
      question,
      history: rawHistory,
      directorModifier,
      isConcise,
      candidateProfile: rawCandidateProfile,
      outputLanguage,
      helperLanguage,
      patchSlot,
      preGeneratedHook,
    } = parseResult.data;

    const effectiveDirectorModifier: AiModifier =
      isConcise && directorModifier === 'normal'
        ? 'shorter'
        : (directorModifier as AiModifier);

    const effectiveQuestionText = isUnauthenticatedDemo ? question.trim().slice(0, 300) : question.trim();
    const history = isUnauthenticatedDemo ? [] : rawHistory;
    const candidateProfile = isUnauthenticatedDemo ? undefined : rawCandidateProfile;
    const normalizedQuestion = normalizeTechnicalSpeech(effectiveQuestionText);

    // Incremental Question Merge on Speaker Continuation (<2500ms or explicit)
    // Skip cache lookup/mutation for speculative prefetches & surgical slot refinements so they never corrupt follow-up state.
    let finalQuestion = normalizedQuestion;
    let addedConstraint: string | undefined = undefined;
    const isFullOrRestSlot = patchSlot === 'full' || patchSlot === 'rest_after_hook';

    const previousQ = parseResult.data.previousQuestion;
    const isContinuationExplicit = parseResult.data.isContinuation;

    if (previousQ) {
      const merged = mergeContinuationQuestion(previousQ, normalizedQuestion);
      finalQuestion = merged.mergedQuestion;
      addedConstraint = merged.addedConstraint;
    } else if (isFullOrRestSlot) {
      const last = recentQuestionCache.get(user.id);
      if (
        last &&
        (requestStartTime - last.timestamp <= 2500 || isContinuationExplicit) &&
        last.question !== normalizedQuestion
      ) {
        const merged = mergeContinuationQuestion(last.question, normalizedQuestion);
        finalQuestion = merged.mergedQuestion;
        addedConstraint = merged.addedConstraint;
      }
    }
    if (isFullOrRestSlot) {
      if (recentQuestionCache.size >= 1000) {
        for (const [uid, entry] of recentQuestionCache.entries()) {
          if (requestStartTime - entry.timestamp > 60_000) {
            recentQuestionCache.delete(uid);
          }
        }
        while (recentQuestionCache.size >= 1000) {
          const oldest = recentQuestionCache.keys().next().value;
          if (!oldest) break;
          recentQuestionCache.delete(oldest);
        }
      }
      recentQuestionCache.set(user.id, { question: finalQuestion, timestamp: requestStartTime });
    }

    const apiKey = getCleanGeminiKey();
    const groqKey = getCleanGroqKey();

    if (!apiKey && !groqKey) {
      return NextResponse.json(
        { error: 'AI API Key (GEMINI_API_KEY or GROQ_API_KEY) is not configured on the server.' },
        { status: 500 }
      );
    }

    // Build the zero-fluff system prompt with domain auto-classification (<450 tokens)
    const { systemPrompt, domain, level, langTag } = buildGhostboardSystemPrompt({
      question: finalQuestion,
      modifier: effectiveDirectorModifier,
      profile: candidateProfile,
      outputLanguage,
      helperLanguage,
      patchSlot: patchSlot as PatchTargetSlot,
      preGeneratedHook,
    });

    // Prepare contents array with conversation context (strict user/model role alternation)
    const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [
      {
        role: 'user',
        parts: [{ text: systemPrompt }],
      },
      {
        role: 'model',
        parts: [{ text: 'Understood. Awaiting interview query.' }],
      },
    ];

    const pushTurn = (role: 'user' | 'model', text: string) => {
      const lastRole = contents[contents.length - 1]?.role;
      if (role === 'user' && lastRole === 'user') {
        contents.push({
          role: 'model',
          parts: [{ text: 'CANDIDATE: (listening)' }],
        });
      } else if (role === 'model' && lastRole === 'model') {
        contents.push({
          role: 'user',
          parts: [{ text: 'INTERVIEWER: (continuing)' }],
        });
      }
      contents.push({ role, parts: [{ text }] });
    };

    const followUpTurns = normalizeFollowUpTurns(history);
    if (followUpTurns.length > 0) {
      followUpTurns.forEach((turn) => {
        pushTurn('user', `INTERVIEWER: ${turn.question}`);
        const rawAns = (turn.shortHook || turn.answer || '').trim();
        if (rawAns) {
          const shortAns = rawAns.length > 200 ? `${rawAns.slice(0, 200)}...` : rawAns;
          pushTurn('model', `CANDIDATE: ${shortAns}`);
        }
      });
    } else if (history && history.length > 0) {
      // Fallback for candidate-only history entries
      history.slice(-4).forEach((h) => {
        if ('speaker' in h) {
          const text =
            h.speaker === 'candidate' && h.text.length > 200
              ? `${h.text.slice(0, 200)}...`
              : h.text;
          pushTurn(
            h.speaker === 'interviewer' ? 'user' : 'model',
            `${h.speaker.toUpperCase()}: ${text}`
          );
        }
      });
    }

    const recentTurnsPrefix =
      followUpTurns.length > 0
        ? `RECENT CONVERSATION TURNS (use to resolve follow-ups like "Why?", "Write code for this", "А які мінуси?", pronouns "this"/"that"/"це"):\n` +
          followUpTurns
            .map((t, idx) => {
              const ans = (t.shortHook || t.answer || '').trim();
              const shortAns = ans.length > 160 ? `${ans.slice(0, 160)}...` : ans;
              return `Turn ${idx + 1} Q: ${t.question.trim()}\nTurn ${idx + 1} A: ${shortAns}`;
            })
            .join('\n') +
          '\n\n'
        : '';

    const userQuestionText = addedConstraint
      ? `${recentTurnsPrefix}INTERVIEW QUESTION: ${finalQuestion}\n\n[CONTINUATION REFINEMENT: Keep the opening natural, and specifically address the newly added constraint: "${addedConstraint}"]`
      : `${recentTurnsPrefix}INTERVIEW QUESTION: ${finalQuestion}`;

    pushTurn('user', userQuestionText);

    // Enforce Free plan trial question consumption across ALL patchSlot modes
    // (including speculative_hook, deep_dive, hook_and_pillars, trap, rest_after_hook, full).
    if (!isPro && user.id !== 'demo-guest-user') {
      if (token) sessionUserCache.delete(token);
      await incrementUserTrialQuestions(user.id).catch((err) => {
        console.warn('[dual-stream] Failed to increment trial questions:', err);
      });
    }

    const encoder = new TextEncoder();

    // Establish true Server-Sent Events stream without buffering
    let streamClosed = false;
    const readableStream = new ReadableStream({
      async start(controller) {
        let firstTokenTimestamp: number | null = null;
        let activeModelUsed = '';
        let fullGeneratedText = '';
        let metaDispatched = false;

        const safeEnqueue = (chunk: Uint8Array) => {
          if (streamClosed || req.signal.aborted) return;
          try {
            controller.enqueue(chunk);
          } catch {
            streamClosed = true;
          }
        };

        const safeClose = () => {
          if (streamClosed) return;
          streamClosed = true;
          try {
            controller.close();
          } catch {}
        };

        const sendEvent = (event: string, data: unknown) => {
          safeEnqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        const rawMaxTokens = getMaxOutputTokensForPatchSlot(
          patchSlot as PatchTargetSlot,
          effectiveDirectorModifier
        );
        const maxTokens = isUnauthenticatedDemo ? Math.min(rawMaxTokens, 450) : rawMaxTokens;

        const winner = await runHedgedStreamRace({
          contents,
          systemPrompt,
          normalizedQuestion: finalQuestion,
          history,
          maxTokens,
          temperature: 0.3,
          signal: req.signal,
        });

        if (streamClosed || req.signal.aborted) {
          safeClose();
          return;
        }

        if (!winner) {
          if (patchSlot === 'speculative_hook') {
            safeEnqueue(encoder.encode('data: [DONE]\n\n'));
            safeClose();
            return;
          }
          activeModelUsed = 'emergency-fallback';
          firstTokenTimestamp = Date.now();
          sendEvent('telemetry', {
            type: 'TTFT',
            ttftMs: 50,
            model: activeModelUsed,
            timestamp: firstTokenTimestamp,
          });
          const emergencyCard = buildEmergencyCoachingCard(finalQuestion, outputLanguage);
          sendEvent('meta', {
            domain: 'General',
            level: 'Senior',
            language: outputLanguage,
            raw: 'Emergency Offline Hint | General | uk',
          });
          sendEvent('chunk', {
            text: emergencyCard,
            model: activeModelUsed,
          });
          sendEvent('done', {
            text: emergencyCard,
            ttftMs: 50,
            totalMs: Date.now() - requestStartTime,
            model: activeModelUsed,
          });
          safeEnqueue(encoder.encode('data: [DONE]\n\n'));
          safeClose();
          return;
        }

        activeModelUsed = winner.model;
        firstTokenTimestamp = Date.now();
        const initialTtftMs = firstTokenTimestamp - requestStartTime;
        sendEvent('telemetry', {
          type: 'TTFT',
          ttftMs: initialTtftMs,
          model: activeModelUsed,
          timestamp: firstTokenTimestamp,
        });

        const checkMeta = (text: string) => {
          if (!metaDispatched) {
            const metaMatch = text.match(/<<<META:\s*([^>]+)>>>/i);
            if (metaMatch) {
              metaDispatched = true;
              const parts = metaMatch[1].split('|').map((p) => p.trim());
              sendEvent('meta', {
                domain: parts[0] || domain,
                level: parts[1] || level,
                language: parts[2] || langTag,
                raw: metaMatch[1].trim(),
              });
            }
          }
        };

        try {
          for await (const chunk of iterateHedgedStreamChunks(winner, req.signal)) {
            if (streamClosed || req.signal.aborted) break;
            fullGeneratedText += chunk;
            checkMeta(fullGeneratedText);
            sendEvent('chunk', {
              text: chunk,
              model: activeModelUsed,
            });
          }
        } catch (streamErr) {
          console.warn(`[DualStream] Stream pump error on ${winner.model}:`, streamErr);
          if (!streamClosed && !req.signal.aborted && patchSlot !== 'speculative_hook') {
            const emergencyCard = buildEmergencyCoachingCard(finalQuestion, outputLanguage);
            sendEvent('chunk', {
              text: emergencyCard,
              model: 'emergency-fallback',
            });
            fullGeneratedText = emergencyCard;
          }
        }

        if (streamClosed || req.signal.aborted) {
          safeClose();
          return;
        }

        if (!fullGeneratedText.trim()) {
          if (patchSlot === 'speculative_hook') {
            safeEnqueue(encoder.encode('data: [DONE]\n\n'));
            safeClose();
            return;
          }
          const emergencyCard = buildEmergencyCoachingCard(finalQuestion, outputLanguage);
          sendEvent('chunk', {
            text: emergencyCard,
            model: 'emergency-fallback',
          });
          fullGeneratedText = emergencyCard;
        }

        // Parse structured output phases
        const totalDurationMs = Date.now() - requestStartTime;
        const ttftMs = firstTokenTimestamp ? firstTokenTimestamp - requestStartTime : totalDurationMs;

        const structured = parseStructuredGhostboardOutput(fullGeneratedText);

        const finalMetaRaw =
          structured.meta?.raw || `${domain} | ${level} | ${langTag}`;

        const finalPillars = structured.pillars;
        const resolvedHook =
          patchSlot === 'rest_after_hook'
            ? structured.hook || preGeneratedHook || ''
            : patchSlot === 'deep_dive'
            ? ''
            : structured.hook || fullGeneratedText.slice(0, 160);
        const resolvedDeepDive =
          patchSlot === 'deep_dive'
            ? structured.deepDive || structured.hook
            : structured.deepDive;

        // Final structured completion event
        sendEvent('complete', {
          id: `ds-${Date.now()}`,
          model: activeModelUsed,
          patchSlot,
          ttftMs,
          totalDurationMs,
          rawText: fullGeneratedText,
          structured: {
            meta: finalMetaRaw,
            domain: structured.meta?.domain || domain,
            level: structured.meta?.level || level,
            language: structured.meta?.language || langTag,
            hook: resolvedHook,
            pillars: finalPillars,
            deepDive: resolvedDeepDive,
            followUpTrap: structured.followUpTrap,
          },
        });
        safeEnqueue(encoder.encode('data: [DONE]\n\n'));
        safeClose();
      },
      cancel() {
        streamClosed = true;
      },
    });

    return new Response(readableStream, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error: unknown) {
    console.error('[DualStream API Error]', error);
    return NextResponse.json(
      { error: (error as { message?: string })?.message || 'Internal server error' },
      { status: 500, headers: corsHeaders }
    );
  }
}
