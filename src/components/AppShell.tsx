'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Compass,
  Lock,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from '@/lib/types';
import { PushNotificationToggle } from './PushNotificationToggle';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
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
          users: User[];
        };
        setCurrentUser(uData.currentUser);
        setUsers(uData.users);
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

  async function switchAccount(userId: string) {
    setShowUserMenu(false);
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ switchUserId: userId }),
    });
    if (res.ok) {
      await loadSession();
      window.dispatchEvent(new Event('liftshare:session-updated'));
      router.refresh();
    }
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
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 transition ${active ? 'bg-white/20 text-white' : 'text-emerald-100 hover:bg-white/10'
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

          {/* Right Controls: Push Alerts + Admin Login + Safety Guide + Demo Switcher */}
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

            <button
              type="button"
              onClick={() => setShowUserMenu((v) => !v)}
              className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition rounded-full pl-2 pr-2.5 sm:pl-2.5 sm:pr-3 py-1 text-xs font-medium max-w-[125px] sm:max-w-[145px]"
            >
              <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />
              <span className="truncate">
                {currentUser ? currentUser.name.split(' ')[0] : 'Register'}
              </span>
              {currentUser && (
                <span className="text-[10px] text-emerald-100/90 uppercase hidden sm:inline">
                  {currentUser.isDriver ? 'Driver' : 'Rider'}
                </span>
              )}
            </button>

            {showUserMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowUserMenu(false)}
                />
                <div className="absolute right-0 top-11 z-50 w-64 max-w-[calc(100vw-1rem)] bg-white text-zinc-900 rounded-2xl shadow-xl border border-zinc-200 p-2">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                    Switch Demo Account
                  </div>
                  <div className="space-y-1 max-h-[55dvh] scroll-y-panel pr-0.5">
                    {users.length === 0 ? (
                      <div className="px-2.5 py-2 text-xs text-zinc-500">
                        No profiles registered yet — create one below.
                      </div>
                    ) : (
                      users.map((u) => {
                      const active = currentUser?.id === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => switchAccount(u.id)}
                          className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs transition ${active ? 'bg-brand-50 text-brand-800 font-semibold' : 'hover:bg-zinc-100'
                            }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{u.name}</div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              {u.isDriver
                                ? `${u.vehicleColor ?? ''} ${u.vehicleMake ?? ''} ${u.vehicleModel ?? ''}`.trim()
                                : 'Verified Passenger'}
                            </div>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />}
                        </button>
                      );
                      })
                    )}
                  </div>
                  <div className="border-t border-zinc-100 mt-1.5 pt-1.5 space-y-0.5">
                    <Link
                      href="/billing"
                      onClick={() => setShowUserMenu(false)}
                      className="block text-center text-xs font-semibold text-amber-800 hover:bg-amber-50 rounded-lg py-1.5"
                    >
                      Driver Pass (R100/mo · R30/7d)
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setShowUserMenu(false)}
                      className="block text-center text-xs font-semibold text-brand-700 hover:bg-brand-50 rounded-lg py-1.5"
                    >
                      Manage Profile & Register
                    </Link>
                    <Link
                      href="/privacy"
                      onClick={() => setShowUserMenu(false)}
                      className="block text-center text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 rounded-lg py-1"
                    >
                      POPIA Privacy &amp; Data Rights
                    </Link>
                    <Link
                      href="/admin/login"
                      onClick={() => setShowUserMenu(false)}
                      className="block text-center text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 rounded-lg py-1"
                    >
                      Admin Login
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-2.5 sm:px-4 pt-4 pb-24 md:pb-10">
        {children}
        <footer className="mt-8 pt-4 border-t border-zinc-200/70 text-center text-[11px] text-zinc-500 space-x-2">
          <span>
            LiftShare SA · A subsidiary of{' '}
            <strong className="text-zinc-700">ClubRugbyTickets (Pty) Ltd</strong>
          </span>
          <span>·</span>
          <Link href="/privacy" className="text-brand-700 hover:underline font-medium">
            POPIA Privacy
          </Link>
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
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium relative transition ${active ? 'text-brand-700 font-semibold' : 'text-zinc-500'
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
                <h2 className="font-bold text-base">Trust, Safety & SA Cost-Sharing</h2>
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
                  Bona Fide Lift Club (NLTA Compliant)
                </div>
                <p className="text-xs leading-relaxed text-brand-900/90">
                  LiftShare SA connects private car owners who are already making a trip
                  (e.g. Montagu ↔ Robertson) with neighbours travelling the same route.
                  Payments are strictly a shared contribution toward fuel and running costs,
                  not a commercial taxi service.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="font-semibold text-amber-900 mb-1">
                  Verification & Pickup Safety
                </div>
                <ul className="text-xs space-y-1 text-amber-950/90 list-disc pl-4">
                  <li>Check driver vehicle make, colour & plate before getting in.</li>
                  <li>Meet at well-lit public spots (e.g. Montagu Spar, Engen, Robertson Checkers).</li>
                  <li>Use <strong>Share My Trip</strong> on any ride to send driver & plate details to family via WhatsApp.</li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <div className="font-semibold text-zinc-900 mb-1">
                  Flexible Local Payments &amp; POPIA Protection
                </div>
                <p className="text-xs leading-relaxed text-zinc-600">
                  Agree on the fuel contribution in chat and settle directly via Cash,
                  instant EFT, or SnapScan. Operated as a subsidiary of{' '}
                  <strong>ClubRugbyTickets (Pty) Ltd</strong> and protected under South
                  Africa&apos;s POPIA — view our{' '}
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
