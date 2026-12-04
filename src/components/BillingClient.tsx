'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TRIAL_MAX_ACTIVE_TRIPS, type DriverPlanConfig } from '@/lib/passInfo';
import type { DriverPassInfo, Payment, User } from '@/lib/types';

export interface BillingPayload {
  currentUser: User | null;
  passInfo: DriverPassInfo | null;
  activeTripsCount?: number;
  plans: DriverPlanConfig[];
  payments: Payment[];
  payfast: {
    sandbox: boolean;
    merchantIdConfigured: boolean;
  };
  eftDetails: {
    bankName: string;
    accountHolder: string;
    accountNumber: string;
    branchCode: string;
    snapScanUrl: string;
  };
}

interface BillingClientProps {
  initialData: BillingPayload;
}

export function BillingClient({ initialData }: BillingClientProps) {
  const [data, setData] = useState<BillingPayload>(initialData);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [eftCheckout, setEftCheckout] = useState<{
    payment: Payment;
    eftDetails: BillingPayload['eftDetails'];
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [returnBanner, setReturnBanner] = useState<{
    kind: 'success' | 'cancelled';
    message: string;
    ref: string;
  } | null>(null);
  const [confirmingRef, setConfirmingRef] = useState<string | null>(null);
  const [expiredRedirect, setExpiredRedirect] = useState(false);

  const loadBilling = useCallback(async () => {
    try {
      const res = await fetch('/api/billing', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as BillingPayload;
        setData(json);
        return json;
      }
    } catch {
      setError('Could not refresh billing information.');
    }
    return null;
  }, []);

  const confirmSandboxPayment = useCallback(
    async (ref: string, silent = false) => {
      setConfirmingRef(ref);
      setError(null);
      try {
        const res = await fetch('/api/payments/payfast/sandbox-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: ref }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          if (!silent) {
            setError(json.error ?? 'Could not confirm PayFast Sandbox payment.');
          }
          return false;
        }
        await loadBilling();
        window.dispatchEvent(new Event('liftshare:session-updated'));
        setReturnBanner({
          kind: 'success',
          ref,
          message: `PayFast Sandbox payment ${ref} confirmed! Your driver membership is now active and ready to post lifts.`,
        });
        return true;
      } finally {
        setConfirmingRef(null);
      }
    },
    [loadBilling]
  );

  useEffect(() => {
    let mounted = true;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      if (params.get('expired') === '1') {
        setExpiredRedirect(true);
      }
      const status = params.get('status');
      const ref = params.get('ref') ?? '';
      if (!status || !ref) return;

      const payload = (await loadBilling()) ?? data;
      if (!mounted) return;
      const matching = payload.payments.find((p) => p.reference === ref);
      const host = window.location.hostname;
      const isLocalhost = host === 'localhost' || host === '127.0.0.1';

      if (status === 'success') {
        if (matching?.status === 'paid') {
          setReturnBanner({
            kind: 'success',
            ref,
            message: `PayFast payment ${ref} verified! Your driver membership is active.`,
          });
        } else if (payload.payfast.sandbox && isLocalhost) {
          await confirmSandboxPayment(ref, true);
        } else {
          setReturnBanner({
            kind: 'success',
            ref,
            message: `Returned from PayFast (${ref}). Waiting for PayFast ITN confirmation...`,
          });
          let attempts = 0;
          const poll = async () => {
            if (!mounted || attempts >= 10) return;
            attempts += 1;
            const refreshed = await loadBilling();
            if (!mounted || !refreshed) return;
            const found = refreshed.payments.find((p) => p.reference === ref);
            if (found?.status === 'paid') {
              setReturnBanner({
                kind: 'success',
                ref,
                message: `PayFast payment ${ref} verified! Your driver membership is active.`,
              });
              window.dispatchEvent(new Event('liftshare:session-updated'));
              return;
            }
            if (attempts < 10) {
              pollTimer = setTimeout(poll, 2000);
            }
          };
          pollTimer = setTimeout(poll, 2000);
        }
      } else if (status === 'cancelled') {
        setReturnBanner({
          kind: 'cancelled',
          ref,
          message: `PayFast checkout (${ref}) was cancelled. You can retry anytime below.`,
        });
      }
    })();

    const handler = () => {
      loadBilling();
    };
    window.addEventListener('liftshare:session-updated', handler);
    return () => {
      mounted = false;
      if (pollTimer) clearTimeout(pollTimer);
      window.removeEventListener('liftshare:session-updated', handler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadBilling, confirmSandboxPayment]);

  async function startCheckout(
    planId: 'monthly_100' | 'weekly_30',
    method: 'eft' | 'payfast'
  ) {
    setError(null);
    setBusyKey(`${planId}-${method}`);
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, method }),
      });
      const json = (await res.json()) as {
        error?: string;
        method?: 'eft' | 'payfast';
        payment?: Payment;
        eftDetails?: BillingPayload['eftDetails'];
        payfastUrl?: string;
        fields?: Record<string, string>;
      };

      if (!res.ok) {
        setError(json.error ?? 'Failed to start checkout.');
        return;
      }

      if (json.method === 'eft' && json.payment && json.eftDetails) {
        setEftCheckout({ payment: json.payment, eftDetails: json.eftDetails });
        await loadBilling();
        return;
      }

      if (json.method === 'payfast' && json.payfastUrl && json.fields) {
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = json.payfastUrl;
        for (const [k, v] of Object.entries(json.fields)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
      }
    } catch {
      setError('Network error while starting payment.');
    } finally {
      setBusyKey(null);
    }
  }

  async function copyReference(ref: string) {
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      setCopiedRef(true);
    }
  }

  const { currentUser, passInfo, plans, payments, payfast } = data;
  const activeTripsCount = data.activeTripsCount ?? 0;
  const expiryLabel = passInfo?.expiresAt
    ? new Date(passInfo.expiresAt).toLocaleDateString('en-ZA', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-brand-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Profile
        </Link>
        <Link
          href="/post"
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          Post a Ride →
        </Link>
      </div>

      {/* PayFast Return Status Banner */}
      {returnBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
            returnBanner.kind === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-brand-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="font-bold">{returnBanner.message}</div>
          {returnBanner.kind === 'success' && (
            <Link
              href="/post"
              className="inline-block px-3 py-1.5 rounded-lg bg-brand-700 text-white font-semibold hover:bg-brand-800"
            >
              Post a Lift Now →
            </Link>
          )}
        </div>
      )}

      {/* Auto-Downgrade / Expired Pass Notice */}
      {(expiredRedirect || passInfo?.status === 'expired') &&
        returnBanner?.kind !== 'success' && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
            <div className="font-bold">
              Driver Pass Expired — Switched to Passenger Status
            </div>
            <p className="leading-relaxed">
              Your 7-day free trial or subscription has ended, so your account
              was automatically switched to <strong>Passenger</strong>. Choose{' '}
              <strong>R80 Monthly Unlimited (30 days)</strong> or{' '}
              <strong>R30 7-Day Pass</strong> below — your status will
              automatically switch back to <strong>Driver</strong> as soon as
              payment is received.
            </p>
          </div>
        )}

      {/* PayFast Sandbox Mode Notice */}
      {payfast.sandbox && (
        <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-950">
          <strong className="font-bold">PayFast Sandbox Mode Active</strong>{' '}
          (Merchant <code>10000100</code>). Clicking <em>Pay via PayFast (Sandbox)</em>{' '}
          redirects to <code>sandbox.payfast.co.za</code> where you can complete a test
          payment at R0 real cost.
        </div>
      )}

      {/* Passengers Free & NLTA Section 69 Callout */}
      <div className="p-3.5 rounded-2xl bg-brand-50 border border-brand-200 flex items-start gap-2.5">
        <ShieldCheck className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
        <div className="text-xs text-brand-900 space-y-1">
          <strong className="block font-bold">
            100% Free for Passengers · Simple Flat Pass for Bona Fide Lift-Club Drivers
          </strong>
          <p className="leading-relaxed">
            Passengers never pay a platform fee. Drivers receive a{' '}
            <strong>7-Day Free Trial (up to {TRIAL_MAX_ACTIVE_TRIPS} active lifts)</strong>{' '}
            or unlock <strong>Unlimited Trip Posting</strong> with the R30 7-Day or R80
            Monthly Pass. In line with <strong>NLTA Section 69</strong>, LiftShare SA is
            a non-profit introduction platform only — driver passes cover listing access and
            do not verify, endorse, or insure drivers or vehicles.
          </p>
        </div>
      </div>

      {/* Active Driver Pass Status */}
      {!currentUser || !passInfo ? (
        <section className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2.5">
          <div className="text-sm font-bold text-amber-950">
            Sign In or Register Your Driver Account
          </div>
          <p className="text-xs text-amber-900 leading-relaxed">
            Sign in or create your LiftShare SA driver profile to activate your 7-Day Free
            Trial (up to {TRIAL_MAX_ACTIVE_TRIPS} lifts) or purchase a R80 Monthly / R30
            7-Day Unlimited Pass.
          </p>
          <Link
            href="/profile?register=driver#register-driver"
            className="inline-flex items-center px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
          >
            Sign In / Register Driver Account →
          </Link>
        </section>
      ) : (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Driver Membership ({currentUser.name})
              </div>
              <h1 className="text-lg font-bold text-zinc-900 mt-0.5">
                {passInfo.planLabel}
              </h1>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                passInfo.status === 'active'
                  ? 'bg-emerald-100 text-brand-800'
                  : passInfo.status === 'trial'
                    ? 'bg-amber-100 text-amber-900'
                    : passInfo.status === 'expired'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-zinc-100 text-zinc-700'
              }`}
            >
              {passInfo.isActive
                ? `${passInfo.daysLeft} day${passInfo.daysLeft === 1 ? '' : 's'} left`
                : passInfo.status === 'expired'
                  ? 'Expired'
                  : 'Not Activated'}
            </span>
          </div>

          <p className="text-xs text-zinc-600">
            {passInfo.isActive && expiryLabel
              ? passInfo.status === 'trial'
                ? `Trial active until ${expiryLabel}. Used ${activeTripsCount} of ${TRIAL_MAX_ACTIVE_TRIPS} active trial lifts — upgrade below for unlimited trips.`
                : `Active until ${expiryLabel}. You can post unlimited lifts across South Africa.`
              : passInfo.status === 'none'
                ? `Register your car on your Profile or Post a Ride to unlock your 7-Day Free Trial (up to ${TRIAL_MAX_ACTIVE_TRIPS} lifts), or choose an unlimited pass below.`
                : 'Your 7-day free trial or subscription has expired and your account switched to Passenger. Pay below to automatically restore Driver status.'}
          </p>
        </section>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Plan Cards: R80 Monthly Unlimited & R30 7-Day Unlimited */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {plans.map((plan) => {
          const isMonthly = plan.id === 'monthly_100';
          return (
            <div
              key={plan.id}
              className={`bg-white rounded-2xl p-4 shadow-sm border flex flex-col justify-between space-y-4 ${
                isMonthly ? 'border-brand-600 ring-1 ring-brand-600/20' : 'border-zinc-200'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      isMonthly
                        ? 'bg-brand-700 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    {plan.badge}
                  </span>
                  <span className="text-xs font-semibold text-zinc-500">
                    {plan.durationDays} days unlimited
                  </span>
                </div>

                <div>
                  <h2 className="font-bold text-base text-zinc-900">{plan.name}</h2>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-brand-800">
                      R{plan.amountZar}
                    </span>
                    <span className="text-xs text-zinc-500">
                      / {plan.durationDays} days
                    </span>
                  </div>
                </div>

                <p className="text-xs text-zinc-600 leading-relaxed">
                  {plan.description}
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  disabled={!currentUser || busyKey !== null}
                  onClick={() => startCheckout(plan.id, 'payfast')}
                  className="w-full h-10 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <CreditCard className="w-4 h-4" />
                  {busyKey === `${plan.id}-payfast`
                    ? 'Connecting to PayFast...'
                    : `Pay R${plan.amountZar} via PayFast${payfast.sandbox ? ' (Sandbox)' : ''}`}
                </button>

                <button
                  type="button"
                  disabled={!currentUser || busyKey !== null}
                  onClick={() => startCheckout(plan.id, 'eft')}
                  className="w-full h-10 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 disabled:opacity-60 text-zinc-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <Building2 className="w-4 h-4 text-zinc-600" />
                  {busyKey === `${plan.id}-eft`
                    ? 'Generating Reference...'
                    : `Pay R${plan.amountZar} via Manual EFT`}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Manual EFT Instructions Box */}
      {eftCheckout && (
        <section className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-amber-900">
              EFT Reference Generated — Pending Admin Approval
            </div>
            <p className="text-xs text-amber-950/90 mt-0.5">
              Transfer <strong>R{eftCheckout.payment.amountZar}</strong> using the exact
              reference below. Once confirmed by an administrator, your pass activates
              automatically.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-amber-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-zinc-500 block">Bank</span>
              <strong>{eftCheckout.eftDetails.bankName}</strong>
            </div>
            <div>
              <span className="text-zinc-500 block">Account Holder</span>
              <strong className="break-words">{eftCheckout.eftDetails.accountHolder}</strong>
            </div>
            <div>
              <span className="text-zinc-500 block">Account Number</span>
              <strong className="break-all">{eftCheckout.eftDetails.accountNumber}</strong>
            </div>
            <div>
              <span className="text-zinc-500 block">Branch Code</span>
              <strong>{eftCheckout.eftDetails.branchCode}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-amber-300 px-3 py-2">
            <div className="text-xs">
              <span className="text-zinc-500 mr-1.5">Payment Reference:</span>
              <strong className="text-sm font-mono text-brand-800">
                {eftCheckout.payment.reference}
              </strong>
            </div>
            <button
              type="button"
              onClick={() => copyReference(eftCheckout.payment.reference)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 text-brand-800 text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedRef ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </section>
      )}

      {/* Payment History */}
      {currentUser && (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
          <h2 className="font-bold text-sm text-zinc-900">Your Pass Payment History</h2>
          {payments.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No pass payments recorded yet for {currentUser.name}.
            </p>
          ) : (
            <div className="space-y-2 max-h-[55dvh] scroll-y-panel pr-1">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-zinc-900 flex items-center gap-1.5">
                      <span>
                        R{p.amountZar} ·{' '}
                        {p.planId === 'monthly_100'
                          ? 'Monthly Unlimited (30d)'
                          : '7-Day Pass (7d)'}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      Ref: <span className="font-mono">{p.reference}</span> ·{' '}
                      {p.provider.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {payfast.sandbox &&
                      p.provider === 'payfast' &&
                      p.status === 'pending' && (
                        <button
                          type="button"
                          disabled={confirmingRef === p.reference}
                          onClick={() => confirmSandboxPayment(p.reference)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                        >
                          {confirmingRef === p.reference
                            ? 'Confirming...'
                            : 'Confirm Sandbox'}
                        </button>
                      )}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold capitalize shrink-0 ${
                        p.status === 'paid'
                          ? 'bg-emerald-100 text-brand-800'
                          : p.status === 'pending_eft' || p.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {p.status === 'paid' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="flex flex-col items-center gap-1 text-center text-[11px] text-zinc-500">
        <div className="flex items-center gap-1.5">
          <BadgeCheck className="w-3.5 h-3.5 text-brand-700" />
          <span>
            Paying for a driver membership unlocks listing capacity only — LiftShare SA
            does not screen or verify drivers or vehicles. See our{' '}
            <Link href="/terms" className="font-semibold text-brand-700 underline">
              Terms &amp; Risk Notice
            </Link>
            .
          </span>
        </div>
        <div>
          Payments are processed for LiftShare SA, a subsidiary of{' '}
          <strong className="text-zinc-700">ClubRugbyTickets (Pty) Ltd</strong>.
        </div>
      </div>
    </div>
  );
}
