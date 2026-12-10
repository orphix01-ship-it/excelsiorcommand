import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — California CCTV (Caltrans CWWP2)
 * Source: https://cwwp2.dot.ca.gov — Caltrans' Commercial Wholesale Web Portal,
 * one status file per district, published for third-party use — NO API KEY.
 *
 * About 3,600 cameras across the twelve districts, roughly two in three with a
 * live HLS playlist on wzmedia.dot.ca.gov (`imageData.streamingVideoURL`) and
 * the rest with a still the district refreshes every few minutes.
 *
 * This replaces a read of the CHhighway/CCTV ArcGIS layer, which has the same
 * fields but answers at most 2,000 features a query — so it was silently
 * dropping a third of the state — and was only ever read for the still. That
 * layer stays as the fallback, paged, for the case where the portal is down.
 */

const CA_BOUNDS = { minLat: 32.4, maxLat: 42.1, minLng: -124.6, maxLng: -114.0 };
const DISTRICTS = Array.from({ length: 12 }, (_, i) => i + 1);

export function districtUrl(d: number): string {
  return `https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${String(d).padStart(2, '0')}.json`;
}

/** One `cctv` record from a CWWP2 district status file. */
export interface Cwwp2Cctv {
  index?: string | number | null;
  inService?: string | null;
  location?: {
    district?: string | number | null;
    locationName?: string | null;
    nearbyPlace?: string | null;
    county?: string | null;
    latitude?: string | number | null;
    longitude?: string | number | null;
  } | null;
  imageData?: {
    streamingVideoURL?: string | null;
    static?: { currentImageURL?: string | null } | null;
  } | null;
}

/** An HTTPS HLS playlist, or nothing. "Not Reported" is the portal's blank. */
export function caltransStream(url?: string | null): string | undefined {
  const u = url?.trim();
  return u && /^https:\/\//i.test(u) && /\.m3u8(\?|$)/i.test(u) ? u : undefined;
}

function httpsUrl(url?: string | null): string | undefined {
  const u = url?.trim();
  return u && /^https:\/\//i.test(u) ? u : undefined;
}

function inState(lat: number, lng: number): boolean {
  return lat >= CA_BOUNDS.minLat && lat <= CA_BOUNDS.maxLat && lng >= CA_BOUNDS.minLng && lng <= CA_BOUNDS.maxLng;
}

/** Map one CWWP2 record to a camera, or null when it cannot be shown. */
export function mapCwwp2(c: Cwwp2Cctv, district: number): CctvCamera | null {
  if (!c || c.inService === 'false') return null;
  const index = String(c.index ?? '').trim();
  if (!index) return null;

  const lat = Number(c.location?.latitude);
  const lng = Number(c.location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inState(lat, lng)) return null;

  const stream = caltransStream(c.imageData?.streamingVideoURL);
  const still = httpsUrl(c.imageData?.static?.currentImageURL);
  if (!stream && !still) return null;

  const place = c.location?.nearbyPlace?.trim();
  const county = c.location?.county?.trim();
  return {
    id: `cal-d${district}-${index}`,
    lat,
    lng,
    name: c.location?.locationName?.trim() || `Caltrans D${district} Camera ${index}`,
    city: place && place !== 'Not Reported' ? place : county && county !== 'Not Reported' ? `${county} County` : 'California',
    country: 'US',
    ...(still ? { feed_url: still } : {}),
    ...(stream ? { stream_url: stream, stream_type: 'hls' as const } : {}),
    source: 'Caltrans',
  };
}

async function loadDistrict(d: number): Promise<CctvCamera[]> {
  const res = await stealthFetch(districtUrl(d), { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Caltrans D${d} HTTP ${res.status}`);
  const json = await res.json();
  const rows: Array<{ cctv?: Cwwp2Cctv }> = Array.isArray(json?.data) ? json.data : [];
  const cams: CctvCamera[] = [];
  for (const row of rows) {
    const cam = row?.cctv ? mapCwwp2(row.cctv, d) : null;
    if (cam) cams.push(cam);
  }
  return cams;
}

/* ── Fallback: the ArcGIS layer, paged past its 2,000-feature cap ── */

const ARCGIS = 'https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/CCTV/FeatureServer/0/query';
const ARCGIS_PAGE = 2000;

interface ArcgisAttrs {
  OBJECTID?: number;
  locationName?: string | null;
  nearbyPlace?: string | null;
  county?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  currentImageURL?: string | null;
  streamingVideoURL?: string | null;
  inService?: string | null;
}

export function mapArcgis(p: ArcgisAttrs): CctvCamera | null {
  if (!p || typeof p.OBJECTID !== 'number' || p.inService === 'false') return null;
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inState(lat, lng)) return null;
  const stream = caltransStream(p.streamingVideoURL);
  const still = httpsUrl(p.currentImageURL);
  if (!stream && !still) return null;
  return {
    id: `cal-${p.OBJECTID}`,
    lat,
    lng,
    name: p.locationName?.trim() || 'Caltrans',
    city: p.nearbyPlace?.trim() || p.county?.trim() || 'California',
    country: 'US',
    ...(still ? { feed_url: still } : {}),
    ...(stream ? { stream_url: stream, stream_type: 'hls' as const } : {}),
    source: 'Caltrans',
  };
}

async function loadArcgis(): Promise<CctvCamera[]> {
  const cams: CctvCamera[] = [];
  for (let offset = 0; offset < ARCGIS_PAGE * 5; offset += ARCGIS_PAGE) {
    const url = `${ARCGIS}?where=1%3D1&outFields=*&returnGeometry=false&orderByFields=OBJECTID&resultOffset=${offset}&resultRecordCount=${ARCGIS_PAGE}&f=json`;
    const res = await stealthFetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Caltrans ArcGIS HTTP ${res.status}`);
    const data = await res.json();
    const feats: Array<{ attributes?: ArcgisAttrs }> = Array.isArray(data?.features) ? data.features : [];
    for (const f of feats) {
      const cam = f?.attributes ? mapArcgis(f.attributes) : null;
      if (cam) cams.push(cam);
    }
    if (!data?.exceededTransferLimit || feats.length === 0) break;
  }
  return cams;
}

/**
 * Three districts at a time, not twelve. The route already fetches several
 * regions at once, and a region that opens a dozen connections by itself is
 * the burst that made other upstreams start refusing (see route.test.ts).
 */
const DISTRICT_CONCURRENCY = 3;

async function loadAllDistricts(): Promise<PromiseSettledResult<CctvCamera[]>[]> {
  const results: PromiseSettledResult<CctvCamera[]>[] = [];
  for (let i = 0; i < DISTRICTS.length; i += DISTRICT_CONCURRENCY) {
    results.push(...await Promise.allSettled(DISTRICTS.slice(i, i + DISTRICT_CONCURRENCY).map(loadDistrict)));
  }
  return results;
}

export async function fetchCaltransCameras(): Promise<CctvCamera[]> {
  const results = await loadAllDistricts();
  const cams = results.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? DISTRICTS[i] : null))
    .filter((d): d is number => d !== null);

  /* Districts are independent files, so one that does not answer costs only
     its own cameras; the rest are served and the gap is logged by number.
     The index is refetched within the half hour, which fills it back in. */
  if (cams.length && failed.length) {
    console.warn(`[OSIRIS] Caltrans: districts ${failed.join(', ')} did not answer`);
  }
  if (cams.length) {
    const video = cams.filter(c => c.stream_type === 'hls').length;
    console.log(`[OSIRIS] Caltrans cameras: ${cams.length} (${video} live video) from ${DISTRICTS.length - failed.length}/12 districts`);
    return cams;
  }

  const fallback = await loadArcgis();
  console.warn(`[OSIRIS] Caltrans portal unreachable; ${fallback.length} cameras from the ArcGIS layer`);
  return fallback;
}
