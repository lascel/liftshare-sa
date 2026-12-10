import crypto from 'node:crypto';
import { getAdminPassword } from './adminAuth';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, derivedHex] = parts;
  if (!salt || !derivedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(derivedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  return crypto
    .createHmac('sha256', getAdminPassword())
    .update('liftshare-sa-user-session-key-v1')
    .digest('hex');
}

export function signSessionCookie(userId: string): string {
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(userId)
    .digest('hex');
  return `${userId}.${sig}`;
}

export function verifySessionCookie(raw: string | undefined): string | null {
  if (!raw) return null;
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const userId = raw.slice(0, dotIdx);
  const sigHex = raw.slice(dotIdx + 1);
  if (!userId || !sigHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', getSessionSecret())
    .update(userId)
    .digest('hex');

  const actual = Buffer.from(sigHex, 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  if (actual.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(actual, expected)) return null;
  return userId;
}

export function getSessionCookieOptions(maxAge = 60 * 60 * 24 * 30) {
  const isHttps = (process.env.APP_URL?.trim() || '').startsWith('https://');
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    maxAge,
    secure: isHttps,
  };
}

export function signPayloadToken<T extends { exp: number }>(payload: T): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`payload:${data}`)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifyPayloadToken<T extends { exp: number }>(
  raw: string | undefined
): T | null {
  if (!raw) return null;
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const data = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!data || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`payload:${data}`)
    .digest('base64url');

  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
