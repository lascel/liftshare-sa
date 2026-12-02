import { NextResponse } from 'next/server';
import { listRequestsForUser } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ currentUser: null, requests: [] });
    }
    const requests = await listRequestsForUser(currentUser.id);
    return NextResponse.json({ currentUser, requests });
  } catch (err) {
    console.error('GET /api/requests failed:', err);
    return NextResponse.json({ error: 'Failed to load requests' }, { status: 500 });
  }
}
