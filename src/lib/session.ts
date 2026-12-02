import { cookies } from 'next/headers';
import { getUserById, listUsers } from './db';
import type { User } from './types';

export const SESSION_COOKIE_NAME = 'liftshare_uid';
export const DEFAULT_USER_ID = 'user-zanele';

export async function getOptionalCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const uid = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (uid) {
    const found = await getUserById(uid);
    if (found) return found;
  }

  const fallback = await getUserById(DEFAULT_USER_ID);
  if (fallback) return fallback;

  const all = await listUsers();
  if (all.length > 0) return all[0];

  return null;
}

export async function getCurrentUser(): Promise<User> {
  const user = await getOptionalCurrentUser();
  if (!user) {
    throw new Error('No active user profile found');
  }
  return user;
}
