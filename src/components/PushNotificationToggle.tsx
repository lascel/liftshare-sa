'use client';

import { Bell, BellOff, BellRing, Send } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface PushNotificationToggleProps {
  variant?: 'icon' | 'card';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationToggle({
  variant = 'card',
}: PushNotificationToggleProps) {
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [publicKey, setPublicKey] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const hasSupport =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(hasSupport);
    if (hasSupport) {
      setPermission(Notification.permission);
    }

    try {
      const res = await fetch('/api/push/subscribe', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          publicKey?: string;
          subscribed?: boolean;
          subscriptionCount?: number;
        };
        if (data.publicKey) setPublicKey(data.publicKey);
        setSubscribed(Boolean(data.subscribed));
        setSubscriptionCount(Number(data.subscriptionCount ?? 0));
      }
    } catch {
      // Ignore transient network errors while syncing push status
    }
  }, []);

  useEffect(() => {
    syncStatus();
    const handler = () => {
      syncStatus();
    };
    window.addEventListener('liftshare:session-updated', handler);
    window.addEventListener('liftshare:push-updated', handler);
    return () => {
      window.removeEventListener('liftshare:session-updated', handler);
      window.removeEventListener('liftshare:push-updated', handler);
    };
  }, [syncStatus]);

  async function enablePush() {
    setError(null);
    setFeedback(null);

    if (!supported) {
      const msg =
        'Push alerts are unavailable here. On iPhone, add LiftShare SA to your Home Screen first.';
      setError(msg);
      return;
    }

    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError('Notifications permission blocked in browser settings.');
        return;
      }

      let key = publicKey;
      if (!key) {
        const keyRes = await fetch('/api/push/subscribe', { cache: 'no-store' });
        if (keyRes.ok) {
          const keyData = (await keyRes.json()) as { publicKey?: string };
          key = keyData.publicKey ?? '';
          if (key) setPublicKey(key);
        }
      }
      if (!key) {
        setError('Could not load push server public key.');
        return;
      }

      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;

      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        });
      }

      const jsonSub = sub.toJSON();
      const saveRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint ?? sub.endpoint,
          keys: jsonSub.keys,
        }),
      });

      if (!saveRes.ok) {
        const errData = (await saveRes.json()) as { error?: string };
        setError(errData.error ?? 'Failed to save push subscription.');
        return;
      }

      const saveData = (await saveRes.json()) as {
        subscribed?: boolean;
        subscriptionCount?: number;
      };
      setSubscribed(Boolean(saveData.subscribed));
      setSubscriptionCount(Number(saveData.subscriptionCount ?? 1));
      setFeedback('Lock-screen push alerts enabled for this profile.');
      window.dispatchEvent(new Event('liftshare:push-updated'));
    } catch {
      setError(
        'Could not enable Web Push here (requires HTTPS or localhost in a push-capable browser).'
      );
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      let endpoint = '';
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => undefined);
        }
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(endpoint ? { endpoint } : { all: true }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          subscribed?: boolean;
          subscriptionCount?: number;
        };
        setSubscribed(Boolean(data.subscribed));
        setSubscriptionCount(Number(data.subscriptionCount ?? 0));
      } else {
        setSubscribed(false);
        setSubscriptionCount(0);
      }
      setFeedback('Push alerts disabled.');
      window.dispatchEvent(new Event('liftshare:push-updated'));
    } catch {
      setError('Failed to disable push alerts.');
    } finally {
      setBusy(false);
    }
  }

  async function sendTestPush() {
    setError(null);
    setFeedback(null);
    setTesting(true);
    try {
      const res = await fetch('/api/push/test', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        attempted?: number;
        delivered?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Failed to send test alert.');
        return;
      }
      if ((data.attempted ?? 0) === 0) {
        setFeedback('No active device subscriptions found yet — tap Enable Alerts first.');
      } else {
        setFeedback(`Test alert dispatched (${data.delivered ?? 0}/${data.attempted} delivered).`);
      }
    } catch {
      setError('Network error while sending test alert.');
    } finally {
      setTesting(false);
    }
  }

  if (variant === 'icon') {
    const isBlocked = !supported || permission === 'denied';
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (subscribed) {
            void disablePush();
          } else {
            void enablePush();
          }
        }}
        aria-label={
          subscribed
            ? 'Push alerts enabled — click to disable'
            : isBlocked
              ? 'Push alerts blocked or unsupported'
              : 'Enable lock-screen push alerts'
        }
        title={
          subscribed
            ? 'Push Alerts On (tap to pause)'
            : isBlocked
              ? 'Push Alerts blocked in browser settings'
              : 'Enable Lock-Screen Push Alerts'
        }
        className={`p-2 rounded-lg transition shrink-0 ${
          subscribed
            ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
            : isBlocked
              ? 'bg-white/10 text-emerald-100/60 hover:bg-white/20'
              : 'bg-white/10 text-emerald-100 hover:bg-white/20 hover:text-white'
        }`}
      >
        {subscribed ? (
          <BellRing className="w-4 h-4" />
        ) : isBlocked ? (
          <BellOff className="w-4 h-4" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
      </button>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-brand-700 shrink-0" />
            <h2 className="font-bold text-sm text-zinc-900">
              Instant Lock-Screen Push Alerts
            </h2>
          </div>
          <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
            Get instant Android &amp; desktop notifications for seat requests,
            confirmations, chat messages, live GPS pins, and driver pass activation.
          </p>
        </div>

        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
            subscribed
              ? 'bg-emerald-100 text-brand-800'
              : permission === 'denied'
                ? 'bg-rose-100 text-rose-800'
                : 'bg-zinc-100 text-zinc-700'
          }`}
        >
          {subscribed
            ? `Active (${subscriptionCount} device${subscriptionCount === 1 ? '' : 's'})`
            : permission === 'denied'
              ? 'Blocked'
              : 'Off'}
        </span>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-brand-900">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {subscribed ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={disablePush}
              className="px-3.5 py-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition"
            >
              {busy ? 'Updating...' : 'Disable Push Alerts'}
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={sendTestPush}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
            >
              <Send className="w-3.5 h-3.5" />
              {testing ? 'Sending...' : 'Send Test Alert'}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={enablePush}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition"
          >
            <BellRing className="w-3.5 h-3.5" />
            {busy ? 'Enabling...' : 'Enable Lock-Screen Alerts'}
          </button>
        )}
      </div>

      <p className="text-[11px] text-zinc-500 leading-relaxed">
        Tip: Works on Chrome/Edge for Android &amp; Desktop and Google Play TWA. On
        iPhone, tap <strong>Share → Add to Home Screen</strong> first to enable Push Alerts.
      </p>
    </section>
  );
}
