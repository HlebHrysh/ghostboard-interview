import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import {
  getDesktopFleetStatsAsync,
  listDesktopNodesAsync,
  removeDesktopNodeAsync,
  getDesktopNodeAsync,
} from '@/lib/desktopFleetStore';
import { validateOrigin } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'adminDesktop' });
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const [stats, nodes] = await Promise.all([
    getDesktopFleetStatsAsync(),
    listDesktopNodesAsync(),
  ]);

  return NextResponse.json(
    {
      stats,
      nodes,
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function POST(req: NextRequest) {
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => ({}));
    const { action, nodeId } = body;

    if (!nodeId || typeof nodeId !== 'string') {
      return NextResponse.json({ error: 'Missing nodeId', code: 'INVALID_NODE_ID' }, { status: 400 });
    }

    if (action === 'REVOKE' || action === 'DISCONNECT') {
      const removed = await removeDesktopNodeAsync(nodeId);
      return NextResponse.json({ success: true, removed, message: `Node ${nodeId} revoked` });
    }

    if (action === 'PING') {
      const node = await getDesktopNodeAsync(nodeId);
      if (!node) {
        return NextResponse.json({ error: 'Node not found', code: 'NODE_NOT_FOUND' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        nodeId,
        status: Date.now() - node.lastSeen < 45000 ? 'online' : 'offline',
        lastSeenAgoSec: Math.round((Date.now() - node.lastSeen) / 1000),
      });
    }

    return NextResponse.json({ error: 'Unsupported action', code: 'INVALID_ACTION' }, { status: 400 });
  } catch (err: unknown) {
    log.error('Admin desktop action failed', undefined, err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
