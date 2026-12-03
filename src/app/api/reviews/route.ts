import { NextResponse } from 'next/server';
import {
  buildRequestWithDetails,
  createReview,
  listReviewsForUser,
} from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId')?.trim();
    if (!userId) {
      return NextResponse.json(
        { error: 'userId query parameter is required.' },
        { status: 400 }
      );
    }
    const reviews = await listReviewsForUser(userId);
    return NextResponse.json({ reviews });
  } catch (err) {
    console.error('GET /api/reviews failed:', err);
    return NextResponse.json(
      { error: 'Failed to load reviews' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please sign in first to submit a review.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const requestId =
      typeof body.requestId === 'string' ? body.requestId.trim() : '';
    const rating = Math.round(Number(body.rating));
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';

    if (!requestId || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: 'Booking ID and a star rating from 1 to 5 are required.' },
        { status: 400 }
      );
    }

    const reqDetails = await buildRequestWithDetails(requestId);
    if (!reqDetails) {
      return NextResponse.json(
        { error: 'Ride booking not found.' },
        { status: 404 }
      );
    }

    const isDriver = reqDetails.trip.driverId === currentUser.id;
    const isPassenger = reqDetails.passengerId === currentUser.id;
    if (!isDriver && !isPassenger) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (reqDetails.status !== 'confirmed') {
      return NextResponse.json(
        { error: 'Reviews can only be left for confirmed bookings.' },
        { status: 409 }
      );
    }

    const revieweeId = isDriver
      ? reqDetails.passengerId
      : reqDetails.trip.driverId;

    const result = await createReview({
      requestId,
      tripId: reqDetails.tripId,
      reviewerId: currentUser.id,
      revieweeId,
      rating,
      comment,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({ review: result.review }, { status: 201 });
  } catch (err) {
    console.error('POST /api/reviews failed:', err);
    return NextResponse.json(
      { error: 'Failed to submit review' },
      { status: 500 }
    );
  }
}
