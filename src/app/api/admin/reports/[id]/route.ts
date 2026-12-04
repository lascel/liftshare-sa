import { NextResponse } from 'next/server';
import { getAdminUsername, isAdminAuthenticated } from '@/lib/adminAuth';
import {
  getSafetyReportById,
  removeAndBanUserFromReport,
  resolveSafetyReport,
} from '@/lib/db';
import { deleteFacebookPostsAsync } from '@/lib/facebook';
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
      action?: unknown;
      status?: unknown;
      adminNote?: unknown;
    };
    const adminNote =
      typeof body.adminNote === 'string' ? body.adminNote.trim() : undefined;

    if (body.action === 'remove_and_ban') {
      const report = await getSafetyReportById(id);
      if (!report) {
        return NextResponse.json({ error: 'Report not found' }, { status: 404 });
      }
      if (!report.reportedUserId) {
        await resolveSafetyReport(
          id,
          'resolved',
          adminNote || 'Reported account already removed'
        );
        return NextResponse.json({
          removedAndBanned: true,
          reportId: id,
          auditSummary: 'Reported user was already removed.',
        });
      }

      const removal = await removeAndBanUserFromReport({
        userId: report.reportedUserId,
        reportId: id,
        reason: adminNote || `Removed following ${report.category} safety report`,
        processedBy: getAdminUsername(),
      });
      if (!removal) {
        return NextResponse.json(
          { error: 'Reported account not found' },
          { status: 404 }
        );
      }
      deleteFacebookPostsAsync(removal.fbPostIds);
      return NextResponse.json({
        removedAndBanned: true,
        reportId: id,
        auditSummary: removal.auditSummary,
      });
    }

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
