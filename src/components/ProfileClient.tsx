'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  CreditCard,
  Download,
  LogIn,
  LogOut,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { PushNotificationToggle } from '@/components/PushNotificationToggle';
import { getDriverPassInfo } from '@/lib/passInfo';
import type { User } from '@/lib/types';

interface PendingGoogleUser {
  email: string;
  name: string;
}

interface ProfileClientProps {
  initialUser: User | null;
  payfastSandbox: boolean;
  initialGoogleOAuthEnabled?: boolean;
  initialPendingGoogle?: PendingGoogleUser | null;
}

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.5l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.2 4.6 3.6 7.5z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.6 0 4.7-.9 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.8 5.3 8.8 5.3z"
      />
      <path
        fill="#4285F4"
        d="M20.9 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2 3.1l2.9 2.4c1.7-1.6 2.6-4 2.6-7.8z"
      />
    </svg>
  );
}

export function ProfileClient({
  initialUser,
  payfastSandbox: initialSandbox,
  initialGoogleOAuthEnabled = false,
  initialPendingGoogle = null,
}: ProfileClientProps) {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(initialUser);
  const [payfastSandbox, setPayfastSandbox] = useState(initialSandbox);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(
    initialGoogleOAuthEnabled
  );
  const [pendingGoogle, setPendingGoogle] = useState<PendingGoogleUser | null>(
    initialPendingGoogle
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sign In form
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginConfirmName, setLoginConfirmName] = useState('');
  const [needsLegacyNameConfirm, setNeedsLegacyNameConfirm] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  // Edit Profile / Vehicle / Emergency Contact form
  const [vehicleMake, setVehicleMake] = useState(initialUser?.vehicleMake ?? '');
  const [vehicleModel, setVehicleModel] = useState(initialUser?.vehicleModel ?? '');
  const [vehicleColor, setVehicleColor] = useState(initialUser?.vehicleColor ?? '');
  const [vehiclePlate, setVehiclePlate] = useState(initialUser?.vehiclePlate ?? '');
  const [bio, setBio] = useState(initialUser?.bio ?? '');
  const [emergencyContactName, setEmergencyContactName] = useState(
    initialUser?.emergencyContactName ?? ''
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    initialUser?.emergencyContactPhone ?? ''
  );

  // Register New Account form
  const [newName, setNewName] = useState(initialPendingGoogle?.name ?? '');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newBio, setNewBio] = useState('');
  const [newEmergencyName, setNewEmergencyName] = useState('');
  const [newEmergencyPhone, setNewEmergencyPhone] = useState('');
  const [newIsDriver, setNewIsDriver] = useState(true);
  const [newMake, setNewMake] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newColor, setNewColor] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newDriverPlan, setNewDriverPlan] = useState<
    'monthly_100' | 'weekly_30' | 'trial'
  >('trial');
  const [newEmail, setNewEmail] = useState(initialPendingGoogle?.email ?? '');
  const [registering, setRegistering] = useState(false);
  const [newPopiaConsent, setNewPopiaConsent] = useState(false);
  const [newTermsAccepted, setNewTermsAccepted] = useState(false);
  const [highlightRegister, setHighlightRegister] = useState(false);

  // POPIA Erasure Request
  const [erasureReason, setErasureReason] = useState('');
  const [erasureConfirm, setErasureConfirm] = useState(false);
  const [submittingErasure, setSubmittingErasure] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch('/api/users', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        currentUser: User | null;
        payfastSandbox?: boolean;
        googleOAuthEnabled?: boolean;
        pendingGoogle?: PendingGoogleUser | null;
      };
      setCurrentUser(data.currentUser);
      setPayfastSandbox(Boolean(data.payfastSandbox));
      if (typeof data.googleOAuthEnabled === 'boolean') {
        setGoogleOAuthEnabled(data.googleOAuthEnabled);
      }
      setPendingGoogle(data.pendingGoogle ?? null);
      if (data.pendingGoogle) {
        setNewName((prev) => prev || data.pendingGoogle!.name);
        setNewEmail((prev) => prev || data.pendingGoogle!.email);
      }
      if (data.currentUser) {
        setVehicleMake(data.currentUser.vehicleMake ?? '');
        setVehicleModel(data.currentUser.vehicleModel ?? '');
        setVehicleColor(data.currentUser.vehicleColor ?? '');
        setVehiclePlate(data.currentUser.vehiclePlate ?? '');
        setBio(data.currentUser.bio ?? '');
        setEmergencyContactName(data.currentUser.emergencyContactName ?? '');
        setEmergencyContactPhone(data.currentUser.emergencyContactPhone ?? '');
      } else {
        setVehicleMake('');
        setVehicleModel('');
        setVehicleColor('');
        setVehiclePlate('');
        setBio('');
        setEmergencyContactName('');
        setEmergencyContactPhone('');
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const googleError = params.get('googleError');
    if (googleError === 'banned') {
      setError(
        'This Google account has been permanently restricted from LiftShare SA following a safety review.'
      );
    } else if (googleError === 'already_linked') {
      setError('This Google account is already linked to another LiftShare SA profile.');
    } else if (googleError === 'unverified_email') {
      setError('Your Google account email is not verified.');
    } else if (googleError === 'not_configured') {
      setError('Google Sign-In is not configured yet on the server.');
    } else if (googleError && googleError !== 'cancelled') {
      setError('Google Sign-In could not be completed. Please try again.');
    }
    if (params.get('googleLinked') === '1') {
      setStatusMsg('Google account linked! You can now sign in with 1 click using Google.');
    }

    if (
      params.get('register') === 'driver' ||
      params.get('googleSignup') === '1' ||
      window.location.hash === '#register-driver'
    ) {
      if (params.get('register') === 'driver') {
        setNewIsDriver(true);
      }
      setHighlightRegister(true);
      const el = document.getElementById('register-driver');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    setSigningIn(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          phone: loginPhone,
          password: loginPassword,
          confirmName: needsLegacyNameConfirm ? loginConfirmName : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        code?: string;
        currentUser?: User;
      };
      if (!res.ok) {
        if (data.code === 'PASSWORD_SETUP_REQUIRED') {
          setNeedsLegacyNameConfirm(true);
        }
        setError(data.error ?? 'Sign in failed.');
        return;
      }

      setLoginPhone('');
      setLoginPassword('');
      setLoginConfirmName('');
      setNeedsLegacyNameConfirm(false);
      await loadData();
      window.dispatchEvent(new Event('liftshare:session-updated'));
      setStatusMsg('Signed in successfully.');
      router.refresh();
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    setError(null);
    setStatusMsg(null);
    await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setCurrentUser(null);
    window.dispatchEvent(new Event('liftshare:session-updated'));
    setStatusMsg('Signed out.');
    router.refresh();
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const res = await fetch('/api/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bio,
        vehicleMake,
        vehicleModel,
        vehicleColor,
        vehiclePlate,
        emergencyContactName,
        emergencyContactPhone,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? 'Failed to save profile.');
      return;
    }
    await loadData();
    window.dispatchEvent(new Event('liftshare:session-updated'));
    setStatusMsg('Profile, emergency contact & vehicle details saved.');
  }

  async function registerUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!newPopiaConsent) {
      setError('Please accept the POPIA Privacy Notice to register an account.');
      return;
    }
    if (!newTermsAccepted) {
      setError(
        'Please accept the Terms of Use & Own-Risk Disclaimer before registering.'
      );
      return;
    }
    if (!pendingGoogle && newPassword.length < 6) {
      setError('Please choose a password of at least 6 characters.');
      return;
    }
    setRegistering(true);
    try {
      const registrationPlan = newIsDriver ? newDriverPlan : 'trial';
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: pendingGoogle ? 'complete_google_registration' : 'register',
          name: newName,
          phone: newPhone,
          password: pendingGoogle ? undefined : newPassword,
          bio: newBio,
          emergencyContactName: newEmergencyName || null,
          emergencyContactPhone: newEmergencyPhone || null,
          isDriver: newIsDriver,
          registrationPlan,
          popiaConsent: newPopiaConsent,
          termsAccepted: newTermsAccepted,
          vehicleMake: newIsDriver ? newMake : null,
          vehicleModel: newIsDriver ? newModel : null,
          vehicleColor: newIsDriver ? newColor : null,
          vehiclePlate: newIsDriver ? newPlate : null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not register account.');
        return;
      }
      setPendingGoogle(null);

      if (
        newIsDriver &&
        (newDriverPlan === 'monthly_100' || newDriverPlan === 'weekly_30')
      ) {
        const payRes = await fetch('/api/payments/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planId: newDriverPlan,
            method: 'payfast',
            email: newEmail,
            source: 'registration',
          }),
        });
        const payData = (await payRes.json()) as {
          error?: string;
          payfastUrl?: string;
          fields?: Record<string, string>;
        };
        if (!payRes.ok || !payData.payfastUrl || !payData.fields) {
          setError(
            payData.error ??
              `Account created, but ${payfastSandbox ? 'PayFast Sandbox' : 'PayFast'} checkout could not start. You can retry on /billing.`
          );
          await loadData();
          return;
        }

        const form = document.createElement('form');
        form.method = 'POST';
        form.action = payData.payfastUrl;
        for (const [k, v] of Object.entries(payData.fields)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
        return;
      }

      setNewName('');
      setNewPhone('');
      setNewPassword('');
      setNewEmail('');
      setNewBio('');
      setNewEmergencyName('');
      setNewEmergencyPhone('');
      setNewMake('');
      setNewModel('');
      setNewColor('');
      setNewPlate('');
      setNewPopiaConsent(false);
      setNewTermsAccepted(false);
      await loadData();
      window.dispatchEvent(new Event('liftshare:session-updated'));
      setStatusMsg('Account created and signed in!');
      router.refresh();
    } finally {
      setRegistering(false);
    }
  }

  async function submitPopiaErasure(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!erasureConfirm) {
      setError('Please tick the confirmation box to request POPIA data removal.');
      return;
    }
    setSubmittingErasure(true);
    try {
      const res = await fetch('/api/popia/erasure-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: erasureReason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not submit POPIA removal request.');
        return;
      }
      setErasureReason('');
      setErasureConfirm(false);
      await loadData();
      setStatusMsg(
        'POPIA data removal request submitted. An administrator will permanently erase your personal details.'
      );
    } finally {
      setSubmittingErasure(false);
    }
  }

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-brand-800">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {!currentUser && (
        <>
          <section className="bg-brand-50 border border-brand-200 rounded-2xl p-4 space-y-1.5">
            <h1 className="text-base font-bold text-brand-900">
              Sign In or Create Your LiftShare SA Account
            </h1>
            <p className="text-xs text-brand-900/90 leading-relaxed">
              Sign in with your South African mobile number and password, or register a
              new driver/passenger account below.
            </p>
          </section>

          {/* Sign In Card */}
          <form
            onSubmit={handleSignIn}
            className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <LogIn className="w-4 h-4 text-brand-700" />
              <h2 className="font-bold text-sm text-zinc-900">
                Sign In to Existing Account
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder="SA Mobile (e.g. 082 555 1234)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                required
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Password"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
            </div>

            {needsLegacyNameConfirm && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="text-[11px] font-semibold text-amber-950">
                  Existing account security upgrade: confirm your registered full name to
                  save the password entered above.
                </div>
                <input
                  required
                  value={loginConfirmName}
                  onChange={(e) => setLoginConfirmName(e.target.value)}
                  placeholder="Enter your registered full name"
                  className="w-full h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={signingIn}
                className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing In...' : 'Sign In'}
              </button>

              {googleOAuthEnabled && (
                <a
                  href="/api/auth/google?next=/"
                  className="px-4 py-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold inline-flex items-center gap-2 shadow-xs"
                >
                  <GoogleLogo />
                  Continue with Google
                </a>
              )}
            </div>
          </form>
        </>
      )}

      {/* Active Profile Card */}
      {currentUser && (
        <>
          <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full bg-brand-700 text-white font-bold text-base flex items-center justify-center">
                  {currentUser.name
                    .split(' ')
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')}
                </div>
                <div>
                  <h1 className="font-bold text-base text-zinc-900">
                    {currentUser.name}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {currentUser.phone}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                      {currentUser.rating.toFixed(1)}
                    </span>
                    <span>· {currentUser.ridesCount} lifts</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-800">
                  {currentUser.isDriver
                    ? 'Car Owner'
                    : currentUser.driverPlan === 'expired'
                      ? 'Passenger (Pass Expired)'
                      : 'Passenger'}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out
                </button>
              </div>
            </div>

            {/* Neutral Account Facts (Self-Vetting Noticeboard Model) */}
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-700 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                Mobile Registered
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-700 text-xs font-semibold">
                Member since{' '}
                {new Date(currentUser.createdAt).toLocaleDateString('en-ZA', {
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold">
                Self-Vetted Community Account
              </span>
              {currentUser.googleLinked ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-brand-800 border border-emerald-200 text-xs font-semibold">
                  <GoogleLogo />
                  Google Linked{currentUser.email ? ` (${currentUser.email})` : ''}
                </span>
              ) : (
                googleOAuthEnabled && (
                  <a
                    href="/api/auth/google?mode=link&next=/profile"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold"
                  >
                    <GoogleLogo />
                    Link Google Account
                  </a>
                )
              )}
            </div>

            {/* Driver Membership Summary */}
            {(() => {
              const passInfo = getDriverPassInfo(currentUser);
              return (
                <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <div className="font-bold text-zinc-900">{passInfo.planLabel}</div>
                    <div className="text-[11px] text-zinc-500">
                      {passInfo.isActive
                        ? `${passInfo.daysLeft} day(s) remaining · Unlimited lifts`
                        : passInfo.status === 'expired'
                          ? 'Switched to Passenger — pay R80/mo or R30/7-day to restore Driver status'
                          : 'Passengers ride free · Add a car for 30-day free trial (unlimited lifts)'}
                    </div>
                  </div>
                  <Link
                    href="/billing"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold shrink-0"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Driver Pass
                  </Link>
                </div>
              );
            })()}
          </section>

          {/* Lock-Screen Web Push Notifications */}
          <PushNotificationToggle variant="card" />

          {/* Edit Current Bio, Emergency Contact & Vehicle */}
          <form
            onSubmit={saveProfile}
            className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
          >
            <h2 className="font-bold text-sm text-zinc-900">
              Safety Emergency Contact, Bio &amp; Vehicle Details
            </h2>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short bio (commute schedule, pickup preferences)..."
              className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
            />

            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
              <div className="text-xs font-bold text-brand-900 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-brand-700" />
                Trusted Emergency Contact (Used by WhatsApp Share My Trip)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Emergency Contact Name (e.g. Mom / Partner)"
                  className="h-9 px-3 rounded-xl border border-emerald-200 bg-white text-xs"
                />
                <input
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="Emergency Mobile (e.g. 083 555 9876)"
                  className="h-9 px-3 rounded-xl border border-emerald-200 bg-white text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={vehicleMake}
                onChange={(e) => setVehicleMake(e.target.value)}
                placeholder="Vehicle Make (e.g. Toyota)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                placeholder="Model (e.g. Corolla)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                value={vehicleColor}
                onChange={(e) => setVehicleColor(e.target.value)}
                placeholder="Colour (e.g. White)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                placeholder="Plate (e.g. CEY 4821)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold"
            >
              Save Profile Changes
            </button>
          </form>
        </>
      )}

      {/* Register New Account */}
      <form
        id="register-driver"
        onSubmit={registerUser}
        className={`bg-white rounded-2xl shadow-sm p-4 space-y-3 border transition ${
          highlightRegister
            ? 'border-brand-600 ring-2 ring-brand-600/25'
            : 'border-zinc-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-brand-700" />
            <h2 className="font-bold text-sm text-zinc-900">
              {pendingGoogle
                ? 'Complete Your Google Account Registration'
                : 'Register a New LiftShare SA Account'}
            </h2>
          </div>
          {!currentUser && googleOAuthEnabled && !pendingGoogle && (
            <a
              href="/api/auth/google?next=/profile"
              className="px-3 py-1.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-[11px] font-semibold inline-flex items-center gap-1.5"
            >
              <GoogleLogo />
              Sign up with Google
            </a>
          )}
        </div>

        {pendingGoogle && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-900">
            <div className="flex items-center gap-2">
              <GoogleLogo />
              <span>
                Signed in with Google as <strong>{pendingGoogle.email}</strong>. Add
                your SA mobile number and accept POPIA &amp; Terms below to finish.
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await fetch('/api/users', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'clear_google_pending' }),
                });
                setPendingGoogle(null);
              }}
              className="text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 underline"
            >
              Cancel Google
            </button>
          </div>
        )}

        <div
          className={`grid grid-cols-1 ${
            pendingGoogle ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          } gap-2`}
        >
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Full Name"
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
          />
          <input
            required
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="SA Mobile (e.g. 082 555 1234)"
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
          />
          {!pendingGoogle && (
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
            />
          )}
        </div>

        <input
          value={newBio}
          onChange={(e) => setNewBio(e.target.value)}
          placeholder="Short bio (optional)"
          className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            value={newEmergencyName}
            onChange={(e) => setNewEmergencyName(e.target.value)}
            placeholder="Emergency Contact Name (optional)"
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
          />
          <input
            value={newEmergencyPhone}
            onChange={(e) => setNewEmergencyPhone(e.target.value)}
            placeholder="Emergency Contact Mobile (optional)"
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 cursor-pointer">
          <input
            type="checkbox"
            checked={newIsDriver}
            onChange={(e) => setNewIsDriver(e.target.checked)}
            className="rounded border-zinc-300 text-brand-700"
          />
          Register as a Car Owner (add vehicle to post lifts)
        </label>

        {newIsDriver && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                value={newMake}
                onChange={(e) => setNewMake(e.target.value)}
                placeholder="Make (e.g. VW)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                required
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                placeholder="Model (e.g. Polo)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                required
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                placeholder="Colour"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
              />
              <input
                required
                value={newPlate}
                onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
                placeholder="License Plate (kept private until confirmation)"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs uppercase"
              />
            </div>

            <div className="p-3 rounded-xl bg-brand-50/70 border border-brand-200 space-y-2">
              <div className="text-xs font-bold text-brand-900">
                Driver Membership Plan (
                {payfastSandbox ? 'PayFast Sandbox' : 'PayFast'})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'trial',
                      title: 'R0 / 30-Day Free Trial',
                      sub: 'Unlimited lifts · 30 days',
                    },
                    {
                      id: 'monthly_100',
                      title: 'R80 / 30 days',
                      sub: `${payfastSandbox ? 'PayFast Sandbox' : 'PayFast Live'} · Unlimited`,
                    },
                    {
                      id: 'weekly_30',
                      title: 'R30 / 7 days',
                      sub: `${payfastSandbox ? 'PayFast Sandbox' : 'PayFast Live'} · Unlimited`,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNewDriverPlan(opt.id)}
                    className={`text-left p-2.5 rounded-xl border text-xs transition ${
                      newDriverPlan === opt.id
                        ? 'bg-white border-brand-700 ring-1 ring-brand-700 text-brand-900'
                        : 'bg-white/60 border-zinc-200 text-zinc-700 hover:border-brand-300'
                    }`}
                  >
                    <div className="font-bold">{opt.title}</div>
                    <div className="text-[10px] text-zinc-500 mt-0.5">{opt.sub}</div>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-brand-900/80">
                Note: Membership plans unlock trip listing capacity only — LiftShare SA
                does not verify, endorse, or insure drivers or vehicles.
              </p>

              {newDriverPlan !== 'trial' && (
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email for PayFast receipt (recommended)"
                  className="w-full h-9 px-3 rounded-xl border border-brand-200 bg-white text-xs"
                />
              )}
            </div>
          </div>
        )}

        <label className="flex items-start gap-2 text-xs text-zinc-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={newPopiaConsent}
            onChange={(e) => setNewPopiaConsent(e.target.checked)}
            className="mt-0.5 rounded border-zinc-300 text-brand-700"
          />
          <span>
            I consent to LiftShare SA processing my personal and vehicle info in line
            with the{' '}
            <Link href="/privacy" className="text-brand-700 font-semibold underline">
              POPIA Privacy Notice
            </Link>
            .
          </span>
        </label>

        {/* Conspicuous CPA Section 49 Terms & Own-Risk Notice */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 cursor-pointer">
          <input
            type="checkbox"
            checked={newTermsAccepted}
            onChange={(e) => setNewTermsAccepted(e.target.checked)}
            className="mt-0.5 rounded border-amber-400 text-brand-700"
          />
          <span className="leading-relaxed">
            <strong>Important Notice (CPA Section 49):</strong> I understand LiftShare SA
            is an introduction noticeboard only — it does <strong>not</strong> verify
            IDs, driver&apos;s licences, insurance, or vehicles. I accept full
            responsibility for vetting co-travellers and agree to the{' '}
            <Link href="/terms" className="text-brand-800 font-bold underline">
              Terms of Use &amp; Own-Risk Disclaimer
            </Link>
            .
          </span>
        </label>

        <button
          type="submit"
          disabled={registering}
          className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <CreditCard className="w-3.5 h-3.5" />
          {registering
            ? 'Preparing Account & PayFast...'
            : newIsDriver && newDriverPlan !== 'trial'
              ? `Register & Pay R${newDriverPlan === 'monthly_100' ? 80 : 30} via ${payfastSandbox ? 'PayFast Sandbox' : 'PayFast'}`
              : 'Create Account & Sign In'}
        </button>
      </form>

      {/* POPIA Data Rights & Removal Request */}
      {currentUser && (
        <section
          id="popia-rights"
          className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-brand-700" />
                POPIA Privacy &amp; Data Removal (Act 4 of 2013)
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Download your stored personal information or request permanent removal.
              </p>
            </div>
            <Link
              href="/privacy"
              className="text-xs font-semibold text-brand-700 hover:underline shrink-0"
            >
              Read Policy
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/popia/export"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-semibold text-zinc-800"
            >
              <Download className="w-3.5 h-3.5 text-brand-700" />
              Download My Data (JSON)
            </a>
          </div>

          {currentUser.deletionRequestedAt ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
              <div className="font-bold">POPIA Data Removal Request Pending</div>
              <p>
                Submitted on{' '}
                {new Date(currentUser.deletionRequestedAt).toLocaleString('en-ZA')}.
                Once processed by the administrator in <code>/admin</code>, your
                profile, vehicle details, trips, and messages will be permanently erased.
              </p>
            </div>
          ) : (
            <form
              onSubmit={submitPopiaErasure}
              className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2.5"
            >
              <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" />
                Request Removal of My Info (POPIA Section 24)
              </div>
              <input
                type="text"
                value={erasureReason}
                onChange={(e) => setErasureReason(e.target.value)}
                placeholder="Optional reason (e.g. No longer driving, remove vehicle & phone)"
                className="w-full h-9 px-3 rounded-lg border border-rose-200 bg-white text-xs"
              />
              <label className="flex items-start gap-2 text-xs text-rose-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={erasureConfirm}
                  onChange={(e) => setErasureConfirm(e.target.checked)}
                  className="mt-0.5 rounded border-rose-300 text-rose-700"
                />
                <span>
                  I request LiftShare SA to permanently delete my personal, vehicle,
                  trip, and chat data under POPIA.
                </span>
              </label>
              <button
                type="submit"
                disabled={submittingErasure}
                className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {submittingErasure
                  ? 'Submitting Request...'
                  : 'Submit POPIA Removal Request'}
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
