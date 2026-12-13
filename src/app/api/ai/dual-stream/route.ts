import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeUserTrialQuestion, getSessionUser, DbUser } from '@/lib/serverDb';
import { BoundedCache } from '@/lib/boundedCache';
import { logger } from '@/lib/logger';
import {
  getCleanGeminiKey,
  getCleanGroqKey,
  runHedgedStreamRace,
  iterateHedgedStreamChunks,
} from '@/lib/geminiApi';
import { normalizeTechnicalSpeech } from '@/lib/techSpeechNormalizer';
import { checkKeyRateLimit, checkRateLimit, getSafeCorsHeaders, validateOrigin, validateStrictSameOrigin } from '@/lib/rateLimit';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/plans';
import {
  buildGhostboardSystemPrompt,
  getMaxOutputTokensForPatchSlot,
  parseStructuredGhostboardOutput,
  mergeContinuationQuestion,
  isLikelyContinuationFragment,
  buildEmergencyCoachingCard,
  normalizeFollowUpTurns,
  AiModifier,
  PatchTargetSlot,
} from '@/lib/aiPromptCore';

const log = logger.child({ component: 'dualStream' });

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FastUser = DbUser | { id: string; email: string; plan: string; createdAt: Date };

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
const recentQuestionCache = new BoundedCache<string, RecentQuestionRecord>({
  maxEntries: 1000,
  ttlMs: 60_000,
});
const SSE_ENCODER = new TextEncoder();
const SSE_DONE_BYTES = SSE_ENCODER.encode('data: [DONE]\n\n');
const META_STREAM_RE = /<<<META:\s*([^>]+)>>>/i;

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
      level: z.string().optional(),
      primaryStack: z.string().optional(),
      experienceLevel: z.string().optional(),
      cvContext: z.string().optional(),
      resumeContext: z.string().optional(),
      customContext: z.string().optional(),
      jobDescription: z.string().optional(),
      customNuances: z.string().optional(),
      speakingStyle: z.string().optional(),
      speakingStyleBrief: z.string().optional(),
      aiDirectives: z
        .object({
          responseLength: z.string().optional(),
          toneOfVoice: z.string().optional(),
          engineeringFocus: z.string().optional(),
          guardrails: z.array(z.string()).optional(),
          customNuances: z.string().optional(),
        })
        .optional(),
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
    const origin = req.headers.get('origin');
    const referer = req.headers.get('referer');
    const secFetchSite = req.headers.get('sec-fetch-site');
    const hasExplicitOrigin = Boolean(origin || referer || secFetchSite === 'cross-site');
    if (hasExplicitOrigin && !validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403, headers: corsHeaders });
    }

    const token = extractSessionToken(req) ?? undefined;
    if (process.env.NODE_ENV === 'production' && !token) {
      return NextResponse.json(
        { error: 'Unauthorized. Please sign in to access Dual-Stream Copilot.', code: 'AUTH_REQUIRED' },
        { status: 401, headers: corsHeaders }
      );
    }

    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403, headers: corsHeaders });
    }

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

    const [realUser, rawBody] = await Promise.all([
      token ? getSessionUser(token) : Promise.resolve(null),
      req.json().catch(() => ({})),
    ]);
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

    const effectivePlan = resolveEffectivePlan(user as Parameters<typeof resolveEffectivePlan>[0]);
    const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
    const trialQuestionsUsed = Number(
      ('trialQuestionsUsed' in user ? (user as { trialQuestionsUsed?: number }).trialQuestionsUsed : 0) || 0
    );

    if (!isPro && user.id !== 'demo-guest-user' && trialQuestionsUsed >= FREE_TRIAL_QUESTIONS) {
      return NextResponse.json(
        {
          error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Please upgrade to an Emergency Pass or Pro Plan.`,
          code: 'TRIAL_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const [demoHourlyLimit, freePatchRl, rateLimit] = await Promise.all([
      isUnauthenticatedDemo
        ? checkRateLimit(req, 12, 3600000, 'dual_stream_demo_hourly')
        : Promise.resolve(null),
      !isPro && user.id !== 'demo-guest-user'
        ? checkKeyRateLimit(user.id, 18, 60_000, 'dual_stream_free_patches')
        : Promise.resolve(null),
      checkRateLimit(
        req,
        isDemo ? 5 : 40,
        60000,
        isDemo ? 'dual_stream_demo' : 'dual_stream_ai'
      ),
    ]);

    if (demoHourlyLimit && !demoHourlyLimit.allowed) {
      return NextResponse.json(
        {
          error: `Demo hourly limit reached. Please wait ${demoHourlyLimit.retryAfterSec}s or sign up for full access.`,
          code: 'RATE_LIMITED',
        },
        { status: 429, headers: { ...corsHeaders, 'Retry-After': String(demoHourlyLimit.retryAfterSec) } }
      );
    }

    if (freePatchRl && !freePatchRl.allowed) {
      return NextResponse.json(
        { error: `Free tier burst limit reached. Retry in ${freePatchRl.retryAfterSec}s.` },
        { status: 429, headers: { 'Retry-After': String(freePatchRl.retryAfterSec) } }
      );
    }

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
    } else if (isFullOrRestSlot && isContinuationExplicit !== false) {
      const last = recentQuestionCache.get(user.id);
      if (
        last &&
        last.question !== normalizedQuestion &&
        (isContinuationExplicit === true ||
          (requestStartTime - last.timestamp <= 2500 &&
            isLikelyContinuationFragment(normalizedQuestion)))
      ) {
        const merged = mergeContinuationQuestion(last.question, normalizedQuestion);
        finalQuestion = merged.mergedQuestion;
        addedConstraint = merged.addedConstraint;
      }
    }
    if (isFullOrRestSlot) {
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

    // Prepare contents array using real conversation turns only; systemPrompt is passed via native systemInstruction
    const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];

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

    const userQuestionText = addedConstraint
      ? `INTERVIEW QUESTION: ${finalQuestion}\n\n[CONTINUATION REFINEMENT: Keep the opening natural, and specifically address the newly added constraint: "${addedConstraint}"]`
      : `INTERVIEW QUESTION: ${finalQuestion}`;

    pushTurn('user', userQuestionText);

    const shouldChargeTrialQuestion =
      !isPro &&
      user.id !== 'demo-guest-user' &&
      (patchSlot === 'full' ||
        patchSlot === 'speculative_hook' ||
        (patchSlot === 'rest_after_hook' && !preGeneratedHook)) &&
      !isContinuationExplicit &&
      !parseResult.data.previousQuestion;

    if (shouldChargeTrialQuestion) {
      const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
      if (!trial.allowed) {
        return NextResponse.json(
          {
            error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Please upgrade to an Emergency Pass or Pro Plan.`,
            code: 'TRIAL_LIMIT_REACHED',
          },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    // Establish true Server-Sent Events stream without buffering
    let streamClosed = false;
    const streamAbortController = new AbortController();
    const onRequestAbort = () => {
      streamClosed = true;
      streamAbortController.abort();
    };
    if (req.signal.aborted) {
      streamAbortController.abort();
    } else {
      req.signal.addEventListener('abort', onRequestAbort, { once: true });
    }

    const readableStream = new ReadableStream({
      async start(controller) {
        let firstTokenTimestamp: number | null = null;
        let activeModelUsed = '';
        let fullGeneratedText = '';
        let metaDispatched = false;

        const safeEnqueue = (chunk: Uint8Array) => {
          if (streamClosed || streamAbortController.signal.aborted) return;
          try {
            controller.enqueue(chunk);
          } catch {
            streamClosed = true;
            streamAbortController.abort();
          }
        };

        const safeClose = () => {
          if (streamClosed) return;
          streamClosed = true;
          req.signal.removeEventListener('abort', onRequestAbort);
          try {
            controller.close();
          } catch {}
        };

        const sendEvent = (event: string, data: unknown) => {
          safeEnqueue(
            SSE_ENCODER.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        try {
          const rawMaxTokens = getMaxOutputTokensForPatchSlot(
            patchSlot as PatchTargetSlot,
            effectiveDirectorModifier
          );
          const maxTokens = isUnauthenticatedDemo ? Math.min(rawMaxTokens, 450) : rawMaxTokens;

          const winner = await runHedgedStreamRace({
            contents,
            systemInstruction: systemPrompt,
            systemPrompt,
            normalizedQuestion: finalQuestion,
            userPrompt: userQuestionText,
            history,
            maxTokens,
            temperature: 0.25,
            signal: streamAbortController.signal,
          });

          if (streamClosed || streamAbortController.signal.aborted) {
            safeClose();
            return;
          }

          const effectiveFallbackLang =
            outputLanguage === 'auto' ? langTag.toLowerCase() : outputLanguage;

          if (!winner) {
            if (patchSlot === 'speculative_hook') {
              safeEnqueue(SSE_DONE_BYTES);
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
            const emergencyCard = buildEmergencyCoachingCard(finalQuestion, effectiveFallbackLang);
            sendEvent('meta', {
              domain,
              level,
              language: langTag,
              raw: `Emergency Offline Hint | ${domain} | ${langTag}`,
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
            safeEnqueue(SSE_DONE_BYTES);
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
            if (!metaDispatched && text.includes('>>>')) {
              const metaMatch = text.match(META_STREAM_RE);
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
            for await (const chunk of iterateHedgedStreamChunks(winner, streamAbortController.signal)) {
              if (streamClosed || streamAbortController.signal.aborted) break;
              fullGeneratedText += chunk;
              checkMeta(fullGeneratedText);
              sendEvent('chunk', {
                text: chunk,
                model: activeModelUsed,
              });
            }
          } catch (streamErr) {
            log.warn(`[DualStream] Stream pump error on ${winner.model}`, undefined, streamErr);
            if (!streamClosed && !streamAbortController.signal.aborted && patchSlot !== 'speculative_hook') {
              const emergencyCard = buildEmergencyCoachingCard(finalQuestion, effectiveFallbackLang);
              sendEvent('chunk', {
                text: emergencyCard,
                model: 'emergency-fallback',
              });
              fullGeneratedText = emergencyCard;
            }
          }

          if (streamClosed || streamAbortController.signal.aborted) {
            safeClose();
            return;
          }

          if (!fullGeneratedText.trim()) {
            if (patchSlot === 'speculative_hook') {
              safeEnqueue(SSE_DONE_BYTES);
              safeClose();
              return;
            }
            const emergencyCard = buildEmergencyCoachingCard(finalQuestion, effectiveFallbackLang);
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
          safeEnqueue(SSE_DONE_BYTES);
          safeClose();
        } finally {
          req.signal.removeEventListener('abort', onRequestAbort);
        }
      },
      cancel() {
        streamClosed = true;
        streamAbortController.abort();
        req.signal.removeEventListener('abort', onRequestAbort);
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
    log.error('[DualStream API Error]', undefined, error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: corsHeaders }
    );
  }
}
