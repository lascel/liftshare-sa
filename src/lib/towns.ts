import { getTownCoords, haversineKm } from './location';

export const SA_TOWNS = [
  'Johannesburg',
  'Pretoria',
  'Cape Town',
  'Durban',
  'Gqeberha',
  'Bloemfontein',
  'Polokwane',
  'Mbombela',
  'Kimberley',
  'Mahikeng',
  'East London',
  'Pietermaritzburg',
  'George',
  'Knysna',
  'Mossel Bay',
  'Hermanus',
  'Paarl',
  'Stellenbosch',
  'Worcester',
  'Robertson',
  'Montagu',
  'Ashton',
  'Bonnievale',
  'McGregor',
  'Swellendam',
  'Potchefstroom',
  'Rustenburg',
  'eMalahleni',
  'Richards Bay',
  'Upington',
] as const;

export const R62_TOWNS = SA_TOWNS;

export interface CorridorPreset {
  label: string;
  origin: string;
  destination: string;
}

export const QUICK_CORRIDORS: CorridorPreset[] = [
  { label: 'Montagu → Robertson', origin: 'Montagu', destination: 'Robertson' },
  { label: 'Robertson → Montagu', origin: 'Robertson', destination: 'Montagu' },
  { label: 'Montagu → Worcester', origin: 'Montagu', destination: 'Worcester' },
  { label: 'Robertson → Worcester', origin: 'Robertson', destination: 'Worcester' },
];

export interface CorridorGuideline {
  distanceKm: number;
  oneWayMin: number;
  oneWayMax: number;
  returnMin: number;
  returnMax: number;
}

const CORRIDOR_DISTANCES: Record<string, number> = {
  'montagu|robertson': 30,
  'montagu|ashton': 12,
  'ashton|robertson': 18,
  'montagu|bonnievale': 42,
  'robertson|bonnievale': 26,
  'robertson|mcgregor': 21,
  'montagu|mcgregor': 51,
  'montagu|worcester': 76,
  'robertson|worcester': 48,
  'montagu|swellendam': 68,
  'robertson|swellendam': 62,
  'montagu|cape town': 185,
  'robertson|cape town': 158,
  'worcester|cape town': 112,
  'montagu|paarl': 132,
  'robertson|paarl': 104,
  'montagu|stellenbosch': 148,
  'robertson|stellenbosch': 120,
};

export function getCorridorGuideline(
  origin: string,
  destination: string
): CorridorGuideline | null {
  const a = origin.trim().toLowerCase();
  const b = destination.trim().toLowerCase();
  if (!a || !b || a === b) return null;

  const key1 = `${a}|${b}`;
  const key2 = `${b}|${a}`;
  let distanceKm = CORRIDOR_DISTANCES[key1] ?? CORRIDOR_DISTANCES[key2];

  if (!distanceKm) {
    const c1 = getTownCoords(origin);
    const c2 = getTownCoords(destination);
    if (!c1 || !c2) return null;
    distanceKm = Math.max(5, Math.round(haversineKm(c1.lat, c1.lng, c2.lat, c2.lng) * 1.25));
  }

  // Rough AA-aligned fuel cost-sharing estimate (~R1.20–R2.00/km per shared seat)
  const oneWayMin = Math.max(25, Math.round((distanceKm * 1.15) / 5) * 5);
  const oneWayMax = Math.max(oneWayMin + 15, Math.round((distanceKm * 2.0) / 5) * 5);
  const returnMin = Math.round((oneWayMin * 1.8) / 5) * 5;
  const returnMax = Math.round((oneWayMax * 1.75) / 5) * 5;

  return { distanceKm, oneWayMin, oneWayMax, returnMin, returnMax };
}

export function getRelativeIsoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTripDate(isoDate: string): string {
  if (!isoDate) return '';
  const today = getRelativeIsoDate(0);
  const tomorrow = getRelativeIsoDate(1);
  if (isoDate === today) return 'Today';
  if (isoDate === tomorrow) return 'Tomorrow';

  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-ZA', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}
