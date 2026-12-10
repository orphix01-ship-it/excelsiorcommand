import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/stealthFetch', () => ({ stealthFetch: vi.fn(), stealthHeaders: vi.fn(() => ({})) }));

import { stealthFetch } from '@/lib/stealthFetch';
import { feedKind } from '@/lib/camera-kind';
import { caltransStream, districtUrl, fetchCaltransCameras, mapArcgis, mapCwwp2 } from './caltrans';
import { deldotStream, mapDeldot } from './delaware';
import { mapGoAkamai } from './hawaii';
import { chartPage, mapChart } from './maryland';
import { mapAlgo } from './alabama';
import { mapKytc } from './kentucky';
import { mapOhgo, OHGO_URL } from './ohio';
import { mapTflJamCam } from './tfl';
import { buildPostBody, loadIbi511Cameras, mapIbi511Grouped, mapIbi511Rows, type Ibi511Source } from './ibi511';
import { AK511, ID511, NE511, PE511, WI511, YT511 } from './ibi511-deployments';

beforeEach(() => { vi.resetAllMocks(); });

describe('Caltrans CWWP2', () => {
  const rec = {
    index: '12',
    inService: 'true',
    location: { district: '3', locationName: 'Hwy 80 at Reed', nearbyPlace: 'West Sacramento', county: 'Yolo', latitude: '38.590', longitude: '-121.552' },
    imageData: {
      streamingVideoURL: 'https://wzmedia.dot.ca.gov/D3/80_reed.stream/playlist.m3u8',
      static: { currentImageURL: 'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atreed/hwy80atreed.jpg' },
    },
  };

  it('builds the district file names the portal publishes', () => {
    expect(districtUrl(3)).toBe('https://cwwp2.dot.ca.gov/data/d3/cctv/cctvStatusD03.json');
    expect(districtUrl(12)).toBe('https://cwwp2.dot.ca.gov/data/d12/cctv/cctvStatusD12.json');
  });

  it('takes the live playlist and keeps the still behind it', () => {
    expect(mapCwwp2(rec, 3)).toEqual({
      id: 'cal-d3-12', lat: 38.59, lng: -121.552, name: 'Hwy 80 at Reed', city: 'West Sacramento', country: 'US',
      feed_url: rec.imageData.static.currentImageURL,
      stream_url: rec.imageData.streamingVideoURL, stream_type: 'hls', source: 'Caltrans',
    });
  });

  it('treats "Not Reported" as no playlist and keeps the still', () => {
    const cam = mapCwwp2({ ...rec, imageData: { ...rec.imageData, streamingVideoURL: 'Not Reported' } }, 3);
    expect(cam?.stream_url).toBeUndefined();
    expect(cam?.feed_url).toBe(rec.imageData.static.currentImageURL);
  });

  it('only accepts HTTPS playlists', () => {
    expect(caltransStream('http://wzmedia.dot.ca.gov/D3/x.stream/playlist.m3u8')).toBeUndefined();
    expect(caltransStream('https://cwwp2.dot.ca.gov/vm/loc/d3/x.htm')).toBeUndefined();
  });

  it('skips cameras out of service, out of state or without any image', () => {
    expect(mapCwwp2({ ...rec, inService: 'false' }, 3)).toBeNull();
    expect(mapCwwp2({ ...rec, location: { ...rec.location, latitude: '47.6' } }, 3)).toBeNull();
    expect(mapCwwp2({ ...rec, imageData: { streamingVideoURL: '', static: { currentImageURL: 'Not Reported' } } }, 3)).toBeNull();
    expect(mapCwwp2({ ...rec, index: '' }, 3)).toBeNull();
  });

  it('reads the ArcGIS fallback with the same rules', () => {
    const cam = mapArcgis({ OBJECTID: 7, latitude: 34.05, longitude: -118.25, locationName: 'I-5 at Main', currentImageURL: 'https://x.dot.ca.gov/a.jpg', streamingVideoURL: 'https://wzmedia.dot.ca.gov/D7/a.stream/playlist.m3u8' });
    expect(cam).toMatchObject({ id: 'cal-7', stream_type: 'hls', feed_url: 'https://x.dot.ca.gov/a.jpg' });
  });

  it('serves the districts that answered, and falls back to ArcGIS only when none did', async () => {
    vi.mocked(stealthFetch).mockImplementation(async (url: string | URL | Request) => {
      if (String(url).includes('/data/d3/')) return Response.json({ data: [{ cctv: rec }] });
      return new Response('', { status: 503 });
    });
    const cams = await fetchCaltransCameras();
    expect(cams.map(c => c.id)).toEqual(['cal-d3-12']);
    expect(vi.mocked(stealthFetch).mock.calls.some(([u]) => String(u).includes('arcgis'))).toBe(false);

    vi.mocked(stealthFetch).mockImplementation(async (url: string | URL | Request) => {
      if (String(url).includes('arcgis')) return Response.json({ features: [{ attributes: { OBJECTID: 1, latitude: 34, longitude: -118, currentImageURL: 'https://x/a.jpg' } }] });
      return new Response('', { status: 503 });
    });
    expect((await fetchCaltransCameras()).map(c => c.id)).toEqual(['cal-1']);
  });
});

describe('DelDOT', () => {
  const cam = {
    id: 'KCAM001', title: 'SR 1 @ Rehoboth Ave', lat: 38.72, lon: -75.09, county: 'Sussex', enabled: true,
    urls: { m3u8: 'http://video.deldot.gov:1935/live/KCAM001.stream/playlist.m3u8', m3u8s: 'https://video.deldot.gov/live/KCAM001.stream/playlist.m3u8' },
  };

  it('takes the HTTPS playlist, never the port-1935 HTTP one', () => {
    expect(mapDeldot(cam)).toMatchObject({ id: 'deldot-KCAM001', stream_url: cam.urls.m3u8s, stream_type: 'hls', city: 'Sussex County' });
    expect(deldotStream({ m3u8: cam.urls.m3u8 })).toBeUndefined();
  });

  it('leaves out a camera with nothing a browser can open, or one DelDOT disabled', () => {
    expect(mapDeldot({ ...cam, urls: { m3u8: cam.urls.m3u8 } })).toBeNull();
    expect(mapDeldot({ ...cam, enabled: false })).toBeNull();
  });

  it('names a camera from its stream when the record has no id', () => {
    expect(mapDeldot({ ...cam, id: null })?.id).toBe('deldot-KCAM001');
  });
});

describe('HDOT GoAkamai', () => {
  const stream = 'https://cdn3.wowza.com/5/SXBEWXZIK3ZOTG5U/W1CCHNL_A/TL-0001_Ala_Moana_and_Ala_Moana_Makai_Exit.stream/playlist.m3u8';
  const cam = {
    description: 'Ala Moana and Ala Moana Makai Exit',
    location: { coordinates: { latitude: 21.29, longitude: -157.85 } },
    images: [
      { type: 'Image', URL: 'https://images.goakamai.org/TL-0001.jpg', status: 'OK', isNative: true },
      { type: 'Stream', URL: stream, status: 'OK' },
    ],
  };

  it('prefers the OK stream and keeps the still', () => {
    expect(mapGoAkamai(cam)).toMatchObject({
      id: 'hdot-TL-0001_Ala_Moana_and_Ala_Moana_Makai_Exit', stream_url: stream, stream_type: 'hls',
      feed_url: 'https://images.goakamai.org/TL-0001.jpg',
    });
  });

  it('falls back to the still when the stream is down, and drops HTTP media', () => {
    const down = mapGoAkamai({ ...cam, images: [cam.images[0], { ...cam.images[1], status: 'DOWN' }] });
    expect(down?.stream_url).toBeUndefined();
    expect(down?.feed_url).toBe('https://images.goakamai.org/TL-0001.jpg');
    expect(mapGoAkamai({ ...cam, images: [{ type: 'Image', URL: 'http://x/a.jpg', status: 'OK' }] })).toBeNull();
  });
});

describe('MDOT SHA CHART', () => {
  const cam = { id: 'a0b1c2', description: 'I-95 at MD 32', lat: 39.13, lon: -76.83, commMode: 'ONLINE', publicVideoURL: 'https://chart.maryland.gov/Video/GetVideo/a0b1c2', cameraCategories: ['Baltimore'] };

  it('places the camera and opens CHART’s own player', () => {
    const c = mapChart(cam);
    expect(c).toMatchObject({ id: 'chart-a0b1c2', external_url: cam.publicVideoURL, city: 'Baltimore' });
    expect(feedKind(c!)).toBe('source');
  });

  it('leaves out cameras CHART reports offline, and pages off maryland.gov', () => {
    expect(mapChart({ ...cam, commMode: 'OFFLINE' })).toBeNull();
    expect(chartPage('https://chart.maryland.gov.evil.example/x')).toBeUndefined();
    expect(chartPage('http://chart.maryland.gov/x')).toBeUndefined();
  });
});

describe('ALDOT ALGO, KYTC, ODOT OHGO', () => {
  it('maps ALGO snapshots, and plays a playlist when one is given', () => {
    const base = { id: 31385, location: { displayRouteDesignator: 'I-10', displayCrossStreet: 'McDonald Rd', county: 'Mobile', latitude: 30.535, longitude: -88.2395 }, snapshotImageUrl: 'https://api.algotraffic.com/v4/Cameras/31385/snapshot.jpg' };
    expect(mapAlgo(base)).toMatchObject({ id: 'aldot-31385', name: 'I-10 at McDonald Rd', feed_url: base.snapshotImageUrl, city: 'Mobile County' });
    expect(mapAlgo(base)?.stream_url).toBeUndefined();
    expect(mapAlgo({ ...base, playbackUrls: { hls: 'https://cdn.algotraffic.com/x/playlist.m3u8' } })?.stream_type).toBe('hls');
  });

  it('takes only KYTC cameras marked Online', () => {
    const a = { OBJECTID: 4, description: 'I-64 at US 60', latitude: 38.2, longitude: -85.7, snapshot: 'https://www.trimarc.org/images/milestone/CCTV_05_64_0060.jpg', status: 'Online', county: 'Jefferson' };
    expect(mapKytc(a)).toMatchObject({ id: 'kytc-4', feed_url: a.snapshot, city: 'Jefferson County' });
    expect(mapKytc({ ...a, status: null })).toBeNull();
  });

  it('takes the first OHGO view of a site', () => {
    const m = { Id: '00000000001105', Description: 'I-71 at SR-161', Latitude: 40.06, Longitude: -82.99, Cameras: [{ Direction: 'N', LargeURL: 'https://itscameras.dot.state.oh.us/images/CLE/0001.jpg' }, { Direction: 'S', LargeURL: 'https://itscameras.dot.state.oh.us/images/CLE/0002.jpg' }] };
    expect(mapOhgo(m)).toMatchObject({ id: 'ohgo-00000000001105', feed_url: 'https://itscameras.dot.state.oh.us/images/CLE/0001.jpg' });
    expect(decodeURIComponent(OHGO_URL)).toContain('"lowLatitude":38.2');
  });
});

describe('TfL JamCams', () => {
  const cam = {
    id: 'JamCams_00001.02151', commonName: 'Romford Rd / Tennyson Rd', lat: 51.54, lon: 0.02,
    additionalProperties: [
      { key: 'available', value: 'true' },
      { key: 'imageUrl', value: 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.02151.jpg' },
      { key: 'videoUrl', value: 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.02151.mp4' },
    ],
  };

  it('plays the clip, with the still behind it', () => {
    const c = mapTflJamCam(cam)!;
    expect(c).toMatchObject({ id: 'tfl-JamCams_00001.02151', stream_type: 'mp4', stream_url: cam.additionalProperties[2].value, feed_url: cam.additionalProperties[1].value });
    expect(feedKind(c)).toBe('video');
  });

  it('keeps only the still for a camera TfL marks unavailable', () => {
    const c = mapTflJamCam({ ...cam, additionalProperties: [{ key: 'available', value: 'false' }, ...cam.additionalProperties.slice(1)] })!;
    expect(c.stream_url).toBeUndefined();
    expect(feedKind(c)).toBe('still');
  });

  it('ignores media off TfL’s bucket, and still builds the snapshot from the id', () => {
    const c = mapTflJamCam({ id: 'JamCams_1', lat: 51.5, lon: -0.1, additionalProperties: [{ key: 'videoUrl', value: 'https://evil.example/x.mp4' }] })!;
    expect(c.stream_url).toBeUndefined();
    expect(c.feed_url).toBe('https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/1.jpg');
  });
});

describe('IBI 511 — older releases and the new deployments', () => {
  const AK = AK511;

  it('expands a grouped site into one still per view', () => {
    const cams = mapIbi511Grouped({
      latitude: 61.2, longitude: -149.9, roadway: 'Glenn Hwy', county: 'Anchorage',
      groupedIds: ['101--1', '102--1'], description1: ['Glenn Hwy at Muldoon', null], directionDescriptions: ['North', 'South'],
    }, AK);
    expect(cams).toEqual([
      expect.objectContaining({ id: 'akdot-101--1', name: 'Glenn Hwy at Muldoon', feed_url: 'https://511.alaska.gov/map/Cctv/101--1', city: 'Anchorage County' }),
      expect.objectContaining({ id: 'akdot-102--1', name: 'Glenn Hwy South' }),
    ]);
  });

  it('drops grouped sites out of the box, and ids that are not ids', () => {
    expect(mapIbi511Grouped({ latitude: 40, longitude: -75, groupedIds: ['1'] }, AK)).toEqual([]);
    expect(mapIbi511Grouped({ latitude: 61.2, longitude: -149.9, groupedIds: ['../../x'] }, AK)).toEqual([]);
  });

  it('dispatches on the row shape and labels Canadian deployments Canada', () => {
    const modern = { id: 9, latLng: { geography: { wellKnownText: 'POINT (-135.2 60.8)' } }, images: [{ imageUrl: '/map/Cctv/9' }] };
    expect(mapIbi511Rows(modern, YT511)).toEqual([expect.objectContaining({ id: 'yt511-9', country: 'Canada', feed_url: 'https://511yukon.ca/map/Cctv/9' })]);
    expect(mapIbi511Rows(modern, { ...YT511, country: undefined })[0].country).toBe('US');
  });

  it('falls back to a POST when the list will not answer a GET', async () => {
    const calls: string[] = [];
    vi.mocked(stealthFetch).mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url).split('?')[0]}`);
      if ((init?.method ?? 'GET') === 'GET') return new Response('', { status: 405 });
      expect(JSON.parse(String(init?.body)).length).toBe(100);
      return Response.json({ recordsTotal: 1, data: [{ latitude: 61.2, longitude: -149.9, groupedIds: ['7'] }] });
    });
    const cams = await loadIbi511Cameras(AK);
    expect(cams.map(c => c.id)).toEqual(['akdot-7']);
    expect(calls).toEqual(['GET https://511.alaska.gov/List/GetData/Cameras', 'POST https://511.alaska.gov/List/GetData/Cameras']);
  });

  /* The row exactly as 511 Yukon served it on 2026-12-10: a modern row with a
     snapshot and no playlist. */
  it('loads a snapshot-only deployment from the rows it actually serves', async () => {
    const row = {
      DT_RowId: '1', id: 1, roadway: 'S.Klondike Hwy', location: null, county: null, city: null,
      latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-134.70532 60.17487)' } },
      images: [{ id: 1, cameraSiteId: 1, imageUrl: '/map/Cctv/1', isVideoAuthRequired: false, videoDisabled: false, disabled: false, blocked: false }],
    };
    vi.mocked(stealthFetch).mockResolvedValue(Response.json({ recordsTotal: 1, recordsFiltered: 1, data: [row] }));
    expect(await loadIbi511Cameras(YT511)).toEqual([{
      id: 'yt511-1', lat: 60.17487, lng: -134.70532, name: 'S.Klondike Hwy', city: 'Yukon', country: 'Canada',
      feed_url: 'https://511yukon.ca/map/Cctv/1', source: '511 Yukon',
    }]);
  });

  it('fails loudly when rows arrive but none can be placed', async () => {
    vi.mocked(stealthFetch).mockResolvedValue(Response.json({ recordsTotal: 1, data: [{ id: 1, images: [] }] }));
    await expect(loadIbi511Cameras(AK)).rejects.toThrow(/none could be placed/);
  });

  it('builds a DataTables body the older releases accept', () => {
    const body = JSON.parse(buildPostBody(200, 100));
    expect(body).toMatchObject({ start: 200, length: 100, draw: 1 });
    expect(body.columns).toHaveLength(3);
  });

  it('gives every deployment a distinct prefix and a sane box', () => {
    const all: Ibi511Source[] = [WI511, ID511, AK511, NE511, YT511, PE511];
    expect(new Set(all.map(d => d.idPrefix)).size).toBe(all.length);
    for (const d of all) {
      expect(d.base).toMatch(/^https:\/\/[a-z0-9.-]+$/);
      expect(d.bounds.minLat).toBeLessThan(d.bounds.maxLat);
      expect(d.bounds.minLng).toBeLessThan(d.bounds.maxLng);
    }
  });
});
