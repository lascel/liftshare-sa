import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckSquare,
  Scale,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'Terms of Use & Platform Notice · LiftShare SA',
  description:
    'Read the LiftShare SA Terms of Use, Consumer Protection Act own-risk notice, and fuel cost-sharing community guidelines.',
  path: '/terms',
});

export default function TermsOfUsePage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-brand-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Trip Feed
        </Link>
        <Link
          href="/privacy"
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          POPIA Privacy Notice →
        </Link>
      </div>

      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-zinc-900">
              Terms of Use, Platform Disclaimer &amp; Own-Risk Notice
            </h1>
            <p className="text-xs text-zinc-500">
              Plain-Language Notice under the Consumer Protection Act (Act 68 of 2008, Sections
              49 &amp; 51) — Operator: <strong>ClubRugbyTickets (Pty) Ltd</strong> (trading
              as LiftShare SA)
            </p>
          </div>
        </div>

        {/* Conspicuous CPA Section 49 Callout */}
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 space-y-2 text-xs text-rose-950">
          <div className="font-extrabold uppercase tracking-wide flex items-center gap-1.5 text-rose-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            IMPORTANT NOTICE — PLEASE READ CAREFULLY (CPA SECTION 49)
          </div>
          <p className="leading-relaxed font-medium">
            <strong>1. Connecting Platform Only:</strong> LiftShare SA is strictly an
            online noticeboard and messaging venue that allows private South African
            motorists and passengers to find each other and arrange shared fuel trips.
            We are <strong>NOT</strong> a transport operator, taxi service, shuttle,
            e-hailing service, insurer, or employer of any driver.
          </p>
          <p className="leading-relaxed font-medium">
            <strong>2. No Screening or Verification:</strong> LiftShare SA does{' '}
            <strong>NOT</strong> inspect vehicles, test roadworthiness, or conduct
            background, criminal, ID, driver&apos;s licence, PrDP, or motor-insurance
            checks on any user. All names, vehicle descriptions, and trip posts are
            self-declared by users.
          </p>
          <p className="leading-relaxed font-medium">
            <strong>3. Travel Strictly at Your Own Risk:</strong> You are solely
            responsible for deciding whether to travel with or accept a lift from another
            user. Every journey arranged through LiftShare SA is undertaken voluntarily
            and strictly at your own risk.
          </p>
        </div>

        <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
            <h2 className="font-bold text-amber-950 flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-amber-800" />
              1. Your Self-Vetting Responsibilities Before Any Lift
            </h2>
            <ul className="list-disc pl-4 space-y-1 text-amber-950/90">
              <li>
                Inspect the other person&apos;s South African ID / driver&apos;s licence card
                and the vehicle&apos;s valid licence disc and tyres in person before
                getting into any car.
              </li>
              <li>
                Speak by phone or WhatsApp beforehand and meet at a well-lit, busy public
                spot (e.g. a shopping centre, Spar, Checkers, or fuel station forecourt).
              </li>
              <li>
                Save a trusted Emergency Contact in your{' '}
                <Link href="/profile" className="underline font-semibold">
                  Profile
                </Link>{' '}
                and use <strong>Share My Trip</strong> to send vehicle details before
                departure.
              </li>
              <li>
                Cancel immediately and walk away if anything feels unsafe, the car differs
                from the listing, or you suspect alcohol or substance use.
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-100 space-y-1.5">
            <h2 className="font-bold text-brand-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-brand-700" />
              2. Non-Profit Fuel Cost-Sharing Only (NLTA Section 69)
            </h2>
            <p>
              Drivers may only list private journeys they are already undertaking and may
              only recover a fair, non-profit contribution toward petrol, tolls, and
              running expenses, aligned with the lift-club exemption under{' '}
              <strong>Section 69 of the National Land Transport Act (Act 5 of 2009)</strong>.
              Operating an unlicensed commercial taxi or for-profit shuttle service on
              LiftShare SA is strictly prohibited.
            </p>
            <p>
              Driver membership passes (30-Day Free Trial, R30 7-Day Pass, R80 30-Day Pass)
              pay solely for software listing capacity on this noticeboard. Drivers should
              verify with their own motor insurer that casual peer fuel-sharing is covered
              under their policy.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5">
            <h2 className="font-bold text-zinc-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-700" />
              3. Safety Reporting &amp; Permanent Account Removal
            </h2>
            <p>
              Community ratings and reviews reflect individual user opinions only and are
              not endorsements by LiftShare SA. Any user may submit a safety or conduct
              report directly from any trip or chat thread. Following review of serious
              complaints (such as reckless driving, suspected intoxication, harassment, or
              fraudulent listings), administrators may permanently remove the offending
              account and block its mobile number and vehicle registration from
              re-registering.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5">
            <h2 className="font-bold text-zinc-900">
              4. Limitation of Liability &amp; Indemnity (ECTA &amp; CPA Compliance)
            </h2>
            <p>
              To the maximum extent permitted by South African law, ClubRugbyTickets (Pty)
              Ltd and its directors, employees, and contractors shall not be liable for
              any bodily injury, death, accident, delay, cancellation, property loss,
              financial dispute, or third-party conduct arising out of or connected to any
              lift arranged between users, and you indemnify ClubRugbyTickets (Pty) Ltd
              against claims arising from your own listings, driving, or conduct.
            </p>
            <p className="font-medium text-zinc-800">
              Statutory Carve-Out (CPA Section 51(1)(c)): Nothing in these Terms limits or
              excludes any liability for gross negligence, fraud, or wilful misconduct, or
              any other liability that cannot lawfully be excluded under South African law.
            </p>
          </div>
        </div>

        <div className="pt-1 flex flex-wrap gap-2">
          <Link
            href="/profile"
            className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold"
          >
            Go to Profile &amp; Safety Settings
          </Link>
          <Link
            href="/privacy"
            className="px-4 py-2 rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
          >
            Read POPIA Privacy Notice
          </Link>
        </div>
      </section>
    </div>
  );
}
