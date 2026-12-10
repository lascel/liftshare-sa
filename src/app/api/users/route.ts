import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  getSessionCookieOptions,
  hashPassword,
  signSessionCookie,
  verifyPassword,
  verifyPayloadToken,
} from '@/lib/auth';
import { getPayFastConfig } from '@/lib/billing';
import {
  createUser,
  findDuplicateUserByPhoneOrPlate,
  getAdminContactEmail,
  getUserAuthByPhone,
  hasUsedDriverTrialBefore,
  isIdentifierBanned,
  setUserPasswordHash,
  updateUserProfile,
} from '@/lib/db';
import {
  getGoogleOAuthConfig,
  GOOGLE_PENDING_COOKIE_NAME,
  type PendingGoogleProfile,
} from '@/lib/googleAuth';
import { getOptionalCurrentUser, SESSION_COOKIE_NAME } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const reqUrl = new URL(request.url);
    const cookieStore = await cookies();
    const pendingRaw = cookieStore.get(GOOGLE_PENDING_COOKIE_NAME)?.value;
    const pending = verifyPayloadToken<PendingGoogleProfile>(pendingRaw);

    const [currentUser, adminContactEmail] = await Promise.all([
      getOptionalCurrentUser(),
      getAdminContactEmail(),
    ]);
    return NextResponse.json({
      currentUser,
      adminContactEmail,
      payfastSandbox: getPayFastConfig().sandbox,
      googleOAuthEnabled: getGoogleOAuthConfig(reqUrl.origin).configured,
      pendingGoogle: pending
        ? { email: pending.email, name: pending.name }
        : null,
    });
  } catch (err) {
    console.error('GET /api/users failed:', err);
    return NextResponse.json({ error: 'Failed to load account session' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : 'register';

    if (action === 'logout') {
      const res = NextResponse.json({ ok: true, currentUser: null });
      res.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
      res.cookies.set(GOOGLE_PENDING_COOKIE_NAME, '', getSessionCookieOptions(0));
      return res;
    }

    if (action === 'clear_google_pending') {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(GOOGLE_PENDING_COOKIE_NAME, '', getSessionCookieOptions(0));
      return res;
    }

    if (action === 'login') {
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmName =
        typeof body.confirmName === 'string' ? body.confirmName.trim() : '';

      if (!phone || !password) {
        return NextResponse.json(
          { error: 'Please enter your South African mobile number and password.' },
          { status: 400 }
        );
      }

      const authRecord = await getUserAuthByPhone(phone);
      if (!authRecord) {
        return NextResponse.json(
          { error: 'Invalid mobile number or password.' },
          { status: 401 }
        );
      }

      const banCheck = await isIdentifierBanned(
        authRecord.user.phone,
        authRecord.user.vehiclePlate,
        authRecord.user.email
      );
      if (banCheck.banned) {
        return NextResponse.json(
          {
            error:
              'This account has been permanently restricted from LiftShare SA following a safety review.',
          },
          { status: 403 }
        );
      }

      if (!authRecord.passwordHash) {
        if (!confirmName) {
          return NextResponse.json(
            {
              error:
                'Your existing account needs a password. Enter your registered full name to set this password and sign in.',
              code: 'PASSWORD_SETUP_REQUIRED',
            },
            { status: 409 }
          );
        }
        if (confirmName.toLowerCase() !== authRecord.user.name.trim().toLowerCase()) {
          return NextResponse.json(
            { error: 'Registered full name did not match this mobile number.' },
            { status: 401 }
          );
        }
        if (password.length < 6) {
          return NextResponse.json(
            { error: 'Password must be at least 6 characters long.' },
            { status: 400 }
          );
        }
        await setUserPasswordHash(authRecord.user.id, hashPassword(password));
      } else if (!verifyPassword(password, authRecord.passwordHash)) {
        return NextResponse.json(
          { error: 'Invalid mobile number or password.' },
          { status: 401 }
        );
      }

      const res = NextResponse.json({ currentUser: authRecord.user });
      res.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionCookie(authRecord.user.id),
        getSessionCookieOptions()
      );
      return res;
    }

    // Registration flow (standard or Google-verified onboarding)
    const isGoogleOnboarding = action === 'complete_google_registration';
    let googleProfile: PendingGoogleProfile | null = null;
    if (isGoogleOnboarding) {
      const cookieStore = await cookies();
      const pendingRaw = cookieStore.get(GOOGLE_PENDING_COOKIE_NAME)?.value;
      googleProfile = verifyPayloadToken<PendingGoogleProfile>(pendingRaw);
      if (!googleProfile) {
        return NextResponse.json(
          {
            error:
              'Your Google sign-in session expired. Please click Continue with Google again.',
          },
          { status: 401 }
        );
      }
    }

    const nameInput = typeof body.name === 'string' ? body.name.trim() : '';
    const name = nameInput || googleProfile?.name || '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
    const isDriver = Boolean(body.isDriver);
    const popiaConsent = Boolean(body.popiaConsent);
    const termsAccepted = Boolean(body.termsAccepted);
    const registrationPlan =
      body.registrationPlan === 'monthly_100' || body.registrationPlan === 'weekly_30'
        ? body.registrationPlan
        : 'trial';
    const vehicleMake =
      typeof body.vehicleMake === 'string' ? body.vehicleMake.trim() || null : null;
    const vehicleModel =
      typeof body.vehicleModel === 'string' ? body.vehicleModel.trim() || null : null;
    const vehicleColor =
      typeof body.vehicleColor === 'string' ? body.vehicleColor.trim() || null : null;
    const vehiclePlate =
      typeof body.vehiclePlate === 'string'
        ? body.vehiclePlate.trim().toUpperCase() || null
        : null;
    const emergencyContactName =
      typeof body.emergencyContactName === 'string'
        ? body.emergencyContactName.trim() || null
        : null;
    const emergencyContactPhone =
      typeof body.emergencyContactPhone === 'string'
        ? body.emergencyContactPhone.trim() || null
        : null;

    if (!name || !phone) {
      return NextResponse.json(
        { error: 'Name and South African mobile number are required.' },
        { status: 400 }
      );
    }

    if (!isGoogleOnboarding && password.length < 6) {
      return NextResponse.json(
        { error: 'Please choose a password of at least 6 characters.' },
        { status: 400 }
      );
    }

    if (!popiaConsent) {
      return NextResponse.json(
        { error: 'POPIA consent is required to register an account.' },
        { status: 400 }
      );
    }

    if (!termsAccepted) {
      return NextResponse.json(
        {
          error:
            'Please accept the Terms of Use & Own-Risk Disclaimer before creating an account.',
        },
        { status: 400 }
      );
    }

    const banCheck = await isIdentifierBanned(
      phone,
      isDriver ? vehiclePlate : null,
      googleProfile?.email ?? null,
      googleProfile?.sub ?? null
    );
    if (banCheck.banned) {
      return NextResponse.json(
        {
          error:
            'This mobile number, Google account, or vehicle registration has been permanently restricted from LiftShare SA following a safety review.',
        },
        { status: 403 }
      );
    }

    const hasVehicle = Boolean(vehicleMake && vehicleModel && vehiclePlate);
    if (isDriver && !hasVehicle) {
      return NextResponse.json(
        { error: 'Drivers must provide vehicle make, model, and license plate.' },
        { status: 400 }
      );
    }

    const dupCheck = await findDuplicateUserByPhoneOrPlate(
      phone,
      isDriver ? vehiclePlate : null
    );
    if (dupCheck.conflict === 'phone') {
      return NextResponse.json(
        {
          error: isGoogleOnboarding
            ? 'An account with this South African mobile number already exists. Please sign in with your mobile number & password, then link Google from your Profile.'
            : 'An account with this South African mobile number already exists. Please sign in instead of registering again.',
        },
        { status: 409 }
      );
    }
    if (dupCheck.conflict === 'plate') {
      return NextResponse.json(
        {
          error:
            'A driver account with this vehicle registration plate already exists. Please sign in and renew your pass on the Billing page.',
        },
        { status: 409 }
      );
    }

    if (isDriver && registrationPlan === 'trial') {
      const priorTrial = await hasUsedDriverTrialBefore(phone, vehiclePlate);
      if (priorTrial.used) {
        return NextResponse.json(
          {
            error:
              'This mobile number or vehicle has already used its one-time 30-day free driver trial. Please select the R80 Monthly Pass or R30 7-Day Pass to continue.',
          },
          { status: 409 }
        );
      }
    }

    const created = await createUser({
      name,
      phone,
      bio,
      passwordHash: isGoogleOnboarding ? null : hashPassword(password),
      googleSub: googleProfile?.sub ?? null,
      email: googleProfile?.email ?? null,
      authProvider: isGoogleOnboarding ? 'google' : 'local',
      isDriver,
      registrationPlan,
      vehicleMake,
      vehicleModel,
      vehicleColor,
      vehiclePlate,
      emergencyContactName,
      emergencyContactPhone,
      popiaConsentAt: new Date().toISOString(),
      termsAcceptedAt: new Date().toISOString(),
    });

    const res = NextResponse.json({ currentUser: created }, { status: 201 });
    res.cookies.set(
      SESSION_COOKIE_NAME,
      signSessionCookie(created.id),
      getSessionCookieOptions()
    );
    if (isGoogleOnboarding) {
      res.cookies.set(GOOGLE_PENDING_COOKIE_NAME, '', getSessionCookieOptions(0));
    }
    return res;
  } catch (err) {
    console.error('POST /api/users failed:', err);
    return NextResponse.json(
      { error: 'Failed to process account request' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please sign in first on the Profile page.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as Record<string, unknown>;

    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : currentUser.name;
    const phone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : currentUser.phone;
    const bio = typeof body.bio === 'string' ? body.bio.trim() : currentUser.bio;

    const vehicleMake =
      body.vehicleMake !== undefined
        ? typeof body.vehicleMake === 'string'
          ? body.vehicleMake.trim() || null
          : null
        : currentUser.vehicleMake;
    const vehicleModel =
      body.vehicleModel !== undefined
        ? typeof body.vehicleModel === 'string'
          ? body.vehicleModel.trim() || null
          : null
        : currentUser.vehicleModel;
    const vehicleColor =
      body.vehicleColor !== undefined
        ? typeof body.vehicleColor === 'string'
          ? body.vehicleColor.trim() || null
          : null
        : currentUser.vehicleColor;
    const vehiclePlate =
      body.vehiclePlate !== undefined
        ? typeof body.vehiclePlate === 'string'
          ? body.vehiclePlate.trim().toUpperCase() || null
          : null
        : currentUser.vehiclePlate;

    const emergencyContactName =
      body.emergencyContactName !== undefined
        ? typeof body.emergencyContactName === 'string'
          ? body.emergencyContactName.trim() || null
          : null
        : currentUser.emergencyContactName;
    const emergencyContactPhone =
      body.emergencyContactPhone !== undefined
        ? typeof body.emergencyContactPhone === 'string'
          ? body.emergencyContactPhone.trim() || null
          : null
        : currentUser.emergencyContactPhone;

    const hasVehicle = Boolean(vehicleMake && vehicleModel && vehiclePlate);
    const isDriver =
      body.isDriver !== undefined
        ? Boolean(body.isDriver) || hasVehicle
        : currentUser.isDriver || hasVehicle;

    const banPatch = await isIdentifierBanned(phone, vehiclePlate);
    if (banPatch.banned) {
      return NextResponse.json(
        {
          error:
            'This mobile number or vehicle registration has been permanently restricted from LiftShare SA.',
        },
        { status: 403 }
      );
    }

    const dupUpdate = await findDuplicateUserByPhoneOrPlate(
      phone,
      vehiclePlate,
      currentUser.id
    );
    if (dupUpdate.conflict === 'phone') {
      return NextResponse.json(
        {
          error:
            'Another account already uses this South African mobile number.',
        },
        { status: 409 }
      );
    }
    if (dupUpdate.conflict === 'plate') {
      return NextResponse.json(
        {
          error:
            'Another driver account already uses this vehicle registration plate.',
        },
        { status: 409 }
      );
    }

    // Optional password update
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'New password must be at least 6 characters.' },
          { status: 400 }
        );
      }
      const authRecord = await getUserAuthByPhone(currentUser.phone);
      if (authRecord?.passwordHash) {
        const currentPassword =
          typeof body.currentPassword === 'string' ? body.currentPassword : '';
        if (!currentPassword || !verifyPassword(currentPassword, authRecord.passwordHash)) {
          return NextResponse.json(
            { error: 'Current password is incorrect.' },
            { status: 401 }
          );
        }
      }
      await setUserPasswordHash(currentUser.id, hashPassword(newPassword));
    }

    // Verification flags can ONLY be changed by an Admin (never self-verified)
    const updated = await updateUserProfile(currentUser.id, {
      name,
      phone,
      bio,
      isDriver,
      idVerified: currentUser.idVerified,
      licenseVerified: currentUser.licenseVerified,
      vehicleMake,
      vehicleModel,
      vehicleColor,
      vehiclePlate,
      emergencyContactName,
      emergencyContactPhone,
    });

    return NextResponse.json({
      currentUser: updated,
    });
  } catch (err) {
    console.error('PATCH /api/users failed:', err);
    return NextResponse.json(
      { error: 'Failed to update profile' },
      { status: 500 }
    );
  }
}
