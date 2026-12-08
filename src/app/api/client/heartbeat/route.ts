import { NextRequest, NextResponse } from 'next/server';
import { getUserBySessionToken } from '@/lib/serverDb';
import { registerUserPresence } from '@/lib/userActivity';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { extractSessionToken } from '@/lib/devGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'clientHeartbeat' });
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  // Rate limit: 20 heartbeats per minute per client IP
  const rateLimit = await checkRateLimit(req, 20, 60000, 'client_heartbeat');
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Heartbeat rate limited' }, { status: 429 });
  }

  try {
    const token = extractSessionToken(req);

    let userId = 'guest';
    let userEmail = 'guest@ghostboard.local';

    if (token) {
      const user = await getUserBySessionToken(token);
      if (user) {
        if (user.isBanned) {
          return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
        }
        userId = user.id;
        userEmail = user.email;
      }
    }

    const body = await req.json().catch(() => ({}));
    const clientType = body.clientType === 'desktop' ? 'desktop' : 'web';

    await registerUserPresence(userId, userEmail, clientType);

    return NextResponse.json({
      success: true,
      userId,
      clientType,
      timestamp: Date.now(),
    });
  } catch (error: unknown) {
    log.error('Client heartbeat error', undefined, error);
    return NextResponse.json(
      { error: 'Heartbeat failed' },
      { status: 500 }
    );
  }
}
