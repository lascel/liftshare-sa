import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { resolveSafetyReport } from '@/lib/db';
import type { SafetyReportStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<SafetyReportStatus>([
  'open',
  'reviewed',
  'resolved',
  'dismissed',
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: 'Admin authentication required' },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = (await request.json()) as {
      status?: unknown;
      adminNote?: unknown;
    };
    const status =
      typeof body.status === 'string' &&
      VALID_STATUSES.has(body.status as SafetyReportStatus)
        ? (body.status as SafetyReportStatus)
        : null;

    if (!status) {
      return NextResponse.json(
        { error: 'Invalid safety report status' },
        { status: 400 }
      );
    }

    const adminNote =
      typeof body.adminNote === 'string' ? body.adminNote.trim() : undefined;

    const updated = await resolveSafetyReport(id, status, adminNote);
    if (!updated) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error('PATCH /api/admin/reports/[id] failed:', err);
    return NextResponse.json(
      { error: 'Failed to update safety report' },
      { status: 500 }
    );
  }
}
