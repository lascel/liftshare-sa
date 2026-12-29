import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { getReelsDirectory } from '@/lib/reelGenerator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function resolveSafeReelPath(rawSlug: string): { filePath: string; fileName: string } | null {
  const cleaned = rawSlug.trim();
  if (!/^[a-zA-Z0-9_-]+\.mp4$/i.test(cleaned)) {
    return null;
  }
  const dir = getReelsDirectory();
  const filePath = path.resolve(dir, cleaned);
  if (!filePath.startsWith(path.resolve(dir) + path.sep)) {
    return null;
  }
  return { filePath, fileName: cleaned };
}

function toWebReadable(stream: fs.ReadStream): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on('data', (chunk) => {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        controller.enqueue(new Uint8Array(buf));
      });
      stream.on('end', () => controller.close());
      stream.on('error', (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
}

export async function HEAD(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const resolved = resolveSafeReelPath(slug);
  if (!resolved) {
    return new Response(null, { status: 400 });
  }
  try {
    const stat = await fsp.stat(resolved.filePath);
    if (!stat.isFile()) return new Response(null, { status: 404 });
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(stat.size),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const resolved = resolveSafeReelPath(slug);
  if (!resolved) {
    return new Response('Invalid reel filename', { status: 400 });
  }

  let stat: fs.Stats;
  try {
    stat = await fsp.stat(resolved.filePath);
    if (!stat.isFile()) return new Response('Not found', { status: 404 });
  } catch {
    return new Response('Not found', { status: 404 });
  }

  const total = stat.size;
  const rangeHeader = request.headers.get('range');
  const commonHeaders: Record<string, string> = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
    'Content-Disposition': `inline; filename="${resolved.fileName}"`,
  };

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) {
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}` },
      });
    }

    const stream = fs.createReadStream(resolved.filePath, { start, end });
    return new Response(toWebReadable(stream), {
      status: 206,
      headers: {
        ...commonHeaders,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(end - start + 1),
      },
    });
  }

  const stream = fs.createReadStream(resolved.filePath);
  return new Response(toWebReadable(stream), {
    status: 200,
    headers: {
      ...commonHeaders,
      'Content-Length': String(total),
    },
  });
}
