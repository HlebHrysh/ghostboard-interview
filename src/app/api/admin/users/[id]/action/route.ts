import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sanitizeAdminUser } from '@/lib/adminGuard';
import { getUserById, updateUser, updateUserPlan, banUser, resetUserSessions } from '@/lib/serverDb';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'adminUserAction' });

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };
const VALID_PLANS = ['free', 'pro', 'lifetime', 'emergency'] as const;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const user = await getUserById(id);
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { action, plan } = body;

    let updatedUser = null;
    let message = '';

    switch (action) {
      case 'grant_vip':
        await updateUserPlan(id, 'lifetime');
        updatedUser = await getUserById(id);
        message = `Lifetime Founder VIP access granted to ${user.email}`;
        break;

      case 'grant_pro':
        await updateUserPlan(id, 'pro');
        updatedUser = await getUserById(id);
        message = `Pro Pass granted to ${user.email}`;
        break;

      case 'revoke_plan':
        await updateUserPlan(id, 'free');
        updatedUser = await getUserById(id);
        message = `Plan revoked to Free for ${user.email}`;
        break;

      case 'toggle_ban':
        const newBannedState = !user.isBanned;
        await banUser(id, newBannedState);
        updatedUser = await getUserById(id);
        message = newBannedState
          ? `User ${user.email} banned and sessions terminated`
          : `User ${user.email} unbanned`;
        break;

      case 'ban':
        await banUser(id, true);
        updatedUser = await getUserById(id);
        message = `User ${user.email} banned`;
        break;

      case 'unban':
        await banUser(id, false);
        updatedUser = await getUserById(id);
        message = `User ${user.email} unbanned`;
        break;

      case 'reset_sessions':
        const revokedCount = await resetUserSessions(id);
        await updateUser(id, { trialQuestionsUsed: 0 });
        updatedUser = await getUserById(id);
        message = `Reset ${revokedCount} active sessions and trial questions for ${user.email}`;
        break;

      case 'set_plan':
        if (!plan || !VALID_PLANS.includes(plan)) {
          return NextResponse.json(
            { error: 'Invalid or missing plan parameter. Allowed: free, pro, lifetime, emergency' },
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
        await updateUserPlan(id, plan);
        updatedUser = await getUserById(id);
        message = `Plan updated to ${plan} for ${user.email}`;
        break;

      default:
        return NextResponse.json(
          { error: `Unsupported admin action: ${action}` },
          { status: 400, headers: NO_STORE_HEADERS }
        );
    }

    return NextResponse.json(
      {
        success: true,
        message,
        user: updatedUser ? sanitizeAdminUser(updatedUser) : null,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    log.error('Admin user action error', undefined, error);
    return NextResponse.json(
      { error: 'Failed to execute administrative action' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
