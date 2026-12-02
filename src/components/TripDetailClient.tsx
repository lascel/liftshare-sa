'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Navigation,
  Share2,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { LocationMap } from '@/components/LocationMap';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  getTownCoords,
  haversineKm,
} from '@/lib/location';
import { formatTripDate } from '@/lib/towns';
import type {
  RideRequestWithDetails,
  TripOption,
  TripWithDriver,
  User,
} from '@/lib/types';

interface TripDetailClientProps {
  trip: TripWithDriver;
  currentUser: User | null;
  existingRequests: RideRequestWithDetails[];
}

export function TripDetailClient({
  trip,
  currentUser,
  existingRequests,
}: TripDetailClientProps) {
  const router = useRouter();
  const isOwner = Boolean(currentUser && trip.driverId === currentUser.id);
  const myExistingRequest =
    currentUser && !isOwner
      ? existingRequests.find(
          (r) =>
            r.passengerId === currentUser.id &&
            (r.status === 'pending' || r.status === 'confirmed')
        )
      : undefined;

  const [tripOption, setTripOption] = useState<TripOption>(
    trip.isReturn ? 'return' : 'one_way'
  );
  const [seatsRequested, setSeatsRequested] = useState(1);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const vehicleLine = [
    trip.driver.vehicleColor,
    trip.driver.vehicleMake,
    trip.driver.vehicleModel,
  ]
    .filter(Boolean)
    .join(' ');

  const pickupCoords =
    trip.pickupLat !== null && trip.pickupLng !== null
      ? { lat: trip.pickupLat, lng: trip.pickupLng }
      : getTownCoords(trip.origin);
  const destCoords =
    trip.destLat !== null && trip.destLng !== null
      ? { lat: trip.destLat, lng: trip.destLng }
      : getTownCoords(trip.destination);
  const routeKm =
    pickupCoords && destCoords
      ? Math.round(haversineKm(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng))
      : null;

  async function handleShareTrip() {
    const returnPart =
      trip.isReturn && trip.returnTime
        ? ` | Return: ${trip.returnTime}`
        : ' (One-way)';
    const pinLine = pickupCoords
      ? `\nPickup Map: ${buildGoogleMapsPinUrl(pickupCoords.lat, pickupCoords.lng)}`
      : '';
    const summary = `LiftShare SA Trip Safety Info:\nRoute: ${trip.origin} → ${trip.destination}\nDate: ${trip.tripDate} at ${trip.departureTime}${returnPart}\nDriver: ${trip.driver.name} (${trip.driver.phone})\nVehicle: ${vehicleLine}${trip.driver.vehiclePlate ? ` · Plate ${trip.driver.vehiclePlate}` : ''}\nPickup: ${trip.pickupPoint}${pinLine}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: 'LiftShare SA Trip Info', text: summary });
        return;
      }
      await navigator.clipboard.writeText(summary);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 3000);
    } catch {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 3000);
    }
  }

  async function handleRequestSeat(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/trips/${trip.id}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripOption,
          seatsRequested,
          message,
        }),
      });
      const data = (await res.json()) as {
        request?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.request) {
        setError(data.error ?? 'Could not submit seat request.');
        return;
      }

      window.dispatchEvent(new Event('liftshare:session-updated'));
      router.push(`/messages/${data.request.id}`);
      router.refresh();
    } catch {
      setError('Network error while sending request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteTrip() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, { method: 'DELETE' });
      if (res.ok) {
        router.push('/');
        router.refresh();
      } else {
        const d = (await res.json()) as { error?: string };
        setError(d.error ?? 'Could not cancel trip.');
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-brand-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Trip Feed
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          {trip.facebookPostId && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800">
              Shared on FB Page
            </span>
          )}
          <a
            href={
              typeof window !== 'undefined'
                ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`
                : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`/trips/${trip.id}`)}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 hover:bg-blue-100 shadow-sm"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share on Facebook
          </a>
          <button
            type="button"
            onClick={handleShareTrip}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-xs font-semibold text-zinc-700 hover:border-brand-300 hover:text-brand-700 shadow-sm"
          >
            <Share2 className="w-3.5 h-3.5" />
            {shareCopied ? 'Copied Safety Summary!' : 'Share My Trip'}
          </button>
        </div>
      </div>

      {/* Main Trip Card */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-800">
              <Calendar className="w-3.5 h-3.5 text-brand-700" />
              {formatTripDate(trip.tripDate)} ({trip.tripDate})
            </span>
            {trip.isReturn ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900">
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Return Available
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-brand-800">
                One-Way
              </span>
            )}
          </div>

          <div className="text-right">
            {trip.pricingMode === 'fixed' && trip.priceOneWay ? (
              <>
                <div className="text-lg font-bold text-brand-800">
                  R{trip.priceOneWay}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {trip.isReturn && trip.priceReturn
                    ? `R${trip.priceReturn} return`
                    : 'one-way share'}
                </div>
              </>
            ) : (
              <div className="text-xs font-bold text-ochre-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                Negotiable in Chat
              </div>
            )}
          </div>
        </div>

        {/* Route */}
        <div className="p-3.5 rounded-xl bg-stonebg border border-zinc-200/70 space-y-2">
          <div className="flex items-center gap-2 text-lg font-bold text-zinc-900">
            <span className="text-brand-700 tabular-nums">{trip.departureTime}</span>
            <span>{trip.origin}</span>
            <ArrowRight className="w-4 h-4 text-zinc-400" />
            <span>{trip.destination}</span>
          </div>

          {trip.isReturn && trip.returnTime && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              <span>
                Return leg leaves {trip.destination} at{' '}
                <strong className="tabular-nums">{trip.returnTime}</strong>
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-zinc-600">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-brand-700" />
              {trip.pickupPoint || `${trip.origin} Town Centre`}
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 font-semibold text-brand-800">
                <Users className="w-3.5 h-3.5" />
                {trip.seatsAvailable} of {trip.totalSeats} seats open
              </span>
              {pickupCoords && (
                <a
                  href={buildGoogleMapsDirectionsUrl(pickupCoords.lat, pickupCoords.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-700 hover:bg-brand-800 text-white font-semibold text-[11px]"
                >
                  <Navigation className="w-3 h-3" />
                  Navigate to Pickup
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Route & Pickup Map */}
        {(pickupCoords || destCoords) && (
          <div className="space-y-1.5">
            <LocationMap
              mode="route"
              heightClass="h-52"
              pickup={
                pickupCoords
                  ? { ...pickupCoords, label: trip.pickupPoint || trip.origin }
                  : null
              }
              destination={
                destCoords ? { ...destCoords, label: trip.destination } : null
              }
            />
            {routeKm !== null && (
              <div className="text-[11px] text-zinc-500 text-right">
                Direct corridor span ~{routeKm} km (green = pickup, amber = destination)
              </div>
            )}
          </div>
        )}

        {trip.notes && (
          <div className="text-xs text-zinc-700 leading-relaxed bg-zinc-50 rounded-xl p-3 border border-zinc-200/70">
            <strong className="block text-zinc-900 mb-0.5">Driver Notes</strong>
            {trip.notes}
          </div>
        )}

        {/* Driver & Vehicle */}
        <div className="border-t border-zinc-100 pt-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-100 text-brand-800 font-bold text-sm flex items-center justify-center">
                {trip.driver.name
                  .split(' ')
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join('')}
              </div>
              <div>
                <div className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                  {trip.driver.name}
                  {trip.driver.idVerified && (
                    <ShieldCheck className="w-4 h-4 text-brand-600" />
                  )}
                </div>
                <div className="text-xs text-zinc-500 flex items-center gap-2">
                  <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {trip.driver.rating.toFixed(1)}
                  </span>
                  <span>· {trip.driver.ridesCount} lifts shared</span>
                  {trip.driver.licenseVerified && (
                    <span className="text-brand-700 font-medium">· License Verified</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {trip.driver.bio && (
            <p className="text-xs text-zinc-600">{trip.driver.bio}</p>
          )}

          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-700">
            <Car className="w-4 h-4 text-brand-700 shrink-0" />
            <span>
              <strong>{vehicleLine || 'Private vehicle'}</strong>
              {trip.driver.vehiclePlate
                ? ` · Registration: ${trip.driver.vehiclePlate}`
                : ''}
            </span>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
          {error}
        </div>
      )}

      {/* Action Section: Passenger Request vs Driver Management */}
      {isOwner ? (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-sm text-zinc-900">
              Seat Requests for This Trip ({existingRequests.length})
            </h2>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteTrip}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Cancelling...' : 'Cancel Trip'}
            </button>
          </div>

          {existingRequests.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No seat requests yet. Switch to another demo profile (like Zanele) to test requesting a seat on this lift.
            </p>
          ) : (
            <div className="space-y-2">
              {existingRequests.map((req) => (
                <Link
                  key={req.id}
                  href={`/messages/${req.id}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 hover:border-brand-300 transition"
                >
                  <div>
                    <div className="text-xs font-bold text-zinc-900">
                      {req.passenger.name} · {req.seatsRequested} seat(s) (
                      {req.tripOption === 'return' ? 'Return' : 'One-Way'})
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate max-w-[230px]">
                      {req.lastMessage?.body ?? 'Tap to view chat & confirm'}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                      req.status === 'confirmed'
                        ? 'bg-emerald-100 text-brand-800'
                        : req.status === 'pending'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {req.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : myExistingRequest ? (
        <section className="bg-brand-50 border border-brand-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-brand-900">
                Seat Request{' '}
                <span className="capitalize">({myExistingRequest.status})</span>
              </div>
              <p className="text-xs text-brand-800/90">
                You requested {myExistingRequest.seatsRequested} seat(s) (
                {myExistingRequest.tripOption === 'return' ? 'Return' : 'One-Way'}).
              </p>
            </div>
          </div>
          <Link
            href={`/messages/${myExistingRequest.id}`}
            className="px-3.5 py-2 rounded-xl bg-brand-700 text-white text-xs font-semibold hover:bg-brand-800 shrink-0 inline-flex items-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            Open Chat
          </Link>
        </section>
      ) : trip.seatsAvailable <= 0 ? (
        <section className="bg-zinc-100 border border-zinc-200 rounded-2xl p-4 text-center text-xs text-zinc-600 font-medium">
          All seats on this trip are currently filled.
        </section>
      ) : !currentUser ? (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 text-center space-y-2.5">
          <h2 className="font-bold text-sm text-zinc-900">
            Create a Profile to Request This Seat
          </h2>
          <p className="text-xs text-zinc-600">
            Passengers ride free — register your name &amp; mobile number in 20 seconds
            to message {trip.driver.name.split(' ')[0]}.
          </p>
          <Link
            href="/profile#register-driver"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
          >
            Register Free to Request Seat
          </Link>
        </section>
      ) : (
        <form
          onSubmit={handleRequestSeat}
          className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
        >
          <h2 className="font-bold text-sm text-zinc-900">
            Request Seat & Message {trip.driver.name.split(' ')[0]}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-semibold uppercase text-zinc-500 mb-1">
                Trip Option
              </span>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-zinc-100 h-10">
                <button
                  type="button"
                  onClick={() => setTripOption('one_way')}
                  className={`rounded-lg text-xs font-semibold transition ${
                    tripOption === 'one_way'
                      ? 'bg-white text-brand-800 shadow-sm'
                      : 'text-zinc-600'
                  }`}
                >
                  One-Way
                  {trip.pricingMode === 'fixed' && trip.priceOneWay
                    ? ` (R${trip.priceOneWay})`
                    : ''}
                </button>
                <button
                  type="button"
                  disabled={!trip.isReturn}
                  onClick={() => setTripOption('return')}
                  className={`rounded-lg text-xs font-semibold transition disabled:opacity-40 ${
                    tripOption === 'return'
                      ? 'bg-white text-amber-900 shadow-sm'
                      : 'text-zinc-600'
                  }`}
                >
                  Return
                  {trip.isReturn && trip.pricingMode === 'fixed' && trip.priceReturn
                    ? ` (R${trip.priceReturn})`
                    : ''}
                </button>
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-semibold uppercase text-zinc-500 mb-1">
                Seats Needed
              </span>
              <select
                value={seatsRequested}
                onChange={(e) => setSeatsRequested(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm font-medium"
              >
                {Array.from(
                  { length: Math.min(4, trip.seatsAvailable) },
                  (_, idx) => idx + 1
                ).map((n) => (
                  <option key={n} value={n}>
                    {n} seat{n > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase text-zinc-500 mb-1">
              Message to Driver (pickup spot, luggage, or fee question)
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={`Hi ${trip.driver.name.split(' ')[0]}, can we meet at ${trip.pickupPoint || trip.origin}?`}
              className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            {submitting ? 'Opening Chat...' : 'Request Seat & Message Driver'}
          </button>
        </form>
      )}
    </div>
  );
}
