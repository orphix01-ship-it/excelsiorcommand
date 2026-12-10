import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Delaware CCTV (DelDOT Transportation Management Center)
 * Source: https://tmc.deldot.gov/json/videocamera.json — the feed DelDOT's own
 * traffic map reads — NO API KEY NEEDED.
 *
 * About 375 cameras, every one of them live video. Each record carries the
 * same stream in several protocols (`urls.rtmp`, `rtsp`, `m3u8`, `m3u8s`,
 * `mssmooth`); `m3u8` is plain HTTP on port 1935, which a browser will not
 * load into an HTTPS page, so only the HTTPS playlist is taken. A camera with
 * no HTTPS playlist has nothing the map can show and is left out rather than
 * offered as a tile that can never open.
 */

export const DELDOT_URL = 'https://tmc.deldot.gov/json/videocamera.json';
const DE_BOUNDS = { minLat: 38.4, maxLat: 39.9, minLng: -75.8, maxLng: -75.0 };

export interface DeldotCamera {
  id?: string | number | null;
  title?: string | null;
  lat?: number | string | null;
  lon?: number | string | null;
  county?: string | null;
  enabled?: boolean | null;
  urls?: { m3u8?: string | null; m3u8s?: string | null } | null;
}

/** The HTTPS playlist, preferring the one DelDOT publishes as such. */
export function deldotStream(urls: DeldotCamera['urls']): string | undefined {
  for (const u of [urls?.m3u8s, urls?.m3u8]) {
    const v = u?.trim();
    if (v && /^https:\/\//i.test(v) && /\.m3u8(\?|$)/i.test(v)) return v;
  }
  return undefined;
}

export function mapDeldot(c: DeldotCamera): CctvCamera | null {
  if (!c || c.enabled === false) return null;
  const stream = deldotStream(c.urls);
  if (!stream) return null;
  const lat = Number(c.lat);
  const lng = Number(c.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < DE_BOUNDS.minLat || lat > DE_BOUNDS.maxLat || lng < DE_BOUNDS.minLng || lng > DE_BOUNDS.maxLng) return null;

  const id = String(c.id ?? '').trim() || stream.match(/\/([A-Za-z0-9_-]+)\.stream\//)?.[1] || '';
  if (!id) return null;
  const county = c.county?.trim();
  return {
    id: `deldot-${id}`,
    lat,
    lng,
    name: c.title?.trim() || `DelDOT Camera ${id}`,
    city: county ? `${county} County` : 'Delaware',
    country: 'US',
    stream_url: stream,
    stream_type: 'hls',
    source: 'DelDOT',
  };
}

export async function fetchDelawareCameras(): Promise<CctvCamera[]> {
  const res = await stealthFetch(DELDOT_URL, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`DelDOT HTTP ${res.status}`);
  const json = await res.json();
  const list: DeldotCamera[] = Array.isArray(json?.videoCameras) ? json.videoCameras : [];
  if (!list.length) throw new Error('DelDOT returned no videoCameras');

  const seen = new Map<string, CctvCamera>();
  for (const c of list) {
    const cam = mapDeldot(c);
    if (cam) seen.set(cam.id, cam);
  }
  if (!seen.size) throw new Error(`DelDOT: ${list.length} cameras but none with an HTTPS playlist`);
  console.log(`[OSIRIS] DelDOT cameras: ${seen.size} of ${list.length}`);
  return [...seen.values()];
}
