import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, listUserSessions, revokeUserSession, revokeAllOtherUserSessions } from '@/lib/serverDb';
import { checkRateLimit, getClientIp, validateOrigin } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

function parseUserAgent(ua: string | null): { os: string; browser: string } {
  if (!ua || !ua.trim()) return { os: 'Unknown', browser: 'Unknown' };
  let os = 'Unknown';
  if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Unknown';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return { os, browser };
}

function getHonestDeviceLabel(deviceType: string): string {
  if (deviceType === 'desktop') return 'Ghostboard Desktop';
  if (deviceType === 'phone' || deviceType === 'companion') return 'Mobile Companion';
  return 'Web Session';
}

export async function GET(req: NextRequest) {
  try {
    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const currentUa = req.headers.get('user-agent') || '';
    const { os: currentOs, browser: currentBrowser } = parseUserAgent(currentUa);
    const rawIp = getClientIp(req);
    const trimmedIp = rawIp ? rawIp.trim() : '';
    const normalizedIp = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmedIp)
      ? trimmedIp.slice(0, trimmedIp.lastIndexOf(':'))
      : trimmedIp;
    const currentIp = normalizedIp && normalizedIp.toLowerCase() !== 'unknown' ? normalizedIp : 'Unknown';

    const country = req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '';
    const rawCity = req.headers.get('x-vercel-ip-city') || '';
    let decodedCity = '';
    if (rawCity) {
      try {
        decodedCity = decodeURIComponent(rawCity);
      } catch {
        decodedCity = rawCity;
      }
    }
    const currentLocation =
      decodedCity && country ? `${decodedCity}, ${country}` : country || 'Unknown';

    const rawSessions = await listUserSessions(user.id, token || undefined);

    const sessions = rawSessions.map((s) => {
      if (s.isCurrent) {
        const clientName =
          currentBrowser !== 'Unknown' && currentOs !== 'Unknown'
            ? `${currentBrowser} on ${currentOs}`
            : currentBrowser !== 'Unknown'
              ? currentBrowser
              : getHonestDeviceLabel(s.deviceType);

        return {
          ...s,
          clientName,
          os: currentOs,
          ip: currentIp,
          location: currentLocation,
        };
      }

      // Non-current sessions only have stored deviceType/timestamps in DB — never fabricate IP/OS/city
      return {
        ...s,
        clientName: getHonestDeviceLabel(s.deviceType),
        os: 'Unknown',
        ip: 'Unknown',
        location: 'Unknown',
      };
    });

    return NextResponse.json({ success: true, sessions }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as { message?: string })?.message || 'Server error' }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const rateLimit = await checkRateLimit(req, 20, 60000, 'session_revoke');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { action, sessionId } = body;

    if (action === 'REVOKE') {
      if (typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 64) {
        return NextResponse.json({ error: 'Valid sessionId is required' }, { status: 400, headers: NO_STORE_HEADERS });
      }
      const revoked = await revokeUserSession(user.id, sessionId.trim());
      if (!revoked) {
        return NextResponse.json({ error: 'Session not found' }, { status: 404, headers: NO_STORE_HEADERS });
      }
      return NextResponse.json({ success: true, message: 'Session revoked' }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'REVOKE_ALL_OTHERS') {
      if (!token) {
        return NextResponse.json({ error: 'Cannot revoke others without current token' }, { status: 400, headers: NO_STORE_HEADERS });
      }
      const count = await revokeAllOtherUserSessions(user.id, token);
      return NextResponse.json(
        { success: true, message: `${count} other sessions terminated`, revokedCount: count },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400, headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as { message?: string })?.message || 'Server error' }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
