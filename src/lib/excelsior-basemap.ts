/**
 * EXCELSIOR · the basemap in Excelsior Black.
 *
 * The CARTO Dark Matter style the grid draws on is repainted on load: land a
 * shade off black, water black, borders and roads as hairlines, labels in
 * greys — the same black-and-white the Excelsior website and EXCELSIOR
 * COMMAND use, so the map reads as part of the system rather than a stock
 * basemap. Colour is left to the data drawn on top of it.
 *
 * Labels are drawn in the house face (Century Gothic's stand-in, Questrial,
 * served from /fonts) through MapLibre's `font-faces`: every font name the
 * style and the grid's own layers ask for is pointed at that file for the
 * Latin ranges it covers. Anything outside them (Cyrillic, CJK, Arabic) still
 * comes from the style's glyph server, as before.
 *
 * `excelsiorBasemapPaint` is pure, so the mapping is tested without a map.
 */

export const EXCELSIOR_BASEMAP = {
  land: '#0b0b0b',
  landTint: '#0d0d0d',
  water: '#000000',
  waterway: '#141414',
  building: '#121212',
  border: '#2e2e2e',
  borderState: '#1d1d1d',
  borderCounty: '#151515',
  roadCase: '#0b0b0b',
  roadMinor: '#161616',
  roadMajor: '#1f1f1f',
  rail: '#151515',
  labelCountry: '#8f8f8f',
  labelContinent: '#767676',
  labelState: '#5a5a5a',
  labelCityMajor: '#c4c4c4',
  labelCity: '#9a9a9a',
  labelTown: '#8a8a8a',
  labelMinor: '#6b6b6b',
  labelWater: '#3a3a3a',
  labelRoad: '#6b6b6b',
  labelPoi: '#555555',
  halo: '#000000',
} as const;

type Paint = Record<string, unknown>;
export interface BasemapLayer { id: string; type: string; 'source-layer'?: string; paint?: Paint }
export interface PaintOp { id: string; prop: string; value: string }

const C = EXCELSIOR_BASEMAP;

function lineColour(l: BasemapLayer): string | null {
  const id = l.id, sl = l['source-layer'] || '';
  if (sl === 'boundary') {
    if (id.includes('country_outline')) return C.land;
    if (id.includes('country')) return C.border;
    if (id.includes('county')) return C.borderCounty;
    return C.borderState;
  }
  if (sl === 'waterway') return C.waterway;
  if (sl === 'transportation' || sl === 'aeroway') {
    if (id.includes('rail')) return C.rail;
    if (id.includes('_case')) return C.roadCase;
    if (/(^|_)(mot|trunk|pri)(_|$)/.test(id)) return C.roadMajor;
    return C.roadMinor;
  }
  return null;
}

function textColour(l: BasemapLayer): string | null {
  const id = l.id, sl = l['source-layer'] || '';
  if (sl === 'housenumber') return 'transparent';
  if (sl === 'water_name' || sl === 'waterway') return C.labelWater;
  if (sl === 'transportation_name') return C.labelRoad;
  if (sl === 'poi') return C.labelPoi;
  if (sl === 'place') {
    if (id.includes('country')) return C.labelCountry;
    if (id.includes('continent')) return C.labelContinent;
    if (id.includes('state')) return C.labelState;
    if (id.includes('capital') || /city.*_r[0-5]\b|city_dot_r[24]/.test(id)) return C.labelCityMajor;
    if (id.includes('city')) return C.labelCity;
    if (id.includes('town')) return C.labelTown;
    return C.labelMinor;
  }
  return null;
}

/** The paint changes that turn the basemap's layers Excelsior Black. Layers it does not recognise are left alone. */
export function excelsiorBasemapPaint(layers: BasemapLayer[]): PaintOp[] {
  const ops: PaintOp[] = [];
  const set = (id: string, prop: string, value: string | null) => { if (value) ops.push({ id, prop, value }); };
  for (const l of layers) {
    const sl = l['source-layer'] || '';
    const paint = l.paint || {};
    if (l.type === 'background') set(l.id, 'background-color', C.land);
    else if (l.type === 'fill') {
      if (sl === 'water') set(l.id, 'fill-color', l.id.includes('shadow') ? 'transparent' : C.water);
      else if (sl === 'building') { set(l.id, 'fill-color', C.building); if ('fill-outline-color' in paint) set(l.id, 'fill-outline-color', C.land); }
      else if (sl === 'landuse' && l.id.includes('residential')) set(l.id, 'fill-color', C.landTint);
      else if (sl === 'landcover' || sl === 'park' || sl === 'landuse') set(l.id, 'fill-color', C.land);
    } else if (l.type === 'line') set(l.id, 'line-color', lineColour(l));
    else if (l.type === 'symbol') {
      const t = textColour(l);
      if (t) { set(l.id, 'text-color', t); set(l.id, 'text-halo-color', t === 'transparent' ? 'transparent' : C.halo); }
      if ('icon-color' in paint) set(l.id, 'icon-color', C.labelCountry);
    }
  }
  return ops;
}

/** The Latin ranges the two font files cover (Questrial's latin and latin-ext subsets, as on the website). */
export const EXCELSIOR_FONT_RANGES = {
  latin: [
    'U+0020-007E', 'U+00A0-00FF', 'U+0131', 'U+0152-0153', 'U+02BB-02BC', 'U+02C6', 'U+02DA', 'U+02DC',
    'U+2009', 'U+200B', 'U+2013-2014', 'U+2018-201A', 'U+201C-201E', 'U+2022', 'U+2026', 'U+2032-2033',
    'U+2039-203A', 'U+2044', 'U+2074', 'U+20AC', 'U+2122', 'U+2191', 'U+2193', 'U+2212',
    'U+2215',
  ],
  ext: [
    'U+0100-0130', 'U+0134-0148', 'U+014A-0151', 'U+0154-0181', 'U+0186-018A', 'U+018E-0194', 'U+0196-01A1', 'U+01A4-01A5',
    'U+01A9', 'U+01AC-01B9', 'U+01C0-01EF', 'U+01F4-01F5', 'U+01F8-021B', 'U+021E-0220', 'U+0222-0223', 'U+0226-0233',
    'U+0237', 'U+023A-023E', 'U+0241-024F', 'U+0259', 'U+1E00-1E95', 'U+1E97', 'U+1E9E', 'U+1EF2-1EF9',
    'U+2020', 'U+20A1', 'U+20A3-20A4', 'U+20A6-20A7', 'U+20A9', 'U+20AB', 'U+20AD', 'U+20B1-20B2',
    'U+20B5', 'U+20B9-20BA', 'U+20BC-20BD', 'U+2113', 'U+2C60-2C66', 'U+2C6D', 'U+2C72-2C73', 'U+A726-A727',
    'U+A740-A741', 'U+A789-A78D', 'U+A7A8-A7AA', 'U+A7AD-A7AE', 'U+A7B2-A7B9',
  ],
};

/** Every font name the basemap style and the grid's own label layers ask for. */
export const LABEL_FONT_NAMES = [
  'Montserrat Regular', 'Montserrat Medium', 'Montserrat Regular Italic', 'Montserrat Medium Italic',
  'Open Sans Regular', 'Open Sans Semibold', 'Open Sans Bold', 'Open Sans Italic', 'JetBrains Mono Bold',
];

/** The `font-faces` value that draws those names in the house face. */
export function excelsiorFontFaces(origin: string): Record<string, { url: string; 'unicode-range': string[] }[]> {
  const files = [
    { url: `${origin}/fonts/excelsior-sans.woff2`, 'unicode-range': EXCELSIOR_FONT_RANGES.latin },
    { url: `${origin}/fonts/excelsior-sans-ext.woff2`, 'unicode-range': EXCELSIOR_FONT_RANGES.ext },
  ];
  return Object.fromEntries(LABEL_FONT_NAMES.map(n => [n, files]));
}

interface PaintableMap {
  getStyle(): { layers?: BasemapLayer[] } | undefined;
  setPaintProperty(id: string, prop: string, value: unknown): unknown;
  setFontFaces?: (faces: Record<string, { url: string; 'unicode-range': string[] }[]>) => unknown;
}

/** Repaints a loaded map's basemap and hands it the house face for its labels. Returns how many paint changes held. */
export function applyExcelsiorBasemap(map: PaintableMap, origin?: string): number {
  let n = 0;
  for (const op of excelsiorBasemapPaint(map.getStyle()?.layers || [])) {
    try { map.setPaintProperty(op.id, op.prop, op.value); n++; } catch { /* a layer the style no longer has */ }
  }
  if (origin && typeof map.setFontFaces === 'function') {
    try { map.setFontFaces(excelsiorFontFaces(origin)); } catch (e) { console.warn('[EXCELSIOR] label font not applied:', e instanceof Error ? e.message : e); }
  }
  return n;
}
