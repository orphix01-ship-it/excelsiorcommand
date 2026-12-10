import { NextRequest, NextResponse } from 'next/server';

/**
 * CARTO basemap proxy — style, glyphs and vector tiles.
 *
 * Going through the grid keeps CARTO from seeing which part of the world each
 * viewer is looking at: it sees the server, not the operator. That only works
 * while CARTO serves the server. In December 2026 its tile edge began answering the
 * server's vector-tile requests with 403 and then 429 while still serving the
 * glyphs, and a basemap with no tiles is a black screen — the grid's map
 * stopped drawing entirely.
 *
 * So the proxy asks once, as the grid's own page would (its origin as Origin
 * and Referer), and when CARTO refuses — 403, 429, a 5xx, or no answer — it
 * redirects the browser to the same URL on CARTO, which serves browsers
 * directly. Three refusals in a row open a breaker: for the next ten minutes
 * tiles redirect without the server asking first, so a refusing upstream
 * costs one round trip per tile rather than two. The map always draws; the
 * privacy of the proxy holds whenever CARTO allows it.
 */

const PUBLIC_ORIGIN = 'https://grid.excelsiorcomms.com';
const USER_AGENT = 'Mozilla/5.0 (compatible; ExcelsiorGrid/1.0; +https://grid.excelsiorcomms.com)';

const TRIP_AFTER = 3;
const OPEN_MS = 10 * 60_000;
let consecutiveRefusals = 0;
let openUntil = 0;

/** Test seam — closes the breaker. */
export function resetTileProxy(): void {
  consecutiveRefusals = 0;
  openUntil = 0;
}

function isCarto(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return url.protocol === 'https:' && (host === 'cartocdn.com' || host.endsWith('.cartocdn.com'));
}

/** The grid's own origin, as the page that asked for the tile sent it. */
function pageOrigin(request: NextRequest): string {
  const origin = request.headers.get('origin');
  if (origin && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return origin;
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      const u = new URL(referer);
      if (u.protocol === 'https:') return u.origin;
    } catch { /* not a URL */ }
  }
  return PUBLIC_ORIGIN;
}

/** Send the browser to CARTO for this one. Never cached: the next request should try the proxy again. */
function direct(target: URL): NextResponse {
  const res = NextResponse.redirect(target.toString(), 302);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

function refused(target: URL, why: string): NextResponse {
  consecutiveRefusals += 1;
  if (consecutiveRefusals >= TRIP_AFTER && Date.now() >= openUntil) {
    openUntil = Date.now() + OPEN_MS;
    console.warn(`[OSIRIS] CARTO refusing the tile proxy (${why}); sending browsers to CARTO directly for ${OPEN_MS / 60_000} min`);
  }
  return direct(target);
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');
  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return NextResponse.json({ error: 'Bad url parameter' }, { status: 400 });
  }
  // CARTO over HTTPS only — anything else would make this an open proxy.
  if (!isCarto(target)) {
    return NextResponse.json({ error: 'Forbidden domain' }, { status: 403 });
  }

  if (Date.now() < openUntil) return direct(target);

  const origin = pageOrigin(request);
  let response: Response;
  try {
    response = await fetch(target.toString(), {
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: '*/*',
        'User-Agent': USER_AGENT,
        Origin: origin,
        Referer: `${origin}/`,
      },
      // Tiles at a versioned path do not change: let Next keep them.
      next: { revalidate: 31536000 },
    });
  } catch (error) {
    return refused(target, error instanceof Error ? error.message : 'no answer');
  }

  if (response.status === 403 || response.status === 429 || response.status >= 500) {
    return refused(target, `HTTP ${response.status}`);
  }
  if (!response.ok) {
    // A tile CARTO genuinely does not have (404 and the like): pass that on.
    return NextResponse.json({ error: 'Failed to fetch tile' }, { status: response.status });
  }

  consecutiveRefusals = 0;
  const data = await response.arrayBuffer();
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
