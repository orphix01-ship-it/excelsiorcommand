import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  EXCELSIOR_BASEMAP as C, EXCELSIOR_FONT_RANGES, LABEL_FONT_NAMES,
  applyExcelsiorBasemap, excelsiorBasemapPaint, excelsiorFontFaces, type BasemapLayer,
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

  it('only ever writes colours', () => {
    for (const o of ops) expect(o.value, o.id).toMatch(/^(#[0-9a-f]{6}|transparent)$/);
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
