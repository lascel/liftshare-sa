import { notFound } from 'next/navigation';
import { TripDetailClient } from '@/components/TripDetailClient';
import { getTripById, listRequestsForTrip } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const trip = await getTripById(id);
  if (!trip) notFound();

  const currentUser = await getCurrentUser();
  const allRequests = await listRequestsForTrip(id);
  const visibleRequests =
    currentUser.id === trip.driverId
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
