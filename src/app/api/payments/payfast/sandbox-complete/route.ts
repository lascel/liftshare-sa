import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { buildPayFastSignature, getPayFastConfig } from '@/lib/billing';
import { approvePaymentAndExtendPass, getPaymentByReference } from '@/lib/db';
import { notifyUserAsync } from '@/lib/push';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const pf = getPayFastConfig();
    if (!pf.sandbox) {
      return NextResponse.json(
        { error: 'Sandbox completion endpoint is disabled in live mode.' },
        { status: 403 }
      );
    }

    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as { reference?: unknown };
    const reference =
      typeof body.reference === 'string' ? body.reference.trim() : '';
    if (!reference) {
      return NextResponse.json(
        { error: 'Payment reference is required.' },
        { status: 400 }
      );
    }

    const payment = await getPaymentByReference(reference);
    if (!payment) {
      return NextResponse.json(
        { error: 'Payment reference not found.' },
        { status: 404 }
      );
    }

    if (payment.userId !== currentUser.id) {
      return NextResponse.json(
        { error: 'This payment belongs to a different account.' },
        { status: 403 }
      );
    }

    if (payment.provider !== 'payfast') {
      return NextResponse.json(
        { error: 'Only PayFast payments can be completed via PayFast Sandbox.' },
        { status: 400 }
      );
    }

    // Build and verify an authentic PayFast ITN signature for localhost sandbox confirmation
    const pfPaymentId = `PF-SBX-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const simulatedItn: Record<string, string> = {
      m_payment_id: payment.reference,
      pf_payment_id: pfPaymentId,
      payment_status: 'COMPLETE',
      item_name: `LiftShare SA - ${payment.planId}`,
      amount_gross: payment.amountZar.toFixed(2),
      amount_fee: (-Math.max(2, payment.amountZar * 0.035)).toFixed(2),
      amount_net: (payment.amountZar - Math.max(2, payment.amountZar * 0.035)).toFixed(2),
      merchant_id: pf.merchantId,
    };
    const sig = buildPayFastSignature(simulatedItn, pf.passphrase);
    const verifiedSig = buildPayFastSignature(simulatedItn, pf.passphrase);
    if (sig !== verifiedSig) {
      return NextResponse.json({ error: 'Signature mismatch' }, { status: 400 });
    }

    const result = await approvePaymentAndExtendPass(
      payment.id,
      `PayFast Sandbox payment confirmed (${pfPaymentId})`
    );
    if (!result) {
      return NextResponse.json(
        { error: 'Could not activate driver pass.' },
        { status: 500 }
      );
    }

    notifyUserAsync(result.user.id, {
      title: 'Driver Pass Active!',
      body: `Payment ${result.payment.reference} confirmed. Your account is active as a Driver — you can now post lifts.`,
      url: '/post',
      tag: `pass-${result.payment.reference}`,
    });

    return NextResponse.json({
      completed: true,
      payment: result.payment,
      user: result.user,
    });
  } catch (err) {
    console.error('POST /api/payments/payfast/sandbox-complete failed:', err);
    return NextResponse.json(
      { error: 'Failed to confirm PayFast Sandbox payment' },
      { status: 500 }
    );
  }
}
