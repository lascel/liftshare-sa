import { NextResponse } from 'next/server';
import {
  countPushSubscriptionsForUser,
  deleteAllPushSubscriptionsForUser,
  deletePushSubscriptionByEndpoint,
  upsertPushSubscription,
} from '@/lib/db';
import { getPublicVapidKey } from '@/lib/push';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      const publicKey = await getPublicVapidKey();
      return NextResponse.json({
        publicKey,
        subscribed: false,
        subscriptionCount: 0,
        currentUserId: null,
      });
    }

    const [publicKey, subscriptionCount] = await Promise.all([
      getPublicVapidKey(),
      countPushSubscriptionsForUser(currentUser.id),
    ]);

    return NextResponse.json({
      publicKey,
      subscribed: subscriptionCount > 0,
      subscriptionCount,
      currentUserId: currentUser.id,
    });
  } catch (err) {
    console.error('GET /api/push/subscribe failed:', err);
    return NextResponse.json(
      { error: 'Failed to load push subscription status' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first to manage push notifications.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as {
      endpoint?: unknown;
      p256dh?: unknown;
      auth?: unknown;
      keys?: { p256dh?: unknown; auth?: unknown };
    };

    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const p256dh =
      typeof body.keys?.p256dh === 'string'
        ? body.keys.p256dh.trim()
        : typeof body.p256dh === 'string'
          ? body.p256dh.trim()
          : '';
    const auth =
      typeof body.keys?.auth === 'string'
        ? body.keys.auth.trim()
        : typeof body.auth === 'string'
          ? body.auth.trim()
          : '';

    let parsedEndpoint: URL;
    try {
      parsedEndpoint = new URL(endpoint);
    } catch {
      return NextResponse.json(
        { error: 'A valid HTTPS push subscription endpoint is required.' },
        { status: 400 }
      );
    }

    if (parsedEndpoint.protocol !== 'https:') {
      return NextResponse.json(
        { error: 'Push subscription endpoint must use HTTPS.' },
        { status: 400 }
      );
    }

    if (!p256dh || !auth) {
      return NextResponse.json(
        { error: 'Push subscription encryption keys (p256dh and auth) are required.' },
        { status: 400 }
      );
    }

    await upsertPushSubscription({
      userId: currentUser.id,
      endpoint: parsedEndpoint.toString(),
      p256dh,
      auth,
      userAgent: request.headers.get('user-agent') ?? '',
    });

    const subscriptionCount = await countPushSubscriptionsForUser(currentUser.id);
    return NextResponse.json(
      {
        subscribed: subscriptionCount > 0,
        subscriptionCount,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/push/subscribe failed:', err);
    return NextResponse.json(
      { error: 'Failed to save push subscription' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first to manage push notifications.' },
        { status: 401 }
      );
    }
    let endpoint = '';
    let all = false;

    const rawText = await request.text();
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText) as { endpoint?: unknown; all?: unknown };
        endpoint = typeof parsed.endpoint === 'string' ? parsed.endpoint.trim() : '';
        all = Boolean(parsed.all);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
      }
    } else {
      all = true;
    }

    if (endpoint && !all) {
      await deletePushSubscriptionByEndpoint(endpoint, currentUser.id);
    } else {
      await deleteAllPushSubscriptionsForUser(currentUser.id);
    }

    const remaining = await countPushSubscriptionsForUser(currentUser.id);
    return NextResponse.json({
      subscribed: remaining > 0,
      subscriptionCount: remaining,
    });
  } catch (err) {
    console.error('DELETE /api/push/subscribe failed:', err);
    return NextResponse.json(
      { error: 'Failed to remove push subscription' },
      { status: 500 }
    );
  }
}
