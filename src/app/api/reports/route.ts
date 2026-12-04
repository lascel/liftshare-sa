import { NextResponse } from 'next/server';
import { createSafetyReport, getUserById } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';
import type { SafetyReportCategory, SafetyReportSeverity } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set<SafetyReportCategory>([
  'unsafe_driving',
  'under_the_influence',
  'harassment',
  'fake_listing',
  'pricing_dispute',
  'no_show',
  'other',
]);

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please sign in first to submit a safety report.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const reportedUserId =
      typeof body.reportedUserId === 'string' ? body.reportedUserId.trim() : '';
    const tripId =
      typeof body.tripId === 'string' && body.tripId.trim()
        ? body.tripId.trim()
        : null;
    const requestId =
      typeof body.requestId === 'string' && body.requestId.trim()
        ? body.requestId.trim()
        : null;
    const category =
      typeof body.category === 'string' &&
      VALID_CATEGORIES.has(body.category as SafetyReportCategory)
        ? (body.category as SafetyReportCategory)
        : null;
    const severity: SafetyReportSeverity =
      body.severity === 'serious' ? 'serious' : 'standard';
    const details = typeof body.details === 'string' ? body.details.trim() : '';

    if (!reportedUserId || !category) {
      return NextResponse.json(
        { error: 'Reported user and safety category are required.' },
        { status: 400 }
      );
    }

    if (details.length < 5) {
      return NextResponse.json(
        { error: 'Please provide at least a short description of what happened.' },
        { status: 400 }
      );
    }

    if (reportedUserId === currentUser.id) {
      return NextResponse.json(
        { error: 'You cannot submit a safety report against yourself.' },
        { status: 400 }
      );
    }

    const reportedUser = await getUserById(reportedUserId);
    if (!reportedUser) {
      return NextResponse.json(
        { error: 'Reported account was not found.' },
        { status: 404 }
      );
    }

    const report = await createSafetyReport({
      reporterId: currentUser.id,
      reportedUserId,
      tripId,
      requestId,
      category,
      severity,
      details,
    });

    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    console.error('POST /api/reports failed:', err);
    return NextResponse.json(
      { error: 'Failed to submit safety report' },
      { status: 500 }
    );
  }
}
