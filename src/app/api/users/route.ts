import { NextResponse } from 'next/server';
import { getPayFastConfig } from '@/lib/billing';
import {
  createUser,
  findDuplicateUserByPhoneOrPlate,
  getUserById,
  hasUsedDriverTrialBefore,
  listUsers,
  updateUserProfile,
} from '@/lib/db';
import { getOptionalCurrentUser, SESSION_COOKIE_NAME } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [currentUser, users] = await Promise.all([
      getOptionalCurrentUser(),
      listUsers(),
    ]);
    return NextResponse.json({
      currentUser,
      users,
      payfastSandbox: getPayFastConfig().sandbox,
    });
  } catch (err) {
    console.error('GET /api/users failed:', err);
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;

    if (typeof body.switchUserId === 'string' && body.switchUserId.trim()) {
      const target = await getUserById(body.switchUserId.trim());
      if (!target) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      const res = NextResponse.json({
        currentUser: target,
        users: await listUsers(),
      });
      res.cookies.set(SESSION_COOKIE_NAME, target.id, {
        path: '/',
        httpOnly: false,
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
    const isDriver = Boolean(body.isDriver);
    const popiaConsent = Boolean(body.popiaConsent);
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

    if (!name || !phone) {
      return NextResponse.json(
        { error: 'Name and South African mobile number are required.' },
        { status: 400 }
      );
    }

    if (!popiaConsent) {
      return NextResponse.json(
        { error: 'POPIA consent is required to register an account.' },
        { status: 400 }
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
          error:
            'An account with this South African mobile number already exists. Please use your existing profile instead of registering again.',
        },
        { status: 409 }
      );
    }
    if (dupCheck.conflict === 'plate') {
      return NextResponse.json(
        {
          error:
            'A driver account with this vehicle registration plate already exists. Please renew your existing driver pass on the Billing page.',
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
              'This mobile number or vehicle has already used its one-time 7-day free driver trial. Please select the R80 Monthly Pass or R30 7-Day Pass to continue.',
          },
          { status: 409 }
        );
      }
    }

    const created = await createUser({
      name,
      phone,
      bio,
      isDriver,
      registrationPlan,
      vehicleMake,
      vehicleModel,
      vehicleColor,
      vehiclePlate,
      popiaConsentAt: new Date().toISOString(),
    });

    const res = NextResponse.json(
      { currentUser: created, users: await listUsers() },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, created.id, {
      path: '/',
      httpOnly: false,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (err) {
    console.error('POST /api/users failed:', err);
    return NextResponse.json(
      { error: 'Failed to create or switch user' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first.' },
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

    const hasVehicle = Boolean(vehicleMake && vehicleModel && vehiclePlate);
    const isDriver =
      body.isDriver !== undefined
        ? Boolean(body.isDriver) || hasVehicle
        : currentUser.isDriver || hasVehicle;
    const idVerified =
      body.idVerified !== undefined
        ? Boolean(body.idVerified)
        : currentUser.idVerified;
    const licenseVerified =
      body.licenseVerified !== undefined
        ? Boolean(body.licenseVerified)
        : currentUser.licenseVerified || hasVehicle;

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

    const updated = await updateUserProfile(currentUser.id, {
      name,
      phone,
      bio,
      isDriver,
      idVerified,
      licenseVerified,
      vehicleMake,
      vehicleModel,
      vehicleColor,
      vehiclePlate,
    });

    return NextResponse.json({
      currentUser: updated,
      users: await listUsers(),
    });
  } catch (err) {
    console.error('PATCH /api/users failed:', err);
    return NextResponse.json(
      { error: 'Failed to update profile' },
      { status: 500 }
    );
  }
}
