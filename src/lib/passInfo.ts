import type { DriverPassInfo, DriverPlanId, User } from './types';

export const DRIVER_TRIAL_DAYS = 30;

export interface DriverPlanConfig {
  id: DriverPlanId;
  name: string;
  shortLabel: string;
  amountZar: number;
  durationDays: number;
  badge: string;
  description: string;
}

export const DRIVER_PLANS: Record<DriverPlanId, DriverPlanConfig> = {
  monthly_100: {
    id: 'monthly_100',
    name: 'Monthly Unlimited Driver Pass',
    shortLabel: 'Monthly Unlimited',
    amountZar: 80,
    durationDays: 30,
    badge: 'Best Value',
    description:
      'Post unlimited lifts across South Africa for 30 days. Ideal for regular commuters.',
  },
  weekly_30: {
    id: 'weekly_30',
    name: '7-Day Occasional Driver Pass',
    shortLabel: '7-Day Pass',
    amountZar: 30,
    durationDays: 7,
    badge: 'Flexible',
    description:
      'Post unlimited lifts for 7 days. Great for once-off or weekend trips.',
  },
};

export function getDriverPassInfo(
  user: Pick<User, 'isDriver' | 'driverPlan' | 'driverPassUntil'>
): DriverPassInfo {
  if (!user.isDriver && user.driverPlan === 'none') {
    return {
      isActive: false,
      status: 'none',
      planLabel: 'Passenger Account',
      daysLeft: 0,
      expiresAt: null,
    };
  }

  const expiryMs = user.driverPassUntil ? new Date(user.driverPassUntil).getTime() : 0;
  const diffMs = expiryMs - Date.now();
  const daysLeft = diffMs > 0 ? Math.ceil(diffMs / (24 * 60 * 60 * 1000)) : 0;

  if (user.driverPlan !== 'expired' && diffMs > 0) {
    const isTrial = user.driverPlan === 'trial';
    const planLabel = isTrial
      ? daysLeft > 300
        ? '12-Month Free Driver Pass'
        : daysLeft > DRIVER_TRIAL_DAYS + 1
          ? 'Complimentary Free Driver Pass'
          : '30-Day Free Driver Pass'
      : user.driverPlan === 'weekly_30'
        ? '7-Day Driver Pass (R30)'
        : 'Monthly Unlimited Pass (R80)';

    return {
      isActive: true,
      status: isTrial ? 'trial' : 'active',
      planLabel,
      daysLeft,
      expiresAt: user.driverPassUntil,
    };
  }

  return {
    isActive: false,
    status: 'expired',
    planLabel: 'Driver Pass Expired (Switched to Passenger)',
    daysLeft: 0,
    expiresAt: user.driverPassUntil,
  };
}

export function shouldShowSubscriptionCta(passInfo: DriverPassInfo): boolean {
  if (passInfo.status === 'expired' || passInfo.status === 'active') return true;
  if (passInfo.status === 'trial') return passInfo.daysLeft <= 5;
  return false;
}
