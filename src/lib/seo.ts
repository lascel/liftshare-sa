import type { Metadata } from 'next';

const DEFAULT_APP_URL = 'https://www.liftshare-sa.co.za';

/**
 * Resolve the canonical public base URL for metadata, sitemaps, and robots.txt.
 */
export function getAppUrl(): string {
  return (process.env.APP_URL?.trim() || DEFAULT_APP_URL).replace(/\/+$/, '');
}

interface PageMetadataOptions {
  title: string;
  description: string;
  path: string;
  ogType?: 'website' | 'article';
  noIndex?: boolean;
}

/**
 * Build consistent Next.js page metadata with an explicit self-referencing canonical URL.
 */
export function buildPageMetadata({
  title,
  description,
  path,
  ogType = 'website',
  noIndex = false,
}: PageMetadataOptions): Metadata {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const canonicalUrl =
    normalizedPath === '/' ? `${getAppUrl()}/` : `${getAppUrl()}${normalizedPath}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    ...(noIndex
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'LiftShare SA',
      locale: 'en_ZA',
      type: ogType,
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}
