import { NextRequest, NextResponse } from 'next/server';
import { prisma, getSessionUser, invalidateUserInterviewSessionsCache } from '@/lib/serverDb';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { failDbInProduction } from '@/lib/envGuard';
import { extractSessionToken } from '@/lib/devGuard';
import { logger } from '@/lib/logger';
import crypto from 'crypto';

const log = logger.child({ component: 'sessionsShare' });

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const rateLimit = await checkRateLimit(req, 15, 60000, 'session_share');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);
    const user = token ? await getSessionUser(token) : null;

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const historyId = typeof body?.historyId === 'string' ? body.historyId.trim() : '';

    if (!historyId || historyId.length > 128) {
      return NextResponse.json({ error: 'Valid history ID is required' }, { status: 400 });
    }

    if (process.env.DATABASE_URL) {
      try {
        const history = await prisma.history.findFirst({
          where: {
            id: historyId,
            userId: user.id
          }
        });

        if (!history) {
          return NextResponse.json({ error: 'History not found' }, { status: 404 });
        }

        if (history.isPublic && history.publicSlug) {
          return NextResponse.json({ slug: history.publicSlug });
        }

        const newSlug = crypto.randomBytes(8).toString('hex');
        
        await prisma.history.update({
          where: { id: history.id },
          data: {
            isPublic: true,
            publicSlug: newSlug,
          }
        });
        invalidateUserInterviewSessionsCache(user.id);

        return NextResponse.json({ slug: newSlug });
      } catch (dbErr) {
        failDbInProduction(dbErr);
        log.warn('Prisma error in share route, generating fallback slug', undefined, dbErr);
      }
    }

    // Fallback slug for local offline testing
    const { getUserInterviewSessions, makeSessionPublic } = await import('@/lib/serverDb');
    const userSessions = await getUserInterviewSessions(user.id);
    const sessionToShare = userSessions.find(s => s.id === historyId);
    
    if (!sessionToShare) {
      return NextResponse.json({ error: 'History not found or access denied' }, { status: 404 });
    }

    if (sessionToShare.isPublic && sessionToShare.publicSlug) {
      return NextResponse.json({ slug: sessionToShare.publicSlug });
    }

    const fallbackSlug = crypto.randomBytes(8).toString('hex');
    await makeSessionPublic(historyId, fallbackSlug, user.id);
    return NextResponse.json({ slug: fallbackSlug });

  } catch (error) {
    log.error('Error generating share slug', undefined, error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
