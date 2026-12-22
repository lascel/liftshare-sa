import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Car } from 'lucide-react';
import { PostTripForm } from '@/components/PostTripForm';
import { countActiveTripsForDriver } from '@/lib/db';
import { getDriverPassInfo } from '@/lib/passInfo';
import { buildPageMetadata } from '@/lib/seo';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = buildPageMetadata({
  title: 'Post a Trip · LiftShare SA',
  description:
    'Offer open seats on your South African route and share fuel costs with passengers. New drivers start with a 30-day free trial and unlimited trips.',
  path: '/post',
});

export default async function PostTripPage() {
  const currentUser = await getOptionalCurrentUser();
  if (!currentUser) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 text-center space-y-3 max-w-lg mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
          <Car className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-zinc-900">
          Sign In or Register as a Driver
        </h1>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Sign in or register your name, mobile number, and vehicle details to activate your{' '}
          <strong>30-Day Free Driver Trial</strong> (unlimited lifts across South Africa).
        </p>
        <Link
          href="/profile?register=driver#register-driver"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
        >
          Sign In / Register Driver Account
        </Link>
      </div>
    );
  }

  if (getDriverPassInfo(currentUser).status === 'expired') {
    redirect('/billing?expired=1');
  }

  const activeTripsCount = await countActiveTripsForDriver(currentUser.id);
  return <PostTripForm currentUser={currentUser} activeTripsCount={activeTripsCount} />;
}
