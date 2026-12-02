import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { getDriverPassInfo } from '@/lib/billing';
import {
  listPayments,
  listPopiaErasureRequests,
  listUsers,
} from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const authenticated = await isAdminAuthenticated();
    if (!authenticated) {
      return NextResponse.json({ authenticated: false });
    }

    const [allPayments, rawUsers, popiaRequests] = await Promise.all([
      listPayments(),
      listUsers(),
      listPopiaErasureRequests(),
    ]);

    const pendingPayments = allPayments.filter((p) => p.status === 'pending_eft');
    const paidPayments = allPayments.filter((p) => p.status === 'paid');
    const totalCollectedZar = paidPayments.reduce((sum, p) => sum + p.amountZar, 0);

    const users = rawUsers.map((u) => ({
      ...u,
      passInfo: getDriverPassInfo(u),
    }));

    const activeDriversCount = users.filter((u) => u.passInfo.isActive).length;
    const pendingPopiaCount = popiaRequests.filter((r) => r.status === 'pending').length;

    return NextResponse.json({
      authenticated: true,
      stats: {
        totalCollectedZar,
        activeDriversCount,
        pendingEftCount: pendingPayments.length,
        totalDriversCount: users.filter((u) => u.isDriver).length,
        pendingPopiaCount,
      },
      pendingPayments,
      allPayments,
      users,
      popiaRequests,
    });
  } catch (err) {
    console.error('GET /api/admin/overview failed:', err);
    return NextResponse.json({ error: 'Failed to load admin overview' }, { status: 500 });
  }
}
