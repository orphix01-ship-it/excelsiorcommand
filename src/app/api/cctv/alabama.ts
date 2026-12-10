import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Alabama CCTV (ALDOT ALGO Traffic)
 * Source: https://api.algotraffic.com/v4.0/Cameras — the API behind
 * algotraffic.com, built for ALDOT and ALEA by the University of Alabama's
 * Center for Advanced Public Safety — NO API KEY NEEDED.
 *
 * About 630 cameras in Birmingham, Huntsville, Mobile, Montgomery, Tuscaloosa
 * and along the interstates. Every camera has a snapshot; where the record also
 * carries an HTTPS HLS playlist (`playbackUrls.hls`) the camera plays live.
 */

export const ALGO_URL = 'https://api.algotraffic.com/v4.0/Cameras';
const AL_BOUNDS = { minLat: 30.1, maxLat: 35.1, minLng: -88.6, maxLng: -84.8 };

export interface AlgoCamera {
  id?: number | string | null;
  location?: {
    displayRouteDesignator?: string | null;
    displayCrossStreet?: string | null;
    city?: string | null;
    county?: string | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
  } | null;
  snapshotImageUrl?: string | null;
  playbackUrls?: { hls?: string | null } | null;
}

function https(u?: string | null): string | undefined {
  const v = u?.trim();
  return v && /^https:\/\//i.test(v) ? v : undefined;
}

export function mapAlgo(c: AlgoCamera): CctvCamera | null {
  const id = String(c?.id ?? '').trim();
  if (!id) return null;
  const lat = Number(c.location?.latitude);
  const lng = Number(c.location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < AL_BOUNDS.minLat || lat > AL_BOUNDS.maxLat || lng < AL_BOUNDS.minLng || lng > AL_BOUNDS.maxLng) return null;

  const still = https(c.snapshotImageUrl);
  const hls = https(c.playbackUrls?.hls);
  const stream = hls && /\.m3u8(\?|$)/i.test(hls) ? hls : undefined;
  if (!still && !stream) return null;

  const route = c.location?.displayRouteDesignator?.trim();
  const cross = c.location?.displayCrossStreet?.trim();
  const city = c.location?.city?.trim();
  const county = c.location?.county?.trim();
  return {
    id: `aldot-${id}`,
    lat,
    lng,
    name: [route, cross].filter(Boolean).join(' at ') || `ALDOT Camera ${id}`,
    city: city || (county ? `${county} County` : 'Alabama'),
    country: 'US',
    ...(still ? { feed_url: still } : {}),
    ...(stream ? { stream_url: stream, stream_type: 'hls' as const } : {}),
    source: 'ALDOT ALGO Traffic',
  };
}

export async function fetchAlabamaCameras(): Promise<CctvCamera[]> {
  const res = await stealthFetch(ALGO_URL, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ALGO HTTP ${res.status}`);
  const list: AlgoCamera[] = await res.json();
  if (!Array.isArray(list) || !list.length) throw new Error('ALGO returned no cameras');
  const seen = new Map<string, CctvCamera>();
  for (const c of list) {
    const cam = mapAlgo(c);
    if (cam) seen.set(cam.id, cam);
  }
  const video = [...seen.values()].filter(c => c.stream_type === 'hls').length;
  console.log(`[OSIRIS] ALDOT cameras: ${seen.size} (${video} live video) of ${list.length}`);
  return [...seen.values()];
}
