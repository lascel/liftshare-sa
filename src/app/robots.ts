import type { MetadataRoute } from 'next';

function getAppUrl(): string {
  return (process.env.APP_URL?.trim() || 'https://www.liftshare-sa.co.za').replace(
    /\/+$/,
    ''
  );
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/post', '/profile', '/billing', '/terms', '/privacy', '/trips/'],
        disallow: ['/admin', '/admin/', '/api/', '/messages', '/messages/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
