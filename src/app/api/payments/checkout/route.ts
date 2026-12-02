import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  buildPayFastCheckoutPayload,
  DRIVER_PLANS,
  getBankEftDetails,
  getPayFastConfig,
} from '@/lib/billing';
import { createPayment } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';
import type { DriverPlanId } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as Record<string, unknown>;

    const planId: DriverPlanId =
      body.planId === 'weekly_30' ? 'weekly_30' : 'monthly_100';
    if (body.planId !== 'monthly_100' && body.planId !== 'weekly_30') {
      return NextResponse.json(
        { error: 'Invalid driver pass plan selected.' },
        { status: 400 }
      );
    }

    const method =
      body.method === 'payfast' ? 'payfast' : body.method === 'eft' ? 'eft' : null;
    if (!method) {
      return NextResponse.json(
        { error: 'Payment method must be payfast or eft.' },
        { status: 400 }
      );
    }

    const plan = DRIVER_PLANS[planId];
    const nameSlug =
      currentUser.name
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 6)
        .toUpperCase() || 'DRIVER';
    const reference = `LS-${nameSlug}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

    if (method === 'eft') {
      const payment = await createPayment({
        userId: currentUser.id,
        planId: plan.id,
        amountZar: plan.amountZar,
        provider: 'eft',
        reference,
        status: 'pending_eft',
        note: `${plan.name} via Manual EFT / SnapScan`,
      });

      return NextResponse.json(
        {
          method: 'eft',
          payment,
          eftDetails: getBankEftDetails(),
        },
        { status: 201 }
      );
    }

    const pf = getPayFastConfig();
    if (!pf.merchantIdConfigured) {
      return NextResponse.json(
        {
          error:
            'PayFast live credentials are not configured. Set PAYFAST_MERCHANT_ID and PAYFAST_MERCHANT_KEY or use Manual EFT.',
        },
        { status: 400 }
      );
    }

    const source = body.source === 'registration' ? 'registration' : 'billing';
    const userEmail = typeof body.email === 'string' ? body.email.trim() : '';

    const payment = await createPayment({
      userId: currentUser.id,
      planId: plan.id,
      amountZar: plan.amountZar,
      provider: 'payfast',
      reference,
      status: 'pending',
      note: `${plan.name} via PayFast${pf.sandbox ? ' Sandbox' : ''}`,
    });

    const checkout = buildPayFastCheckoutPayload({
      paymentId: payment.id,
      reference,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhone: currentUser.phone,
      userEmail,
      plan,
      source,
    });

    return NextResponse.json(
      {
        method: 'payfast',
        payment,
        payfastUrl: checkout.processUrl,
        sandbox: checkout.sandbox,
        fields: checkout.fields,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/payments/checkout failed:', err);
    return NextResponse.json({ error: 'Failed to start checkout' }, { status: 500 });
  }
}
