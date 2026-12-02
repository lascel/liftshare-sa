import { NextResponse } from 'next/server';
import { checkDbHealth } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await checkDbHealth();
    return NextResponse.json({
      status: 'ok',
      service: 'liftshare-sa',
      db: 'postgresql',
    });
  } catch (err) {
    console.error('Healthcheck failed:', err);
    return NextResponse.json(
      { status: 'error', service: 'liftshare-sa', db: 'disconnected' },
      { status: 500 }
    );
  }
}
