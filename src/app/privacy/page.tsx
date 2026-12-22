import Link from 'next/link';
import {
  ArrowLeft,
  Download,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'POPIA Privacy Notice · LiftShare SA',
  description:
    'Learn how LiftShare SA protects personal information under South Africa’s POPIA Act and how to export or delete your account data.',
  path: '/privacy',
});

export default function PrivacyNoticePage() {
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
          href="/profile#popia-rights"
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          Manage My Data &amp; Removal →
        </Link>
      </div>

      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-zinc-900">
              POPIA Privacy &amp; Data Protection Notice
            </h1>
            <p className="text-xs text-zinc-500">
              Protection of Personal Information Act (Act 4 of 2013) — Responsible
              Party: <strong>ClubRugbyTickets (Pty) Ltd</strong> (trading as LiftShare SA)
            </p>
          </div>
        </div>

        <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-100">
            <h2 className="font-bold text-brand-900 mb-1">
              1. What Personal Information We Collect
            </h2>
            <p>
              To operate a trusted South African lift-sharing community, LiftShare SA
              stores your name, mobile number, profile bio, verification flags,
              optional vehicle details (make, model, colour, license plate), trip
              listings, pickup GPS coordinates, and in-app chat messages in our
              PostgreSQL database.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
            <h2 className="font-bold text-zinc-900 mb-1">
              2. Purpose &amp; Lawful Basis (POPIA Section 11 &amp; Section 13)
            </h2>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                <strong>Trip Coordination &amp; Safety:</strong> Sharing driver vehicle
                details and pickup points with riders so both parties can safely meet
                and use <em>Share My Trip</em>.
              </li>
              <li>
                <strong>Driver Membership Billing:</strong> Recording R80 Monthly /
                R30 7-Day pass references and approvals.
              </li>
              <li>
                <strong>No Sale of Data:</strong> We never sell or rent your personal
                information or phone number to third-party marketers.
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
            <h2 className="font-bold text-amber-950 mb-1">
              3. Your Rights Under POPIA (Sections 23 &amp; 24)
            </h2>
            <ul className="list-disc pl-4 space-y-1 text-amber-950/90">
              <li className="flex items-start gap-1.5">
                <Download className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-800" />
                <span>
                  <strong>Right of Access (Section 23):</strong> Download a complete
                  machine-readable JSON export of your profile, trips, messages, and
                  pass history at any time.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Trash2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-800" />
                <span>
                  <strong>Right to Erasure (Section 24):</strong> Request permanent
                  removal of your personal details, vehicle details, trips, and chat
                  history. Our administrator processes erasure requests directly from
                  the Admin Dashboard.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-800" />
                <span>
                  <strong>Financial Record Anonymization:</strong> When your account is
                  erased, all PII is permanently deleted and any statutory payment
                  records are anonymized (unlinked from your identity) in line with
                  South African tax/accounting retention rules.
                </span>
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
            <h2 className="font-bold text-zinc-900 mb-1">
              4. Legal Status — Bona Fide Lift Club (NLTA Section 69)
            </h2>
            <ul className="list-disc pl-4 space-y-1 text-zinc-700">
              <li>
                <strong>Non-Profit Cost Sharing:</strong> LiftShare SA is strictly a
                fuel and running-cost sharing community for private motorists already
                travelling a route, aligned with the lift-club exemption under{' '}
                <strong>Section 69 of the National Land Transport Act (Act 5 of 2009)</strong>.
              </li>
              <li>
                <strong>No Commercial Taxi Operations:</strong> Advertising trips for
                commercial profit, chauffeur/taxi operations, or soliciting rides without a
                scheduled private journey is prohibited.
              </li>
              <li>
                <strong>Membership vs. Platform Role:</strong> Driver passes (30-Day Free
                Trial, R30 7-Day Pass, R80 30-Day Pass) pay strictly for noticeboard
                listing access and never confer commercial operating licences, insurance,
                or verification/endorsement by LiftShare SA. LiftShare SA does not verify
                IDs, driver&apos;s licences, or vehicles — users are solely responsible for
                vetting each other under our{' '}
                <Link href="/terms" className="text-brand-700 font-semibold underline">
                  Terms of Use &amp; Own-Risk Notice
                </Link>
                .
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-1 flex flex-wrap gap-2">
          <Link
            href="/profile#popia-rights"
            className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold"
          >
            Open My POPIA Data &amp; Removal Controls
          </Link>
          <Link
            href="/"
            className="px-4 py-2 rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
          >
            Return to Trip Feed
          </Link>
        </div>
      </section>
    </div>
  );
}
