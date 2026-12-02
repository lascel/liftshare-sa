import { NextResponse } from 'next/server';
import {
  DRIVER_PLANS,
  getBankEftDetails,
  getDriverPassInfo,
  getPayFastConfig,
} from '@/lib/billing';
import { listPayments } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentUser = await getOptionalCurrentUser();
    const pf = getPayFastConfig();
    const eftDetails = getBankEftDetails();

    if (!currentUser) {
      return NextResponse.json({
        currentUser: null,
        passInfo: null,
        plans: [DRIVER_PLANS.monthly_100, DRIVER_PLANS.weekly_30],
        payments: [],
        payfast: {
          sandbox: pf.sandbox,
          merchantIdConfigured: pf.merchantIdConfigured,
        },
        eftDetails,
      });
    }

    const passInfo = getDriverPassInfo(currentUser);
    const payments = await listPayments(currentUser.id);

    return NextResponse.json({
      currentUser,
      passInfo,
      plans: [DRIVER_PLANS.monthly_100, DRIVER_PLANS.weekly_30],
      payments,
      payfast: {
        sandbox: pf.sandbox,
        merchantIdConfigured: pf.merchantIdConfigured,
      },
      eftDetails,
    });
  } catch (err) {
    console.error('GET /api/billing failed:', err);
    return NextResponse.json({ error: 'Failed to load billing info' }, { status: 500 });
  }
}
