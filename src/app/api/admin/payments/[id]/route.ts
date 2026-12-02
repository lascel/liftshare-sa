import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { approvePaymentAndExtendPass, rejectPayment } from '@/lib/db';
import { notifyUserAsync } from '@/lib/push';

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
    const body = (await request.json()) as { action?: unknown; note?: unknown };
    const action = typeof body.action === 'string' ? body.action : '';
    const note = typeof body.note === 'string' ? body.note.trim() : undefined;

    if (action === 'approve') {
      const result = await approvePaymentAndExtendPass(id, note || 'Approved by admin');
      if (!result) {
        return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
      }
      notifyUserAsync(result.user.id, {
        title: 'Driver Pass Active!',
        body: `Payment ${result.payment.reference} confirmed. Your account is active as a Driver — you can now post lifts.`,
        url: '/post',
        tag: `pass-${result.payment.reference}`,
      });
      return NextResponse.json(result);
    }

    if (action === 'reject') {
      const payment = await rejectPayment(id, note);
      if (!payment) {
        return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
      }
      return NextResponse.json({ payment });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('PATCH /api/admin/payments/[id] failed:', err);
    return NextResponse.json({ error: 'Failed to update payment' }, { status: 500 });
  }
}
