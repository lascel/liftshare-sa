import type { MetadataRoute } from 'next';
import { listTrips } from '@/lib/db';
import { getAppUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAppUrl();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/post`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/profile`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/billing`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ];

  try {
    const trips = await listTrips({ onlyAvailable: false });
    const tripEntries: MetadataRoute.Sitemap = trips.map((trip) => ({
      url: `${baseUrl}/trips/${trip.id}`,
      lastModified: trip.createdAt ? new Date(trip.createdAt) : now,
      changeFrequency: 'daily',
      priority: 0.75,
    }));
    return [...staticEntries, ...tripEntries];
  } catch {
    return staticEntries;
  }
}
