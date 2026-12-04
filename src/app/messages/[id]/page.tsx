'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  LocateFixed,
  MapPin,
  Send,
  Share2,
  ShieldCheck,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { buildGoogleMapsPinUrl, findNearestTown } from '@/lib/location';
import { formatSaWhatsAppNumber } from '@/lib/privacy';
import { formatTripDate } from '@/lib/towns';
import type {
  ChatMessage,
  Review,
  RideRequestWithDetails,
  SafetyReportCategory,
  SafetyReportSeverity,
  User,
} from '@/lib/types';

export default function ChatThreadPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const requestId = params.id;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reqDetails, setReqDetails] = useState<RideRequestWithDetails | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sharingLoc, setSharingLoc] = useState(false);
  const [acting, setActing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Safety report modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportCategory, setReportCategory] =
    useState<SafetyReportCategory>('unsafe_driving');
  const [reportSeverity, setReportSeverity] =
    useState<SafetyReportSeverity>('serious');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadThread = useCallback(async () => {
    try {
      const res = await fetch(`/api/requests/${requestId}`, { cache: 'no-store' });
      const data = (await res.json()) as {
        currentUser?: User;
        request?: RideRequestWithDetails;
        messages?: ChatMessage[];
        reviews?: Review[];
        error?: string;
      };
      if (!res.ok || !data.request) {
        setError(data.error ?? 'Could not load chat thread.');
        return;
      }
      setCurrentUser(data.currentUser ?? null);
      setReqDetails(data.request);
      setMessages(data.messages ?? []);
      setReviews(data.reviews ?? []);
      setFeeInput(
        data.request.agreedFee !== null ? String(data.request.agreedFee) : ''
      );
    } catch {
      setError('Network error loading chat.');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${requestId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const data = (await res.json()) as { messages?: ChatMessage[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Failed to send message.');
        return;
      }
      setMessages(data.messages ?? []);
      setDraft('');
    } finally {
      setSending(false);
    }
  }

  function shareLiveLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('GPS location is not supported in this browser.');
      return;
    }
    setSharingLoc(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const nearest = findNearestTown(latitude, longitude);
          const res = await fetch(`/api/requests/${requestId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              body: `Shared live location pin (near ${nearest.town})`,
              locationLat: latitude,
              locationLng: longitude,
              locationLabel: `Near ${nearest.town}`,
            }),
          });
          const data = (await res.json()) as {
            messages?: ChatMessage[];
            error?: string;
          };
          if (!res.ok) {
            setError(data.error ?? 'Failed to share location.');
            return;
          }
          setMessages(data.messages ?? []);
        } finally {
          setSharingLoc(false);
        }
      },
      () => {
        setError('Could not access your GPS location. Please allow location permission.');
        setSharingLoc(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function runAction(
    action: 'confirm' | 'decline' | 'cancel' | 'set_fee'
  ) {
    setActing(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { action };
      if ((action === 'confirm' || action === 'set_fee') && feeInput.trim() !== '') {
        payload.agreedFee = Number(feeInput);
      }

      const res = await fetch(`/api/requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        request?: RideRequestWithDetails;
        messages?: ChatMessage[];
        error?: string;
      };
      if (!res.ok || !data.request) {
        setError(data.error ?? 'Action failed.');
        return;
      }

      setReqDetails(data.request);
      setMessages(data.messages ?? []);
      window.dispatchEvent(new Event('liftshare:session-updated'));
      router.refresh();
    } finally {
      setActing(false);
    }
  }

  async function shareConfirmedTrip() {
    if (!reqDetails) return;
    const t = reqDetails.trip;
    const text = `LiftShare SA Confirmed Lift:\n${t.origin} → ${t.destination} on ${t.tripDate} at ${t.departureTime}${
      t.isReturn && t.returnTime ? ` (Return ${t.returnTime})` : ''
    }\nDriver: ${t.driver.name}${t.driver.phone ? ` (${t.driver.phone})` : ''}\nCar: ${t.driver.vehicleColor ?? ''} ${t.driver.vehicleMake ?? ''} ${t.driver.vehicleModel ?? ''}${t.driver.vehiclePlate ? ` · ${t.driver.vehiclePlate}` : ''}\nPickup: ${t.pickupPoint}`;

    if (currentUser?.emergencyContactPhone) {
      const waNum = formatSaWhatsAppNumber(currentUser.emergencyContactPhone);
      if (waNum) {
        window.open(
          `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`,
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingReview(true);
    setError(null);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const data = (await res.json()) as { review?: Review; error?: string };
      if (!res.ok || !data.review) {
        setError(data.error ?? 'Could not submit rating.');
        return;
      }
      setReviews((prev) => [data.review!, ...prev]);
      setReviewComment('');
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reqDetails || !currentUser) return;
    setSubmittingReport(true);
    setError(null);
    try {
      const counterpartId =
        reqDetails.trip.driverId === currentUser.id
          ? reqDetails.passengerId
          : reqDetails.trip.driverId;
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportedUserId: counterpartId,
          tripId: reqDetails.tripId,
          requestId: reqDetails.id,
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
      setReportSuccess('Safety report submitted to LiftShare SA administrators.');
    } finally {
      setSubmittingReport(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-center text-xs text-zinc-500">
        Loading chat...
      </div>
    );
  }

  if (!reqDetails || !currentUser) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 space-y-3 text-center">
        <div className="text-sm font-semibold text-rose-700">
          {error ?? 'Please sign in to access your ride chats.'}
        </div>
        <Link
          href="/profile"
          className="inline-block px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-semibold"
        >
          Sign In / Profile
        </Link>
      </div>
    );
  }

  const isDriver = reqDetails.trip.driverId === currentUser.id;
  const trip = reqDetails.trip;
  const myReview = reviews.find((r) => r.reviewerId === currentUser.id);
  const counterpartLabel = isDriver ? 'Passenger' : 'Driver';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/messages"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-brand-700"
        >
          <ArrowLeft className="w-4 h-4" />
          All Messages
        </Link>

        <div className="flex items-center gap-1.5">
          {reqDetails.status === 'confirmed' && (
            <button
              type="button"
              onClick={shareConfirmedTrip}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-800"
            >
              <Share2 className="w-3.5 h-3.5" />
              {copied
                ? 'Copied!'
                : currentUser.emergencyContactPhone
                  ? 'WhatsApp Emergency Contact'
                  : 'Share My Trip'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Report
          </button>
        </div>
      </div>

      {reportSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-brand-900 font-semibold">
          {reportSuccess}
        </div>
      )}

      {/* Trip & Booking Summary Header */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-zinc-900">
              <span>{trip.origin}</span>
              <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
              <span>{trip.destination}</span>
            </div>
            <div className="text-xs text-zinc-500 mt-0.5">
              {formatTripDate(trip.tripDate)} · Depart {trip.departureTime}
              {trip.isReturn && trip.returnTime
                ? ` · Return ${trip.returnTime}`
                : ''}
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold capitalize ${
              reqDetails.status === 'confirmed'
                ? 'bg-emerald-100 text-brand-800'
                : reqDetails.status === 'pending'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-zinc-100 text-zinc-600'
            }`}
          >
            {reqDetails.status}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs text-zinc-700">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-brand-600" />
            <span>
              {isDriver
                ? `Passenger: ${reqDetails.passenger.name}`
                : `Driver: ${trip.driver.name}`}
            </span>
            <span>· {reqDetails.seatsRequested} seat(s)</span>
            <span>
              ({reqDetails.tripOption === 'return' ? 'Return' : 'One-Way'})
            </span>
          </div>

          <div className="font-bold text-brand-800">
            {reqDetails.agreedFee !== null
              ? `Fuel share: R${reqDetails.agreedFee}`
              : 'Fee: Negotiable'}
          </div>
        </div>

        {reqDetails.status === 'confirmed' && (
          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-brand-900 space-y-1">
            <div className="font-bold">Confirmed Pickup &amp; Contact Details</div>
            <div>Pickup: {trip.pickupPoint}</div>
            {trip.driver.vehiclePlate && (
              <div>
                Vehicle: {trip.driver.vehicleColor ?? ''} {trip.driver.vehicleMake ?? ''}{' '}
                {trip.driver.vehicleModel ?? ''} · Plate {trip.driver.vehiclePlate}
              </div>
            )}
            <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              <strong>Pre-Ride Self-Check:</strong> LiftShare SA does not vet drivers or
              vehicles. Inspect the driver&apos;s licence, licence disc, and plate in
              person before boarding. Report concerns immediately via the Report button.
            </div>
            {isDriver && reqDetails.passenger.phone && (
              <div>Passenger mobile: {reqDetails.passenger.phone}</div>
            )}
            {!isDriver && trip.driver.phone && (
              <div>Driver mobile: {trip.driver.phone}</div>
            )}
          </div>
        )}

        {/* Driver Seat Confirmation / Fee Controls */}
        {isDriver && reqDetails.status === 'pending' && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
            <div className="text-xs font-semibold text-amber-950">
              Driver Actions — Set agreed fuel contribution &amp; confirm seat (automatically deducts {reqDetails.seatsRequested} seat from trip)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[130px]">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">
                  R
                </span>
                <input
                  type="number"
                  min={0}
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  placeholder="Fuel share (R)"
                  className="w-full h-9 pl-7 pr-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold"
                />
              </div>
              <button
                type="button"
                disabled={acting}
                onClick={() => runAction('set_fee')}
                className="h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Update Fee
              </button>
              <button
                type="button"
                disabled={acting}
                onClick={() => runAction('confirm')}
                className="h-9 px-3.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Seat
              </button>
              <button
                type="button"
                disabled={acting}
                onClick={() => runAction('decline')}
                className="h-9 px-3 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5" />
                Decline
              </button>
            </div>
          </div>
        )}

        {(reqDetails.status === 'pending' || reqDetails.status === 'confirmed') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Link
              href={`/trips/${trip.id}`}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              View full trip ({trip.seatsAvailable} seat(s) remaining)
            </Link>
            <button
              type="button"
              disabled={acting}
              onClick={() => runAction('cancel')}
              className="text-xs font-semibold text-rose-700 hover:underline"
            >
              Cancel Request
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
          {error}
        </div>
      )}

      {/* Messages List */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="space-y-2.5 max-h-[52dvh] min-h-[220px] scroll-y-panel pr-1">
          {messages.map((msg) => {
            if (msg.isSystem) {
              return (
                <div
                  key={msg.id}
                  className="mx-auto max-w-md text-center px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-brand-900 font-medium"
                >
                  {msg.body}
                </div>
              );
            }

            const mine = msg.senderId === currentUser.id;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[10px] text-zinc-400 px-1 mb-0.5">
                  {mine ? 'You' : msg.senderName.split(' ')[0]}
                </span>
                <div
                  className={`max-w-[85%] break-words px-3.5 py-2 rounded-2xl text-xs leading-relaxed ${
                    mine
                      ? 'bg-brand-700 text-white rounded-br-sm'
                      : 'bg-zinc-100 text-zinc-900 rounded-bl-sm'
                  }`}
                >
                  <div>{msg.body}</div>
                  {msg.locationLat !== null && msg.locationLng !== null && (
                    <a
                      href={buildGoogleMapsPinUrl(msg.locationLat, msg.locationLng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mt-2 flex items-center justify-between gap-2 p-2 rounded-xl border text-[11px] font-semibold ${
                        mine
                          ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                          : 'bg-white border-zinc-200 text-brand-800 hover:border-brand-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {msg.locationLabel || 'GPS Pin'} ({msg.locationLat.toFixed(4)},{' '}
                          {msg.locationLng.toFixed(4)})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 shrink-0 underline">
                        Maps <ExternalLink className="w-3 h-3" />
                      </span>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Input */}
        <form
          onSubmit={sendMessage}
          className="flex items-center gap-1.5 sm:gap-2 pt-2 border-t border-zinc-100"
        >
          <button
            type="button"
            disabled={sharingLoc}
            onClick={shareLiveLocation}
            title="Share live GPS location pin"
            className="h-10 px-2.5 sm:px-3 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-blue-50 hover:border-blue-200 text-zinc-700 hover:text-blue-700 text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition"
          >
            <LocateFixed className="w-4 h-4" />
            <span className="hidden sm:inline">
              {sharingLoc ? 'Pinning...' : 'Share Pin'}
            </span>
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message about pickup spot, time, or fuel share..."
            className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="h-10 px-3 sm:px-4 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </section>

      {/* Post-Confirmation Rating & Review Card */}
      {reqDetails.status === 'confirmed' && (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
          <h2 className="font-bold text-sm text-zinc-900">
            Rate Your {counterpartLabel}
          </h2>
          {myReview ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-brand-900 space-y-1">
              <div className="font-bold flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                You rated this {counterpartLabel.toLowerCase()} {myReview.rating}.0 / 5
              </div>
              {myReview.comment && <p>{myReview.comment}</p>}
            </div>
          ) : (
            <form onSubmit={submitReview} className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className={`p-1.5 rounded-lg border transition ${
                      star <= reviewRating
                        ? 'bg-amber-50 border-amber-300 text-amber-500'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-400'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        star <= reviewRating ? 'fill-amber-400 text-amber-500' : ''
                      }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-semibold text-zinc-600 ml-1">
                  {reviewRating} / 5
                </span>
              </div>
              <input
                type="text"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder={`Optional review about punctuality & ride experience...`}
                className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {submittingReview ? 'Submitting Rating...' : `Submit ${counterpartLabel} Rating`}
              </button>
            </form>
          )}
        </section>
      )}

      {/* Safety Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitReport}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                Report {counterpartLabel} Safety Issue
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
                <option value="unsafe_driving">Unsafe / Reckless Driving</option>
                <option value="under_the_influence">
                  Suspected Alcohol / Drug Impairment
                </option>
                <option value="harassment">Harassment, Threats, or Misconduct</option>
                <option value="no_show">No-Show / Late Cancellation</option>
                <option value="pricing_dispute">Pricing / Commercial Taxi Dispute</option>
                <option value="fake_listing">Fake Listing</option>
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
