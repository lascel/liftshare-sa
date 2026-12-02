import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Car } from 'lucide-react';
import { PostTripForm } from '@/components/PostTripForm';
import { getDriverPassInfo } from '@/lib/passInfo';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function PostTripPage() {
  const currentUser = await getOptionalCurrentUser();
  if (!currentUser) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 text-center space-y-3 max-w-lg mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
          <Car className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-zinc-900">
          Create Your Driver Profile First
        </h1>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Register your name, mobile number, and vehicle details to unlock your{' '}
          <strong>7-Day Free Driver Pass</strong> (or choose R100/month or R30/7-day)
          before posting lifts across South Africa.
        </p>
        <Link
          href="/profile?register=driver#register-driver"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
        >
          Register Driver Account
        </Link>
      </div>
    );
  }

  if (getDriverPassInfo(currentUser).status === 'expired') {
    redirect('/billing?expired=1');
  }

  return <PostTripForm currentUser={currentUser} />;
}
