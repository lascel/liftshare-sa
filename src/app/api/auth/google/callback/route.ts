import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  getSessionCookieOptions,
  signPayloadToken,
  signSessionCookie,
  verifyPayloadToken,
} from '@/lib/auth';
import {
  getUserByGoogleSub,
  isIdentifierBanned,
  linkGoogleAccountToUser,
} from '@/lib/db';
import {
  exchangeGoogleCodeForUser,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_PENDING_COOKIE_NAME,
  type PendingGoogleProfile,
} from '@/lib/googleAuth';
import { getOptionalCurrentUser, SESSION_COOKIE_NAME } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface OAuthStatePayload {
  state: string;
  verifier: string;
  nextPath: string;
  mode: 'login' | 'link';
  exp: number;
}

function redirectWithClear(
  appUrl: string,
  targetPath: string,
  clearPending = false
): NextResponse {
  const res = NextResponse.redirect(new URL(targetPath, appUrl));
  res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, '', getSessionCookieOptions(0));
  if (clearPending) {
    res.cookies.set(GOOGLE_PENDING_COOKIE_NAME, '', getSessionCookieOptions(0));
  }
  return res;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cfg = getGoogleOAuthConfig(url.origin);

  if (!cfg.configured) {
    return redirectWithClear(cfg.appUrl, '/profile?googleError=not_configured');
  }

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    return redirectWithClear(cfg.appUrl, '/profile?googleError=cancelled');
  }

  const code = url.searchParams.get('code')?.trim() || '';
  const state = url.searchParams.get('state')?.trim() || '';
  if (!code || !state) {
    return redirectWithClear(cfg.appUrl, '/profile?googleError=invalid_callback');
  }

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;
  const savedState = verifyPayloadToken<OAuthStatePayload>(rawStateCookie);
  if (!savedState || savedState.state !== state) {
    return redirectWithClear(cfg.appUrl, '/profile?googleError=state_mismatch');
  }

  try {
    const profile = await exchangeGoogleCodeForUser({
      code,
      codeVerifier: savedState.verifier,
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
      redirectUri: cfg.redirectUri,
    });

    if (!profile.emailVerified) {
      return redirectWithClear(cfg.appUrl, '/profile?googleError=unverified_email');
    }

    const banCheck = await isIdentifierBanned(null, null, profile.email, profile.sub);
    if (banCheck.banned) {
      return redirectWithClear(cfg.appUrl, '/profile?googleError=banned', true);
    }

    // Account linking flow when user is already signed in
    if (savedState.mode === 'link') {
      const currentUser = await getOptionalCurrentUser();
      if (!currentUser) {
        return redirectWithClear(cfg.appUrl, '/profile?googleError=session_expired');
      }
      const linked = await linkGoogleAccountToUser(
        currentUser.id,
        profile.sub,
        profile.email
      );
      if (!linked.ok) {
        return redirectWithClear(cfg.appUrl, '/profile?googleError=already_linked');
      }
      return redirectWithClear(cfg.appUrl, '/profile?googleLinked=1', true);
    }

    // Standard login / registration flow
    const existing = await getUserByGoogleSub(profile.sub);
    if (existing) {
      const existingBan = await isIdentifierBanned(
        existing.phone,
        existing.vehiclePlate,
        existing.email ?? profile.email,
        profile.sub
      );
      if (existingBan.banned) {
        return redirectWithClear(cfg.appUrl, '/profile?googleError=banned', true);
      }
      const res = redirectWithClear(
        cfg.appUrl,
        savedState.nextPath || '/',
        true
      );
      res.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionCookie(existing.id),
        getSessionCookieOptions()
      );
      return res;
    }

    // New Google user -> store signed pending onboarding profile for mobile number + POPIA/CPA consent
    const pendingToken = signPayloadToken<PendingGoogleProfile>({
      sub: profile.sub,
      email: profile.email,
      name: profile.name,
      exp: Date.now() + 30 * 60 * 1000,
    });

    const res = redirectWithClear(cfg.appUrl, '/profile?googleSignup=1');
    res.cookies.set(
      GOOGLE_PENDING_COOKIE_NAME,
      pendingToken,
      getSessionCookieOptions(60 * 30)
    );
    return res;
  } catch (err) {
    console.error('GET /api/auth/google/callback failed:', err);
    return redirectWithClear(cfg.appUrl, '/profile?googleError=oauth_failed');
  }
}
