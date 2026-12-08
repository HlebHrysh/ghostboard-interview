import { NextRequest, NextResponse } from 'next/server';
import { isSafeDesktopRedirectUri } from '@/lib/redirectSafety';
import { issueOneTimeCode } from '@/lib/oneTimeCodeStore';
import { getAppBaseUrl, validateOAuthState, clearOAuthCookie, sanitizeRelativeRedirectPath } from '@/lib/oauth';
import { getUserByEmail, createUser, updateUser, createSession } from '@/lib/serverDb';
import { checkRateLimit } from '@/lib/rateLimit';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'googleOAuthCallback' });
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const rateLimit = await checkRateLimit(req, 20, 60_000, 'oauth_callback');
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many OAuth callback attempts' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  const baseUrl = getAppBaseUrl(req);
  const { searchParams } = new URL(req.url);

  const error = searchParams.get('error');
  if (error) {
    const redirectUrl = new URL('/auth/login', baseUrl);
    redirectUrl.searchParams.set('error', 'access_denied');
    redirectUrl.searchParams.set('provider', 'Google');
    return NextResponse.redirect(redirectUrl);
  }

  const code = searchParams.get('code');
  const state = searchParams.get('state');

  // Validate state bound strictly to Google provider
  const { valid, payload } = validateOAuthState(req, state, 'google');
  if (!valid || !code || !payload) {
    const redirectUrl = new URL('/auth/login', baseUrl);
    redirectUrl.searchParams.set('error', 'invalid_state');
    redirectUrl.searchParams.set('provider', 'Google');
    return NextResponse.redirect(redirectUrl);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = `${baseUrl}/api/auth/oauth/google/callback`;

  if (!clientId || !clientSecret) {
    const redirectUrl = new URL('/auth/login', baseUrl);
    redirectUrl.searchParams.set('error', 'missing_credentials');
    redirectUrl.searchParams.set('provider', 'Google');
    return NextResponse.redirect(redirectUrl);
  }

  try {
    // 1. Exchange authorization code for access token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      log.error('Google OAuth token exchange failed', { status: tokenRes.status, detail: errText.slice(0, 200) });
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'token_exchange_failed');
      redirectUrl.searchParams.set('provider', 'Google');
      return NextResponse.redirect(redirectUrl);
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData.access_token;

    // 2. Fetch User Profile from Google userinfo API
    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });

    if (!userRes.ok) {
      const errBody = await userRes.text();
      log.error('Google OAuth userinfo fetch failed', { status: userRes.status, detail: errBody.slice(0, 200) });
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'profile_fetch_failed');
      redirectUrl.searchParams.set('provider', 'Google');
      return NextResponse.redirect(redirectUrl);
    }

    const profile = await userRes.json();
    const email = profile.email?.trim().toLowerCase();
    const name = profile.name || profile.given_name || email?.split('@')[0] || 'Google Candidate';

    if (!email || !email.includes('@')) {
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'no_email');
      redirectUrl.searchParams.set('provider', 'Google');
      return NextResponse.redirect(redirectUrl);
    }

    if (profile.email_verified !== true) {
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'email_not_verified');
      redirectUrl.searchParams.set('provider', 'Google');
      const res = NextResponse.redirect(redirectUrl);
      clearOAuthCookie(res);
      return res;
    }

    // 3. Pre-ATO guard & user lookup/provisioning
    const assignedRole = payload.role || 'Full-Stack Software Engineer';
    let user = await getUserByEmail(email);

    if (user && user.passwordHash && !user.emailVerified) {
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'account_exists_password');
      redirectUrl.searchParams.set('provider', 'Google');
      const res = NextResponse.redirect(redirectUrl);
      clearOAuthCookie(res);
      return res;
    }

    if (!user) {
      user = await createUser(email, name, 'free', assignedRole, { emailVerified: true });
    } else if (!user.emailVerified && !user.passwordHash) {
      user = (await updateUser(user.id, { emailVerified: true })) ?? user;
    }

    if (user.isBanned) {
      const redirectUrl = new URL('/auth/login', baseUrl);
      redirectUrl.searchParams.set('error', 'account_suspended');
      redirectUrl.searchParams.set('provider', 'Google');
      const res = NextResponse.redirect(redirectUrl);
      clearOAuthCookie(res);
      return res;
    }

    // 4. Create persistent session
    const isDesktop = payload.client === 'desktop';
    const session = await createSession(user.id, isDesktop ? 'desktop' : 'web');

    // 4.1 Explicit consent flow for desktop handshake (never auto-bind in GET OAuth callback)
    if (payload.handshake) {
      const consentUrl = new URL('/auth/login', baseUrl);
      consentUrl.searchParams.set('handshake', payload.handshake);
      consentUrl.searchParams.set('client', 'desktop');
      consentUrl.searchParams.set('from', sanitizeRelativeRedirectPath(payload.destination, '/interview'));

      const response = NextResponse.redirect(consentUrl);
      response.cookies.set('ghostboard_session', session.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60,
        path: '/',
      });
      clearOAuthCookie(response);
      return response;
    }

    // 5. Successful redirect (Desktop loopback or Web destination)
    if (isDesktop && payload.redirectUri) {
      try {
        // Strict allow-list (loopback with port or ghostboard:// / copilot://) and a
        // single-use exchange code instead of the raw session token in the URL.
        if (isSafeDesktopRedirectUri(payload.redirectUri)) {
          const u = new URL(payload.redirectUri);
          const { code } = await issueOneTimeCode('desktop_auth', { token: session.token });
          u.searchParams.set('code', code);
          if (payload.desktopState) {
            u.searchParams.set('state', payload.desktopState);
          }
          const response = NextResponse.redirect(u.toString());
          response.cookies.set('ghostboard_session', session.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60, // 30 days
            path: '/',
          });
          clearOAuthCookie(response);
          return response;
        }
      } catch {
        log.warn('Invalid desktop redirectUri in Google OAuth callback', { redirectUri: payload.redirectUri });
      }
    }

    const destination = sanitizeRelativeRedirectPath(payload.destination, '/interview');
    const destinationUrl = new URL(destination, baseUrl);

    const response = NextResponse.redirect(destinationUrl);

    // Set Ghostboard session cookie
    response.cookies.set('ghostboard_session', session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    });

    clearOAuthCookie(response);
    return response;
  } catch (err: unknown) {
    log.error('Google OAuth callback exception', undefined, err);
    const redirectUrl = new URL('/auth/login', baseUrl);
    redirectUrl.searchParams.set('error', 'server_error');
    redirectUrl.searchParams.set('provider', 'Google');
    return NextResponse.redirect(redirectUrl);
  }
}
