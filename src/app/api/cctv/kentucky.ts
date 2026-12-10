import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Kentucky CCTV (KYTC GoKY)
 * Source: KYTC's public `trafficCamerasCur_Prd` feature layer, the one the
 * GoKY map reads — NO API KEY NEEDED.
 *
 * About 250 cameras online at a time, each a snapshot KYTC refreshes. The layer
 * also lists neighboring states' cameras near the border with a null status;
 * only rows KYTC itself marks `Online` are taken.
 */

export const KYTC_URL = 'https://services2.arcgis.com/CcI36Pduqd0OR4W9/arcgis/rest/services/trafficCamerasCur_Prd/FeatureServer/0/query'
  + '?where=1%3D1&outFields=*&returnGeometry=false&f=json';
const KY_BOUNDS = { minLat: 36.4, maxLat: 39.2, minLng: -89.6, maxLng: -81.9 };

export interface KytcAttrs {
  OBJECTID?: number | null;
  id?: string | number | null;
  name?: string | null;
  description?: string | null;
  county?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  snapshot?: string | null;
  status?: string | null;
}

export function mapKytc(a: KytcAttrs): CctvCamera | null {
  if (!a || a.status !== 'Online') return null;
  const still = a.snapshot?.trim();
  if (!still || !/^https:\/\//i.test(still)) return null;
  const lat = Number(a.latitude);
  const lng = Number(a.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < KY_BOUNDS.minLat || lat > KY_BOUNDS.maxLat || lng < KY_BOUNDS.minLng || lng > KY_BOUNDS.maxLng) return null;
  const id = String(a.id ?? a.name ?? a.OBJECTID ?? '').trim();
  if (!id) return null;
  const county = a.county?.trim();
  return {
    id: `kytc-${id}`,
    lat,
    lng,
    name: a.description?.trim() || `KYTC Camera ${id}`,
    city: county ? `${county} County` : 'Kentucky',
    country: 'US',
    feed_url: still,
    source: 'KYTC GoKY',
  };
}

export async function fetchKentuckyCameras(): Promise<CctvCamera[]> {
  const res = await stealthFetch(KYTC_URL, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`KYTC HTTP ${res.status}`);
  const data = await res.json();
  const feats: Array<{ attributes?: KytcAttrs }> = Array.isArray(data?.features) ? data.features : [];
  if (!feats.length) throw new Error('KYTC returned no features');
  const seen = new Map<string, CctvCamera>();
  for (const f of feats) {
    const cam = f?.attributes ? mapKytc(f.attributes) : null;
    if (cam) seen.set(cam.id, cam);
  }
  console.log(`[OSIRIS] KYTC cameras: ${seen.size} of ${feats.length}`);
  return [...seen.values()];
}
