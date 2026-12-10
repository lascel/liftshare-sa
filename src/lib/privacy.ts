import { getTownCoords } from './location';
import type { RideRequestWithDetails, TripWithDriver, User } from './types';

export function formatPublicDriverName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Driver';
  const first = parts[0];
  const nextInitial = parts[1]?.[0]?.toUpperCase();
  return nextInitial ? `${first} ${nextInitial}.` : first;
}

export function sanitizeTripForViewer(
  trip: TripWithDriver,
  opts: { viewerId?: string | null; isConfirmedPassenger?: boolean } = {}
): TripWithDriver {
  const unlocked = Boolean(
    opts.viewerId &&
      (opts.viewerId === trip.driverId || opts.isConfirmedPassenger)
  );

  if (unlocked) {
    return {
      ...trip,
      exactPickupUnlocked: true,
    };
  }

  const townCoords = getTownCoords(trip.origin);
  return {
    ...trip,
    pickupPoint: `${trip.origin} area (exact pickup shared after booking confirmation)`,
    pickupLat: townCoords ? townCoords.lat : null,
    pickupLng: townCoords ? townCoords.lng : null,
    exactPickupUnlocked: false,
    driver: {
      ...trip.driver,
      name: formatPublicDriverName(trip.driver.name),
      phone: '',
      vehiclePlate: null,
    },
  };
}

export function sanitizeUserSummaryForCounterpart(
  user: User,
  unlocked: boolean
): User {
  if (unlocked) return user;
  return {
    ...user,
    name: formatPublicDriverName(user.name),
    phone: '',
    email: null,
    googleLinked: false,
    vehiclePlate: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
  };
}

export function sanitizeRequestForViewer(
  req: RideRequestWithDetails,
  viewerId: string
): RideRequestWithDetails {
  const isDriver = req.trip.driverId === viewerId;
  const isConfirmedPassenger =
    req.status === 'confirmed' && req.passengerId === viewerId;
  const isConfirmed = req.status === 'confirmed';

  return {
    ...req,
    trip: sanitizeTripForViewer(req.trip, {
      viewerId,
      isConfirmedPassenger,
    }),
    passenger:
      isDriver && !isConfirmed
        ? sanitizeUserSummaryForCounterpart(req.passenger, false)
        : req.passenger,
  };
}

export function formatSaWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('27') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length >= 10) return `27${digits.slice(1)}`;
  return digits;
}
