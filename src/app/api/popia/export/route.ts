import { NextResponse } from 'next/server';
import { exportUserPersonalData } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentUser = await getCurrentUser();
    const data = await exportUserPersonalData(currentUser.id);
    if (!data) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="liftshare-sa-popia-export-${currentUser.id}.json"`,
      },
    });
  } catch (err) {
    console.error('GET /api/popia/export failed:', err);
    return NextResponse.json({ error: 'Failed to export personal data' }, { status: 500 });
  }
}
