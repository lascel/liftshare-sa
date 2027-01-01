'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileVideo,
  LogOut,
  Mail,
  Share2,
  ShieldCheck,
  Trash2,
  UserX,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  DriverPassInfo,
  Payment,
  PopiaErasureRequest,
  SafetyReport,
  SafetyReportStatus,
  User,
} from '@/lib/types';
import { AdminAnalyticsCharts } from '@/components/AdminAnalyticsCharts';
import type { AdminAnalytics } from '@/lib/adminAnalytics';

interface AdminUserRow extends User {
  passInfo: DriverPassInfo;
}

interface AdminOverview {
  authenticated: boolean;
  stats?: {
    totalCollectedZar: number;
    totalUsersCount?: number;
    activeDriversCount: number;
    pendingEftCount: number;
    totalDriversCount: number;
    pendingPopiaCount?: number;
    openReportsCount?: number;
    seriousOpenReportsCount?: number;
  };
  analytics?: AdminAnalytics;
  pendingPayments?: Payment[];
  allPayments?: Payment[];
  users?: AdminUserRow[];
  popiaRequests?: PopiaErasureRequest[];
  safetyReports?: SafetyReport[];
  settings?: {
    adminContactEmail?: string;
  };
}

interface FacebookTripRow {
  id: string;
  origin: string;
  destination: string;
  tripDate: string;
  departureTime: string;
  seatsAvailable: number;
  shareToFacebook: boolean;
  facebookPostId: string | null;
  facebookPostedAt: string | null;
  facebookReelId?: string | null;
  instagramReelId?: string | null;
  reelSlug?: string | null;
  preview: string;
  link: string;
}

interface StoredReelRow {
  slug: string;
  sizeBytes: number;
  updatedAt: string;
  url: string;
}

interface FacebookSyncOverview {
  configured: boolean;
  pageUrl: string;
  graphVersion: string;
  instagram?: {
    connected: boolean;
    igUserId?: string;
    igUsername?: string;
  };
  reels?: StoredReelRow[];
  stats: {
    sharedTripsCount: number;
    publishedCount: number;
    pendingCount: number;
  };
  trips: FacebookTripRow[];
}

export default function AdminPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [fbData, setFbData] = useState<FacebookSyncOverview | null>(null);
  const [fbFeedback, setFbFeedback] = useState<string | null>(null);
  const [copiedFbId, setCopiedFbId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [contactEmailInput, setContactEmailInput] = useState('clubrugbytickets@gmail.com');
  const [contactEmailSaved, setContactEmailSaved] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [res, fbRes] = await Promise.all([
        fetch('/api/admin/overview', { cache: 'no-store' }),
        fetch('/api/admin/facebook', { cache: 'no-store' }),
      ]);
      if (res.ok) {
        const json = (await res.json()) as AdminOverview;
        if (!json.authenticated) {
          router.replace('/admin/login');
          return;
        }
        setData(json);
        if (json.settings?.adminContactEmail) {
          setContactEmailInput(json.settings.adminContactEmail);
        }
      }
      if (fbRes.ok) {
        const fbJson = (await fbRes.json()) as FacebookSyncOverview;
        setFbData(fbJson);
      }
    } catch {
      setError('Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleLogout() {
    await fetch('/api/admin/login', { method: 'DELETE' });
    router.replace('/admin/login');
  }

  async function handlePaymentAction(id: string, action: 'approve' | 'reject') {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'Payment action failed.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleUserAction(
    id: string,
    action: 'grant_monthly' | 'grant_weekly' | 'grant_trial' | 'grant_12m_free' | 'expire'
  ) {
    setBusyId(`${id}-${action}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'User update failed.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handlePopiaAction(requestId: string, action: 'execute' | 'reject') {
    if (
      action === 'execute' &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'Permanently erase all personal info, vehicle details, trips, and messages for this user under POPIA? Financial ledger rows will be anonymized.'
      )
    ) {
      return;
    }
    setBusyId(`popia-${requestId}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/popia/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'POPIA action failed.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDirectUserErasure(userId: string, userName: string) {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Safely erase all POPIA personal info, vehicle data, trips, and messages for ${userName}? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(`${userId}-erase`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'Failed to erase user data.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyFbPost(tripId: string, preview: string) {
    try {
      await navigator.clipboard.writeText(preview);
      setCopiedFbId(tripId);
      setFbFeedback('Copied POPIA-safe Facebook post text to clipboard.');
      setTimeout(() => setCopiedFbId(null), 2500);
    } catch {
      setFbFeedback('Could not copy automatically — select preview text manually.');
    }
  }

  async function handlePublishToFacebook(tripId: string) {
    setBusyId(`fb-${tripId}`);
    setError(null);
    setFbFeedback(null);
    try {
      const res = await fetch('/api/admin/facebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tripId }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        dryRun?: boolean;
        postId?: string;
        reason?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Facebook sync request failed.');
        return;
      }
      if (json.ok && json.postId) {
        setFbFeedback(`Published to Facebook Page (Post ID: ${json.postId}).`);
      } else if (json.dryRun) {
        setFbFeedback(
          'Dry-run ready: post formatted without phone/plate PII. Add FACEBOOK_PAGE_ID & FACEBOOK_PAGE_ACCESS_TOKEN on server .env to publish live, or use Copy FB Post right now.'
        );
      } else {
        setFbFeedback(json.reason ?? json.error ?? 'Skipped or not published.');
      }
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublishTripReel(tripId: string) {
    setBusyId(`reel-${tripId}`);
    setError(null);
    setFbFeedback(null);
    try {
      const res = await fetch('/api/admin/facebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reel', tripId }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        slug?: string;
        facebook?: { ok?: boolean; videoId?: string; error?: string };
        instagram?: { ok?: boolean; mediaId?: string; permalink?: string; error?: string };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Reel generation failed.');
        return;
      }
      const parts: string[] = [];
      if (json.facebook?.ok) parts.push(`FB Reel ${json.facebook.videoId}`);
      else if (json.facebook?.error) parts.push(`FB: ${json.facebook.error}`);
      if (json.instagram?.ok) parts.push(`IG Reel ${json.instagram.mediaId}`);
      else if (json.instagram?.error) parts.push(`IG: ${json.instagram.error}`);
      setFbFeedback(
        parts.length > 0
          ? `Reel ${json.slug ?? ''} -> ${parts.join(' · ')}`
          : json.error ?? 'Reel processed.'
      );
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublishStoredReelToIg(slug: string) {
    setBusyId(`ig-lib-${slug}`);
    setError(null);
    setFbFeedback(null);
    try {
      const res = await fetch('/api/admin/facebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_stored_reel',
          slug,
          publishFacebook: false,
          publishInstagram: true,
        }),
      });
      const json = (await res.json()) as {
        instagram?: { ok?: boolean; mediaId?: string; permalink?: string; error?: string };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Instagram Reel publish failed.');
        return;
      }
      if (json.instagram?.ok) {
        setFbFeedback(
          `Published ${slug} to Instagram Reels (${json.instagram.permalink || json.instagram.mediaId}).`
        );
      } else {
        setFbFeedback(json.instagram?.error ?? json.error ?? 'Instagram publish skipped.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveAndBanFromReport(reportId: string, userName: string) {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Permanently remove ${userName}, delete all their trips, and ban their mobile number and vehicle plate from re-registering? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(`rep-ban-${reportId}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove_and_ban' }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'Failed to remove and ban reported user.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveAndBanUser(userId: string, userName: string) {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Permanently remove ${userName}, delete all their trips, and ban their mobile number and vehicle plate from re-registering? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(`${userId}-ban`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove_and_ban' }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'Failed to remove and ban user.');
        return;
      }
      await loadOverview();
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleReportAction(reportId: string, status: SafetyReportStatus) {
    setBusyId(`rep-${reportId}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? 'Failed to update safety report.');
        return;
      }
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveContactEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('save-email');
    setError(null);
    setContactEmailSaved(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminContactEmail: contactEmailInput }),
      });
      const json = (await res.json()) as {
        adminContactEmail?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Failed to update admin contact email.');
        return;
      }
      if (json.adminContactEmail) {
        setContactEmailInput(json.adminContactEmail);
      }
      setContactEmailSaved(
        'Footer admin contact email updated live across the site (no Docker rebuild required).'
      );
      window.dispatchEvent(new Event('liftshare:session-updated'));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !data?.authenticated) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-center text-xs text-zinc-500">
        Loading admin dashboard...
      </div>
    );
  }

  const stats = data.stats!;
  const pendingPayments = data.pendingPayments ?? [];
  const allPayments = data.allPayments ?? [];
  const users = data.users ?? [];
  const popiaRequests = data.popiaRequests ?? [];
  const safetyReports = data.safetyReports ?? [];
  const openReports = safetyReports.filter((r) => r.status === 'open');
  const pendingPopia = popiaRequests.filter((r) => r.status === 'pending');
  const completedPopia = popiaRequests.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-zinc-200 shadow-sm p-4">
        <div>
          <h1 className="text-lg font-bold text-zinc-900">
            Admin · Passes, Safety Reports &amp; Moderation
          </h1>
          <p className="text-xs text-zinc-500">
            Manage driver passes, safety reports, permanent bans, and POPIA removals
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {(openReports.length > 0 || (stats.seriousOpenReportsCount ?? 0) > 0) && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>
              Moderation Alert: {openReports.length} open safety report
              {openReports.length === 1 ? '' : 's'}
              {(stats.seriousOpenReportsCount ?? 0) > 0
                ? ` (${stats.seriousOpenReportsCount} marked SERIOUS)`
                : ''}
              .
            </span>
          </div>
          <a
            href="#safety-reports"
            className="px-3 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold shrink-0"
          >
            Jump to Reports
          </a>
        </div>
      )}

      {/* Live Site Contact Email Setting (No Rebuild Needed) */}
      <form
        onSubmit={handleSaveContactEmail}
        className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-brand-700" />
              Footer Admin Contact Email (Updates Live — No Rebuild Needed)
            </h2>
            <p className="text-[11px] text-zinc-500">
              Displayed at the bottom of every page in the app footer. Changes save directly to PostgreSQL.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={contactEmailInput}
            onChange={(e) => setContactEmailInput(e.target.value)}
            placeholder="clubrugbytickets@gmail.com"
            className="flex-1 h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
          />
          <button
            type="submit"
            disabled={busyId === 'save-email'}
            className="h-9 px-4 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs font-semibold shrink-0"
          >
            {busyId === 'save-email' ? 'Saving...' : 'Save Contact Email'}
          </button>
        </div>
        {contactEmailSaved && (
          <div className="text-xs font-semibold text-brand-800">{contactEmailSaved}</div>
        )}
      </form>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="bg-white rounded-2xl border border-zinc-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
            <Wallet className="w-3.5 h-3.5 text-brand-700" />
            Collected
          </div>
          <div className="text-xl font-extrabold text-brand-800 mt-1">
            R{stats.totalCollectedZar}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
            <Users className="w-3.5 h-3.5 text-brand-700" />
            Total Users
          </div>
          <div className="text-xl font-extrabold text-zinc-900 mt-1">
            {stats.totalUsersCount ?? users.length}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
            <Users className="w-3.5 h-3.5 text-amber-600" />
            Active Passes
          </div>
          <div className="text-xl font-extrabold text-zinc-900 mt-1">
            {stats.activeDriversCount}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
            Pending EFT
          </div>
          <div className="text-xl font-extrabold text-amber-700 mt-1">
            {stats.pendingEftCount}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-3.5 col-span-2 sm:col-span-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
            <UserX className="w-3.5 h-3.5 text-rose-600" />
            POPIA Requests
          </div>
          <div className="text-xl font-extrabold text-rose-700 mt-1">
            {stats.pendingPopiaCount ?? pendingPopia.length}
          </div>
        </div>
      </div>

      {/* Growth & Fee Analytics Charts */}
      {data.analytics && <AdminAnalyticsCharts analytics={data.analytics} />}

      {/* Facebook Page Auto-Post Sync */}
      {fbData && (
        <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-blue-700" />
                Facebook Page Auto-Post (POPIA-Safe)
              </h2>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {fbData.stats.publishedCount} published · {fbData.stats.sharedTripsCount}{' '}
                opted-in · {fbData.stats.pendingCount} pending sync
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  fbData.configured
                    ? 'bg-emerald-100 text-brand-800'
                    : 'bg-blue-100 text-blue-900'
                }`}
              >
                {fbData.configured ? 'FB Page Connected' : 'Awaiting Page Token'}
              </span>
              {fbData.instagram?.connected && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-pink-100 text-pink-900">
                  IG @{fbData.instagram.igUsername || fbData.instagram.igUserId} Linked
                </span>
              )}
              {fbData.pageUrl && (
                <a
                  href={fbData.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  Open FB Page →
                </a>
              )}
            </div>
          </div>

          {fbFeedback && (
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 font-medium">
              {fbFeedback}
            </div>
          )}

          {fbData.trips.length === 0 ? (
            <p className="text-xs text-zinc-500">No upcoming active trips to sync yet.</p>
          ) : (
            <div className="space-y-2 max-h-[42dvh] scroll-y-panel pr-1">
              {fbData.trips.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 text-xs space-y-0.5">
                    <div className="font-bold text-zinc-900">
                      {t.origin} → {t.destination}{' '}
                      <span className="font-normal text-zinc-500">
                        ({t.tripDate} · {t.departureTime} · {t.seatsAvailable} seat(s))
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {!t.shareToFacebook
                        ? 'Driver opted out of Facebook sharing'
                        : t.facebookPostId
                          ? `Post ID ${t.facebookPostId}`
                          : 'Opted-in · Ready to share'}
                      {t.facebookReelId ? ` · FB Reel ${t.facebookReelId}` : ''}
                      {t.instagramReelId ? ` · IG Reel ${t.instagramReelId}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyFbPost(t.id, t.preview)}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedFbId === t.id ? 'Copied!' : 'Copy FB Post'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `fb-${t.id}` || !t.shareToFacebook}
                      onClick={() => handlePublishToFacebook(t.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {busyId === `fb-${t.id}`
                        ? 'Syncing...'
                        : t.facebookPostId
                          ? 'Re-Sync'
                          : 'Publish'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `reel-${t.id}` || !t.shareToFacebook}
                      onClick={() => handlePublishTripReel(t.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <FileVideo className="w-3.5 h-3.5" />
                      {busyId === `reel-${t.id}`
                        ? 'Rendering...'
                        : t.facebookReelId || t.instagramReelId
                          ? 'Re-Send Reel'
                          : 'Publish Reel (FB+IG)'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {fbData.reels && fbData.reels.length > 0 && (
            <div className="pt-2 border-t border-zinc-200 space-y-2">
              <div className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
                <FileVideo className="w-3.5 h-3.5 text-emerald-700" />
                Hosted Reels Library (`/reels/*.mp4`)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {fbData.reels.map((r) => (
                  <div
                    key={r.slug}
                    className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-brand-700 hover:underline truncate block"
                      >
                        {r.slug}
                      </a>
                      <div className="text-[11px] text-zinc-500">
                        {(r.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === `ig-lib-${r.slug}` || !fbData.instagram?.connected}
                      onClick={() => handlePublishStoredReelToIg(r.slug)}
                      className="px-2.5 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0"
                    >
                      {busyId === `ig-lib-${r.slug}` ? 'Publishing...' : 'Post to IG'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Safety Reports Queue */}
      <section
        id="safety-reports"
        className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3"
      >
        <div>
          <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-700" />
            Safety &amp; Conduct Reports ({openReports.length} open)
          </h2>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Review reports filed by riders or drivers. Remove &amp; Ban deletes the
            account &amp; active trips and blocks their mobile number and plate from
            re-registering.
          </p>
        </div>

        {safetyReports.length === 0 ? (
          <p className="text-xs text-zinc-500">No safety reports submitted yet.</p>
        ) : (
          <div className="space-y-2.5 max-h-[45dvh] scroll-y-panel pr-1">
            {safetyReports.map((rep) => (
              <div
                key={rep.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  rep.status === 'open'
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-zinc-50 border-zinc-200/80'
                }`}
              >
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-zinc-900 flex items-center gap-1.5 flex-wrap">
                    {rep.severity === 'serious' && (
                      <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-rose-700 text-white font-bold">
                        SERIOUS
                      </span>
                    )}
                    <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-white border border-zinc-200">
                      {rep.category.replace(/_/g, ' ')}
                    </span>
                    <span>Reported: {rep.reportedUserName}</span>
                    {typeof rep.reportedUserReportCount === 'number' &&
                      rep.reportedUserReportCount > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                          {rep.reportedUserReportCount} report
                          {rep.reportedUserReportCount === 1 ? '' : 's'}
                        </span>
                      )}
                    <span className="font-normal text-zinc-500">
                      (by {rep.reporterName})
                    </span>
                  </div>
                  <div className="text-zinc-700">{rep.details}</div>
                  <div className="text-[11px] text-zinc-500">
                    Status: <strong className="capitalize">{rep.status}</strong> ·{' '}
                    {new Date(rep.createdAt).toLocaleString('en-ZA')}
                  </div>
                </div>

                {rep.status === 'open' || rep.status === 'reviewed' ? (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {rep.reportedUserId && (
                      <>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() =>
                            handleRemoveAndBanFromReport(rep.id, rep.reportedUserName)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove &amp; Ban
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleUserAction(rep.reportedUserId!, 'expire')}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                        >
                          Suspend Pass
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busyId === `rep-${rep.id}`}
                      onClick={() => handleReportAction(rep.id, 'resolved')}
                      className="px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `rep-${rep.id}`}
                      onClick={() => handleReportAction(rep.id, 'dismissed')}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 text-xs font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* POPIA Data Removal Requests */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
        <div>
          <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
            <UserX className="w-4 h-4 text-rose-700" />
            POPIA Data Removal Requests ({pendingPopia.length} pending)
          </h2>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Safely erases driver/user PII, vehicle info, trips, and messages while
            anonymizing statutory payment records.
          </p>
        </div>

        {pendingPopia.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No pending POPIA removal requests right now.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pendingPopia.map((req) => (
              <div
                key={req.id}
                className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-zinc-900">
                    {req.userName}{' '}
                    {req.userPhone ? (
                      <span className="font-normal text-zinc-600">
                        ({req.userPhone})
                      </span>
                    ) : null}
                    {req.isDriver && req.vehiclePlate ? (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-white border border-rose-200 text-[10px] font-mono">
                        {req.vehiclePlate}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-zinc-700">{req.reason}</div>
                  <div className="text-[11px] text-zinc-500">
                    Requested {new Date(req.requestedAt).toLocaleString('en-ZA')}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === `popia-${req.id}`}
                    onClick={() => handlePopiaAction(req.id, 'execute')}
                    className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Safely Erase Info
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `popia-${req.id}`}
                    onClick={() => handlePopiaAction(req.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 text-xs font-semibold"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {completedPopia.length > 0 && (
          <div className="pt-2 border-t border-zinc-100 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              POPIA Compliance Audit Trail
            </div>
            {completedPopia.map((req) => (
              <div
                key={req.id}
                className="text-[11px] p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/80 flex items-start justify-between gap-2"
              >
                <div>
                  <strong className="text-zinc-800">{req.userName}</strong> —{' '}
                  <span className="text-zinc-600">{req.auditSummary}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize shrink-0 ${
                    req.status === 'completed'
                      ? 'bg-emerald-100 text-brand-800'
                      : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending EFT Approvals */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
        <h2 className="font-bold text-sm text-zinc-900">
          Pending EFT Approvals ({pendingPayments.length})
        </h2>

        {pendingPayments.length === 0 ? (
          <p className="text-xs text-zinc-500">No pending EFT confirmations right now.</p>
        ) : (
          <div className="space-y-2.5">
            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs">
                  <div className="font-bold text-zinc-900">
                    {p.userName} · R{p.amountZar} (
                    {p.planId === 'monthly_100' ? 'Monthly Unlimited 30d' : '7-Day Pass'})
                  </div>
                  <div className="text-zinc-600 mt-0.5">
                    Ref: <span className="font-mono font-semibold">{p.reference}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handlePaymentAction(p.id, 'approve')}
                    className="px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve & Activate
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handlePaymentAction(p.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Drivers & Pass Control */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
        <h2 className="font-bold text-sm text-zinc-900">
          Users & Driver Memberships
        </h2>
        <div className="space-y-2.5 max-h-[60dvh] scroll-y-panel pr-1">
          {users.map((u) => (
            <div
              key={u.id}
              className="p-3 rounded-xl border border-zinc-200 bg-zinc-50/50 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                    <span>{u.name}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {u.isDriver
                      ? `${u.vehicleColor ?? ''} ${u.vehicleMake ?? ''} ${u.vehicleModel ?? ''} · ${u.vehiclePlate ?? ''}`
                      : u.vehiclePlate
                        ? `Passenger (Expired) · ${u.vehicleColor ?? ''} ${u.vehicleMake ?? ''} ${u.vehicleModel ?? ''} · ${u.vehiclePlate}`
                        : 'Passenger'}
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    u.passInfo.status === 'active'
                      ? 'bg-emerald-100 text-brand-800'
                      : u.passInfo.status === 'trial'
                        ? 'bg-amber-100 text-amber-900'
                        : u.passInfo.status === 'expired'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {u.passInfo.planLabel}
                  {u.passInfo.isActive ? ` · ${u.passInfo.daysLeft}d` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-strip pb-1 whitespace-nowrap sm:flex-wrap">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleUserAction(u.id, 'grant_monthly')}
                  className="px-2.5 py-1 rounded-lg bg-brand-700 text-white text-[11px] font-semibold hover:bg-brand-800 shrink-0"
                >
                  +30d (R80)
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleUserAction(u.id, 'grant_weekly')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 shrink-0"
                >
                  +7d (R30)
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleUserAction(u.id, 'grant_trial')}
                  className="px-2.5 py-1 rounded-lg border border-zinc-300 bg-white text-zinc-700 text-[11px] font-semibold hover:bg-zinc-100 shrink-0"
                >
                  30d Trial
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleUserAction(u.id, 'grant_12m_free')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 shrink-0"
                >
                  +12m Free
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleUserAction(u.id, 'expire')}
                  className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-700 text-[11px] font-semibold hover:bg-rose-50 shrink-0"
                >
                  Expire
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleRemoveAndBanUser(u.id, u.name)}
                  className="px-2.5 py-1 rounded-lg bg-rose-800 text-white text-[11px] font-semibold hover:bg-rose-900 inline-flex items-center gap-1 shrink-0"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Remove &amp; Ban
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleDirectUserErasure(u.id, u.name)}
                  className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-semibold hover:bg-rose-800 inline-flex items-center gap-1 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  Erase Data (POPIA)
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* All Recent Payments */}
      <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
        <h2 className="font-bold text-sm text-zinc-900">
          All Pass Transactions ({allPayments.length})
        </h2>
        <div className="space-y-1.5 max-h-[45dvh] scroll-y-panel pr-1">
          {allPayments.map((p) => (
            <div
              key={p.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/70"
            >
              <div className="min-w-0 break-words">
                <span className="font-semibold text-zinc-900">{p.userName}</span> · R
                {p.amountZar} · <span className="font-mono">{p.reference}</span> (
                {p.provider.toUpperCase()})
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                  p.status === 'paid'
                    ? 'bg-emerald-100 text-brand-800'
                    : p.status === 'pending_eft'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {p.status.replace('_', ' ')}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
