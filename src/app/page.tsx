import { TripFeed } from '@/components/TripFeed';
import { listConfirmedTripIdsForPassenger, listTrips } from '@/lib/db';
import { sanitizeTripForViewer } from '@/lib/privacy';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [rawTrips, currentUser] = await Promise.all([
    listTrips({ onlyAvailable: true, sort: 'soonest' }),
    getOptionalCurrentUser(),
  ]);

  const confirmedTripIds = currentUser
    ? await listConfirmedTripIdsForPassenger(currentUser.id)
    : new Set<string>();

  const initialTrips = rawTrips.map((t) =>
    sanitizeTripForViewer(t, {
      viewerId: currentUser?.id,
      isConfirmedPassenger: confirmedTripIds.has(t.id),
    })
  );

  return <TripFeed initialTrips={initialTrips} />;
}
