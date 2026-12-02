import { redirect } from 'next/navigation';
import { PostTripForm } from '@/components/PostTripForm';
import { getDriverPassInfo } from '@/lib/passInfo';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function PostTripPage() {
  const currentUser = await getCurrentUser();
  if (getDriverPassInfo(currentUser).status === 'expired') {
    redirect('/billing?expired=1');
  }
  return <PostTripForm currentUser={currentUser} />;
}
