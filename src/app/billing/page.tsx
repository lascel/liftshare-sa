import { BillingClient, type BillingPayload } from '@/components/BillingClient';
import {
  DRIVER_PLANS,
  getBankEftDetails,
  getDriverPassInfo,
  getPayFastConfig,
} from '@/lib/billing';
import { countActiveTripsForDriver, listPayments } from '@/lib/db';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
