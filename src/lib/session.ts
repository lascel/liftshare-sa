import { cookies } from 'next/headers';
import { verifySessionCookie } from './auth';
import { getUserById } from './db';
import type { User } from './types';

export const SESSION_COOKIE_NAME = 'liftshare_uid';

export async function getOptionalCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const userId = verifySessionCookie(raw);
  if (!userId) return null;

  const found = await getUserById(userId);
  return found ?? null;
}

export async function getCurrentUser(): Promise<User> {
  const user = await getOptionalCurrentUser();
  if (!user) {
    throw new Error('Authentication required');
  }
  return user;
}
