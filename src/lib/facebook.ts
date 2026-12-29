import fs from 'node:fs/promises';
import path from 'node:path';
import { setTripFacebookPostResult, setTripReelResult } from './db';
import {
  ensureTripReelVideo,
  getReelsDirectory,
  sanitizeReelSlug,
} from './reelGenerator';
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

  let accountsError = '';
  try {
    // System User & User tokens expose assigned Pages + Page tokens on /me/accounts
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

    if (accountsRes.ok) {
      const pages = Array.isArray(accountsJson.data) ? accountsJson.data : [];
      if (pages.length === 0) {
        return {
          error:
            'No Facebook Page is assigned to this System User yet. In Meta Business Settings -> Users -> System Users -> Assign Assets -> Pages -> select your Page with Full Control.',
        };
      }

      const matched = pages.find((p) => p.id === cfg.pageId) || pages[0];
      if (matched?.id) {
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
    }

    accountsError = accountsJson.error?.message || `Meta Graph HTTP ${accountsRes.status}`;
  } catch (err) {
    accountsError = err instanceof Error ? err.message : 'Meta Graph /me/accounts failed';
  }

  // Fallback for direct Page Access Tokens (where /me/accounts is not an endpoint on Page nodes)
  try {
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
      const resolved: ResolvedPageSession = {
        rawToken: cfg.pageAccessToken,
        configuredPageId: cfg.pageId,
        pageId: directJson.id,
        pageToken: cfg.pageAccessToken,
        pageName: directJson.name,
        pageUrl: directJson.link || cfg.pageUrl || undefined,
      };
      cachedSession = resolved;
      return { session: resolved };
    }

    return {
      error: directJson.error?.message || accountsError || 'Unable to verify Facebook Page token',
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : accountsError || 'Facebook connection error',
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

  const firstName = trip.driver.name.split(' ')[0] || 'Local driver';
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
    `Driver: ${firstName} (Community Member)`,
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

export interface FacebookReelResult {
  ok: boolean;
  skipped?: boolean;
  videoId?: string;
  postId?: string;
  permalink?: string;
  commentId?: string;
  error?: string;
}

/**
 * Publishes or schedules a vertical 9:16 MP4 Reel on the configured Facebook Page
 * via the 3-step Graph API video_reels flow (start -> binary upload -> finish).
 */
export async function publishFacebookReel(params: {
  videoBuffer: Uint8Array;
  description: string;
  scheduledPublishTimeUnix?: number;
  firstComment?: string;
}): Promise<FacebookReelResult> {
  const cfg = getFacebookConfig();
  if (!cfg.enabled) {
    return { ok: false, skipped: true, error: 'Facebook credentials are not configured.' };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return { ok: false, error: resolved.error || 'Could not resolve Facebook Page session' };
  }

  const { pageId, pageToken } = resolved.session;
  const base = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(pageId)}/video_reels`;

  try {
    // 1. Start upload session
    const startRes = await fetch(base, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${pageToken}`,
      },
      body: new URLSearchParams({ upload_phase: 'start' }).toString(),
    });
    const startJson = (await startRes.json()) as {
      video_id?: string;
      upload_url?: string;
      error?: { message?: string };
    };
    if (!startRes.ok || !startJson.video_id || !startJson.upload_url) {
      return {
        ok: false,
        error: startJson.error?.message || `Reel start failed (${startRes.status})`,
      };
    }

    // 2. Binary upload to rupload.facebook.com
    const uploadRes = await fetch(startJson.upload_url, {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${pageToken}`,
        offset: '0',
        file_size: String(params.videoBuffer.byteLength),
        'Content-Type': 'application/octet-stream',
      },
      body: Buffer.from(params.videoBuffer),
    });
    const uploadJson = (await uploadRes.json()) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (!uploadRes.ok || !uploadJson.success) {
      return {
        ok: false,
        videoId: startJson.video_id,
        error: uploadJson.error?.message || `Reel binary upload failed (${uploadRes.status})`,
      };
    }

    // 3. Finish & publish or schedule
    const finishParams = new URLSearchParams({
      upload_phase: 'finish',
      video_id: startJson.video_id,
      description: params.description,
      video_state: params.scheduledPublishTimeUnix ? 'SCHEDULED' : 'PUBLISHED',
    });
    if (params.scheduledPublishTimeUnix) {
      finishParams.set('scheduled_publish_time', String(params.scheduledPublishTimeUnix));
    }

    const finishRes = await fetch(base, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${pageToken}`,
      },
      body: finishParams.toString(),
    });
    const finishJson = (await finishRes.json()) as {
      success?: boolean;
      post_id?: string;
      error?: { message?: string };
    };
    if (!finishRes.ok || !finishJson.success) {
      return {
        ok: false,
        videoId: startJson.video_id,
        error: finishJson.error?.message || `Reel finish failed (${finishRes.status})`,
      };
    }

    let commentId: string | undefined;
    if (params.firstComment && !params.scheduledPublishTimeUnix) {
      const targetId = finishJson.post_id
        ? finishJson.post_id.includes('_')
          ? finishJson.post_id
          : `${pageId}_${finishJson.post_id}`
        : startJson.video_id;
      for (const delayMs of [1500, 4000]) {
        await new Promise((r) => setTimeout(r, delayMs));
        const commentRes = await fetch(
          `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(targetId)}/comments`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `Bearer ${pageToken}`,
            },
            body: new URLSearchParams({ message: params.firstComment }).toString(),
          }
        );
        if (commentRes.ok) {
          const cJson = (await commentRes.json()) as { id?: string };
          commentId = cJson.id;
          break;
        }
      }
    }

    return {
      ok: true,
      videoId: startJson.video_id,
      postId: finishJson.post_id,
      commentId,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Facebook Reel upload failed',
    };
  }
}

export interface InstagramReelResult {
  ok: boolean;
  skipped?: boolean;
  igUserId?: string;
  igUsername?: string;
  containerId?: string;
  mediaId?: string;
  permalink?: string;
  error?: string;
}

export async function getConnectedInstagramAccount(): Promise<{
  connected: boolean;
  igUserId?: string;
  igUsername?: string;
  error?: string;
}> {
  const cfg = getFacebookConfig();
  if (!cfg.enabled) {
    return { connected: false, error: 'Facebook credentials not configured.' };
  }
  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return { connected: false, error: resolved.error };
  }

  const overrideId = process.env.INSTAGRAM_BUSINESS_ID?.trim();
  if (overrideId) {
    return { connected: true, igUserId: overrideId };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(
        resolved.session.pageId
      )}?fields=instagram_business_account{id,username}`,
      {
        headers: { Authorization: `Bearer ${resolved.session.pageToken}` },
        cache: 'no-store',
      }
    );
    const json = (await res.json()) as {
      instagram_business_account?: { id?: string; username?: string };
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        connected: false,
        error: json.error?.message || `Meta Graph HTTP ${res.status}`,
      };
    }
    const ig = json.instagram_business_account;
    if (!ig?.id) {
      return { connected: false };
    }
    return { connected: true, igUserId: ig.id, igUsername: ig.username };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Instagram lookup failed',
    };
  }
}

/**
 * Publishes a Reel to the connected Instagram Business account via HTTPS video_url.
 */
export async function publishInstagramReel(params: {
  videoUrl: string;
  caption: string;
  shareToFeed?: boolean;
}): Promise<InstagramReelResult> {
  const cfg = getFacebookConfig();
  if (!cfg.enabled) {
    return { ok: false, skipped: true, error: 'Facebook/IG credentials not configured.' };
  }
  if (!/^https:\/\/.+/i.test(params.videoUrl) || /localhost|127\.0\.0\.1/i.test(params.videoUrl)) {
    return {
      ok: false,
      skipped: true,
      error: 'Instagram Reels API requires a public HTTPS video_url.',
    };
  }

  const resolved = await resolvePageSession(cfg);
  if (!resolved.session) {
    return { ok: false, error: resolved.error || 'Could not resolve Facebook Page session' };
  }
  const igInfo = await getConnectedInstagramAccount();
  if (!igInfo.connected || !igInfo.igUserId) {
    return {
      ok: false,
      skipped: true,
      error: igInfo.error || 'No Instagram Business account linked to this Facebook Page.',
    };
  }

  const { igUserId, igUsername } = igInfo;
  const token = resolved.session.pageToken;

  try {
    // 1. Create REELS container
    const createRes = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${token}`,
        },
        body: new URLSearchParams({
          media_type: 'REELS',
          video_url: params.videoUrl,
          caption: params.caption,
          share_to_feed: params.shareToFeed === false ? 'false' : 'true',
        }).toString(),
      }
    );
    const createJson = (await createRes.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !createJson.id) {
      return {
        ok: false,
        igUserId,
        igUsername,
        error: createJson.error?.message || `IG container create failed (${createRes.status})`,
      };
    }

    const containerId = createJson.id;

    // 2. Poll container status until FINISHED (max ~90s)
    let ready = false;
    let lastStatus = 'IN_PROGRESS';
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((r) => setTimeout(r, 3000));
      const statusRes = await fetch(
        `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(
          containerId
        )}?fields=status_code,status`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      const statusJson = (await statusRes.json()) as {
        status_code?: string;
        status?: string;
        error?: { message?: string };
      };
      lastStatus = statusJson.status_code || statusJson.status || 'UNKNOWN';
      if (lastStatus === 'FINISHED') {
        ready = true;
        break;
      }
      if (lastStatus === 'ERROR' || lastStatus === 'EXPIRED') {
        return {
          ok: false,
          igUserId,
          igUsername,
          containerId,
          error: `IG container failed (${lastStatus}): ${statusJson.status || statusJson.error?.message || 'check video_url accessibility'}`,
        };
      }
    }

    if (!ready) {
      return {
        ok: false,
        igUserId,
        igUsername,
        containerId,
        error: `IG container timed out while still ${lastStatus}.`,
      };
    }

    // 3. Publish container
    const pubRes = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${token}`,
        },
        body: new URLSearchParams({ creation_id: containerId }).toString(),
      }
    );
    const pubJson = (await pubRes.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!pubRes.ok || !pubJson.id) {
      return {
        ok: false,
        igUserId,
        igUsername,
        containerId,
        error: pubJson.error?.message || `IG media_publish failed (${pubRes.status})`,
      };
    }

    let permalink: string | undefined;
    try {
      const mRes = await fetch(
        `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(
          pubJson.id
        )}?fields=permalink`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      if (mRes.ok) {
        const mJson = (await mRes.json()) as { permalink?: string };
        permalink = mJson.permalink;
      }
    } catch {
      // optional permalink lookup
    }

    return {
      ok: true,
      igUserId,
      igUsername,
      containerId,
      mediaId: pubJson.id,
      permalink,
    };
  } catch (err) {
    return {
      ok: false,
      igUserId,
      igUsername,
      error: err instanceof Error ? err.message : 'Instagram Reel publish failed',
    };
  }
}

export interface TripReelSyncResult {
  ok: boolean;
  slug?: string;
  videoUrl?: string;
  facebook?: FacebookReelResult;
  instagram?: InstagramReelResult;
  error?: string;
}

export async function publishTripReelToMeta(
  trip: TripWithDriver
): Promise<TripReelSyncResult> {
  const cfg = getFacebookConfig();
  if (!trip.shareToFacebook) {
    return { ok: false, error: 'Driver opted out of social sharing for this trip.' };
  }

  const rendered = await ensureTripReelVideo(trip);
  if (!rendered.ok || !rendered.slug || !rendered.videoBuffer) {
    return { ok: false, error: rendered.error || 'Failed to render trip Reel video.' };
  }

  const { message, link } = formatTripFacebookPost(trip, cfg.appUrl);
  const videoUrl = `${cfg.appUrl.replace(/\/+$/, '')}/reels/${rendered.slug}`;

  const [fbResult, igResult] = await Promise.all([
    cfg.enabled
      ? publishFacebookReel({
          videoBuffer: rendered.videoBuffer,
          description: `${message}\n\nPassengers register free — request your seat in comments.`,
          firstComment: `Direct trip link: ${link}`,
        })
      : Promise.resolve<FacebookReelResult>({
          ok: false,
          skipped: true,
          error: 'Facebook credentials not configured.',
        }),
    cfg.enabled
      ? publishInstagramReel({
          videoUrl,
          caption: `${message}\n\nSearch "LiftShare SA" on Google or visit www.liftshare-sa.co.za`,
          shareToFeed: true,
        })
      : Promise.resolve<InstagramReelResult>({
          ok: false,
          skipped: true,
          error: 'Instagram credentials not configured.',
        }),
  ]);

  await setTripReelResult(trip.id, {
    facebookReelId: fbResult.ok ? fbResult.videoId ?? null : null,
    instagramReelId: igResult.ok ? igResult.mediaId ?? null : null,
    reelSlug: rendered.slug,
  });

  return {
    ok: Boolean(fbResult.ok || igResult.ok),
    slug: rendered.slug,
    videoUrl,
    facebook: fbResult,
    instagram: igResult,
  };
}

export async function publishStoredReelToMeta(input: {
  slug: string;
  caption: string;
  firstComment?: string;
  publishFacebook?: boolean;
  publishInstagram?: boolean;
}): Promise<TripReelSyncResult> {
  const cfg = getFacebookConfig();
  const safeSlug = sanitizeReelSlug(input.slug);
  if (!safeSlug) {
    return { ok: false, error: 'Invalid reel filename.' };
  }
  const filePath = path.join(getReelsDirectory(), safeSlug);
  let videoBuffer: Buffer;
  try {
    videoBuffer = await fs.readFile(filePath);
  } catch {
    return { ok: false, error: `Reel file not found: ${safeSlug}` };
  }

  const videoUrl = `${cfg.appUrl.replace(/\/+$/, '')}/reels/${safeSlug}`;
  const [fbResult, igResult] = await Promise.all([
    input.publishFacebook
      ? publishFacebookReel({
          videoBuffer,
          description: input.caption,
          firstComment: input.firstComment,
        })
      : Promise.resolve<FacebookReelResult | undefined>(undefined),
    input.publishInstagram
      ? publishInstagramReel({
          videoUrl,
          caption: input.caption,
          shareToFeed: true,
        })
      : Promise.resolve<InstagramReelResult | undefined>(undefined),
  ]);

  return {
    ok: Boolean(fbResult?.ok || igResult?.ok),
    slug: safeSlug,
    videoUrl,
    ...(fbResult ? { facebook: fbResult } : {}),
    ...(igResult ? { instagram: igResult } : {}),
  };
}

export function publishTripReelToMetaAsync(trip: TripWithDriver): void {
  void publishTripReelToMeta(trip).catch(() => undefined);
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
