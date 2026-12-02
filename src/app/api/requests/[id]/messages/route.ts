import { NextResponse } from 'next/server';
import { addChatMessage, buildRequestWithDetails } from '@/lib/db';
import { notifyUserAsync } from '@/lib/push';
import { getOptionalCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseOptionalCoord(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getOptionalCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Please register a profile first on the Profile page.' },
        { status: 401 }
      );
    }
    const reqDetails = await buildRequestWithDetails(id);

    if (!reqDetails) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }
    if (
      reqDetails.passengerId !== currentUser.id &&
      reqDetails.trip.driverId !== currentUser.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const locationLat = parseOptionalCoord(body.locationLat, -90, 90);
    const locationLng = parseOptionalCoord(body.locationLng, -180, 180);
    const hasLocation = locationLat !== null && locationLng !== null;
    const locationLabel =
      hasLocation && typeof body.locationLabel === 'string'
        ? body.locationLabel.trim() || 'Shared GPS Pin'
        : hasLocation
          ? 'Shared GPS Pin'
          : null;

    const rawText = typeof body.body === 'string' ? body.body.trim() : '';
    const text = rawText || (hasLocation ? 'Shared live location pin' : '');
    if (!text) {
      return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });
    }

    const messages = await addChatMessage({
      requestId: id,
      senderId: currentUser.id,
      body: text,
      locationLat,
      locationLng,
      locationLabel,
    });

    const recipientId =
      currentUser.id === reqDetails.passengerId
        ? reqDetails.trip.driverId
        : reqDetails.passengerId;
    notifyUserAsync(recipientId, {
      title: hasLocation
        ? `Live GPS Pin from ${currentUser.name}`
        : `Message from ${currentUser.name}`,
      body: `${reqDetails.trip.origin} → ${reqDetails.trip.destination}: ${text.slice(0, 100)}`,
      url: `/messages/${id}`,
      tag: `chat-${id}`,
    });

    return NextResponse.json({ messages }, { status: 201 });
  } catch (err) {
    console.error('POST /api/requests/[id]/messages failed:', err);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
