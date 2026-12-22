import Link from 'next/link';
import { ArrowRight, Calendar, MessageCircle } from 'lucide-react';
import { listRequestsForUser } from '@/lib/db';
import { sanitizeRequestForViewer } from '@/lib/privacy';
import { buildPageMetadata } from '@/lib/seo';
import { getOptionalCurrentUser } from '@/lib/session';
import { formatTripDate } from '@/lib/towns';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = buildPageMetadata({
  title: 'Messages & Seat Requests · LiftShare SA',
  description:
    'Coordinate lift pickups and seat requests directly inside LiftShare SA.',
  path: '/messages',
  noIndex: true,
});

export default async function MessagesPage() {
  const currentUser = await getOptionalCurrentUser();
  if (!currentUser) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4">
          <h1 className="text-lg font-bold text-zinc-900">Messages &amp; Seat Requests</h1>
          <p className="text-xs text-zinc-500">
            Create a profile to coordinate pickup spots, agree on fuel contribution, and
            message drivers or passengers.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900 text-sm">
              Sign In to View Messages
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Sign in or create a free account on the Profile page to coordinate pickup spots and seat requests.
            </p>
          </div>
          <Link
            href="/profile"
            className="inline-block px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-semibold hover:bg-brand-800"
          >
            Sign In / Register
          </Link>
        </div>
      </div>
    );
  }

  const rawRequests = await listRequestsForUser(currentUser.id);
  const requests = rawRequests.map((r) => sanitizeRequestForViewer(r, currentUser.id));

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4">
        <h1 className="text-lg font-bold text-zinc-900">Messages &amp; Seat Requests</h1>
        <p className="text-xs text-zinc-500">
          Coordinate pickup spots, agree on fuel contribution, and confirm seats for{' '}
          <strong>{currentUser.name}</strong>.
        </p>
      </div>

      {requests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900 text-sm">
              No ride chats yet
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Request a seat on an upcoming lift to start chatting with the driver.
            </p>
          </div>
          <Link
            href="/"
            className="inline-block px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-semibold hover:bg-brand-800"
          >
            Browse Upcoming Lifts
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {requests.map((req) => {
            const isDriver = req.trip.driverId === currentUser.id;
            const counterpart = isDriver ? req.passenger.name : req.trip.driver.name;

            return (
              <Link
                key={req.id}
                href={`/messages/${req.id}`}
                className="block bg-white rounded-2xl border border-zinc-200 hover:border-brand-300 shadow-sm p-4 space-y-2 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isDriver
                            ? 'bg-brand-50 text-brand-800'
                            : 'bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {isDriver ? 'Driving' : 'Riding'}
                      </span>
                      <span className="font-bold text-sm text-zinc-900 truncate">
                        {counterpart}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 mt-1">
                      <span>{req.trip.origin}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{req.trip.destination}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-500 font-normal">
                        <Calendar className="w-3 h-3" />
                        {formatTripDate(req.trip.tripDate)} {req.trip.departureTime}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        req.status === 'confirmed'
                          ? 'bg-emerald-100 text-brand-800'
                          : req.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      {req.status}
                    </span>
                    {req.agreedFee !== null && (
                      <div className="text-xs font-bold text-brand-800">
                        R{req.agreedFee}
                      </div>
                    )}
                  </div>
                </div>

                {req.lastMessage && (
                  <p className="text-xs text-zinc-500 truncate border-t border-zinc-100 pt-2">
                    <strong className="text-zinc-700">
                      {req.lastMessage.isSystem
                        ? 'System'
                        : req.lastMessage.senderId === currentUser.id
                          ? 'You'
                          : req.lastMessage.senderName.split(' ')[0]}
                      :
                    </strong>{' '}
                    {req.lastMessage.body}
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
