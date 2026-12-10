import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Maryland CCTV (MDOT SHA CHART)
 * Source: https://chart.maryland.gov/DataFeeds/GetCamerasJson — the camera feed
 * CHART publishes on its Data Feeds page — NO API KEY NEEDED.
 *
 * About 500 cameras across the Baltimore and Washington approaches, I-95, I-70
 * and the Eastern Shore. CHART publishes, per camera, the public page its own
 * player runs on (`publicVideoURL`), not a playlist address, so these come up
 * as video on the operator's page: the map places them and opens CHART's player.
 * A camera CHART reports offline or under maintenance is left out.
 */

export const CHART_URL = 'https://chart.maryland.gov/DataFeeds/GetCamerasJson';
const MD_BOUNDS = { minLat: 37.85, maxLat: 39.8, minLng: -79.55, maxLng: -74.95 };

export interface ChartCamera {
  id?: string | null;
  name?: string | null;
  description?: string | null;
  lat?: number | string | null;
  lon?: number | string | null;
  commMode?: string | null;
  opStatus?: string | null;
  publicVideoURL?: string | null;
  cameraCategories?: string[] | null;
}

/** Only CHART's own HTTPS pages are offered as the place to watch. */
export function chartPage(u?: string | null): string | undefined {
  const v = u?.trim();
  if (!v) return undefined;
  try {
    const url = new URL(v);
    return url.protocol === 'https:' && /(^|\.)maryland\.gov$/i.test(url.hostname) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function mapChart(c: ChartCamera): CctvCamera | null {
  if (!c) return null;
  if (c.commMode && c.commMode !== 'ONLINE') return null;
  const page = chartPage(c.publicVideoURL);
  if (!page) return null;
  const id = String(c.id ?? '').trim();
  if (!id || !/^[\w.-]+$/.test(id)) return null;
  const lat = Number(c.lat);
  const lng = Number(c.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < MD_BOUNDS.minLat || lat > MD_BOUNDS.maxLat || lng < MD_BOUNDS.minLng || lng > MD_BOUNDS.maxLng) return null;

  const region = c.cameraCategories?.find(Boolean)?.trim();
  return {
    id: `chart-${id}`,
    lat,
    lng,
    name: c.description?.trim() || c.name?.trim() || `CHART Camera ${id}`,
    city: region || 'Maryland',
    country: 'US',
    external_url: page,
    source: 'MDOT SHA CHART',
  };
}

export async function fetchMarylandCameras(): Promise<CctvCamera[]> {
  const res = await stealthFetch(CHART_URL, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`CHART HTTP ${res.status}`);
  const json = await res.json();
  const list: ChartCamera[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
  if (!list.length) throw new Error('CHART returned no cameras');
  const seen = new Map<string, CctvCamera>();
  for (const c of list) {
    const cam = mapChart(c);
    if (cam) seen.set(cam.id, cam);
  }
  console.log(`[OSIRIS] CHART cameras: ${seen.size} of ${list.length}`);
  return [...seen.values()];
}
