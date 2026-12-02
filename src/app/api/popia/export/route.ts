import { NextResponse } from 'next/server';
import { exportUserPersonalData } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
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
