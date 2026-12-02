import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TripDetailClient } from '@/components/TripDetailClient';
import { getTripById, listRequestsForTrip } from '@/lib/db';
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

  const appUrl = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(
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
  const description = `${formatTripDate(trip.tripDate)} (${trip.tripDate}) at ${trip.departureTime} · ${seatsText} · ${priceText} · Pickup: ${trip.pickupPoint || trip.origin}`;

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
  const trip = await getTripById(id);
  if (!trip) notFound();

  const currentUser = await getOptionalCurrentUser();
  const allRequests = currentUser ? await listRequestsForTrip(id) : [];
  const visibleRequests = !currentUser
    ? []
    : currentUser.id === trip.driverId
      ? allRequests
      : allRequests.filter((r) => r.passengerId === currentUser.id);

  return (
    <TripDetailClient
      trip={trip}
      currentUser={currentUser}
      existingRequests={visibleRequests}
    />
  );
}
