import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, resetTileProxy } from './route';

const TILE = 'https://tiles.basemaps.cartocdn.com/vectortiles/carto.streets/v2/4/4/6.mvt';
const ask = (url: string, headers: Record<string, string> = {}) =>
  GET(new NextRequest(`https://grid.excelsiorcomms.com/api/proxy-tiles?url=${encodeURIComponent(url)}`, { headers }));

let upstream: ReturnType<typeof vi.fn>;
beforeEach(() => {
  resetTileProxy();
  upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('CARTO tile proxy', () => {
  it('serves a tile CARTO gives it, asking as the grid’s own page', async () => {
    upstream.mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'application/x-protobuf' } }));
    const res = await ask(TILE, { referer: 'https://grid.excelsiorcomms.com/?layers=cctv' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/x-protobuf');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    const sent = upstream.mock.calls[0][1].headers;
    expect(sent.Origin).toBe('https://grid.excelsiorcomms.com');
    expect(sent.Referer).toBe('https://grid.excelsiorcomms.com/');
  });

  it('sends the browser to CARTO when CARTO refuses the server, so the map still draws', async () => {
    upstream.mockResolvedValue(new Response('', { status: 403 }));
    const res = await ask(TILE);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(TILE);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('does the same on a rate limit, a server error or no answer at all', async () => {
    upstream.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await ask(TILE)).status).toBe(302);
    resetTileProxy();
    upstream.mockResolvedValueOnce(new Response('', { status: 502 }));
    expect((await ask(TILE)).status).toBe(302);
    resetTileProxy();
    upstream.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await ask(TILE)).status).toBe(302);
  });

  it('stops asking CARTO for a while after three refusals in a row', async () => {
    upstream.mockResolvedValue(new Response('', { status: 403 }));
    for (let i = 0; i < 3; i++) await ask(TILE);
    expect(upstream).toHaveBeenCalledTimes(3);
    const res = await ask(TILE);
    expect(res.status).toBe(302);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it('passes on a tile CARTO does not have', async () => {
    upstream.mockResolvedValue(new Response('', { status: 404 }));
    expect((await ask(TILE)).status).toBe(404);
  });

  it('is not an open proxy: CARTO over HTTPS only', async () => {
    expect((await ask('https://evil.example/x.mvt')).status).toBe(403);
    expect((await ask('https://cartocdn.com.evil.example/x.mvt')).status).toBe(403);
    expect((await ask('http://tiles.basemaps.cartocdn.com/x.mvt')).status).toBe(403);
    expect((await ask('not a url')).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});
