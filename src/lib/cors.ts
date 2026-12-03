import { NextRequest, NextResponse } from 'next/server';
import { isTrustedDesktopOrExtensionOrigin, validateOrigin } from './rateLimit';

export const DESKTOP_ALLOWED_HEADERS = 'Authorization, Content-Type, x-ghostboard-client';

export { isTrustedDesktopOrExtensionOrigin };

/**
 * Builds strict CORS response headers for Desktop (Tauri) and Extension origins.
 * Never emits wildcard `*`; sets `Access-Control-Allow-Origin` only when `validateOrigin(req)` passes.
 */
export function getCorsHeaders(
  req?: NextRequest,
  methods = 'GET, POST, OPTIONS',
  allowedHeaders = DESKTOP_ALLOWED_HEADERS
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowedHeaders,
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (req) {
    const origin = req.headers.get('origin');
    if (origin && validateOrigin(req)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Credentials'] = 'true';
    }
  }

  return headers;
}

/**
 * Handles CORS preflight `OPTIONS` requests for Desktop-facing API routes.
 */
export function corsPreflight(
  req: NextRequest,
  methods = 'GET, POST, OPTIONS',
  allowedHeaders = DESKTOP_ALLOWED_HEADERS
): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(req, methods, allowedHeaders),
  });
}

/**
 * Attaches CORS headers onto an existing Response/NextResponse while preserving
 * existing headers (`Set-Cookie`, `Cache-Control`, `Retry-After`, etc.).
 */
export function withCors<T extends Response>(
  req: NextRequest | undefined,
  res: T,
  methods = 'GET, POST, OPTIONS',
  allowedHeaders = DESKTOP_ALLOWED_HEADERS
): T {
  const corsHeaders = getCorsHeaders(req, methods, allowedHeaders);
  for (const [key, value] of Object.entries(corsHeaders)) {
    if (key.toLowerCase() === 'vary') {
      const existingVary = res.headers.get('Vary');
      if (!existingVary) {
        res.headers.set('Vary', value);
      } else if (
        !existingVary
          .split(',')
          .map((v) => v.trim().toLowerCase())
          .includes(value.toLowerCase())
      ) {
        res.headers.set('Vary', `${existingVary}, ${value}`);
      }
      continue;
    }
    res.headers.set(key, value);
  }
  return res;
}
