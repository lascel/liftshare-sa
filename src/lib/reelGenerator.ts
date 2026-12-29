import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { formatPublicDriverName } from './privacy';
import { formatTripDate } from './towns';
import type { TripWithDriver } from './types';

const execFileAsync = promisify(execFile);

const W = 1080;
const H = 1920;

let activeRenderQueue: Promise<unknown> = Promise.resolve();

export function getReelsDirectory(): string {
  const configured = process.env.REELS_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), 'data', 'reels');
}

export function sanitizeReelSlug(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleaned) return '';
  return cleaned.endsWith('.mp4') ? cleaned : `${cleaned}.mp4`;
}

export interface StoredReelFile {
  slug: string;
  sizeBytes: number;
  updatedAt: string;
}

export async function listStoredReels(): Promise<StoredReelFile[]> {
  const dir = getReelsDirectory();
  await fs.mkdir(dir, { recursive: true });
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: StoredReelFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^[a-zA-Z0-9_-]+\.mp4$/i.test(entry.name)) continue;
    const st = await fs.stat(path.join(dir, entry.name));
    files.push({
      slug: entry.name,
      sizeBytes: st.size,
      updatedAt: st.mtime.toISOString(),
    });
  }
  return files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function xmlEsc(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildAmbientWavBuffer(durationSec: number): Buffer {
  const sampleRate = 48000;
  const numChannels = 2;
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataBytes = numSamples * numChannels * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * 2, 28);
  buf.writeUInt16LE(numChannels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  const chords = [
    [261.63, 329.63, 392.0],
    [196.0, 293.66, 392.0],
    [220.0, 261.63, 329.63],
    [174.61, 261.63, 349.23],
  ];
  const chordDur = durationSec / chords.length;
  const fadeSamples = Math.min(Math.floor(0.5 * sampleRate), Math.floor(numSamples / 4));

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / chordDur));
    const localT = t - chordIdx * chordDur;
    const env =
      Math.min(1, localT / 0.25) * Math.min(1, Math.max(0, chordDur - localT) / 0.3);
    const freqs = chords[chordIdx];
    const sig =
      (Math.sin(2 * Math.PI * freqs[0] * t) +
        Math.sin(2 * Math.PI * freqs[1] * t) +
        Math.sin(2 * Math.PI * freqs[2] * t)) /
      3;
    const pulse = 0.72 + 0.28 * Math.sin(2 * Math.PI * (110 / 60) * t);
    let fade = 1;
    if (i < fadeSamples) fade = i / fadeSamples;
    else if (i > numSamples - fadeSamples) fade = (numSamples - i) / fadeSamples;
    const sample = Math.max(-1, Math.min(1, 0.14 * env * pulse * fade * sig));
    const pcm = Math.round(sample * 32767);
    const offset = 44 + i * 4;
    buf.writeInt16LE(pcm, offset);
    buf.writeInt16LE(pcm, offset + 2);
  }
  return buf;
}

function buildTripSlideSvg(input: {
  progressRatio: number;
  tag: string;
  badge: string;
  headline: string;
  subline: string;
  cardTitle: string;
  cardLines: string[];
  highlightRow?: string;
  footerNote: string;
}): string {
  const progW = Math.max(32, Math.round((W - 120) * input.progressRatio));
  const lineEls = input.cardLines
    .slice(0, 5)
    .map(
      (line, idx) =>
        `<text x="150" y="${790 + idx * 82}" font-family="DejaVu Sans, Arial, sans-serif" font-size="38" font-weight="600" fill="#18181B">${xmlEsc(line)}</text>`
    )
    .join('\n');

  const highlightBlock = input.highlightRow
    ? `<rect x="135" y="1220" width="810" height="96" rx="22" fill="#0F5132"/>
       <text x="540" y="1282" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="36" font-weight="700" fill="#FCD34D">${xmlEsc(input.highlightRow)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#072819"/>
      <stop offset="50%" stop-color="#0F5132"/>
      <stop offset="100%" stop-color="#062215"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="48%" r="45%">
      <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <rect x="60" y="74" width="${W - 120}" height="10" rx="5" fill="#0E5C39"/>
  <rect x="60" y="74" width="${progW}" height="10" rx="5" fill="#FCD34D"/>

  <text x="64" y="148" font-family="DejaVu Sans, Arial, sans-serif" font-size="44" font-weight="700" fill="#FFFFFF">LiftShare <tspan fill="#FCD34D">SA</tspan></text>
  <rect x="690" y="106" width="326" height="52" rx="16" fill="#0A3B24" stroke="#FCD34D" stroke-width="2.5"/>
  <text x="853" y="141" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="25" font-weight="700" fill="#FCD34D">${xmlEsc(input.tag)}</text>

  <rect x="270" y="210" width="540" height="58" rx="29" fill="#F59E0B"/>
  <text x="540" y="249" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="700" fill="#18181B">${xmlEsc(input.badge)}</text>

  <text x="540" y="346" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="56" font-weight="700" fill="#FFFFFF">${xmlEsc(input.headline)}</text>
  <text x="540" y="410" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" font-weight="400" fill="#D1FAE5">${xmlEsc(input.subline)}</text>

  <rect x="92" y="490" width="896" height="900" rx="44" fill="#F8F7F4" stroke="#FCD34D" stroke-width="6"/>
  <rect x="92" y="490" width="896" height="128" rx="44" fill="#146C43"/>
  <rect x="92" y="568" width="896" height="50" fill="#146C43"/>
  <text x="540" y="572" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="42" font-weight="700" fill="#FFFFFF">${xmlEsc(input.cardTitle)}</text>

  ${lineEls}
  ${highlightBlock}

  <rect x="86" y="1480" width="880" height="118" rx="24" fill="#0A1811" stroke="#146C43" stroke-width="2.5"/>
  <text x="526" y="1552" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="33" font-weight="700" fill="#FFFFFF">${xmlEsc(input.footerNote)}</text>
</svg>`;
}

/**
 * Generates a POPIA-safe 9:16 (1080x1920) MP4 Reel for a trip inside data/reels/.
 * Uses lightweight rsvg-convert + single-threaded ffmpeg so it stays safe on small VPS hosts.
 */
export async function ensureTripReelVideo(
  trip: TripWithDriver
): Promise<{ ok: boolean; slug?: string; filePath?: string; videoBuffer?: Buffer; error?: string }> {
  const run = activeRenderQueue.then(async () => {
    const dir = getReelsDirectory();
    await fs.mkdir(dir, { recursive: true });
    const slug = `trip-${trip.id.replace(/[^a-zA-Z0-9_-]/g, '')}.mp4`;
    const targetPath = path.join(dir, slug);

    try {
      const existing = await fs.readFile(targetPath);
      if (existing.byteLength > 10_000) {
        return { ok: true, slug, filePath: targetPath, videoBuffer: existing };
      }
    } catch {
      // File not generated yet
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'liftshare-reel-'));
    try {
      const firstName = formatPublicDriverName(trip.driver.name);
      const dateLabel = formatTripDate(trip.tripDate);
      const priceHeadline =
        trip.pricingMode === 'fixed' && trip.priceOneWay
          ? `R${trip.priceOneWay} One-Way Fuel Share`
          : 'Negotiable Fuel Share';
      const returnLine =
        trip.isReturn && trip.returnTime
          ? `Return leg: ${trip.returnTime}${trip.priceReturn ? ` (R${trip.priceReturn} return)` : ''}`
          : 'One-way inter-town lift';
      const carLine = [trip.driver.vehicleColor, trip.driver.vehicleMake, trip.driver.vehicleModel]
        .filter(Boolean)
        .join(' ') || 'Private vehicle';

      const slides = [
        buildTripSlideSvg({
          progressRatio: 0.25,
          tag: 'NEW LIVE LIFT',
          badge: `${dateLabel.toUpperCase()} • ${trip.departureTime}`,
          headline: `${trip.origin} → ${trip.destination}`,
          subline: priceHeadline,
          cardTitle: `${trip.origin} to ${trip.destination}`,
          cardLines: [
            `Date: ${dateLabel} (${trip.tripDate})`,
            `Depart: ${trip.departureTime}`,
            returnLine,
            `Seats: ${trip.seatsAvailable} of ${trip.totalSeats} open`,
            `Fuel Share: ${priceHeadline}`,
          ],
          highlightRow: 'Request a Seat Free In-App',
          footerNote: 'Search "LiftShare SA" or check link in comments',
        }),
        buildTripSlideSvg({
          progressRatio: 0.5,
          tag: 'DRIVER & CAR',
          badge: `${trip.seatsAvailable} SEATS AVAILABLE`,
          headline: `${trip.origin} → ${trip.destination}`,
          subline: `Listed by ${firstName}`,
          cardTitle: 'Trip & Vehicle Details',
          cardLines: [
            `Driver: ${firstName} (Community Member)`,
            `Vehicle: ${carLine}`,
            `Pickup Area: ${trip.origin} area`,
            `Seats Left: ${trip.seatsAvailable} open`,
            'Keep 100% fuel split — no booking fees',
          ],
          highlightRow: 'Vet Driver & Vehicle Independently',
          footerNote: 'Private in-app chat — no public cell numbers',
        }),
        buildTripSlideSvg({
          progressRatio: 0.75,
          tag: 'PRIVACY FIRST',
          badge: 'NO COMMENT SPAM',
          headline: 'Your Number Stays Private',
          subline: 'No dropping cell numbers in Facebook comments',
          cardTitle: 'Built-In Safety & Privacy',
          cardLines: [
            '1. Mobile numbers stay hidden publicly',
            '2. Number plate stays hidden until confirmed',
            '3. Exact pickup unlocks after confirmation',
            '4. Sign in with Google in 1 tap',
            '5. Passengers register free (split fuel in chat)',
          ],
          highlightRow: 'Safe Route Matching Across SA',
          footerNote: 'Connect directly at www.liftshare-sa.co.za',
        }),
        buildTripSlideSvg({
          progressRatio: 1.0,
          tag: 'BOOK OR POST',
          badge: 'JOIN FREE TODAY',
          headline: 'www.liftshare-sa.co.za',
          subline: '1-Tap Google Sign-In • No App Store Needed',
          cardTitle: `${trip.origin} → ${trip.destination}`,
          cardLines: [
            `Date: ${dateLabel} at ${trip.departureTime}`,
            `${priceHeadline} • ${trip.seatsAvailable} seat(s)`,
            'Drivers: 30-Day Free Trial (Unlimited)',
            'Passengers: Register free & request seats',
            'Tap link in comments / bio to view trip',
          ],
          highlightRow: 'www.liftshare-sa.co.za',
          footerNote: 'Share this lift with anyone travelling this route!',
        }),
      ];

      const pngPaths: string[] = [];
      for (let i = 0; i < slides.length; i++) {
        const svgPath = path.join(tmpDir, `slide_${i}.svg`);
        const pngPath = path.join(tmpDir, `slide_${i}.png`);
        await fs.writeFile(svgPath, slides[i], 'utf8');
        await execFileAsync('rsvg-convert', ['-w', String(W), '-h', String(H), svgPath, '-o', pngPath], {
          timeout: 15_000,
        });
        pngPaths.push(pngPath);
      }

      const wavPath = path.join(tmpDir, 'bed.wav');
      await fs.writeFile(wavPath, buildAmbientWavBuffer(13.2));

      const tmpMp4 = path.join(tmpDir, 'out.mp4');
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-threads',
          '1',
          '-loop',
          '1',
          '-t',
          '3.5',
          '-i',
          pngPaths[0],
          '-loop',
          '1',
          '-t',
          '3.5',
          '-i',
          pngPaths[1],
          '-loop',
          '1',
          '-t',
          '3.5',
          '-i',
          pngPaths[2],
          '-loop',
          '1',
          '-t',
          '3.5',
          '-i',
          pngPaths[3],
          '-i',
          wavPath,
          '-filter_complex',
          '[0:v][1:v]xfade=transition=fade:duration=0.35:offset=3.15[v1];[v1][2:v]xfade=transition=fade:duration=0.35:offset=6.30[v2];[v2][3:v]xfade=transition=fade:duration=0.35:offset=9.45,format=yuv420p[v]',
          '-map',
          '[v]',
          '-map',
          '4:a',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level:v',
          '4.1',
          '-pix_fmt',
          'yuv420p',
          '-r',
          '30',
          '-g',
          '60',
          '-sc_threshold',
          '0',
          '-preset',
          'veryfast',
          '-crf',
          '21',
          '-c:a',
          'aac',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          '-shortest',
          tmpMp4,
        ],
        { timeout: 60_000 }
      );

      const videoBuffer = await fs.readFile(tmpMp4);
      const tmpTarget = path.join(dir, `.tmp-${slug}`);
      await fs.writeFile(tmpTarget, videoBuffer);
      await fs.rename(tmpTarget, targetPath);

      return { ok: true, slug, filePath: targetPath, videoBuffer };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to render trip Reel MP4',
      };
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  activeRenderQueue = run.catch(() => undefined);
  return run;
}
