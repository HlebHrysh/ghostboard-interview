import { NextRequest, NextResponse } from 'next/server';
import { prisma, getAllUsers, getAllSessions } from '@/lib/serverDb';
import { requireAdmin, sanitizeAdminUser } from '@/lib/adminGuard';
import { getLiveActivePresence } from '@/lib/userActivity';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };
const VALID_PLANS = ['free', 'pro', 'lifetime', 'emergency'] as const;

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '15', 10)));
  const search = (searchParams.get('search') || '').trim().toLowerCase();
  const planFilter = (searchParams.get('plan') || 'all').toLowerCase();
  const statusFilter = (searchParams.get('status') || 'all').toLowerCase();
  const sortBy = searchParams.get('sortBy') || 'createdAt';
  const sortOrder = (searchParams.get('sortOrder') || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const rawArray = searchParams.get('format') === 'array';

  const livePresence = await getLiveActivePresence();
  const liveUserMap = new Map(livePresence.activeUsers.map((u) => [u.userId, u]));

  const isPostgres = Boolean(process.env.DATABASE_URL);

  if (isPostgres) {
    try {
      const where: Record<string, unknown> = {};
      const andClauses: Record<string, unknown>[] = [];

      if (search) {
        andClauses.push({
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { name: { contains: search, mode: 'insensitive' } },
            { role: { contains: search, mode: 'insensitive' } },
            { id: { contains: search, mode: 'insensitive' } },
          ],
        });
      }

      if (planFilter !== 'all') {
        where.plan = planFilter;
      }

      if (statusFilter === 'banned') {
        where.isBanned = true;
      } else if (statusFilter === 'idle') {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        andClauses.push({
          OR: [
            { lastActiveAt: { lt: sevenDaysAgo } },
            { lastActiveAt: null },
          ],
        });
      }

      if (andClauses.length > 0) {
        where.AND = andClauses;
      }

      // Order By
      let orderBy: Record<string, 'asc' | 'desc'> = { createdAt: sortOrder };
      if (sortBy === 'lastActiveAt') orderBy = { lastActiveAt: sortOrder };
      else if (sortBy === 'email') orderBy = { email: sortOrder };

      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy,
          select: {
            id: true,
            email: true,
            name: true,
            plan: true,
            role: true,
            trialQuestionsUsed: true,
            stripeCustomerId: true,
            resumeContext: true,
            isBanned: true,
            lastActiveAt: true,
            createdAt: true,
            _count: {
              select: { history: true, sessions: true },
            },
            sessions: {
              select: { deviceType: true },
              take: 5,
            },
          },
        }),
        prisma.user.count({ where }),
      ]);

      const userIds = users.map((u) => u.id);
      const historyStatsByUser = new Map<string, { durationSec: number; questionsCount: number }>();
      if (userIds.length > 0) {
        const grouped = await prisma.history.groupBy({
          by: ['userId'],
          where: { userId: { in: userIds } },
          _sum: { durationSec: true, questionsCount: true },
        });
        for (const g of grouped) {
          historyStatsByUser.set(g.userId, {
            durationSec: g._sum.durationSec || 0,
            questionsCount: g._sum.questionsCount || 0,
          });
        }
      }

      const now = Date.now();
      const enrichedUsers = users.map((u) => {
        const liveInfo = liveUserMap.get(u.id);
        const histStats = historyStatsByUser.get(u.id);
        const totalDuration = histStats?.durationSec || 0;
        const totalQuestions = histStats?.questionsCount || 0;
        const lastActiveTime = u.lastActiveAt ? new Date(u.lastActiveAt).getTime() : new Date(u.createdAt).getTime();
        const isIdle = now - lastActiveTime > 7 * 24 * 60 * 60 * 1000;

        let status = 'active';
        if (u.isBanned) status = 'banned';
        else if (liveInfo?.clientType === 'desktop') status = 'active_desktop';
        else if (liveInfo?.clientType === 'web') status = 'active_web';
        else if (isIdle) status = 'idle';

        return {
          id: u.id,
          email: u.email,
          name: u.name,
          plan: u.plan,
          role: u.role,
          trialQuestionsUsed: u.trialQuestionsUsed,
          stripeCustomerId: u.stripeCustomerId,
          resumeContext: u.resumeContext,
          isBanned: u.isBanned,
          lastActiveAt: u.lastActiveAt,
          createdAt: u.createdAt,
          sessionsCount: u._count.history,
          questionsCount: totalQuestions,
          totalDuration,
          status,
          isLive: Boolean(liveInfo),
          connectedDevices: u.sessions.map((s) => s.deviceType || 'web'),
        };
      });

      if (rawArray) {
        return NextResponse.json(enrichedUsers, { headers: NO_STORE_HEADERS });
      }

      return NextResponse.json(
        {
          users: enrichedUsers,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1,
          },
        },
        { headers: NO_STORE_HEADERS }
      );
    } catch {
      // Fallback to in-memory handling
    }
  }

  // In-Memory Fallback
  const [allUsers, allSessions] = await Promise.all([
    getAllUsers({ includeHeavyFields: false }),
    getAllSessions({ includeItems: false }),
  ]);

  let filtered = allUsers.map((user) => {
    const userSessions = allSessions.filter((s) => s.userId === user.id);
    const totalDuration = userSessions.reduce((sum, s) => sum + s.durationSec, 0);
    const totalQuestions = userSessions.reduce((sum, s) => sum + (s.questionsCount || 0), 0);
    const liveInfo = liveUserMap.get(user.id);
    const lastActiveTime = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : new Date(user.createdAt).getTime();
    const isIdle = Date.now() - lastActiveTime > 7 * 24 * 60 * 60 * 1000;

    let status = 'active';
    if (user.isBanned) status = 'banned';
    else if (liveInfo?.clientType === 'desktop') status = 'active_desktop';
    else if (liveInfo?.clientType === 'web') status = 'active_web';
    else if (isIdle) status = 'idle';

    return {
      ...sanitizeAdminUser(user),
      sessionsCount: userSessions.length,
      questionsCount: totalQuestions,
      totalDuration,
      status,
      isLive: Boolean(liveInfo),
      connectedDevices: ['web'],
    };
  });

  if (search) {
    filtered = filtered.filter(
      (u) =>
        u.email.toLowerCase().includes(search) ||
        (u.name && u.name.toLowerCase().includes(search)) ||
        (u.role && u.role.toLowerCase().includes(search)) ||
        u.id.toLowerCase().includes(search)
    );
  }

  if (planFilter !== 'all') {
    filtered = filtered.filter((u) => u.plan.toLowerCase().includes(planFilter));
  }

  if (statusFilter !== 'all') {
    filtered = filtered.filter((u) => u.status === statusFilter);
  }

  if (sortBy === 'sessions') {
    filtered.sort((a, b) => (sortOrder === 'asc' ? a.sessionsCount - b.sessionsCount : b.sessionsCount - a.sessionsCount));
  } else if (sortBy === 'questions') {
    filtered.sort((a, b) => (sortOrder === 'asc' ? a.questionsCount - b.questionsCount : b.questionsCount - a.questionsCount));
  } else if (sortBy === 'duration') {
    filtered.sort((a, b) => (sortOrder === 'asc' ? a.totalDuration - b.totalDuration : b.totalDuration - a.totalDuration));
  } else {
    filtered.sort((a, b) => {
      const da = new Date(a.createdAt || 0).getTime();
      const db = new Date(b.createdAt || 0).getTime();
      return sortOrder === 'asc' ? da - db : db - da;
    });
  }

  if (rawArray) {
    return NextResponse.json(filtered, { headers: NO_STORE_HEADERS });
  }

  const total = filtered.length;
  const paginated = filtered.slice((page - 1) * limit, page * limit);

  return NextResponse.json(
    {
      users: paginated,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => ({}));
    const { email, name, plan = 'free', role } = body;

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (!VALID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Invalid plan. Allowed values: free, pro, lifetime, emergency' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { createUser, getUserByEmail, isValidAppRole, updateUserRole } = await import('@/lib/serverDb');
    const existing = await getUserByEmail(email);
    if (existing) {
      return NextResponse.json({ error: 'User with this email already exists' }, { status: 409, headers: NO_STORE_HEADERS });
    }

    const createdUser = await createUser(email, name, plan);
    const user =
      isValidAppRole(role) && role !== 'user'
        ? (await updateUserRole(createdUser.id, role)) || createdUser
        : createdUser;
    if (user.role !== 'user') {
      const { logger } = await import('@/lib/logger');
      logger.child({ component: 'admin-rbac' }).info('User created with elevated RBAC role', {
        userId: user.id,
        email: user.email,
        role: user.role,
      });
    }
    return NextResponse.json(
      { success: true, user: sanitizeAdminUser(user) },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as { message?: string })?.message || 'Failed to create user' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const { userId, plan, resetTrial, isBanned } = await req.json();
    if (!userId || typeof userId !== 'string') {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (plan !== undefined && !VALID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Invalid plan. Allowed values: free, pro, lifetime, emergency' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { updateUser, updateUserPlan, banUser, resetUserSessions } = await import('@/lib/serverDb');
    if (plan) {
      await updateUserPlan(userId, plan);
    }
    if (isBanned !== undefined) {
      await banUser(userId, Boolean(isBanned));
    }
    if (resetTrial) {
      await updateUser(userId, { trialQuestionsUsed: 0 });
      await resetUserSessions(userId);
    }

    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as { message?: string })?.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
