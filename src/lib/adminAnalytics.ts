import type { Payment, User } from './types';

export interface AnalyticsBucket {
  key: string;
  label: string;
  fullLabel: string;
  newUsers: number;
  newDrivers: number;
  newPassengers: number;
  totalUsers: number;
  totalDrivers: number;
  feesCollectedZar: number;
  paidPaymentsCount: number;
}

export interface AnalyticsPeriodSummary {
  newUsers: number;
  newDrivers: number;
  feesCollectedZar: number;
  paidCount: number;
}

export interface AdminAnalytics {
  daily: AnalyticsBucket[];
  weekly: AnalyticsBucket[];
  monthly: AnalyticsBucket[];
  summary: {
    totalUsers: number;
    totalDrivers: number;
    totalPassengers: number;
    activeDrivers: number;
    today: AnalyticsPeriodSummary;
    thisWeek: AnalyticsPeriodSummary;
    thisMonth: AnalyticsPeriodSummary;
    allTime: {
      feesCollectedZar: number;
      paidCount: number;
    };
  };
}

const SAST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Johannesburg',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const SHORT_DAY_FMT = new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

const LONG_DAY_FMT = new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const SHORT_MONTH_FMT = new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'UTC',
  month: 'short',
  year: '2-digit',
});

const LONG_MONTH_FMT = new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

function toSastIsoDate(isoOrDate: string | Date): string | null {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return null;
  return SAST_DATE_FMT.format(dt);
}

function parseIsoDateUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map((n) => Number(n));
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function formatUtcIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(dt: Date, days: number): Date {
  return new Date(dt.getTime() + days * 24 * 60 * 60 * 1000);
}

function getMondayIso(isoDate: string): string {
  const dt = parseIsoDateUtc(isoDate);
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return formatUtcIsoDate(addUtcDays(dt, offset));
}

function isRegisteredDriver(u: User): boolean {
  return u.isDriver || u.driverPlan !== 'none' || Boolean(u.vehiclePlate);
}

interface EventBucketTotals {
  newUsers: number;
  newDrivers: number;
  feesCollectedZar: number;
  paidPaymentsCount: number;
}

function emptyTotals(): EventBucketTotals {
  return {
    newUsers: 0,
    newDrivers: 0,
    feesCollectedZar: 0,
    paidPaymentsCount: 0,
  };
}

function buildWindow(
  keys: Array<{ key: string; label: string; fullLabel: string }>,
  users: Array<{ key: string | null; isDriver: boolean }>,
  payments: Array<{ key: string | null; amountZar: number }>
): AnalyticsBucket[] {
  const firstKey = keys[0]?.key ?? '';
  const map = new Map<string, EventBucketTotals>();
  for (const k of keys) {
    map.set(k.key, emptyTotals());
  }

  let runningUsers = 0;
  let runningDrivers = 0;

  for (const u of users) {
    if (!u.key || u.key < firstKey) {
      runningUsers += 1;
      if (u.isDriver) runningDrivers += 1;
      continue;
    }
    const bucket = map.get(u.key);
    if (bucket) {
      bucket.newUsers += 1;
      if (u.isDriver) bucket.newDrivers += 1;
    }
  }

  for (const p of payments) {
    if (!p.key) continue;
    const bucket = map.get(p.key);
    if (bucket) {
      bucket.feesCollectedZar += p.amountZar;
      bucket.paidPaymentsCount += 1;
    }
  }

  return keys.map((k) => {
    const t = map.get(k.key) ?? emptyTotals();
    runningUsers += t.newUsers;
    runningDrivers += t.newDrivers;
    return {
      key: k.key,
      label: k.label,
      fullLabel: k.fullLabel,
      newUsers: t.newUsers,
      newDrivers: t.newDrivers,
      newPassengers: Math.max(0, t.newUsers - t.newDrivers),
      totalUsers: runningUsers,
      totalDrivers: runningDrivers,
      feesCollectedZar: t.feesCollectedZar,
      paidPaymentsCount: t.paidPaymentsCount,
    };
  });
}

export function buildAdminAnalytics(
  users: User[],
  payments: Payment[],
  activeDriversCount: number,
  now: Date = new Date()
): AdminAnalytics {
  const todayIso = toSastIsoDate(now) ?? formatUtcIsoDate(now);
  const todayUtc = parseIsoDateUtc(todayIso);
  const currentMondayIso = getMondayIso(todayIso);
  const currentMondayUtc = parseIsoDateUtc(currentMondayIso);
  const [curYear, curMonth] = todayIso.split('-').map((n) => Number(n));

  // Build Daily keys (last 14 days ending today SAST)
  const dailyKeys: Array<{ key: string; label: string; fullLabel: string }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = addUtcDays(todayUtc, -i);
    const key = formatUtcIsoDate(d);
    dailyKeys.push({
      key,
      label: SHORT_DAY_FMT.format(d),
      fullLabel: LONG_DAY_FMT.format(d),
    });
  }

  // Build Weekly keys (last 8 Monday-Sunday weeks ending this week SAST)
  const weeklyKeys: Array<{ key: string; label: string; fullLabel: string }> = [];
  for (let i = 7; i >= 0; i--) {
    const start = addUtcDays(currentMondayUtc, -i * 7);
    const end = addUtcDays(start, 6);
    const key = formatUtcIsoDate(start);
    weeklyKeys.push({
      key,
      label: SHORT_DAY_FMT.format(start),
      fullLabel: `${SHORT_DAY_FMT.format(start)} – ${SHORT_DAY_FMT.format(end)}`,
    });
  }

  // Build Monthly keys (last 12 months ending this month SAST)
  const monthlyKeys: Array<{ key: string; label: string; fullLabel: string }> = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(curYear, curMonth - 1 - i, 1, 12, 0, 0));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    monthlyKeys.push({
      key,
      label: SHORT_MONTH_FMT.format(d),
      fullLabel: LONG_MONTH_FMT.format(d),
    });
  }

  const normalizedUsers = users.map((u) => {
    const iso = toSastIsoDate(u.createdAt);
    return {
      iso,
      weekKey: iso ? getMondayIso(iso) : null,
      monthKey: iso ? iso.slice(0, 7) : null,
      isDriver: isRegisteredDriver(u),
    };
  });

  const paidPayments = payments
    .filter((p) => p.status === 'paid')
    .map((p) => {
      const iso = toSastIsoDate(p.paidAt || p.createdAt);
      return {
        iso,
        weekKey: iso ? getMondayIso(iso) : null,
        monthKey: iso ? iso.slice(0, 7) : null,
        amountZar: p.amountZar,
      };
    });

  const daily = buildWindow(
    dailyKeys,
    normalizedUsers.map((u) => ({ key: u.iso, isDriver: u.isDriver })),
    paidPayments.map((p) => ({ key: p.iso, amountZar: p.amountZar }))
  );

  const weekly = buildWindow(
    weeklyKeys,
    normalizedUsers.map((u) => ({ key: u.weekKey, isDriver: u.isDriver })),
    paidPayments.map((p) => ({ key: p.weekKey, amountZar: p.amountZar }))
  );

  const monthly = buildWindow(
    monthlyKeys,
    normalizedUsers.map((u) => ({ key: u.monthKey, isDriver: u.isDriver })),
    paidPayments.map((p) => ({ key: p.monthKey, amountZar: p.amountZar }))
  );

  const lastDaily = daily[daily.length - 1];
  const lastWeekly = weekly[weekly.length - 1];
  const lastMonthly = monthly[monthly.length - 1];

  const totalDrivers = users.filter(isRegisteredDriver).length;
  const totalUsers = users.length;
  const allTimeFees = paidPayments.reduce((sum, p) => sum + p.amountZar, 0);

  return {
    daily,
    weekly,
    monthly,
    summary: {
      totalUsers,
      totalDrivers,
      totalPassengers: Math.max(0, totalUsers - totalDrivers),
      activeDrivers: activeDriversCount,
      today: {
        newUsers: lastDaily?.newUsers ?? 0,
        newDrivers: lastDaily?.newDrivers ?? 0,
        feesCollectedZar: lastDaily?.feesCollectedZar ?? 0,
        paidCount: lastDaily?.paidPaymentsCount ?? 0,
      },
      thisWeek: {
        newUsers: lastWeekly?.newUsers ?? 0,
        newDrivers: lastWeekly?.newDrivers ?? 0,
        feesCollectedZar: lastWeekly?.feesCollectedZar ?? 0,
        paidCount: lastWeekly?.paidPaymentsCount ?? 0,
      },
      thisMonth: {
        newUsers: lastMonthly?.newUsers ?? 0,
        newDrivers: lastMonthly?.newDrivers ?? 0,
        feesCollectedZar: lastMonthly?.feesCollectedZar ?? 0,
        paidCount: lastMonthly?.paidPaymentsCount ?? 0,
      },
      allTime: {
        feesCollectedZar: allTimeFees,
        paidCount: paidPayments.length,
      },
    },
  };
}
