import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicScorecard,
  getSessionUser,
  getUserInterviewSessions,
} from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { callGeminiWithFallback, FLASH_MODELS, getCleanGeminiKey } from '@/lib/geminiApi';

export const dynamic = 'force-dynamic';

export interface RemediationQuestion {
  originalQuestion: string;
  category: string;
  seniorHook: string;
  idealAnswer: string;
  interviewerFollowupTrap: string;
  takeaway: string;
}

export interface PostInterviewCheatSheetData {
  slug: string;
  generatedAt: number;
  source?: 'ai' | 'fallback';
  modelUsed?: string;
  fallbackReason?: string;
  overallScore: number;
  totalReviewed: number;
  executiveSummary: string;
  remediations: RemediationQuestion[];
  actionPlan: string[];
}

interface RawQuestionInput {
  question?: string;
  tag?: string;
  quickAnswer?: string;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(cleaned.slice(first, last + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function buildOfflineRemediationFallback(params: {
  slug: string;
  overallScore: number;
  cleanItems: RawQuestionInput[];
  isUa: boolean;
  fallbackReason?: string;
}): PostInterviewCheatSheetData {
  const { slug, overallScore, cleanItems, isUa, fallbackReason } = params;
  const remediations: RemediationQuestion[] = cleanItems.map((item, idx) => {
    const qText = String(item.question || `Technical Question #${idx + 1}`).slice(0, 1000);
    const tag = String(item.tag || 'Architecture').slice(0, 100);
    const recordedAnswer = String(item.quickAnswer || '').trim().slice(0, 600);

    return {
      originalQuestion: qText,
      category: tag,
      seniorHook: isUa
        ? `Для запитання «${qText.slice(0, 120)}» почніть із конкретних обмежень, цільового SLO та компромісу.`
        : `For "${qText.slice(0, 120)}", open with explicit system bounds, target SLOs, and the primary architectural trade-off.`,
      idealAnswer:
        recordedAnswer ||
        (isUa
          ? `Структуруйте відповідь через проблему, інваріанти, реалізацію та вимірювані метрики (${tag}).`
          : `Structure the response around core invariants, implementation boundaries, and failure handling (${tag}).`),
      interviewerFollowupTrap: isUa
        ? `«Що саме піде не так у вашому підході для "${qText.slice(0, 80)}" під піковим навантаженням?»`
        : `"Where does your approach to '${qText.slice(0, 80)}' fail first under 10x traffic or network partitions?"`,
      takeaway: isUa
        ? `Закріпіть практичний приклад і метрики для теми ${tag}.`
        : `Prepare one concrete production incident or metric backing your ${tag} explanation.`,
    };
  });

  const topicsSummary = cleanItems
    .map((i) => i.tag || i.question?.slice(0, 40))
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');

  const actionPlan = [
    isUa
      ? `Опрацювати ${remediations.length} розібраних питань сесії (${topicsSummary})`
      : `Review the ${remediations.length} recorded questions (${topicsSummary})`,
    isUa
      ? 'Стиснути вступну тезу (Hook) до 2 чітких речень без вступної води'
      : 'Tighten each opening lead hook to 2 concise sentences backed by trade-offs',
    isUa
      ? 'Підготувати реальну метрику або кейс відмови для кожного запитання'
      : 'Attach one verifiable metric or failure-mode example to each topic',
  ];

  return {
    slug,
    generatedAt: Date.now(),
    source: 'fallback',
    ...(fallbackReason ? { fallbackReason } : {}),
    overallScore,
    totalReviewed: remediations.length,
    executiveSummary: isUa
      ? `Огляд ${remediations.length} запитань сесії ${slug.slice(0, 8)} (офлайн-режим).`
      : `Debrief of ${remediations.length} questions from session ${slug.slice(0, 8)} (offline mode).`,
    remediations,
    actionPlan,
  };
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const rateLimit = await checkRateLimit(req, 20, 60000, 'scorecard_cheat_sheet');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || body.sessionId || 'session').trim().slice(0, 128);
    const isUa = body.locale === 'ua' || !body.locale;

    let items: RawQuestionInput[] = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
    const overallScore = typeof body.overallScore === 'number' ? body.overallScore : 0;

    // Fetch session details from public scorecard or authenticated user's session history
    if (items.length === 0 && slug) {
      const publicSession = await getPublicScorecard(slug).catch(() => null);
      if (publicSession && Array.isArray(publicSession.items)) {
        items = (publicSession.items as RawQuestionInput[]).slice(0, 20);
      }
    }

    if (items.length === 0 && slug) {
      const token =
        req.cookies.get('ghostboard_session')?.value ||
        req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
      const user = token ? await getSessionUser(token).catch(() => null) : null;
      if (user) {
        const sessions = await getUserInterviewSessions(user.id).catch(() => []);
        const matched = sessions.find((s) => s.id === slug || s.publicSlug === slug);
        if (matched && Array.isArray(matched.items)) {
          items = (matched.items as RawQuestionInput[]).slice(0, 20);
        }
      }
    }

    const cleanItems = items
      .slice(0, 8)
      .filter((it) => typeof it?.question === 'string' && it.question.trim().length > 0);

    if (cleanItems.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: isUa
            ? 'У цій сесії немає збережених запитань для формування AI-розбору.'
            : 'No recorded session questions found to generate a remediation cheat-sheet.',
        },
        { status: 400 }
      );
    }

    const apiKey = getCleanGeminiKey();

    if (apiKey) {
      const targetLang = isUa ? 'Ukrainian' : 'English';
      const prompt = [
        `You are a Senior Staff Interview Reviewer analyzing a real recorded technical interview session.`,
        `Respond STRICTLY with a valid JSON object (no markdown fences) in ${targetLang}.`,
        `Session ID: ${slug}`,
        `Recorded Score: ${overallScore > 0 ? `${overallScore}/100` : 'Unscored'}`,
        `Actual Questions & Candidate/Copilot Answers from this Session:`,
        ...cleanItems.map(
          (item, i) =>
            `${i + 1}. Question: ${String(item.question).slice(0, 500)}\n   Tag: ${String(item.tag || 'Technical').slice(0, 60)}\n   Recorded Answer: ${String(item.quickAnswer || '(none recorded)').slice(0, 600)}`
        ),
        `Return JSON with keys:`,
        `{`,
        `  "executiveSummary": string (concise, honest assessment referencing the actual questions asked),`,
        `  "remediations": [ one item per input question in the same order: { "originalQuestion": string, "category": string, "seniorHook": string, "idealAnswer": string, "interviewerFollowupTrap": string, "takeaway": string } ],`,
        `  "actionPlan": [ 3-5 concrete, question-specific follow-up study steps ]`,
        `}`,
      ].join('\n');

      const geminiRes = await callGeminiWithFallback({
        apiKey,
        models: FLASH_MODELS,
        prompt,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 3000,
          responseMimeType: 'application/json',
        },
        timeoutMs: 12_000,
      });

      if (!geminiRes.ok || !geminiRes.text) {
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            {
              success: false,
              error: geminiRes.error || 'AI remediation generation failed. Please retry.',
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          success: true,
          cheatSheet: buildOfflineRemediationFallback({
            slug,
            overallScore,
            cleanItems,
            isUa,
            fallbackReason: geminiRes.error || 'AI provider unavailable',
          }),
        });
      }

      const parsed = extractJsonObject(geminiRes.text);
      const rawRemediations = Array.isArray(parsed?.remediations) ? parsed.remediations : [];
      const remediations: RemediationQuestion[] = rawRemediations
        .slice(0, cleanItems.length)
        .map((r, idx) => {
          const obj = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
          const src = cleanItems[idx];
          const seniorHook = String(obj.seniorHook || '').trim();
          const idealAnswer = String(obj.idealAnswer || '').trim();
          if (!seniorHook || !idealAnswer) return null;
          return {
            originalQuestion: String(obj.originalQuestion || src?.question || '').trim(),
            category: String(obj.category || src?.tag || 'Technical').trim(),
            seniorHook,
            idealAnswer,
            interviewerFollowupTrap: String(obj.interviewerFollowupTrap || '').trim() || seniorHook,
            takeaway: String(obj.takeaway || '').trim() || idealAnswer,
          };
        })
        .filter((r): r is RemediationQuestion => r !== null);

      const actionPlan = Array.isArray(parsed?.actionPlan)
        ? parsed.actionPlan.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 6)
        : [];
      const executiveSummary = String(parsed?.executiveSummary || '').trim();

      if (remediations.length === 0 || !executiveSummary) {
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            {
              success: false,
              error: 'AI returned an incomplete remediation payload. Please retry.',
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          success: true,
          cheatSheet: buildOfflineRemediationFallback({
            slug,
            overallScore,
            cleanItems,
            isUa,
            fallbackReason: 'Incomplete AI remediation payload',
          }),
        });
      }

      const result: PostInterviewCheatSheetData = {
        slug,
        generatedAt: Date.now(),
        source: 'ai',
        modelUsed: geminiRes.modelUsed,
        overallScore,
        totalReviewed: remediations.length,
        executiveSummary,
        remediations,
        actionPlan:
          actionPlan.length >= 3
            ? actionPlan
            : remediations.slice(0, 3).map((r) => r.takeaway),
      };

      return NextResponse.json({ success: true, cheatSheet: result });
    }

    // No GEMINI_API_KEY configured
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        {
          success: false,
          error: 'AI scorecard remediation generator is not configured (missing GEMINI_API_KEY).',
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      cheatSheet: buildOfflineRemediationFallback({
        slug,
        overallScore,
        cleanItems,
        isUa,
      }),
    });
  } catch (err: unknown) {
    console.error('Scorecard cheat-sheet error:', err);
    return NextResponse.json(
      { success: false, error: (err as { message?: string })?.message || 'Error generating scorecard cheat-sheet' },
      { status: 500 }
    );
  }
}
