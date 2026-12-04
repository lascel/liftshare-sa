import { NextResponse } from 'next/server';
import { createRideRequest, getTripById, isIdentifierBanned } from '@/lib/db';
import { sanitizeRequestForViewer } from '@/lib/privacy';
import { notifyUserAsync } from '@/lib/push';
import { getOptionalCurrentUser } from '@/lib/session';
import type { TripOption } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tripId } = await context.params;
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const trip = await getTripById(tripId);

    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    if (trip.driverId === currentUser.id) {
      return NextResponse.json(
        { error: 'You cannot request a seat on your own trip.' },
        { status: 400 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const banCheck = await isIdentifierBanned(
      currentUser.phone,
      currentUser.vehiclePlate
    );
    if (banCheck.banned) {
      return NextResponse.json(
        {
          error:
            'Your account has been restricted from LiftShare SA following a safety review.',
        },
        { status: 403 }
      );
    }
    if (body.termsAccepted !== true) {
      return NextResponse.json(
        {
          error:
            'Please confirm that LiftShare SA does not verify drivers or vehicles and that you travel at your own risk.',
        },
        { status: 400 }
      );
    }
    const tripOption: TripOption =
      body.tripOption === 'return' && trip.isReturn ? 'return' : 'one_way';
    const seatsRequested = Number(body.seatsRequested ?? 1);
    const openingMessage =
      typeof body.message === 'string' ? body.message.trim() : '';

    if (!Number.isInteger(seatsRequested) || seatsRequested < 1 || seatsRequested > 4) {
      return NextResponse.json(
        { error: 'Requested seats must be between 1 and 4.' },
        { status: 400 }
      );
    }
    if (trip.seatsAvailable < seatsRequested) {
      return NextResponse.json(
        { error: `Only ${trip.seatsAvailable} seat(s) left on this trip.` },
        { status: 409 }
      );
    }

    const result = await createRideRequest({
      trip,
      passengerId: currentUser.id,
      tripOption,
      seatsRequested,
      openingMessage,
    });

    if (result.alreadyExists) {
      return NextResponse.json({
        request: sanitizeRequestForViewer(result.request, currentUser.id),
        alreadyExists: true,
      });
    }

    notifyUserAsync(trip.driverId, {
      title: `New Seat Request · ${trip.origin} → ${trip.destination}`,
      body: `${currentUser.name} requested ${seatsRequested} seat${seatsRequested === 1 ? '' : 's'}${openingMessage ? `: "${openingMessage.slice(0, 80)}"` : ''}`,
      url: `/messages/${result.request.id}`,
      tag: `req-${result.request.id}`,
    });

    return NextResponse.json(
      { request: sanitizeRequestForViewer(result.request, currentUser.id) },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/trips/[id]/requests failed:', err);
    return NextResponse.json(
      { error: 'Failed to create ride request' },
      { status: 500 }
    );
  }
}
