import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Ohio CCTV (ODOT OHGO)
 * Source: the map-marker endpoint behind ohgo.com — NO API KEY NEEDED.
 * (ODOT's documented public API at publicapi.ohgo.com wants a key; the map's
 * own endpoint does not, and returns the same cameras.)
 *
 * About 1,150 camera sites statewide, snapshots ODOT refreshes every few
 * seconds. A site can carry several views; the first is the one OHGO's map
 * opens on, and the one taken, so a site is one dot rather than a stack.
 */

const OH_BOUNDS = { minLat: 38.3, maxLat: 42.4, minLng: -84.9, maxLng: -80.4 };
const POINT_DATA = {
  lowLongitude: -85.0,
  highLongitude: -80.3,
  lowLatitude: 38.2,
  highLatitude: 42.5,
  routeDirection: '',
  routeName: '',
};
export const OHGO_URL = `https://api.ohgo.com/roadmarkers/TrafficSpeedAndAlertMarkers?pointData=${encodeURIComponent(JSON.stringify(POINT_DATA))}`;

export interface OhgoMarker {
  Id?: string | number | null;
  Description?: string | null;
  Latitude?: number | string | null;
  Longitude?: number | string | null;
  Cameras?: Array<{ Direction?: string | null; LargeURL?: string | null; SmallURL?: string | null }> | null;
}

export function mapOhgo(m: OhgoMarker): CctvCamera | null {
  const view = m?.Cameras?.[0];
  const still = (view?.LargeURL || view?.SmallURL || '').trim();
  if (!still || !/^https:\/\//i.test(still)) return null;
  const lat = Number(m.Latitude);
  const lng = Number(m.Longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < OH_BOUNDS.minLat || lat > OH_BOUNDS.maxLat || lng < OH_BOUNDS.minLng || lng > OH_BOUNDS.maxLng) return null;
  const id = String(m.Id ?? '').trim() || still.match(/\/([^/?]+?)(?:\.[a-z]{3,4})?(?:\?|$)/i)?.[1] || '';
  if (!id) return null;
  return {
    id: `ohgo-${id}`,
    lat,
    lng,
    name: m.Description?.trim() || `ODOT Camera ${id}`,
    city: 'Ohio',
    country: 'US',
    feed_url: still,
    source: 'ODOT OHGO',
  };
}

export async function fetchOhioCameras(): Promise<CctvCamera[]> {
  const res = await stealthFetch(OHGO_URL, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/json', Referer: 'https://www.ohgo.com/' },
  });
  if (!res.ok) throw new Error(`OHGO HTTP ${res.status}`);
  const data = await res.json();
  const markers: OhgoMarker[] = Array.isArray(data?.CameraMarkers) ? data.CameraMarkers : [];
  if (!markers.length) throw new Error('OHGO returned no camera markers');
  const seen = new Map<string, CctvCamera>();
  for (const m of markers) {
    const cam = mapOhgo(m);
    if (cam) seen.set(cam.id, cam);
  }
  console.log(`[OSIRIS] OHGO cameras: ${seen.size} of ${markers.length}`);
  return [...seen.values()];
}
