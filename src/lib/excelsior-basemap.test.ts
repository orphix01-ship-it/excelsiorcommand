import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EXCELSIOR_BASEMAP as C, EXCELSIOR_BASEMAP_LIGHT as L, EXCELSIOR_BASEMAP_SATELLITE as S, EXCELSIOR_FONT_RANGES, LABEL_FONT_NAMES, BORDER_WIDTH,
  applyBasemapMode, applyExcelsiorBasemap, basemapModeOf, excelsiorBasemapPaint, excelsiorFontFaces, nightPaintFor, satelliteInsertBefore, skyFor, type BasemapLayer,
} from './excelsior-basemap';

/** The Dark Matter style the grid draws on, as kept in public/. */
const style = JSON.parse(readFileSync(new URL('../../public/dark-matter-style.json', import.meta.url), 'utf8'));
const layers: BasemapLayer[] = style.layers;
const ops = excelsiorBasemapPaint(layers);
const value = (id: string, prop: string) => ops.find(o => o.id === id && o.prop === prop)?.value;

describe('excelsiorBasemapPaint', () => {
  it('repaints every land, water, border and road layer of the style', () => {
    const drawn = layers.filter(l => ['background', 'fill', 'line'].includes(l.type));
    const missed = drawn.filter(l => !ops.some(o => o.id === l.id));
    expect(missed.map(l => l.id)).toEqual([]);
  });

  it('gives every label a colour and a black halo', () => {
    const labels = layers.filter(l => l.type === 'symbol');
    for (const l of labels) {
      expect(value(l.id, 'text-color'), l.id).toBeTruthy();
      expect(value(l.id, 'text-halo-color'), l.id).toMatch(/^(#000000|transparent)$/);
    }
  });

  it('draws water black and land a shade off it', () => {
    expect(value('water', 'fill-color')).toBe(C.water);
    expect(value('background', 'background-color')).toBe(C.land);
    expect(value('water_shadow', 'fill-color')).toBe('transparent');
  });

  it('keeps country borders above state and county lines, and casings out of sight', () => {
    expect(value('boundary_country_inner', 'line-color')).toBe(C.border);
    expect(value('boundary_country_outline', 'line-color')).toBe(C.land);
    expect(value('boundary_state', 'line-color')).toBe(C.borderState);
    expect(value('road_pri_case_noramp', 'line-color')).toBe(C.roadCase);
    expect(value('road_mot_fill_noramp', 'line-color')).toBe(C.roadMajor);
    expect(value('road_minor_fill', 'line-color')).toBe(C.roadMinor);
  });

  it('ranks city labels: major cities brighter than the rest', () => {
    expect(value('place_city_r5', 'text-color')).toBe(C.labelCityMajor);
    expect(value('place_city_r6', 'text-color')).toBe(C.labelCity);
    expect(value('place_country_1', 'text-color')).toBe(C.labelCountry);
    expect(value('housenumber', 'text-color')).toBe('transparent');
  });

  it('leaves alone what it does not recognise', () => {
    expect(excelsiorBasemapPaint([{ id: 'x', type: 'fill', 'source-layer': 'unknown' }, { id: 'y', type: 'raster' }])).toEqual([]);
  });

  it('writes colours, and border weights only on borders', () => {
    for (const o of ops) {
      if (o.prop.endsWith('-color')) expect(o.value, o.id).toMatch(/^(#[0-9a-f]{6}|transparent)$/);
      else if (o.prop === 'line-width') expect(o.id, o.prop).toMatch(/^boundary_(country_inner|state|county)$/);
      else if (o.prop === 'line-dasharray') expect([o.id, o.value]).toEqual(['boundary_state', null]);
      else throw new Error(`unexpected ${o.prop} on ${o.id}`);
    }
    expect(value('boundary_country_inner', 'line-width')).toEqual(BORDER_WIDTH.country);
    expect(value('boundary_state', 'line-width')).toEqual(BORDER_WIDTH.state);
  });
});

describe('applyExcelsiorBasemap', () => {
  it('applies the changes, survives a missing layer, and hands over the label font', () => {
    const calls: string[] = []; let faces: unknown = null;
    const map = {
      getStyle: () => ({ layers: layers.slice(0, 12) }),
      setPaintProperty: (id: string) => { if (id === 'landcover') throw new Error('gone'); calls.push(id); },
      setFontFaces: (f: unknown) => { faces = f; },
    };
    const n = applyExcelsiorBasemap(map, 'https://grid.example');
    expect(n).toBe(calls.length);
    expect(calls).not.toContain('landcover');
    expect(Object.keys(faces as object)).toEqual(LABEL_FONT_NAMES);
  });
});

describe('label font', () => {
  const parse = (r: string) => { const [a, b] = r.slice(2).split('-'); return [parseInt(a, 16), parseInt(b ?? a, 16)]; };

  it('declares well-formed ranges that do not overlap between the two files', () => {
    const all = [...EXCELSIOR_FONT_RANGES.latin, ...EXCELSIOR_FONT_RANGES.ext];
    for (const r of all) expect(r).toMatch(/^U\+[0-9A-F]{4}(-[0-9A-F]{4})?$/);
    const spans = all.map(parse).sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0], all[i]).toBeGreaterThan(spans[i - 1][1]);
  });

  it('covers the Latin letters place names are written in', () => {
    const covered = (cp: number) => [...EXCELSIOR_FONT_RANGES.latin, ...EXCELSIOR_FONT_RANGES.ext].map(parse).some(([a, b]) => cp >= a && cp <= b);
    for (const ch of 'AZaz09 éüñçøåßłőșțžřĄ') expect(covered(ch.codePointAt(0)!), ch).toBe(true);
  });

  it('points every label font name at the files served from the grid itself', () => {
    const faces = excelsiorFontFaces('https://grid.example');
    for (const n of LABEL_FONT_NAMES) expect(faces[n].map(f => f.url)).toEqual(['https://grid.example/fonts/excelsior-sans.woff2', 'https://grid.example/fonts/excelsior-sans-ext.woff2']);
  });
});

/* WCAG relative luminance and contrast ratio, for "can a border be seen against the land". */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('the three looks', () => {
  it('makes borders stand clear of the land in the dark and the light', () => {
    for (const P of [C, L]) {
      expect(contrast(P.border, P.land)).toBeGreaterThan(6);
      expect(contrast(P.borderState, P.land)).toBeGreaterThan(3);
      expect(contrast(P.borderCounty, P.land)).toBeGreaterThan(1.4);
      // and keeps the order: country strongest, then state, then county
      expect(contrast(P.border, P.land)).toBeGreaterThan(contrast(P.borderState, P.land));
      expect(contrast(P.borderState, P.land)).toBeGreaterThan(contrast(P.borderCounty, P.land));
    }
  });

  it('inverts for the light look: pale land, dark lines and labels on a white halo', () => {
    const light = excelsiorBasemapPaint(layers, 'light');
    const v = (id: string, prop: string) => light.find(o => o.id === id && o.prop === prop)?.value;
    expect(lum(L.land)).toBeGreaterThan(0.8);
    expect(v('background', 'background-color')).toBe(L.land);
    expect(v('boundary_country_inner', 'line-color')).toBe(L.border);
    expect(v('place_city_r5', 'text-color')).toBe(L.labelCityMajor);
    for (const o of light) if (o.prop === 'text-halo-color') expect(o.value, o.id).toMatch(/^(#ffffff|transparent)$/);
  });

  it('over imagery, clears water, buildings and the border casing, and draws borders in white', () => {
    const sat = excelsiorBasemapPaint(layers, 'satellite');
    const v = (id: string, prop: string) => sat.find(o => o.id === id && o.prop === prop)?.value;
    expect(v('water', 'fill-color')).toBe('transparent');
    expect(v('boundary_country_outline', 'line-color')).toBe('transparent');
    expect(v('boundary_country_inner', 'line-color')).toBe(S.border);
    expect(String(S.border)).toMatch(/^rgba\(255,255,255,/);
  });

  it('puts the imagery under every line and label, above the land fills', () => {
    const at = satelliteInsertBefore(layers);
    expect(at).toBe('waterway');
    const idx = layers.findIndex(l => l.id === at);
    expect(layers.slice(0, idx).every(l => l.type === 'background' || l.type === 'fill')).toBe(true);
    expect(layers.slice(idx).some(l => l.id === 'boundary_state')).toBe(true);
  });

  it('reads whatever the page passes as one of the three looks', () => {
    expect(basemapModeOf('dark')).toBe('dark');
    expect(basemapModeOf('light')).toBe('light');
    expect(basemapModeOf('satellite')).toBe('satellite');
    expect(basemapModeOf('https://server.arcgisonline.com/x/{z}/{y}/{x}')).toBe('satellite');
    expect(basemapModeOf(undefined)).toBe('dark');
  });

  it('switches looks on a live map and can always go back to the style as shipped', () => {
    const paint = new Map<string, unknown>([['background\u0000background-color', '#123456'], ['boundary_state\u0000line-dasharray', [1, 2, 3]]]);
    const map = {
      getStyle: () => ({ layers }),
      getPaintProperty: (id: string, prop: string) => paint.get(`${id}\u0000${prop}`),
      setPaintProperty: (id: string, prop: string, v: unknown) => { paint.set(`${id}\u0000${prop}`, v); },
    };
    applyBasemapMode(map, 'light');
    expect(paint.get('background\u0000background-color')).toBe(L.land);
    expect(paint.get('boundary_state\u0000line-dasharray')).toBeNull();
    applyBasemapMode(map, 'dark');
    expect(paint.get('background\u0000background-color')).toBe(C.land);
    applyBasemapMode(map, 'stock');
    expect(paint.get('background\u0000background-color')).toBe('#123456');
    expect(paint.get('boundary_state\u0000line-dasharray')).toEqual([1, 2, 3]);
  });

  it('never lets night or fog darken the light map: a faint tint, and fog that fades into the land', () => {
    expect(nightPaintFor('light', false)).toEqual({ color: '#000000', opacity: 0.1 });
    expect(nightPaintFor('dark', false).opacity).toBeGreaterThan(nightPaintFor('light', false).opacity);
    expect(nightPaintFor('dark', true).color).toBe('#0D0030');
    expect(skyFor('light')['fog-color']).toBe(L.land);
    expect(skyFor('dark')['fog-color']).toBe('#000000');
  });

  /* The style CARTO actually serves (Protomaps schema). Every layer must be
     restyled: the old OpenMapTiles-only matching left all borders, roads and
     labels at the stock colours in production while these tests passed. */
  it('restyles every layer of the style CARTO serves today', () => {
    const live = (JSON.parse(readFileSync(join(__dirname, '__fixtures__/carto-dark-matter-protomaps.json'), 'utf8')) as { layers: BasemapLayer[] }).layers;
    for (const look of ['dark', 'light', 'satellite'] as const) {
      const out = excelsiorBasemapPaint(live, look);
      const has = (id: string, prop: string) => out.some(o => o.id === id && o.prop === prop);
      for (const l of live) {
        const prop = l.type === 'background' ? 'background-color' : l.type === 'fill' ? 'fill-color' : l.type === 'line' ? 'line-color' : 'text-color';
        expect(has(l.id, prop), `${look}: ${l.id} (${l['source-layer'] ?? l.type})`).toBe(true);
      }
      const v = (id: string, prop: string) => out.find(o => o.id === id && o.prop === prop)?.value;
      const P = { dark: C, light: L, satellite: S }[look];
      expect(v('boundary_state', 'line-color')).toBe(P.borderState);
      expect(v('boundary_state', 'line-width')).toEqual(BORDER_WIDTH.state);
      expect(v('boundary_country_inner', 'line-color')).toBe(P.border);
      expect(v('road_mot_fill_noramp', 'line-color')).toBe(P.roadMajor);
      expect(v('road_minor_fill', 'line-color')).toBe(P.roadMinor);
      expect(v('road_mot_case_noramp', 'line-color')).toBe(P.roadCase);
      expect(v('waterway', 'line-color')).toBe(P.waterway);
      expect(v('place_city_r5', 'text-color')).toBe(P.labelCityMajor);
      expect(v('roadname_major', 'text-color')).toBe(P.labelRoad);
      expect(v('watername_lake_pois', 'text-color')).toBe(P.labelWater);
      expect(v('housenumber', 'text-color')).toBe('transparent');
      expect(v('building', 'fill-color')).toBe(P.building);
    }
    expect(satelliteInsertBefore(live)).toBe('waterway');
  });
});
