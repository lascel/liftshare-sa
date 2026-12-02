import { setTripFacebookPostResult } from './db';
import { formatTripDate } from './towns';
import type { TripWithDriver } from './types';

export interface FacebookConfig {
  pageId: string;
  pageAccessToken: string;
  graphVersion: string;
  pageUrl: string;
  appUrl: string;
  enabled: boolean;
}

export interface FacebookPublishResult {
  ok: boolean;
  skipped?: boolean;
  dryRun?: boolean;
  postId?: string;
  preview: string;
  link: string;
  reason?: string;
  error?: string;
}

export interface FacebookConnectionCheck {
  configured: boolean;
  ok: boolean;
  canPublish?: boolean;
  pageId?: string;
  pageName?: string;
  pageUrl?: string;
  missingPermissions?: string[];
  error?: string;
}

interface ResolvedPageSession {
  rawToken: string;
  configuredPageId: string;
  pageId: string;
  pageToken: string;
  pageName?: string;
  pageUrl?: string;
}

let cachedSession: ResolvedPageSession | null = null;

export function getFacebookConfig(): FacebookConfig {
  const pageId = process.env.FACEBOOK_PAGE_ID?.trim() || '';
  const pageAccessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() || '';
  const graphVersion = process.env.FACEBOOK_GRAPH_VERSION?.trim() || 'v21.0';
  const pageUrl = process.env.FACEBOOK_PAGE_URL?.trim() || '';
  const appUrl = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );

  return {
    pageId,
    pageAccessToken,
    graphVersion,
    pageUrl,
    appUrl,
    enabled: Boolean(pageId && pageAccessToken),
  };
}

/**
 * Resolves either a System User token or direct Page Access Token into
 * the concrete numeric Page ID and Page-scoped access token.
 * Never logs or exposes access_token values.
 */
async function resolvePageSession(
  cfg: FacebookConfig
): Promise<{ session?: ResolvedPageSession; error?: string }> {
  if (!cfg.enabled) {
    return {
      error: 'FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN are not configured.',
    };
  }

  if (
    cachedSession &&
    cachedSession.rawToken === cfg.pageAccessToken &&
    cachedSession.configuredPageId === cfg.pageId
  ) {
    return { session: cachedSession };
  }

  let directError = '';
  try {
    // Works cleanly for BOTH direct Page Access Tokens and User tokens on public/owned pages
    const directRes = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.pageId)}?fields=id,name,link`,
      {
        headers: {
          Authorization: `Bearer ${cfg.pageAccessToken}`,
        },
        cache: 'no-store',
      }
    );
    const directJson = (await directRes.json()) as {
      id?: string;
      name?: string;
      link?: string;
      error?: { message?: string };
    };

    if (directRes.ok && directJson.id) {
      // If using a User/System User token, try resolving a page-scoped access_token via /me/accounts (if available)
      let pageToken = cfg.pageAccessToken;
      try {
        const acctsRes = await fetch(
          `https://graph.facebook.com/${cfg.graphVersion}/me/accounts?fields=id,access_token`,
          {
            headers: {
              Authorization: `Bearer ${cfg.pageAccessToken}`,
            },
            cache: 'no-store',
          }
        );
        if (acctsRes.ok) {
          const acctsJson = (await acctsRes.json()) as {
            data?: Array<{ id?: string; access_token?: string }>;
          };
          const matched = (acctsJson.data ?? []).find((p) => p.id === directJson.id);
          if (matched?.access_token) {
            pageToken = matched.access_token;
          }
        }
      } catch {
        // Direct Page tokens do not expose /me/accounts; keep cfg.pageAccessToken
      }

      const resolved: ResolvedPageSession = {
        rawToken: cfg.pageAccessToken,
        configuredPageId: cfg.pageId,
        pageId: directJson.id,
        pageToken,
        pageName: directJson.name,
        pageUrl: directJson.link || cfg.pageUrl || undefined,
      };
      cachedSession = resolved;
      return { session: resolved };
    }
    directError = directJson.error?.message || `Meta Graph HTTP ${directRes.status}`;
  } catch (err) {
    directError = err instanceof Error ? err.message : 'Meta Graph lookup failed';
  }

  try {
    const accountsRes = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/me/accounts?fields=id,name,access_token,link`,
      {
        headers: {
          Authorization: `Bearer ${cfg.pageAccessToken}`,
        },
        cache: 'no-store',
      }
    );
    const accountsJson = (await accountsRes.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        access_token?: string;
        link?: string;
      }>;
      error?: { message?: string };
    };

    const pages = Array.isArray(accountsJson.data) ? accountsJson.data : [];
    const matched =
      pages.find((p) => p.id === cfg.pageId) ||
      (pages.length === 1 ? pages[0] : undefined);

    if (accountsRes.ok && matched?.id) {
      const resolved: ResolvedPageSession = {
        rawToken: cfg.pageAccessToken,
        configuredPageId: cfg.pageId,
        pageId: matched.id,
        pageToken: matched.access_token || cfg.pageAccessToken,
        pageName: matched.name,
        pageUrl: matched.link || cfg.pageUrl || undefined,
      };
      cachedSession = resolved;
      return { session: resolved };
    }

    const fallbackErr = accountsJson.error?.message || directError || 'Unable to verify Facebook Page token';
    return { error: fallbackErr };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : directError || 'Facebook connection error',
    };
  }
}

export async function verifyFacebookConnection(): Promise<FacebookConnectionCheck> {
  const cfg = getFacebookConfig();
  if (!cfg.enabled) {
    return { configured: false, ok: false };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return {
      configured: true,
      ok: false,
      pageId: cfg.pageId,
      pageUrl: cfg.pageUrl || undefined,
      error: resolved.error,
    };
  }

  let canPublish: boolean | undefined = undefined;
  const missingPermissions: string[] = [];
  try {
    const permsRes = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/me/permissions`,
      {
        headers: {
          Authorization: `Bearer ${resolved.session.pageToken}`,
        },
        cache: 'no-store',
      }
    );
    if (permsRes.ok) {
      const permsJson = (await permsRes.json()) as {
        data?: Array<{ permission?: string; status?: string }>;
      };
      const granted = new Set(
        (permsJson.data ?? [])
          .filter((p) => p.status === 'granted' && p.permission)
          .map((p) => p.permission as string)
      );
      if (granted.size > 0) {
        canPublish = granted.has('pages_manage_posts');
        if (!canPublish) {
          missingPermissions.push('pages_manage_posts');
        }
      }
    }
  } catch {
    // Permission introspection optional
  }

  return {
    configured: true,
    ok: true,
    canPublish,
    pageId: resolved.session.pageId,
    pageName: resolved.session.pageName,
    pageUrl: resolved.session.pageUrl,
    ...(missingPermissions.length > 0 ? { missingPermissions } : {}),
  };
}

/**
 * Formats a strictly POPIA-safe Facebook Page post for a trip.
 * Never includes phone numbers, driver surnames, or license plates.
 */
export function formatTripFacebookPost(
  trip: TripWithDriver,
  customAppUrl?: string
): { message: string; link: string; isPublicLink: boolean } {
  const cfg = getFacebookConfig();
  const baseUrl = (customAppUrl || cfg.appUrl).replace(/\/+$/, '');
  const link = `${baseUrl}/trips/${trip.id}`;
  const isPublicLink =
    /^https?:\/\//i.test(link) && !/localhost|127\.0\.0\.1/i.test(link);

  const firstName = trip.driver.name.split(' ')[0] || 'Verified driver';
  const dateLabel = formatTripDate(trip.tripDate);
  const returnPart =
    trip.isReturn && trip.returnTime ? ` (Return ${trip.returnTime})` : '';

  const isFull = trip.seatsAvailable <= 0 || trip.status === 'full';
  const header = isFull
    ? `[FULL] Lift: ${trip.origin} → ${trip.destination}`
    : `Lift Available: ${trip.origin} → ${trip.destination}`;

  const seatLine = isFull
    ? 'Seats: FULL (All seats booked)'
    : `Seats open: ${trip.seatsAvailable} of ${trip.totalSeats}`;

  const priceLine =
    trip.pricingMode === 'fixed' && trip.priceOneWay
      ? `Fuel share: R${trip.priceOneWay} one-way${
          trip.isReturn && trip.priceReturn ? ` / R${trip.priceReturn} return` : ''
        }`
      : 'Fuel share: Negotiable in chat';

  const pickupLine = trip.pickupPoint
    ? `Pickup area: ${trip.pickupPoint}`
    : `Pickup area: ${trip.origin}`;

  const message = [
    header,
    `Date: ${dateLabel} (${trip.tripDate}) · Depart ${trip.departureTime}${returnPart}`,
    `Driver: ${firstName} (${trip.driver.idVerified ? 'ID Verified' : 'Community Member'})`,
    `${seatLine} · ${priceLine}`,
    pickupLine,
    `Request a seat & chat in-app: ${link}`,
    '#LiftShareSA #RideShareSA #SplitFuelCosts',
  ].join('\n');

  return { message, link, isPublicLink };
}

export async function publishTripToFacebook(
  trip: TripWithDriver
): Promise<FacebookPublishResult> {
  const cfg = getFacebookConfig();
  const { message, link, isPublicLink } = formatTripFacebookPost(trip, cfg.appUrl);

  if (!trip.shareToFacebook) {
    return {
      ok: false,
      skipped: true,
      dryRun: false,
      preview: message,
      link,
      reason: 'Driver opted out of Facebook sharing for this trip.',
    };
  }

  if (!cfg.enabled) {
    return {
      ok: false,
      skipped: true,
      dryRun: true,
      preview: message,
      link,
      reason:
        'FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN are not configured yet (ready for live domain activation).',
    };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    const safeMsg = resolved.error || 'Could not resolve Facebook Page access token.';
    await setTripFacebookPostResult(trip.id, { error: safeMsg }).catch(() => undefined);
    return {
      ok: false,
      preview: message,
      link,
      error: safeMsg,
    };
  }

  try {
    const body = new URLSearchParams({ message });
    if (isPublicLink) {
      body.set('link', link);
    }

    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(resolved.session.pageId)}/feed`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${resolved.session.pageToken}`,
        },
        body: body.toString(),
      }
    );

    const json = (await res.json()) as {
      id?: string;
      error?: { message?: string };
    };

    if (!res.ok || !json.id) {
      const safeMsg = json.error?.message || `Meta Graph HTTP ${res.status}`;
      await setTripFacebookPostResult(trip.id, { error: safeMsg });
      return {
        ok: false,
        preview: message,
        link,
        error: safeMsg,
      };
    }

    await setTripFacebookPostResult(trip.id, {
      postId: json.id,
      postedAt: new Date().toISOString(),
      error: null,
    });

    return {
      ok: true,
      postId: json.id,
      preview: message,
      link,
    };
  } catch (err) {
    const safeMsg = err instanceof Error ? err.message : 'Facebook Graph request failed';
    await setTripFacebookPostResult(trip.id, { error: safeMsg }).catch(() => undefined);
    return {
      ok: false,
      preview: message,
      link,
      error: safeMsg,
    };
  }
}

export async function syncTripFacebookPostStatus(
  trip: TripWithDriver
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const cfg = getFacebookConfig();
  if (!trip.facebookPostId || !cfg.enabled) {
    return { ok: false, skipped: true };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return { ok: false, error: resolved.error };
  }

  try {
    const { message } = formatTripFacebookPost(trip, cfg.appUrl);
    const body = new URLSearchParams({ message });
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(trip.facebookPostId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${resolved.session.pageToken}`,
        },
        body: body.toString(),
      }
    );
    if (!res.ok) {
      return { ok: false, error: `Meta Graph HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Facebook update failed',
    };
  }
}

export async function deleteFacebookPostById(
  postId: string
): Promise<{ ok: boolean; skipped?: boolean }> {
  const cfg = getFacebookConfig();
  if (!postId || !cfg.enabled) {
    return { ok: false, skipped: true };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return { ok: false };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(postId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${resolved.session.pageToken}`,
        },
      }
    );
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export function publishTripToFacebookAsync(trip: TripWithDriver): void {
  void publishTripToFacebook(trip).catch(() => undefined);
}

export function syncTripFacebookPostAsync(trip: TripWithDriver): void {
  void syncTripFacebookPostStatus(trip).catch(() => undefined);
}

export function deleteFacebookPostsAsync(postIds: string[]): void {
  for (const postId of postIds) {
    if (postId) {
      void deleteFacebookPostById(postId).catch(() => undefined);
    }
  }
}
