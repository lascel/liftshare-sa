'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Share2,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { LocationMap } from '@/components/LocationMap';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  getTownCoords,
  haversineKm,
} from '@/lib/location';
import { formatSaWhatsAppNumber } from '@/lib/privacy';
import { formatTripDate } from '@/lib/towns';
import type {
  Review,
  RideRequestWithDetails,
  SafetyReportCategory,
  SafetyReportSeverity,
  TripOption,
  TripWithDriver,
  User,
} from '@/lib/types';

interface TripDetailClientProps {
  trip: TripWithDriver;
  currentUser: User | null;
  existingRequests: RideRequestWithDetails[];
  driverReviews: Review[];
}

export function TripDetailClient({
  trip,
  currentUser,
  existingRequests,
  driverReviews,
}: TripDetailClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const createdCountParam = Number(searchParams.get('created') ?? 0);

  const isOwner = Boolean(currentUser && trip.driverId === currentUser.id);
  const unlocked = Boolean(trip.exactPickupUnlocked || isOwner);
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
  const [requestTermsAccepted, setRequestTermsAccepted] = useState(false);

  // Safety report modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportCategory, setReportCategory] =
    useState<SafetyReportCategory>('fake_listing');
  const [reportSeverity, setReportSeverity] =
    useState<SafetyReportSeverity>('standard');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportStatusMsg, setReportStatusMsg] = useState<string | null>(null);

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
      ? Math.round(
          haversineKm(
            pickupCoords.lat,
            pickupCoords.lng,
            destCoords.lat,
            destCoords.lng
          )
        )
      : null;

  async function handleShareTrip() {
    const returnPart =
      trip.isReturn && trip.returnTime
        ? ` | Return: ${trip.returnTime}`
        : ' (One-way)';
    const pinLine =
      unlocked && pickupCoords
        ? `\nPickup Map: ${buildGoogleMapsPinUrl(pickupCoords.lat, pickupCoords.lng)}`
        : '';
    const driverContact =
      unlocked && trip.driver.phone ? ` (${trip.driver.phone})` : '';
    const platePart =
      unlocked && trip.driver.vehiclePlate
        ? ` · Plate ${trip.driver.vehiclePlate}`
        : '';
    const summary = `LiftShare SA Trip Safety Info:\nRoute: ${trip.origin} → ${trip.destination}\nDate: ${trip.tripDate} at ${trip.departureTime}${returnPart}\nDriver: ${trip.driver.name}${driverContact}\nVehicle: ${vehicleLine || 'Private vehicle'}${platePart}\nPickup: ${trip.pickupPoint}${pinLine}`;

    if (currentUser?.emergencyContactPhone) {
      const waNumber = formatSaWhatsAppNumber(currentUser.emergencyContactPhone);
      if (waNumber) {
        window.open(
          `https://wa.me/${waNumber}?text=${encodeURIComponent(summary)}`,
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }
    }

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
    if (!requestTermsAccepted) {
      setError(
        'Please accept the Own-Risk Notice and Terms & Conditions (CPA s49) before requesting a seat.'
      );
      return;
    }
    setSubmitting(true);

    try {
      const res = await fetch(`/api/trips/${trip.id}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripOption,
          seatsRequested,
          message,
          termsAccepted: requestTermsAccepted,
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

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingReport(true);
    setError(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportedUserId: trip.driverId,
          tripId: trip.id,
          requestId: myExistingRequest?.id ?? null,
          category: reportCategory,
          severity: reportSeverity,
          details: reportDetails,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not submit safety report.');
        return;
      }
      setShowReportModal(false);
      setReportDetails('');
      setReportStatusMsg(
        'Safety report submitted to LiftShare SA administrators for review.'
      );
    } finally {
      setSubmittingReport(false);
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
            {shareCopied
              ? 'Copied Safety Summary!'
              : currentUser?.emergencyContactPhone
                ? 'WhatsApp Emergency Contact'
                : 'Share My Trip'}
          </button>
          {currentUser && !isOwner && (
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 shadow-sm"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Report
            </button>
          )}
        </div>
      </div>

      {createdCountParam > 1 && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-brand-900">
          Published {createdCountParam} recurring lifts to the feed. Below is your first scheduled trip date.
        </div>
      )}

      {reportStatusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-brand-900">
          {reportStatusMsg}
        </div>
      )}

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
              {trip.pickupPoint || `${trip.origin} area`}
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 font-semibold text-brand-800">
                <Users className="w-3.5 h-3.5" />
                {trip.seatsAvailable} of {trip.totalSeats} seats open
              </span>
              {unlocked && pickupCoords && (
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

        {/* Privacy Protection Notice when unconfirmed */}
        {!unlocked && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950">
            <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>
              <strong>Safety &amp; Privacy Protected:</strong> Vehicle registration plate,
              driver mobile number &amp; exact pickup coordinates stay private until your
              seat request is confirmed by the driver.
            </span>
          </div>
        )}

        {/* Route & Pickup Map */}
        {(pickupCoords || destCoords) && (
          <div className="space-y-1.5">
            <LocationMap
              mode="route"
              heightClass="h-52"
              pickup={
                pickupCoords
                  ? {
                      ...pickupCoords,
                      label: unlocked
                        ? trip.pickupPoint || trip.origin
                        : `${trip.origin} general area`,
                    }
                  : null
              }
              destination={
                destCoords ? { ...destCoords, label: trip.destination } : null
              }
            />
            {routeKm !== null && (
              <div className="text-[11px] text-zinc-500 text-right">
                Direct corridor span ~{routeKm} km (
                {unlocked ? 'exact pickup pin unlocked' : 'town-centre area pin shown publicly'}
                )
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
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-100 text-brand-800 font-bold text-sm flex items-center justify-center">
                {trip.driver.name
                  .split(' ')
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join('')}
              </div>
              <div>
                <div className="font-bold text-sm text-zinc-900 flex items-center gap-1.5 flex-wrap">
                  <span>{trip.driver.name}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-700 text-[10px] font-semibold">
                    Member since{' '}
                    {new Date(trip.driver.createdAt).toLocaleDateString('en-ZA', {
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                    Self-declared vehicle
                  </span>
                </div>
                <div className="text-xs text-zinc-500 flex items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {trip.driver.rating.toFixed(1)}
                  </span>
                  <span>· {trip.driver.ridesCount} lifts shared</span>
                  {driverReviews.length > 0 && (
                    <span>· {driverReviews.length} review{driverReviews.length === 1 ? '' : 's'}</span>
                  )}
                </div>
              </div>
            </div>

            {unlocked && trip.driver.phone && (
              <a
                href={`tel:${trip.driver.phone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-brand-800 hover:bg-emerald-100"
              >
                <Phone className="w-3.5 h-3.5" />
                {trip.driver.phone}
              </a>
            )}
          </div>

          {trip.driver.bio && (
            <p className="text-xs text-zinc-600">{trip.driver.bio}</p>
          )}

          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-700">
            <Car className="w-4 h-4 text-brand-700 shrink-0" />
            <span>
              <strong>{vehicleLine || 'Private vehicle'}</strong>
              {unlocked && trip.driver.vehiclePlate
                ? ` · Registration: ${trip.driver.vehiclePlate}`
                : ' · Plate unlocked on booking confirmation'}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-950 leading-relaxed flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Independent Self-Vetting &amp; Own Risk:</strong> LiftShare SA does
              not verify driver IDs, licences, roadworthiness, or insurance. Before
              getting into any vehicle, inspect the driver&apos;s licence, disc, and
              registration plate yourself, meet in a well-lit public spot, and share
              your trip details with family.{' '}
              <Link href="/terms" className="underline font-semibold text-amber-900">
                Read Terms &amp; Own-Risk Notice
              </Link>
              .
            </div>
          </div>
        </div>
      </section>

      {driverReviews.length > 0 && (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
          <h2 className="font-bold text-sm text-zinc-900">
            Recent Community Reviews ({driverReviews.length})
          </h2>
          <div className="space-y-2">
            {driverReviews.slice(0, 5).map((rev) => (
              <div
                key={rev.id}
                className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/70 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900">{rev.reviewerName}</span>
                  <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    {rev.rating}.0
                  </span>
                </div>
                {rev.comment && <p className="text-zinc-600">{rev.comment}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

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
              No seat requests yet. Share this trip link so commuters travelling your route
              can request a seat.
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
            Sign In or Register to Request This Seat
          </h2>
          <p className="text-xs text-zinc-600">
            Passengers register free — sign in or register in seconds to message{' '}
            {trip.driver.name.split(' ')[0]} and unlock confirmed pickup details.
          </p>
          <Link
            href="/profile"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
          >
            Sign In / Register Free
          </Link>
        </section>
      ) : (
        <form
          onSubmit={handleRequestSeat}
          className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
        >
          <h2 className="font-bold text-sm text-zinc-900">
            Request Seat &amp; Message {trip.driver.name.split(' ')[0]}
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
              placeholder={`Hi ${trip.driver.name.split(' ')[0]}, can we confirm a safe public pickup spot in ${trip.origin}?`}
              className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
            <input
              type="checkbox"
              required
              checked={requestTermsAccepted}
              onChange={(e) => setRequestTermsAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-700 rounded shrink-0"
            />
            <span className="text-[11px] text-amber-950 leading-relaxed">
              <strong>Own-Risk Notice (CPA s49):</strong> I understand that LiftShare SA
              is only a noticeboard connecting independent drivers and passengers and does
              not verify IDs, driving licences, roadworthiness, or insurance. I accept
              responsibility for checking the vehicle and driver in person and agree to
              the{' '}
              <Link href="/terms" className="underline font-semibold text-amber-900">
                Terms &amp; Own-Risk Notice
              </Link>
              .
            </span>
          </label>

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

      {/* Report Safety Issue Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitReport}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                Report Safety or Listing Issue
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Category
              </label>
              <select
                value={reportCategory}
                onChange={(e) => {
                  const next = e.target.value as SafetyReportCategory;
                  setReportCategory(next);
                  if (
                    next === 'unsafe_driving' ||
                    next === 'under_the_influence' ||
                    next === 'harassment'
                  ) {
                    setReportSeverity('serious');
                  }
                }}
                className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              >
                <option value="fake_listing">Commercial Taxi / Fake Listing</option>
                <option value="pricing_dispute">Excessive / Unfair Pricing</option>
                <option value="unsafe_driving">Unsafe / Reckless Driving</option>
                <option value="under_the_influence">
                  Suspected Alcohol / Drug Impairment
                </option>
                <option value="harassment">Harassment, Threats, or Misconduct</option>
                <option value="no_show">Driver / Passenger No-Show</option>
                <option value="other">Other Safety Issue</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Severity Level
              </label>
              <select
                value={reportSeverity}
                onChange={(e) =>
                  setReportSeverity(e.target.value as SafetyReportSeverity)
                }
                className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              >
                <option value="standard">Standard Issue (Admin Review)</option>
                <option value="serious">
                  Serious Safety Issue (Urgent Review / Permanent Removal)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Details for Admin Review
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
              >
                {submittingReport ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
