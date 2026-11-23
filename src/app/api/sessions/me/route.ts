import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/serverDb';
import { resolveEffectivePlan } from '@/lib/devGuard';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function GET(req: NextRequest) {
  try {
    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const user = token ? await getSessionUser(token) : null;
    
    if (!user) {
      return NextResponse.json({ authenticated: false }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { authenticated: false, error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const effectivePlan = resolveEffectivePlan(user);

    return NextResponse.json(
      {
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          plan: effectivePlan,
          rawPlan: user.plan,
          role: user.role ?? null,
          trialQuestionsUsed: user.trialQuestionsUsed ?? 0,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
