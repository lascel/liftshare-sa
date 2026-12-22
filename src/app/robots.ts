import type { MetadataRoute } from 'next';
import { getAppUrl } from '@/lib/seo';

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
