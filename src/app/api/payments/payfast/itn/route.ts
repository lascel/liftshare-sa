import { NextResponse } from 'next/server';
import {
  buildPayFastItnParamString,
  buildPayFastItnSignature,
  getPayFastConfig,
} from '@/lib/billing';
import { approvePaymentAndExtendPass, getPaymentByReference } from '@/lib/db';
import { notifyUserAsync } from '@/lib/push';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const search = new URLSearchParams(rawBody);
    const pfData: Record<string, string> = {};
    for (const [key, val] of search.entries()) {
      pfData[key] = val;
    }

    const pf = getPayFastConfig();
    if (
      (!pf.sandbox || pfData.merchant_id) &&
      pf.merchantId &&
      (pfData.merchant_id ?? '').trim() !== pf.merchantId
    ) {
      return NextResponse.json({ error: 'Invalid PayFast merchant ID' }, { status: 400 });
    }

    const pfParamString = buildPayFastItnParamString(rawBody);
    const receivedSig = (pfData.signature ?? '').toLowerCase();
    const expectedSig = buildPayFastItnSignature(rawBody, pf.passphrase).toLowerCase();

    if (!receivedSig || receivedSig !== expectedSig) {
      console.warn('PayFast ITN signature mismatch for ref:', pfData.m_payment_id ?? '(none)');
      return NextResponse.json({ error: 'Invalid PayFast signature' }, { status: 400 });
    }

    const shouldValidateRemote = !pf.sandbox || pf.appUrl.startsWith('https://');
    if (shouldValidateRemote) {
      const validateRes = await fetch(pf.validateUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'LiftShareSA/1.0',
        },
        body: pfParamString,
      });
      const validateText = (await validateRes.text()).trim().toUpperCase();
      console.info(
        'PayFast ITN received:',
        JSON.stringify({
          ref: pfData.m_payment_id ?? '',
          status: pfData.payment_status ?? '',
          sandbox: pf.sandbox,
          validateStatus: validateRes.status,
          validateText,
        })
      );
      if (!validateRes.ok || validateText !== 'VALID') {
        return NextResponse.json(
          { error: 'PayFast server validation failed' },
          { status: 400 }
        );
      }
    }

    const reference = pfData.m_payment_id ?? '';
    const payment = await getPaymentByReference(reference);
    if (!payment) {
      return NextResponse.json({ error: 'Payment reference not found' }, { status: 404 });
    }

    const paidAmount = Number(pfData.amount_gross ?? pfData.amount ?? 0);
    if (Math.abs(paidAmount - payment.amountZar) > 0.05) {
      return NextResponse.json({ error: 'Payment amount mismatch' }, { status: 400 });
    }

    if ((pfData.payment_status ?? '').toUpperCase() === 'COMPLETE') {
      const approved = await approvePaymentAndExtendPass(
        payment.id,
        `PayFast ${pf.sandbox ? 'Sandbox ' : ''}ITN verified (${pfData.pf_payment_id ?? 'complete'})`
      );
      if (approved) {
        notifyUserAsync(approved.user.id, {
          title: 'Driver Pass Active!',
          body: `Payment ${approved.payment.reference} confirmed. Your account is active as a Driver — you can now post lifts.`,
          url: '/post',
          tag: `pass-${approved.payment.reference}`,
        });
      }
    }

    return new NextResponse('OK', { status: 200 });
  } catch (err) {
    console.error('POST /api/payments/payfast/itn failed:', err);
    return NextResponse.json({ error: 'ITN processing error' }, { status: 500 });
  }
}
