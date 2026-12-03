import { ProfileClient } from '@/components/ProfileClient';
import { getPayFastConfig } from '@/lib/billing';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const currentUser = await getOptionalCurrentUser();
  const payfastSandbox = getPayFastConfig().sandbox;

  return <ProfileClient initialUser={currentUser} payfastSandbox={payfastSandbox} />;
}
