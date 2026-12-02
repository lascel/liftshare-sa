'use client';

import { useEffect, useState } from 'react';
import { BarChart3, TrendingUp, Users, Wallet } from 'lucide-react';
import type { AdminAnalytics, AnalyticsBucket } from '@/lib/adminAnalytics';

type Granularity = 'daily' | 'weekly' | 'monthly';

interface AdminAnalyticsChartsProps {
  analytics: AdminAnalytics;
}

const GRANULARITY_LABELS: Record<Granularity, string> = {
  daily: 'Per Day (14d)',
  weekly: 'Per Week (8w)',
  monthly: 'Per Month (12m)',
};

function formatZar(amount: number): string {
  return `R${Math.round(amount).toLocaleString('en-ZA')}`;
}

function getNiceScaleMax(rawMax: number): number {
  if (rawMax <= 0) return 4;
  if (rawMax <= 4) return 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const fraction = rawMax / magnitude;
  let niceFraction = 10;
  if (fraction <= 1.2) niceFraction = 1.2;
  else if (fraction <= 1.5) niceFraction = 1.5;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 3) niceFraction = 3;
  else if (fraction <= 4) niceFraction = 4;
  else if (fraction <= 5) niceFraction = 5;
  else if (fraction <= 6) niceFraction = 6;
  else if (fraction <= 8) niceFraction = 8;
  return Math.ceil(niceFraction * magnitude);
}

function shouldShowXLabel(index: number, total: number): boolean {
  if (total <= 8) return true;
  if (index === 0 || index === total - 1) return true;
  const step = total > 12 ? 2 : 2;
  return index % step === 0;
}

export function AdminAnalyticsCharts({ analytics }: AdminAnalyticsChartsProps) {
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const buckets: AnalyticsBucket[] = analytics[granularity];
  const [selectedIndex, setSelectedIndex] = useState<number>(Math.max(0, buckets.length - 1));

  useEffect(() => {
    setSelectedIndex(Math.max(0, analytics[granularity].length - 1));
  }, [granularity, analytics]);

  const activeIndex = Math.min(selectedIndex, Math.max(0, buckets.length - 1));
  const activeBucket = buckets[activeIndex];

  const { summary } = analytics;
  const periodNewUsers = buckets.reduce((s, b) => s + b.newUsers, 0);
  const periodNewDrivers = buckets.reduce((s, b) => s + b.newDrivers, 0);
  const periodFeesZar = buckets.reduce((s, b) => s + b.feesCollectedZar, 0);

  // SVG Layout dimensions (fixed viewBox scales cleanly on phone & desktop)
  const W = 640;
  const H = 210;
  const PAD_L = 46;
  const PAD_R = 16;
  const PAD_T = 16;
  const PAD_B = 28;
  const INNER_W = W - PAD_L - PAD_R;
  const INNER_H = H - PAD_T - PAD_B;
  const N = Math.max(1, buckets.length);

  // Chart 1: Cumulative Growth scales
  const maxTotal = getNiceScaleMax(
    Math.max(1, ...buckets.map((b) => Math.max(b.totalUsers, b.totalDrivers)))
  );
  const totalPoints = buckets.map((b, i) => {
    const x = N === 1 ? PAD_L + INNER_W / 2 : PAD_L + (i / (N - 1)) * INNER_W;
    const yUsers = PAD_T + INNER_H - (b.totalUsers / maxTotal) * INNER_H;
    const yDrivers = PAD_T + INNER_H - (b.totalDrivers / maxTotal) * INNER_H;
    return { x, yUsers, yDrivers, bucket: b };
  });

  const usersLinePath = totalPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yUsers.toFixed(1)}`)
    .join(' ');
  const usersAreaPath =
    totalPoints.length > 0
      ? `${usersLinePath} L ${totalPoints[totalPoints.length - 1].x.toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} L ${totalPoints[0].x.toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} Z`
      : '';
  const driversLinePath = totalPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yDrivers.toFixed(1)}`)
    .join(' ');

  // Chart 2: New Users vs New Drivers grouped bars
  const maxNew = getNiceScaleMax(
    Math.max(1, ...buckets.map((b) => Math.max(b.newUsers, b.newDrivers)))
  );

  // Chart 3: Registration Fees Collected (ZAR)
  const maxFees = getNiceScaleMax(
    Math.max(100, ...buckets.map((b) => b.feesCollectedZar))
  );

  const slotW = INNER_W / N;

  return (
    <section className="space-y-3">
      {/* Header & Granularity Switcher */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-brand-700" />
              Growth &amp; Registration Fee Analytics
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Tap or hover any point or bar to inspect totals for that period (SAST).
            </p>
          </div>

          <div
            className="inline-flex rounded-xl bg-zinc-100 p-1 gap-1"
            role="tablist"
            aria-label="Analytics timeframe"
          >
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={granularity === g}
                onClick={() => setGranularity(g)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  granularity === g
                    ? 'bg-brand-700 text-white shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {GRANULARITY_LABELS[g]}
              </button>
            ))}
          </div>
        </div>

        {/* Period Summary Strip: Today / This Week / This Month */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-brand-800">
              Today (SAST)
            </div>
            <div className="text-lg font-extrabold text-zinc-900">
              {formatZar(summary.today.feesCollectedZar)}
            </div>
            <div className="text-[11px] text-zinc-600">
              +{summary.today.newUsers} users · +{summary.today.newDrivers} drivers ·{' '}
              {summary.today.paidCount} paid
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-amber-900">
              This Week (Mon–Sun)
            </div>
            <div className="text-lg font-extrabold text-zinc-900">
              {formatZar(summary.thisWeek.feesCollectedZar)}
            </div>
            <div className="text-[11px] text-zinc-600">
              +{summary.thisWeek.newUsers} users · +{summary.thisWeek.newDrivers} drivers ·{' '}
              {summary.thisWeek.paidCount} paid
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-600">
              This Month
            </div>
            <div className="text-lg font-extrabold text-zinc-900">
              {formatZar(summary.thisMonth.feesCollectedZar)}
            </div>
            <div className="text-[11px] text-zinc-600">
              +{summary.thisMonth.newUsers} users · +{summary.thisMonth.newDrivers} drivers ·{' '}
              {summary.thisMonth.paidCount} paid
            </div>
          </div>
        </div>
      </div>

      {/* Chart Grid */}
      <div className="grid grid-cols-1 gap-3">
        {/* Chart 1: Cumulative Total Users & Drivers */}
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-bold text-xs sm:text-sm text-zinc-900 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-brand-700" />
                Total Users &amp; Registered Drivers
              </h3>
              <p className="text-[11px] text-zinc-500">
                Cumulative total: <strong>{summary.totalUsers}</strong> users ·{' '}
                <strong>{summary.totalDrivers}</strong> drivers ·{' '}
                <strong>{summary.totalPassengers}</strong> passengers
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 text-brand-800">
                <span className="w-2.5 h-2.5 rounded-full bg-brand-700" />
                Total Users
              </span>
              <span className="inline-flex items-center gap-1 text-amber-800">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                Total Drivers
              </span>
            </div>
          </div>

          {activeBucket && (
            <div className="px-3 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-700 flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-zinc-900">{activeBucket.fullLabel}</span>
              <span>
                Total Users: <strong>{activeBucket.totalUsers}</strong> · Total Drivers:{' '}
                <strong>{activeBucket.totalDrivers}</strong> · Passengers:{' '}
                <strong>{Math.max(0, activeBucket.totalUsers - activeBucket.totalDrivers)}</strong>
              </span>
            </div>
          )}

          <div className="w-full overflow-x-auto scroll-x-strip">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full min-w-[460px] h-auto select-none"
              role="img"
              aria-label="Total Users and Registered Drivers Growth Chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const y = PAD_T + INNER_H * (1 - frac);
                const val = Math.round(maxTotal * frac);
                return (
                  <g key={frac}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      stroke="#e4e4e7"
                      strokeDasharray={frac === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={PAD_L - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="10"
                      fill="#71717a"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {usersAreaPath && (
                <path d={usersAreaPath} fill="#047857" fillOpacity="0.12" />
              )}
              {usersLinePath && (
                <path
                  d={usersLinePath}
                  fill="none"
                  stroke="#047857"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {driversLinePath && (
                <path
                  d={driversLinePath}
                  fill="none"
                  stroke="#d97706"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {totalPoints.map((pt, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <g
                    key={pt.bucket.key}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => setSelectedIndex(idx)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <line
                        x1={pt.x}
                        y1={PAD_T}
                        x2={pt.x}
                        y2={PAD_T + INNER_H}
                        stroke="#047857"
                        strokeOpacity="0.3"
                        strokeDasharray="2 2"
                      />
                    )}
                    <rect
                      x={pt.x - slotW / 2}
                      y={PAD_T}
                      width={slotW}
                      height={INNER_H + PAD_B}
                      fill="transparent"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.yUsers}
                      r={isSelected ? 5 : 3.2}
                      fill="#047857"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.yDrivers}
                      r={isSelected ? 5 : 3.2}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    {shouldShowXLabel(idx, buckets.length) && (
                      <text
                        x={pt.x}
                        y={H - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={isSelected ? '700' : '500'}
                        fill={isSelected ? '#064e3b' : '#71717a'}
                      >
                        {pt.bucket.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Chart 2 & Chart 3 side-by-side on desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* Chart 2: New Users vs New Drivers */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-zinc-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-brand-700" />
                  New Users &amp; New Drivers
                </h3>
                <p className="text-[11px] text-zinc-500">
                  In window: <strong>+{periodNewUsers}</strong> new users ·{' '}
                  <strong>+{periodNewDrivers}</strong> new drivers
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 text-brand-800">
                  <span className="w-2.5 h-2.5 rounded-sm bg-brand-700" />
                  New Users
                </span>
                <span className="inline-flex items-center gap-1 text-amber-800">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-600" />
                  New Drivers
                </span>
              </div>
            </div>

            {activeBucket && (
              <div className="px-3 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-700 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-900">{activeBucket.fullLabel}</span>
                <span>
                  +{activeBucket.newUsers} users · +{activeBucket.newDrivers} drivers
                </span>
              </div>
            )}

            <div className="w-full overflow-x-auto scroll-x-strip">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full min-w-[420px] h-auto select-none"
                role="img"
                aria-label="New Users and New Drivers Bar Chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = PAD_T + INNER_H * (1 - frac);
                  const val = Math.round(maxNew * frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={PAD_L}
                        y1={y}
                        x2={W - PAD_R}
                        y2={y}
                        stroke="#e4e4e7"
                        strokeDasharray={frac === 0 ? undefined : '3 3'}
                        strokeWidth="1"
                      />
                      <text
                        x={PAD_L - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#71717a"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {buckets.map((b, idx) => {
                  const isSelected = idx === activeIndex;
                  const slotLeft = PAD_L + idx * slotW;
                  const groupW = Math.min(28, slotW * 0.72);
                  const barW = Math.max(4, (groupW - 2) / 2);
                  const startX = slotLeft + (slotW - (barW * 2 + 2)) / 2;

                  const hUsers = (b.newUsers / maxNew) * INNER_H;
                  const hDrivers = (b.newDrivers / maxNew) * INNER_H;
                  const yUsers = PAD_T + INNER_H - hUsers;
                  const yDrivers = PAD_T + INNER_H - hDrivers;

                  return (
                    <g
                      key={b.key}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => setSelectedIndex(idx)}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <rect
                          x={slotLeft + 2}
                          y={PAD_T}
                          width={Math.max(0, slotW - 4)}
                          height={INNER_H}
                          rx="4"
                          fill="#047857"
                          fillOpacity="0.06"
                        />
                      )}
                      <rect
                        x={slotLeft}
                        y={PAD_T}
                        width={slotW}
                        height={INNER_H + PAD_B}
                        fill="transparent"
                      />
                      <rect
                        x={startX}
                        y={yUsers}
                        width={barW}
                        height={Math.max(b.newUsers > 0 ? 2 : 0, hUsers)}
                        rx="2"
                        fill="#047857"
                        opacity={isSelected ? 1 : 0.85}
                      />
                      <rect
                        x={startX + barW + 2}
                        y={yDrivers}
                        width={barW}
                        height={Math.max(b.newDrivers > 0 ? 2 : 0, hDrivers)}
                        rx="2"
                        fill="#d97706"
                        opacity={isSelected ? 1 : 0.88}
                      />
                      {shouldShowXLabel(idx, buckets.length) && (
                        <text
                          x={slotLeft + slotW / 2}
                          y={H - 8}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isSelected ? '700' : '500'}
                          fill={isSelected ? '#064e3b' : '#71717a'}
                        >
                          {b.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Chart 3: Registration Fees Collected (ZAR) */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-zinc-900 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-brand-700" />
                  Total Registration Fees Collected (ZAR)
                </h3>
                <p className="text-[11px] text-zinc-500">
                  In window: <strong>{formatZar(periodFeesZar)}</strong> · All-time:{' '}
                  <strong>{formatZar(summary.allTime.feesCollectedZar)}</strong> (
                  {summary.allTime.paidCount} paid)
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-brand-800 text-[11px] font-bold">
                R100 / R30 Passes
              </span>
            </div>

            {activeBucket && (
              <div className="px-3 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-700 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-900">{activeBucket.fullLabel}</span>
                <span>
                  Collected: <strong>{formatZar(activeBucket.feesCollectedZar)}</strong> (
                  {activeBucket.paidPaymentsCount}{' '}
                  {activeBucket.paidPaymentsCount === 1 ? 'payment' : 'payments'})
                </span>
              </div>
            )}

            <div className="w-full overflow-x-auto scroll-x-strip">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full min-w-[420px] h-auto select-none"
                role="img"
                aria-label="Total Registration Fees Collected Bar Chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = PAD_T + INNER_H * (1 - frac);
                  const val = Math.round(maxFees * frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={PAD_L}
                        y1={y}
                        x2={W - PAD_R}
                        y2={y}
                        stroke="#e4e4e7"
                        strokeDasharray={frac === 0 ? undefined : '3 3'}
                        strokeWidth="1"
                      />
                      <text
                        x={PAD_L - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#71717a"
                      >
                        R{val}
                      </text>
                    </g>
                  );
                })}

                {buckets.map((b, idx) => {
                  const isSelected = idx === activeIndex;
                  const slotLeft = PAD_L + idx * slotW;
                  const barW = Math.min(26, slotW * 0.58);
                  const barX = slotLeft + (slotW - barW) / 2;
                  const barH = (b.feesCollectedZar / maxFees) * INNER_H;
                  const barY = PAD_T + INNER_H - barH;

                  return (
                    <g
                      key={b.key}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => setSelectedIndex(idx)}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <rect
                          x={slotLeft + 2}
                          y={PAD_T}
                          width={Math.max(0, slotW - 4)}
                          height={INNER_H}
                          rx="4"
                          fill="#047857"
                          fillOpacity="0.06"
                        />
                      )}
                      <rect
                        x={slotLeft}
                        y={PAD_T}
                        width={slotW}
                        height={INNER_H + PAD_B}
                        fill="transparent"
                      />
                      <rect
                        x={barX}
                        y={barY}
                        width={barW}
                        height={Math.max(b.feesCollectedZar > 0 ? 3 : 0, barH)}
                        rx="3"
                        fill={isSelected ? '#065f46' : '#059669'}
                      />
                      {b.feesCollectedZar > 0 && (
                        <text
                          x={slotLeft + slotW / 2}
                          y={Math.max(PAD_T + 10, barY - 4)}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill="#065f46"
                        >
                          R{b.feesCollectedZar}
                        </text>
                      )}
                      {shouldShowXLabel(idx, buckets.length) && (
                        <text
                          x={slotLeft + slotW / 2}
                          y={H - 8}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isSelected ? '700' : '500'}
                          fill={isSelected ? '#064e3b' : '#71717a'}
                        >
                          {b.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
