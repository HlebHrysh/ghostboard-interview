import { NextRequest, NextResponse } from 'next/server';
import { getUserBySessionToken } from '@/lib/serverDb';
import { registerOrUpdateDesktopNode } from '@/lib/desktopFleetStore';
import { checkRateLimit, getClientIp, validateOrigin } from '@/lib/rateLimit';
import { syncStore } from '@/lib/interviewSyncStore';
import { corsPreflight, withCors } from '@/lib/cors';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'POST, OPTIONS');
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return withCors(
        req,
        NextResponse.json({ error: 'Origin mismatch' }, { status: 403 }),
        'POST, OPTIONS'
      );
    }

    const rateLimit = await checkRateLimit(req, 60, 60000, 'desktop_heartbeat');
    if (!rateLimit.allowed) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Rate limit exceeded' },
          { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
        ),
        'POST, OPTIONS'
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      nodeId,
      token,
      appVersion = '1.0.0',
      platform = 'unknown',
      state = 'launcher',
      isCapturing = false,
      sttStatus = 'idle',
      micStatus = 'active',
      audioLatencyMs = 25,
    } = body;

    const resolvedToken =
      (typeof token === 'string' && token) ||
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
      '';

    let user = null;
    if (resolvedToken) {
      user = await getUserBySessionToken(resolvedToken);
    }

    if (user?.isBanned) {
      return withCors(
        req,
        NextResponse.json(
          { error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' },
          { status: 403 }
        ),
        'POST, OPTIONS'
      );
    }

    if (process.env.NODE_ENV === 'production' && !user) {
      return withCors(
        req,
        NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        'POST, OPTIONS'
      );
    }

    // Default guest candidate in dev/test only if unauthenticated desktop client
    const userId = user?.id || 'desktop-guest';
    const userEmail = user?.email || 'guest@ghostboard.local';
    const userPlan = user?.plan || 'free';

    const clientIp = getClientIp(req);

    const node = registerOrUpdateDesktopNode({
      nodeId: typeof nodeId === 'string' && nodeId ? nodeId : undefined,
      userId,
      userEmail,
      userPlan,
      appVersion: String(appVersion).slice(0, 32),
      platform: String(platform).slice(0, 32),
      state: state === 'stealth' || state === 'ticker' ? state : 'launcher',
      isCapturing: Boolean(isCapturing),
      sttStatus,
      micStatus,
      audioLatencyMs: Number(audioLatencyMs) || 25,
      ip: clientIp,
    });

    // Sync desktop connection state to interviewSyncStore
    await syncStore.registerDevice('desktop', true, userId);
    if (isCapturing) {
      await syncStore.setCapturingStatus(true, userId);
    }

    const userSync = await syncStore.getState(userId);

    return withCors(
      req,
      NextResponse.json({
        success: true,
        nodeId: node.nodeId,
        lastSeen: node.lastSeen,
        cloudSync: {
          isFrozen: userSync.isFrozen || false,
          isPanic: userSync.isPanic || false,
          activeId: userSync.activeId || null,
          outputLanguage: userSync.outputLanguage || 'en',
          nativeLanguage: userSync.nativeLanguage || 'uk',
        },
      }),
      'POST, OPTIONS'
    );
  } catch (error: unknown) {
    return withCors(
      req,
      NextResponse.json(
        { error: (error as { message?: string })?.message || 'Heartbeat failed', code: 'HEARTBEAT_ERROR' },
        { status: 500 }
      ),
      'POST, OPTIONS'
    );
  }
}
