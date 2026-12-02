import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'liftshare_admin';

export function getAdminUsername(): string {
  return process.env.ADMIN_USERNAME?.trim() || 'admin';
}

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD?.trim() || 'liftshare-admin-2026';
}

export function getAdminCookieToken(): string {
  return crypto
    .createHmac('sha256', getAdminPassword())
    .update(`liftshare-sa-admin-session-v1:${getAdminUsername()}`)
    .digest('hex');
}

export function verifyAdminPassword(input: string): boolean {
  const expected = Buffer.from(getAdminPassword(), 'utf8');
  const actual = Buffer.from(input.trim(), 'utf8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyAdminCredentials(
  username: string | undefined,
  password: string
): boolean {
  if (username !== undefined && username.trim() !== '') {
    if (username.trim().toLowerCase() !== getAdminUsername().toLowerCase()) {
      return false;
    }
  }
  return verifyAdminPassword(password);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return false;
  const expected = getAdminCookieToken();
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
