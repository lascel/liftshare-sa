import { NextResponse } from 'next/server';
import {
  deleteTrip,
  getTripById,
  hasConfirmedRequestForTrip,
  listRequestsForTrip,
} from '@/lib/db';
import { deleteFacebookPostsAsync } from '@/lib/facebook';
import { sanitizeRequestForViewer, sanitizeTripForViewer } from '@/lib/privacy';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const rawTrip = await getTripById(id);
    if (!rawTrip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json({
        trip: sanitizeTripForViewer(rawTrip, { viewerId: null, isConfirmedPassenger: false }),
        requests: [],
      });
    }

    const isConfirmedPassenger =
      currentUser.id !== rawTrip.driverId
        ? await hasConfirmedRequestForTrip(id, currentUser.id)
        : false;
    const trip = sanitizeTripForViewer(rawTrip, {
      viewerId: currentUser.id,
      isConfirmedPassenger,
    });

    const allRequests = await listRequestsForTrip(id);
    const visibleRequests =
      currentUser.id === rawTrip.driverId
        ? allRequests
        : allRequests.filter((r) => r.passengerId === currentUser.id);

    return NextResponse.json({
      trip,
      requests: visibleRequests.map((r) => sanitizeRequestForViewer(r, currentUser.id)),
    });
  } catch (err) {
    console.error('GET /api/trips/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to load trip' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const trip = await getTripById(id);
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please sign in first on the Profile page.' },
        { status: 401 }
      );
    }
    if (trip.driverId !== currentUser.id) {
      return NextResponse.json(
        { error: 'Only the trip driver can cancel or delete this trip.' },
        { status: 403 }
      );
    }

    await deleteTrip(id);
    if (trip.facebookPostId) {
      deleteFacebookPostsAsync([trip.facebookPostId]);
    }
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/trips/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to delete trip' }, { status: 500 });
  }
}
