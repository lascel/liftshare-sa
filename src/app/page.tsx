import { TripFeed } from '@/components/TripFeed';
import { listTrips } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const initialTrips = await listTrips({ onlyAvailable: true, sort: 'soonest' });
  return <TripFeed initialTrips={initialTrips} />;
}
