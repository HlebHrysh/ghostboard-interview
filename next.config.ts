import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== 'production';
const extraDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  allowedDevOrigins: ['localhost', '127.0.0.1', ...extraDevOrigins],
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  experimental: {
    proxyClientMaxBodySize: '16mb',
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      'three',
      'sonner',
      'zod',
      'qrcode',
    ],
  },
  async headers() {
    const scriptSrcDirectives = [
      "'self'",
      "'unsafe-inline'",
      ...(isDev ? ["'unsafe-eval'"] : []),
      "https://js.stripe.com",
    ].join(' ');

    const connectSrcDirectives = [
      "'self'",
      ...(isDev
        ? ['ws://localhost:*', 'ws://127.0.0.1:*', 'wss://localhost:*', 'wss://127.0.0.1:*']
        : []),
      'https://api.stripe.com',
      'https://api.lemonsqueezy.com',
      'https://api.monobank.ua',
      'https://generativelanguage.googleapis.com',
      'https://api.deepgram.com',
      'wss://api.deepgram.com',
      'https://accounts.google.com',
    ].join(' ');

    const headersList: Array<{ key: string; value: string }> = [
      // Prevent MIME sniffing
      {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
      },
      // Prevent clickjacking — only allow same-origin iframes
      {
        key: 'X-Frame-Options',
        value: 'SAMEORIGIN',
      },
      // Referrer policy — send origin only for cross-origin requests
      {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
      },
      // Cross-origin opener / resource isolation (API allows desktop/extension cross-origin override below)
      {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      },
      {
        key: 'Cross-Origin-Resource-Policy',
        value: 'same-origin',
      },
      // Restrict permissions: allow mic + display-capture only from self
      {
        key: 'Permissions-Policy',
        value: 'microphone=(self), display-capture=(self), camera=(), geolocation=(), payment=(self "https://js.stripe.com" "https://app.lemonsqueezy.com")',
      },
      // Block DNS prefetching to prevent data leakage
      {
        key: 'X-DNS-Prefetch-Control',
        value: 'off',
      },
      // Prevent Flash/PDF cross-domain access
      {
        key: 'X-Permitted-Cross-Domain-Policies',
        value: 'none',
      },
      // Content Security Policy
      // Allows: self, Stripe/LemonSqueezy, Gemini/Google APIs, Deepgram, Google Fonts
      // Includes 'unsafe-eval' only in development for React 19 debugging & hot reload
      {
        key: 'Content-Security-Policy',
        value: [
          "default-src 'self'",
          // Scripts: self + Stripe.js + (unsafe-eval in dev mode)
          `script-src ${scriptSrcDirectives}`,
          // Styles: self + inline (required for Next.js / Tailwind) + Google Fonts
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          // Fonts: self + Google Fonts CDN
          "font-src 'self' https://fonts.gstatic.com data:",
          // Images: self + data URIs (screenshots) + blob (audio visualization) + remote OAuth avatars
          "img-src 'self' data: blob: https://*.googleusercontent.com https://avatars.githubusercontent.com",
          // Media: self + blob (audio/video streams)
          "media-src 'self' blob:",
          // Workers: self + blob (AudioWorklet for Deepgram)
          "worker-src 'self' blob:",
          // Connections: self + WebSockets (HMR dev only / Deepgram) + APIs
          `connect-src ${connectSrcDirectives}`,
          // Frames: Stripe & LemonSqueezy checkout overlays
          "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://app.lemonsqueezy.com",
          // Ancestors: restrict clickjacking in CSP level 2/3 browsers
          "frame-ancestors 'self'",
          // Objects: block all plugin-based content
          "object-src 'none'",
          // Base URI restriction
          "base-uri 'self'",
          // Form submissions only to self
          "form-action 'self'",
          ...(!isDev ? ['upgrade-insecure-requests'] : []),
        ].join('; '),
      },
    ];

    // Force HTTPS only in production (avoid breaking local HTTP / LAN dev)
    if (!isDev) {
      headersList.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains; preload',
      });
    }

    const immutableStaticAssetSources = [
      '/icons/:path*',
      '/videos/:path*',
      '/manifest.json',
      '/favicon.svg',
      '/favicon.ico',
      '/favicon-16x16.png',
      '/favicon-32x32.png',
      '/apple-touch-icon.png',
      '/icon.svg',
      '/icon-192.png',
      '/icon-512.png',
      '/icon-maskable-192.png',
      '/icon-maskable-512.png',
      '/ghost-transparent.png',
      '/hero-ghost.jpg',
      '/hero-ghost.png',
      '/hero-ghost-obsidian-holo.jpg',
      '/hero-ghost-stealth-monolith.jpg',
      '/hud_minimal_banner.png',
      '/hud_minimal_retina.png',
      '/hud_minimal_widescreen.png',
    ];

    const immutableAssetHeaders = [
      {
        key: 'Cache-Control',
        value: 'public, max-age=31536000, immutable',
      },
    ];

    return [
      {
        source: '/(.*)',
        headers: headersList,
      },
      ...immutableStaticAssetSources.map((source) => ({
        source,
        headers: immutableAssetHeaders,
      })),
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
    ];
  },
};

export default nextConfig;

