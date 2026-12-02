import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import {
  getFacebookSyncStats,
  getTripById,
  listTrips,
} from '@/lib/db';
import {
  formatTripFacebookPost,
  getFacebookConfig,
  publishTripToFacebook,
} from '@/lib/facebook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }

    const cfg = getFacebookConfig();
    const [stats, allTrips] = await Promise.all([
      getFacebookSyncStats(),
      listTrips({ sort: 'soonest' }),
    ]);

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
        preview: formatted.message,
        link: formatted.link,
      };
    });

    return NextResponse.json({
      configured: cfg.enabled,
      pageUrl: cfg.pageUrl,
      graphVersion: cfg.graphVersion,
      stats,
      trips,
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

    const body = (await request.json()) as { tripId?: unknown };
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
