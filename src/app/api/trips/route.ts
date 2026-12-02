import { NextResponse } from 'next/server';
import { getDriverPassInfo } from '@/lib/billing';
import {
  createTrip,
  getUserById,
  grantDriverTrialIfEligible,
  listTrips,
  updateInlineDriverVehicle,
} from '@/lib/db';
import { getTownCoords } from '@/lib/location';
import { publishTripToFacebookAsync } from '@/lib/facebook';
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

    const trips = await listTrips(filters);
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
        { error: 'Please register a profile first on the Profile page.' },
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
            'Your driver membership has expired. Choose the R100 Monthly Pass or R30 7-Day Pass on the Billing page to post lifts.',
          code: 'PASS_REQUIRED',
        },
        { status: 402 }
      );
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

    const trip = await createTrip({
      driverId: currentUser.id,
      origin,
      destination,
      tripDate,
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
      shareToFacebook,
    });

    publishTripToFacebookAsync(trip);

    return NextResponse.json({ trip }, { status: 201 });
  } catch (err) {
    console.error('POST /api/trips failed:', err);
    return NextResponse.json({ error: 'Failed to create trip' }, { status: 500 });
  }
}
