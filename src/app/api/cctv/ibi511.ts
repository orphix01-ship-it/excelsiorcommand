import { stealthFetch } from '@/lib/stealthFetch';
import type { CctvCamera } from './types';

/**
 * OSIRIS — helpers for the IBI 511 traveler-information platform.
 *
 * Several state DOTs run the same vendor stack behind different domains, and
 * they all expose cameras the same way: a DataTables endpoint at
 * `/List/GetData/Cameras` that pages 100 rows at a time, with each row's
 * position as WKT. Utah and Nevada read the query builder and WKT parser from
 * here; Florida, Georgia, North Carolina and Arizona read the whole loader.
 *
 * Each of those four publishes the same record shape, so the only thing that
 * differs between them is the domain, the bounding box, and the wording of
 * their `location` column — which `cameraLabel` handles for all of them.
 *
 * Not every deployment is on the same release. Older ones answer the list
 * endpoint only to a POST, and return one row per camera *site* with the
 * site's views as parallel arrays (`groupedIds`, `description1`) and a plain
 * `latitude`/`longitude` instead of WKT. `fetchPage` falls back to the POST and
 * `mapIbi511Rows` reads either shape, so a deployment is one config either way.
 */

/** Build the URL-encoded DataTables `query` parameter for a given page. */
export function buildQuery(start: number, length: number): string {
  const query = {
    columns: [
      { data: null, name: '' },
      { name: 'sortOrder', s: true },
      { name: 'roadway', s: true },
      { data: 3, name: '' },
    ],
    order: [{ column: 1, dir: 'asc' }],
    start,
    length,
    search: { value: '' },
  };
  return encodeURIComponent(JSON.stringify(query));
}

/** Parse a `POINT (lng lat)` WKT string into coordinates. */
export function parseWkt(wkt?: string | null): { lat: number; lng: number } | null {
  if (!wkt) return null;
  const m = wkt.match(/POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i);
  if (!m) return null;
  const lng = parseFloat(m[1]);
  const lat = parseFloat(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

/** One row from /List/GetData/Cameras — only the fields we consume. */
export interface Ibi511Record {
  id?: number | string | null;
  roadway?: string | null;
  direction?: string | null;
  location?: string | null;
  city?: string | null;
  county?: string | null;
  latLng?: { geography?: { wellKnownText?: string | null } | null } | null;
  images?: Array<{
    description?: string | null;
    imageUrl?: string | null;
    videoUrl?: string | null;
    /** True when the playlist needs a session the map cannot obtain. */
    isVideoAuthRequired?: boolean;
    blocked?: boolean;
    disabled?: boolean;
    videoDisabled?: boolean;
  }> | null;
  /* The grouped shape older releases return: one row per site. */
  latitude?: number | string | null;
  longitude?: number | string | null;
  groupedIds?: Array<string | number> | null;
  description1?: Array<string | null> | null;
  directionDescriptions?: Array<string | null> | null;
}

/** What separates one state's deployment from another's. */
export interface Ibi511Source {
  /** Origin, e.g. `https://fl511.com`. */
  base: string;
  /** Prefixes every camera id, so two states can't collide on a numeric id. */
  idPrefix: string;
  /** The agency shown on the camera card. */
  source: string;
  /** Caption of last resort, when a row names neither a city nor a county. */
  state: string;
  /** Country on the camera card. Defaults to `US`. */
  country?: string;
  /** Drops mis-geocoded rows — every one of these feeds has a few. */
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
}

const PAGE_SIZE = 100; // the server caps a response at 100 rows whatever we ask for
/** Safety bound (~6,000 cameras) so a bad `recordsTotal` can't fan out forever. */
const MAX_PAGES = 60;
/**
 * Florida alone is fifty pages, so these go in batches rather than all at once.
 *
 * Ten is deliberate. At six, Georgia's forty-one pages took 16.5s and blew the
 * route's 12s per-region budget, which meant its cameras only ever appeared on
 * the *second* request — the first one having been abandoned while the fetch
 * carried on filling the cache. Ten brings Georgia to 4.4s and Florida to
 * 5.8s, both inside the budget, with no refusals from either agency.
 */
const CONCURRENCY = 10;

/**
 * An asset-code prefix on an otherwise readable label: GDOT writes
 * `GDOT-1130: I-20 E at SR5 MM 34.2 (Douglas)`, Alpharetta writes `ALPH-0050:`.
 */
const CODE_PREFIX = /^[A-Z]{2,8}-?\d*\s*:\s*/;

/**
 * Whether a location string names a place rather than a piece of equipment.
 *
 * A space is the whole test, and it is enough: across a 1,200-row sample every
 * NCDOT code and every FDOT asset code ran the words together with underscores
 * or dashes (`CCTV01-NC12-28S_CANALZONE`, `0517N_75_Alligator_Alley_M052`),
 * and every value with a space in it was a real label. Also requiring a
 * lowercase letter looks like a stronger test but throws away good ones —
 * `I-95 @ MM 306.9` in Florida, and one Arizona label in nine.
 */
function readable(s: string): boolean {
  return / /.test(s);
}

/**
 * The best name the row can honestly support.
 *
 * Most rows carry a real cross-street in `location` — `SR-95 @SR-68 Laughlin
 * Rd`, `I-95 MP 134.0 Northbound` — sometimes behind an asset-code prefix.
 * NCDOT and a corner of FDOT instead put a pure internal code there
 * (`CCTV01-NC12-28S_CANALZONE`), and no amount of parsing turns that into a
 * place name, so those fall back to the road and the direction it watches.
 */
export function cameraLabel(rec: Ibi511Record): string | null {
  const loc = rec.location?.trim().replace(CODE_PREFIX, '');
  if (loc && loc !== 'N/A' && readable(loc)) return loc;

  const road = rec.roadway?.trim();
  if (!road || road === 'N/A') return loc && loc !== 'N/A' ? loc : null;
  const dir = rec.direction?.trim();
  return dir && dir !== 'N/A' ? `${road} ${dir}` : road;
}

/** Where the camera is, for the caption under its name. */
export function cameraCity(rec: Ibi511Record, state: string): string {
  const city = rec.city?.trim();
  if (city && city !== 'N/A') return city;
  const county = rec.county?.trim();
  if (county && county !== 'N/A') return `${county} County`;
  return state;
}

/** The video address, but only when it is actually an HLS playlist. */
function hlsUrl(url?: string | null): string | undefined {
  const trimmed = url?.trim();
  return trimmed && /\.m3u8(\?|$)/i.test(trimmed) ? trimmed : undefined;
}

/** Map a raw row to a camera, or null if it should be skipped. */
export function mapIbi511Record(rec: Ibi511Record, cfg: Ibi511Source): CctvCamera | null {
  if (!rec || (typeof rec.id !== 'number' && typeof rec.id !== 'string') || rec.id === '') return null;

  const img = rec.images?.[0];
  if (!img || img.blocked || img.disabled) return null;

  const coords = parseWkt(rec.latLng?.geography?.wellKnownText);
  if (!coords) return null;

  const { lat, lng } = coords;
  const b = cfg.bounds;
  if (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng) return null;

  const snapshot = img.imageUrl ? `${cfg.base}${img.imageUrl}` : undefined;
  /* `isVideoAuthRequired` is the platform saying the playlist is gated behind
     a session its own player negotiates. Georgia, Florida and NCDOT set it on
     every row and their edges answer 401 to anyone else — user agent and
     referer make no difference — so taking those URLs would hand the player
     nine thousand streams that cannot open. Their snapshots are public and
     serve fine, which is what those cameras show instead. Louisiana and
     Arizona set it on none. */
  const gated = img.isVideoAuthRequired === true;
  const video = img.videoDisabled || gated ? undefined : hlsUrl(img.videoUrl);
  if (!snapshot && !video) return null;

  return {
    id: `${cfg.idPrefix}-${rec.id}`,
    lat,
    lng,
    name: cameraLabel(rec) || `${cfg.source} Camera ${rec.id}`,
    city: cameraCity(rec, cfg.state),
    country: cfg.country ?? 'US',
    ...(snapshot ? { feed_url: snapshot } : {}),
    ...(video ? { stream_url: video, stream_type: 'hls' as const } : {}),
    source: cfg.source,
  };
}

function inBounds(lat: number, lng: number, b: Ibi511Source['bounds']): boolean {
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

/**
 * The grouped shape: one row per camera site, each view a snapshot at
 * `/map/Cctv/{id}`. These releases publish no playlist in the list, so every
 * view comes up as a still the agency refreshes.
 */
export function mapIbi511Grouped(rec: Ibi511Record, cfg: Ibi511Source): CctvCamera[] {
  const ids = Array.isArray(rec?.groupedIds) ? rec.groupedIds : [];
  if (!ids.length) return [];
  const lat = Number(rec.latitude);
  const lng = Number(rec.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return [];
  if (!inBounds(lat, lng, cfg.bounds)) return [];

  const cams: CctvCamera[] = [];
  ids.forEach((raw, i) => {
    const id = String(raw ?? '').trim();
    if (!id || !/^[\w.|-]+$/.test(id)) return;
    const label = rec.description1?.[i]?.trim();
    const dir = rec.directionDescriptions?.[i]?.trim();
    const road = rec.roadway?.trim();
    const name = label && label !== 'N/A'
      ? label
      : [road && road !== 'N/A' ? road : '', dir && dir !== 'N/A' ? dir : ''].filter(Boolean).join(' ');
    cams.push({
      id: `${cfg.idPrefix}-${id}`,
      lat,
      lng,
      name: name || `${cfg.source} Camera ${id}`,
      city: cameraCity(rec, cfg.state),
      country: cfg.country ?? 'US',
      feed_url: `${cfg.base}/map/Cctv/${encodeURIComponent(id)}`,
      source: cfg.source,
    });
  });
  return cams;
}

/** Every camera one row yields, whichever release the deployment runs. */
export function mapIbi511Rows(rec: Ibi511Record, cfg: Ibi511Source): CctvCamera[] {
  if (Array.isArray(rec?.images) && rec.images.length) {
    const cam = mapIbi511Record(rec, cfg);
    return cam ? [cam] : [];
  }
  return mapIbi511Grouped(rec, cfg);
}

/** A stable key for a row, so a page fetched twice is not counted twice. */
function rowKey(rec: Ibi511Record): string {
  if (rec?.id !== undefined && rec.id !== null && rec.id !== '') return `id:${rec.id}`;
  return `g:${(rec?.groupedIds ?? []).join(',')}@${rec?.latitude},${rec?.longitude}`;
}

/** The DataTables state as the older releases expect it: a JSON POST body. */
export function buildPostBody(start: number, length: number): string {
  return JSON.stringify({
    draw: 1,
    columns: [
      { data: 'sortId', name: 'sortId', searchable: true, orderable: true, search: { value: '', regex: false } },
      { data: 'roadway', name: 'roadway', searchable: true, orderable: true, search: { value: '', regex: false } },
      { data: 2, name: '', searchable: false, orderable: false, search: { value: '', regex: false } },
    ],
    order: [{ column: 0, dir: 'asc' }, { column: 1, dir: 'asc' }],
    start,
    length,
    search: { value: '', regex: false },
  });
}

function readPage(data: unknown): { rows: Ibi511Record[]; total: number } | null {
  const d = data as { data?: unknown; recordsTotal?: unknown } | null;
  if (!d || !Array.isArray(d.data)) return null;
  return { rows: d.data as Ibi511Record[], total: Number(d.recordsTotal) || d.data.length };
}

async function fetchPage(cfg: Ibi511Source, start: number): Promise<{ rows: Ibi511Record[]; total: number }> {
  const headers = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
  const url = `${cfg.base}/List/GetData/Cameras?query=${buildQuery(start, PAGE_SIZE)}&lang=en`;
  const res = await stealthFetch(url, { signal: AbortSignal.timeout(15000), headers });
  if (res.ok) {
    const page = readPage(await res.json().catch(() => null));
    if (page) return page;
  } else if (res.status !== 400 && res.status !== 404 && res.status !== 405) {
    throw new Error(`${cfg.source} HTTP ${res.status}`);
  }

  /* The older release: same endpoint, DataTables state as a JSON body. */
  const post = await stealthFetch(`${cfg.base}/List/GetData/Cameras`, {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: buildPostBody(start, PAGE_SIZE),
  });
  if (!post.ok) throw new Error(`${cfg.source} HTTP ${post.status}`);
  const page = readPage(await post.json());
  if (!page) throw new Error(`${cfg.source} returned no rows array`);
  return page;
}

/** Every camera one of these deployments publishes, paged and de-duplicated. */
export async function loadIbi511Cameras(cfg: Ibi511Source): Promise<CctvCamera[]> {
  // The first page also tells us how many there are in total.
  const first = await fetchPage(cfg, 0);
  const seen = new Map<string, CctvCamera>();
  const rows = new Set<string>();

  const ingest = (page: Ibi511Record[]) => {
    for (const rec of page) {
      rows.add(rowKey(rec));
      for (const cam of mapIbi511Rows(rec, cfg)) seen.set(cam.id, cam);
    }
  };
  ingest(first.rows);

  const starts: number[] = [];
  for (let s = PAGE_SIZE; s < first.total && s < PAGE_SIZE * MAX_PAGES; s += PAGE_SIZE) {
    starts.push(s);
  }

  const failed: number[] = [];
  for (let i = 0; i < starts.length; i += CONCURRENCY) {
    const batch = starts.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(batch.map(s => fetchPage(cfg, s)));
    results.forEach((r, j) => r.status === 'fulfilled' ? ingest(r.value.rows) : failed.push(batch[j]));
  }

  // One more go at whatever dropped. These agencies throttle a burst rather
  // than refuse it outright, so a page that failed in a batch of ten usually
  // succeeds on its own a moment later.
  if (failed.length) {
    const retried = await Promise.allSettled(failed.map(s => fetchPage(cfg, s)));
    for (const r of retried) if (r.status === 'fulfilled') ingest(r.value.rows);
  }

  const cams = [...seen.values()];

  /* A short read is a failed refresh, not a smaller state.
     `Promise.allSettled` made lost pages invisible: a burst that came back
     throttled once cached 200 of Arizona's 644 and 3,143 of Georgia's 4,043,
     and served that for the next half hour. Throwing hands the decision to
     sourceCache, which keeps the last good index instead — none of these
     feeds drops rows of its own accord, so anything materially short of
     `recordsTotal` is pages we did not get. Rows are what is counted, not
     cameras: a grouped row is one site with several views. */
  if (first.total > 0 && rows.size < first.total * 0.95) {
    throw new Error(`${cfg.source} short read: ${rows.size} of ${first.total} rows`);
  }
  if (first.total > 0 && cams.length === 0) {
    throw new Error(`${cfg.source}: ${first.total} rows but none could be placed`);
  }

  console.log(`[OSIRIS] ${cfg.source} cameras: ${cams.length} from ${rows.size} of ${first.total} rows`);
  return cams;
}
