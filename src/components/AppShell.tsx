'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Car,
  Compass,
  CreditCard,
  Lock,
  LogOut,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { getDriverPassInfo, shouldShowSubscriptionCta } from '@/lib/passInfo';
import type { User } from '@/lib/types';
import { PushNotificationToggle } from './PushNotificationToggle';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [adminContactEmail, setAdminContactEmail] = useState('clubrugbytickets@gmail.com');
  const [pendingCount, setPendingCount] = useState(0);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      const [uRes, rRes] = await Promise.all([
        fetch('/api/users', { cache: 'no-store' }),
        fetch('/api/requests', { cache: 'no-store' }),
      ]);
      if (uRes.ok) {
        const uData = (await uRes.json()) as {
          currentUser: User | null;
          adminContactEmail?: string;
        };
        setCurrentUser(uData.currentUser);
        if (uData.adminContactEmail) {
          setAdminContactEmail(uData.adminContactEmail);
        }
      }
      if (rRes.ok) {
        const rData = (await rRes.json()) as { requests: Array<{ status: string }> };
        setPendingCount(
          rData.requests.filter((r) => r.status === 'pending' || r.status === 'confirmed').length
        );
      }
    } catch {
      // Ignore transient load error
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession, pathname]);

  useEffect(() => {
    const handler = () => loadSession();
    window.addEventListener('liftshare:session-updated', handler);
    return () => window.removeEventListener('liftshare:session-updated', handler);
  }, [loadSession]);

  async function handleSignOut() {
    setShowUserMenu(false);
    await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setCurrentUser(null);
    setPendingCount(0);
    window.dispatchEvent(new Event('liftshare:session-updated'));
    router.refresh();
  }

  const navItems = [
    { href: '/', label: 'Trips', icon: Compass, match: (p: string) => p === '/' || p.startsWith('/trips') },
    { href: '/post', label: 'Post', icon: PlusCircle, match: (p: string) => p.startsWith('/post') },
    { href: '/messages', label: 'Messages', icon: MessageCircle, match: (p: string) => p.startsWith('/messages'), badge: pendingCount },
    { href: '/profile', label: 'Profile', icon: UserIcon, match: (p: string) => p.startsWith('/profile') },
  ];

  return (
    <div className="min-h-[100dvh] bg-stonebg text-zinc-900 flex flex-col">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-brand-700 text-white shadow-sm pt-safe">
        <div className="max-w-4xl mx-auto px-2.5 sm:px-4 h-14 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Car className="w-4 h-4 text-amber-300" />
            </div>
            <div className="leading-tight truncate">
              <div className="font-bold tracking-tight text-sm sm:text-base flex items-center gap-1">
                LiftShare <span className="text-amber-300">SA</span>
              </div>
              <div className="text-[11px] text-emerald-100/90 hidden sm:block">
                South Africa Ride Sharing
              </div>
            </div>
          </Link>

          {/* Desktop Inline Nav */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active = item.match(pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 transition ${
                    active ? 'bg-white/20 text-white' : 'text-emerald-100 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[11px] font-bold bg-amber-400 text-zinc-950">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls: Push Alerts + Admin Login + Safety Guide + Account Menu */}
          <div className="flex items-center gap-1 sm:gap-1.5 relative shrink-0">
            <PushNotificationToggle variant="icon" />

            <Link
              href="/admin/login"
              aria-label="Admin Login"
              title="Admin Login"
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition text-emerald-100 hover:text-white shrink-0"
            >
              <Lock className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={() => setShowSafetyModal(true)}
              aria-label="SA Safety and NLTA Cost-Sharing Guide"
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition text-emerald-100 hover:text-white shrink-0"
              title="Trust, Safety & NLTA Cost-Sharing"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>

            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowUserMenu((v) => !v)}
                  className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition rounded-full pl-2 pr-2.5 sm:pl-2.5 sm:pr-3 py-1 text-xs font-medium max-w-[130px] sm:max-w-[155px]"
                >
                  <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />
                  <span className="truncate">{currentUser.name.split(' ')[0]}</span>
                  <span className="text-[10px] text-emerald-100/90 uppercase hidden sm:inline">
                    {currentUser.isDriver ? 'Driver' : 'Rider'}
                  </span>
                </button>

                {showUserMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowUserMenu(false)}
                    />
                    <div className="absolute right-0 top-11 z-50 w-60 max-w-[calc(100vw-1rem)] bg-white text-zinc-900 rounded-2xl shadow-xl border border-zinc-200 p-2 space-y-1">
                      <div className="px-2.5 py-2 border-b border-zinc-100">
                        <div className="text-xs font-bold text-zinc-900 truncate">
                          {currentUser.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">
                          {currentUser.isDriver
                            ? `${currentUser.vehicleColor ?? ''} ${currentUser.vehicleMake ?? ''} ${currentUser.vehicleModel ?? ''}`.trim() ||
                              'Driver Account'
                            : 'Passenger Account'}
                        </div>
                      </div>

                      <Link
                        href="/profile"
                        onClick={() => setShowUserMenu(false)}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
                      >
                        <UserIcon className="w-3.5 h-3.5 text-brand-700" />
                        My Profile &amp; Safety
                      </Link>
                      {(() => {
                        const passInfo = getDriverPassInfo(currentUser);
                        if (!shouldShowSubscriptionCta(passInfo)) return null;
                        return (
                          <Link
                            href="/billing"
                            onClick={() => setShowUserMenu(false)}
                            className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-amber-800 hover:bg-amber-50"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-amber-700" />
                            {passInfo.status === 'expired'
                              ? 'Renew Driver Pass (R80/mo · R30/7d)'
                              : passInfo.status === 'trial'
                                ? `Trial Ending Soon (${passInfo.daysLeft}d left)`
                                : 'Driver Pass (R80/mo · R30/7d)'}
                          </Link>
                        );
                      })()}
                      <Link
                        href="/privacy"
                        onClick={() => setShowUserMenu(false)}
                        className="block px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-zinc-600 hover:bg-zinc-100"
                      >
                        POPIA Privacy Notice
                      </Link>
                      <Link
                        href="/terms"
                        onClick={() => setShowUserMenu(false)}
                        className="block px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-zinc-600 hover:bg-zinc-100"
                      >
                        Terms &amp; Own-Risk Disclaimer
                      </Link>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <Link
                href="/profile"
                className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition rounded-full px-3 py-1 text-xs font-semibold"
              >
                <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-2.5 sm:px-4 pt-4 pb-24 md:pb-10">
        {children}
        <footer className="mt-8 pt-4 border-t border-zinc-200/70 text-center text-[11px] text-zinc-500 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            LiftShare SA · A subsidiary of{' '}
            <strong className="text-zinc-700">ClubRugbyTickets (Pty) Ltd</strong>
          </span>
          <span>·</span>
          <Link href="/privacy" className="text-brand-700 hover:underline font-medium">
            POPIA Privacy
          </Link>
          <span>·</span>
          <Link href="/terms" className="text-brand-700 hover:underline font-medium">
            Terms &amp; Risk Notice
          </Link>
          {adminContactEmail && (
            <>
              <span>·</span>
              <span>
                Admin Contact:{' '}
                <a
                  href={`mailto:${adminContactEmail}`}
                  className="text-brand-700 hover:underline font-medium"
                >
                  {adminContactEmail}
                </a>
              </span>
            </>
          )}
        </footer>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-zinc-200 pb-safe">
        <div className="grid grid-cols-4 h-14 max-w-4xl mx-auto">
          {navItems.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium relative transition ${
                  active ? 'text-brand-700 font-semibold' : 'text-zinc-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.badge ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-ochre-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Trust, Safety & NLTA Cost-Sharing Modal */}
      {showSafetyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl max-h-[88dvh] scroll-y-panel">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2 text-brand-700">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <h2 className="font-bold text-base">Trust, Safety &amp; SA Cost-Sharing</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSafetyModal(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-zinc-700">
              <div className="p-3 rounded-xl bg-brand-50 border border-brand-100">
                <div className="font-semibold text-brand-800 mb-1">
                  Bona Fide Lift Club (NLTA Section 69 Exempt Cost-Sharing)
                </div>
                <p className="text-xs leading-relaxed text-brand-900/90">
                  LiftShare SA connects private car owners who are already making a trip
                  with neighbours travelling the same route. Contributions strictly share
                  fuel, tolls, and running costs without profit — operating a commercial
                  taxi service for gain is prohibited under Section 69 of South Africa&apos;s
                  National Land Transport Act (Act 5 of 2009).
                </p>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="font-semibold text-amber-900 mb-1">
                  Independent Vetting &amp; User Safety (Read Before Travelling)
                </div>
                <ul className="text-xs space-y-1 text-amber-950/90 list-disc pl-4">
                  <li>
                    LiftShare SA is an introduction noticeboard only — we do{' '}
                    <strong>not</strong> inspect cars or verify driver&apos;s licences,
                    IDs, or insurance. You decide who to trust at your own risk.
                  </li>
                  <li>
                    Registration plates, mobile numbers &amp; exact pickup points stay
                    hidden publicly until a booking is confirmed.
                  </li>
                  <li>
                    Check the driver&apos;s licence card &amp; vehicle licence disc in
                    person before boarding, meet at busy public landmarks, and report any
                    serious conduct via the <strong>Report</strong> button for admin
                    removal &amp; banning.
                  </li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <div className="font-semibold text-zinc-900 mb-1">
                  POPIA &amp; Terms Disclosures
                </div>
                <p className="text-xs leading-relaxed text-zinc-600">
                  Operated as a subsidiary of{' '}
                  <strong>ClubRugbyTickets (Pty) Ltd</strong> under South Africa&apos;s
                  POPIA &amp; CPA — view our{' '}
                  <Link
                    href="/terms"
                    onClick={() => setShowSafetyModal(false)}
                    className="text-brand-700 font-semibold underline"
                  >
                    Terms &amp; Own-Risk Disclaimer
                  </Link>{' '}
                  and{' '}
                  <Link
                    href="/privacy"
                    onClick={() => setShowSafetyModal(false)}
                    className="text-brand-700 font-semibold underline"
                  >
                    POPIA Privacy Notice
                  </Link>
                  .
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSafetyModal(false)}
              className="mt-4 w-full py-2.5 rounded-xl bg-brand-700 text-white font-semibold text-sm hover:bg-brand-800 transition"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
