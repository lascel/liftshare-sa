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

  try {
    const body = new URLSearchParams({
      message,
      access_token: cfg.pageAccessToken,
    });
    if (isPublicLink) {
      body.set('link', link);
    }

    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${cfg.pageId}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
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

  try {
    const { message } = formatTripFacebookPost(trip, cfg.appUrl);
    const body = new URLSearchParams({
      message,
      access_token: cfg.pageAccessToken,
    });
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${trip.facebookPostId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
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

  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${postId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${cfg.pageAccessToken}`,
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
