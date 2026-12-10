/**
 * EXCELSIOR · the night side of the Earth, as map polygons.
 *
 * The old shading was one ring: the terminator from -180° to 180°, then
 * straight to the pole and back. That ring spans the whole world and touches
 * latitude ±90, which Web Mercator cannot draw and the globe projection
 * tessellates badly — on the globe it came out as triangular wedges of shade
 * over daylit land, with a disc of shade at the pole. On a light map those
 * wedges were large grey patches over the map.
 *
 * Here the night side is cut into 30° strips, every edge densified, latitude
 * held short of the pole: small, well-formed polygons that render the same in
 * both projections (Mercator simply clips what lies past its limit). Shared strip edges meet exactly; the layer draws without
 * antialiasing so they leave no seam.
 */

export type LngLat = [number, number];

const CAP = 89.5;         // short of the pole itself, which neither projection can draw a polygon edge through
const STEP = 2;           // degrees between terminator points
const STRIP = 30;         // degrees of longitude per polygon
const EDGE_STEP = 5;      // degrees between points up a strip's side

/** Solar declination and the longitude where the sun is overhead, in degrees. */
export function sunPosition(at: Date): { declination: number; subsolarLng: number } {
  const start = Date.UTC(at.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((at.getTime() - start) / 86_400_000);
  const declination = -23.44 * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10));
  const utcHours = at.getUTCHours() + at.getUTCMinutes() / 60 + at.getUTCSeconds() / 3600;
  let subsolarLng = (12 - utcHours) * 15;
  if (subsolarLng < -180) subsolarLng += 360;
  if (subsolarLng > 180) subsolarLng -= 360;
  return { declination, subsolarLng };
}

/** Latitude of the terminator at a longitude, clamped inside ±CAP. */
function terminatorLat(lng: number, declination: number, subsolarLng: number): number {
  // Near an equinox tan(δ) → 0 and the terminator stands vertical; keep it finite.
  const d = Math.abs(declination) < 0.1 ? (declination < 0 ? -0.1 : 0.1) : declination;
  const lat = Math.atan(-Math.cos(((lng - subsolarLng) * Math.PI) / 180) / Math.tan((d * Math.PI) / 180)) * (180 / Math.PI);
  return Math.max(-CAP, Math.min(CAP, lat));
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  const dir = to >= from ? 1 : -1;
  for (let v = from; dir > 0 ? v < to : v > to; v += dir * step) out.push(v);
  out.push(to);
  return out;
}

/** The night side at a moment, as closed polygon rings (one per strip). */
export function nightRings(at: Date): LngLat[][] {
  const { declination, subsolarLng } = sunPosition(at);
  // North of the terminator is night when the sun is south of the equator.
  const cap = declination >= 0 ? -CAP : CAP;
  const rings: LngLat[][] = [];

  for (let west = -180; west < 180; west += STRIP) {
    const east = Math.min(west + STRIP, 180);
    const ring: LngLat[] = [];
    for (const lng of range(west, east, STEP)) ring.push([lng, terminatorLat(lng, declination, subsolarLng)]);
    const eastLat = ring[ring.length - 1][1];
    for (const lat of range(eastLat, cap, EDGE_STEP).slice(1)) ring.push([east, lat]);
    for (const lng of range(east, west, STEP).slice(1)) ring.push([lng, cap]);
    const westLat = ring[0][1];
    for (const lat of range(cap, westLat, EDGE_STEP).slice(1)) ring.push([west, lat]);
    // range() ends exactly on westLat, so the ring is already closed onto its first point.
    rings.push(ring);
  }
  return rings;
}

/** The night side as a GeoJSON MultiPolygon feature collection. */
export function nightFeatureCollection(at: Date) {
  return {
    type: 'FeatureCollection' as const,
    features: [{
      type: 'Feature' as const,
      geometry: { type: 'MultiPolygon' as const, coordinates: nightRings(at).map(r => [r]) },
      properties: {},
    }],
  };
}

/** Is a point on the night side at a moment? (For tests and for anything that needs a yes or no.) */
export function isNight(lng: number, lat: number, at: Date): boolean {
  const { declination, subsolarLng } = sunPosition(at);
  const r = Math.PI / 180;
  const cosZenith = Math.sin(lat * r) * Math.sin(declination * r)
    + Math.cos(lat * r) * Math.cos(declination * r) * Math.cos((lng - subsolarLng) * r);
  return cosZenith < 0;
}
