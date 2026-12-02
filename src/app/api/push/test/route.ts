import { NextResponse } from 'next/server';
import { sendPushToUser } from '@/lib/push';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const currentUser = await getCurrentUser();
    const result = await sendPushToUser(currentUser.id, {
      title: 'LiftShare SA Alerts Active',
      body: `Lock-screen alerts are active for ${currentUser.name}. You'll get instant updates for seat requests & messages.`,
      url: '/messages',
      tag: 'liftshare-test',
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    console.error('POST /api/push/test failed:', err);
    return NextResponse.json(
      { error: 'Failed to send test push notification' },
      { status: 500 }
    );
  }
}
