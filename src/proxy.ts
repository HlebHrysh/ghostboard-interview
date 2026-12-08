import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/adminGuard';
import { isProdSimulatorAllowed } from '@/lib/envGuard';

const MAX_API_PAYLOAD_BYTES = 1 * 1024 * 1024; // 1MB
const MAX_UPLOAD_PAYLOAD_BYTES = 15 * 1024 * 1024; // 15MB for resume/screenshot uploads
const SESSION_TOKEN_FORMAT_REGEX = /^[a-zA-Z0-9._-]{8,256}$/;

function generateRequestNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function hasValidSessionTokenFormat(token?: string | null): boolean {
  if (!token) return false;
  return SESSION_TOKEN_FORMAT_REGEX.test(token.trim());
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // P1-6: Enforce body size limits and HTTP smuggling protection on mutating /api/* routes
  // Allows Transfer-Encoding: chunked only on webhook routes (Stripe/Monobank/LemonSqueezy)
  // while rejecting conflicting TE+CL headers (400), chunked non-webhook without CL (411),
  // and oversized bodies (413).
  if (pathname.startsWith('/api/')) {
    const method = req.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const transferEncoding = req.headers.get('transfer-encoding');
      const contentLength = req.headers.get('content-length');
      const isLargeUploadRoute =
        pathname.startsWith('/api/resume') ||
        pathname.startsWith('/api/ai/parse-resume') ||
        pathname.startsWith('/api/ai/screenshot');
      const isWebhookRoute =
        pathname.startsWith('/api/billing/webhook') ||
        pathname.startsWith('/api/stripe/webhook') ||
        pathname.startsWith('/api/billing/monobank') ||
        pathname.startsWith('/api/billing/lemonsqueezy');
      const maxLimit = isLargeUploadRoute ? MAX_UPLOAD_PAYLOAD_BYTES : MAX_API_PAYLOAD_BYTES;

      if (transferEncoding && transferEncoding.toLowerCase().includes('chunked') && contentLength !== null) {
        return NextResponse.json(
          { error: 'Bad Request: conflicting Transfer-Encoding and Content-Length headers' },
          { status: 400 }
        );
      }

      if (transferEncoding && transferEncoding.toLowerCase().includes('chunked') && contentLength === null && !isWebhookRoute) {
        return NextResponse.json(
          { error: 'Length Required: Content-Length header is required' },
          { status: 411 }
        );
      }

      if (contentLength !== null) {
        const trimmedLength = contentLength.trim();
        if (!/^\d+$/.test(trimmedLength)) {
          return NextResponse.json(
            { error: 'Bad Request: invalid Content-Length header' },
            { status: 400 }
          );
        }
        const parsedLength = Number(trimmedLength);
        if (!Number.isSafeInteger(parsedLength) || parsedLength > maxLimit) {
          return NextResponse.json(
            { error: 'Payload Too Large: request body exceeds allowed limit' },
            { status: 413 }
          );
        }
      } else if (req.body) {
        try {
          const reader = req.clone().body?.getReader();
          if (reader) {
            let totalBytes = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              totalBytes += value?.byteLength ?? 0;
              if (totalBytes > maxLimit) {
                await reader.cancel().catch(() => {});
                return NextResponse.json(
                  { error: 'Payload Too Large: request body exceeds allowed limit' },
                  { status: 413 }
                );
              }
            }
          }
        } catch {
          // If stream cloning is unsupported in a synthetic request, defer body parsing to route handler
        }
      }
    }
  }

  // Block test/simulator/QA routes in production unless explicitly allowed
  if ((pathname === '/checkout/simulator' || pathname.startsWith('/checkout/simulator/')) && !isProdSimulatorAllowed()) {
    const pricingUrl = new URL('/pricing', req.url);
    pricingUrl.searchParams.set('error', 'simulator_disabled');
    return NextResponse.redirect(pricingUrl);
  }

  if (
    (pathname === '/sandbox' || pathname.startsWith('/sandbox/')) &&
    process.env.NODE_ENV === 'production' &&
    !isProdSimulatorAllowed()
  ) {
    return NextResponse.redirect(new URL('/', req.url));
  }

  if (
    (pathname === '/api/qa' || pathname.startsWith('/api/qa/')) &&
    process.env.NODE_ENV === 'production' &&
    !isProdSimulatorAllowed()
  ) {
    return NextResponse.json(
      { error: 'QA Sandbox is disabled in production', code: 'QA_DISABLED' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (
    (pathname === '/api/billing/sandbox' || pathname.startsWith('/api/billing/sandbox/')) &&
    process.env.NODE_ENV === 'production'
  ) {
    return NextResponse.json(
      { error: 'Sandbox gateway is disabled in production' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Require session token format on /api/dev/* (route handlers also enforce full DB RBAC role check)
  if (pathname === '/api/dev' || pathname.startsWith('/api/dev/')) {
    const cookieToken = req.cookies.get('ghostboard_session')?.value;
    const authHeader = req.headers.get('authorization');
    const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch?.[1];
    if (!hasValidSessionTokenFormat(cookieToken) && !hasValidSessionTokenFormat(bearerToken)) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }
  }

  // Protect /interview, /profile, /cabinet, /developer, /sandbox, /mock-interview, /settings, and /dashboard UI — require active ghostboard_session
  if (
    pathname === '/interview' ||
    pathname.startsWith('/interview/') ||
    pathname === '/profile' ||
    pathname.startsWith('/profile/') ||
    pathname === '/cabinet' ||
    pathname.startsWith('/cabinet/') ||
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    pathname === '/developer' ||
    pathname.startsWith('/developer/') ||
    pathname === '/mock-interview' ||
    pathname.startsWith('/mock-interview/') ||
    pathname === '/settings' ||
    pathname.startsWith('/settings/') ||
    pathname === '/sandbox' ||
    pathname.startsWith('/sandbox/')
  ) {
    const sessionCookie = req.cookies.get('ghostboard_session')?.value;
    if (!hasValidSessionTokenFormat(sessionCookie)) {
      const loginUrl = new URL('/auth/login', req.url);
      loginUrl.searchParams.set('from', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Protect /admin UI and /api/admin routes, except auth endpoints
  if (
    (pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      pathname === '/api/admin' ||
      pathname.startsWith('/api/admin/')) &&
    pathname !== '/admin/login' &&
    pathname !== '/api/admin/auth'
  ) {
    const adminCookie = req.cookies.get('ghostboard_admin_session')?.value;
    const isValid = adminCookie ? await verifyAdminToken(adminCookie) : false;

    if (!isValid) {
      // If it's an API request, return 401 JSON
      if (pathname.startsWith('/api/')) {
        return NextResponse.json(
          { error: 'Unauthorized Admin API Access' },
          { status: 401, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      // If it's a page request, redirect to login
      const loginUrl = new URL('/admin/login', req.url);
      loginUrl.searchParams.set('from', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', generateRequestNonce());
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    '/admin',
    '/admin/:path*',
    '/api/:path*',
    '/interview',
    '/interview/:path*',
    '/profile',
    '/profile/:path*',
    '/cabinet',
    '/cabinet/:path*',
    '/dashboard',
    '/dashboard/:path*',
    '/mock-interview',
    '/mock-interview/:path*',
    '/settings',
    '/settings/:path*',
    '/developer',
    '/developer/:path*',
    '/sandbox',
    '/sandbox/:path*',
    '/checkout/simulator',
    '/checkout/simulator/:path*',
  ],
};
