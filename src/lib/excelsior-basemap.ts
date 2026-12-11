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
 * Three looks share that one style, so switching between them is a repaint,
 * not a reload:
 *   dark       Excelsior Black — near-black land, black water, borders in
 *              light greys so a state line reads against the land at a glance
 *   light      Excelsior White — off-white land, pale grey water, borders in
 *              near-black: the same hierarchy, inverted
 *   satellite  imagery under the style's lines and labels — borders in white,
 *              labels white on a black halo, water and buildings cleared so
 *              the photograph shows through
 * Borders are drawn wider than the stock style in every look, and state lines
 * are solid, so country > state > county reads by weight as well as tone.
 *
 * `excelsiorBasemapPaint` is pure, so the mapping is tested without a map.
 */

export const EXCELSIOR_BASEMAP = {
  land: '#0b0b0b',
  landTint: '#0e0e0e',
  water: '#000000',
  waterway: '#161616',
  building: '#141414',
  border: '#9a9a9a',
  borderState: '#5e5e5e',
  borderCounty: '#303030',
  roadCase: '#0b0b0b',
  roadMinor: '#202020',
  roadMajor: '#333333',
  rail: '#242424',
  labelCountry: '#a3a3a3',
  labelContinent: '#7a7a7a',
  labelState: '#6e6e6e',
  labelCityMajor: '#c4c4c4',
  labelCity: '#9a9a9a',
  labelTown: '#8a8a8a',
  labelMinor: '#6b6b6b',
  labelWater: '#3a3a3a',
  labelRoad: '#6b6b6b',
  labelPoi: '#555555',
  halo: '#000000',
};

export type BasemapPalette = typeof EXCELSIOR_BASEMAP;

/** Excelsior White: the same hierarchy as the black, inverted. */
export const EXCELSIOR_BASEMAP_LIGHT: BasemapPalette = {
  land: '#f3f3f1',
  landTint: '#ececea',
  water: '#d5d9dc',
  waterway: '#c4cacf',
  building: '#e3e3e1',
  border: '#1f1f1f',
  borderState: '#555555',
  borderCounty: '#a6a6a6',
  roadCase: '#f3f3f1',
  roadMinor: '#d9d9d6',
  roadMajor: '#bcbcb9',
  rail: '#c8c8c5',
  labelCountry: '#262626',
  labelContinent: '#4a4a4a',
  labelState: '#666666',
  labelCityMajor: '#111111',
  labelCity: '#333333',
  labelTown: '#4a4a4a',
  labelMinor: '#666666',
  labelWater: '#7a848c',
  labelRoad: '#777777',
  labelPoi: '#8a8a8a',
  halo: '#ffffff',
};

/**
 * Over imagery: the photograph is mixed light and dark, so lines are white
 * at falling strength and every label carries a black halo. Fills the imagery
 * would otherwise sit under (water, buildings) are cleared.
 */
export const EXCELSIOR_BASEMAP_SATELLITE: BasemapPalette = {
  land: '#000000',
  landTint: '#000000',
  water: 'transparent',
  waterway: 'rgba(255,255,255,0.22)',
  building: 'transparent',
  border: 'rgba(255,255,255,0.95)',
  borderState: 'rgba(255,255,255,0.72)',
  borderCounty: 'rgba(255,255,255,0.40)',
  roadCase: 'transparent',
  roadMinor: 'rgba(255,255,255,0.14)',
  roadMajor: 'rgba(255,255,255,0.34)',
  rail: 'rgba(255,255,255,0.18)',
  labelCountry: '#ffffff',
  labelContinent: '#e6e6e6',
  labelState: '#e0e0e0',
  labelCityMajor: '#ffffff',
  labelCity: '#f2f2f2',
  labelTown: '#e6e6e6',
  labelMinor: '#d6d6d6',
  labelWater: '#cfd8df',
  labelRoad: '#d6d6d6',
  labelPoi: '#cccccc',
  halo: '#000000',
};

export type BasemapMode = 'dark' | 'light' | 'satellite';

export const BASEMAP_PALETTES: Record<BasemapMode, BasemapPalette> = {
  dark: EXCELSIOR_BASEMAP,
  light: EXCELSIOR_BASEMAP_LIGHT,
  satellite: EXCELSIOR_BASEMAP_SATELLITE,
};

/** Whatever the page hands the map, as one of the three looks. */
export function basemapModeOf(style: string | undefined | null): BasemapMode {
  return style === 'light' ? 'light' : style === 'dark' || !style ? 'dark' : 'satellite';
}

/**
 * Border weights, the same in every look. The stock style draws a state line
 * at half a pixel and dotted, which is what made them disappear against the
 * land; these are solid and grow with zoom, country heaviest.
 */
export const BORDER_WIDTH = {
  country: ['interpolate', ['linear'], ['zoom'], 1, 0.7, 4, 1.1, 6, 1.6, 10, 2.2],
  state: ['interpolate', ['linear'], ['zoom'], 3, 0.5, 5, 0.8, 7, 1.1, 10, 1.5],
  county: ['interpolate', ['linear'], ['zoom'], 5, 0.4, 8, 0.7, 12, 1],
} as const;

type Paint = Record<string, unknown>;
export interface BasemapLayer { id: string; type: string; 'source-layer'?: string; paint?: Paint }
export interface PaintOp { id: string; prop: string; value: unknown }

/**
 * What a layer draws, whichever schema the style uses. CARTO moved Dark
 * Matter from OpenMapTiles names (boundary, transportation, place, poi,
 * building, waterway, water_name, housenumber) to Protomaps names
 * (boundaries, roads, places, pois, buildings, water) without changing the
 * layer ids — matching on the old names alone left every border, road and
 * label in production at the stock colours. Both schemas are read here, and
 * a test runs the live style's layer list through it.
 */
type Group = 'boundary' | 'water' | 'road' | 'building' | 'land' | 'place' | 'poi' | 'housenumber';

function groupOf(l: BasemapLayer): Group | null {
  const id = l.id, sl = l['source-layer'] || '';
  if (id.includes('housenumber') || sl === 'housenumber') return 'housenumber';
  if (sl === 'boundary' || sl === 'boundaries') return 'boundary';
  if (sl === 'water' || sl === 'waterway' || sl === 'water_name' || id.startsWith('water')) return 'water';
  if (sl === 'transportation' || sl === 'transportation_name' || sl === 'aeroway' || sl === 'roads' || id.startsWith('road')) return 'road';
  if (sl === 'building' || sl === 'buildings') return 'building';
  if (sl === 'landcover' || sl === 'landuse' || sl === 'park') return 'land';
  if (sl === 'place' || sl === 'places') return 'place';
  if (sl === 'poi' || sl === 'pois') return 'poi';
  return null;
}

type BoundaryKind = 'outline' | 'country' | 'county' | 'state';

function boundaryKind(l: BasemapLayer): BoundaryKind | null {
  if (groupOf(l) !== 'boundary') return null;
  if (l.id.includes('country_outline')) return 'outline';
  if (l.id.includes('country')) return 'country';
  if (l.id.includes('county')) return 'county';
  return 'state';
}

function lineColour(l: BasemapLayer, C: BasemapPalette, mode: BasemapMode): string | null {
  const id = l.id, group = groupOf(l);
  const kind = boundaryKind(l);
  if (kind) {
    /* The outline is an 8px casing under the country line. In the drawn looks
       it takes the land colour and vanishes; over imagery it would paint a
       land-coloured band along every border, so it is cleared. */
    if (kind === 'outline') return mode === 'satellite' ? 'transparent' : C.land;
    if (kind === 'country') return C.border;
    if (kind === 'county') return C.borderCounty;
    return C.borderState;
  }
  if (group === 'water') return C.waterway;
  if (group === 'road') {
    if (id.includes('rail')) return C.rail;
    if (id.includes('_case')) return C.roadCase;
    if (/(^|_)(mot|trunk|pri)(_|$)/.test(id)) return C.roadMajor;
    return C.roadMinor;
  }
  return null;
}

function textColour(l: BasemapLayer, C: BasemapPalette): string | null {
  const id = l.id, group = groupOf(l);
  if (group === 'housenumber') return 'transparent';
  if (group === 'water') return C.labelWater;
  if (group === 'road') return C.labelRoad;
  if (group === 'poi') return C.labelPoi;
  if (group === 'place') {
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

/** The paint changes that give the basemap's layers one of the three looks. Layers it does not recognise are left alone. */
export function excelsiorBasemapPaint(layers: BasemapLayer[], mode: BasemapMode = 'dark'): PaintOp[] {
  const C = BASEMAP_PALETTES[mode];
  const ops: PaintOp[] = [];
  const set = (id: string, prop: string, value: unknown) => { if (value !== null && value !== undefined) ops.push({ id, prop, value }); };
  for (const l of layers) {
    const group = groupOf(l);
    const paint = l.paint || {};
    if (l.type === 'background') set(l.id, 'background-color', C.land);
    else if (l.type === 'fill') {
      if (group === 'water') set(l.id, 'fill-color', l.id.includes('shadow') ? 'transparent' : C.water);
      else if (group === 'building') { set(l.id, 'fill-color', C.building); if ('fill-outline-color' in paint) set(l.id, 'fill-outline-color', C.land); }
      else if (group === 'land' && l.id.includes('residential')) set(l.id, 'fill-color', C.landTint);
      else if (group === 'land') set(l.id, 'fill-color', C.land);
    } else if (l.type === 'line') {
      set(l.id, 'line-color', lineColour(l, C, mode));
      const kind = boundaryKind(l);
      if (kind && kind !== 'outline') {
        set(l.id, 'line-width', BORDER_WIDTH[kind]);
        // Solid state lines; the county dash stays, as the one thing that tells a county from a state at a glance.
        if (kind === 'state') ops.push({ id: l.id, prop: 'line-dasharray', value: null });
      }
    } else if (l.type === 'symbol') {
      const t = textColour(l, C);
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

/**
 * Where the satellite imagery goes in the style: under the first line or label
 * layer, so borders, roads and names draw on top of the photograph while the
 * land fills sit beneath it. Water and buildings come later in the style; the
 * satellite palette clears them.
 */
export function satelliteInsertBefore(layers: { id: string; type: string }[]): string | undefined {
  return layers.find(l => l.type === 'line' || l.type === 'symbol')?.id;
}

/**
 * The globe's sky and fog for each look. Fog is what distant 3D terrain
 * fades into: black suits the dark map and the imagery; on the light map
 * distant terrain fades into the light land instead of into black.
 */
export function skyFor(look: BasemapMode): Record<string, string | number> {
  if (look === 'light') {
    return {
      'sky-color': '#000000',
      'sky-horizon-blend': 0.5,
      'horizon-color': '#e6e6e4',
      'horizon-fog-blend': 0.3,
      'fog-color': EXCELSIOR_BASEMAP_LIGHT.land,
      'fog-ground-blend': 0.9,
    };
  }
  return {
    'sky-color': '#000000',
    'sky-horizon-blend': 0.5,
    'horizon-color': '#101010',
    'horizon-fog-blend': 0.3,
    'fog-color': '#000000',
    'fog-ground-blend': 0.9,
  };
}

/**
 * The night shading for each look. It sits under the basemap's lines and
 * labels, so it can never hide a border or a name: it only tints the land.
 * On the light map it is a faint grey — enough to see where night falls,
 * never a dark patch.
 */
export function nightPaintFor(look: BasemapMode, ghost: boolean): { color: string; opacity: number } {
  if (ghost && look === 'dark') return { color: '#0D0030', opacity: 0.35 };
  if (look === 'light') return { color: '#000000', opacity: 0.1 };
  return { color: '#000000', opacity: 0.4 };
}

interface PaintableMap {
  getStyle(): { layers?: BasemapLayer[] } | undefined;
  setPaintProperty(id: string, prop: string, value: unknown): unknown;
  getPaintProperty?: (id: string, prop: string) => unknown;
  setFontFaces?: (faces: Record<string, { url: string; 'unicode-range': string[] }[]>) => unknown;
}

/** The stock style's own value for every property a look has changed, per map, so 'stock' can put it back. */
const stockPaint = new WeakMap<object, Map<string, { id: string; prop: string; value: unknown }>>();

/**
 * Gives a loaded map one of the three looks — or 'stock', the style as CARTO
 * ships it (what Ghost Protocol draws on in the dark). Remembers the stock
 * value of everything it changes, so switching back and forth never loses it.
 * Hands the label font over when `origin` is given. Returns how many paint
 * changes held.
 */
export function applyBasemapMode(map: PaintableMap, mode: BasemapMode | 'stock', origin?: string): number {
  const layers = map.getStyle()?.layers || [];
  const ops = mode === 'stock' ? [] : excelsiorBasemapPaint(layers, mode);
  let saved = stockPaint.get(map);
  if (!saved) { saved = new Map(); stockPaint.set(map, saved); }

  for (const op of ops) {
    const key = `${op.id}\u0000${op.prop}`;
    if (!saved.has(key)) {
      let value: unknown;
      try { value = map.getPaintProperty?.(op.id, op.prop); } catch { value = undefined; }
      saved.set(key, { id: op.id, prop: op.prop, value });
    }
  }

  let n = 0;
  const touched = new Set<string>();
  for (const op of ops) {
    touched.add(`${op.id}\u0000${op.prop}`);
    try { map.setPaintProperty(op.id, op.prop, op.value); n++; } catch { /* a layer the style no longer has */ }
  }
  // Anything an earlier look changed that this one does not goes back to stock.
  for (const [key, orig] of saved) {
    if (touched.has(key)) continue;
    try { map.setPaintProperty(orig.id, orig.prop, orig.value ?? null); } catch { /* gone */ }
  }

  if (origin && typeof map.setFontFaces === 'function') {
    try { map.setFontFaces(excelsiorFontFaces(origin)); } catch (e) { console.warn('[EXCELSIOR] label font not applied:', e instanceof Error ? e.message : e); }
  }
  return n;
}

/** Repaints a loaded map Excelsior Black and hands it the house face for its labels. Returns how many paint changes held. */
export function applyExcelsiorBasemap(map: PaintableMap, origin?: string): number {
  return applyBasemapMode(map, 'dark', origin);
}
