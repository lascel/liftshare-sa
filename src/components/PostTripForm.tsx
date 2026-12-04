'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Car,
  CheckCircle2,
  CreditCard,
  Fuel,
  Info,
  LocateFixed,
  MapPin,
  Repeat,
  ShieldAlert,
} from 'lucide-react';
import { LocationMap } from '@/components/LocationMap';
import {
  findNearestTown,
  getLandmarksForTown,
  getTownCoords,
} from '@/lib/location';
import { getDriverPassInfo, TRIAL_MAX_ACTIVE_TRIPS } from '@/lib/passInfo';
import {
  getCorridorGuideline,
  getRelativeIsoDate,
  R62_TOWNS,
} from '@/lib/towns';
import type { User } from '@/lib/types';

interface PostTripFormProps {
  currentUser: User;
  activeTripsCount?: number;
}

const WEEKDAY_LABELS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

function buildRecurringDates(
  startIso: string,
  mode: 'none' | 'weekdays' | 'custom',
  weeks: 1 | 2,
  customDays: number[]
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return [];
  if (mode === 'none') return [startIso];

  const allowedDays =
    mode === 'weekdays' ? new Set([1, 2, 3, 4, 5]) : new Set(customDays);
  const [y, m, d] = startIso.split('-').map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d));
  const dates: string[] = [startIso];
  const horizonDays = weeks * 7;

  for (let offset = 1; offset < horizonDays && dates.length < 10; offset += 1) {
    const dt = new Date(startUtc.getTime() + offset * 86400000);
    if (allowedDays.has(dt.getUTCDay())) {
      dates.push(dt.toISOString().slice(0, 10));
    }
  }
  return dates;
}

export function PostTripForm({ currentUser, activeTripsCount = 0 }: PostTripFormProps) {
  const router = useRouter();

  const [origin, setOrigin] = useState('Montagu');
  const [destination, setDestination] = useState('Robertson');
  const [tripDate, setTripDate] = useState(getRelativeIsoDate(0));
  const [departureTime, setDepartureTime] = useState('07:00');
  const [isReturn, setIsReturn] = useState(true);
  const [returnTime, setReturnTime] = useState('17:00');
  const [totalSeats, setTotalSeats] = useState(3);
  const [pricingMode, setPricingMode] = useState<'fixed' | 'negotiable'>('fixed');
  const [priceOneWay, setPriceOneWay] = useState('50');
  const [priceReturn, setPriceReturn] = useState('90');
  const [pickupPoint, setPickupPoint] = useState('Montagu Spar parking');
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>({
    lat: -33.7875,
    lng: 20.1205,
  });
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>({
    lat: -33.8034,
    lng: 19.8853,
  });
  const [customPin, setCustomPin] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [repeatMode, setRepeatMode] = useState<'none' | 'weekdays' | 'custom'>('none');
  const [repeatWeeks, setRepeatWeeks] = useState<1 | 2>(1);
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]);
  const [shareToFacebook, setShareToFacebook] = useState(true);
  const [nltaAccepted, setNltaAccepted] = useState(true);

  const needsVehicle = !currentUser.vehiclePlate;
  const [vehicleMake, setVehicleMake] = useState(currentUser.vehicleMake ?? '');
  const [vehicleModel, setVehicleModel] = useState(currentUser.vehicleModel ?? '');
  const [vehicleColor, setVehicleColor] = useState(currentUser.vehicleColor ?? '');
  const [vehiclePlate, setVehiclePlate] = useState(currentUser.vehiclePlate ?? '');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passRequired, setPassRequired] = useState(false);

  const passInfo = useMemo(() => getDriverPassInfo(currentUser), [currentUser]);
  const isPassExpired = currentUser.isDriver && currentUser.trialUsed && !passInfo.isActive;
  const scheduledDates = useMemo(
    () => buildRecurringDates(tripDate, repeatMode, repeatWeeks, customDays),
    [tripDate, repeatMode, repeatWeeks, customDays]
  );

  function toggleCustomDay(day: number) {
    setCustomDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  const guideline = useMemo(
    () => getCorridorGuideline(origin, destination),
    [origin, destination]
  );

  const originLandmarks = useMemo(() => getLandmarksForTown(origin), [origin]);

  useEffect(() => {
    if (!customPin) {
      const c = getTownCoords(origin);
      if (c) setPickupCoords(c);
    }
  }, [origin, customPin]);

  useEffect(() => {
    const c = getTownCoords(destination);
    if (c) setDestCoords(c);
  }, [destination]);

  function swapTowns() {
    setCustomPin(false);
    setOrigin(destination);
    setDestination(origin);
  }

  function useCurrentGpsForPickup() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMsg('GPS is not supported on this browser.');
      return;
    }
    setLocating(true);
    setGeoMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const nearest = findNearestTown(latitude, longitude);
        setPickupCoords({ lat: latitude, lng: longitude });
        setCustomPin(true);
        if (nearest.distanceKm <= 35) {
          setOrigin(nearest.town);
        }
        setPickupPoint(`GPS Pickup Pin (near ${nearest.town})`);
        setGeoMsg(`GPS pin locked near ${nearest.town}. Drag the map pin to adjust.`);
        setLocating(false);
      },
      () => {
        setGeoMsg('Could not access GPS. Tap the map below to set your pickup pin.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!nltaAccepted) {
      setError('Please confirm that this trip is a non-commercial fuel cost-sharing lift.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin,
          destination,
          tripDate,
          departureTime,
          isReturn,
          returnTime: isReturn ? returnTime : null,
          totalSeats,
          pricingMode,
          priceOneWay: pricingMode === 'fixed' ? Number(priceOneWay) : null,
          priceReturn:
            pricingMode === 'fixed' && isReturn && priceReturn
              ? Number(priceReturn)
              : null,
          pickupPoint,
          pickupLat: pickupCoords?.lat ?? null,
          pickupLng: pickupCoords?.lng ?? null,
          destLat: destCoords?.lat ?? null,
          destLng: destCoords?.lng ?? null,
          notes,
          recurringDates: scheduledDates,
          shareToFacebook,
          termsAccepted: nltaAccepted,
          vehicleMake: needsVehicle ? vehicleMake : undefined,
          vehicleModel: needsVehicle ? vehicleModel : undefined,
          vehicleColor: needsVehicle ? vehicleColor : undefined,
          vehiclePlate: needsVehicle ? vehiclePlate : undefined,
        }),
      });

      const data = (await res.json()) as {
        trip?: { id: string };
        createdCount?: number;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.trip) {
        if (res.status === 402 || data.code === 'PASS_REQUIRED') {
          setPassRequired(true);
        }
        setError(data.error ?? 'Could not post trip. Please check all fields.');
        return;
      }

      window.dispatchEvent(new Event('liftshare:session-updated'));
      const createdSuffix =
        data.createdCount && data.createdCount > 1 ? `?created=${data.createdCount}` : '';
      router.push(`/trips/${data.trip.id}${createdSuffix}`);
      router.refresh();
    } catch {
      setError('Network error while posting trip.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-4">
        <div>
          <h1 className="text-lg font-bold text-zinc-900">Post an Upcoming Trip</h1>
          <p className="text-xs text-zinc-500">
            Posting as <strong className="text-zinc-800">{currentUser.name}</strong>
          </p>
        </div>

        {/* Driver Pass Banner */}
        {isPassExpired || passRequired ? (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
            <div className="text-xs font-bold text-amber-950">
              Driver Pass Required to Publish Lifts
            </div>
            <p className="text-xs text-amber-900">
              Your 7-day free driver pass or previous pass has expired, so your status changed to Passenger. Choose the{' '}
              <strong>R80 Monthly Unlimited Pass (30 days)</strong> or{' '}
              <strong>R30 7-Day Pass</strong> to restore Driver status immediately on payment.
            </p>
            <Link
              href="/billing"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Activate R80 / R30 Driver Pass
            </Link>
          </div>
        ) : passInfo.isActive ? (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-brand-50 border border-brand-200 text-xs">
            <span className="text-brand-900 font-medium">
              <strong>{passInfo.planLabel}</strong> · {passInfo.daysLeft} day
              {passInfo.daysLeft === 1 ? '' : 's'} left
              {passInfo.status === 'trial'
                ? ` · ${activeTripsCount} / ${TRIAL_MAX_ACTIVE_TRIPS} active trial lifts used`
                : ' · Unlimited lifts'}
            </span>
            <Link href="/billing" className="font-semibold text-brand-700 hover:underline">
              {passInfo.status === 'trial' ? 'Upgrade for Unlimited' : 'Manage Pass'}
            </Link>
          </div>
        ) : (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-brand-900">
            First-time drivers get a <strong>7-Day Free Trial</strong> (up to{' '}
            {TRIAL_MAX_ACTIVE_TRIPS} active lifts) when adding their vehicle.
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
            {error}
          </div>
        )}

        {/* Origin & Destination */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Origin Town
            </label>
            <input
              list="post-towns"
              required
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <button
            type="button"
            onClick={swapTowns}
            aria-label="Swap origin and destination"
            className="h-10 w-10 justify-self-center sm:justify-self-auto rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-brand-50 text-zinc-600 hover:text-brand-700 flex items-center justify-center"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Destination Town
            </label>
            <input
              list="post-towns"
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
        </div>

        <datalist id="post-towns">
          {R62_TOWNS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>

        {/* Date, Departure & Return Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Trip Date
            </label>
            <input
              type="date"
              required
              value={tripDate}
              onChange={(e) => setTripDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Departure Time
            </label>
            <input
              type="time"
              required
              value={departureTime}
              onChange={(e) => setDepartureTime(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
        </div>

        {/* Repeat Schedule (Recurring Commute) */}
        <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-zinc-900 inline-flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 text-brand-700" />
              Repeat Schedule (Commuters &amp; Lift Clubs)
            </span>
            <span className="text-[11px] font-semibold text-brand-800">
              {scheduledDates.length} trip{scheduledDates.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-xl bg-white border border-zinc-200 text-xs">
            {(
              [
                { id: 'none', label: 'Once-off' },
                { id: 'weekdays', label: 'Mon–Fri' },
                { id: 'custom', label: 'Custom Days' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRepeatMode(opt.id)}
                className={`py-1.5 rounded-lg font-semibold transition ${repeatMode === opt.id
                    ? 'bg-brand-700 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {repeatMode !== 'none' && (
            <div className="space-y-2 pt-1">
              {repeatMode === 'custom' && (
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((wd) => {
                    const selected = customDays.includes(wd.day);
                    return (
                      <button
                        key={wd.day}
                        type="button"
                        onClick={() => toggleCustomDay(wd.day)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${selected
                            ? 'bg-brand-700 text-white border-brand-700'
                            : 'bg-white text-zinc-700 border-zinc-200'
                          }`}
                      >
                        {wd.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand-700" />
                  <span>Repeat duration:</span>
                  {([1, 2] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setRepeatWeeks(w)}
                      className={`px-2 py-0.5 rounded-md font-semibold border ${repeatWeeks === w
                          ? 'bg-brand-50 border-brand-600 text-brand-800'
                          : 'bg-white border-zinc-200 text-zinc-700'
                        }`}
                    >
                      {w} week{w > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
                <span className="truncate">
                  Dates: {scheduledDates.join(', ')}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-zinc-900">
                Offering a Return Trip?
              </div>
              <div className="text-xs text-zinc-600">
                Show both departure and return times (e.g. 07:00 out, 17:00 back)
              </div>
            </div>
            <input
              type="checkbox"
              checked={isReturn}
              onChange={(e) => setIsReturn(e.target.checked)}
              className="w-5 h-5 rounded border-amber-400 text-brand-700 focus:ring-brand-600"
            />
          </label>

          {isReturn && (
            <div>
              <label className="block text-xs font-semibold text-amber-950 mb-1">
                Return Time ({destination || 'Destination'} → {origin || 'Origin'})
              </label>
              <input
                type="time"
                required={isReturn}
                value={returnTime}
                onChange={(e) => setReturnTime(e.target.value)}
                className="w-full sm:w-48 h-10 px-3 rounded-xl border border-amber-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          )}
        </div>

        {/* Seats & Pricing */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Available Seats
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setTotalSeats(num)}
                  className={`flex-1 h-10 rounded-xl border text-sm font-bold transition ${totalSeats === num
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                    }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-700 mb-1">
              Fuel Contribution
            </span>
            <div className="grid grid-cols-2 p-1 rounded-xl bg-zinc-100 h-10">
              <button
                type="button"
                onClick={() => setPricingMode('fixed')}
                className={`rounded-lg text-xs font-semibold transition ${pricingMode === 'fixed'
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-zinc-600'
                  }`}
              >
                Fixed Amount
              </button>
              <button
                type="button"
                onClick={() => setPricingMode('negotiable')}
                className={`rounded-lg text-xs font-semibold transition ${pricingMode === 'negotiable'
                    ? 'bg-white text-amber-800 shadow-sm'
                    : 'text-zinc-600'
                  }`}
              >
                Discuss in Chat
              </button>
            </div>
          </div>
        </div>

        {guideline && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-brand-50 border border-brand-100 text-xs text-brand-900">
            <Fuel className="w-4 h-4 text-brand-700 shrink-0 mt-0.5" />
            <div>
              <strong>
                {origin} ↔ {destination} (~{guideline.distanceKm} km):
              </strong>{' '}
              Suggested AA-aligned fuel share is{' '}
              <strong>
                R{guideline.oneWayMin}–R{guideline.oneWayMax}
              </strong>{' '}
              one-way
              {isReturn
                ? ` or R${guideline.returnMin}–R${guideline.returnMax} return`
                : ''}
              .
            </div>
          </div>
        )}

        {pricingMode === 'fixed' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                One-Way Fuel Share (ZAR / seat)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-zinc-500">
                  R
                </span>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  required
                  value={priceOneWay}
                  onChange={(e) => setPriceOneWay(e.target.value)}
                  className="w-full h-10 pl-7 pr-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            {isReturn && (
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Return Fuel Share (ZAR / seat)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-zinc-500">
                    R
                  </span>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    value={priceReturn}
                    onChange={(e) => setPriceReturn(e.target.value)}
                    placeholder="e.g. 90"
                    className="w-full h-10 pl-7 pr-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pickup Point + Interactive Map Pin */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-zinc-700">
              Pickup Point &amp; Map Pin
            </label>
            <button
              type="button"
              disabled={locating}
              onClick={useCurrentGpsForPickup}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold transition"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {locating ? 'Getting GPS...' : 'Use My GPS'}
            </button>
          </div>

          <input
            type="text"
            value={pickupPoint}
            onChange={(e) => setPickupPoint(e.target.value)}
            placeholder="e.g. Montagu Spar parking, Engen Garage"
            className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
          />

          {originLandmarks.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-strip pb-1.5 whitespace-nowrap">
              {originLandmarks.map((lm) => (
                <button
                  key={lm.name}
                  type="button"
                  onClick={() => {
                    setPickupPoint(lm.name);
                    setPickupCoords({ lat: lm.lat, lng: lm.lng });
                    setCustomPin(true);
                    setGeoMsg(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition shrink-0 ${pickupPoint === lm.name
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-brand-300'
                    }`}
                >
                  <MapPin className="w-3 h-3" />
                  {lm.name}
                </button>
              ))}
            </div>
          )}

          {geoMsg && (
            <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
              {geoMsg}
            </div>
          )}

          <LocationMap
            mode="picker"
            heightClass="h-52"
            pickup={
              pickupCoords
                ? { ...pickupCoords, label: pickupPoint || origin || 'Pickup' }
                : null
            }
            destination={
              destCoords ? { ...destCoords, label: destination || 'Destination' } : null
            }
            onPick={(lat, lng) => {
              setPickupCoords({ lat, lng });
              setCustomPin(true);
            }}
          />
          <div className="text-[11px] text-zinc-500 flex items-center justify-between">
            <span>Tap anywhere on the map or drag the green pin to set exact pickup spot.</span>
            {pickupCoords && (
              <span className="font-mono text-[10px]">
                {pickupCoords.lat.toFixed(4)}, {pickupCoords.lng.toFixed(4)}
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1">
            Trip Notes (optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Luggage space, drop-off flexibility along your route, etc."
            className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
        </div>

        {/* Vehicle Info (shown inline if needed, or summary if already registered) */}
        {needsVehicle ? (
          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
              <Car className="w-4 h-4 text-brand-700" />
              Add Your Vehicle Details (Required to Post)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={vehicleMake}
                onChange={(e) => setVehicleMake(e.target.value)}
                placeholder="Make (e.g. Toyota)"
                className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs"
              />
              <input
                required
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                placeholder="Model (e.g. Corolla)"
                className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs"
              />
              <input
                required
                value={vehicleColor}
                onChange={(e) => setVehicleColor(e.target.value)}
                placeholder="Colour (e.g. White)"
                className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs"
              />
              <input
                required
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                placeholder="Plate (e.g. CEY 4821)"
                className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs uppercase"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs">
            <div className="flex items-center gap-2 text-zinc-700">
              <Car className="w-4 h-4 text-brand-700" />
              <span>
                <strong>
                  {currentUser.vehicleColor} {currentUser.vehicleMake}{' '}
                  {currentUser.vehicleModel}
                </strong>{' '}
                · {currentUser.vehiclePlate}
              </span>
            </div>
            <CheckCircle2 className="w-4 h-4 text-brand-600" />
          </div>
        )}

        {/* Facebook Page Sharing Opt-In */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer">
          <input
            type="checkbox"
            checked={shareToFacebook}
            onChange={(e) => setShareToFacebook(e.target.checked)}
            className="mt-0.5 rounded border-blue-300 text-brand-700 focus:ring-brand-600"
          />
          <span className="text-xs text-blue-950 leading-relaxed">
            <strong className="block">
              Share to LiftShare SA Facebook Page
            </strong>
            Automatically posts route, time, open seats, fuel share &amp; app link
            to our Facebook Page. Your phone number &amp; license plate stay private
            (POPIA protected).
          </span>
        </label>

        {/* NLTA & CPA Section 49 Declaration */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={nltaAccepted}
            onChange={(e) => setNltaAccepted(e.target.checked)}
            className="mt-0.5 rounded border-amber-400 text-brand-700 focus:ring-brand-600"
          />
          <span className="text-xs text-zinc-700 leading-relaxed">
            <strong className="text-zinc-900 inline-flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-800" />
              Cost-Sharing &amp; Own-Risk Declaration (NLTA s69 &amp; CPA s49):
            </strong>{' '}
            I confirm I am already undertaking this private trip as a bona fide lift-club
            driver recovering shared fuel/running costs without profit, and I accept the{' '}
            <Link href="/terms" className="text-brand-700 font-semibold underline">
              Terms of Use &amp; Platform Disclaimer
            </Link>{' '}
            (LiftShare SA is an introduction noticeboard only and does not verify,
            insure, or operate any trip).
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
        >
          {submitting
            ? 'Publishing Lift...'
            : scheduledDates.length > 1
              ? `Publish ${scheduledDates.length} Recurring Trips`
              : 'Publish Trip to Feed'}
        </button>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
          <Info className="w-3.5 h-3.5" />
          <span>Passengers message you in-app before you confirm their seat.</span>
        </div>
      </div>
    </form>
  );
}
