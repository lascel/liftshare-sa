import { BillingClient, type BillingPayload } from '@/components/BillingClient';
import {
  DRIVER_PLANS,
  getBankEftDetails,
  getDriverPassInfo,
  getPayFastConfig,
} from '@/lib/billing';
import { countActiveTripsForDriver, listPayments } from '@/lib/db';
import { buildPageMetadata } from '@/lib/seo';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = buildPageMetadata({
  title: 'Driver Pass & Billing · LiftShare SA',
  description:
    'Check your LiftShare SA 30-day free driver trial status or activate a 7-day or 30-day unlimited driver pass via PayFast or bank EFT.',
  path: '/billing',
});

export default async function BillingPage() {
  const currentUser = await getOptionalCurrentUser();
  const pf = getPayFastConfig();
  const eftDetails = getBankEftDetails();

  const [payments, activeTripsCount] = currentUser
    ? await Promise.all([
        listPayments(currentUser.id),
        countActiveTripsForDriver(currentUser.id),
      ])
    : [[], 0];

  const initialData: BillingPayload = {
    currentUser,
    passInfo: currentUser ? getDriverPassInfo(currentUser) : null,
    activeTripsCount,
    plans: [DRIVER_PLANS.monthly_100, DRIVER_PLANS.weekly_30],
    payments,
    payfast: {
      sandbox: pf.sandbox,
      merchantIdConfigured: pf.merchantIdConfigured,
    },
    eftDetails,
  };

  return <BillingClient initialData={initialData} />;
}
