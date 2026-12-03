import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { getAdminContactEmail, setAdminContactEmail } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }
    const adminContactEmail = await getAdminContactEmail();
    return NextResponse.json({ adminContactEmail });
  } catch (err) {
    console.error('GET /api/admin/settings failed:', err);
    return NextResponse.json({ error: 'Failed to load settings' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as { adminContactEmail?: unknown };
    const raw =
      typeof body.adminContactEmail === 'string'
        ? body.adminContactEmail.trim()
        : '';

    if (raw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address (or leave blank to reset).' },
        { status: 400 }
      );
    }

    const adminContactEmail = await setAdminContactEmail(raw);
    return NextResponse.json({ adminContactEmail });
  } catch (err) {
    console.error('PATCH /api/admin/settings failed:', err);
    return NextResponse.json({ error: 'Failed to save settings' }, { status: 500 });
  }
}
