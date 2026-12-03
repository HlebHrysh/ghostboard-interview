import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, updateUserResumeContext, updateUserCandidateProfile } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { corsPreflight, withCors } from '@/lib/cors';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, POST, OPTIONS');
}

export async function GET(req: NextRequest) {
  const token =
    req.cookies.get('ghostboard_session')?.value ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return withCors(
      req,
      NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }

  const user = await getSessionUser(token);
  if (!user) {
    return withCors(
      req,
      NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }
  if (user.isBanned) {
    return withCors(
      req,
      NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
      'GET, POST, OPTIONS'
    );
  }

  let safeProfile: Record<string, unknown> | null = null;
  if (user.candidateProfile && typeof user.candidateProfile === 'object' && !Array.isArray(user.candidateProfile)) {
    const { _billing: _omitted, ...rest } = user.candidateProfile as Record<string, unknown>;
    safeProfile = rest;
  }

  return withCors(
    req,
    NextResponse.json(
      {
        resumeContext: user.resumeContext || '',
        candidateProfile: safeProfile,
      },
      { headers: NO_STORE_HEADERS }
    ),
    'GET, POST, OPTIONS'
  );
}

export async function POST(req: NextRequest) {
  if (!validateOrigin(req)) {
    return withCors(
      req,
      NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }

  const rateLimit = await checkRateLimit(req, 30, 60000, 'profile_context_write');
  if (!rateLimit.allowed) {
    return withCors(
      req,
      NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      ),
      'GET, POST, OPTIONS'
    );
  }

  const token =
    req.cookies.get('ghostboard_session')?.value ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return withCors(
      req,
      NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }

  const user = await getSessionUser(token);
  if (!user) {
    return withCors(
      req,
      NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }
  if (user.isBanned) {
    return withCors(
      req,
      NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
      'GET, POST, OPTIONS'
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { resumeContext, candidateProfile } = body;
    if (resumeContext !== undefined) {
      if (typeof resumeContext !== 'string' && resumeContext !== null) {
        return withCors(
          req,
          NextResponse.json({ error: 'Invalid resumeContext format' }, { status: 400, headers: NO_STORE_HEADERS }),
          'GET, POST, OPTIONS'
        );
      }
      const cleanResume = typeof resumeContext === 'string' ? resumeContext.slice(0, 20000) : '';
      await updateUserResumeContext(user.id, cleanResume);
    }
    if (candidateProfile !== undefined) {
      if (
        candidateProfile !== null &&
        (typeof candidateProfile !== 'object' || Array.isArray(candidateProfile))
      ) {
        return withCors(
          req,
          NextResponse.json({ error: 'Invalid candidateProfile format' }, { status: 400, headers: NO_STORE_HEADERS }),
          'GET, POST, OPTIONS'
        );
      }
      if (candidateProfile !== null && JSON.stringify(candidateProfile).length > 20000) {
        return withCors(
          req,
          NextResponse.json({ error: 'candidateProfile exceeds size limit' }, { status: 400, headers: NO_STORE_HEADERS }),
          'GET, POST, OPTIONS'
        );
      }
      await updateUserCandidateProfile(user.id, candidateProfile);
    }
    return withCors(req, NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS }), 'GET, POST, OPTIONS');
  } catch (err: unknown) {
    return withCors(
      req,
      NextResponse.json({ error: (err as { message?: string })?.message }, { status: 500, headers: NO_STORE_HEADERS }),
      'GET, POST, OPTIONS'
    );
  }
}
