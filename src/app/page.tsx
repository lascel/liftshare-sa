import { TripFeed } from '@/components/TripFeed';
import { listConfirmedTripIdsForPassenger, listTrips } from '@/lib/db';
import { sanitizeTripForViewer } from '@/lib/privacy';
import { buildPageMetadata } from '@/lib/seo';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = buildPageMetadata({
  title: 'LiftShare SA — South Africa Ride & Fuel Cost-Sharing',
  description:
    'Browse active lifts between South African towns and cities, split petrol costs fairly, and connect directly with drivers and passengers in-app.',
  path: '/',
});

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
