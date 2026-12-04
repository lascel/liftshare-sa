import { NextResponse } from 'next/server';
import { buildAdminAnalytics } from '@/lib/adminAnalytics';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { getDriverPassInfo } from '@/lib/billing';
import {
  getAdminContactEmail,
  getFacebookSyncStats,
  listPayments,
  listPopiaErasureRequests,
  listSafetyReports,
  listUsers,
} from '@/lib/db';
import { getFacebookConfig } from '@/lib/facebook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const authenticated = await isAdminAuthenticated();
    if (!authenticated) {
      return NextResponse.json({ authenticated: false });
    }

    const [allPayments, rawUsers, popiaRequests, fbStats, safetyReports, adminContactEmail] =
      await Promise.all([
        listPayments(),
        listUsers(),
        listPopiaErasureRequests(),
        getFacebookSyncStats(),
        listSafetyReports(),
        getAdminContactEmail(),
      ]);
    const fbCfg = getFacebookConfig();

    const pendingPayments = allPayments.filter((p) => p.status === 'pending_eft');
    const paidPayments = allPayments.filter((p) => p.status === 'paid');
    const totalCollectedZar = paidPayments.reduce((sum, p) => sum + p.amountZar, 0);

    const users = rawUsers.map((u) => ({
      ...u,
      passInfo: getDriverPassInfo(u),
    }));

    const activeDriversCount = users.filter((u) => u.passInfo.isActive).length;
    const pendingPopiaCount = popiaRequests.filter((r) => r.status === 'pending').length;
    const openReportsCount = safetyReports.filter((r) => r.status === 'open').length;
    const seriousOpenReportsCount = safetyReports.filter(
      (r) => r.status === 'open' && r.severity === 'serious'
    ).length;
    const analytics = buildAdminAnalytics(rawUsers, allPayments, activeDriversCount);

    return NextResponse.json({
      authenticated: true,
      stats: {
        totalCollectedZar,
        totalUsersCount: users.length,
        activeDriversCount,
        pendingEftCount: pendingPayments.length,
        totalDriversCount: analytics.summary.totalDrivers,
        pendingPopiaCount,
        openReportsCount,
        seriousOpenReportsCount,
      },
      analytics,
      pendingPayments,
      allPayments,
      users,
      popiaRequests,
      safetyReports,
      settings: {
        adminContactEmail,
      },
      facebook: {
        configured: fbCfg.enabled,
        pageUrl: fbCfg.pageUrl,
        graphVersion: fbCfg.graphVersion,
        ...fbStats,
      },
    });
  } catch (err) {
    console.error('GET /api/admin/overview failed:', err);
    return NextResponse.json({ error: 'Failed to load admin overview' }, { status: 500 });
  }
}
