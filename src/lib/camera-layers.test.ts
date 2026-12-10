import { describe, expect, it } from 'vitest';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { cctvDotPaint, cctvLiveFilter, cctvLivePaint, cctvShownFilter } from './camera-layers';

/** A style holding just the camera layers, as the map adds them. */
function style(kinds: Parameters<typeof cctvShownFilter>[0]) {
  return {
    version: 8 as const,
    sources: { cctv: { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } } },
    layers: [
      { id: 'cctv-live', type: 'circle' as const, source: 'cctv', filter: cctvLiveFilter(kinds), paint: cctvLivePaint('#46c98a') },
      { id: 'cctv-dots', type: 'circle' as const, source: 'cctv', filter: cctvShownFilter(kinds), paint: cctvDotPaint('#46c98a') },
    ],
  };
}

const feature = (kind: string) => ({ type: 'Point' as const, properties: { kind }, geometry: [[{ x: 0, y: 0 }]] } as never);

describe('camera layers', () => {
  it('pass MapLibre\'s own style validation', () => {
    expect(validateStyleMin(style(['video', 'source', 'still']) as never)).toEqual([]);
    expect(validateStyleMin(style([]) as never)).toEqual([]);
  });

  it('show only the kinds switched on', () => {
    const only = featureFilter(cctvShownFilter(['video']) as never, 'layers[1].filter');
    expect(only.filter({ zoom: 8 } as never, feature('video'))).toBe(true);
    expect(only.filter({ zoom: 8 } as never, feature('still'))).toBe(false);
    const none = featureFilter(cctvShownFilter([]) as never, 'layers[1].filter');
    expect(none.filter({ zoom: 8 } as never, feature('video'))).toBe(false);
  });

  it('ring video only, and only while video is on', () => {
    const on = featureFilter(cctvLiveFilter(['video', 'still']) as never, 'layers[0].filter');
    expect(on.filter({ zoom: 8 } as never, feature('video'))).toBe(true);
    expect(on.filter({ zoom: 8 } as never, feature('still'))).toBe(false);
    const off = featureFilter(cctvLiveFilter(['still']) as never, 'layers[0].filter');
    expect(off.filter({ zoom: 8 } as never, feature('video'))).toBe(false);
  });
});
