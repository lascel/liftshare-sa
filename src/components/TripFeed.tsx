'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Car,
  ChevronRight,
  Clock,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { LocationMap } from '@/components/LocationMap';
import { findNearestTown, formatDistanceKm } from '@/lib/location';
import {
  formatTripDate,
  getRelativeIsoDate,
  QUICK_CORRIDORS,
  R62_TOWNS,
} from '@/lib/towns';
import type { TripWithDriver } from '@/lib/types';

interface TripFeedProps {
  initialTrips: TripWithDriver[];
}

export function TripFeed({ initialTrips }: TripFeedProps) {
  const [trips, setTrips] = useState<TripWithDriver[]>(initialTrips);
  const [loading, setLoading] = useState(false);

  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState('');
  const [tripType, setTripType] = useState<'all' | 'one_way' | 'return'>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [sort, setSort] = useState<'soonest' | 'price_asc' | 'seats_desc' | 'nearest'>('soonest');
  const [searchText, setSearchText] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    nearestTown: string;
    nearestKm: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [showDriverBanner, setShowDriverBanner] = useState(true);

  const todayIso = useMemo(() => getRelativeIsoDate(0), []);
  const tomorrowIso = useMemo(() => getRelativeIsoDate(1), []);

  const hasActiveFilters = Boolean(
    origin ||
      destination ||
      date ||
      tripType !== 'all' ||
      !onlyAvailable ||
      sort !== 'soonest' ||
      searchText ||
      userLocation
  );

  const fetchTrips = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (origin.trim()) params.set('origin', origin.trim());
      if (destination.trim()) params.set('destination', destination.trim());
      if (date.trim()) params.set('date', date.trim());
      if (tripType !== 'all') params.set('tripType', tripType);
      if (onlyAvailable) params.set('onlyAvailable', 'true');
      if (sort !== 'soonest') params.set('sort', sort);
      if (searchText.trim()) params.set('q', searchText.trim());
      if (userLocation) {
        params.set('lat', String(userLocation.lat));
        params.set('lng', String(userLocation.lng));
      }

      const res = await fetch(`/api/trips?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { trips: TripWithDriver[] };
        setTrips(data.trips);
      }
    } finally {
      setLoading(false);
    }
  }, [origin, destination, date, tripType, onlyAvailable, sort, searchText, userLocation]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTrips();
    }, 120);
    return () => clearTimeout(timer);
  }, [fetchTrips]);

  function swapRoute() {
    setOrigin(destination);
    setDestination(origin);
  }

  function resetFilters() {
    setOrigin('');
    setDestination('');
    setDate('');
    setTripType('all');
    setOnlyAvailable(true);
    setSort('soonest');
    setSearchText('');
    setUserLocation(null);
    setGeoError(null);
  }

  function detectLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('GPS location is not supported in this browser.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const nearest = findNearestTown(latitude, longitude);
        setUserLocation({
          lat: latitude,
          lng: longitude,
          nearestTown: nearest.town,
          nearestKm: nearest.distanceKm,
        });
        setSort('nearest');
        setLocating(false);
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access denied. Please allow GPS or pick a town manually.'
            : 'Could not read your GPS coordinates.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function applyCorridor(orig: string, dest: string) {
    if (origin === orig && destination === dest) {
      setOrigin('');
      setDestination('');
    } else {
      setOrigin(orig);
      setDestination(dest);
    }
  }

  return (
    <div className="space-y-4">
      {/* Driver Recruitment Banner */}
      {showDriverBanner && (
        <section className="relative rounded-2xl bg-gradient-to-r from-brand-800 via-brand-700 to-emerald-700 text-white p-4 shadow-sm border border-brand-900/20">
          <button
            type="button"
            onClick={() => setShowDriverBanner(false)}
            aria-label="Dismiss driver banner"
            className="absolute top-3 right-3 p-1 rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="pr-7 space-y-2.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 text-[11px] font-bold">
              <Car className="w-3.5 h-3.5" />
              7-Day Free Driver Pass · R80/mo Unlimited or R30/7d
            </div>

            <div>
              <h2 className="text-base font-bold leading-snug">
                Driving with empty seats? Share your trip &amp; split petrol!
              </h2>
              <p className="text-xs text-emerald-100/95 mt-0.5 leading-relaxed">
                Register as a verified car owner to post your trips across South
                Africa, split fuel costs with commuters, and keep 100% of fuel
                contributions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Link
                href="/profile?register=driver#register-driver"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-brand-800 hover:bg-amber-50 text-xs font-bold shadow-sm transition"
              >
                Register as a Driver
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/billing"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition"
              >
                View Driver Passes
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Card */}
      <section className="bg-white rounded-2xl shadow-sm border border-zinc-200/80 p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-zinc-900 tracking-tight">
              Find a Lift Across South Africa
            </h1>
            <p className="text-xs text-zinc-500">
              Verified local car owners splitting fuel costs
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={locating}
              onClick={detectLocation}
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition ${
                userLocation
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-brand-300 hover:text-brand-700'
              }`}
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {locating ? 'Locating...' : userLocation ? 'GPS On' : 'Near Me'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 px-2.5 py-1.5 rounded-lg bg-brand-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {geoError && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {geoError}
          </div>
        )}

        {userLocation && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-blue-950">
            <div className="flex items-center gap-1.5">
              <LocateFixed className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>
                GPS active · Nearest town: <strong>{userLocation.nearestTown}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {origin.toLowerCase() !== userLocation.nearestTown.toLowerCase() && (
                <button
                  type="button"
                  onClick={() => setOrigin(userLocation.nearestTown)}
                  className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-semibold text-[11px]"
                >
                  From {userLocation.nearestTown}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUserLocation(null);
                  if (sort === 'nearest') setSort('soonest');
                }}
                className="text-[11px] font-semibold text-blue-700 hover:underline"
              >
                Clear GPS
              </button>
            </div>
          </div>
        )}

        {/* Route Inputs: From <-> To */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
          <div className="min-w-0">
            <label
              htmlFor="filter-origin"
              className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1"
            >
              From
            </label>
            <input
              id="filter-origin"
              list="r62-towns-list"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Any town (e.g. Montagu)"
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={swapRoute}
            aria-label="Swap From and To towns"
            className="h-10 w-10 justify-self-center sm:justify-self-auto rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-brand-50 hover:border-brand-200 text-zinc-600 hover:text-brand-700 flex items-center justify-center transition"
            title="Swap route direction"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <label
              htmlFor="filter-destination"
              className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1"
            >
              To
            </label>
            <input
              id="filter-destination"
              list="r62-towns-list"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Any town (e.g. Robertson)"
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
            />
          </div>
        </div>

        <datalist id="r62-towns-list">
          {R62_TOWNS.map((town) => (
            <option key={town} value={town} />
          ))}
        </datalist>

        {/* Date + Trip Type Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="filter-date"
                className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              >
                Date
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDate('')}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                    date === ''
                      ? 'bg-brand-700 text-white'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  Any
                </button>
                <button
                  type="button"
                  onClick={() => setDate(todayIso)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                    date === todayIso
                      ? 'bg-brand-700 text-white'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDate(tomorrowIso)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                    date === tomorrowIso
                      ? 'bg-brand-700 text-white'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  Tomorrow
                </button>
              </div>
            </div>
            <div className="relative">
              <Calendar className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="filter-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
              Trip Type
            </span>
            <div className="grid grid-cols-3 p-1 rounded-xl bg-zinc-100 h-10">
              {(
                [
                  { value: 'all', label: 'All' },
                  { value: 'one_way', label: 'One-Way' },
                  { value: 'return', label: 'Return' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTripType(opt.value)}
                  className={`rounded-lg text-xs font-semibold transition ${
                    tripType === opt.value
                      ? 'bg-white text-brand-800 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Corridors + Keyword Search */}
        <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-strip pb-1.5 whitespace-nowrap pt-0.5">
          {QUICK_CORRIDORS.map((preset) => {
            const active =
              origin.toLowerCase() === preset.origin.toLowerCase() &&
              destination.toLowerCase() === preset.destination.toLowerCase();
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyCorridor(preset.origin, preset.destination)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition shrink-0 ${
                  active
                    ? 'bg-brand-700 text-white border-brand-700'
                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-brand-300'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Search & Sort Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 border-t border-zinc-100">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search pickup spot (Spar, Engen) or driver..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-zinc-200 bg-zinc-50/70 text-xs focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-zinc-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="rounded border-zinc-300 text-brand-700 focus:ring-brand-600"
              />
              <span>Seats open</span>
            </label>

            <div className="flex items-center gap-1 text-zinc-600">
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
              <select
                aria-label="Sort trips"
                value={sort}
                onChange={(e) =>
                  setSort(
                    e.target.value as 'soonest' | 'price_asc' | 'seats_desc' | 'nearest'
                  )
                }
                className="h-8 pl-2 pr-6 rounded-lg border border-zinc-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="soonest">Soonest</option>
                <option value="nearest" disabled={!userLocation}>
                  Nearest pickup
                </option>
                <option value="price_asc">Lowest contribution</option>
                <option value="seats_desc">Most seats</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Result Count + List/Map Toggle */}
      <div className="flex items-center justify-between gap-2 px-1 text-xs text-zinc-600">
        <span>
          {loading
            ? 'Updating rides...'
            : `Showing ${trips.length} upcoming lift${trips.length === 1 ? '' : 's'}`}
        </span>
        <div className="inline-flex p-0.5 rounded-lg bg-zinc-200/80">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
              viewMode === 'list' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
              viewMode === 'map' ? 'bg-white text-brand-800 shadow-sm' : 'text-zinc-600'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            Map
          </button>
        </div>
      </div>

      {/* Trip Cards or Map View */}
      {viewMode === 'map' ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-3 space-y-2 shadow-sm">
          <LocationMap
            mode="feed"
            heightClass="h-[52dvh] min-h-[260px] max-h-[460px]"
            trips={trips}
            userLocation={
              userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : null
            }
          />
          <p className="text-[11px] text-zinc-500 text-center">
            Tap any green pickup pin on the map to preview departure time, fuel share &amp; seats.
          </p>
        </div>
      ) : trips.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900 text-base">
              No matching lifts found
            </h2>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              Try clearing your filters, switching the route direction, or post this
              trip yourself if you are driving.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Show all lifts
            </button>
            <Link
              href="/post"
              className="px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-semibold hover:bg-brand-800"
            >
              + Post a Ride
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {trips.map((trip) => {
            const isFull = trip.seatsAvailable <= 0;
            const vehicleSummary = [
              trip.driver.vehicleColor,
              trip.driver.vehicleMake,
              trip.driver.vehicleModel,
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <Link
                key={trip.id}
                href={`/trips/${trip.id}`}
                className="block bg-white rounded-2xl border border-zinc-200/90 hover:border-brand-300 shadow-sm hover:shadow transition p-4 space-y-3"
              >
                {/* Top Row: Date + Trip Type + Fee */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-800">
                      <Calendar className="w-3 h-3 text-brand-700" />
                      {formatTripDate(trip.tripDate)}
                    </span>
                    {trip.isReturn ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900">
                        <ArrowLeftRight className="w-3 h-3" />
                        Return Trip
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-brand-800">
                        <ArrowRight className="w-3 h-3" />
                        One-Way
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        isFull
                          ? 'bg-zinc-200 text-zinc-600'
                          : trip.seatsAvailable === 1
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-brand-50 text-brand-800'
                      }`}
                    >
                      {isFull
                        ? 'Full'
                        : `${trip.seatsAvailable} of ${trip.totalSeats} seat${
                            trip.seatsAvailable === 1 ? '' : 's'
                          } left`}
                    </span>
                  </div>

                  <div className="text-right shrink-0">
                    {trip.pricingMode === 'fixed' && trip.priceOneWay ? (
                      <div>
                        <div className="text-base font-bold text-brand-800 leading-tight">
                          R{trip.priceOneWay}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {trip.isReturn && trip.priceReturn
                            ? `R${trip.priceReturn} return`
                            : 'one-way share'}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-xs font-bold text-ochre-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">
                          Negotiable
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          Agree in chat
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Route & Times */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-base font-bold text-zinc-900">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="text-brand-700 font-extrabold tabular-nums">
                        {trip.departureTime}
                      </span>
                      <span>{trip.origin}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>{trip.destination}</span>
                  </div>

                  {trip.isReturn && trip.returnTime && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-50/90 border border-amber-200/70 px-2.5 py-1 rounded-lg">
                      <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        Return at <strong className="tabular-nums">{trip.returnTime}</strong> ({trip.destination} → {trip.origin})
                      </span>
                    </div>
                  )}

                  {trip.pickupPoint && (
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span className="truncate">Pickup: {trip.pickupPoint}</span>
                      </span>
                      {typeof trip.distanceKm === 'number' && (
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold text-[11px]">
                          {formatDistanceKm(trip.distanceKm)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Driver & Vehicle Footer */}
                <div className="pt-2.5 border-t border-zinc-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-800 font-bold text-xs flex items-center justify-center shrink-0">
                      {trip.driver.name
                        .split(' ')
                        .slice(0, 2)
                        .map((n) => n[0])
                        .join('')}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 truncate">
                        <span className="truncate">{trip.driver.name}</span>
                        {(trip.driver.idVerified || trip.driver.licenseVerified) && (
                          <ShieldCheck
                            className="w-3.5 h-3.5 text-brand-600 shrink-0"
                            aria-label="ID & License Verified"
                          />
                        )}
                        <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold shrink-0">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                          {trip.driver.rating.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        {vehicleSummary || 'Private vehicle'}
                        {trip.exactPickupUnlocked && trip.driver.vehiclePlate
                          ? ` · ${trip.driver.vehiclePlate}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 shrink-0">
                    View
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Floating Post a Ride CTA */}
      <Link
        href="/post"
        className="fixed bottom-20 md:bottom-6 right-4 md:right-8 z-20 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-brand-700 hover:bg-brand-800 text-white font-semibold text-sm shadow-lg shadow-brand-900/20 transition"
      >
        <Plus className="w-4 h-4" />
        <span>Post a Ride</span>
      </Link>
    </div>
  );
}
