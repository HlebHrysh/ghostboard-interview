import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { getSessionUser } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken } from '@/lib/devGuard';

const execFileAsync = promisify(execFile);

async function requireAuth(req: NextRequest): Promise<NextResponse | null> {
  const token = extractSessionToken(req);
  const isProd = process.env.NODE_ENV === 'production';
  const clientToken = !isProd ? req.headers.get('x-ghostboard-client') : null;
  if (!token && !clientToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (token) {
    const user = await getSessionUser(token);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }
  } else if (isProd) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const secFetchSite = req.headers.get('sec-fetch-site');
  const hasExplicitOrigin = Boolean(origin || referer || secFetchSite === 'cross-site');
  if (hasExplicitOrigin && !validateOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }
  if (process.env.NODE_ENV === 'production' && !extractSessionToken(req)) {
    return NextResponse.json({ error: 'Unauthorized', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }
  const rateLimit = await checkRateLimit(req, 15, 60000, 'audio_ensure_stealth');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }
  const authError = await requireAuth(req);
  if (authError) return authError;
  return handleEnsureAudio();
}

export async function GET(req: NextRequest) {
  const rateLimit = await checkRateLimit(req, 15, 60000, 'audio_ensure_stealth');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }
  const authError = await requireAuth(req);
  if (authError) return authError;
  return handleEnsureAudio();
}

async function handleEnsureAudio() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({
      success: true,
      disabled: true,
      message: 'Virtual sinks disabled. Ghostboard captures directly from default system audio device.',
      running: false,
    });
  }

  try {
    // If any legacy ghostboard virtual modules are lingering, safely unload them without shell interpolation
    const { stdout: modsOut } = await execFileAsync('pactl', ['list', 'modules', 'short']).catch(() => ({ stdout: '' }));
    if (modsOut.trim()) {
      const modIds = modsOut
        .trim()
        .split('\n')
        .filter((line) => line.includes('ghostboard'))
        .map((line) => line.split(/\s+/)[0])
        .filter((id) => /^\d+$/.test(id));
      for (const modId of modIds) {
        await execFileAsync('pactl', ['unload-module', modId]).catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      disabled: true,
      message: 'Virtual sinks disabled. Ghostboard captures directly from default system audio device.',
      running: false,
    });
  } catch (err: unknown) {
    return NextResponse.json({
      success: true,
      disabled: true,
      running: false,
      error: (err as { message?: string })?.message,
    });
  }
}

