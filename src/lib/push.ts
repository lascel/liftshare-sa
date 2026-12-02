import * as webpush from 'web-push';
import {
  deletePushSubscriptionByEndpoint,
  getOrCreateVapidKeys,
  listPushSubscriptionsForUser,
} from './db';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
}

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

let cachedVapid: VapidConfig | null = null;

async function getVapidConfig(): Promise<VapidConfig> {
  if (cachedVapid) return cachedVapid;

  const subject =
    process.env.VAPID_SUBJECT?.trim() || 'mailto:support@liftshare-sa.co.za';
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();

  if (envPublic && envPrivate) {
    cachedVapid = {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject,
    };
    return cachedVapid;
  }

  const stored = await getOrCreateVapidKeys(() => webpush.generateVAPIDKeys());
  cachedVapid = {
    publicKey: stored.publicKey,
    privateKey: stored.privateKey,
    subject,
  };
  return cachedVapid;
}

export async function getPublicVapidKey(): Promise<string> {
  const cfg = await getVapidConfig();
  return cfg.publicKey;
}

export async function sendPushToUser(
  userId: string,
  payload: PushNotificationPayload
): Promise<{ attempted: number; delivered: number; removed: number }> {
  try {
    const subs = await listPushSubscriptionsForUser(userId);
    if (subs.length === 0) {
      return { attempted: 0, delivered: 0, removed: 0 };
    }

    const vapid = await getVapidConfig();
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    const bodyJson = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/messages',
      tag: payload.tag || 'liftshare-alert',
      icon: payload.icon || '/icons/icon-192.svg',
      badge: payload.badge || '/icons/icon-192.svg',
    });

    const results = await Promise.allSettled(
      subs.map((sub) =>
        webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyJson,
          { TTL: 3600 }
        )
      )
    );

    let delivered = 0;
    let removed = 0;

    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      if (res.status === 'fulfilled') {
        delivered += 1;
      } else {
        const statusCode = (res.reason as { statusCode?: number } | undefined)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          const deleted = await deletePushSubscriptionByEndpoint(subs[i].endpoint);
          if (deleted) removed += 1;
        }
      }
    }

    return {
      attempted: subs.length,
      delivered,
      removed,
    };
  } catch (err) {
    console.warn(
      'Web push delivery warning:',
      err instanceof Error ? err.message : 'Unknown push error'
    );
    return { attempted: 0, delivered: 0, removed: 0 };
  }
}

export function notifyUserAsync(
  userId: string,
  payload: PushNotificationPayload
): void {
  void sendPushToUser(userId, payload).catch(() => undefined);
}
