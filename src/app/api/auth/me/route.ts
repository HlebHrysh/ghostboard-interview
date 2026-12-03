import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/serverDb';
import { corsPreflight, withCors } from '@/lib/cors';

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req, 'GET, OPTIONS');
}

export async function GET(req: NextRequest) {
  try {
    let sessionToken = req.cookies.get('ghostboard_session')?.value;
    
    // Support Desktop App token via Authorization header
    const authHeader = req.headers.get('Authorization');
    if (!sessionToken && authHeader?.startsWith('Bearer ')) {
      sessionToken = authHeader.substring(7);
    }

    if (!sessionToken) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false },
          { headers: { 'Cache-Control': 'private, no-store' } }
        ),
        'GET, OPTIONS'
      );
    }

    const user = await getSessionUser(sessionToken);
    if (!user) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false },
          { headers: { 'Cache-Control': 'private, no-store' } }
        ),
        'GET, OPTIONS'
      );
    }

    if (user.isBanned) {
      return withCors(
        req,
        NextResponse.json(
          { authenticated: false, code: 'ACCOUNT_SUSPENDED' },
          { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
        ),
        'GET, OPTIONS'
      );
    }

    return withCors(
      req,
      NextResponse.json(
        {
          authenticated: true,
          user: {
            id: user.id,
            email: user.email,
            name: user.name ?? null,
            plan: user.plan,
            role: user.role ?? null,
          },
        },
        { headers: { 'Cache-Control': 'private, no-store' } }
      ),
      'GET, OPTIONS'
    );
  } catch (err) {
    console.error('[/api/auth/me] Error:', err);
    return withCors(req, NextResponse.json({ authenticated: false }), 'GET, OPTIONS');
  }
}
