import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://ghostboard.ai').replace(/\/$/, '');

  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/pricing', '/download', '/guide', '/privacy', '/terms'],
      disallow: [
        '/api/',
        '/admin/',
        '/auth/',
        '/checkout/',
        '/companion/',
        '/interview',
        '/mock-interview',
        '/profile',
        '/settings',
        '/sandbox',
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
