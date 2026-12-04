import { NextResponse } from 'next/server';
import { getDriverPassInfo, TRIAL_MAX_ACTIVE_TRIPS } from '@/lib/passInfo';
import {
  countActiveTripsForDriver,
  createTrip,
  getUserById,
  grantDriverTrialIfEligible,
  isIdentifierBanned,
  listConfirmedTripIdsForPassenger,
  listTrips,
  updateInlineDriverVehicle,
} from '@/lib/db';
import { publishTripToFacebookAsync } from '@/lib/facebook';
import { getTownCoords } from '@/lib/location';
import { sanitizeTripForViewer } from '@/lib/privacy';
import { getOptionalCurrentUser } from '@/lib/session';
import type { PricingMode, TripFilters } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseCoord(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tripTypeParam = searchParams.get('tripType');
    const sortParam = searchParams.get('sort');
    const lat = parseCoord(searchParams.get('lat'), -90, 90) ?? undefined;
    const lng = parseCoord(searchParams.get('lng'), -180, 180) ?? undefined;

    const filters: TripFilters = {
      origin: searchParams.get('origin') ?? undefined,
      destination: searchParams.get('destination') ?? undefined,
      date: searchParams.get('date') ?? undefined,
      tripType:
        tripTypeParam === 'one_way' || tripTypeParam === 'return'
          ? tripTypeParam
          : 'all',
      onlyAvailable: searchParams.get('onlyAvailable') === 'true',
      sort:
        sortParam === 'price_asc' ||
        sortParam === 'seats_desc' ||
        sortParam === 'nearest'
          ? sortParam
          : 'soonest',
      q: searchParams.get('q') ?? undefined,
      lat,
      lng,
    };

    const [rawTrips, currentUser] = await Promise.all([
      listTrips(filters),
      getOptionalCurrentUser(),
    ]);
    const confirmedTripIds = currentUser
      ? await listConfirmedTripIdsForPassenger(currentUser.id)
      : new Set<string>();

    const trips = rawTrips.map((t) =>
      sanitizeTripForViewer(t, {
        viewerId: currentUser?.id,
        isConfirmedPassenger: confirmedTripIds.has(t.id),
      })
    );
    return NextResponse.json({ trips });
  } catch (err) {
    console.error('GET /api/trips failed:', err);
    return NextResponse.json({ error: 'Failed to load trips' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please sign in or register first on the Profile page.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as Record<string, unknown>;

    const origin = typeof body.origin === 'string' ? body.origin.trim() : '';
    const destination =
      typeof body.destination === 'string' ? body.destination.trim() : '';
    const tripDate = typeof body.tripDate === 'string' ? body.tripDate.trim() : '';
    const departureTime =
      typeof body.departureTime === 'string' ? body.departureTime.trim() : '';
    const isReturn = Boolean(body.isReturn);
    const returnTime =
      isReturn && typeof body.returnTime === 'string'
        ? body.returnTime.trim()
        : null;
    const totalSeats = Number(body.totalSeats);
    const pricingMode: PricingMode =
      body.pricingMode === 'negotiable' ? 'negotiable' : 'fixed';
    const priceOneWay =
      pricingMode === 'fixed' &&
      body.priceOneWay !== null &&
      body.priceOneWay !== undefined &&
      body.priceOneWay !== ''
        ? Math.round(Number(body.priceOneWay))
        : null;
    const priceReturn =
      pricingMode === 'fixed' &&
      isReturn &&
      body.priceReturn !== null &&
      body.priceReturn !== undefined &&
      body.priceReturn !== ''
        ? Math.round(Number(body.priceReturn))
        : null;
    const pickupPoint =
      typeof body.pickupPoint === 'string' ? body.pickupPoint.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!origin || !destination) {
      return NextResponse.json(
        { error: 'Origin and destination towns are required.' },
        { status: 400 }
      );
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      return NextResponse.json(
        { error: 'Origin and destination cannot be the same town.' },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tripDate)) {
      return NextResponse.json(
        { error: 'Please select a valid trip date.' },
        { status: 400 }
      );
    }
    if (!/^\d{2}:\d{2}$/.test(departureTime)) {
      return NextResponse.json(
        { error: 'Please enter a valid departure time.' },
        { status: 400 }
      );
    }
    if (isReturn && (!returnTime || !/^\d{2}:\d{2}$/.test(returnTime))) {
      return NextResponse.json(
        { error: 'Please enter a valid return time for a return trip.' },
        { status: 400 }
      );
    }
    if (!Number.isInteger(totalSeats) || totalSeats < 1 || totalSeats > 6) {
      return NextResponse.json(
        { error: 'Available seats must be between 1 and 6.' },
        { status: 400 }
      );
    }
    if (pricingMode === 'fixed' && (!priceOneWay || priceOneWay <= 0)) {
      return NextResponse.json(
        { error: 'Please enter a valid fuel contribution amount in Rand.' },
        { status: 400 }
      );
    }

    // Parse & validate recurringDates (max 10 dates including primary tripDate)
    const rawRecurring = Array.isArray(body.recurringDates)
      ? body.recurringDates
      : [];
    const targetDatesSet = new Set<string>([tripDate]);
    for (const item of rawRecurring) {
      if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.trim())) {
        targetDatesSet.add(item.trim());
      }
      if (targetDatesSet.size >= 10) break;
    }
    const targetDates = Array.from(targetDatesSet).sort();

    const vehicleMake =
      typeof body.vehicleMake === 'string' ? body.vehicleMake.trim() : '';
    const vehicleModel =
      typeof body.vehicleModel === 'string' ? body.vehicleModel.trim() : '';
    const vehicleColor =
      typeof body.vehicleColor === 'string' ? body.vehicleColor.trim() : '';
    const vehiclePlate =
      typeof body.vehiclePlate === 'string'
        ? body.vehiclePlate.trim().toUpperCase()
        : '';

    const banCheck = await isIdentifierBanned(
      currentUser.phone,
      vehiclePlate || currentUser.vehiclePlate
    );
    if (banCheck.banned) {
      return NextResponse.json(
        {
          error:
            'Your account or vehicle registration has been restricted from posting trips following a safety review.',
        },
        { status: 403 }
      );
    }

    if (body.termsAccepted !== true) {
      return NextResponse.json(
        {
          error:
            'Please confirm the Terms of Use, Own-Risk Disclaimer & NLTA Section 69 Cost-Sharing Declaration.',
        },
        { status: 400 }
      );
    }

    if (vehicleMake && vehicleModel && vehiclePlate) {
      await updateInlineDriverVehicle(
        currentUser.id,
        vehicleMake,
        vehicleModel,
        vehicleColor,
        vehiclePlate
      );
    } else if (!currentUser.vehiclePlate) {
      return NextResponse.json(
        { error: 'Please add your vehicle details before posting a lift.' },
        { status: 400 }
      );
    } else {
      await grantDriverTrialIfEligible(currentUser.id);
    }

    const freshDriver = (await getUserById(currentUser.id)) ?? currentUser;
    const passInfo = getDriverPassInfo(freshDriver);
    if (!passInfo.isActive) {
      return NextResponse.json(
        {
          error:
            'Your driver membership has expired. Choose the R80 Monthly Pass or R30 7-Day Pass on the Billing page to post lifts.',
          code: 'PASS_REQUIRED',
        },
        { status: 402 }
      );
    }

    if (freshDriver.driverPlan === 'trial') {
      const activeCount = await countActiveTripsForDriver(freshDriver.id);
      if (activeCount + targetDates.length > TRIAL_MAX_ACTIVE_TRIPS) {
        return NextResponse.json(
          {
            error: `Your 7-day free trial includes up to ${TRIAL_MAX_ACTIVE_TRIPS} active lifts (you currently have ${activeCount}). Upgrade to the R80 Monthly Unlimited or R30 7-Day Pass for unlimited trip posting.`,
            code: 'PASS_REQUIRED',
          },
          { status: 402 }
        );
      }
    }

    const originFallback = getTownCoords(origin);
    const destFallback = getTownCoords(destination);
    const pickupLat =
      parseCoord(body.pickupLat, -90, 90) ?? originFallback?.lat ?? null;
    const pickupLng =
      parseCoord(body.pickupLng, -180, 180) ?? originFallback?.lng ?? null;
    const destLat =
      parseCoord(body.destLat, -90, 90) ?? destFallback?.lat ?? null;
    const destLng =
      parseCoord(body.destLng, -180, 180) ?? destFallback?.lng ?? null;

    const shareToFacebook =
      body.shareToFacebook === undefined ? true : Boolean(body.shareToFacebook);

    const createdTrips = [];
    for (let i = 0; i < targetDates.length; i += 1) {
      const created = await createTrip({
        driverId: currentUser.id,
        origin,
        destination,
        tripDate: targetDates[i],
        departureTime,
        isReturn,
        returnTime,
        totalSeats,
        pricingMode,
        priceOneWay,
        priceReturn,
        pickupPoint: pickupPoint || `${origin} Town Centre`,
        pickupLat,
        pickupLng,
        destLat,
        destLng,
        notes,
        shareToFacebook: i === 0 ? shareToFacebook : false,
      });
      createdTrips.push(created);
    }

    if (createdTrips[0] && shareToFacebook) {
      publishTripToFacebookAsync(createdTrips[0]);
    }

    return NextResponse.json(
      {
        trip: createdTrips[0],
        trips: createdTrips,
        createdCount: createdTrips.length,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/trips failed:', err);
    return NextResponse.json({ error: 'Failed to create trip' }, { status: 500 });
  }
}
