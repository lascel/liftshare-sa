import { NextResponse } from 'next/server';
import { getAdminUsername, isAdminAuthenticated } from '@/lib/adminAuth';
import {
  executePopiaUserErasure,
  getPopiaErasureRequestById,
  listFacebookPostIdsForUser,
  rejectPopiaErasureRequest,
} from '@/lib/db';
import { deleteFacebookPostsAsync } from '@/lib/facebook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required' }, { status: 401 });
    }

    const { id } = await context.params;
    const popiaReq = await getPopiaErasureRequestById(id);
    if (!popiaReq) {
      return NextResponse.json({ error: 'POPIA request not found' }, { status: 404 });
    }

    const body = (await request.json()) as { action?: unknown };
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'execute') {
      if (popiaReq.status === 'completed') {
        return NextResponse.json({ erased: true, request: popiaReq });
      }
      if (!popiaReq.userId) {
        return NextResponse.json(
          { error: 'User account has already been erased.' },
          { status: 409 }
        );
      }
      const fbPostIds = await listFacebookPostIdsForUser(popiaReq.userId);
      const result = await executePopiaUserErasure(
        popiaReq.userId,
        getAdminUsername()
      );
      if (result) {
        deleteFacebookPostsAsync(fbPostIds);
      }
      return NextResponse.json(result);
    }

    if (action === 'reject') {
      const updated = await rejectPopiaErasureRequest(id, getAdminUsername());
      return NextResponse.json({ request: updated });
    }

    return NextResponse.json({ error: 'Unsupported POPIA action' }, { status: 400 });
  } catch (err) {
    console.error('PATCH /api/admin/popia/[id] failed:', err);
    return NextResponse.json(
      { error: 'Failed to process POPIA request' },
      { status: 500 }
    );
  }
}
