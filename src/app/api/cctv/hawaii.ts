import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Hawaii CCTV (HDOT GoAkamai)
 * Source: the camera service behind goakamai.org, Hawaii DOT's traveler map
 * — NO API KEY NEEDED.
 *
 * About 330 cameras on Oahu, Maui, Kauai and the Big Island, roughly nine in
 * ten of them live HLS off a Wowza CDN; the rest are stills. Each camera lists
 * its sources in `images[]` — a `stream` and usually a native `image` — with a
 * per-source status, so the map takes the stream when it is OK and falls back
 * to an OK still.
 *
 * The service wants the two `X-Icx-*` headers its own map sends; without them
 * it refuses. It is asked over HTTPS first. Only HTTPS media is handed on,
 * since the map is served over HTTPS and a browser blocks anything else.
 */

const ENDPOINTS = ['https://a.cameraservice.goakamai.org/cameras', 'http://a.cameraservice.goakamai.org/cameras'];
const HI_BOUNDS = { minLat: 18.8, maxLat: 22.4, minLng: -160.6, maxLng: -154.6 };

export interface GoAkamaiCamera {
  id?: string | number | null;
  description?: string | null;
  location?: { coordinates?: { latitude?: number | string | null; longitude?: number | string | null } | null } | null;
  images?: Array<{ type?: string | null; URL?: string | null; status?: string | null; isNative?: boolean | null }> | null;
}

function https(u?: string | null): string | undefined {
  const v = u?.trim();
  return v && /^https:\/\//i.test(v) ? v : undefined;
}

export function mapGoAkamai(c: GoAkamaiCamera): CctvCamera | null {
  const ok = (c?.images ?? []).filter(i => i?.status === 'OK' && https(i.URL));
  const stream = ok.find(i => i.type?.toLowerCase() === 'stream' && /\.m3u8(\?|$)/i.test(i.URL || ''));
  const still = ok.find(i => i.type?.toLowerCase() !== 'stream' && i.isNative) ?? ok.find(i => i.type?.toLowerCase() !== 'stream');
  if (!stream && !still) return null;

  const lat = Number(c.location?.coordinates?.latitude);
  const lng = Number(c.location?.coordinates?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < HI_BOUNDS.minLat || lat > HI_BOUNDS.maxLat || lng < HI_BOUNDS.minLng || lng > HI_BOUNDS.maxLng) return null;

  const streamUrl = stream ? https(stream.URL) : undefined;
  /* Without a service id, the stream's own path is the most stable name the
     camera has (`TL-0001_Ala_Moana_and_Ala_Moana_Makai_Exit.stream`). */
  const id = String(c.id ?? '').trim()
    || (streamUrl ?? https(still?.URL) ?? '').match(/\/([^/]+?)(?:\.stream)?\/playlist\.m3u8|\/([^/?]+?)\.(?:jpe?g|png)/i)?.slice(1).find(Boolean)
    || '';
  if (!id) return null;

  return {
    id: `hdot-${id}`,
    lat,
    lng,
    name: c.description?.trim() || `HDOT Camera ${id}`,
    city: 'Hawaii',
    country: 'US',
    ...(still ? { feed_url: https(still.URL) } : {}),
    ...(streamUrl ? { stream_url: streamUrl, stream_type: 'hls' as const } : {}),
    source: 'HDOT GoAkamai',
  };
}

export async function fetchHawaiiCameras(): Promise<CctvCamera[]> {
  let lastError: unknown;
  for (const url of ENDPOINTS) {
    try {
      const res = await stealthFetch(url, {
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          'X-Icx-Copyright': 'ICxTransportationGroup',
          'X-Icx-Ts': String(Date.now()),
          Origin: 'https://goakamai.org',
          Referer: 'https://goakamai.org/',
        },
      });
      if (!res.ok) throw new Error(`GoAkamai HTTP ${res.status}`);
      const list: GoAkamaiCamera[] = await res.json();
      if (!Array.isArray(list) || !list.length) throw new Error('GoAkamai returned no cameras');
      const seen = new Map<string, CctvCamera>();
      for (const c of list) {
        const cam = mapGoAkamai(c);
        if (cam) seen.set(cam.id, cam);
      }
      const video = [...seen.values()].filter(c => c.stream_type === 'hls').length;
      console.log(`[OSIRIS] HDOT cameras: ${seen.size} (${video} live video) of ${list.length}`);
      return [...seen.values()];
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('GoAkamai unreachable');
}
