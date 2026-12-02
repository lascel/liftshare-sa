import { NextResponse } from 'next/server';
import { requestPopiaErasure } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      reason?: unknown;
    };
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    const erasureRequest = await requestPopiaErasure(currentUser.id, reason);
    return NextResponse.json({ request: erasureRequest }, { status: 201 });
  } catch (err) {
    console.error('POST /api/popia/erasure-request failed:', err);
    return NextResponse.json(
      { error: 'Failed to submit POPIA removal request' },
      { status: 500 }
    );
  }
}
