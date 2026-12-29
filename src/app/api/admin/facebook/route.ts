import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import {
  getFacebookSyncStats,
  getTripById,
  listTrips,
} from '@/lib/db';
import {
  formatTripFacebookPost,
  getConnectedInstagramAccount,
  getFacebookConfig,
  publishStoredReelToMeta,
  publishTripReelToMeta,
  publishTripToFacebook,
  verifyFacebookConnection,
} from '@/lib/facebook';
import { listStoredReels } from '@/lib/reelGenerator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }

    const cfg = getFacebookConfig();
    const verify = new URL(request.url).searchParams.get('verify') === '1';

    const [stats, allTrips, connection, instagram, reels] = await Promise.all([
      getFacebookSyncStats(),
      listTrips({ sort: 'soonest' }),
      verify ? verifyFacebookConnection() : Promise.resolve(undefined),
      cfg.enabled
        ? getConnectedInstagramAccount()
        : Promise.resolve({ connected: false }),
      listStoredReels(),
    ]);

    const appBase = cfg.appUrl.replace(/\/+$/, '');
    const trips = allTrips.slice(0, 12).map((trip) => {
      const formatted = formatTripFacebookPost(trip, cfg.appUrl);
      return {
        id: trip.id,
        origin: trip.origin,
        destination: trip.destination,
        tripDate: trip.tripDate,
        departureTime: trip.departureTime,
        seatsAvailable: trip.seatsAvailable,
        shareToFacebook: trip.shareToFacebook,
        facebookPostId: trip.facebookPostId,
        facebookPostedAt: trip.facebookPostedAt,
        facebookReelId: trip.facebookReelId ?? null,
        instagramReelId: trip.instagramReelId ?? null,
        reelSlug: trip.reelSlug ?? null,
        preview: formatted.message,
        link: formatted.link,
      };
    });

    return NextResponse.json({
      configured: cfg.enabled,
      pageUrl: connection?.pageUrl || cfg.pageUrl,
      graphVersion: cfg.graphVersion,
      instagram,
      reels: reels.map((r) => ({
        ...r,
        url: `${appBase}/reels/${r.slug}`,
      })),
      stats,
      trips,
      ...(connection ? { connection } : {}),
    });
  } catch (err) {
    console.error('GET /api/admin/facebook failed:', err);
    return NextResponse.json(
      { error: 'Failed to load Facebook sync state' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      action?: unknown;
      tripId?: unknown;
      slug?: unknown;
      caption?: unknown;
      firstComment?: unknown;
      publishFacebook?: unknown;
      publishInstagram?: unknown;
    };
    const action = typeof body.action === 'string' ? body.action.trim() : 'post';

    if (action === 'publish_stored_reel') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      const caption =
        typeof body.caption === 'string' && body.caption.trim()
          ? body.caption.trim()
          : 'Share empty seats & split fuel across South Africa on www.liftshare-sa.co.za #LiftShareSA';
      const firstComment =
        typeof body.firstComment === 'string' ? body.firstComment.trim() : undefined;
      if (!slug) {
        return NextResponse.json({ error: 'slug is required.' }, { status: 400 });
      }
      const result = await publishStoredReelToMeta({
        slug,
        caption,
        firstComment,
        publishFacebook: body.publishFacebook !== false,
        publishInstagram: body.publishInstagram !== false,
      });
      return NextResponse.json(result);
    }

    const tripId = typeof body.tripId === 'string' ? body.tripId.trim() : '';
    if (!tripId) {
      return NextResponse.json(
        { error: 'tripId is required.' },
        { status: 400 }
      );
    }

    const trip = await getTripById(tripId);
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (action === 'reel') {
      const result = await publishTripReelToMeta(trip);
      return NextResponse.json(result);
    }

    const result = await publishTripToFacebook(trip);
    return NextResponse.json(result);
  } catch (err) {
    console.error('POST /api/admin/facebook failed:', err);
    return NextResponse.json(
      { error: 'Failed to publish trip to Facebook' },
      { status: 500 }
    );
  }
}
