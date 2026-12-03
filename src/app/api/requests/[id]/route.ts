import { NextResponse } from 'next/server';
import {
  buildRequestWithDetails,
  getMessagesForRequest,
  listReviewsForRequest,
  updateRideRequestAction,
} from '@/lib/db';
import { sanitizeRequestForViewer } from '@/lib/privacy';
import { notifyUserAsync } from '@/lib/push';
import { syncTripFacebookPostAsync } from '@/lib/facebook';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const reqDetails = await buildRequestWithDetails(id);

    if (!reqDetails) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }
    if (
      reqDetails.passengerId !== currentUser.id &&
      reqDetails.trip.driverId !== currentUser.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [messages, reviews] = await Promise.all([
      getMessagesForRequest(id),
      listReviewsForRequest(id),
    ]);
    return NextResponse.json({
      currentUser,
      request: sanitizeRequestForViewer(reqDetails, currentUser.id),
      messages,
      reviews,
    });
  } catch (err) {
    console.error('GET /api/requests/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to load request' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const reqDetails = await buildRequestWithDetails(id);

    if (!reqDetails) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    const isDriver = reqDetails.trip.driverId === currentUser.id;
    const isPassenger = reqDetails.passengerId === currentUser.id;
    if (!isDriver && !isPassenger) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';

    if (
      action !== 'confirm' &&
      action !== 'decline' &&
      action !== 'cancel' &&
      action !== 'set_fee'
    ) {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    if ((action === 'confirm' || action === 'decline' || action === 'set_fee') && !isDriver) {
      return NextResponse.json(
        { error: 'Only the driver can perform this action.' },
        { status: 403 }
      );
    }

    let agreedFee: number | null | undefined = undefined;
    if (action === 'confirm' || action === 'set_fee') {
      if (body.agreedFee !== undefined && body.agreedFee !== null && body.agreedFee !== '') {
        const parsed = Math.round(Number(body.agreedFee));
        if (Number.isNaN(parsed) || parsed < 0) {
          return NextResponse.json({ error: 'Enter a valid Rand amount.' }, { status: 400 });
        }
        agreedFee = parsed;
      } else if (action === 'set_fee') {
        return NextResponse.json({ error: 'Enter a valid Rand amount.' }, { status: 400 });
      }
    }

    const result = await updateRideRequestAction({
      requestId: id,
      actorId: currentUser.id,
      isDriver,
      action,
      agreedFee,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const routeLabel = `${reqDetails.trip.origin} → ${reqDetails.trip.destination}`;
    if (isDriver) {
      if (action === 'confirm') {
        notifyUserAsync(reqDetails.passengerId, {
          title: `Seat Confirmed! · ${routeLabel}`,
          body: `${currentUser.name} confirmed your seat${agreedFee != null ? ` (R${agreedFee})` : ''}. Tap to view pickup details.`,
          url: `/messages/${id}`,
          tag: `req-${id}`,
        });
      } else if (action === 'decline') {
        notifyUserAsync(reqDetails.passengerId, {
          title: 'Seat Request Declined',
          body: `${currentUser.name} could not confirm your seat on ${routeLabel}.`,
          url: `/messages/${id}`,
          tag: `req-${id}`,
        });
      } else if (action === 'set_fee') {
        notifyUserAsync(reqDetails.passengerId, {
          title: 'Fuel Contribution Updated',
          body: `${currentUser.name} set the agreed fuel contribution to R${agreedFee} for ${routeLabel}.`,
          url: `/messages/${id}`,
          tag: `req-${id}`,
        });
      } else if (action === 'cancel') {
        notifyUserAsync(reqDetails.passengerId, {
          title: 'Ride Request Cancelled',
          body: `${currentUser.name} cancelled the trip request for ${routeLabel}.`,
          url: `/messages/${id}`,
          tag: `req-${id}`,
        });
      }
    } else if (action === 'cancel') {
      notifyUserAsync(reqDetails.trip.driverId, {
        title: `Passenger Cancelled · ${routeLabel}`,
        body: `${currentUser.name} cancelled their request (${reqDetails.seatsRequested} seat(s) freed).`,
        url: `/messages/${id}`,
        tag: `req-${id}`,
      });
    }

    if (
      (action === 'confirm' || action === 'cancel') &&
      result.request?.trip.facebookPostId
    ) {
      syncTripFacebookPostAsync(result.request.trip);
    }

    return NextResponse.json({
      request: sanitizeRequestForViewer(result.request, currentUser.id),
      messages: result.messages,
    });
  } catch (err) {
    console.error('PATCH /api/requests/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to update request' }, { status: 500 });
  }
}
