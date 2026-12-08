import { NextRequest, NextResponse } from 'next/server';
import { syncStore } from '@/lib/interviewSyncStore';
import { consumeUserTrialQuestion, getSessionUser } from '@/lib/serverDb';
import { checkRateLimit, getSafeCorsHeaders, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/billing/plans';
import { logger } from '@/lib/logger';
import { applyCompanionModifier, isCompanionModifierAction } from '@/app/api/companion/modifierHelper';

const log = logger.child({ component: 'interview-sync' });

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getSafeCorsHeaders(req, 'GET, POST, OPTIONS'),
  });
}

export async function GET(req: NextRequest) {
  const isDev = process.env.NODE_ENV !== 'production';
  if (!isDev) {
    const rateLimit = await checkRateLimit(req, 240, 60000, 'interview_sync_get');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }
  }

  const { searchParams } = new URL(req.url);
  const token =
    req.cookies.get('ghostboard_session')?.value ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  let userId: string | undefined = undefined;
  if (token) {
    const user = await getSessionUser(token);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }
    userId = user.id;
  } else {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const since = Number(searchParams.get('since') || 0);
  const state = await syncStore.getState(userId);

  if (since > 0 && state.lastUpdated <= since) {
    return NextResponse.json({ hasUpdate: false, lastUpdated: state.lastUpdated });
  }

  return NextResponse.json({
    hasUpdate: true,
    lastUpdated: state.lastUpdated,
    qas: state.qas,
    activeId: state.activeId,
    outputLanguage: state.outputLanguage || 'uk',
    speechLanguage: state.speechLanguage || 'uk',
    nativeLanguage: state.nativeLanguage || 'uk',
    liveTranscript: state.liveTranscript,
    isCapturing: state.isCapturing,
    sttStatus: state.sttStatus || 'idle',
    isFrozen: !!state.isFrozen,
    isPanic: !!state.isPanic,
    connectedDevices: state.connectedDevices || { desktop: false, web: false, phone: false },
    sessionDuration: state.sessionDuration || 0,
  });
}

export async function POST(req: NextRequest) {
  try {
    // Reject explicit cross-site origins immediately
    const hasExplicitOrigin = Boolean(
      req.headers.get('origin') ||
        req.headers.get('referer') ||
        req.headers.get('sec-fetch-site') === 'cross-site'
    );
    if (hasExplicitOrigin && !validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const token = extractSessionToken(req);
    const isProd = process.env.NODE_ENV === 'production';

    if (!token && isProd) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Apply full CSRF check (including cookie missing-Origin check in prod) once token presence is evaluated
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const isLocalDev =
      process.env.NODE_ENV === 'development' || Boolean(process.env.VITEST);

    // 1. ULTRA-FAST FAST-PATH FOR 'LOG' (only after auth/rate-limit in prod/staging):
    if (body.action === 'LOG') {
      if (isProd) {
        const user = token ? await getSessionUser(token) : null;
        if (!user) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const logRate = await checkRateLimit(req, 120, 60000, 'interview_sync_log');
        if (!logRate.allowed) {
          return NextResponse.json(
            { error: 'Rate limit exceeded' },
            { status: 429, headers: { 'Retry-After': String(logRate.retryAfterSec) } }
          );
        }
      }
      return NextResponse.json({ ok: true, success: true });
    }

    const sessionUser = token ? await getSessionUser(token) : null;
    if (sessionUser?.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    // Never allow unauthenticated 'default' user outside strictly local dev/vitest
    if (!sessionUser && !isLocalDev) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId: string = sessionUser ? sessionUser.id : 'default';

    // Rate limit writes: max 240 per minute (relaxed in local dev)
    if (!isLocalDev) {
      const rateLimit = await checkRateLimit(req, 240, 60000, 'interview_sync');
      if (!rateLimit.allowed) {
        return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
      }
    }

    const {
      action,
      qa,
      qas,
      text,
      isCapturing,
      sttStatus,
      sessionDuration,
      activeId,
      outputLanguage,
      speechLanguage,
      nativeLanguage,
      isFrozen,
      isPanic,
      device,
      active,
    } = body;

    let updatedActiveQA = null;
    let modifierMeta: { regenerated: boolean; modifierDispatched: string; modelUsed?: string } | null = null;

    // Instant in-memory mutation (< 1ms) or LLM modifier regeneration
    if (action === 'SYNC_ALL' && Array.isArray(qas)) {
      await syncStore.syncAll(qas, isCapturing, sessionDuration, activeId, sttStatus, userId);
    } else if (action === 'ADD_OR_UPDATE_QA' && qa) {
      await syncStore.addOrUpdateQA(qa, activeId, userId);
    } else if (action === 'SELECT_QA' && activeId) {
      await syncStore.setActiveId(activeId, userId);
    } else if (action === 'SET_OUTPUT_LANGUAGE' && outputLanguage) {
      await syncStore.setOutputLanguage(outputLanguage, userId);
    } else if (action === 'SET_SPEECH_LANGUAGE' && speechLanguage) {
      await syncStore.setSpeechLanguage(speechLanguage, userId);
    } else if (action === 'SET_NATIVE_LANGUAGE' && nativeLanguage) {
      await syncStore.setNativeLanguage(nativeLanguage, userId);
    } else if (action === 'SET_FREEZE' || action === 'FREEZE_TOGGLE') {
      await syncStore.setFrozen(typeof isFrozen === 'boolean' ? isFrozen : true, userId);
    } else if (action === 'SET_PANIC' || action === 'PANIC_TOGGLE') {
      await syncStore.setPanic(typeof isPanic === 'boolean' ? isPanic : true, userId);
    } else if (action === 'REGISTER_DEVICE' && device) {
      await syncStore.registerDevice(device, typeof active === 'boolean' ? active : true, userId);
    } else if (action === 'SET_STT_STATUS' && sttStatus) {
      await syncStore.setSttStatus(sttStatus, userId);
    } else if (action === 'LIVE_TRANSCRIPT' && typeof text === 'string') {
      await syncStore.setLiveTranscript(text, userId);
    } else if (action === 'STATUS' && typeof isCapturing === 'boolean') {
      await syncStore.setCapturingStatus(isCapturing, userId);
    } else if (isCompanionModifierAction(action)) {
      if (!sessionUser) {
        return NextResponse.json({ error: 'Authentication required for AI modifiers', code: 'AUTH_REQUIRED' }, { status: 401 });
      }
      const effectivePlan = resolveEffectivePlan(sessionUser);
      const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
      if (!isPro) {
        const trial = await consumeUserTrialQuestion(sessionUser.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return NextResponse.json(
            {
              error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Upgrade to Pro for unlimited modifiers.`,
              code: 'TRIAL_LIMIT_REACHED',
            },
            { status: 402 }
          );
        }
      }
      const state = await syncStore.getState(userId);
      const active =
        state.qas.find((q) => q.id === (activeId || state.activeId)) || state.qas[0];
      if (active) {
        const res = await applyCompanionModifier({
          action,
          activeQA: active,
          outputLanguage: outputLanguage || state.outputLanguage || 'uk',
          helperLanguage: nativeLanguage || state.nativeLanguage || 'uk',
        });
        await syncStore.addOrUpdateQA(res.updatedQA, res.updatedQA.id, userId);
        updatedActiveQA = res.updatedQA;
        modifierMeta = {
          regenerated: res.regenerated,
          modifierDispatched: res.modifierDispatched,
          modelUsed: res.modelUsed,
        };
      }
    } else if (action === 'CLEAR') {
      await syncStore.clear(userId);
    }

    const state = await syncStore.getState(userId);
    return NextResponse.json({
      ok: true,
      success: true,
      lastUpdated: state.lastUpdated,
      activeId: state.activeId,
      outputLanguage: state.outputLanguage,
      speechLanguage: state.speechLanguage,
      nativeLanguage: state.nativeLanguage,
      sttStatus: state.sttStatus,
      isFrozen: !!state.isFrozen,
      isPanic: !!state.isPanic,
      connectedDevices: state.connectedDevices,
      ...(updatedActiveQA ? { updatedActiveQA } : {}),
      ...(modifierMeta || {}),
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as { message?: string })?.message }, { status: 500 });
  }
}
