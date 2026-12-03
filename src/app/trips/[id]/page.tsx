import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TripDetailClient } from '@/components/TripDetailClient';
import {
  getTripById,
  hasConfirmedRequestForTrip,
  listRequestsForTrip,
  listReviewsForUser,
} from '@/lib/db';
import { sanitizeRequestForViewer, sanitizeTripForViewer } from '@/lib/privacy';
import { getOptionalCurrentUser } from '@/lib/session';
import { formatTripDate } from '@/lib/towns';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const trip = await getTripById(id);
  if (!trip) {
    return {
      title: 'Trip Not Found · LiftShare SA',
    };
  }

  const appUrl = (process.env.APP_URL?.trim() || 'https://www.liftshare-sa.co.za').replace(
    /\/+$/,
    ''
  );
  const priceText =
    trip.pricingMode === 'fixed' && trip.priceOneWay
      ? `R${trip.priceOneWay} fuel share`
      : 'Negotiable fuel share';
  const seatsText =
    trip.seatsAvailable > 0
      ? `${trip.seatsAvailable} seat(s) open`
      : 'Trip currently full';
  const title = `LiftShare SA: ${trip.origin} → ${trip.destination}`;
  const description = `${formatTripDate(trip.tripDate)} (${trip.tripDate}) at ${trip.departureTime} · ${seatsText} · ${priceText} · ${trip.origin} area pickup`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      siteName: 'LiftShare SA',
      url: `${appUrl}/trips/${trip.id}`,
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rawTrip = await getTripById(id);
  if (!rawTrip) notFound();

  const currentUser = await getOptionalCurrentUser();
  const isConfirmedPassenger =
    currentUser && currentUser.id !== rawTrip.driverId
      ? await hasConfirmedRequestForTrip(id, currentUser.id)
      : false;

  const trip = sanitizeTripForViewer(rawTrip, {
    viewerId: currentUser?.id,
    isConfirmedPassenger,
  });

  const [allRequests, driverReviews] = await Promise.all([
    currentUser ? listRequestsForTrip(id) : Promise.resolve([]),
    listReviewsForUser(rawTrip.driverId),
  ]);

  const visibleRequests = !currentUser
    ? []
    : (currentUser.id === rawTrip.driverId
        ? allRequests
        : allRequests.filter((r) => r.passengerId === currentUser.id)
      ).map((r) => sanitizeRequestForViewer(r, currentUser.id));

  return (
    <TripDetailClient
      trip={trip}
      currentUser={currentUser}
      existingRequests={visibleRequests}
      driverReviews={driverReviews}
    />
  );
}
