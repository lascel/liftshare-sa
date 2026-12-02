export interface LatLng {
  lat: number;
  lng: number;
}

export interface PickupLandmark {
  name: string;
  town: string;
  lat: number;
  lng: number;
}

export const TOWN_COORDS: Record<string, LatLng> = {
  Montagu: { lat: -33.7867, lng: 20.1211 },
  Robertson: { lat: -33.8034, lng: 19.8853 },
  Ashton: { lat: -33.8317, lng: 20.0566 },
  Bonnievale: { lat: -33.9277, lng: 20.0976 },
  McGregor: { lat: -33.9647, lng: 19.8245 },
  Worcester: { lat: -33.6465, lng: 19.4485 },
  Swellendam: { lat: -34.0226, lng: 20.4417 },
  Paarl: { lat: -33.7342, lng: 18.9621 },
  Stellenbosch: { lat: -33.9321, lng: 18.8602 },
  'Cape Town': { lat: -33.9249, lng: 18.4241 },
  Johannesburg: { lat: -26.2041, lng: 28.0473 },
  Pretoria: { lat: -25.7479, lng: 28.2293 },
  Durban: { lat: -29.8587, lng: 31.0218 },
  Gqeberha: { lat: -33.9608, lng: 25.6022 },
  Bloemfontein: { lat: -29.0852, lng: 26.1596 },
  Polokwane: { lat: -23.9045, lng: 29.4689 },
  Mbombela: { lat: -25.4753, lng: 30.9694 },
  Kimberley: { lat: -28.7282, lng: 24.7499 },
  Mahikeng: { lat: -25.8652, lng: 25.6442 },
  'East London': { lat: -33.0153, lng: 27.9116 },
  Pietermaritzburg: { lat: -29.6006, lng: 30.3794 },
  George: { lat: -33.963, lng: 22.4617 },
  Knysna: { lat: -34.0351, lng: 23.0465 },
  'Mossel Bay': { lat: -34.1831, lng: 22.146 },
  Hermanus: { lat: -34.4187, lng: 19.2345 },
  Potchefstroom: { lat: -26.7145, lng: 27.097 },
  Rustenburg: { lat: -25.6544, lng: 27.2558 },
  eMalahleni: { lat: -25.8728, lng: 29.2553 },
  'Richards Bay': { lat: -28.7807, lng: 32.0383 },
  Upington: { lat: -28.4478, lng: 21.2561 },
};

export const PICKUP_LANDMARKS: PickupLandmark[] = [
  { name: 'Montagu Spar parking (Bath St)', town: 'Montagu', lat: -33.7875, lng: 20.1205 },
  { name: 'Montagu Engen Garage', town: 'Montagu', lat: -33.7896, lng: 20.114 },
  { name: 'Montagu Bath St / Ashton Shell', town: 'Montagu', lat: -33.7882, lng: 20.1172 },
  { name: 'Robertson Checkers Centre', town: 'Robertson', lat: -33.8038, lng: 19.8842 },
  { name: 'Robertson Mall entrance', town: 'Robertson', lat: -33.8089, lng: 19.8942 },
  { name: 'Robertson Hospital Gate', town: 'Robertson', lat: -33.7995, lng: 19.8809 },
  { name: 'Ashton Shell / R62 Stop', town: 'Ashton', lat: -33.8321, lng: 20.0562 },
  { name: 'Bonnievale Town Centre', town: 'Bonnievale', lat: -33.9277, lng: 20.0976 },
  { name: 'Worcester Mountain Mill Mall', town: 'Worcester', lat: -33.6288, lng: 19.4622 },
  { name: 'Swellendam Spar / N2 Stop', town: 'Swellendam', lat: -34.0226, lng: 20.4417 },
];

export function getTownCoords(town: string): LatLng | null {
  const target = town.trim().toLowerCase();
  if (!target) return null;
  for (const [name, coords] of Object.entries(TOWN_COORDS)) {
    if (name.toLowerCase() === target) {
      return coords;
    }
  }
  return null;
}

export function getLandmarksForTown(town: string): PickupLandmark[] {
  const target = town.trim().toLowerCase();
  if (!target) return [];
  return PICKUP_LANDMARKS.filter((lm) => lm.town.toLowerCase() === target);
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function findNearestTown(
  lat: number,
  lng: number
): { town: string; distanceKm: number } {
  let bestTown = 'Montagu';
  let bestDist = Infinity;
  for (const [town, coords] of Object.entries(TOWN_COORDS)) {
    const d = haversineKm(lat, lng, coords.lat, coords.lng);
    if (d < bestDist) {
      bestDist = d;
      bestTown = town;
    }
  }
  return { town: bestTown, distanceKm: bestDist };
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km)) return '';
  if (km < 1) {
    return `${Math.max(50, Math.round(km * 1000))} m away`;
  }
  if (km < 10) {
    return `${km.toFixed(1)} km away`;
  }
  return `${Math.round(km)} km away`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildGoogleMapsDirectionsUrl(destLat: number, destLng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${destLat.toFixed(6)},${destLng.toFixed(6)}`;
}
