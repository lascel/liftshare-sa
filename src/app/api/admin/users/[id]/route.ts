import { NextResponse } from 'next/server';
import { getAdminUsername, isAdminAuthenticated } from '@/lib/adminAuth';
import { getDriverPassInfo } from '@/lib/billing';
import {
  adminUpdateDriverPass,
  executePopiaUserErasure,
  listFacebookPostIdsForUser,
  removeAndBanUserFromReport,
} from '@/lib/db';
import { deleteFacebookPostsAsync } from '@/lib/facebook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS = new Set([
  'grant_monthly',
  'grant_weekly',
  'grant_trial',
  'grant_12m_free',
  'expire',
  'remove_and_ban',
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = (await request.json()) as { action?: unknown; reason?: unknown };
    const action = typeof body.action === 'string' ? body.action : '';

    if (!ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Invalid admin user action' }, { status: 400 });
    }

    if (action === 'remove_and_ban') {
      const reason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim()
          : 'Removed and banned by administrator';
      const removal = await removeAndBanUserFromReport({
        userId: id,
        reason,
        processedBy: getAdminUsername(),
      });
      if (!removal) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      deleteFacebookPostsAsync(removal.fbPostIds);
      return NextResponse.json({
        removedAndBanned: true,
        auditSummary: removal.auditSummary,
      });
    }

    const user = await adminUpdateDriverPass(
      id,
      action as 'grant_monthly' | 'grant_weekly' | 'grant_trial' | 'grant_12m_free' | 'expire'
    );
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({
      user: {
        ...user,
        passInfo: getDriverPassInfo(user),
      },
    });
  } catch (err) {
    console.error('PATCH /api/admin/users/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to update user pass' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required' }, { status: 401 });
    }

    const { id } = await context.params;
    const fbPostIds = await listFacebookPostIdsForUser(id);
    const result = await executePopiaUserErasure(id, getAdminUsername());
    if (!result) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    deleteFacebookPostsAsync(fbPostIds);

    return NextResponse.json(result);
  } catch (err) {
    console.error('DELETE /api/admin/users/[id] failed:', err);
    return NextResponse.json(
      { error: 'Failed to execute POPIA erasure' },
      { status: 500 }
    );
  }
}
