'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  CreditCard,
  Download,
  Phone,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { PushNotificationToggle } from '@/components/PushNotificationToggle';
import { getDriverPassInfo } from '@/lib/passInfo';
import type { User } from '@/lib/types';

export default function ProfilePage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [payfastSandbox, setPayfastSandbox] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Edit Vehicle / Profile form
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [bio, setBio] = useState('');

  // Register New Profile form
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBio, setNewBio] = useState('');
  const [newIsDriver, setNewIsDriver] = useState(true);
  const [newMake, setNewMake] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newColor, setNewColor] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newDriverPlan, setNewDriverPlan] = useState<'monthly_100' | 'weekly_30' | 'trial'>(
    'trial'
  );
  const [newEmail, setNewEmail] = useState('');
  const [registering, setRegistering] = useState(false);
  const [newPopiaConsent, setNewPopiaConsent] = useState(false);
  const [highlightRegister, setHighlightRegister] = useState(false);

  // POPIA Erasure Request
  const [erasureReason, setErasureReason] = useState('');
  const [erasureConfirm, setErasureConfirm] = useState(false);
  const [submittingErasure, setSubmittingErasure] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch('/api/users', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          currentUser: User | null;
          users: User[];
          payfastSandbox?: boolean;
        };
        setCurrentUser(data.currentUser);
        setUsers(data.users);
        setPayfastSandbox(Boolean(data.payfastSandbox));
        if (data.currentUser) {
          setVehicleMake(data.currentUser.vehicleMake ?? '');
          setVehicleModel(data.currentUser.vehicleModel ?? '');
          setVehicleColor(data.currentUser.vehicleColor ?? '');
          setVehiclePlate(data.currentUser.vehiclePlate ?? '');
          setBio(data.currentUser.bio ?? '');
        } else {
          setVehicleMake('');
          setVehicleModel('');
          setVehicleColor('');
          setVehiclePlate('');
          setBio('');
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (loading) return;
    if (
      typeof window !== 'undefined' &&
      (window.location.search.includes('register=driver') ||
        window.location.hash === '#register-driver')
    ) {
      setNewIsDriver(true);
      setHighlightRegister(true);
      const el = document.getElementById('register-driver');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [loading]);

  async function switchAccount(id: string) {
    setError(null);
    setStatusMsg(null);
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ switchUserId: id }),
    });
    if (res.ok) {
      await loadData();
      window.dispatchEvent(new Event('liftshare:session-updated'));
      setStatusMsg('Switched active demo profile.');
      router.refresh();
    }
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
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? 'Failed to save profile.');
      return;
    }
    await loadData();
    window.dispatchEvent(new Event('liftshare:session-updated'));
    setStatusMsg('Profile & vehicle details saved.');
  }

  async function registerUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!newPopiaConsent) {
      setError('Please accept the POPIA Privacy Notice to register an account.');
      return;
    }
    setRegistering(true);
    try {
      const registrationPlan = newIsDriver ? newDriverPlan : 'trial';
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          phone: newPhone,
          bio: newBio,
          isDriver: newIsDriver,
          registrationPlan,
          popiaConsent: newPopiaConsent,
          vehicleMake: newIsDriver ? newMake : null,
          vehicleModel: newIsDriver ? newModel : null,
          vehicleColor: newIsDriver ? newColor : null,
          vehiclePlate: newIsDriver ? newPlate : null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not register profile.');
        return;
      }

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
      setNewEmail('');
      setNewBio('');
      setNewMake('');
      setNewModel('');
      setNewColor('');
      setNewPlate('');
      setNewPopiaConsent(false);
      await loadData();
      window.dispatchEvent(new Event('liftshare:session-updated'));
      setStatusMsg('New profile created and activated!');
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

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-center text-xs text-zinc-500">
        Loading profile...
      </div>
    );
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
        <section className="bg-brand-50 border border-brand-200 rounded-2xl p-4 space-y-1.5">
          <h1 className="text-base font-bold text-brand-900">
            Welcome to LiftShare SA
          </h1>
          <p className="text-xs text-brand-900/90 leading-relaxed">
            No profiles exist on this server yet — create your first driver or
            passenger profile below to start sharing lifts.
          </p>
        </section>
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
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-800">
            {currentUser.isDriver
              ? 'Car Owner'
              : currentUser.driverPlan === 'expired'
                ? 'Passenger (Pass Expired)'
                : 'Passenger'}
          </span>
        </div>

        {/* Verification Badges */}
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-brand-800 text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mobile OTP Verified
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-brand-800 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {currentUser.idVerified ? 'SA ID Verified' : 'SA ID Pending'}
          </span>
          {currentUser.isDriver && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-brand-800 text-xs font-semibold">
              <Car className="w-3.5 h-3.5" />
              {currentUser.licenseVerified ? "Driver's License Verified" : 'License Pending'}
            </span>
          )}
        </div>

        {/* Driver Membership Summary */}
        {(() => {
          const passInfo = getDriverPassInfo(currentUser);
          return (
            <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-bold text-zinc-900">
                  {passInfo.planLabel}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {passInfo.isActive
                    ? `${passInfo.daysLeft} day(s) remaining · Unlimited lifts`
                    : passInfo.status === 'expired'
                      ? 'Switched to Passenger — pay R100/mo or R30/7-day to restore Driver status'
                      : 'Passengers ride free · Add a car for 7-day free driver pass'}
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

      {/* Quick Demo Account Switcher */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
        <h2 className="font-bold text-sm text-zinc-900">
          Switch Demo Profile (Test Driver & Passenger Sides)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {users.map((u) => {
            const active = u.id === currentUser.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => switchAccount(u.id)}
                className={`text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                  active
                    ? 'border-brand-600 bg-brand-50/80'
                    : 'border-zinc-200 hover:border-brand-300 bg-zinc-50/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-zinc-900 truncate">
                    {u.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {u.isDriver
                      ? `${u.vehicleColor ?? ''} ${u.vehicleMake ?? ''} ${u.vehicleModel ?? ''} · ${u.vehiclePlate ?? ''}`
                      : 'Verified Passenger'}
                  </div>
                </div>
                {active && <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Edit Current Bio & Vehicle */}
      <form
        onSubmit={saveProfile}
        className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
      >
        <h2 className="font-bold text-sm text-zinc-900">
          Update Bio & Vehicle Details
        </h2>
        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Short bio (commute schedule, pickup preferences)..."
          className="w-full p-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
        />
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

      {/* Register New User */}
      <form
        id="register-driver"
        onSubmit={registerUser}
        className={`bg-white rounded-2xl shadow-sm p-4 space-y-3 border transition ${
          highlightRegister
            ? 'border-brand-600 ring-2 ring-brand-600/25'
            : 'border-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-brand-700" />
          <h2 className="font-bold text-sm text-zinc-900">
            Register a New LiftShare SA Account
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
        </div>

        <input
          value={newBio}
          onChange={(e) => setNewBio(e.target.value)}
          placeholder="Short bio (optional)"
          className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
        />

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
                placeholder="License Plate"
                className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs uppercase"
              />
            </div>

            <div className="p-3 rounded-xl bg-brand-50/70 border border-brand-200 space-y-2">
              <div className="text-xs font-bold text-brand-900">
                Driver Registration Payment Plan (
                {payfastSandbox ? 'PayFast Sandbox' : 'PayFast'})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'trial',
                      title: 'R0 / 7-Day Free Pass',
                      sub: 'New Driver Free Pass (7 days)',
                    },
                    {
                      id: 'monthly_100',
                      title: 'R100 / 30 days',
                      sub: `${payfastSandbox ? 'PayFast Sandbox' : 'PayFast Live'} · Unlimited`,
                    },
                    {
                      id: 'weekly_30',
                      title: 'R30 / 7 days',
                      sub: `${payfastSandbox ? 'PayFast Sandbox' : 'PayFast Live'} · Occasional`,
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

              {newDriverPlan !== 'trial' && (
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={
                    payfastSandbox
                      ? 'Email for PayFast receipt (optional — uses PayFast sandbox test email if blank)'
                      : 'Email for PayFast receipt (recommended)'
                  }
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

        <button
          type="submit"
          disabled={registering}
          className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <CreditCard className="w-3.5 h-3.5" />
          {registering
            ? 'Preparing Account & PayFast...'
            : newIsDriver && newDriverPlan !== 'trial'
              ? `Register & Pay R${newDriverPlan === 'monthly_100' ? 100 : 30} via ${payfastSandbox ? 'PayFast Sandbox' : 'PayFast'}`
              : 'Create & Switch to Account'}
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
            <div className="font-bold">
              POPIA Data Removal Request Pending
            </div>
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
