import { cookies } from 'next/headers';
import { ProfileClient } from '@/components/ProfileClient';
import { verifyPayloadToken } from '@/lib/auth';
import {
  getGoogleOAuthConfig,
  GOOGLE_PENDING_COOKIE_NAME,
  type PendingGoogleProfile,
} from '@/lib/googleAuth';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const [currentUser, cookieStore] = await Promise.all([
    getOptionalCurrentUser(),
    cookies(),
  ]);
  const googleOAuthEnabled = getGoogleOAuthConfig().configured;
  const pendingRaw = cookieStore.get(GOOGLE_PENDING_COOKIE_NAME)?.value;
  const pending = verifyPayloadToken<PendingGoogleProfile>(pendingRaw);

  return (
    <ProfileClient
      initialUser={currentUser}
      initialGoogleOAuthEnabled={googleOAuthEnabled}
      initialPendingGoogle={
        pending ? { email: pending.email, name: pending.name } : null
      }
    />
  );
}
