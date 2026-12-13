import { NextRequest } from 'next/server';
import { syncStore, isRedisSyncConfigured, subscribeSyncState, InterviewSyncState } from '@/lib/interviewSyncStore';
import { consumeUserTrialQuestion, getSessionUser } from '@/lib/serverDb';
import { consumeOneTimeCode } from '@/lib/oneTimeCodeStore';
import { checkRateLimit, getSafeCorsHeaders, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/billing/plans';
import { applyCompanionModifier, isCompanionModifierAction } from '../modifierHelper';

export const dynamic = 'force-dynamic';

const SSE_ENCODER = new TextEncoder();
const SSE_KEEPALIVE_BYTES = SSE_ENCODER.encode(': keepalive\n\n');
const BEARER_PREFIX_RE = /^Bearer\s+/i;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export async function GET(req: NextRequest) {
  // Rate limit SSE connections: max 10 per minute per IP
  const rateLimit = await checkRateLimit(req, 10, 60000, 'companion_sse');
  if (!rateLimit.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rateLimit.retryAfterSec) },
    });
  }

  // Auth guard: single-use SSE ticket (from POST /api/companion/ticket), httpOnly cookie,
  // or Authorization header. Raw session tokens are NOT accepted in the query string
  // (they leak into access logs, browser history and Referer headers).
  const { searchParams } = new URL(req.url);
  const rawDevice = searchParams.get('device');
  const deviceType: 'phone' | 'desktop' | 'web' =
    rawDevice === 'desktop' || rawDevice === 'web' ? rawDevice : 'phone';
  const ticket = searchParams.get('ticket');
  const ticketPayload = ticket
    ? await consumeOneTimeCode<{ token: string }>('companion_sse', ticket)
    : null;
  const token =
    ticketPayload?.token ||
    req.cookies.get('ghostboard_session')?.value ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  const user = token ? await getSessionUser(token) : null;
  if (!user) {
    return new Response('Unauthorized', { status: 401 });
  }
  if (user.isBanned) {
    return new Response(JSON.stringify({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const userId = user.id;
  await syncStore.registerDevice(deviceType, true, userId);

  let lastSentUpdate = 0;
  let lastFrozenState = false;
  let lastPanicState = false;
  let lastSentQaFrame = '';
  let lastSentStatusFrame = '';
  let isClosed = false;
  let interval: ReturnType<typeof setInterval> | null = null;
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  let pushTimer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribeSync: (() => void) | null = null;
  let abortListener: (() => void) | null = null;

  const cleanup = (controller?: ReadableStreamDefaultController<Uint8Array>) => {
    if (isClosed) return;
    isClosed = true;
    if (unsubscribeSync) {
      unsubscribeSync();
      unsubscribeSync = null;
    }
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    if (interval) {
      clearInterval(interval);
      interval = null;
    }
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
    if (abortListener) {
      req.signal.removeEventListener('abort', abortListener);
      abortListener = null;
    }
    void syncStore.registerDevice(deviceType, false, userId).catch(() => {});
    if (controller) {
      try {
        controller.close();
      } catch {}
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (req.signal.aborted) {
        cleanup(controller);
        return;
      }

      const safeEnqueueBytes = (bytes: Uint8Array) => {
        if (isClosed || req.signal.aborted) return;
        try {
          controller.enqueue(bytes);
        } catch {
          cleanup(controller);
        }
      };

      const safeEnqueue = (payload: string) => {
        safeEnqueueBytes(SSE_ENCODER.encode(payload));
      };

      const buildStatusFrame = (state: InterviewSyncState) =>
        `data: ${JSON.stringify({
          type: 'STATUS',
          payload: {
            isProcessing: false,
            isCapturing: state.isCapturing,
            sttStatus: state.sttStatus,
            isFrozen: state.isFrozen,
            isPanic: state.isPanic,
            outputLanguage: state.outputLanguage,
            nativeLanguage: state.nativeLanguage,
          },
        })}\n\n`;

      const emitDiff = (state: InterviewSyncState) => {
        if (state.isFrozen !== lastFrozenState) {
          lastFrozenState = !!state.isFrozen;
          safeEnqueue(
            `data: ${JSON.stringify({ type: 'FREEZE_TOGGLE', payload: { isFrozen: lastFrozenState } })}\n\n`
          );
        }

        if (state.isPanic !== lastPanicState) {
          lastPanicState = !!state.isPanic;
          safeEnqueue(
            `data: ${JSON.stringify({ type: 'PANIC_TOGGLE', payload: { isPanic: lastPanicState } })}\n\n`
          );
        }

        if (state.lastUpdated > lastSentUpdate) {
          lastSentUpdate = state.lastUpdated;
          const activeQA = state.qas.find((q) => q.id === state.activeId) || state.qas[0];
          if (activeQA) {
            const qaFrame = `data: ${JSON.stringify({ type: 'NEW_QA', payload: activeQA, isFrozen: state.isFrozen })}\n\n`;
            if (qaFrame !== lastSentQaFrame) {
              lastSentQaFrame = qaFrame;
              safeEnqueue(qaFrame);
            }
          }
          const statusFrame = buildStatusFrame(state);
          if (statusFrame !== lastSentStatusFrame) {
            lastSentStatusFrame = statusFrame;
            safeEnqueue(statusFrame);
          }
        }
      };

      abortListener = () => cleanup(controller);
      req.signal.addEventListener('abort', abortListener, { once: true });

      try {
        // Send initial latest state
        const initial = await syncStore.getState(userId);
        if (isClosed || req.signal.aborted) {
          cleanup(controller);
          return;
        }
        lastFrozenState = !!initial.isFrozen;
        lastPanicState = !!initial.isPanic;

        if (initial.qas.length > 0) {
          const payload = initial.qas.find((q) => q.id === initial.activeId) || initial.qas[0];
          lastSentQaFrame = `data: ${JSON.stringify({ type: 'NEW_QA', payload, isFrozen: initial.isFrozen })}\n\n`;
          safeEnqueue(lastSentQaFrame);
          lastSentUpdate = initial.lastUpdated;
        }

        // Initial status
        lastSentStatusFrame = buildStatusFrame(initial);
        safeEnqueue(lastSentStatusFrame);
      } catch {
        cleanup(controller);
        return;
      }

      if (isClosed || req.signal.aborted) {
        cleanup(controller);
        return;
      }

      // Subscribe to in-process state mutations for sub-millisecond local SSE delivery
      let tickInFlight = false;
      const pollState = async () => {
        if (isClosed || req.signal.aborted || tickInFlight) return;
        tickInFlight = true;
        try {
          const state = await syncStore.getState(userId);
          if (isClosed || req.signal.aborted) return;
          emitDiff(state);
        } catch {
          cleanup(controller);
        } finally {
          tickInFlight = false;
        }
      };

      unsubscribeSync = subscribeSyncState(userId, () => {
        if (isClosed || pushTimer) return;
        pushTimer = setTimeout(() => {
          pushTimer = null;
          void pollState();
        }, 0);
      });

      // Fallback interval polling (500ms locally; 1000ms over Redis to spare REST quota)
      const pollIntervalMs = isRedisSyncConfigured() ? 1000 : 500;
      interval = setInterval(() => {
        void pollState();
      }, pollIntervalMs);

      heartbeatInterval = setInterval(() => {
        safeEnqueueBytes(SSE_KEEPALIVE_BYTES);
      }, 15_000);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}

export async function OPTIONS(req: NextRequest) {
  return new Response(null, {
    status: 204,
    headers: getSafeCorsHeaders(req, 'GET, POST, OPTIONS'),
  });
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return new Response(JSON.stringify({ error: 'Forbidden origin' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Header / cookie auth only — no raw session tokens in query strings.
    const token =
      req.headers.get('authorization')?.replace(BEARER_PREFIX_RE, '') ||
      req.cookies.get('ghostboard_session')?.value;

    const [rateLimit, user, body] = await Promise.all([
      checkRateLimit(req, 60, 60000, 'companion_post'),
      token ? getSessionUser(token) : Promise.resolve(null),
      req.json().catch(() => ({})),
    ]);

    if (!rateLimit.allowed) {
      return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: {
          ...JSON_HEADERS,
          'Retry-After': String(rateLimit.retryAfterSec),
        },
      });
    }

    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    if (user.isBanned) {
      return new Response(JSON.stringify({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }), {
        status: 403,
        headers: JSON_HEADERS,
      });
    }

    const userId = user.id;
    const { action, activeId, isFrozen, isPanic } = body;

    const currentState = await syncStore.getState(userId);
    let updatedActiveQA = null;
    let modifierResult: { regenerated: boolean; modifierDispatched: string; modelUsed?: string } | null = null;

    if (action === 'FREEZE_TOGGLE' || action === 'SET_FREEZE') {
      const nextFrozen = typeof isFrozen === 'boolean' ? isFrozen : !currentState.isFrozen;
      await syncStore.setFrozen(nextFrozen, userId);
    } else if (action === 'PANIC_TOGGLE' || action === 'SET_PANIC') {
      const nextPanic = typeof isPanic === 'boolean' ? isPanic : !currentState.isPanic;
      await syncStore.setPanic(nextPanic, userId);
    } else if (action === 'SELECT_QA' && activeId) {
      await syncStore.setActiveId(activeId, userId);
    } else if (isCompanionModifierAction(action)) {
      const effectivePlan = resolveEffectivePlan(user);
      const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
      if (!isPro) {
        const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return new Response(
            JSON.stringify({
              error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Upgrade to Pro to continue.`,
              code: 'TRIAL_LIMIT_REACHED',
            }),
            {
              status: 402,
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }
      }
      const active =
        currentState.qas.find((q) => q.id === (activeId || currentState.activeId)) ||
        currentState.qas[0];
      if (active) {
        const res = await applyCompanionModifier({
          action,
          activeQA: active,
          outputLanguage: currentState.outputLanguage || 'uk',
          helperLanguage: currentState.nativeLanguage || 'uk',
        });
        await syncStore.addOrUpdateQA(res.updatedQA, res.updatedQA.id, userId);
        updatedActiveQA = res.updatedQA;
        modifierResult = {
          regenerated: res.regenerated,
          modifierDispatched: res.modifierDispatched,
          modelUsed: res.modelUsed,
        };
      }
    }

    const state = await syncStore.getState(userId);
    return new Response(
      JSON.stringify({
        success: true,
        action,
        activeId: state.activeId,
        isFrozen: !!state.isFrozen,
        isPanic: !!state.isPanic,
        updatedActiveQA,
        ...(modifierResult || {}),
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: (err as { message?: string })?.message || 'Server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
