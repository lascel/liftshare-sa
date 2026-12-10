import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSessionCookieOptions, signPayloadToken } from '@/lib/auth';
import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
} from '@/lib/googleAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cfg = getGoogleOAuthConfig(url.origin);

  if (!cfg.configured) {
    return NextResponse.redirect(
      new URL('/profile?googleError=not_configured', cfg.appUrl)
    );
  }

  const rawNext = url.searchParams.get('next') || '/';
  const nextPath =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';
  const mode = url.searchParams.get('mode') === 'link' ? 'link' : 'login';

  const state = crypto.randomBytes(24).toString('base64url');
  const { verifier, challenge } = createPkcePair();

  const authUrl = buildGoogleAuthorizeUrl({
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    state,
    codeChallenge: challenge,
  });

  const cookieToken = signPayloadToken({
    state,
    verifier,
    nextPath,
    mode,
    exp: Date.now() + 10 * 60 * 1000,
  });

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(
    GOOGLE_OAUTH_COOKIE_NAME,
    cookieToken,
    getSessionCookieOptions(60 * 10)
  );
  return res;
}
